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

interface ProbeModuleItem {
    id: string;
    label: string;
    kind: "plugin" | "third-party" | "native" | "other";
    state: "open" | "minimized" | "active";
    pluginName?: string;
    decodedMediaBytes: number;
    domNodeCount: number;
    imageCount: number;
    videoCount: number;
    canvasCount: number;
    maxImageBytes?: number;
    maxImageSize?: string;
    note?: string;
    canFocus?: boolean;
    canClose?: boolean;
}

interface ProbePluginStyleStat {
    pluginKey: string;
    count: number;
    bytes: number;
}

export interface PreloadDomProbeResult {
    used: number;
    total: number;
    dom: number;
    mediaBytes: number;
    imageCount: number;
    videoCount: number;
    modules: ProbeModuleItem[];
    pluginStyles: ProbePluginStyleStat[];
    preloadMem: PreloadRendererMemoryStats | null;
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

interface PerfWithMemory {
    memory?: {
        usedJSHeapSize?: number;
        totalJSHeapSize?: number;
    };
}

interface InternalBucket {
    id: string;
    label: string;
    kind: "plugin" | "third-party" | "native" | "other";
    state: "open" | "minimized" | "active";
    pluginName: string;
    mediaBytes: number;
    dom: number;
    imageCount: number;
    videoCount: number;
    canvasCount: number;
    maxImageBytes: number;
    maxImageSize: string;
    note: string;
    canFocus: boolean;
    canClose: boolean;
    picBytes: number;
    vidCoverBytes: number;
    avatarBytes: number;
    faceBytes: number;
    extraShadowDom: number;
    extraShadowImgs: number;
    extraShadowMediaBytes: number;
}

const FALLBACK_SITOOLS_LABELS: Record<string, string> = {
    "qzone-recom": "空友爱看",
    "group-data-center": "群数据中心",
    "universal-blacklist": "通用黑名单",
    "synthid": "SynthID 检测",
    "forward-builder": "构造合并转发",
    "market-emoji": "表情详情",
    "message-inspector": "消息原始信息",
    "special-title": "修改群头衔",
    "voice-text": "语音转文字",
};

const QQ_BUILTIN_BODY_TAGS = new Set(["SCRIPT", "STYLE", "LINK", "NOSCRIPT", "META", "TITLE"]);
const QQ_BUILTIN_BODY_IDS = new Set(["app", "drag-area", "loading", "root"]);

const NATIVE_UI_RULES: ReadonlyArray<{ id: string; label: string; sel: string }> = [
    { id: "chat-messages", label: "聊天消息", sel: ".chat-msg-area, .ml-container" },
    { id: "group-panel", label: "群侧栏", sel: ".group-panel, .chat-panel-right" },
    { id: "recent-list", label: "会话列表", sel: ".recent-contact" },
    { id: "chat-input", label: "聊天输入", sel: ".chat-input-area" },
    { id: "emoji-panel", label: "表情面板", sel: ".expression-panel, .sticker-panel, .face-panel" },
    { id: "sidebar", label: "左侧导航", sel: ".sidebar" },
    { id: "popovers", label: "浮层弹窗", sel: ".user-profile-card, .q-dialog, .q-popover, .q-context-menu" },
    { id: "image-viewer", label: "大图查看", sel: ".main-area__image-wrap" },
];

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

/** Zero-reflow visibility check for non-dialog overlay hosts (avoids forced layout via offsetParent) */
function isElementNonDialogVisible(el: HTMLElement): boolean {
    if (el.hidden) return false;
    if (el.style.display === "none" || el.style.visibility === "hidden") return false;
    if (el.getAttribute("aria-hidden") === "true") return false;
    return true;
}

function fmtCompactBytes(b: number): string {
    return b >= 1048576
        ? `${(b / 1048576).toFixed(b >= 100 * 1048576 ? 0 : 1)}M`
        : `${Math.max(1, Math.round(b / 1024))}K`;
}

function probeDomStats(
    includeModules = true,
    knownThirdPartyPlugins: readonly string[] = [],
    includeProcMem = true,
): PreloadDomProbeResult | null {
    try {
        const perf = typeof performance !== "undefined" ? (performance as unknown as PerfWithMemory) : null;
        const mem = perf?.memory ?? null;
        const used = mem && typeof mem.usedJSHeapSize === "number" ? mem.usedJSHeapSize : 0;
        const total = mem && typeof mem.totalJSHeapSize === "number" ? mem.totalJSHeapSize : 0;
        const preloadMem = includeProcMem ? readRendererMemoryStats() : null;

        if (typeof document === "undefined" || !document) {
            return {
                used,
                total,
                dom: 0,
                mediaBytes: 0,
                imageCount: 0,
                videoCount: 0,
                modules: [],
                pluginStyles: [],
                preloadMem,
            };
        }

        if (!includeModules) {
            const domCount = document.getElementsByTagName("*").length;
            let mediaBytes = 0;
            let imageCount = 0;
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
            const videoCount = document.getElementsByTagName("video").length;
            return {
                used,
                total,
                dom: domCount,
                mediaBytes,
                imageCount,
                videoCount,
                modules: [],
                pluginStyles: [],
                preloadMem,
            };
        }

        const domCount = document.getElementsByTagName("*").length;
        const buckets: InternalBucket[] = [];
        const bucketIndexById: Record<string, number> = Object.create(null);
        const rootMap = new Map<Element, number>();
        const pluginNames = Array.isArray(knownThirdPartyPlugins) ? knownThirdPartyPlugins : [];
        const normalizedPlugins = pluginNames
            .map(pn => ({ raw: String(pn || ""), norm: String(pn || "").toLowerCase().replace(/[^a-z0-9]/g, "") }))
            .filter(p => p.norm.length > 0);

        const ensureBucket = (
            id: string,
            label: string,
            kind: InternalBucket["kind"],
            state: InternalBucket["state"],
            canFocus: boolean,
            canClose: boolean,
            note: string,
            pluginName = "",
        ): number => {
            if (bucketIndexById[id] !== undefined) {
                const existing = buckets[bucketIndexById[id]];
                if (state === "open") existing.state = "open";
                else if (state === "minimized" && existing.state !== "open") existing.state = "minimized";
                if (canFocus) existing.canFocus = true;
                if (canClose) existing.canClose = true;
                if (note && !existing.note) existing.note = note;
                if (pluginName && !existing.pluginName) existing.pluginName = pluginName;
                return bucketIndexById[id];
            }
            const idx = buckets.length;
            bucketIndexById[id] = idx;
            buckets.push({
                id,
                label,
                kind,
                state,
                pluginName,
                mediaBytes: 0,
                dom: 0,
                imageCount: 0,
                videoCount: 0,
                canvasCount: 0,
                maxImageBytes: 0,
                maxImageSize: "",
                note,
                canFocus,
                canClose,
                picBytes: 0,
                vidCoverBytes: 0,
                avatarBytes: 0,
                faceBytes: 0,
                extraShadowDom: 0,
                extraShadowImgs: 0,
                extraShadowMediaBytes: 0,
            });
            return idx;
        };

        const claimRoot = (el: Element | null, bIdx: number): boolean => {
            if (!el || rootMap.has(el)) return false;
            let p = el.parentElement;
            while (p) {
                if (rootMap.get(p) === bIdx) return false;
                p = p.parentElement;
            }
            rootMap.set(el, bIdx);
            return true;
        };

        const matchKnownPluginName = (hint: string): string => {
            if (!hint) return "";
            const norm = hint.toLowerCase().replace(/[^a-z0-9]/g, "");
            if (!norm) return "";
            for (let i = 0; i < normalizedPlugins.length; i += 1) {
                const p = normalizedPlugins[i];
                if (norm.includes(p.norm) || p.norm.includes(norm)) {
                    return p.raw;
                }
            }
            return "";
        };

        // 0. CloverTaskManager self UI (dialog & collapsed pill tray)
        const ctmDialogEls = document.querySelectorAll<HTMLElement>('[data-ctm-dockable="1"], dialog.ctm-dialog');
        for (let i = 0; i < ctmDialogEls.length; i += 1) {
            const el = ctmDialogEls[i];
            if (rootMap.has(el)) continue;
            const ds = el.dataset;
            const isDialog = el.tagName === "DIALOG";
            const isOpen = isDialog
                ? Boolean((el as HTMLDialogElement).open)
                : (ds.ctmDockOpen === "1" || isElementNonDialogVisible(el));
            const isMin = ds.ctmMinimized === "1";
            const rawDom = el.getElementsByTagName("*").length + 1;
            const hasMediaEls = el.querySelector("img,canvas,video") !== null;
            if (!isOpen && !hasMediaEls && rawDom <= 12) continue;
            const state: InternalBucket["state"] = isMin ? "minimized" : (isOpen ? "open" : "active");
            const bIdx = ensureBucket("task-manager", "QQ 任务管理器", "plugin", state, false, false, "", "CloverTaskManager");
            claimRoot(el, bIdx);
        }
        const ctmTrayEls = document.querySelectorAll(".ctm-dock-tray, .ctm-dock-popover");
        if (ctmTrayEls.length > 0) {
            const bIdx = ensureBucket("ctm-dock-tray", "悬浮胶囊", "plugin", "active", false, false, "", "CloverTaskManager");
            for (let i = 0; i < ctmTrayEls.length; i += 1) claimRoot(ctmTrayEls[i], bIdx);
        }

        // 1. CloverNTSiTools dockable plugin windows
        const inferSiToolsDockId = (el: HTMLElement): string => {
            if (el.dataset.sitoolsDockId) return el.dataset.sitoolsDockId;
            const cls = typeof el.className === "string" ? el.className : "";
            if (cls.includes("sitools-qzone-dialog")) return "qzone-recom";
            if (cls.includes("sitools-gdc-dialog")) return "group-data-center";
            if (cls.includes("sitools-ubl-dialog")) return "universal-blacklist";
            if (cls.includes("sitools-synthid-host")) return "synthid";
            return "";
        };

        const siDockEls = document.querySelectorAll<HTMLElement>(
            '[data-sitools-dockable="1"], dialog.sitools-qzone-dialog, dialog.sitools-gdc-dialog, dialog.sitools-ubl-dialog, .sitools-synthid-host',
        );
        for (let i = 0; i < siDockEls.length; i += 1) {
            const el = siDockEls[i];
            if (rootMap.has(el)) continue;
            const id = inferSiToolsDockId(el);
            if (!id) continue;
            const ds = el.dataset;
            const isDialog = el.tagName === "DIALOG";
            const isOpen = isDialog
                ? Boolean((el as HTMLDialogElement).open)
                : (ds.sitoolsDockOpen === "1" || isElementNonDialogVisible(el));
            const isMin = ds.sitoolsMinimized === "1";
            const rawDom = el.getElementsByTagName("*").length + 1;
            const hasMediaEls = el.querySelector("img,canvas,video") !== null;
            if (!isOpen && !hasMediaEls && rawDom <= 12) continue;

            const rawTitle = (ds.sitoolsDockTitle || "").trim();
            const label = rawTitle || FALLBACK_SITOOLS_LABELS[id] || id;
            let note = "";
            if (id === "qzone-recom") {
                const feedCnt = el.querySelectorAll(".sitools-qz-card").length;
                const hasLb = Boolean(el.querySelector(".sitools-qz-lightbox"));
                const parts: string[] = [];
                if (feedCnt > 0) parts.push(`${feedCnt} 动态`);
                if (hasLb) parts.push("灯箱");
                note = parts.join(" · ");
            }
            const state: InternalBucket["state"] = isMin ? "minimized" : (isOpen ? "open" : "active");
            const bIdx = ensureBucket(`sitools:${id}`, label, "third-party", state, isOpen, isOpen, note, "CloverNTSiTools");
            claimRoot(el, bIdx);
            if (id === "qzone-recom") {
                const qzMenus = document.querySelectorAll(".sitools-qz-menu");
                for (let j = 0; j < qzMenus.length; j += 1) claimRoot(qzMenus[j], bIdx);
            }
        }

        // 2. Non-dockable CloverNTSiTools overlays & cards
        const linkCardEls = document.querySelectorAll("[data-sitools-link-cards]");
        if (linkCardEls.length > 0) {
            const bIdx = ensureBucket("sitools:link-cards", "链接预览", "third-party", "active", false, false, `${linkCardEls.length} 组`, "CloverNTSiTools");
            for (let i = 0; i < linkCardEls.length; i += 1) claimRoot(linkCardEls[i], bIdx);
        }

        const headerOverlayEls = document.querySelectorAll(".sitools-floating-todo, .sitools-header-clockin-wrap");
        if (headerOverlayEls.length > 0) {
            const bIdx = ensureBucket("sitools:group-header", "群顶栏增强", "third-party", "active", false, false, "", "CloverNTSiTools");
            for (let i = 0; i < headerOverlayEls.length; i += 1) claimRoot(headerOverlayEls[i], bIdx);
        }

        const siDockTrayEls = document.querySelectorAll(".sitools-dock-tray, .sitools-dock-popover");
        if (siDockTrayEls.length > 0) {
            const bIdx = ensureBucket("sitools:dock-tray", "悬浮胶囊", "third-party", "active", false, false, "", "CloverNTSiTools");
            for (let i = 0; i < siDockTrayEls.length; i += 1) claimRoot(siDockTrayEls[i], bIdx);
        }

        // 2.5 Third-party CloverNT / LiteLoader plugin auto-detection
        const cloverLinkCards = document.querySelectorAll("[data-clover-link-cards]");
        if (cloverLinkCards.length > 0) {
            const bIdx = ensureBucket("tp:clover-link-cards", "clover-link-cards", "third-party", "active", false, false, `${cloverLinkCards.length} 组`, "clover-link-cards");
            for (let i = 0; i < cloverLinkCards.length; i += 1) claimRoot(cloverLinkCards[i], bIdx);
        }

        const cuEls = document.querySelectorAll(".cu-avatar-pendant, .cu-md-host, .cu-recalled-bar, .cu-confirm-backdrop, [class*='cloverutils-']");
        if (cuEls.length > 0) {
            let cuPendants = 0;
            let cuMd = 0;
            let cuRecall = 0;
            for (let i = 0; i < cuEls.length; i += 1) {
                const c = typeof cuEls[i].className === "string" ? cuEls[i].className : "";
                if (c.includes("cu-avatar-pendant")) cuPendants += 1;
                else if (c.includes("cu-md-host")) cuMd += 1;
                else if (c.includes("cu-recalled")) cuRecall += 1;
            }
            const cuParts: string[] = [];
            if (cuPendants > 0) cuParts.push(`${cuPendants} 挂件`);
            if (cuMd > 0) cuParts.push(`${cuMd} MD`);
            if (cuRecall > 0) cuParts.push(`${cuRecall} 防撤回`);
            const bIdx = ensureBucket("tp:CloverUtils", "CloverUtils", "third-party", "active", false, false, cuParts.join(" · "), "CloverUtils");
            for (let i = 0; i < cuEls.length; i += 1) claimRoot(cuEls[i], bIdx);
        }

        const isSettingRoute = typeof location !== "undefined" && String(location.hash || "").toLowerCase().startsWith("#/setting");
        if (!isSettingRoute) {
            const taggedPluginEls = document.querySelectorAll("[data-clover-plugin], [data-plugin-id], [data-plugin-name]");
            for (let i = 0; i < taggedPluginEls.length; i += 1) {
                const el = taggedPluginEls[i];
                if (rootMap.has(el)) continue;
                const rawName = (el.getAttribute("data-plugin-name") || el.getAttribute("data-clover-plugin") || el.getAttribute("data-plugin-id") || "").trim();
                if (!rawName || /clovertaskmanager/i.test(rawName)) continue;
                const label = matchKnownPluginName(rawName) || rawName.slice(0, 28);
                const bIdx = ensureBucket(`tp:${label.toLowerCase()}`, label, "third-party", "active", false, false, "第三方插件", label);
                claimRoot(el, bIdx);
            }
        }

        // Generic non-QQ top-level overlays / dialogs / Shadow DOM hosts mounted on document.body
        const bodyChildren = document.body ? document.body.children : [];
        for (let i = 0; i < bodyChildren.length; i += 1) {
            const el = bodyChildren[i];
            if (!el || rootMap.has(el) || QQ_BUILTIN_BODY_TAGS.has(el.tagName)) continue;
            if (el.id && (QQ_BUILTIN_BODY_IDS.has(el.id) || el.id.startsWith("el-popper-container"))) continue;
            const cls = typeof el.className === "string" ? el.className : "";
            if (
                cls.includes("font-preload")
                || cls.includes("q-theme-tokens-")
                || cls.includes("q-toast")
                || cls.includes("q-popover")
                || cls.includes("q-dialog")
                || cls.includes("q-context-menu")
                || cls.includes("q-tooltip")
                || cls.includes("q-dropdown")
                || cls.includes("el-popper")
                || cls.includes("el-overlay")
                || cls.includes("clovernt-toast-")
                || cls.includes("ctm-")
                || cls.includes("sitools-")
            ) continue;

            const isDialog = el.tagName === "DIALOG";
            if (isDialog && !(el as HTMLDialogElement).open) continue;
            const sr = el.shadowRoot || null;
            const srDomCount = sr ? sr.querySelectorAll("*").length : 0;
            const rawDom = el.getElementsByTagName("*").length + 1 + srDomCount;
            const hasMedia = el.querySelector("img,canvas,video") !== null || (sr ? sr.querySelector("img,canvas,video") !== null : false);
            if (!isDialog && !hasMedia && rawDom < 5) continue;

            const firstToken = (el.id || cls.split(/\s+/).find(Boolean) || "").replace(/^[^a-zA-Z0-9]+/, "");
            const prefix = firstToken.split(/[-_]/)[0] || "";
            const matched = matchKnownPluginName(el.id) || matchKnownPluginName(cls) || matchKnownPluginName(prefix);
            const aria = (el.getAttribute("aria-label") || el.getAttribute("title") || "").trim();
            const label = matched || (aria && aria.length <= 24 ? aria : (prefix.length >= 2 && prefix.length <= 20 ? `插件浮层 · ${prefix}` : "其他插件浮层"));
            const bid = `tp-overlay:${(matched || prefix || "misc").toLowerCase()}`;
            const bIdx = ensureBucket(bid, label, "third-party", isDialog ? "open" : "active", false, false, sr ? "Shadow DOM 浮层" : "第三方浮层", matched || "");
            claimRoot(el, bIdx);

            if (sr) {
                const b = buckets[bIdx];
                b.extraShadowDom += srDomCount;
                const sImgs = sr.querySelectorAll<HTMLImageElement>("img");
                for (let j = 0; j < sImgs.length; j += 1) {
                    const im = sImgs[j];
                    if (im && im.complete && im.naturalWidth > 0 && im.naturalHeight > 0) {
                        const bytes = im.naturalWidth * im.naturalHeight * 4;
                        b.extraShadowImgs += 1;
                        b.extraShadowMediaBytes += bytes;
                        if (bytes > b.maxImageBytes) {
                            b.maxImageBytes = bytes;
                            b.maxImageSize = `${im.naturalWidth}×${im.naturalHeight}`;
                        }
                    }
                }
                const sCanv = sr.querySelectorAll<HTMLCanvasElement>("canvas");
                for (let j = 0; j < sCanv.length; j += 1) {
                    const c = sCanv[j];
                    if (c && c.width > 0 && c.height > 0) {
                        b.canvasCount += 1;
                        b.extraShadowMediaBytes += c.width * c.height * 4;
                    }
                }
            }
        }

        // 3. QQNT native UI regions
        for (let r = 0; r < NATIVE_UI_RULES.length; r += 1) {
            const rule = NATIVE_UI_RULES[r];
            const els = document.querySelectorAll(rule.sel);
            if (els.length === 0) continue;
            let bIdx = -1;
            for (let i = 0; i < els.length; i += 1) {
                const el = els[i];
                if (rootMap.has(el)) continue;
                if (bIdx < 0) bIdx = ensureBucket(rule.id, rule.label, "native", "active", false, false, "");
                claimRoot(el, bIdx);
            }
        }

        // 4. Disjoint DOM node counts
        const rawDomMap = new Map<Element, number>();
        rootMap.forEach((bIdx, el) => {
            const cnt = el.getElementsByTagName("*").length + 1;
            rawDomMap.set(el, cnt);
            buckets[bIdx].dom += cnt;
        });
        rootMap.forEach((bIdx, el) => {
            let p = el.parentElement;
            while (p) {
                const pIdx = rootMap.get(p);
                if (pIdx !== undefined) {
                    if (pIdx !== bIdx) {
                        buckets[pIdx].dom = Math.max(0, buckets[pIdx].dom - (rawDomMap.get(el) || 0));
                    }
                    break;
                }
                p = p.parentElement;
            }
        });

        const findOwner = (node: Element | null): number => {
            let cur: Element | null = node;
            while (cur) {
                const idx = rootMap.get(cur);
                if (idx !== undefined) return idx;
                cur = cur.parentElement;
            }
            return -1;
        };

        // 5. Attribute images, canvases, and videos
        let mediaBytes = 0;
        let imageCount = 0;
        const imgs = document.images;
        if (imgs) {
            for (let i = 0; i < imgs.length; i += 1) {
                const img = imgs[i];
                if (!img || !img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) continue;
                const bytes = img.naturalWidth * img.naturalHeight * 4;
                imageCount += 1;
                mediaBytes += bytes;
                let bIdx = findOwner(img);
                if (bIdx < 0 || buckets[bIdx].kind === "native") {
                    const src = img.currentSrc || img.src || "";
                    const pm = src.match(/clovernt[\\/]plugins[\\/]([^\\/?#]+)/i);
                    if (pm && pm[1] && !/clovertaskmanager/i.test(pm[1])) {
                        const pName = matchKnownPluginName(pm[1]) || pm[1];
                        bIdx = ensureBucket(`tp:${pName.toLowerCase()}`, pName, "third-party", "active", false, false, "插件资源", pName);
                    }
                }
                if (bIdx >= 0) {
                    const b = buckets[bIdx];
                    b.imageCount += 1;
                    b.mediaBytes += bytes;
                    if (bytes > b.maxImageBytes) {
                        b.maxImageBytes = bytes;
                        b.maxImageSize = `${img.naturalWidth}×${img.naturalHeight}`;
                    }
                    if (b.id === "chat-messages") {
                        if (img.closest(".msg-preview--video")) b.vidCoverBytes += bytes;
                        else if (img.closest(".avatar-span")) b.avatarBytes += bytes;
                        else if (img.closest(".face-element")) b.faceBytes += bytes;
                        else b.picBytes += bytes;
                    }
                }
            }
        }

        const canvases = document.getElementsByTagName("canvas");
        for (let i = 0; i < canvases.length; i += 1) {
            const c = canvases[i];
            if (!c || c.width <= 0 || c.height <= 0) continue;
            const bytes = c.width * c.height * 4;
            mediaBytes += bytes;
            const bIdx = findOwner(c);
            if (bIdx >= 0) {
                buckets[bIdx].canvasCount += 1;
                buckets[bIdx].mediaBytes += bytes;
            }
        }

        const videos = document.getElementsByTagName("video");
        const videoCount = videos.length;
        for (let i = 0; i < videoCount; i += 1) {
            const bIdx = findOwner(videos[i]);
            if (bIdx >= 0) {
                buckets[bIdx].videoCount += 1;
            }
        }

        let totalDomWithShadow = domCount;
        for (let i = 0; i < buckets.length; i += 1) {
            const b = buckets[i];
            if (b.extraShadowDom > 0 || b.extraShadowMediaBytes > 0) {
                b.dom += b.extraShadowDom;
                b.imageCount += b.extraShadowImgs;
                b.mediaBytes += b.extraShadowMediaBytes;
                totalDomWithShadow += b.extraShadowDom;
                imageCount += b.extraShadowImgs;
                mediaBytes += b.extraShadowMediaBytes;
            }
        }

        let sumDom = 0;
        let sumMedia = 0;
        let sumImgs = 0;
        let sumVids = 0;
        const kept: ProbeModuleItem[] = [];

        for (let i = 0; i < buckets.length; i += 1) {
            const b = buckets[i];
            sumDom += b.dom;
            sumMedia += b.mediaBytes;
            sumImgs += b.imageCount;
            sumVids += b.videoCount;

            if (b.id === "chat-messages" && b.mediaBytes > 0) {
                const cats: Array<[string, number]> = [
                    ["图", b.picBytes],
                    ["视频", b.vidCoverBytes],
                    ["挂件", b.avatarBytes],
                    ["表情", b.faceBytes],
                ];
                const top = cats.filter(x => x[1] >= 128 * 1024).sort((a, c) => c[1] - a[1]).slice(0, 2);
                if (top.length > 0) {
                    b.note = top.map(x => `${x[0]} ${fmtCompactBytes(x[1])}`).join(" · ");
                }
            }

            if (b.mediaBytes > 0 || b.videoCount > 0 || b.kind === "plugin" || b.kind === "third-party" || b.dom >= 30) {
                kept.push({
                    id: b.id,
                    label: b.label,
                    kind: b.kind,
                    state: b.state,
                    pluginName: b.pluginName || undefined,
                    decodedMediaBytes: Math.round(b.mediaBytes),
                    domNodeCount: b.dom,
                    imageCount: b.imageCount,
                    videoCount: b.videoCount,
                    canvasCount: b.canvasCount,
                    maxImageBytes: b.maxImageBytes > 0 ? Math.round(b.maxImageBytes) : undefined,
                    maxImageSize: b.maxImageSize || undefined,
                    note: b.note || undefined,
                    canFocus: b.canFocus || undefined,
                    canClose: b.canClose || undefined,
                });
            }
        }

        const remDom = Math.max(0, totalDomWithShadow - sumDom);
        const remMedia = Math.max(0, mediaBytes - sumMedia);
        const remImgs = Math.max(0, imageCount - sumImgs);
        const remVids = Math.max(0, videoCount - sumVids);
        if (kept.length >= 1 && (remMedia >= 128 * 1024 || remDom >= 120)) {
            kept.push({
                id: "other",
                label: "其他元素",
                kind: "other",
                state: "active",
                decodedMediaBytes: Math.round(remMedia),
                domNodeCount: remDom,
                imageCount: remImgs,
                videoCount: remVids,
                canvasCount: 0,
            });
        }

        kept.sort((a, b) => {
            if (b.decodedMediaBytes !== a.decodedMediaBytes) return b.decodedMediaBytes - a.decodedMediaBytes;
            const aPlug = (a.kind === "plugin" || a.kind === "third-party") ? 1 : 0;
            const bPlug = (b.kind === "plugin" || b.kind === "third-party") ? 1 : 0;
            if (bPlug !== aPlug) return bPlug - aPlug;
            return b.domNodeCount - a.domNodeCount;
        });

        const hasPlugin = kept.some(m => m.kind === "plugin" || m.kind === "third-party");
        const modules = (kept.length >= 2 || hasPlugin) ? kept.slice(0, 16) : [];

        // 6. CloverNT injected <style data-clovernt-style="..."> stats per plugin
        const styleMap: Record<string, ProbePluginStyleStat> = Object.create(null);
        const styleEls = document.querySelectorAll("style[data-clovernt-style]");
        for (let i = 0; i < styleEls.length; i += 1) {
            const st = styleEls[i];
            const sid = (st.getAttribute("data-clovernt-style") || "").trim();
            if (!sid || sid === "ui-styles") continue;
            let pKey = "";
            if (/clovernt-task-manager|^ctm-/i.test(sid)) {
                pKey = "CloverTaskManager";
            }
            else if (/sitools/i.test(sid)) {
                pKey = "CloverNTSiTools";
            }
            else {
                const matched = matchKnownPluginName(sid);
                if (matched) {
                    pKey = matched;
                }
                else {
                    const seg = sid.replace(/^clovernt-/i, "").split("-")[0] || sid;
                    pKey = seg.slice(0, 32);
                }
            }
            if (!pKey) continue;
            if (!styleMap[pKey]) styleMap[pKey] = { pluginKey: pKey, count: 0, bytes: 0 };
            styleMap[pKey].count += 1;
            styleMap[pKey].bytes += st.textContent ? st.textContent.length : 0;
        }
        const pluginStyles = Object.values(styleMap);

        return {
            used,
            total,
            dom: totalDomWithShadow,
            mediaBytes,
            imageCount,
            videoCount,
            modules,
            pluginStyles,
            preloadMem,
        };
    }
    catch {
        return null;
    }
}

const API_KEY = "__ctmRendererMem";

export default definePreload(() => {
    const api = {
        getMemoryBreakdown: readRendererMemoryStats,
        clearBlinkCache: clearBlinkCacheSafe,
        probeDom: probeDomStats,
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
