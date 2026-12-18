import { contextBridge, webFrame } from "electron";
import { definePreload } from "@clovernt/sdk/preload";

export interface PreloadResourceBucket {
    count: number;
    size: number;
    liveSize: number;
}

export interface PreloadRendererMemoryStats {
    capturedAt: number;
    v8: {
        usedHeapBytes: number;
        totalHeapBytes: number;
        totalPhysicalBytes: number;
        executableBytes: number;
        externalBytes: number;
        mallocedBytes: number;
    } | null;
    blink: {
        allocatedBytes: number;
        totalBytes: number;
    } | null;
    cache: {
        images: PreloadResourceBucket;
        scripts: PreloadResourceBucket;
        cssStyleSheets: PreloadResourceBucket;
        fonts: PreloadResourceBucket;
        other: PreloadResourceBucket;
        totalSizeBytes: number;
        totalLiveBytes: number;
    } | null;
}

interface ElectronProcessMemExt {
    contextIsolated?: boolean;
    getBlinkMemoryInfo?: () => { allocated: number; marked?: number; total: number };
    getHeapStatistics?: () => {
        totalHeapSize: number;
        totalHeapSizeExecutable: number;
        totalPhysicalSize: number;
        totalAvailableSize: number;
        usedHeapSize: number;
        heapSizeLimit: number;
        mallocedMemory: number;
        peakMallocedMemory: number;
        externalMemory?: number;
    };
}

function toSafeBucket(raw: unknown): PreloadResourceBucket {
    if (!raw || typeof raw !== "object") {
        return { count: 0, size: 0, liveSize: 0 };
    }
    const r = raw as Record<string, unknown>;
    return {
        count: typeof r.count === "number" && Number.isFinite(r.count) ? Math.max(0, Math.trunc(r.count)) : 0,
        size: typeof r.size === "number" && Number.isFinite(r.size) ? Math.max(0, Math.round(r.size)) : 0,
        liveSize: typeof r.liveSize === "number" && Number.isFinite(r.liveSize) ? Math.max(0, Math.round(r.liveSize)) : 0,
    };
}

function readRendererMemoryStats(): PreloadRendererMemoryStats {
    const proc = globalThis.process as unknown as ElectronProcessMemExt | undefined;

    let v8: PreloadRendererMemoryStats["v8"] = null;
    try {
        if (proc && typeof proc.getHeapStatistics === "function") {
            // Electron process.getHeapStatistics() reports values in kilobytes (KB)
            const h = proc.getHeapStatistics();
            v8 = {
                usedHeapBytes: Math.max(0, Math.round((h.usedHeapSize || 0) * 1024)),
                totalHeapBytes: Math.max(0, Math.round((h.totalHeapSize || 0) * 1024)),
                totalPhysicalBytes: Math.max(0, Math.round((h.totalPhysicalSize || 0) * 1024)),
                executableBytes: Math.max(0, Math.round((h.totalHeapSizeExecutable || 0) * 1024)),
                externalBytes: Math.max(0, Math.round((h.externalMemory || 0) * 1024)),
                mallocedBytes: Math.max(0, Math.round((h.mallocedMemory || 0) * 1024)),
            };
        }
    }
    catch {}

    let blink: PreloadRendererMemoryStats["blink"] = null;
    try {
        if (proc && typeof proc.getBlinkMemoryInfo === "function") {
            // Electron process.getBlinkMemoryInfo() reports values in kilobytes (KB)
            const b = proc.getBlinkMemoryInfo();
            blink = {
                allocatedBytes: Math.max(0, Math.round((b.allocated || 0) * 1024)),
                totalBytes: Math.max(0, Math.round((b.total || 0) * 1024)),
            };
        }
    }
    catch {}

    let cache: PreloadRendererMemoryStats["cache"] = null;
    try {
        if (webFrame && typeof webFrame.getResourceUsage === "function") {
            const u = webFrame.getResourceUsage();
            const images = toSafeBucket(u.images);
            const scripts = toSafeBucket(u.scripts);
            const cssStyleSheets = toSafeBucket(u.cssStyleSheets);
            const fonts = toSafeBucket(u.fonts);
            const xsl = toSafeBucket((u as unknown as Record<string, unknown>).xslStyleSheets);
            const rawOther = toSafeBucket(u.other);
            const other: PreloadResourceBucket = {
                count: rawOther.count + xsl.count,
                size: rawOther.size + xsl.size,
                liveSize: rawOther.liveSize + xsl.liveSize,
            };
            const totalSizeBytes = images.size + scripts.size + cssStyleSheets.size + fonts.size + other.size;
            const totalLiveBytes = images.liveSize + scripts.liveSize + cssStyleSheets.liveSize + fonts.liveSize + other.liveSize;
            cache = {
                images,
                scripts,
                cssStyleSheets,
                fonts,
                other,
                totalSizeBytes,
                totalLiveBytes,
            };
        }
    }
    catch {}

    return {
        capturedAt: Date.now(),
        v8,
        blink,
        cache,
    };
}

function clearBlinkCacheSafe(): boolean {
    try {
        if (webFrame && typeof webFrame.clearCache === "function") {
            webFrame.clearCache();
            return true;
        }
    }
    catch {}
    return false;
}

const API_KEY = "__ctmRendererMem";

export default definePreload(() => {
    const api = {
        getMemoryBreakdown: readRendererMemoryStats,
        clearBlinkCache: clearBlinkCacheSafe,
    };

    try {
        const proc = globalThis.process as unknown as ElectronProcessMemExt | undefined;
        if (proc?.contextIsolated && contextBridge && typeof contextBridge.exposeInMainWorld === "function") {
            contextBridge.exposeInMainWorld(API_KEY, api);
        }
        else {
            (globalThis as Record<string, unknown>)[API_KEY] = api;
        }
    }
    catch {
        // Already exposed on reload — safe to ignore
    }
});
