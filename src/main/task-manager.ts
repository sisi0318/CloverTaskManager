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

const DEEP_PROBE_BASIC_SCRIPT = `(() => {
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
        const preloadApi = typeof window !== "undefined"
            ? (window.__ctmRendererMem || window.__sitoolsRendererMem || null)
            : null;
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
            preloadMem,
        };
    } catch {
        return null;
    }
})()`;

const DEEP_PROBE_DETAILED_SCRIPT_BODY = `(knownThirdPartyPlugins) => {
    try {
        const perf = typeof performance !== "undefined" ? performance : null;
        const mem = perf && perf.memory ? perf.memory : null;
        if (typeof document === "undefined" || !document) {
            return { used: 0, total: 0, dom: 0, mediaBytes: 0, imageCount: 0, videoCount: 0, modules: [] };
        }
        const domCount = document.getElementsByTagName("*").length;
        const buckets = [];
        const bucketIndexById = Object.create(null);
        const rootMap = new Map();
        const pluginNames = Array.isArray(knownThirdPartyPlugins) ? knownThirdPartyPlugins : [];

        const ensureBucket = (id, label, kind, state, canFocus, canClose, note, pluginName) => {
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
                pluginName: pluginName || "",
                mediaBytes: 0,
                dom: 0,
                imageCount: 0,
                videoCount: 0,
                canvasCount: 0,
                maxImageBytes: 0,
                maxImageSize: "",
                note: note || "",
                canFocus: Boolean(canFocus),
                canClose: Boolean(canClose),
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

        const claimRoot = (el, bIdx) => {
            if (!el || rootMap.has(el)) return false;
            let p = el.parentElement;
            while (p) {
                if (rootMap.get(p) === bIdx) return false;
                p = p.parentElement;
            }
            rootMap.set(el, bIdx);
            return true;
        };

        const matchKnownPluginName = (hint) => {
            if (!hint) return "";
            const norm = String(hint).toLowerCase().replace(/[^a-z0-9]/g, "");
            if (!norm) return "";
            for (let i = 0; i < pluginNames.length; i += 1) {
                const pn = String(pluginNames[i] || "");
                const pNorm = pn.toLowerCase().replace(/[^a-z0-9]/g, "");
                if (pNorm && (norm.includes(pNorm) || pNorm.includes(norm))) {
                    return pn;
                }
            }
            return "";
        };

        // 0. CloverTaskManager self UI (dialog & collapsed pill tray)
        const ctmDialogEls = document.querySelectorAll('[data-ctm-dockable="1"], dialog.ctm-dialog');
        for (let i = 0; i < ctmDialogEls.length; i += 1) {
            const el = ctmDialogEls[i];
            if (rootMap.has(el)) continue;
            const ds = el.dataset || {};
            const isDialog = el.tagName === "DIALOG";
            const isOpen = isDialog ? Boolean(el.open) : (ds.ctmDockOpen === "1" || el.offsetParent !== null);
            const isMin = ds.ctmMinimized === "1";
            const rawDom = el.getElementsByTagName("*").length + 1;
            const hasMediaEls = el.querySelectorAll("img,canvas,video").length > 0;
            if (!isOpen && !hasMediaEls && rawDom <= 12) continue;
            const state = isMin ? "minimized" : (isOpen ? "open" : "active");
            const bIdx = ensureBucket("task-manager", "QQ 任务管理器", "plugin", state, false, false, "", "CloverTaskManager");
            claimRoot(el, bIdx);
        }
        const ctmTrayEls = document.querySelectorAll(".ctm-dock-tray, .ctm-dock-popover");
        if (ctmTrayEls.length > 0) {
            const bIdx = ensureBucket("ctm-dock-tray", "悬浮胶囊", "plugin", "active", false, false, "", "CloverTaskManager");
            for (let i = 0; i < ctmTrayEls.length; i += 1) claimRoot(ctmTrayEls[i], bIdx);
        }

        const inferSiToolsDockId = (el) => {
            const ds = el.dataset || {};
            if (ds.sitoolsDockId) return ds.sitoolsDockId;
            const cls = typeof el.className === "string" ? el.className : "";
            if (cls.includes("sitools-qzone-dialog")) return "qzone-recom";
            if (cls.includes("sitools-gdc-dialog")) return "group-data-center";
            if (cls.includes("sitools-ubl-dialog")) return "universal-blacklist";
            if (cls.includes("sitools-synthid-host")) return "synthid";
            return "";
        };

        const fallbackSiToolsLabel = {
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

        // 1. CloverNTSiTools dockable plugin windows (auto-discovered via data-sitools-dockable)
        const siDockEls = document.querySelectorAll('[data-sitools-dockable="1"], dialog.sitools-qzone-dialog, dialog.sitools-gdc-dialog, dialog.sitools-ubl-dialog, .sitools-synthid-host');
        for (let i = 0; i < siDockEls.length; i += 1) {
            const el = siDockEls[i];
            if (rootMap.has(el)) continue;
            const id = inferSiToolsDockId(el);
            if (!id) continue;
            const ds = el.dataset || {};
            const isDialog = el.tagName === "DIALOG";
            const isOpen = isDialog ? Boolean(el.open) : (ds.sitoolsDockOpen === "1" || el.offsetParent !== null);
            const isMin = ds.sitoolsMinimized === "1";
            const rawDom = el.getElementsByTagName("*").length + 1;
            const hasMediaEls = el.querySelectorAll("img,canvas,video").length > 0;
            if (!isOpen && !hasMediaEls && rawDom <= 12) continue;

            const rawTitle = (ds.sitoolsDockTitle || "").trim();
            const label = rawTitle || fallbackSiToolsLabel[id] || id;
            let note = "";
            if (id === "qzone-recom") {
                const feedCnt = el.querySelectorAll(".sitools-qz-card").length;
                const hasLb = Boolean(el.querySelector(".sitools-qz-lightbox"));
                const parts = [];
                if (feedCnt > 0) parts.push(feedCnt + " 动态");
                if (hasLb) parts.push("灯箱");
                note = parts.join(" · ");
            }
            const state = isMin ? "minimized" : (isOpen ? "open" : "active");
            const canAct = isOpen;
            const bIdx = ensureBucket("sitools:" + id, label, "third-party", state, canAct, canAct, note, "CloverNTSiTools");
            claimRoot(el, bIdx);
            if (id === "qzone-recom") {
                const qzMenus = document.querySelectorAll(".sitools-qz-menu");
                for (let j = 0; j < qzMenus.length; j += 1) claimRoot(qzMenus[j], bIdx);
            }
        }

        // 2. Non-dockable CloverNTSiTools overlays & cards (claimed BEFORE native chat-msg-area)
        const linkCardEls = document.querySelectorAll("[data-sitools-link-cards]");
        if (linkCardEls.length > 0) {
            const bIdx = ensureBucket("sitools:link-cards", "链接预览", "third-party", "active", false, false, linkCardEls.length + " 组", "CloverNTSiTools");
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
        // (a) clover-link-cards
        const cloverLinkCards = document.querySelectorAll("[data-clover-link-cards]");
        if (cloverLinkCards.length > 0) {
            const bIdx = ensureBucket("tp:clover-link-cards", "clover-link-cards", "third-party", "active", false, false, cloverLinkCards.length + " 组", "clover-link-cards");
            for (let i = 0; i < cloverLinkCards.length; i += 1) claimRoot(cloverLinkCards[i], bIdx);
        }

        // (b) CloverUtils injected pendants, markdown, anti-recall, confirm overlays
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
            const cuParts = [];
            if (cuPendants > 0) cuParts.push(cuPendants + " 挂件");
            if (cuMd > 0) cuParts.push(cuMd + " MD");
            if (cuRecall > 0) cuParts.push(cuRecall + " 防撤回");
            const bIdx = ensureBucket("tp:CloverUtils", "CloverUtils", "third-party", "active", false, false, cuParts.join(" · "), "CloverUtils");
            for (let i = 0; i < cuEls.length; i += 1) claimRoot(cuEls[i], bIdx);
        }

        // (c) Explicitly tagged third-party plugin elements (skip Settings plugin list cards!)
        const isSettingRoute = typeof location !== "undefined" && String(location.hash || "").toLowerCase().startsWith("#/setting");
        const taggedPluginEls = isSettingRoute ? [] : document.querySelectorAll("[data-clover-plugin], [data-plugin-id], [data-plugin-name]");
        for (let i = 0; i < taggedPluginEls.length; i += 1) {
            const el = taggedPluginEls[i];
            if (rootMap.has(el)) continue;
            const rawName = (el.getAttribute("data-plugin-name") || el.getAttribute("data-clover-plugin") || el.getAttribute("data-plugin-id") || "").trim();
            if (!rawName || /clovertaskmanager/i.test(rawName)) continue;
            const label = matchKnownPluginName(rawName) || rawName.slice(0, 28);
            const bIdx = ensureBucket("tp:" + label.toLowerCase(), label, "third-party", "active", false, false, "第三方插件", label);
            claimRoot(el, bIdx);
        }

        // (d) Generic non-QQ top-level overlays / dialogs / Shadow DOM hosts mounted on document.body
        const qqBuiltinBodyTags = { SCRIPT: 1, STYLE: 1, LINK: 1, NOSCRIPT: 1, META: 1, TITLE: 1 };
        const qqBuiltinBodyIds = { "app": 1, "drag-area": 1, "loading": 1, "root": 1 };
        const bodyChildren = document.body ? document.body.children : [];
        for (let i = 0; i < bodyChildren.length; i += 1) {
            const el = bodyChildren[i];
            if (!el || rootMap.has(el) || qqBuiltinBodyTags[el.tagName]) continue;
            if (el.id && (qqBuiltinBodyIds[el.id] || el.id.startsWith("el-popper-container"))) continue;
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
            if (isDialog && !el.open) continue;
            const sr = el.shadowRoot || null;
            const rawDom = el.getElementsByTagName("*").length + 1 + (sr ? sr.querySelectorAll("*").length : 0);
            const hasMedia = el.querySelectorAll("img,canvas,video").length > 0 || (sr ? sr.querySelectorAll("img,canvas,video").length > 0 : false);
            if (!isDialog && !hasMedia && rawDom < 5) continue;

            const firstToken = (el.id || cls.split(/\\s+/).find(Boolean) || "").replace(/^[^a-zA-Z0-9]+/, "");
            const prefix = firstToken.split(/[-_]/)[0] || "";
            const matched = matchKnownPluginName(el.id) || matchKnownPluginName(cls) || matchKnownPluginName(prefix);
            const aria = (el.getAttribute("aria-label") || el.getAttribute("title") || "").trim();
            const label = matched || (aria && aria.length <= 24 ? aria : (prefix.length >= 2 && prefix.length <= 20 ? "插件浮层 · " + prefix : "其他插件浮层"));
            const bid = "tp-overlay:" + (matched || prefix || "misc").toLowerCase();
            const bIdx = ensureBucket(bid, label, "third-party", isDialog ? "open" : "active", false, false, sr ? "Shadow DOM 浮层" : "第三方浮层", matched || "");
            claimRoot(el, bIdx);

            // Account for open Shadow DOM media & DOM nodes
            if (sr) {
                const b = buckets[bIdx];
                b.extraShadowDom += sr.querySelectorAll("*").length;
                const sImgs = sr.querySelectorAll("img");
                for (let j = 0; j < sImgs.length; j += 1) {
                    const im = sImgs[j];
                    if (im && im.complete && im.naturalWidth > 0 && im.naturalHeight > 0) {
                        const bytes = im.naturalWidth * im.naturalHeight * 4;
                        b.extraShadowImgs += 1;
                        b.extraShadowMediaBytes += bytes;
                        if (bytes > b.maxImageBytes) {
                            b.maxImageBytes = bytes;
                            b.maxImageSize = im.naturalWidth + "×" + im.naturalHeight;
                        }
                    }
                }
                const sCanv = sr.querySelectorAll("canvas");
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
        const nativeRules = [
            { id: "chat-messages", label: "聊天消息", sel: ".chat-msg-area, .ml-container" },
            { id: "group-panel", label: "群侧栏", sel: ".group-panel, .chat-panel-right" },
            { id: "recent-list", label: "会话列表", sel: ".recent-contact" },
            { id: "chat-input", label: "聊天输入", sel: ".chat-input-area" },
            { id: "emoji-panel", label: "表情面板", sel: ".expression-panel, .sticker-panel, .face-panel" },
            { id: "sidebar", label: "左侧导航", sel: ".sidebar" },
            { id: "popovers", label: "浮层弹窗", sel: ".user-profile-card, .q-dialog, .q-popover, .q-context-menu" },
            { id: "image-viewer", label: "大图查看", sel: ".main-area__image-wrap" },
        ];
        for (let r = 0; r < nativeRules.length; r += 1) {
            const rule = nativeRules[r];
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

        // 4. Disjoint DOM node counts (subtract nested child roots from their nearest parent root)
        const rawDomMap = new Map();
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

        const findOwner = (node) => {
            let cur = node;
            while (cur) {
                const idx = rootMap.get(cur);
                if (idx !== undefined) return idx;
                cur = cur.parentElement;
            }
            return -1;
        };

        // 5. Attribute images, canvases, and videos to their innermost owning module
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
                // Asset URL attribution fallback for third-party plugins injecting images from CloverNT/plugins/<Name>/
                if (bIdx < 0 || buckets[bIdx].kind === "native") {
                    const src = img.currentSrc || img.src || "";
                    const pm = src.match(/clovernt[\\\\/]plugins[\\\\/]([^\\\\/?#]+)/i);
                    if (pm && pm[1] && !/clovertaskmanager/i.test(pm[1])) {
                        const pName = matchKnownPluginName(pm[1]) || pm[1];
                        bIdx = ensureBucket("tp:" + pName.toLowerCase(), pName, "third-party", "active", false, false, "插件资源", pName);
                    }
                }
                if (bIdx >= 0) {
                    const b = buckets[bIdx];
                    b.imageCount += 1;
                    b.mediaBytes += bytes;
                    if (bytes > b.maxImageBytes) {
                        b.maxImageBytes = bytes;
                        b.maxImageSize = img.naturalWidth + "×" + img.naturalHeight;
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

        // Fold in open Shadow DOM totals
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

        // Format semantic chat media breakdown note
        const fmtCompact = (b) => b >= 1048576 ? (b / 1048576).toFixed(b >= 100 * 1048576 ? 0 : 1) + "M" : Math.max(1, Math.round(b / 1024)) + "K";
        let sumDom = 0;
        let sumMedia = 0;
        let sumImgs = 0;
        let sumVids = 0;
        const kept = [];

        for (let i = 0; i < buckets.length; i += 1) {
            const b = buckets[i];
            sumDom += b.dom;
            sumMedia += b.mediaBytes;
            sumImgs += b.imageCount;
            sumVids += b.videoCount;

            if (b.id === "chat-messages" && b.mediaBytes > 0) {
                const cats = [
                    ["图", b.picBytes],
                    ["视频", b.vidCoverBytes],
                    ["挂件", b.avatarBytes],
                    ["表情", b.faceBytes],
                ].filter(x => x[1] >= 128 * 1024).sort((a, c) => c[1] - a[1]).slice(0, 2);
                if (cats.length > 0) {
                    b.note = cats.map(x => x[0] + " " + fmtCompact(x[1])).join(" · ");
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

        // 6. Collect CloverNT injected <style data-clovernt-style="..."> stats per plugin
        const styleMap = Object.create(null);
        const styleEls = document.querySelectorAll("style[data-clovernt-style]");
        for (let i = 0; i < styleEls.length; i += 1) {
            const st = styleEls[i];
            const sid = (st.getAttribute("data-clovernt-style") || "").trim();
            if (!sid || sid === "ui-styles") continue;
            let pKey = "";
            if (/clovernt-task-manager|^ctm-/i.test(sid)) {
                pKey = "CloverTaskManager";
            } else if (/sitools/i.test(sid)) {
                pKey = "CloverNTSiTools";
            } else {
                const matched = matchKnownPluginName(sid);
                if (matched) {
                    pKey = matched;
                } else {
                    const seg = sid.replace(/^clovernt-/i, "").split("-")[0] || sid;
                    pKey = seg.slice(0, 32);
                }
            }
            if (!pKey) continue;
            if (!styleMap[pKey]) styleMap[pKey] = { pluginKey: pKey, count: 0, bytes: 0 };
            styleMap[pKey].count += 1;
            styleMap[pKey].bytes += (st.textContent ? st.textContent.length : 0);
        }
        const pluginStyles = Object.values(styleMap);

        const preloadApi = typeof window !== "undefined"
            ? (window.__ctmRendererMem || window.__sitoolsRendererMem || null)
            : null;
        const preloadMem = (preloadApi && typeof preloadApi.getMemoryBreakdown === "function")
            ? preloadApi.getMemoryBreakdown()
            : null;

        return {
            used: mem && typeof mem.usedJSHeapSize === "number" ? mem.usedJSHeapSize : 0,
            total: mem && typeof mem.totalJSHeapSize === "number" ? mem.totalJSHeapSize : 0,
            dom: totalDomWithShadow,
            mediaBytes,
            imageCount,
            videoCount,
            modules,
            pluginStyles,
            preloadMem,
        };
    } catch {
        return null;
    }
}`;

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

async function probeWebContentsHeap(
    wc: WebContents,
    includeModules: boolean,
    knownThirdPartyPlugins: readonly string[],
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
        const script = includeModules
            ? `(${DEEP_PROBE_DETAILED_SCRIPT_BODY})(${JSON.stringify(knownThirdPartyPlugins)})`
            : DEEP_PROBE_BASIC_SCRIPT;
        void wc.executeJavaScript(script, false).then(
            res => {
                if (isRecord(res)) {
                    done({
                        used: typeof res.used === "number" && Number.isFinite(res.used) ? res.used : 0,
                        total: typeof res.total === "number" && Number.isFinite(res.total) ? res.total : 0,
                        dom: typeof res.dom === "number" && Number.isFinite(res.dom) ? Math.trunc(res.dom) : 0,
                        mediaBytes: typeof res.mediaBytes === "number" && Number.isFinite(res.mediaBytes) ? Math.max(0, Math.round(res.mediaBytes)) : 0,
                        imageCount: typeof res.imageCount === "number" && Number.isFinite(res.imageCount) ? Math.max(0, Math.trunc(res.imageCount)) : 0,
                        videoCount: typeof res.videoCount === "number" && Number.isFinite(res.videoCount) ? Math.max(0, Math.trunc(res.videoCount)) : 0,
                        modules: includeModules ? sanitizeModules(res.modules) : [],
                        pluginStyles: includeModules ? sanitizePluginStyles(res.pluginStyles) : [],
                        preloadMem: sanitizePreloadMem(res.preloadMem),
                    });
                }
                else {
                    done(null);
                }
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
    }

    isNativeDevToolsLoaded(): boolean {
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
            const pluginsDir = this.ctx.pluginsDir;
            if (pluginsDir) {
                const ndtDir = path.join(pluginsDir, "NativeDevTools");
                if (
                    fs.existsSync(path.join(ndtDir, "NativeDevTools.dll"))
                    && !fs.existsSync(path.join(ndtDir, ".disabled"))
                ) {
                    return true;
                }
            }
        }
        catch {}
        return false;
    }

    private getLoadedThirdPartyPluginNames(): string[] {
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
            const pluginsDir = this.ctx.pluginsDir;
            if (pluginsDir && fs.existsSync(pluginsDir)) {
                for (const entry of fs.readdirSync(pluginsDir, { withFileTypes: true })) {
                    if (!entry.isDirectory() || ignore.has(entry.name.toLowerCase())) {
                        continue;
                    }
                    const dirPath = path.join(pluginsDir, entry.name);
                    if (!fs.existsSync(path.join(dirPath, ".disabled")) && fs.existsSync(path.join(dirPath, "clover.json"))) {
                        names.add(entry.name);
                    }
                }
            }
        }
        catch {}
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
                    const thirdPartyNames = this.getLoadedThirdPartyPluginNames();
                    const probeResults = await Promise.allSettled(
                        toProbe.map(async meta => ({
                            id: meta.wc.id,
                            res: await probeWebContentsHeap(meta.wc, meta.classified.category !== "pool", thirdPartyNames),
                        })),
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

            // 按渲染进程 PID 聚合 preload 原生内存细分与全界面位图
            const rendererMemByPid = new Map<number, TaskManagerRendererMemoryBreakdown>();
            for (const meta of wcMetaList) {
                if (meta.pid <= 0) continue;
                const deep = deepMap.get(meta.wc.id);
                if (!deep) continue;
                const existing = rendererMemByPid.get(meta.pid);
                if (deep.preloadMem) {
                    const prevActive = existing?.activeDomMediaBytes ?? 0;
                    rendererMemByPid.set(meta.pid, {
                        ...deep.preloadMem,
                        v8UsedHeapBytes: deep.preloadMem.v8UsedHeapBytes || deep.used,
                        v8TotalHeapBytes: deep.preloadMem.v8TotalHeapBytes || deep.total,
                        activeDomMediaBytes: prevActive + deep.mediaBytes,
                    });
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
                    nativeDevToolsLoaded: this.isNativeDevToolsLoaded(),
                    systemTotalMemBytes: os.totalmem(),
                    systemFreeMemBytes: os.freemem(),
                    cpuCores: Math.max(1, os.cpus().length),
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
                    nativeDevToolsLoaded: this.isNativeDevToolsLoaded(),
                    systemTotalMemBytes: os.totalmem(),
                    systemFreeMemBytes: os.freemem(),
                    cpuCores: Math.max(1, os.cpus().length),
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
