import type { CloverContext } from "@clovernt/sdk";
import type { ProcessMetric, WebContents } from "electron";
import type {
    TaskManagerActionRequest,
    TaskManagerActionResult,
    TaskManagerCacheBucket,
    TaskManagerModuleKind,
    TaskManagerModuleState,
    TaskManagerPluginStyleStat,
    TaskManagerProcessCategory,
    TaskManagerProcessItem,
    TaskManagerRendererMemoryBreakdown,
    TaskManagerSnapshot,
    TaskManagerSnapshotRequest,
    TaskManagerWindowCategory,
    TaskManagerWindowItem,
    TaskManagerWindowModule,
} from "../shared";

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { BRIDGE_RPC } from "../shared";

const DEEP_PROBE_TIMEOUT_MS = 450;
const DEEP_PROBE_POOL_TTL_MS = 30_000;
const DEEP_PROBE_HIDDEN_TTL_MS = 6_000;
const DEEP_PROBE_VISIBLE_TTL_MS = 1_500;
const DISK_PLUGIN_SCAN_TTL_MS = 15_000;

/** 宿主机逻辑核数与物理内存总量在进程生命周期内恒定，启动时缓存一次避免每 2 秒触发内核枚举 */
const HOST_CPU_CORES = Math.max(1, os.cpus().length);
const HOST_TOTAL_MEM_BYTES = os.totalmem();

/** 仅在窗口尚未重新加载注入 preload.js 时使用的轻量回退脚本，首次注入后挂在 window.__ctmFallbackProbe 避免重复编译 */
const DEEP_PROBE_FALLBACK_INSTALL_SCRIPT = `(() => {
    try {
        if (typeof window !== "undefined" && typeof window.__ctmFallbackProbe === "function") {
            return window.__ctmFallbackProbe();
        }
        const fn = () => {
            try {
                const perf = typeof performance !== "undefined" ? performance : null;
                const mem = perf && perf.memory ? perf.memory : null;
                let domCount = 0;
                let mediaBytes = 0;
                let imageCount = 0;
                let videoCount = 0;
                if (typeof document !== "undefined" && document) {
                    domCount = document.getElementsByTagName("*").length;
                    const imgs = document.images;
                    if (imgs) {
                        for (let i = 0; i < imgs.length; i += 1) {
                            const img = imgs[i];
                            if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
                                imageCount += 1;
                                mediaBytes += img.naturalWidth * img.naturalHeight * 4;
                            }
                        }
                    }
                    const canvases = document.getElementsByTagName("canvas");
                    for (let i = 0; i < canvases.length; i += 1) {
                        const c = canvases[i];
                        if (c && c.width > 0 && c.height > 0) {
                            mediaBytes += c.width * c.height * 4;
                        }
                    }
                    videoCount = document.getElementsByTagName("video").length;
                }
                const preloadApi = typeof window !== "undefined" ? (window.__ctmRendererMem || null) : null;
                const preloadMem = (preloadApi && typeof preloadApi.getMemoryBreakdown === "function")
                    ? preloadApi.getMemoryBreakdown()
                    : null;
                return {
                    used: mem && typeof mem.usedJSHeapSize === "number" ? mem.usedJSHeapSize : 0,
                    total: mem && typeof mem.totalJSHeapSize === "number" ? mem.totalJSHeapSize : 0,
                    dom: domCount,
                    mediaBytes,
                    imageCount,
                    videoCount,
                    modules: [],
                    pluginStyles: [],
                    preloadMem,
                };
            } catch {
                return null;
            }
        };
        if (typeof window !== "undefined") {
            window.__ctmFallbackProbe = fn;
        }
        return fn();
    } catch {
        return null;
    }
})()`;

const SETTING_SECTION_LABELS: Record<string, string> = {
    common: "通用",
    security: "安全",
    hotkey: "快捷键",
    message: "消息",
    file: "文件管理",
    storage: "存储管理",
    about: "关于 QQ",
    clover: "CloverNT",
    clovernt: "CloverNT",
    plugin: "插件管理",
};

interface ClassifiedWindow {
    label: string;
    category: TaskManagerWindowCategory;
    route: string;
    protected: boolean;
}

interface DeepProbeResult {
    used: number;
    total: number;
    dom: number;
    mediaBytes: number;
    imageCount: number;
    videoCount: number;
    modules: TaskManagerWindowModule[];
    pluginStyles: TaskManagerPluginStyleStat[];
    preloadMem: TaskManagerRendererMemoryBreakdown | null;
    preloadCapturedAt: number;
}

function sanitizeCacheBucket(raw: unknown): TaskManagerCacheBucket | undefined {
    if (!isRecord(raw)) {
        return undefined;
    }
    const count = typeof raw.count === "number" && Number.isFinite(raw.count) ? Math.max(0, Math.trunc(raw.count)) : 0;
    const sizeBytes = typeof raw.size === "number" && Number.isFinite(raw.size) ? Math.max(0, Math.round(raw.size)) : 0;
    const liveBytes = typeof raw.liveSize === "number" && Number.isFinite(raw.liveSize) ? Math.max(0, Math.round(raw.liveSize)) : 0;
    return { count, sizeBytes, liveBytes };
}

function sanitizePreloadMem(raw: unknown): TaskManagerRendererMemoryBreakdown | null {
    if (!isRecord(raw)) {
        return null;
    }
    const v8 = isRecord(raw.v8) ? raw.v8 : null;
    const blink = isRecord(raw.blink) ? raw.blink : null;
    const cache = isRecord(raw.cache) ? raw.cache : null;
    if (!v8 && !blink && !cache) {
        return null;
    }
    const num = (obj: Record<string, unknown> | null, key: string): number => {
        if (!obj) return 0;
        const v = obj[key];
        return typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0;
    };
    return {
        preloadAvailable: true,
        v8UsedHeapBytes: num(v8, "usedHeapBytes"),
        v8TotalHeapBytes: num(v8, "totalHeapBytes"),
        v8PhysicalBytes: num(v8, "totalPhysicalBytes"),
        v8ExecutableBytes: num(v8, "executableBytes"),
        v8ExternalBytes: num(v8, "externalBytes"),
        blinkAllocatedBytes: num(blink, "allocatedBytes"),
        blinkTotalBytes: num(blink, "totalBytes"),
        cacheImages: sanitizeCacheBucket(cache?.images),
        cacheScripts: sanitizeCacheBucket(cache?.scripts),
        cacheCss: sanitizeCacheBucket(cache?.cssStyleSheets),
        cacheFonts: sanitizeCacheBucket(cache?.fonts),
        cacheOther: sanitizeCacheBucket(cache?.other),
        cacheTotalBytes: num(cache, "totalSizeBytes"),
        cacheLiveBytes: num(cache, "totalLiveBytes"),
        activeDomMediaBytes: 0,
    };
}

function sanitizePluginStyles(raw: unknown): TaskManagerPluginStyleStat[] {
    if (!Array.isArray(raw)) {
        return [];
    }
    const out: TaskManagerPluginStyleStat[] = [];
    for (const item of raw) {
        if (!isRecord(item) || typeof item.pluginKey !== "string" || !item.pluginKey.trim()) {
            continue;
        }
        out.push({
            pluginKey: truncateText(item.pluginKey, 48),
            count: typeof item.count === "number" && Number.isFinite(item.count) ? Math.max(0, Math.trunc(item.count)) : 0,
            bytes: typeof item.bytes === "number" && Number.isFinite(item.bytes) ? Math.max(0, Math.round(item.bytes)) : 0,
        });
        if (out.length >= 24) {
            break;
        }
    }
    return out;
}

function sanitizeModules(raw: unknown): TaskManagerWindowModule[] {
    if (!Array.isArray(raw)) {
        return [];
    }
    const out: TaskManagerWindowModule[] = [];
    for (const item of raw) {
        if (!isRecord(item) || typeof item.id !== "string" || typeof item.label !== "string") {
            continue;
        }
        const kind: TaskManagerModuleKind = item.kind === "plugin" || item.kind === "third-party" || item.kind === "native"
            ? item.kind
            : "other";
        const state: TaskManagerModuleState = item.state === "open" || item.state === "minimized" ? item.state : "active";
        out.push({
            id: truncateText(item.id, 64),
            label: truncateText(item.label, 32),
            kind,
            state,
            pluginName: typeof item.pluginName === "string" && item.pluginName.trim()
                ? truncateText(item.pluginName, 48)
                : undefined,
            decodedMediaBytes: typeof item.decodedMediaBytes === "number" && Number.isFinite(item.decodedMediaBytes)
                ? Math.max(0, Math.round(item.decodedMediaBytes))
                : 0,
            domNodeCount: typeof item.domNodeCount === "number" && Number.isFinite(item.domNodeCount)
                ? Math.max(0, Math.trunc(item.domNodeCount))
                : 0,
            imageCount: typeof item.imageCount === "number" && Number.isFinite(item.imageCount)
                ? Math.max(0, Math.trunc(item.imageCount))
                : 0,
            videoCount: typeof item.videoCount === "number" && Number.isFinite(item.videoCount)
                ? Math.max(0, Math.trunc(item.videoCount))
                : 0,
            canvasCount: typeof item.canvasCount === "number" && Number.isFinite(item.canvasCount)
                ? Math.max(0, Math.trunc(item.canvasCount))
                : 0,
            maxImageBytes: typeof item.maxImageBytes === "number" && Number.isFinite(item.maxImageBytes) && item.maxImageBytes > 0
                ? Math.round(item.maxImageBytes)
                : undefined,
            maxImageSize: typeof item.maxImageSize === "string" && item.maxImageSize.trim()
                ? truncateText(item.maxImageSize, 24)
                : undefined,
            note: typeof item.note === "string" && item.note.trim()
                ? truncateText(item.note, 64)
                : undefined,
            canFocus: Boolean(item.canFocus) || undefined,
            canClose: Boolean(item.canClose) || undefined,
        });
        if (out.length >= 16) {
            break;
        }
    }
    return out;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function truncateText(raw: string, maxLen: number): string {
    const clean = raw.replace(/\s+/g, " ").trim();
    if (!clean) {
        return "";
    }
    return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
}

function formatMB(kb: number): string {
    if (!Number.isFinite(kb) || kb <= 0) {
        return "0 MB";
    }
    return `${(kb / 1024).toFixed(1)} MB`;
}

function parseForwardHashLabel(hash: string): string {
    const raw = hash.replace(/^#\/forward\//i, "");
    if (!raw) {
        return "";
    }
    try {
        const decoded = decodeURIComponent(raw);
        const parsed: unknown = JSON.parse(decoded);
        if (isRecord(parsed)) {
            const name = typeof parsed.groupName === "string" && parsed.groupName.trim()
                ? parsed.groupName
                : typeof parsed.peerName === "string" && parsed.peerName.trim()
                    ? parsed.peerName
                    : "";
            return truncateText(name, 20);
        }
    }
    catch {}
    return "";
}

function classifyWebContents(
    rawUrl: string,
    rawTitle: string,
    wcType: string,
    visible: boolean,
): ClassifiedWindow {
    const url = (rawUrl || "").trim();
    const title = truncateText(rawTitle || "", 26);
    const lowerUrl = url.toLowerCase();

    if (lowerUrl.startsWith("devtools://") || wcType === "devtools") {
        return {
            label: title ? `开发者工具 · ${title}` : "开发者工具 (DevTools)",
            category: "devtools",
            route: "devtools://",
            protected: false,
        };
    }

    if (!url || lowerUrl === "about:blank") {
        return {
            label: title ? `空白页 · ${title}` : "空白预留页 (about:blank)",
            category: "pool",
            route: "about:blank",
            protected: true,
        };
    }

    if (lowerUrl.startsWith("http://") || lowerUrl.startsWith("https://") || wcType === "webview") {
        let host = "";
        try {
            host = new URL(url).hostname;
        }
        catch {}
        const suffix = title || host || "外部页面";
        return {
            label: wcType === "webview" ? `WebView · ${suffix}` : `内置网页 · ${suffix}`,
            category: "webview",
            route: host || truncateText(url, 48),
            protected: false,
        };
    }

    let pathname = "";
    let hash = "";
    let search = "";
    try {
        const parsed = new URL(url);
        pathname = parsed.pathname.toLowerCase();
        hash = parsed.hash || "";
        search = parsed.search.toLowerCase();
    }
    catch {}

    const lowerHash = hash.toLowerCase();
    const compactRoute = hash
        ? truncateText(hash.split("?")[0], 48)
        : truncateText(pathname.split("/").pop() || url, 48);

    if (pathname.includes("hiddenwindow.html") || search.includes("hiddenpoolbasewin=1")) {
        return {
            label: "隐藏常驻池 (hiddenWindow)",
            category: "pool",
            route: "hiddenWindow.html",
            protected: true,
        };
    }

    if (pathname.includes("screenshot.html")) {
        return {
            label: "截图 / 录屏覆盖层",
            category: "pool",
            route: "screenshot.html",
            protected: true,
        };
    }

    if (lowerHash.startsWith("#/main/message")) {
        return {
            label: "主窗口 · 消息",
            category: "main",
            route: "#/main/message",
            protected: true,
        };
    }
    if (lowerHash.startsWith("#/main/contact")) {
        return {
            label: "主窗口 · 联系人",
            category: "main",
            route: "#/main/contact",
            protected: true,
        };
    }
    if (lowerHash.startsWith("#/main")) {
        return {
            label: title ? `主窗口 · ${title}` : "主窗口",
            category: "main",
            route: compactRoute,
            protected: true,
        };
    }

    if (lowerHash === "#/blank" || lowerHash.startsWith("#/blank?")) {
        return {
            label: "空白窗口预热池",
            category: "pool",
            route: "#/blank",
            protected: true,
        };
    }

    if (lowerHash.startsWith("#/chat")) {
        const isPooled = search.includes("chatpoolwin=1");
        if (isPooled && !visible) {
            return {
                label: "独立聊天预热池",
                category: "pool",
                route: "#/chat (pooled)",
                protected: true,
            };
        }
        return {
            label: title && title !== "QQ" ? `独立聊天 · ${title}` : "独立聊天窗口",
            category: "chat",
            route: "#/chat",
            protected: false,
        };
    }

    if (lowerHash.startsWith("#/setting")) {
        const parts = lowerHash.replace(/^#\/setting\/?/i, "").split("/").filter(Boolean);
        const lastKey = parts[parts.length - 1] ?? "";
        const section = SETTING_SECTION_LABELS[lastKey];
        return {
            label: section ? `设置 · ${section}` : "设置窗口",
            category: "setting",
            route: compactRoute,
            protected: false,
        };
    }

    if (lowerHash.startsWith("#/forward")) {
        const name = parseForwardHashLabel(hash);
        return {
            label: name ? `合并转发 · ${name}` : "合并转发聊天记录",
            category: "forward",
            route: "#/forward",
            protected: false,
        };
    }

    if (
        lowerHash.startsWith("#/image-viewer")
        || lowerHash.startsWith("#/media-viewer")
        || lowerHash.startsWith("#/video")
    ) {
        return {
            label: title && title !== "QQ" ? title : "图片 / 媒体查看器",
            category: "media",
            route: compactRoute,
            protected: false,
        };
    }

    if (lowerHash.startsWith("#/login")) {
        return {
            label: "登录窗口",
            category: "main",
            route: "#/login",
            protected: true,
        };
    }

    if (lowerHash.startsWith("#/record")) {
        return {
            label: "聊天记录管理器",
            category: "other",
            route: compactRoute,
            protected: false,
        };
    }

    if (lowerHash.startsWith("#/profile") || lowerHash.startsWith("#/mini-profile")) {
        return {
            label: title ? `资料卡 · ${title}` : "资料卡窗口",
            category: "other",
            route: compactRoute,
            protected: false,
        };
    }

    return {
        label: title && title !== "QQ" ? title : `QQ 界面 (${compactRoute || wcType})`,
        category: "other",
        route: compactRoute || wcType,
        protected: false,
    };
}

function classifyUtilityService(name: string, serviceName: string): string {
    const raw = `${name} ${serviceName}`.toLowerCase();
    if (raw.includes("network")) {
        return "网络服务 (Network)";
    }
    if (raw.includes("audio")) {
        return "音频服务 (Audio)";
    }
    if (raw.includes("storage")) {
        return "存储服务 (Storage)";
    }
    if (raw.includes("video")) {
        return "视频采集服务";
    }
    if (raw.includes("decoder") || raw.includes("cdm") || raw.includes("media")) {
        return "媒体解码服务";
    }
    if (raw.includes("crash")) {
        return "崩溃报告服务";
    }
    const clean = truncateText(name || serviceName, 36);
    return clean ? `后台服务 · ${clean}` : "后台实用进程";
}

function classifyProcessCategory(type: string): TaskManagerProcessCategory {
    if (type === "Browser") {
        return "browser";
    }
    if (type === "GPU") {
        return "gpu";
    }
    if (type === "Tab") {
        return "renderer";
    }
    return "utility";
}

function toDeepProbeResult(
    raw: unknown,
    includeModules: boolean,
): DeepProbeResult | null {
    if (!isRecord(raw)) {
        return null;
    }
    const rawPreload = isRecord(raw.preloadMem) ? raw.preloadMem : null;
    const preloadCapturedAt = rawPreload && typeof rawPreload.capturedAt === "number" && Number.isFinite(rawPreload.capturedAt)
        ? rawPreload.capturedAt
        : (rawPreload ? Date.now() : 0);
    return {
        used: typeof raw.used === "number" && Number.isFinite(raw.used) ? raw.used : 0,
        total: typeof raw.total === "number" && Number.isFinite(raw.total) ? raw.total : 0,
        dom: typeof raw.dom === "number" && Number.isFinite(raw.dom) ? Math.trunc(raw.dom) : 0,
        mediaBytes: typeof raw.mediaBytes === "number" && Number.isFinite(raw.mediaBytes) ? Math.max(0, Math.round(raw.mediaBytes)) : 0,
        imageCount: typeof raw.imageCount === "number" && Number.isFinite(raw.imageCount) ? Math.max(0, Math.trunc(raw.imageCount)) : 0,
        videoCount: typeof raw.videoCount === "number" && Number.isFinite(raw.videoCount) ? Math.max(0, Math.trunc(raw.videoCount)) : 0,
        modules: includeModules ? sanitizeModules(raw.modules) : [],
        pluginStyles: includeModules ? sanitizePluginStyles(raw.pluginStyles) : [],
        preloadMem: sanitizePreloadMem(raw.preloadMem),
        preloadCapturedAt,
    };
}

async function probeWebContentsHeap(
    wc: WebContents,
    includeModules: boolean,
    knownThirdPartyPlugins: readonly string[],
    includeProcMem: boolean,
): Promise<DeepProbeResult | null> {
    if (wc.isDestroyed() || wc.isCrashed() || wc.isLoading()) {
        return null;
    }
    const url = (wc.getURL() || "").toLowerCase();
    if (!url || url === "about:blank" || url.startsWith("devtools://")) {
        return null;
    }
    return new Promise<DeepProbeResult | null>(resolve => {
        let settled = false;
        const done = (val: DeepProbeResult | null): void => {
            if (settled) {
                return;
            }
            settled = true;
            clearTimeout(timer);
            resolve(val);
        };
        const timer = setTimeout(() => done(null), DEEP_PROBE_TIMEOUT_MS);
        const pluginsArg = includeModules ? JSON.stringify(knownThirdPartyPlugins) : "[]";
        // 极短指令直接调用 preload.js 中常驻编译的 probeDom，避免每 1.5s 经 IPC 传输并重新编译 26KB 源码
        const fastCall = `typeof window!=="undefined"&&window.__ctmRendererMem&&typeof window.__ctmRendererMem.probeDom==="function"?window.__ctmRendererMem.probeDom(${includeModules ? "true" : "false"},${pluginsArg},${includeProcMem ? "true" : "false"}):"__CTM_NO_PRELOAD__"`;
        void wc.executeJavaScript(fastCall, false).then(
            res => {
                if (res === "__CTM_NO_PRELOAD__") {
                    if (settled || wc.isDestroyed() || wc.isCrashed()) {
                        done(null);
                        return;
                    }
                    void wc.executeJavaScript(DEEP_PROBE_FALLBACK_INSTALL_SCRIPT, false).then(
                        fb => done(toDeepProbeResult(fb, false)),
                        () => done(null),
                    );
                    return;
                }
                done(toDeepProbeResult(res, includeModules));
            },
            () => done(null),
        );
    });
}

function sumEffectiveMemoryKB(metrics: readonly ProcessMetric[]): number {
    let total = 0;
    for (const metric of metrics) {
        const priv = Math.max(0, metric.memory?.privateBytes ?? 0);
        const ws = Math.max(0, metric.memory?.workingSetSize ?? 0);
        total += priv > 0 ? priv : ws;
    }
    return total;
}

interface CachedDeepProbe {
    at: number;
    res: DeepProbeResult;
}

export class TaskManagerService {
    private readonly ctx: CloverContext;
    private inflightSnapshot: Promise<TaskManagerSnapshot> | null = null;
    private readonly probeCache = new Map<number, CachedDeepProbe>();
    private diskPluginCacheAt = 0;
    private diskNativeDevToolsFound = false;
    private diskThirdPartyNames: string[] = [];

    constructor(ctx: CloverContext) {
        this.ctx = ctx;
    }

    init(): void {
        this.ctx.bridge.handle(
            BRIDGE_RPC.GET_SNAPSHOT,
            (req?: TaskManagerSnapshotRequest): Promise<TaskManagerSnapshot> =>
                this.collectSnapshotCoalesced(Boolean(req?.deepProbe)),
            { exposure: "renderer" },
        );

        this.ctx.bridge.handle(
            BRIDGE_RPC.ACTION,
            (req: TaskManagerActionRequest): Promise<TaskManagerActionResult> =>
                this.handleAction(req),
            { exposure: "renderer" },
        );
    }

    dispose(): void {
        this.probeCache.clear();
        this.inflightSnapshot = null;
        this.diskPluginCacheAt = 0;
        this.diskThirdPartyNames = [];
    }

    private refreshDiskPluginCacheIfNeeded(now: number): void {
        if (this.diskPluginCacheAt > 0 && now - this.diskPluginCacheAt < DISK_PLUGIN_SCAN_TTL_MS) {
            return;
        }
        this.diskPluginCacheAt = now;
        const selfName = (this.ctx.name || "CloverTaskManager").toLowerCase();
        const ignore = new Set([selfName, "clovercore", "nativedevtools"]);
        let ndtFound = false;
        const foundNames: string[] = [];
        try {
            const pluginsDir = this.ctx.pluginsDir;
            if (pluginsDir && fs.existsSync(pluginsDir)) {
                for (const entry of fs.readdirSync(pluginsDir, { withFileTypes: true })) {
                    if (!entry.isDirectory()) {
                        continue;
                    }
                    const lower = entry.name.toLowerCase();
                    const dirPath = path.join(pluginsDir, entry.name);
                    if (lower === "nativedevtools") {
                        if (
                            fs.existsSync(path.join(dirPath, "NativeDevTools.dll"))
                            && !fs.existsSync(path.join(dirPath, ".disabled"))
                        ) {
                            ndtFound = true;
                        }
                        continue;
                    }
                    if (ignore.has(lower)) {
                        continue;
                    }
                    if (!fs.existsSync(path.join(dirPath, ".disabled")) && fs.existsSync(path.join(dirPath, "clover.json"))) {
                        foundNames.push(entry.name);
                    }
                }
            }
        }
        catch {}
        this.diskNativeDevToolsFound = ndtFound;
        this.diskThirdPartyNames = foundNames;
    }

    isNativeDevToolsLoaded(now = Date.now()): boolean {
        try {
            const list = this.ctx.plugins;
            if (Array.isArray(list)) {
                const found = list.some(
                    p => p && typeof p.name === "string" && p.name.toLowerCase() === "nativedevtools",
                );
                if (found) {
                    return true;
                }
            }
        }
        catch {}
        this.refreshDiskPluginCacheIfNeeded(now);
        return this.diskNativeDevToolsFound;
    }

    private getLoadedThirdPartyPluginNames(now: number): string[] {
        const names = new Set<string>();
        const selfName = (this.ctx.name || "CloverTaskManager").toLowerCase();
        const ignore = new Set([selfName, "clovercore", "nativedevtools"]);
        try {
            const list = this.ctx.plugins;
            if (Array.isArray(list)) {
                for (const p of list) {
                    if (p && typeof p.name === "string" && !ignore.has(p.name.toLowerCase())) {
                        names.add(p.name);
                    }
                }
            }
        }
        catch {}
        this.refreshDiskPluginCacheIfNeeded(now);
        for (const n of this.diskThirdPartyNames) {
            names.add(n);
        }
        return [...names];
    }

    private parseDevToolsTargetId(rawUrl: string): number {
        const url = (rawUrl || "").trim();
        if (!url.toLowerCase().startsWith("devtools://")) {
            return 0;
        }
        try {
            const parsed = new URL(url);
            const id = Number(parsed.searchParams.get("clovernt_target") ?? "");
            return Number.isSafeInteger(id) && id > 0 ? id : 0;
        }
        catch {
            const m = url.match(/clovernt_target=(\d+)/i);
            return m ? Number(m[1]) : 0;
        }
    }

    private findNativeDevToolsForTarget(targetWcId: number): WebContents | null {
        const { electron } = this.ctx;
        const expected = String(targetWcId);
        for (const candidate of electron.webContents.getAllWebContents()) {
            if (candidate.isDestroyed()) {
                continue;
            }
            const url = candidate.getURL() || "";
            if (!url.toLowerCase().startsWith("devtools://")) {
                continue;
            }
            try {
                const parsed = new URL(url);
                if (parsed.searchParams.get("clovernt_target") === expected) {
                    return candidate;
                }
            }
            catch {
                if (url.includes(`clovernt_target=${expected}`)) {
                    return candidate;
                }
            }
        }
        return null;
    }

    private collectSnapshotCoalesced(deepProbe: boolean): Promise<TaskManagerSnapshot> {
        if (this.inflightSnapshot) {
            return this.inflightSnapshot;
        }
        const task = this.collectSnapshot(deepProbe).finally(() => {
            if (this.inflightSnapshot === task) {
                this.inflightSnapshot = null;
            }
        });
        this.inflightSnapshot = task;
        return task;
    }

    private async collectSnapshot(deepProbe: boolean): Promise<TaskManagerSnapshot> {
        const { electron } = this.ctx;
        const now = Date.now();

        try {
            const metrics = electron.app.getAppMetrics();
            const metricByPid = new Map<number, ProcessMetric>();
            for (const m of metrics) {
                metricByPid.set(m.pid, m);
            }

            const allContents = electron.webContents.getAllWebContents()
                .filter(wc => !wc.isDestroyed());

            // 统计每个渲染进程 PID 下共享的 WebContents 数量并预分类（用于分级缓存深度采样）
            const pidWindowCount = new Map<number, number>();
            const wcPidMap = new Map<number, number>();
            const wcMetaList: Array<{
                wc: WebContents;
                pid: number;
                url: string;
                title: string;
                wcType: string;
                visible: boolean;
                focused: boolean;
                minimized: boolean;
                bounds?: { width: number; height: number };
                classified: ClassifiedWindow;
            }> = [];
            const aliveWcIds = new Set<number>();

            for (const wc of allContents) {
                aliveWcIds.add(wc.id);
                let pid = 0;
                try {
                    pid = wc.getOSProcessId();
                }
                catch {}
                wcPidMap.set(wc.id, pid);
                if (pid > 0) {
                    pidWindowCount.set(pid, (pidWindowCount.get(pid) ?? 0) + 1);
                }

                let url = "";
                let title = "";
                let wcType = "window";
                let visible = false;
                let focused = false;
                let minimized = false;
                let bounds: { width: number; height: number } | undefined;
                try {
                    url = wc.getURL() || "";
                    title = wc.getTitle() || "";
                    wcType = wc.getType() || "window";
                    const win = electron.BrowserWindow.fromWebContents(wc);
                    if (win && !win.isDestroyed()) {
                        visible = win.isVisible();
                        focused = win.isFocused();
                        minimized = win.isMinimized();
                        const b = win.getBounds();
                        if (b.width > 0 && b.height > 0) {
                            bounds = { width: b.width, height: b.height };
                        }
                    }
                }
                catch {}

                wcMetaList.push({
                    wc,
                    pid,
                    url,
                    title,
                    wcType,
                    visible,
                    focused,
                    minimized,
                    bounds,
                    classified: classifyWebContents(url, title, wcType, visible),
                });
            }

            // 第一轮先识别普通窗口，便于后续为停靠模式的 NativeDevTools 继承目标窗口可见性与名称
            const labelByWcId = new Map<number, string>();
            const visibleByWcId = new Map<number, boolean>();
            for (const meta of wcMetaList) {
                if (meta.classified.category !== "devtools") {
                    labelByWcId.set(meta.wc.id, meta.classified.label);
                    visibleByWcId.set(meta.wc.id, meta.visible);
                }
            }
            for (const meta of wcMetaList) {
                if (meta.classified.category !== "devtools") {
                    continue;
                }
                const targetId = this.parseDevToolsTargetId(meta.url);
                if (targetId > 0) {
                    const targetLabel = labelByWcId.get(targetId);
                    if (targetLabel) {
                        meta.classified.label = `NativeDevTools · ${targetLabel}`;
                    }
                    if (!meta.visible && visibleByWcId.get(targetId)) {
                        meta.visible = true;
                    }
                }
            }

            // 清理已销毁窗口的缓存项，防止内存累积
            for (const cachedId of this.probeCache.keys()) {
                if (!aliveWcIds.has(cachedId)) {
                    this.probeCache.delete(cachedId);
                }
            }

            // 分级节流深度采样：池化窗口 30s 缓存、隐藏窗口 6s 缓存、可见窗口 1.5s 冷却，避免频繁 executeJavaScript 导致脚本内存增长
            const deepMap = new Map<number, DeepProbeResult>();
            if (deepProbe) {
                const toProbe: typeof wcMetaList = [];
                for (const meta of wcMetaList) {
                    const cached = this.probeCache.get(meta.wc.id);
                    const ttl = meta.classified.category === "pool"
                        ? DEEP_PROBE_POOL_TTL_MS
                        : meta.visible
                            ? DEEP_PROBE_VISIBLE_TTL_MS
                            : DEEP_PROBE_HIDDEN_TTL_MS;
                    if (cached && now - cached.at < ttl) {
                        deepMap.set(meta.wc.id, cached.res);
                    }
                    else {
                        toProbe.push(meta);
                    }
                }
                if (toProbe.length > 0) {
                    // 优先让主窗口/可见窗口负责采集该渲染进程 PID 的进程级 V8/Blink/Cache 明细，同 PID 其余窗口免重复采样
                    toProbe.sort((a, b) => {
                        const ap = a.classified.category === "main" ? 3 : a.visible ? 2 : a.classified.category !== "pool" ? 1 : 0;
                        const bp = b.classified.category === "main" ? 3 : b.visible ? 2 : b.classified.category !== "pool" ? 1 : 0;
                        return bp - ap;
                    });
                    const sampledProcMemPids = new Set<number>();
                    const thirdPartyNames = this.getLoadedThirdPartyPluginNames(now);
                    const probeResults = await Promise.allSettled(
                        toProbe.map(async meta => {
                            const includeProcMem = meta.pid <= 0 || !sampledProcMemPids.has(meta.pid);
                            if (meta.pid > 0) {
                                sampledProcMemPids.add(meta.pid);
                            }
                            return {
                                id: meta.wc.id,
                                res: await probeWebContentsHeap(
                                    meta.wc,
                                    meta.classified.category !== "pool",
                                    thirdPartyNames,
                                    includeProcMem,
                                ),
                            };
                        }),
                    );
                    for (const item of probeResults) {
                        if (item.status === "fulfilled" && item.value.res) {
                            deepMap.set(item.value.id, item.value.res);
                            this.probeCache.set(item.value.id, { at: now, res: item.value.res });
                        }
                    }
                }
            }

            const windows: TaskManagerWindowItem[] = [];
            const labelsByPid = new Map<number, string[]>();
            const wcIdsByPid = new Map<number, number[]>();
            const protectedPidSet = new Set<number>();

            for (const meta of wcMetaList) {
                const { wc, pid, title, wcType, visible, focused, minimized, bounds, classified } = meta;
                const procMetric = pid > 0 ? metricByPid.get(pid) : undefined;
                const deep = deepMap.get(wc.id);

                windows.push({
                    webContentsId: wc.id,
                    pid,
                    sharedPidCount: pid > 0 ? (pidWindowCount.get(pid) ?? 1) : 1,
                    label: classified.label,
                    category: classified.category,
                    route: classified.route,
                    title: truncateText(title, 60),
                    wcType,
                    visible,
                    focused,
                    minimized,
                    protected: classified.protected,
                    workingSetKB: Math.max(0, procMetric?.memory?.workingSetSize ?? 0),
                    privateBytesKB: Math.max(0, procMetric?.memory?.privateBytes ?? 0),
                    peakWorkingSetKB: Math.max(0, procMetric?.memory?.peakWorkingSetSize ?? 0),
                    cpuPercent: Number((procMetric?.cpu?.percentCPUUsage ?? 0).toFixed(1)),
                    jsHeapUsedBytes: deep && deep.used > 0 ? deep.used : undefined,
                    jsHeapTotalBytes: deep && deep.total > 0 ? deep.total : undefined,
                    domNodeCount: deep && deep.dom > 0 ? deep.dom : undefined,
                    decodedMediaBytes: deep ? deep.mediaBytes : undefined,
                    imageCount: deep ? deep.imageCount : undefined,
                    videoCount: deep ? deep.videoCount : undefined,
                    modules: deep && deep.modules.length > 0 ? deep.modules : undefined,
                    pluginStyles: deep && deep.pluginStyles.length > 0 ? deep.pluginStyles : undefined,
                    bounds,
                });

                if (pid > 0) {
                    const labels = labelsByPid.get(pid) ?? [];
                    // 优先将主窗口/可见窗口排在进程主标签首位
                    if (classified.category === "main" || (visible && labels.length > 0 && !labels[0].startsWith("主窗口"))) {
                        labels.unshift(classified.label);
                    }
                    else {
                        labels.push(classified.label);
                    }
                    labelsByPid.set(pid, labels);

                    const ids = wcIdsByPid.get(pid) ?? [];
                    ids.push(wc.id);
                    wcIdsByPid.set(pid, ids);

                    if (classified.protected) {
                        protectedPidSet.add(pid);
                    }
                }
            }

            const breakdownKB = { browser: 0, renderer: 0, gpu: 0, utility: 0 };
            const breakdownPrivateKB = { browser: 0, renderer: 0, gpu: 0, utility: 0 };
            let totalWorkingSetKB = 0;
            let totalPrivateBytesKB = 0;
            let totalCpuPercent = 0;

            // 按渲染进程 PID 聚合 preload 原生内存细分与全界面位图（始终保留同一 PID 最新鲜的 preloadCapturedAt，不被 30s 预热池旧缓存覆盖）
            const rendererMemByPid = new Map<number, TaskManagerRendererMemoryBreakdown>();
            const rendererMemCapturedAt = new Map<number, number>();
            for (const meta of wcMetaList) {
                if (meta.pid <= 0) continue;
                const deep = deepMap.get(meta.wc.id);
                if (!deep) continue;
                const existing = rendererMemByPid.get(meta.pid);
                const prevAt = rendererMemCapturedAt.get(meta.pid) ?? 0;
                if (deep.preloadMem && (!existing || !existing.preloadAvailable || deep.preloadCapturedAt >= prevAt)) {
                    const prevActive = existing?.activeDomMediaBytes ?? 0;
                    rendererMemByPid.set(meta.pid, {
                        ...deep.preloadMem,
                        v8UsedHeapBytes: deep.preloadMem.v8UsedHeapBytes || deep.used,
                        v8TotalHeapBytes: deep.preloadMem.v8TotalHeapBytes || deep.total,
                        activeDomMediaBytes: prevActive + deep.mediaBytes,
                    });
                    rendererMemCapturedAt.set(meta.pid, deep.preloadCapturedAt || now);
                }
                else if (existing) {
                    existing.activeDomMediaBytes += deep.mediaBytes;
                    if (!existing.v8UsedHeapBytes && deep.used > 0) existing.v8UsedHeapBytes = deep.used;
                    if (!existing.v8TotalHeapBytes && deep.total > 0) existing.v8TotalHeapBytes = deep.total;
                }
                else {
                    rendererMemByPid.set(meta.pid, {
                        preloadAvailable: false,
                        v8UsedHeapBytes: deep.used,
                        v8TotalHeapBytes: deep.total,
                        v8PhysicalBytes: deep.total,
                        v8ExecutableBytes: 0,
                        v8ExternalBytes: 0,
                        blinkAllocatedBytes: 0,
                        blinkTotalBytes: 0,
                        cacheTotalBytes: 0,
                        cacheLiveBytes: 0,
                        activeDomMediaBytes: deep.mediaBytes,
                    });
                }
            }

            const processes: TaskManagerProcessItem[] = metrics.map(m => {
                const category = classifyProcessCategory(m.type);
                const workingSetKB = Math.max(0, m.memory?.workingSetSize ?? 0);
                const privateBytesKB = Math.max(0, m.memory?.privateBytes ?? 0);
                const peakWorkingSetKB = Math.max(0, m.memory?.peakWorkingSetSize ?? 0);
                const cpuPercent = Number((m.cpu?.percentCPUUsage ?? 0).toFixed(1));

                totalWorkingSetKB += workingSetKB;
                totalPrivateBytesKB += privateBytesKB;
                totalCpuPercent += cpuPercent;
                breakdownKB[category] += workingSetKB;
                breakdownPrivateKB[category] += privateBytesKB > 0 ? privateBytesKB : workingSetKB;

                const attachedLabels = labelsByPid.get(m.pid) ?? [];
                const attachedIds = wcIdsByPid.get(m.pid) ?? [];

                let roleLabel = "";
                if (m.type === "Browser") {
                    roleLabel = "QQ 主进程 (Node / NTKernel)";
                }
                else if (m.type === "GPU") {
                    roleLabel = "GPU 图形加速进程";
                }
                else if (m.type === "Tab") {
                    if (attachedLabels.length === 1) {
                        roleLabel = `渲染进程 · ${attachedLabels[0]}`;
                    }
                    else if (attachedLabels.length > 1) {
                        roleLabel = `渲染进程 · ${attachedLabels[0]} 等 ${attachedLabels.length} 个界面`;
                    }
                    else {
                        roleLabel = "渲染进程 (备用 / 空闲)";
                    }
                }
                else {
                    roleLabel = classifyUtilityService(m.name || "", m.serviceName || "");
                }

                const uptimeSec = m.creationTime > 0
                    ? Math.max(0, Math.floor((now - m.creationTime) / 1000))
                    : 0;

                return {
                    pid: m.pid,
                    type: m.type,
                    roleLabel,
                    category,
                    serviceName: m.serviceName || m.name || "",
                    workingSetKB,
                    privateBytesKB,
                    peakWorkingSetKB,
                    cpuPercent,
                    idleWakeupsPerSecond: Math.max(0, Math.round(m.cpu?.idleWakeupsPerSecond ?? 0)),
                    uptimeSec,
                    sandboxed: Boolean(m.sandboxed),
                    webContentsIds: attachedIds,
                    windowLabels: attachedLabels,
                    isMainProcess: m.pid === process.pid || m.type === "Browser",
                    hasProtectedWindow: m.pid === process.pid || m.type === "Browser" || protectedPidSet.has(m.pid),
                    rendererMemory: category === "renderer" ? rendererMemByPid.get(m.pid) : undefined,
                };
            });

            const mainMem = process.memoryUsage();
            const visibleWindowCount = windows.filter(w => w.visible).length;
            const poolWindowCount = windows.filter(w => w.category === "pool").length;

            return {
                ok: true,
                capturedAt: now,
                deepProbed: deepProbe,
                summary: {
                    totalWorkingSetKB,
                    totalPrivateBytesKB,
                    totalCpuPercent: Number(totalCpuPercent.toFixed(1)),
                    processCount: processes.length,
                    windowCount: windows.length,
                    visibleWindowCount,
                    poolWindowCount,
                    mainRssBytes: mainMem.rss,
                    mainHeapUsedBytes: mainMem.heapUsed,
                    mainHeapTotalBytes: mainMem.heapTotal,
                    mainExternalBytes: mainMem.external,
                    mainArrayBuffersBytes: mainMem.arrayBuffers ?? 0,
                    nativeDevToolsLoaded: this.isNativeDevToolsLoaded(now),
                    systemTotalMemBytes: HOST_TOTAL_MEM_BYTES,
                    systemFreeMemBytes: os.freemem(),
                    cpuCores: HOST_CPU_CORES,
                    uptimeSec: Math.floor(process.uptime()),
                    breakdownKB,
                    breakdownPrivateKB,
                },
                windows,
                processes,
            };
        }
        catch (err) {
            return {
                ok: false,
                error: err instanceof Error ? err.message : String(err),
                capturedAt: now,
                deepProbed: false,
                summary: {
                    totalWorkingSetKB: 0,
                    totalPrivateBytesKB: 0,
                    totalCpuPercent: 0,
                    processCount: 0,
                    windowCount: 0,
                    visibleWindowCount: 0,
                    poolWindowCount: 0,
                    mainRssBytes: 0,
                    mainHeapUsedBytes: 0,
                    mainHeapTotalBytes: 0,
                    mainExternalBytes: 0,
                    mainArrayBuffersBytes: 0,
                    nativeDevToolsLoaded: this.isNativeDevToolsLoaded(now),
                    systemTotalMemBytes: HOST_TOTAL_MEM_BYTES,
                    systemFreeMemBytes: os.freemem(),
                    cpuCores: HOST_CPU_CORES,
                    uptimeSec: Math.floor(process.uptime()),
                    breakdownKB: { browser: 0, renderer: 0, gpu: 0, utility: 0 },
                    breakdownPrivateKB: { browser: 0, renderer: 0, gpu: 0, utility: 0 },
                },
                windows: [],
                processes: [],
            };
        }
    }

    private async handleAction(req: TaskManagerActionRequest): Promise<TaskManagerActionResult> {
        const { electron, nt } = this.ctx;
        if (!isRecord(req) || typeof req.action !== "string") {
            return { ok: false, message: "无效的操作参数" };
        }

        if (req.action === "trim-memory") {
            const beforeKB = sumEffectiveMemoryKB(electron.app.getAppMetrics());
            try {
                await nt.system.trimWorkingSet();
            }
            catch {}
            try {
                const gcFn = (globalThis as { gc?: () => void }).gc;
                if (typeof gcFn === "function") {
                    gcFn();
                }
            }
            catch {}
            await new Promise(resolve => setTimeout(resolve, 260));
            const afterKB = sumEffectiveMemoryKB(electron.app.getAppMetrics());
            const freedKB = beforeKB - afterKB;
            return {
                ok: true,
                beforeKB,
                afterKB,
                message: freedKB > 512
                    ? `内存整理完成：${formatMB(beforeKB)} → ${formatMB(afterKB)}（释放 ${formatMB(freedKB)}）`
                    : `内存整理完成，当前专用内存 ${formatMB(afterKB)}`,
            };
        }

        if (req.action === "clear-http-cache" || req.action === "clear-blink-cache") {
            const beforeKB = sumEffectiveMemoryKB(electron.app.getAppMetrics());
            let clearedBlinkCount = 0;
            try {
                const seenPids = new Set<number>();
                for (const wcItem of electron.webContents.getAllWebContents()) {
                    if (wcItem.isDestroyed() || wcItem.isCrashed()) continue;
                    const u = (wcItem.getURL() || "").toLowerCase();
                    if (!u || u === "about:blank" || u.startsWith("devtools://")) continue;
                    let pid = 0;
                    try {
                        pid = wcItem.getOSProcessId();
                    }
                    catch {}
                    if (pid > 0 && seenPids.has(pid)) continue;
                    const cleared = await wcItem.executeJavaScript(
                        `Boolean(typeof window !== "undefined" && ((window.__ctmRendererMem && window.__ctmRendererMem.clearBlinkCache && window.__ctmRendererMem.clearBlinkCache()) || (window.__sitoolsRendererMem && window.__sitoolsRendererMem.clearBlinkCache && window.__sitoolsRendererMem.clearBlinkCache())))`,
                        false,
                    ).catch(() => false);
                    if (cleared) {
                        clearedBlinkCount += 1;
                        if (pid > 0) seenPids.add(pid);
                    }
                }
            }
            catch {}
            try {
                if (req.action === "clear-http-cache") {
                    await electron.session.defaultSession.clearCache();
                }
                this.probeCache.clear();
                await new Promise(resolve => setTimeout(resolve, 220));
                const afterKB = sumEffectiveMemoryKB(electron.app.getAppMetrics());
                const freedKB = beforeKB - afterKB;
                if (req.action === "clear-blink-cache") {
                    if (clearedBlinkCount === 0) {
                        return {
                            ok: false,
                            message: "当前窗口尚未注入 preload 清理通道，重启 QQ 或重载窗口后即可一键清理 Blink 图片/脚本内存缓存",
                        };
                    }
                    return {
                        ok: true,
                        beforeKB,
                        afterKB,
                        message: freedKB > 512
                            ? `已清理 Blink 内存缓存：${formatMB(beforeKB)} → ${formatMB(afterKB)}（释放 ${formatMB(freedKB)}）`
                            : "已清空 Blink 图片/脚本内存缓存",
                    };
                }
                const extra = clearedBlinkCount > 0 ? "（含 Blink 内存缓存）" : "";
                return {
                    ok: true,
                    beforeKB,
                    afterKB,
                    message: freedKB > 512
                        ? `已清理渲染缓存${extra}：释放 ${formatMB(freedKB)}`
                        : `已清理 Chromium 默认渲染缓存${extra}`,
                };
            }
            catch (err) {
                return {
                    ok: false,
                    message: `清理缓存失败：${err instanceof Error ? err.message : String(err)}`,
                };
            }
        }

        const wcId = Math.trunc(Number(req.webContentsId));
        if (!Number.isSafeInteger(wcId) || wcId <= 0) {
            return { ok: false, message: "无效的窗口 ID" };
        }

        const wc = electron.webContents.fromId(wcId);
        if (!wc || wc.isDestroyed()) {
            return { ok: false, message: "目标界面已关闭或不存在" };
        }

        const win = electron.BrowserWindow.fromWebContents(wc);
        const visible = Boolean(win && !win.isDestroyed() && win.isVisible());
        const classified = classifyWebContents(
            wc.getURL() || "",
            wc.getTitle() || "",
            wc.getType() || "window",
            visible,
        );

        if (req.action === "focus-module" || req.action === "close-module") {
            const moduleId = typeof req.moduleId === "string" ? req.moduleId.trim() : "";
            if (!/^[a-z0-9_:-]{1,64}$/i.test(moduleId)) {
                return { ok: false, message: "无效的模块标识" };
            }
            const verb = req.action === "close-module" ? "close" : "focus";
            if (verb === "focus" && win && !win.isDestroyed()) {
                try {
                    if (win.isMinimized()) {
                        win.restore();
                    }
                    win.show();
                    win.focus();
                }
                catch {}
            }
            const actionScript = `(() => {
                try {
                    const rawId = ${JSON.stringify(moduleId)};
                    const id = rawId.replace(/^sitools:/i, "");
                    const verb = ${JSON.stringify(verb)};
                    let el = document.querySelector('[data-sitools-dockable="1"][data-sitools-dock-id="' + id + '"]');
                    let actionEvt = "sitools-dock-action";
                    if (!el) {
                        el = document.querySelector('[data-ctm-dockable="1"][data-ctm-dock-id="' + id + '"]');
                        if (el) actionEvt = "ctm-dock-action";
                    }
                    if (!el) {
                        const fallback = {
                            "qzone-recom": "dialog.sitools-qzone-dialog",
                            "group-data-center": "dialog.sitools-gdc-dialog",
                            "universal-blacklist": "dialog.sitools-ubl-dialog",
                            "synthid": ".sitools-synthid-host",
                        };
                        if (fallback[id]) el = document.querySelector(fallback[id]);
                    }
                    if (!el) return { ok: false, title: "" };
                    const title = (el.dataset && (el.dataset.sitoolsDockTitle || el.dataset.ctmDockTitle)) || id;
                    el.dispatchEvent(new CustomEvent(actionEvt, { detail: verb }));
                    if (verb === "close" && el.tagName === "DIALOG" && el.open) {
                        el.close();
                    }
                    return { ok: true, title };
                } catch {
                    return { ok: false, title: "" };
                }
            })()`;
            try {
                const execRes = await wc.executeJavaScript(actionScript, false);
                const ok = isRecord(execRes) && Boolean(execRes.ok);
                const title = isRecord(execRes) && typeof execRes.title === "string" && execRes.title
                    ? execRes.title
                    : moduleId;
                if (!ok) {
                    return { ok: false, message: `未找到正在运行的模块「${title}」` };
                }
                this.probeCache.delete(wc.id);
                return {
                    ok: true,
                    message: verb === "close"
                        ? `已关闭「${title}」以释放位图与显存`
                        : `已切换到「${title}」`,
                };
            }
            catch (err) {
                return {
                    ok: false,
                    message: `模块操作失败：${err instanceof Error ? err.message : String(err)}`,
                };
            }
        }

        if (req.action === "focus") {
            if (!win || win.isDestroyed()) {
                return { ok: false, message: "该目标没有可聚焦的独立窗口" };
            }
            try {
                if (win.isMinimized()) {
                    win.restore();
                }
                win.show();
                win.focus();
                return { ok: true, message: `已聚焦「${classified.label}」` };
            }
            catch (err) {
                return {
                    ok: false,
                    message: `聚焦失败：${err instanceof Error ? err.message : String(err)}`,
                };
            }
        }

        if (req.action === "devtools") {
            const nativeDtLoaded = this.isNativeDevToolsLoaded();
            try {
                // 1. 优先聚焦已经为该界面打开的 NativeDevTools（或内建 DevTools）窗口
                const existingDt = this.findNativeDevToolsForTarget(wc.id) ?? wc.devToolsWebContents ?? null;
                if (existingDt && !existingDt.isDestroyed()) {
                    const dtWin = electron.BrowserWindow.fromWebContents(existingDt);
                    if (dtWin && !dtWin.isDestroyed()) {
                        if (dtWin.isMinimized()) {
                            dtWin.restore();
                        }
                        dtWin.show();
                        dtWin.focus();
                    }
                    else if (win && !win.isDestroyed()) {
                        if (win.isMinimized()) {
                            win.restore();
                        }
                        win.show();
                        win.focus();
                    }
                    else {
                        existingDt.focus();
                    }
                    return { ok: true, message: `已聚焦「${classified.label}」NativeDevTools` };
                }

                if (nativeDtLoaded) {
                    // 2. 联动 NativeDevTools.dll 的 PreHandleKeyboardEvent(F12) 原生入口，复用其停靠/偏好/托管槽位
                    if (win && !win.isDestroyed() && visible) {
                        if (win.isMinimized()) {
                            win.restore();
                        }
                        win.show();
                        win.focus();
                    }
                    try {
                        wc.sendInputEvent({ type: "keyDown", keyCode: "F12" });
                        wc.sendInputEvent({ type: "keyUp", keyCode: "F12" });
                    }
                    catch {}

                    await new Promise(resolve => setTimeout(resolve, 260));
                    const openedByF12 = this.findNativeDevToolsForTarget(wc.id) ?? (wc.isDevToolsOpened() ? wc.devToolsWebContents : null);
                    if (openedByF12 && !openedByF12.isDestroyed()) {
                        return { ok: true, message: `已通过 NativeDevTools 打开「${classified.label}」DevTools` };
                    }

                    // 3. 若目标窗口不可见/未响应 F12，直接拉起指向 NativeDevTools 协议的独立窗口
                    const dtWin = new electron.BrowserWindow({
                        width: 1120,
                        height: 760,
                        title: `DevTools · ${classified.label} (WC #${wc.id})`,
                        autoHideMenuBar: true,
                    });
                    const dtUrl = `devtools://devtools/bundled/devtools_app.html?can_dock=false&clovernt_target=${wc.id}`;
                    await dtWin.loadURL(dtUrl);
                    return { ok: true, message: `已通过 NativeDevTools 独立窗口打开「${classified.label}」` };
                }

                // 未安装/未启用 NativeDevTools 时回退 Electron 默认接口，并给出明确提示
                wc.openDevTools({ mode: "detach" });
                await new Promise(resolve => setTimeout(resolve, 180));
                if (wc.isDevToolsOpened()) {
                    return { ok: true, message: `已打开「${classified.label}」DevTools` };
                }
                return {
                    ok: false,
                    message: "QQNT 已屏蔽内置 DevTools，请在 CloverNT 插件管理中启用「NativeDevTools」插件后再试",
                };
            }
            catch (err) {
                return {
                    ok: false,
                    message: `打开 NativeDevTools 失败：${err instanceof Error ? err.message : String(err)}`,
                };
            }
        }

        if (req.action === "reload") {
            if (classified.category === "pool") {
                return { ok: false, message: "核心预热池窗口不建议直接重载" };
            }
            try {
                wc.reload();
                return { ok: true, message: `已重载「${classified.label}」` };
            }
            catch (err) {
                return {
                    ok: false,
                    message: `重载失败：${err instanceof Error ? err.message : String(err)}`,
                };
            }
        }

        if (req.action === "close") {
            if (classified.protected) {
                return {
                    ok: false,
                    message: `「${classified.label}」为核心受保护窗口，已阻止关闭`,
                };
            }
            if (!win || win.isDestroyed()) {
                if (classified.category === "devtools") {
                    const targetId = this.parseDevToolsTargetId(wc.getURL() || "");
                    const targetWc = targetId > 0 ? electron.webContents.fromId(targetId) : null;
                    try {
                        if (targetWc && !targetWc.isDestroyed()) {
                            targetWc.closeDevTools();
                        }
                        if (!wc.isDestroyed()) {
                            wc.close();
                        }
                        return { ok: true, message: `已关闭「${classified.label}」` };
                    }
                    catch (err) {
                        return {
                            ok: false,
                            message: `关闭 DevTools 失败：${err instanceof Error ? err.message : String(err)}`,
                        };
                    }
                }
                return { ok: false, message: "该目标没有可关闭的独立窗口" };
            }
            try {
                win.close();
                return { ok: true, message: `已关闭「${classified.label}」` };
            }
            catch (err) {
                return {
                    ok: false,
                    message: `关闭失败：${err instanceof Error ? err.message : String(err)}`,
                };
            }
        }

        return { ok: false, message: "不支持的操作" };
    }
}
