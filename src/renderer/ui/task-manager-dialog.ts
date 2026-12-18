import type { CloverPluginInfo } from "@clovernt/sdk";
import type { CloverStyleHandle } from "clover:renderer";
import type {
    TaskManagerActionRequest,
    TaskManagerConfig,
    TaskManagerProcessItem,
    TaskManagerSnapshot,
    TaskManagerWindowItem,
    TaskManagerWindowModule,
} from "../../shared";
import type { DockableWindowHandle } from "./dockable-dialog";

import { dom, runtime, ui } from "clover:renderer";
import { taskManagerApi } from "../bridge-client";
import { createDockableWindow } from "./dockable-dialog";

const STYLE_ID = "clovernt-task-manager-styles";
const MAX_HISTORY_POINTS = 60;

export const TASK_MANAGER_ICON_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="15" rx="2.5"/><path d="M6.5 12.5h2.6l1.7-4 2.4 7 1.6-3h2.7"/><path d="M8.5 21h7"/></svg>`;

const ICON_QQ_BADGE = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true"><path d="M12 3.2c-3.8 0-6.2 2.8-6.2 6.8 0 .7.1 1.4.2 2-.9 1.1-1.5 2.5-1.5 3.6 0 .8.4 1.2.9 1.1.5-.1 1-.7 1.3-1.4.6 1.5 1.8 2.6 3.3 3-.4.4-.9.7-1.6.9-.6.2-.7.8-.1 1 .9.3 2.2.3 3.7-.1 1.5.4 2.8.4 3.7.1.6-.2.5-.8-.1-1-.7-.2-1.2-.5-1.6-.9 1.5-.4 2.7-1.5 3.3-3 .3.7.8 1.3 1.3 1.4.5.1.9-.3.9-1.1 0-1.1-.6-2.5-1.5-3.6.1-.6.2-1.3.2-2 0-4-2.4-6.8-6.2-6.8Z" fill="currentColor" opacity="0.95"/><path d="M8.7 12.2h1.6l1.1-2.5 1.5 4.2 1-1.7h1.6" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICON_SEARCH = `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.2" cy="7.2" r="4.6"/><path d="m10.8 10.8 2.8 2.8"/></svg>`;
const ICON_NAV_PROC = `<svg viewBox="0 0 18 18" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="2.5" width="5.2" height="5.2" rx="1.4"/><rect x="10.3" y="2.5" width="5.2" height="5.2" rx="1.4"/><rect x="2.5" y="10.3" width="5.2" height="5.2" rx="1.4"/><rect x="10.3" y="10.3" width="5.2" height="5.2" rx="1.4"/></svg>`;
const ICON_NAV_WIN = `<svg viewBox="0 0 18 18" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="3.2" width="13" height="11.6" rx="2"/><path d="M2.5 6.8h13"/><circle cx="5.2" cy="5" r="0.6" fill="currentColor" stroke="none"/><circle cx="7.4" cy="5" r="0.6" fill="currentColor" stroke="none"/></svg>`;
const ICON_NAV_PLUGIN = `<svg viewBox="0 0 18 18" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.2 3.2a1.7 1.7 0 0 1 2.4 0l2.2 2.2a1.7 1.7 0 0 1 0 2.4l-1.5 1.5 1.1 1.1a1.2 1.2 0 0 1 0 1.7l-2.3 2.3a1.2 1.2 0 0 1-1.7 0l-1.1-1.1-1.5 1.5a1.7 1.7 0 0 1-2.4 0L3.2 12.6a1.7 1.7 0 0 1 0-2.4l1.5-1.5-1.1-1.1a1.2 1.2 0 0 1 0-1.7l2.3-2.3a1.2 1.2 0 0 1 1.7 0l1.1 1.1 1.5-1.5Z"/></svg>`;
const ICON_NAV_PERF = `<svg viewBox="0 0 18 18" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 10.5h3l2-5.2 2.8 8.2 2.1-4.5H16"/></svg>`;
const ICON_FOLDER = `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4.3A1.3 1.3 0 0 1 3.3 3h2.9l1.4 1.5h5.1A1.3 1.3 0 0 1 14 5.8v5.9A1.3 1.3 0 0 1 12.7 13H3.3A1.3 1.3 0 0 1 2 11.7V4.3Z"/></svg>`;
const ICON_POWER = `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.4v4.8"/><path d="M4.8 4.4a5.2 5.2 0 1 0 6.4 0"/></svg>`;
const ICON_TRIM = `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.2v3.3m0 5v3.3M2.2 8h3.3m5 0h3.3"/><circle cx="8" cy="8" r="2.1"/></svg>`;
const ICON_CACHE = `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4.5h10M5.8 4.5V3.3a1 1 0 0 1 1-1h2.4a1 1 0 0 1 1 1v1.2M4.3 4.5l.6 8.2a1.2 1.2 0 0 0 1.2 1.1h3.8a1.2 1.2 0 0 0 1.2-1.1l.6-8.2"/></svg>`;
const ICON_REFRESH = `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.3 4.7v3.3H10"/><path d="M2.7 11.3V8H6"/><path d="M3.7 6a4.7 4.7 0 0 1 7.7-1.3L13.3 8M2.7 8l1.9 3.3A4.7 4.7 0 0 0 12.3 10"/></svg>`;
const ICON_EYE = `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.8 8s2.4-4 6.2-4 6.2 4 6.2 4-2.4 4-6.2 4-6.2-4-6.2-4Z"/><circle cx="8" cy="8" r="1.8"/></svg>`;
const ICON_EYE_OFF = `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.2 2.2 13.8 13.8"/><path d="M6.6 6.7a1.8 1.8 0 0 0 2.6 2.6"/><path d="M9.8 4.3A6.6 6.6 0 0 1 14.2 8s-1.2 2-3.2 3.1M6.3 11.7A6.6 6.6 0 0 1 1.8 8s1.1-1.9 3-3"/></svg>`;
const ICON_TREE_TOGGLE = `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h10M5.5 8h7.5M5.5 12h7.5"/><circle cx="3" cy="8" r="0.8" fill="currentColor" stroke="none"/><circle cx="3" cy="12" r="0.8" fill="currentColor" stroke="none"/></svg>`;
const ICON_CHEVRON = `<svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 4.4 6 7.4l2.8-3"/></svg>`;
const ICON_FILTER = `<svg viewBox="0 0 14 14" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h10L8.2 7.4v3.4l-2.4 1V7.4L2 3Z"/></svg>`;
const ICON_FOCUS = `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 5.5V3.5a1 1 0 0 1 1-1h2M10.5 2.5h2a1 1 0 0 1 1 1v2M13.5 10.5v2a1 1 0 0 1-1 1h-2M5.5 13.5h-2a1 1 0 0 1-1-1v-2"/><circle cx="8" cy="8" r="1.7"/></svg>`;
const ICON_RELOAD = `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.3-3.4L13 6"/><path d="M13 2.8V6H9.8"/></svg>`;
const ICON_DEVTOOLS = `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.2 4.5 2 8l3.2 3.5M10.8 4.5 14 8l-3.2 3.5M9.2 3.2 6.8 12.8"/></svg>`;
const ICON_CLOSE_WIN = `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4.2 4.2 11.8 11.8M11.8 4.2 4.2 11.8"/></svg>`;
const ICON_DIALOG_CLOSE = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>`;
const ICON_PAUSE = `<svg viewBox="0 0 14 14" width="11" height="11" fill="currentColor" aria-hidden="true"><rect x="3" y="2.5" width="2.6" height="9" rx="0.8"/><rect x="8.4" y="2.5" width="2.6" height="9" rx="0.8"/></svg>`;
const ICON_PLAY = `<svg viewBox="0 0 14 14" width="11" height="11" fill="currentColor" aria-hidden="true"><path d="M4 2.6a.6.6 0 0 1 .9-.5l6.8 4.4a.6.6 0 0 1 0 1L4.9 11.9a.6.6 0 0 1-.9-.5V2.6Z"/></svg>`;
const ICON_PROC_RENDERER = `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.8" width="12" height="10.4" rx="1.8"/><path d="M2 6h12"/></svg>`;
const ICON_PROC_BROWSER = `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="10" height="10" rx="2"/><circle cx="8" cy="8" r="2"/></svg>`;
const ICON_PROC_GPU = `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.2" y="4.2" width="11.6" height="7.6" rx="1.6"/><circle cx="6.2" cy="8" r="1.7"/><path d="M10 6.5h2M10 9.5h2"/></svg>`;
const ICON_PROC_UTILITY = `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="5.5"/><path d="M2.8 8h10.4M8 2.5a8 8 0 0 1 0 11M8 2.5a8 8 0 0 0 0 11"/></svg>`;

type TaskTab = "processes" | "windows" | "plugins" | "performance";
type SortField = "memory" | "cpu" | "media" | "name" | "pid";
type SortDir = "desc" | "asc";

interface HistorySample {
    ts: number;
    cpu: number;
    memPrivateMB: number;
    memWorkingMB: number;
    mediaMB: number;
    heapTotalMB: number;
    heapMainMB: number;
    heapRendererMB: number;
}

const TASK_MANAGER_CSS = `
.ctm-nav-btn {
    position: relative;
    container-type: size;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    width: 36px;
    height: 36px;
    margin: 0 auto 4px;
    padding: 0;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--icon_primary, var(--text_primary, #1c1a28));
    cursor: pointer;
    box-sizing: border-box;
    -webkit-app-region: no-drag;
    transition: background-color 0.14s ease, color 0.14s ease;
}

.ctm-nav-btn:hover {
    background: var(--overlay_hover, rgba(0, 0, 0, 0.06));
    color: var(--brand_standard, #0099ff);
}

.ctm-nav-btn[data-folder-active="true"] {
    background: var(--overlay_active, rgba(0, 153, 255, 0.12));
    color: var(--brand_standard, #0099ff);
}

.ctm-nav-btn__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    flex-shrink: 0;
}

.ctm-nav-btn__label {
    display: none;
    font-size: 10px;
    font-weight: 500;
    line-height: 13px;
    white-space: nowrap;
    max-width: 64px;
    overflow: hidden;
    text-overflow: ellipsis;
}

@container (min-height: 50px) {
    .ctm-nav-btn__label {
        display: block;
    }
}

dialog.ctm-dialog {
    padding: 0;
    border: none;
    background: transparent;
    color: inherit;
    width: min(860px, calc(100vw - 36px));
    max-width: min(860px, calc(100vw - 36px));
    height: min(640px, calc(100vh - 48px));
    max-height: calc(100vh - 48px);
    overflow: visible;
}

dialog.ctm-dialog[open] {
    display: flex;
}

dialog.ctm-dialog::backdrop {
    background: transparent;
    pointer-events: none;
}

.ctm-shell {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    border-radius: 14px;
    border: 1px solid var(--border_dark, rgba(128, 128, 128, 0.18));
    background: linear-gradient(
        160deg,
        color-mix(in srgb, var(--brand_standard, #0099ff) 6%, var(--bg_bottom_standard, #f4f7fb)) 0%,
        var(--bg_bottom_standard, #f4f7fb) 36%,
        var(--bg_bottom_standard, #f4f7fb) 100%
    );
    color: var(--text_primary, #1f2329);
    box-shadow: 0 16px 44px rgba(0, 0, 0, 0.18);
    overflow: hidden;
    font-family: "Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
    font-size: 12px;
    box-sizing: border-box;
    user-select: none;
}

.ctm-shell,
.ctm-shell * {
    box-sizing: border-box;
}

/* ── Top Titlebar (Argus centered search + QQ brand crest) ── */
.ctm-header {
    display: grid;
    grid-template-columns: 1fr minmax(180px, 310px) 1fr;
    align-items: center;
    gap: 10px;
    height: 44px;
    padding: 0 12px;
    border-bottom: 1px solid var(--border_dark, rgba(128, 128, 128, 0.1));
    background: color-mix(in srgb, var(--bg_top_light, #ffffff) 64%, transparent);
    flex-shrink: 0;
}

.ctm-brand {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
}

.ctm-brand-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border-radius: 7px;
    background: linear-gradient(135deg, var(--brand_standard, #0099ff) 0%, #5b7cfa 100%);
    color: #ffffff;
    box-shadow: 0 2px 8px color-mix(in srgb, var(--brand_standard, #0099ff) 32%, transparent);
    flex-shrink: 0;
}

.ctm-brand-title {
    font-size: 13px;
    font-weight: 700;
    letter-spacing: -0.01em;
    color: var(--text_primary, #1f2329);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.ctm-search-box {
    position: relative;
    display: flex;
    align-items: center;
    width: 100%;
    height: 28px;
    border-radius: 999px;
    border: 1px solid var(--border_dark, rgba(128, 128, 128, 0.2));
    background: color-mix(in srgb, var(--bg_top_light, #ffffff) 86%, transparent);
    padding: 0 26px 0 28px;
    transition: border-color 0.14s ease, box-shadow 0.14s ease, background-color 0.14s ease;
}

.ctm-search-box:focus-within {
    border-color: color-mix(in srgb, var(--brand_standard, #0099ff) 70%, transparent);
    box-shadow: 0 0 0 2.5px color-mix(in srgb, var(--brand_standard, #0099ff) 14%, transparent);
    background: var(--bg_top_light, #ffffff);
}

.ctm-search-icon {
    position: absolute;
    left: 10px;
    display: inline-flex;
    color: var(--text_secondary, #7a808d);
    pointer-events: none;
}

.ctm-search-input {
    width: 100%;
    height: 100%;
    border: none;
    background: transparent;
    color: var(--text_primary, #1f2329);
    font-size: 12px;
    outline: none;
    user-select: text;
}

.ctm-search-input::placeholder {
    color: var(--text_secondary, #8c92a0);
}

.ctm-search-clear {
    position: absolute;
    right: 6px;
    display: none;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    border: none;
    border-radius: 999px;
    background: transparent;
    color: var(--text_secondary, #7a808d);
    cursor: pointer;
    padding: 0;
}

.ctm-search-clear[data-show="true"] {
    display: inline-flex;
}

.ctm-search-clear:hover {
    background: var(--overlay_hover, rgba(128, 128, 128, 0.14));
    color: var(--text_primary, #1f2329);
}

.ctm-header-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    flex-shrink: 0;
}

.ctm-close-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--text_secondary, #777);
    cursor: pointer;
    transition: background-color 0.14s ease, color 0.14s ease;
}

.ctm-close-btn:hover {
    background: rgba(239, 68, 68, 0.14);
    color: #ef4444;
}

/* ── Main Split Layout (Left Rail + Right Workspace) ── */
.ctm-body {
    display: flex;
    flex: 1;
    min-height: 0;
    overflow: hidden;
}

.ctm-rail {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    width: 108px;
    padding: 10px 7px;
    border-right: 1px solid var(--border_dark, rgba(128, 128, 128, 0.1));
    background: color-mix(in srgb, var(--bg_top_light, #ffffff) 44%, transparent);
    flex-shrink: 0;
}

.ctm-rail-group {
    display: flex;
    flex-direction: column;
    gap: 3px;
}

.ctm-rail-sep {
    height: 1px;
    margin: 6px 6px;
    background: var(--border_dark, rgba(128, 128, 128, 0.12));
}

.ctm-rail-item {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 34px;
    padding: 0 10px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--text_secondary, #5a606c);
    font-size: 12.5px;
    font-weight: 500;
    cursor: pointer;
    text-align: left;
    transition: background-color 0.14s ease, color 0.14s ease;
}

.ctm-rail-item:hover:not(:disabled) {
    background: var(--overlay_hover, rgba(128, 128, 128, 0.1));
    color: var(--text_primary, #1f2329);
}

.ctm-rail-item[data-active="true"] {
    background: color-mix(in srgb, var(--brand_standard, #0099ff) 12%, var(--bg_top_light, #ffffff));
    color: var(--brand_standard, #0099ff);
    font-weight: 600;
}

.ctm-rail-item[data-active="true"]::before {
    content: "";
    position: absolute;
    left: 2px;
    top: 8px;
    bottom: 8px;
    width: 3px;
    border-radius: 999px;
    background: var(--brand_standard, #0099ff);
}

.ctm-rail-item--action {
    height: 30px;
    font-size: 11.5px;
    color: var(--text_secondary, #6b7280);
}

.ctm-rail-item:disabled {
    opacity: 0.45;
    cursor: default;
}

.ctm-rail-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    flex-shrink: 0;
}

.ctm-rail-label {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

/* ── Right Workspace ── */
.ctm-workspace {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    min-height: 0;
    padding: 10px 14px 10px;
    gap: 10px;
    overflow: hidden;
}

.ctm-page-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-shrink: 0;
}

.ctm-page-title-wrap {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
}

.ctm-page-title {
    font-size: 17px;
    font-weight: 700;
    line-height: 22px;
    letter-spacing: -0.02em;
    color: var(--text_primary, #1f2329);
}

.ctm-page-sub {
    font-size: 11px;
    color: var(--text_secondary, #7a808d);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
}

.ctm-tool-cluster {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-shrink: 0;
}

.ctm-tool-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    height: 28px;
    min-width: 28px;
    padding: 0 8px;
    border-radius: 7px;
    border: 1px solid var(--border_dark, rgba(128, 128, 128, 0.16));
    background: color-mix(in srgb, var(--bg_top_light, #ffffff) 82%, transparent);
    color: var(--text_secondary, #5a606c);
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.ctm-tool-btn--icon {
    padding: 0;
    width: 28px;
}

.ctm-tool-btn:hover:not(:disabled) {
    background: var(--overlay_hover, rgba(128, 128, 128, 0.12));
    color: var(--text_primary, #1f2329);
}

.ctm-tool-btn[data-active="true"] {
    border-color: color-mix(in srgb, var(--brand_standard, #0099ff) 42%, transparent);
    background: color-mix(in srgb, var(--brand_standard, #0099ff) 12%, var(--bg_top_light, #ffffff));
    color: var(--brand_standard, #0099ff);
}

.ctm-tool-btn:disabled {
    opacity: 0.45;
    cursor: default;
}

/* ── Top 4 Live Sparkline Metric Cards (Argus Signature) ── */
.ctm-sparkstrip {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
    flex-shrink: 0;
}

.ctm-sparkcard {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 8px 10px 0;
    height: 92px;
    border-radius: 10px;
    border: 1px solid var(--border_dark, rgba(128, 128, 128, 0.14));
    background: color-mix(in srgb, var(--bg_top_light, #ffffff) 88%, transparent);
    overflow: hidden;
    cursor: pointer;
    text-align: left;
    transition: border-color 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease;
}

.ctm-sparkcard:hover {
    border-color: color-mix(in srgb, var(--brand_standard, #0099ff) 36%, transparent);
    box-shadow: 0 3px 12px rgba(0, 0, 0, 0.05);
}

.ctm-sparkcard[data-active="true"] {
    border-color: color-mix(in srgb, var(--brand_standard, #0099ff) 55%, transparent);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--brand_standard, #0099ff) 25%, transparent);
}

.ctm-sparkcard__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
}

.ctm-sparkcard__title {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 11px;
    font-weight: 600;
    color: var(--text_secondary, #646a73);
}

.ctm-sparkcard__dot {
    width: 6px;
    height: 6px;
    border-radius: 999px;
    flex-shrink: 0;
}

.ctm-sparkcard__ceil {
    font-size: 10px;
    color: var(--text_secondary, #8c92a0);
    font-variant-numeric: tabular-nums;
}

.ctm-sparkcard__val-row {
    display: flex;
    align-items: baseline;
    gap: 3px;
    margin-top: 2px;
    min-width: 0;
}

.ctm-sparkcard__val {
    font-size: 20px;
    font-weight: 400;
    line-height: 23px;
    letter-spacing: -0.02em;
    color: var(--text_primary, #1f2329);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
}

.ctm-sparkcard__unit {
    font-size: 11px;
    font-weight: 500;
    color: var(--text_secondary, #7a808d);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.ctm-sparkcard__sub {
    font-size: 10px;
    line-height: 14px;
    color: var(--text_secondary, #7a808d);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.ctm-sparkcard__chart {
    width: calc(100% + 20px);
    height: 22px;
    margin: 2px -10px 0;
    display: block;
    flex-shrink: 0;
}

/* ── Argus Data Grid Card ── */
.ctm-table-card {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    border-radius: 10px;
    border: 1px solid var(--border_dark, rgba(128, 128, 128, 0.16));
    background: color-mix(in srgb, var(--bg_top_light, #ffffff) 92%, transparent);
    overflow: hidden;
}

.ctm-grid-head {
    display: grid;
    grid-template-columns: minmax(180px, 1fr) 62px 66px 90px 136px 96px;
    align-items: stretch;
    border-bottom: 1px solid var(--border_dark, rgba(128, 128, 128, 0.14));
    background: color-mix(in srgb, var(--brand_standard, #0099ff) 4%, var(--bg_top_light, #ffffff));
    flex-shrink: 0;
}

.ctm-th {
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    padding: 6px 8px 5px;
    border: none;
    background: transparent;
    color: var(--text_secondary, #6b7280);
    text-align: right;
    cursor: pointer;
    min-width: 0;
    transition: background-color 0.12s ease;
}

.ctm-th:hover {
    background: var(--overlay_hover, rgba(128, 128, 128, 0.08));
}

.ctm-th--name {
    text-align: left;
    padding-left: 12px;
}

.ctm-th--static {
    cursor: default;
}

.ctm-th--static:hover {
    background: transparent;
}

.ctm-th__total {
    font-size: 12.5px;
    font-weight: 600;
    line-height: 16px;
    color: var(--text_primary, #1f2329);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.ctm-th__total--filter {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 11.5px;
    font-weight: 600;
    color: var(--brand_standard, #0099ff);
}

.ctm-th__label {
    font-size: 10.5px;
    font-weight: 500;
    line-height: 14px;
    color: var(--text_secondary, #7a808d);
    white-space: nowrap;
}

.ctm-th[data-sorted="true"] .ctm-th__label {
    color: var(--brand_standard, #0099ff);
    font-weight: 600;
}

.ctm-table-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
}

.ctm-table-body::-webkit-scrollbar {
    width: 6px;
}

.ctm-table-body::-webkit-scrollbar-thumb {
    border-radius: 999px;
    background: rgba(128, 128, 128, 0.24);
}

.ctm-row {
    display: grid;
    grid-template-columns: minmax(180px, 1fr) 62px 66px 90px 136px 96px;
    align-items: center;
    min-height: 34px;
    border-bottom: 1px solid color-mix(in srgb, var(--border_dark, rgba(128, 128, 128, 0.12)) 55%, transparent);
    transition: background-color 0.1s ease;
}

.ctm-row:hover {
    background: color-mix(in srgb, var(--brand_standard, #0099ff) 5%, transparent);
}

.ctm-row--root {
    min-height: 38px;
    background: color-mix(in srgb, var(--brand_standard, #0099ff) 4%, transparent);
    font-weight: 600;
}

.ctm-row--root:hover {
    background: color-mix(in srgb, var(--brand_standard, #0099ff) 8%, transparent);
}

.ctm-row--child {
    min-height: 32px;
}

.ctm-row--module {
    min-height: 28px;
    background: color-mix(in srgb, var(--fill_standard_secondary, rgba(128, 128, 128, 0.05)) 42%, transparent);
}

.ctm-row--module-plugin {
    background: color-mix(in srgb, #7c6cff 4.5%, transparent);
}

.ctm-row--module-third-party {
    background: color-mix(in srgb, #14b8a6 5%, transparent);
}

.ctm-row--module:hover {
    background: color-mix(in srgb, var(--brand_standard, #0099ff) 7%, transparent);
}

.ctm-row--pool {
    opacity: 0.78;
}

.ctm-row--pool:hover {
    opacity: 1;
}

.ctm-cell {
    display: flex;
    align-items: center;
    height: 100%;
    padding: 4px 8px;
    min-width: 0;
    font-variant-numeric: tabular-nums;
}

.ctm-cell--name {
    gap: 6px;
    padding-left: 10px;
}

.ctm-cell--lvl1 {
    padding-left: 24px;
}

.ctm-cell--lvl2 {
    position: relative;
    padding-left: 46px;
}

.ctm-cell--lvl2::before {
    content: "";
    position: absolute;
    left: 33px;
    top: 0;
    bottom: 0;
    width: 1px;
    background: var(--border_dark, rgba(128, 128, 128, 0.16));
}

.ctm-cell--lvl3 {
    position: relative;
    padding-left: 68px;
}

.ctm-cell--lvl3::before {
    content: "";
    position: absolute;
    left: 33px;
    top: 0;
    bottom: 0;
    width: 1px;
    background: var(--border_dark, rgba(128, 128, 128, 0.14));
}

.ctm-cell--lvl3::after {
    content: "";
    position: absolute;
    left: 54px;
    top: 0;
    bottom: 0;
    width: 1px;
    background: var(--border_dark, rgba(128, 128, 128, 0.16));
}

.ctm-cell--flat-mod {
    position: relative;
    padding-left: 36px;
}

.ctm-cell--flat-mod::before {
    content: "";
    position: absolute;
    left: 19px;
    top: 0;
    bottom: 0;
    width: 1px;
    background: var(--border_dark, rgba(128, 128, 128, 0.16));
}

.ctm-cell--num {
    justify-content: flex-end;
    font-size: 12px;
    color: var(--text_primary, #1f2329);
    white-space: nowrap;
}

.ctm-cell--pid {
    justify-content: flex-end;
    font-size: 11px;
    color: var(--text_secondary, #7a808d);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    white-space: nowrap;
}

.ctm-cell--detail {
    justify-content: flex-end;
    font-size: 11px;
    color: var(--text_secondary, #7a808d);
    overflow: hidden;
}

.ctm-ellipsis {
    display: block;
    max-width: 100%;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.ctm-cell--detail-warn {
    color: #d97706;
    font-weight: 600;
}

.ctm-cell--detail-hot {
    color: #dc2626;
    font-weight: 600;
}

.ctm-cell--actions {
    justify-content: flex-end;
    gap: 2px;
    padding-right: 8px;
}

.ctm-heat {
    font-weight: 500;
    border-left: 1px solid color-mix(in srgb, var(--border_dark, rgba(128, 128, 128, 0.08)) 65%, transparent);
}

.ctm-heat--1 {
    background: color-mix(in srgb, #f59e0b 9%, transparent);
}

.ctm-heat--2 {
    background: color-mix(in srgb, #f59e0b 17%, transparent);
}

.ctm-heat--3 {
    background: color-mix(in srgb, #f97316 24%, transparent);
    font-weight: 600;
}

.ctm-heat--4 {
    background: color-mix(in srgb, #ef4444 24%, transparent);
    color: #dc2626;
    font-weight: 600;
}

.ctm-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    padding: 0;
    border: none;
    border-radius: 5px;
    background: transparent;
    color: var(--text_secondary, #7a808d);
    cursor: pointer;
    flex-shrink: 0;
    transition: transform 0.14s ease, background-color 0.12s ease, color 0.12s ease;
}

.ctm-chevron:hover {
    background: var(--overlay_hover, rgba(128, 128, 128, 0.14));
    color: var(--text_primary, #1f2329);
}

.ctm-chevron[data-collapsed="true"] {
    transform: rotate(-90deg);
}

.ctm-chevron-spacer {
    width: 18px;
    height: 18px;
    flex-shrink: 0;
}

.ctm-row-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    border-radius: 6px;
    flex-shrink: 0;
}

.ctm-row-icon--qq {
    background: linear-gradient(135deg, var(--brand_standard, #0099ff) 0%, #5b7cfa 100%);
    color: #ffffff;
}

.ctm-row-icon--renderer {
    background: color-mix(in srgb, #3b82f6 14%, transparent);
    color: #2563eb;
}

.ctm-row-icon--browser {
    background: color-mix(in srgb, #8b5cf6 14%, transparent);
    color: #7c3aed;
}

.ctm-row-icon--gpu {
    background: color-mix(in srgb, #f59e0b 15%, transparent);
    color: #d97706;
}

.ctm-row-icon--utility {
    background: color-mix(in srgb, #14b8a6 15%, transparent);
    color: #0d9488;
}

.ctm-row-icon--plugin-js {
    background: color-mix(in srgb, #7c6cff 15%, transparent);
    color: #6d5dfc;
}

.ctm-row-icon--plugin-mixed {
    background: color-mix(in srgb, #14b8a6 15%, transparent);
    color: #0d9488;
}

.ctm-row-icon--plugin-native {
    background: color-mix(in srgb, #f59e0b 15%, transparent);
    color: #d97706;
}

.ctm-row-icon--plugin-off {
    background: var(--fill_standard_secondary, rgba(128, 128, 128, 0.14));
    color: var(--text_secondary, #8c92a0);
}

.ctm-row-icon img {
    width: 14px;
    height: 14px;
    border-radius: 3px;
    object-fit: cover;
    display: block;
}

.ctm-row--disabled-plugin {
    opacity: 0.64;
}

.ctm-row--disabled-plugin:hover {
    opacity: 0.92;
}

.ctm-act-btn--enable:hover:not(:disabled) {
    background: color-mix(in srgb, #10b981 16%, transparent);
    color: #059669;
}

.ctm-dot {
    width: 7px;
    height: 7px;
    border-radius: 999px;
    flex-shrink: 0;
}

.ctm-dot--main { background: #3b82f6; }
.ctm-dot--chat { background: #06b6d4; }
.ctm-dot--setting { background: #8b5cf6; }
.ctm-dot--media { background: #ec4899; }
.ctm-dot--forward { background: #f59e0b; }
.ctm-dot--pool { background: #94a3b8; }
.ctm-dot--webview { background: #14b8a6; }
.ctm-dot--devtools { background: #64748b; }
.ctm-dot--other { background: #9ca3af; }

.ctm-mod-dot {
    width: 6px;
    height: 6px;
    flex-shrink: 0;
}

.ctm-mod-dot--plugin {
    background: #7c6cff;
    border-radius: 1.5px;
    transform: rotate(45deg);
}

.ctm-mod-dot--third-party {
    background: #14b8a6;
    border-radius: 1.5px;
    transform: rotate(45deg);
}

.ctm-mod-dot--native {
    border-radius: 999px;
    border: 1.5px solid #0ea5e9;
    background: transparent;
    box-sizing: border-box;
}

.ctm-mod-dot--other {
    border-radius: 999px;
    background: #94a3b8;
    opacity: 0.7;
}

.ctm-mod-dot--mem {
    border-radius: 999px;
    background: #8b5cf6;
}

.ctm-name-stack {
    display: flex;
    flex-direction: column;
    min-width: 0;
    flex: 1;
}

.ctm-name-line {
    display: flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
}

.ctm-name-text {
    font-size: 12px;
    line-height: 16px;
    color: var(--text_primary, #1f2329);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    flex: 0 1 auto;
    min-width: 0;
}

.ctm-count-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 18px;
    height: 16px;
    padding: 0 5px;
    border-radius: 999px;
    background: var(--fill_standard_secondary, rgba(128, 128, 128, 0.14));
    color: var(--text_secondary, #646a73);
    font-size: 10px;
    font-weight: 600;
    flex-shrink: 0;
}

.ctm-muted-tag {
    font-size: 10.5px;
    font-weight: 400;
    color: var(--text_secondary, #8c92a0);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    flex: 0 999 auto;
    min-width: 0;
}

.ctm-subline {
    font-size: 10px;
    line-height: 13px;
    color: var(--text_secondary, #8c92a0);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.ctm-badge {
    display: inline-flex;
    align-items: center;
    height: 16px;
    padding: 0 5px;
    border-radius: 999px;
    font-size: 9.5px;
    font-weight: 600;
    line-height: 1;
    flex-shrink: 0;
    background: var(--fill_standard_secondary, rgba(128, 128, 128, 0.12));
    color: var(--text_secondary, #6b7280);
}

.ctm-badge--focused {
    background: color-mix(in srgb, #10b981 16%, transparent);
    color: #059669;
}

.ctm-badge--visible {
    background: color-mix(in srgb, var(--brand_standard, #0099ff) 14%, transparent);
    color: var(--brand_standard, #0099ff);
}

.ctm-badge--plugin {
    background: color-mix(in srgb, #7c6cff 15%, transparent);
    color: #6d5dfc;
}

.ctm-badge--third-party {
    background: color-mix(in srgb, #14b8a6 16%, transparent);
    color: #0d9488;
}

.ctm-badge--minimized {
    background: color-mix(in srgb, #f59e0b 18%, transparent);
    color: #d97706;
}

.ctm-modrank-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.ctm-modrank-row {
    display: grid;
    grid-template-columns: minmax(140px, 1.3fr) minmax(90px, 1fr) 76px 110px 24px;
    align-items: center;
    gap: 8px;
    padding: 5px 8px;
    border-radius: 7px;
    background: color-mix(in srgb, var(--fill_standard_secondary, rgba(128, 128, 128, 0.06)) 75%, transparent);
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
}

.ctm-modrank-name {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
}

.ctm-modrank-bar-track {
    height: 6px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--fill_standard_secondary, rgba(128, 128, 128, 0.16)) 90%, transparent);
    overflow: hidden;
}

.ctm-modrank-bar-fill {
    height: 100%;
    border-radius: 999px;
    transition: width 0.22s ease;
}

.ctm-modrank-val {
    text-align: right;
    font-weight: 600;
    color: var(--text_primary, #1f2329);
    white-space: nowrap;
}

.ctm-modrank-sub {
    text-align: right;
    font-size: 10.5px;
    color: var(--text_secondary, #7a808d);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.ctm-act-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    padding: 0;
    border: none;
    border-radius: 5px;
    background: transparent;
    color: var(--text_secondary, #6b7280);
    cursor: pointer;
    transition: background-color 0.12s ease, color 0.12s ease;
}

.ctm-act-btn:hover:not(:disabled) {
    background: var(--overlay_hover, rgba(128, 128, 128, 0.16));
    color: var(--text_primary, #1f2329);
}

.ctm-act-btn--danger:hover:not(:disabled) {
    background: rgba(239, 68, 68, 0.14);
    color: #ef4444;
}

.ctm-act-btn:disabled {
    opacity: 0.25;
    cursor: not-allowed;
}

.ctm-mini-pill-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 22px;
    padding: 0 8px;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--brand_standard, #0099ff) 32%, transparent);
    background: color-mix(in srgb, var(--brand_standard, #0099ff) 10%, transparent);
    color: var(--brand_standard, #0099ff);
    font-size: 10.5px;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 0.14s ease;
}

.ctm-mini-pill-btn:hover:not(:disabled) {
    background: color-mix(in srgb, var(--brand_standard, #0099ff) 18%, transparent);
}

.ctm-mini-pill-btn:disabled {
    opacity: 0.5;
    cursor: default;
}

.ctm-shared-strip {
    padding: 6px 12px;
    border-bottom: 1px solid color-mix(in srgb, var(--brand_standard, #0099ff) 18%, transparent);
    background: color-mix(in srgb, var(--brand_standard, #0099ff) 6%, transparent);
    color: var(--text_secondary, #5a606c);
    font-size: 11px;
    line-height: 1.4;
    font-variant-numeric: tabular-nums;
}

.ctm-shared-strip strong {
    color: var(--text_primary, #1f2329);
    font-weight: 600;
}

.ctm-empty {
    padding: 40px 16px;
    text-align: center;
    color: var(--text_secondary, #7a808d);
    font-size: 12px;
}

/* ── Performance View (Live Area Charts + Breakdown) ── */
.ctm-perf-wrap {
    display: flex;
    flex-direction: column;
    gap: 10px;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding-right: 2px;
}

.ctm-perf-wrap::-webkit-scrollbar {
    width: 6px;
}

.ctm-perf-wrap::-webkit-scrollbar-thumb {
    border-radius: 999px;
    background: rgba(128, 128, 128, 0.24);
}

.ctm-perf-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
}

.ctm-perf-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 12px;
    border-radius: 10px;
    border: 1px solid var(--border_dark, rgba(128, 128, 128, 0.14));
    background: color-mix(in srgb, var(--bg_top_light, #ffffff) 90%, transparent);
}

.ctm-perf-card__head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
}

.ctm-perf-card__title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    font-weight: 600;
    color: var(--text_primary, #1f2329);
}

.ctm-perf-card__val {
    font-size: 17px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--text_primary, #1f2329);
}

.ctm-perf-card__meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 10.5px;
    color: var(--text_secondary, #7a808d);
    font-variant-numeric: tabular-nums;
}

.ctm-perf-svg {
    width: 100%;
    height: 112px;
    display: block;
    border-radius: 7px;
    background: color-mix(in srgb, var(--fill_standard_secondary, rgba(128, 128, 128, 0.08)) 65%, transparent);
}

.ctm-breakdown-card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 11px 12px;
    border-radius: 10px;
    border: 1px solid var(--border_dark, rgba(128, 128, 128, 0.14));
    background: color-mix(in srgb, var(--bg_top_light, #ffffff) 90%, transparent);
}

.ctm-bar {
    display: flex;
    width: 100%;
    height: 8px;
    border-radius: 999px;
    overflow: hidden;
    background: var(--fill_standard_secondary, rgba(128, 128, 128, 0.14));
    gap: 2px;
}

.ctm-bar__seg {
    height: 100%;
    min-width: 0;
    border-radius: 999px;
    transition: width 0.25s ease;
}

.ctm-breakdown-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
}

.ctm-breakdown-item {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px 8px;
    border-radius: 8px;
    background: color-mix(in srgb, var(--fill_standard_secondary, rgba(128, 128, 128, 0.07)) 75%, transparent);
}

.ctm-breakdown-item__lbl {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 10.5px;
    color: var(--text_secondary, #6b7280);
}

.ctm-breakdown-item__val {
    font-size: 13px;
    font-weight: 700;
    color: var(--text_primary, #1f2329);
    font-variant-numeric: tabular-nums;
}

.ctm-breakdown-item__sub {
    font-size: 10px;
    color: var(--text_secondary, #8c92a0);
    font-variant-numeric: tabular-nums;
}

/* ── Bottom Argus Status Bar ── */
.ctm-statusbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    height: 30px;
    padding: 0 12px;
    border-top: 1px solid var(--border_dark, rgba(128, 128, 128, 0.12));
    background: color-mix(in srgb, var(--bg_top_light, #ffffff) 68%, transparent);
    font-size: 11px;
    color: var(--text_secondary, #7a808d);
    flex-shrink: 0;
}

.ctm-status-left {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-variant-numeric: tabular-nums;
}

.ctm-status-right {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
}

.ctm-live-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 20px;
    padding: 0 7px;
    border-radius: 999px;
    border: 1px solid var(--border_dark, rgba(128, 128, 128, 0.16));
    background: color-mix(in srgb, var(--bg_top_light, #ffffff) 85%, transparent);
}

.ctm-live-dot {
    width: 6px;
    height: 6px;
    border-radius: 999px;
    background: #10b981;
    flex-shrink: 0;
}

.ctm-live-dot[data-paused="true"] {
    background: #f59e0b;
}

.ctm-status-select {
    border: none;
    background: transparent;
    color: var(--text_primary, #1f2329);
    font-size: 10.5px;
    font-weight: 500;
    outline: none;
    cursor: pointer;
    padding: 0;
}

.ctm-status-select option {
    background: var(--bg_top_light, #ffffff);
    color: var(--text_primary, #1f2329);
}

.ctm-status-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    padding: 0;
    border: 1px solid var(--border_dark, rgba(128, 128, 128, 0.16));
    border-radius: 6px;
    background: color-mix(in srgb, var(--bg_top_light, #ffffff) 85%, transparent);
    color: var(--text_secondary, #6b7280);
    cursor: pointer;
}

.ctm-status-btn:hover {
    background: var(--overlay_hover, rgba(128, 128, 128, 0.14));
    color: var(--text_primary, #1f2329);
}

.ctm-kbd {
    display: inline-flex;
    align-items: center;
    height: 20px;
    padding: 0 7px;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--brand_standard, #0099ff) 28%, transparent);
    background: color-mix(in srgb, var(--brand_standard, #0099ff) 9%, transparent);
    color: var(--brand_standard, #0099ff);
    font-size: 10px;
    font-weight: 600;
    white-space: nowrap;
}

/* ── Compact Narrow / Side-Docked Adaptation ── */
dialog.ctm-dialog[data-ctm-placement="right"] .ctm-rail,
dialog.ctm-dialog[data-ctm-placement="left"] .ctm-rail,
dialog.ctm-dialog[data-ctm-placement="bottom-right"] .ctm-rail {
    width: 46px;
    padding: 8px 5px;
}

dialog.ctm-dialog[data-ctm-placement="right"] .ctm-rail-item,
dialog.ctm-dialog[data-ctm-placement="left"] .ctm-rail-item,
dialog.ctm-dialog[data-ctm-placement="bottom-right"] .ctm-rail-item {
    justify-content: center;
    padding: 0;
}

dialog.ctm-dialog[data-ctm-placement="right"] .ctm-rail-label,
dialog.ctm-dialog[data-ctm-placement="left"] .ctm-rail-label,
dialog.ctm-dialog[data-ctm-placement="bottom-right"] .ctm-rail-label {
    display: none;
}

dialog.ctm-dialog[data-ctm-placement="right"] .ctm-header,
dialog.ctm-dialog[data-ctm-placement="left"] .ctm-header,
dialog.ctm-dialog[data-ctm-placement="bottom-right"] .ctm-header {
    grid-template-columns: auto minmax(120px, 1fr) auto;
}

dialog.ctm-dialog[data-ctm-placement="right"] .ctm-brand-title,
dialog.ctm-dialog[data-ctm-placement="left"] .ctm-brand-title,
dialog.ctm-dialog[data-ctm-placement="bottom-right"] .ctm-brand-title {
    display: none;
}

dialog.ctm-dialog[data-ctm-placement="right"] .ctm-sparkstrip,
dialog.ctm-dialog[data-ctm-placement="left"] .ctm-sparkstrip,
dialog.ctm-dialog[data-ctm-placement="bottom-right"] .ctm-sparkstrip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
}

dialog.ctm-dialog[data-ctm-placement="right"] .ctm-grid-head,
dialog.ctm-dialog[data-ctm-placement="left"] .ctm-grid-head,
dialog.ctm-dialog[data-ctm-placement="bottom-right"] .ctm-grid-head,
dialog.ctm-dialog[data-ctm-placement="right"] .ctm-row,
dialog.ctm-dialog[data-ctm-placement="left"] .ctm-row,
dialog.ctm-dialog[data-ctm-placement="bottom-right"] .ctm-row {
    grid-template-columns: minmax(130px, 1fr) 56px 84px 86px;
}

dialog.ctm-dialog[data-ctm-placement="right"] .ctm-col-pid,
dialog.ctm-dialog[data-ctm-placement="left"] .ctm-col-pid,
dialog.ctm-dialog[data-ctm-placement="bottom-right"] .ctm-col-pid,
dialog.ctm-dialog[data-ctm-placement="right"] .ctm-col-detail,
dialog.ctm-dialog[data-ctm-placement="left"] .ctm-col-detail,
dialog.ctm-dialog[data-ctm-placement="bottom-right"] .ctm-col-detail {
    display: none;
}

dialog.ctm-dialog[data-ctm-placement="right"] .ctm-perf-grid,
dialog.ctm-dialog[data-ctm-placement="left"] .ctm-perf-grid,
dialog.ctm-dialog[data-ctm-placement="bottom-right"] .ctm-perf-grid,
dialog.ctm-dialog[data-ctm-placement="right"] .ctm-breakdown-grid,
dialog.ctm-dialog[data-ctm-placement="left"] .ctm-breakdown-grid,
dialog.ctm-dialog[data-ctm-placement="bottom-right"] .ctm-breakdown-grid {
    grid-template-columns: 1fr;
}
`;

function formatKB(kb: number): string {
    if (!Number.isFinite(kb) || kb <= 0) {
        return "0 MB";
    }
    if (kb >= 1024 * 1024) {
        return `${(kb / (1024 * 1024)).toFixed(2)} GB`;
    }
    return `${(kb / 1024).toFixed(1)} MB`;
}

function formatBytes(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) {
        return "0 MB";
    }
    if (bytes >= 1024 * 1024 * 1024) {
        return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    }
    if (bytes >= 1024 * 1024) {
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatCompactBytes(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) {
        return "0M";
    }
    if (bytes >= 1024 * 1024 * 1024) {
        return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)}G`;
    }
    const mb = bytes / (1024 * 1024);
    if (mb >= 100) {
        return `${Math.round(mb)}M`;
    }
    if (mb >= 1) {
        return `${mb.toFixed(1)}M`;
    }
    return `${Math.max(1, Math.round(bytes / 1024))}K`;
}

function formatCompactKB(kb: number): string {
    return formatCompactBytes(kb * 1024);
}

function formatGBNum(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) {
        return "0 GB";
    }
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

function formatUptime(sec: number): string {
    if (!Number.isFinite(sec) || sec <= 0) {
        return "刚启动";
    }
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (h >= 24) {
        const d = Math.floor(h / 24);
        return `${d}d ${h % 24}h`;
    }
    if (h > 0) {
        return `${h}h ${m}m`;
    }
    if (m > 0) {
        return `${m}m`;
    }
    return `${Math.max(1, Math.floor(sec))}s`;
}

function formatClock(ts: number): string {
    const d = new Date(ts);
    const pad = (n: number): string => String(n).padStart(2, "0");
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function effectiveMemKB(item: { privateBytesKB: number; workingSetKB: number }): number {
    return item.privateBytesKB > 0 ? item.privateBytesKB : item.workingSetKB;
}

function niceScaleCeiling(maxVal: number, floors: readonly number[]): number {
    for (const f of floors) {
        if (maxVal <= f * 0.85) {
            return f;
        }
    }
    return Math.ceil((maxVal * 1.25) / 10) * 10;
}

function cpuHeatLevel(cpu: number): number {
    if (cpu >= 25) return 4;
    if (cpu >= 10) return 3;
    if (cpu >= 3) return 2;
    if (cpu >= 0.8) return 1;
    return 0;
}

function memHeatLevel(kb: number, isRootGroup = false): number {
    const mb = kb / 1024;
    if (isRootGroup) {
        if (mb >= 2560) return 4;
        if (mb >= 1600) return 3;
        if (mb >= 700) return 2;
        if (mb >= 200) return 1;
        return 0;
    }
    if (mb >= 2048) return 4;
    if (mb >= 700) return 3;
    if (mb >= 240) return 2;
    if (mb >= 60) return 1;
    return 0;
}

function mediaHeatLevel(bytes: number, dom: number): number {
    const mb = bytes / (1024 * 1024);
    if (mb >= 40 || dom >= 4000) return 4;
    if (mb >= 15 || dom >= 2200) return 3;
    if (mb >= 8 || dom >= 1200) return 2;
    if (mb >= 3 || dom >= 500) return 1;
    return 0;
}

function heatClass(level: number): string {
    return level > 0 ? `ctm-heat ctm-heat--${level}` : "ctm-heat";
}

function shortProcessTitle(item: TaskManagerProcessItem): { name: string; tag: string } {
    if (item.category === "browser") {
        return { name: "浏览器进程", tag: "主进程" };
    }
    if (item.category === "gpu") {
        return { name: "GPU 进程", tag: "图形加速" };
    }
    if (item.category === "renderer") {
        const count = item.windowLabels.length;
        return {
            name: "渲染进程",
            tag: count > 0 ? `${count} 个界面` : "空闲",
        };
    }
    const cleanName = item.roleLabel.replace(/\s*\([^)]*\)\s*$/, "") || "后台服务";
    const svcRaw = (item.serviceName || "").toLowerCase();
    const cleanTag = svcRaw.includes("network")
        ? "网络栈"
        : svcRaw.includes("audio")
            ? "音频"
            : svcRaw.includes("storage")
                ? "存储"
                : svcRaw.includes("decoder") || svcRaw.includes("media")
                    ? "媒体解码"
                    : "后台服务";
    return { name: cleanName, tag: cleanTag };
}

function processIcon(category: TaskManagerProcessItem["category"]): string {
    switch (category) {
        case "browser": return ICON_PROC_BROWSER;
        case "gpu": return ICON_PROC_GPU;
        case "utility": return ICON_PROC_UTILITY;
        default: return ICON_PROC_RENDERER;
    }
}

function computeAggregateWindowStats(windows: readonly TaskManagerWindowItem[]): {
    totalMediaBytes: number;
    totalDomNodes: number;
    totalImages: number;
    rendererHeapUsedBytes: number;
    rendererHeapTotalBytes: number;
} {
    let totalMediaBytes = 0;
    let totalDomNodes = 0;
    let totalImages = 0;
    let rendererHeapUsedBytes = 0;
    let rendererHeapTotalBytes = 0;
    const seenHeapPids = new Set<number>();

    for (const w of windows) {
        totalMediaBytes += w.decodedMediaBytes ?? 0;
        totalDomNodes += w.domNodeCount ?? 0;
        totalImages += w.imageCount ?? 0;
        if (w.pid > 0 && !seenHeapPids.has(w.pid) && w.jsHeapUsedBytes && w.jsHeapUsedBytes > 0) {
            seenHeapPids.add(w.pid);
            rendererHeapUsedBytes += w.jsHeapUsedBytes;
            rendererHeapTotalBytes += w.jsHeapTotalBytes ?? w.jsHeapUsedBytes;
        }
    }
    return {
        totalMediaBytes,
        totalDomNodes,
        totalImages,
        rendererHeapUsedBytes,
        rendererHeapTotalBytes,
    };
}

const SVG_NS = "http://www.w3.org/2000/svg";

function setTextIfChanged(el: Element | null, text: string): void {
    if (el && el.textContent !== text) {
        el.textContent = text;
    }
}

function setAttrIfChanged(el: Element | null, name: string, val: string): void {
    if (el && el.getAttribute(name) !== val) {
        el.setAttribute(name, val);
    }
}

function setClassIfChanged(el: HTMLElement | null, cls: string): void {
    if (el && el.className !== cls) {
        el.className = cls;
    }
}

function computeSvgPoints(
    values: readonly number[],
    maxVal: number,
    width: number,
    height: number,
    padTop: number,
    padBottom: number,
): { linePts: string; areaPts: string } {
    const safeMax = Math.max(0.001, maxVal);
    const pts = values.length === 0 ? [0, 0] : values.length === 1 ? [values[0], values[0]] : values;
    const stepX = width / Math.max(1, pts.length - 1);
    const usableH = height - padTop - padBottom;

    const coords: string[] = new Array(pts.length);
    for (let i = 0; i < pts.length; i += 1) {
        const x = i * stepX;
        const clamped = Math.max(0, Math.min(1, pts[i] / safeMax));
        const y = height - padBottom - clamped * usableH;
        coords[i] = `${x.toFixed(1)},${y.toFixed(1)}`;
    }
    const linePts = coords.join(" ");
    const areaPts = `0,${height} ${linePts} ${width},${height}`;
    return { linePts, areaPts };
}

interface ReusableSvgChart {
    svg: SVGSVGElement;
    polygon: SVGPolygonElement;
    polyline: SVGPolylineElement;
    secondaryLine?: SVGPolylineElement;
    width: number;
    height: number;
    padTop: number;
    padBottom: number;
}

function createReusableSvgChart(opts: {
    className: string;
    color: string;
    gradId: string;
    width: number;
    height: number;
    padTop: number;
    padBottom: number;
    strokeWidth: number;
    topOpacity: number;
    gridLines?: boolean;
    secondaryColor?: string;
}): ReusableSvgChart {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${opts.width} ${opts.height}`);
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("class", opts.className);
    svg.setAttribute("aria-hidden", "true");

    const defs = document.createElementNS(SVG_NS, "defs");
    const grad = document.createElementNS(SVG_NS, "linearGradient");
    grad.setAttribute("id", opts.gradId);
    grad.setAttribute("x1", "0");
    grad.setAttribute("y1", "0");
    grad.setAttribute("x2", "0");
    grad.setAttribute("y2", "1");

    const stop0 = document.createElementNS(SVG_NS, "stop");
    stop0.setAttribute("offset", "0%");
    stop0.setAttribute("stop-color", opts.color);
    stop0.setAttribute("stop-opacity", String(opts.topOpacity));

    const stop1 = document.createElementNS(SVG_NS, "stop");
    stop1.setAttribute("offset", "100%");
    stop1.setAttribute("stop-color", opts.color);
    stop1.setAttribute("stop-opacity", "0.02");

    grad.append(stop0, stop1);
    defs.append(grad);
    svg.append(defs);

    if (opts.gridLines) {
        const usableH = opts.height - opts.padTop - opts.padBottom;
        for (const ratio of [0.25, 0.5, 0.75]) {
            const line = document.createElementNS(SVG_NS, "line");
            const y = (opts.padTop + usableH * ratio).toFixed(1);
            line.setAttribute("x1", "0");
            line.setAttribute("y1", y);
            line.setAttribute("x2", String(opts.width));
            line.setAttribute("y2", y);
            line.setAttribute("stroke", "currentColor");
            line.setAttribute("stroke-opacity", "0.09");
            line.setAttribute("stroke-dasharray", "3 3");
            line.setAttribute("stroke-width", "1");
            svg.append(line);
        }
    }

    let secondaryLine: SVGPolylineElement | undefined;
    if (opts.secondaryColor) {
        secondaryLine = document.createElementNS(SVG_NS, "polyline");
        secondaryLine.setAttribute("fill", "none");
        secondaryLine.setAttribute("stroke", opts.secondaryColor);
        secondaryLine.setAttribute("stroke-width", "1.35");
        secondaryLine.setAttribute("stroke-dasharray", "4 3");
        secondaryLine.setAttribute("stroke-opacity", "0.7");
        secondaryLine.setAttribute("vector-effect", "non-scaling-stroke");
        secondaryLine.setAttribute("points", `0,${opts.height} ${opts.width},${opts.height}`);
        svg.append(secondaryLine);
    }

    const polygon = document.createElementNS(SVG_NS, "polygon");
    polygon.setAttribute("fill", `url(#${opts.gradId})`);
    polygon.setAttribute("points", `0,${opts.height} 0,${opts.height} ${opts.width},${opts.height}`);

    const polyline = document.createElementNS(SVG_NS, "polyline");
    polyline.setAttribute("fill", "none");
    polyline.setAttribute("stroke", opts.color);
    polyline.setAttribute("stroke-width", String(opts.strokeWidth));
    polyline.setAttribute("stroke-linecap", "round");
    polyline.setAttribute("stroke-linejoin", "round");
    polyline.setAttribute("vector-effect", "non-scaling-stroke");
    polyline.setAttribute("points", `0,${opts.height} ${opts.width},${opts.height}`);

    svg.append(polygon, polyline);
    return {
        svg,
        polygon,
        polyline,
        secondaryLine,
        width: opts.width,
        height: opts.height,
        padTop: opts.padTop,
        padBottom: opts.padBottom,
    };
}

function updateSvgChart(
    chart: ReusableSvgChart,
    values: readonly number[],
    maxVal: number,
    secondary?: readonly number[],
): void {
    const { linePts, areaPts } = computeSvgPoints(
        values,
        maxVal,
        chart.width,
        chart.height,
        chart.padTop,
        chart.padBottom,
    );
    setAttrIfChanged(chart.polygon, "points", areaPts);
    setAttrIfChanged(chart.polyline, "points", linePts);
    if (chart.secondaryLine && secondary && secondary.length > 0) {
        const sec = computeSvgPoints(
            secondary,
            maxVal,
            chart.width,
            chart.height,
            chart.padTop,
            chart.padBottom,
        );
        setAttrIfChanged(chart.secondaryLine, "points", sec.linePts);
    }
}

interface SparkCardRefs {
    btn: HTMLButtonElement;
    ceil: HTMLSpanElement;
    val: HTMLSpanElement;
    unit: HTMLSpanElement;
    sub: HTMLDivElement;
    chart: ReusableSvgChart;
}

interface GridHeaderRefs {
    nameBtn: HTMLButtonElement;
    nameCount: HTMLSpanElement;
    nameLabel: HTMLSpanElement;
    pidBtn: HTMLButtonElement;
    pidLabel: HTMLSpanElement;
    cpuBtn: HTMLButtonElement;
    cpuTotal: HTMLSpanElement;
    cpuLabel: HTMLSpanElement;
    memBtn: HTMLButtonElement;
    memTotal: HTMLSpanElement;
    memLabel: HTMLSpanElement;
    mediaBtn: HTMLButtonElement;
    mediaTotal: HTMLSpanElement;
    mediaLabel: HTMLSpanElement;
}

interface RootRowRefs {
    row: HTMLDivElement;
    chevron: HTMLButtonElement;
    count: HTMLSpanElement;
    cpuCell: HTMLDivElement;
    memCell: HTMLDivElement;
    detailSpan: HTMLSpanElement;
    quickTrim: HTMLButtonElement;
}

interface ProcessRowRefs {
    pid: number;
    row: HTMLDivElement;
    chevron: HTMLButtonElement;
    spacer: HTMLSpanElement;
    icon: HTMLSpanElement;
    iconCat: string;
    title: HTMLSpanElement;
    tag: HTMLSpanElement;
    pidCell: HTMLDivElement;
    cpuCell: HTMLDivElement;
    memCell: HTMLDivElement;
    detailCell: HTMLDivElement;
    detailSpan: HTMLSpanElement;
    uptime: HTMLSpanElement;
}

interface WindowRowRefs {
    wcId: number;
    indented: boolean;
    row: HTMLDivElement;
    nameCell: HTMLDivElement;
    chevron: HTMLButtonElement;
    chevronSpacer: HTMLSpanElement;
    dot: HTMLSpanElement;
    title: HTMLSpanElement;
    badge: HTMLSpanElement;
    inlineBounds: HTMLSpanElement;
    subline: HTMLDivElement;
    pidCell: HTMLDivElement;
    cpuCell: HTMLDivElement;
    memCell: HTMLDivElement;
    detailCell: HTMLDivElement;
    detailSpan: HTMLSpanElement;
    focusBtn: HTMLButtonElement;
    reloadBtn: HTMLButtonElement;
    dtBtn: HTMLButtonElement;
    closeBtn: HTMLButtonElement;
}

interface ModuleRowRefs {
    key: string;
    wcId: number;
    moduleId: string;
    row: HTMLDivElement;
    nameCell: HTMLDivElement;
    dot: HTMLSpanElement;
    title: HTMLSpanElement;
    badge: HTMLSpanElement;
    note: HTMLSpanElement;
    pidCell: HTMLDivElement;
    cpuCell: HTMLDivElement;
    memCell: HTMLDivElement;
    detailCell: HTMLDivElement;
    detailSpan: HTMLSpanElement;
    focusBtn: HTMLButtonElement;
    closeBtn: HTMLButtonElement;
}

interface ProcDetailRowRefs {
    key: string;
    row: HTMLDivElement;
    nameCell: HTMLDivElement;
    dot: HTMLSpanElement;
    title: HTMLSpanElement;
    note: HTMLSpanElement;
    pidCell: HTMLDivElement;
    memCell: HTMLDivElement;
    detailSpan: HTMLSpanElement;
    actionBtn: HTMLButtonElement;
}

interface RendererMemHeaderRefs {
    pid: number;
    row: HTMLDivElement;
    chevron: HTMLButtonElement;
    title: HTMLSpanElement;
    badge: HTMLSpanElement;
    note: HTMLSpanElement;
    memCell: HTMLDivElement;
    detailSpan: HTMLSpanElement;
    clearBtn: HTMLButtonElement;
}

interface PluginRowRefs {
    pluginKey: string;
    pluginId: string;
    pluginName: string;
    isDisabled: boolean;
    row: HTMLDivElement;
    chevron: HTMLButtonElement;
    chevronSpacer: HTMLSpanElement;
    icon: HTMLSpanElement;
    iconKey: string;
    title: HTMLSpanElement;
    badge: HTMLSpanElement;
    verTag: HTMLSpanElement;
    subline: HTMLDivElement;
    typeCell: HTMLDivElement;
    entryCell: HTMLDivElement;
    memCell: HTMLDivElement;
    detailCell: HTMLDivElement;
    detailSpan: HTMLSpanElement;
    folderBtn: HTMLButtonElement;
    reloadBtn: HTMLButtonElement;
    toggleBtn: HTMLButtonElement;
}

interface PluginAggEntry {
    key: string;
    plugin: CloverPluginInfo;
    normName: string;
    isSelf: boolean;
    isNativeDevTools: boolean;
    modules: Array<{ wcId: number; winLabel: string; mod: TaskManagerWindowModule }>;
    devToolsWindows: TaskManagerWindowItem[];
    dedicatedProcBytes: number;
    decodedMediaBytes: number;
    domNodeCount: number;
    imageCount: number;
    styleCount: number;
    styleBytes: number;
    primaryBytes: number;
}

interface PerfModRankRowRefs {
    row: HTMLDivElement;
    dot: HTMLSpanElement;
    title: HTMLSpanElement;
    badge: HTMLSpanElement;
    barFill: HTMLDivElement;
    val: HTMLSpanElement;
    sub: HTMLSpanElement;
    closeBtn: HTMLButtonElement;
    targetWcId: number;
    targetModId: string;
}

interface PerfChartRefs {
    val: HTMLSpanElement;
    metaLeft: HTMLSpanElement;
    metaRight: HTMLSpanElement;
    chart: ReusableSvgChart;
}

interface PerfViewRefs {
    mem: PerfChartRefs;
    cpu: PerfChartRefs;
    heap: PerfChartRefs;
    media: PerfChartRefs;
    sysMeta: HTMLSpanElement;
    segRenderer: HTMLDivElement;
    segBrowser: HTMLDivElement;
    segGpu: HTMLDivElement;
    segUtility: HTMLDivElement;
    bdRendererLbl: HTMLSpanElement;
    bdRendererVal: HTMLSpanElement;
    bdRendererSub: HTMLSpanElement;
    bdBrowserLbl: HTMLSpanElement;
    bdBrowserVal: HTMLSpanElement;
    bdBrowserSub: HTMLSpanElement;
    bdGpuLbl: HTMLSpanElement;
    bdGpuVal: HTMLSpanElement;
    bdGpuSub: HTMLSpanElement;
    bdUtilityLbl: HTMLSpanElement;
    bdUtilityVal: HTMLSpanElement;
    bdUtilitySub: HTMLSpanElement;
    renMemMeta: HTMLSpanElement;
    renMemClearBtn: HTMLButtonElement;
    renSegV8: HTMLDivElement;
    renSegBlink: HTMLDivElement;
    renSegCache: HTMLDivElement;
    renSegMedia: HTMLDivElement;
    renSegOther: HTMLDivElement;
    renBdV8Lbl: HTMLSpanElement;
    renBdV8Val: HTMLSpanElement;
    renBdV8Sub: HTMLSpanElement;
    renBdBlinkLbl: HTMLSpanElement;
    renBdBlinkVal: HTMLSpanElement;
    renBdBlinkSub: HTMLSpanElement;
    renBdCacheLbl: HTMLSpanElement;
    renBdCacheVal: HTMLSpanElement;
    renBdCacheSub: HTMLSpanElement;
    renBdOtherLbl: HTMLSpanElement;
    renBdOtherVal: HTMLSpanElement;
    renBdOtherSub: HTMLSpanElement;
    modRankMeta: HTMLSpanElement;
    modRankEmpty: HTMLDivElement;
    modRankRows: PerfModRankRowRefs[];
}

export class TaskManagerDialog {
    private config: TaskManagerConfig;
    private readonly onOpenChange?: (open: boolean) => void;

    private styleHandle: CloverStyleHandle | null = null;
    private dialogEl: HTMLDialogElement | null = null;
    private dock: DockableWindowHandle | null = null;

    // UI Refs
    private searchInputEl: HTMLInputElement | null = null;
    private searchClearEl: HTMLButtonElement | null = null;
    private railNavBtns = new Map<TaskTab, HTMLButtonElement>();
    private pageTitleEl: HTMLSpanElement | null = null;
    private pageSubEl: HTMLSpanElement | null = null;
    private treeToggleBtnEl: HTMLButtonElement | null = null;
    private poolToggleBtnEl: HTMLButtonElement | null = null;
    private poolToggleIconEl: HTMLSpanElement | null = null;
    private poolToggleLabelEl: HTMLSpanElement | null = null;
    private lastPoolHideState: boolean | null = null;
    private pluginFolderBtnEl: HTMLButtonElement | null = null;
    private deepChipBtnEl: HTMLButtonElement | null = null;
    private sparkStripEl: HTMLDivElement | null = null;
    private sparkCpu!: SparkCardRefs;
    private sparkMem!: SparkCardRefs;
    private sparkMedia!: SparkCardRefs;
    private sparkHeap!: SparkCardRefs;
    private tableCardEl: HTMLDivElement | null = null;
    private gridHeadEl: HTMLDivElement | null = null;
    private gridHeadRefs: GridHeaderRefs | null = null;
    private tableBodyEl: HTMLDivElement | null = null;
    private perfWrapEl: HTMLDivElement | null = null;
    private perfRefs: PerfViewRefs | null = null;
    private statusLeftEl: HTMLDivElement | null = null;
    private liveDotEl: HTMLSpanElement | null = null;
    private intervalSelectEl: HTMLSelectElement | null = null;
    private pauseBtnEl: HTMLButtonElement | null = null;

    // Keyed reusable DOM rows (zero DOM recreation & zero Skia/closure churn on refresh)
    private rootRowRefs: RootRowRefs | null = null;
    private readonly procRowPool = new Map<number, ProcessRowRefs>();
    private readonly winRowPool = new Map<string, WindowRowRefs>();
    private readonly modRowPool = new Map<string, ModuleRowRefs>();
    private readonly procDetailRowPool = new Map<string, ProcDetailRowRefs>();
    private readonly renMemHeaderPool = new Map<number, RendererMemHeaderRefs>();
    private readonly pluginRowPool = new Map<string, PluginRowRefs>();
    private sharedStripEl: HTMLDivElement | null = null;
    private sharedStripKey = "";
    private pluginStripEl: HTMLDivElement | null = null;
    private pluginStripKey = "";
    private emptyEl: HTMLDivElement | null = null;

    // State
    private activeTab: TaskTab = "processes";
    private sortField: SortField = "memory";
    private sortDir: SortDir = "desc";
    private searchQuery = "";
    private deepProbe = true;
    private hidePooled = true;
    private rootCollapsed = false;
    private collapsedPids = new Set<number>();
    private collapsedWindowIds = new Set<number>();
    private expandedWindowIds = new Set<number>();
    private collapsedPluginKeys = new Set<string>();
    private expandedPluginKeys = new Set<string>();
    private collapsedRendererMemPids = new Set<number>();
    private browserExpanded = false;
    private pluginList: CloverPluginInfo[] = [];
    private pluginsUnsub: (() => void) | null = null;
    private paused = false;
    private intervalMs: number;
    private timerId: number | null = null;
    private visibilityBound = false;
    private inflight = false;
    private lastSnapshot: TaskManagerSnapshot | null = null;
    private history: HistorySample[] = [];
    private disposed = false;

    private readonly onVisibilityChange = (): void => {
        if (this.disposed || !this.isOpen()) {
            return;
        }
        if (document.hidden) {
            this.stopTimer();
        }
        else if (!this.paused) {
            const minimized = Boolean(this.dock?.isMinimized());
            void this.refreshNow(!minimized && this.deepProbe);
            this.restartTimer();
        }
    };

    constructor(config: TaskManagerConfig, onOpenChange?: (open: boolean) => void) {
        this.config = { ...config };
        this.onOpenChange = onOpenChange;
        this.intervalMs = Math.max(0, config.refreshIntervalMs);
        this.paused = this.intervalMs === 0;
    }

    ensureStyle(): void {
        if (!this.styleHandle) {
            this.styleHandle = dom.injectStyle(TASK_MANAGER_CSS, { id: STYLE_ID });
        }
    }

    updateConfig(next: TaskManagerConfig): void {
        const prevInterval = this.config.refreshIntervalMs;
        this.config = { ...next };
        if (prevInterval !== next.refreshIntervalMs) {
            this.intervalMs = Math.max(0, next.refreshIntervalMs);
            this.paused = this.intervalMs === 0;
            this.syncStatusControls();
            if (this.isOpen()) {
                this.restartTimer();
            }
        }
    }

    isOpen(): boolean {
        return Boolean(this.dialogEl?.open);
    }

    toggle(): void {
        if (this.isOpen()) {
            if (this.dock?.isMinimized()) {
                this.dock.restore();
                return;
            }
            this.close();
        }
        else {
            this.open();
        }
    }

    open(): void {
        if (this.disposed) {
            return;
        }
        this.ensureStyle();
        if (!this.dialogEl) {
            this.buildDialog();
        }
        if (!this.dialogEl) {
            return;
        }
        if (this.dock?.isMinimized()) {
            this.dock.restore();
            return;
        }
        if (!this.dialogEl.open) {
            this.dialogEl.show();
            this.dock?.open();
            this.onOpenChange?.(true);
            this.bindVisibilityListener();
            this.ensurePluginsSubscription();
            void this.refreshPlugins();
            void this.refreshNow(this.deepProbe);
            this.restartTimer();
        }
        else {
            this.dock?.bringToFront();
            void this.refreshPlugins();
            void this.refreshNow(this.deepProbe);
        }
    }

    close(): void {
        this.stopTimer();
        this.unbindVisibilityListener();
        if (this.dialogEl?.open) {
            this.dialogEl.close();
        }
        this.dock?.notifyClosed();
        this.clearRowPools();
        this.onOpenChange?.(false);
    }

    dispose(): void {
        this.disposed = true;
        this.stopTimer();
        this.unbindVisibilityListener();
        this.pluginsUnsub?.();
        this.pluginsUnsub = null;
        this.dock?.destroy();
        this.dock = null;
        this.clearRowPools();
        this.sharedStripEl = null;
        this.sharedStripKey = "";
        this.pluginStripEl = null;
        this.pluginStripKey = "";
        this.emptyEl = null;
        this.gridHeadRefs = null;
        this.perfRefs = null;
        this.history.length = 0;
        if (this.dialogEl) {
            if (this.dialogEl.open) {
                this.dialogEl.close();
            }
            this.dialogEl.remove();
            this.dialogEl = null;
        }
        this.styleHandle?.();
        this.styleHandle = null;
    }

    private bindVisibilityListener(): void {
        if (!this.visibilityBound) {
            this.visibilityBound = true;
            document.addEventListener("visibilitychange", this.onVisibilityChange);
        }
    }

    private unbindVisibilityListener(): void {
        if (this.visibilityBound) {
            this.visibilityBound = false;
            document.removeEventListener("visibilitychange", this.onVisibilityChange);
        }
    }

    /** 关闭弹窗后释放行池与性能图表中的数百个 DOM 节点，避免关闭状态长期驻留无用节点 */
    private clearRowPools(): void {
        this.tableBodyEl?.replaceChildren();
        this.perfWrapEl?.replaceChildren();
        this.perfRefs = null;
        this.procRowPool.clear();
        this.winRowPool.clear();
        this.modRowPool.clear();
        this.procDetailRowPool.clear();
        this.renMemHeaderPool.clear();
        this.pluginRowPool.clear();
        this.rootRowRefs = null;
    }

    private ensurePluginsSubscription(): void {
        if (this.pluginsUnsub || this.disposed) {
            return;
        }
        try {
            if (typeof runtime?.onPluginsChange === "function") {
                this.pluginsUnsub = runtime.onPluginsChange(() => {
                    if (!this.disposed && this.isOpen()) {
                        void this.refreshPlugins();
                    }
                });
            }
        }
        catch {}
    }

    private async refreshPlugins(): Promise<void> {
        if (this.disposed) {
            return;
        }
        try {
            if (typeof runtime?.plugins === "function") {
                const list = await runtime.plugins();
                if (!this.disposed && Array.isArray(list)) {
                    this.pluginList = list;
                    if (this.lastSnapshot && this.activeTab === "plugins" && !this.dock?.isMinimized()) {
                        this.renderWorkspace(this.lastSnapshot);
                    }
                }
            }
        }
        catch {}
    }

    private async runPluginLifecycleAction(
        verb: "reload" | "enable" | "disable" | "folder",
        pluginId: string,
        pluginName: string,
        triggerBtn?: HTMLButtonElement,
    ): Promise<void> {
        if (triggerBtn) {
            triggerBtn.disabled = true;
        }
        try {
            if (verb === "folder") {
                await runtime.openFolder(pluginName ? { plugin: pluginName } : "plugins");
                return;
            }
            const res = verb === "reload"
                ? await runtime.reloadPlugin(pluginId)
                : verb === "enable"
                    ? await runtime.enablePlugin(pluginId)
                    : await runtime.disablePlugin(pluginId);
            if (res.ok) {
                const label = verb === "reload" ? "已重载" : verb === "enable" ? "已启用" : "已禁用";
                ui.toast(`${label}插件「${pluginName}」`, "success");
            }
            else {
                ui.toast(res.error || `操作插件「${pluginName}」失败`, "error");
            }
            if (!this.disposed && this.isOpen()) {
                window.setTimeout(() => {
                    void this.refreshPlugins();
                    void this.refreshNow(this.deepProbe);
                }, 220);
            }
        }
        catch (err) {
            ui.toast(`操作失败：${err instanceof Error ? err.message : String(err)}`, "error");
        }
        finally {
            if (triggerBtn && triggerBtn.isConnected) {
                triggerBtn.disabled = false;
            }
        }
    }

    private stopTimer(): void {
        if (this.timerId !== null) {
            window.clearInterval(this.timerId);
            this.timerId = null;
        }
    }

    private restartTimer(): void {
        this.stopTimer();
        if (this.paused || this.intervalMs <= 0 || !this.isOpen() || this.disposed || document.hidden) {
            return;
        }
        this.timerId = window.setInterval(() => {
            if (!this.isOpen() || this.disposed) {
                this.stopTimer();
                return;
            }
            if (document.hidden) {
                this.stopTimer();
                return;
            }
            // 正在拖动浮窗时跳过本次轮询渲染，避免打断手势
            if (this.dialogEl?.dataset.ctmDragging === "1") {
                return;
            }
            const minimized = Boolean(this.dock?.isMinimized());
            // 收折到胶囊时只拉轻量进程指标，避免轮询触发深度 DOM 探测
            const shouldProbe = !minimized && this.deepProbe;
            void this.refreshNow(shouldProbe);
        }, this.intervalMs);
    }

    private async refreshNow(deepProbe: boolean): Promise<void> {
        if (this.inflight || this.disposed) {
            return;
        }
        this.inflight = true;
        try {
            const snap = await taskManagerApi.getSnapshot({ deepProbe });
            if (this.disposed) {
                return;
            }
            this.lastSnapshot = snap;
            const winStats = snap.ok ? computeAggregateWindowStats(snap.windows) : undefined;
            if (snap.ok) {
                this.recordHistory(snap, winStats);
            }
            this.renderSnapshot(snap, winStats);
        }
        catch (err) {
            if (this.pageSubEl) {
                this.pageSubEl.textContent = `采样失败：${err instanceof Error ? err.message : String(err)}`;
            }
        }
        finally {
            this.inflight = false;
        }
    }

    private recordHistory(
        snap: TaskManagerSnapshot,
        precomputedWinStats?: ReturnType<typeof computeAggregateWindowStats>,
    ): void {
        const { summary, windows } = snap;
        const primaryMemKB = summary.totalPrivateBytesKB > 0
            ? summary.totalPrivateBytesKB
            : summary.totalWorkingSetKB;
        const winStats = precomputedWinStats ?? computeAggregateWindowStats(windows);
        const heapMainMB = summary.mainHeapUsedBytes / (1024 * 1024);
        const prevRendererHeap = this.history.length > 0
            ? this.history[this.history.length - 1].heapRendererMB
            : 0;
        const heapRendererMB = winStats.rendererHeapUsedBytes > 0
            ? winStats.rendererHeapUsedBytes / (1024 * 1024)
            : prevRendererHeap;
        const prevMediaMB = this.history.length > 0
            ? this.history[this.history.length - 1].mediaMB
            : 0;
        const mediaMB = snap.deepProbed
            ? winStats.totalMediaBytes / (1024 * 1024)
            : prevMediaMB;

        this.history.push({
            ts: snap.capturedAt,
            cpu: summary.totalCpuPercent,
            memPrivateMB: primaryMemKB / 1024,
            memWorkingMB: summary.totalWorkingSetKB / 1024,
            mediaMB,
            heapTotalMB: heapMainMB + heapRendererMB,
            heapMainMB,
            heapRendererMB,
        });
        if (this.history.length > MAX_HISTORY_POINTS) {
            this.history.splice(0, this.history.length - MAX_HISTORY_POINTS);
        }
    }

    private async runAction(req: TaskManagerActionRequest, triggerBtn?: HTMLButtonElement): Promise<void> {
        if (triggerBtn) {
            triggerBtn.disabled = true;
        }
        try {
            const res = await taskManagerApi.runAction(req);
            ui.toast(res.message, res.ok ? "success" : "error");
            if (this.isOpen()) {
                window.setTimeout(() => {
                    void this.refreshNow(this.deepProbe);
                }, 180);
            }
        }
        catch (err) {
            ui.toast(`操作失败：${err instanceof Error ? err.message : String(err)}`, "error");
        }
        finally {
            if (triggerBtn && triggerBtn.isConnected) {
                triggerBtn.disabled = false;
            }
        }
    }

    private buildDialog(): void {
        const dialog = document.createElement("dialog");
        dialog.className = "ctm-dialog";
        dialog.setAttribute("aria-label", "QQ 任务管理器");
        dialog.addEventListener("cancel", e => {
            e.preventDefault();
            this.close();
        });

        const shell = document.createElement("div");
        shell.className = "ctm-shell";

        // ── Top Titlebar (Argus style + QQ icon) ──
        const header = document.createElement("div");
        header.className = "ctm-header";

        const brand = document.createElement("div");
        brand.className = "ctm-brand";
        const brandIcon = document.createElement("span");
        brandIcon.className = "ctm-brand-icon";
        brandIcon.innerHTML = ICON_QQ_BADGE;
        const brandTitle = document.createElement("span");
        brandTitle.className = "ctm-brand-title";
        brandTitle.textContent = "QQ 任务管理器";
        brand.append(brandIcon, brandTitle);

        const searchBox = document.createElement("div");
        searchBox.className = "ctm-search-box";
        const searchIcon = document.createElement("span");
        searchIcon.className = "ctm-search-icon";
        searchIcon.innerHTML = ICON_SEARCH;
        const searchInput = document.createElement("input");
        searchInput.type = "text";
        searchInput.className = "ctm-search-input";
        searchInput.placeholder = "搜索进程、界面、插件或模块…";
        searchInput.setAttribute("aria-label", "搜索进程或界面");
        const searchClear = document.createElement("button");
        searchClear.type = "button";
        searchClear.className = "ctm-search-clear";
        searchClear.innerHTML = ICON_CLOSE_WIN;
        searchClear.title = "清除搜索";
        searchClear.addEventListener("click", () => {
            searchInput.value = "";
            this.searchQuery = "";
            searchClear.dataset.show = "false";
            searchInput.focus();
            if (this.lastSnapshot) {
                this.renderWorkspace(this.lastSnapshot);
            }
        });
        searchInput.addEventListener("input", () => {
            this.searchQuery = searchInput.value.trim().toLowerCase();
            searchClear.dataset.show = String(this.searchQuery.length > 0);
            if (this.lastSnapshot) {
                this.renderWorkspace(this.lastSnapshot);
            }
        });
        searchBox.append(searchIcon, searchInput, searchClear);

        const headerActions = document.createElement("div");
        headerActions.className = "ctm-header-actions";
        const closeBtn = document.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = "ctm-close-btn";
        closeBtn.innerHTML = ICON_DIALOG_CLOSE;
        closeBtn.title = "关闭任务管理器 (Shift+Esc)";
        closeBtn.addEventListener("click", () => this.close());
        headerActions.append(closeBtn);

        header.append(brand, searchBox, headerActions);

        // ── Body Split (Left Slim Rail + Right Workspace) ──
        const body = document.createElement("div");
        body.className = "ctm-body";

        const rail = document.createElement("nav");
        rail.className = "ctm-rail";
        rail.setAttribute("aria-label", "任务管理器视图导航");

        const railTop = document.createElement("div");
        railTop.className = "ctm-rail-group";

        const makeNavBtn = (tab: TaskTab, label: string, icon: string): HTMLButtonElement => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "ctm-rail-item";
            btn.dataset.active = String(this.activeTab === tab);
            btn.title = label;
            btn.innerHTML = `<span class="ctm-rail-icon">${icon}</span><span class="ctm-rail-label">${label}</span>`;
            btn.addEventListener("click", () => {
                if (this.activeTab === tab) {
                    return;
                }
                const wasPerf = this.activeTab === "performance";
                this.activeTab = tab;
                this.syncViewState();
                if (this.lastSnapshot) {
                    const winStats = computeAggregateWindowStats(this.lastSnapshot.windows);
                    if (wasPerf && tab !== "performance") {
                        this.renderSparkStrip(this.lastSnapshot, winStats);
                    }
                    this.renderWorkspace(this.lastSnapshot, winStats);
                }
            });
            this.railNavBtns.set(tab, btn);
            return btn;
        };

        railTop.append(
            makeNavBtn("processes", "进程", ICON_NAV_PROC),
            makeNavBtn("windows", "界面", ICON_NAV_WIN),
            makeNavBtn("plugins", "插件", ICON_NAV_PLUGIN),
            makeNavBtn("performance", "性能", ICON_NAV_PERF),
        );

        const railBottom = document.createElement("div");
        railBottom.className = "ctm-rail-group";
        const railSep = document.createElement("div");
        railSep.className = "ctm-rail-sep";

        const trimNavBtn = document.createElement("button");
        trimNavBtn.type = "button";
        trimNavBtn.className = "ctm-rail-item ctm-rail-item--action";
        trimNavBtn.title = "整理 QQ 工作集内存（类似 MemReduct）";
        trimNavBtn.innerHTML = `<span class="ctm-rail-icon">${ICON_TRIM}</span><span class="ctm-rail-label">内存整理</span>`;
        trimNavBtn.addEventListener("click", () => {
            void this.runAction({ action: "trim-memory" }, trimNavBtn);
        });

        const cacheNavBtn = document.createElement("button");
        cacheNavBtn.type = "button";
        cacheNavBtn.className = "ctm-rail-item ctm-rail-item--action";
        cacheNavBtn.title = "清理 Chromium 默认渲染 HTTP 缓存";
        cacheNavBtn.innerHTML = `<span class="ctm-rail-icon">${ICON_CACHE}</span><span class="ctm-rail-label">清理缓存</span>`;
        cacheNavBtn.addEventListener("click", () => {
            void this.runAction({ action: "clear-http-cache" }, cacheNavBtn);
        });

        railBottom.append(railSep, trimNavBtn, cacheNavBtn);
        rail.append(railTop, railBottom);

        // ── Workspace ──
        const workspace = document.createElement("div");
        workspace.className = "ctm-workspace";

        const pageHead = document.createElement("div");
        pageHead.className = "ctm-page-head";

        const pageTitleWrap = document.createElement("div");
        pageTitleWrap.className = "ctm-page-title-wrap";
        const pageTitle = document.createElement("span");
        pageTitle.className = "ctm-page-title";
        pageTitle.textContent = "进程";
        const pageSub = document.createElement("span");
        pageSub.className = "ctm-page-sub";
        pageSub.textContent = "采样中…";
        pageTitleWrap.append(pageTitle, pageSub);

        const toolCluster = document.createElement("div");
        toolCluster.className = "ctm-tool-cluster";

        const treeToggleBtn = document.createElement("button");
        treeToggleBtn.type = "button";
        treeToggleBtn.className = "ctm-tool-btn ctm-tool-btn--icon";
        treeToggleBtn.innerHTML = ICON_TREE_TOGGLE;
        treeToggleBtn.title = "展开 / 折叠子界面分组";
        treeToggleBtn.addEventListener("click", () => {
            if (!this.lastSnapshot) {
                return;
            }
            const multiPids = this.lastSnapshot.processes
                .filter(p => p.webContentsIds.length > 0)
                .map(p => p.pid);
            const anyExpanded = !this.rootCollapsed && multiPids.some(pid => !this.collapsedPids.has(pid));
            if (anyExpanded) {
                for (const pid of multiPids) {
                    this.collapsedPids.add(pid);
                }
            }
            else {
                this.rootCollapsed = false;
                this.collapsedPids.clear();
            }
            this.renderWorkspace(this.lastSnapshot);
        });

        const poolToggleBtn = document.createElement("button");
        poolToggleBtn.type = "button";
        poolToggleBtn.className = "ctm-tool-btn";
        poolToggleBtn.dataset.active = String(this.hidePooled);
        poolToggleBtn.title = "隐藏 / 显示 QQNT 内部预热池窗口";
        const poolToggleIcon = document.createElement("span");
        poolToggleIcon.style.display = "inline-flex";
        const poolToggleLabel = document.createElement("span");
        poolToggleBtn.append(poolToggleIcon, poolToggleLabel);
        poolToggleBtn.addEventListener("click", () => {
            this.hidePooled = !this.hidePooled;
            this.syncPoolButton();
            if (this.lastSnapshot) {
                this.renderWorkspace(this.lastSnapshot);
            }
        });

        const pluginFolderBtn = document.createElement("button");
        pluginFolderBtn.type = "button";
        pluginFolderBtn.className = "ctm-tool-btn";
        pluginFolderBtn.innerHTML = `<span style="display:inline-flex">${ICON_FOLDER}</span><span>插件目录</span>`;
        pluginFolderBtn.title = "在资源管理器中打开 CloverNT 插件目录";
        pluginFolderBtn.style.display = "none";
        pluginFolderBtn.addEventListener("click", () => {
            void this.runPluginLifecycleAction("folder", "", "", pluginFolderBtn);
        });

        const deepChipBtn = document.createElement("button");
        deepChipBtn.type = "button";
        deepChipBtn.className = "ctm-tool-btn";
        deepChipBtn.dataset.active = String(this.deepProbe);
        deepChipBtn.textContent = "深度采样";
        deepChipBtn.title = "采集各界面解码位图、DOM 模块及 V8 / Blink 内存明细";
        deepChipBtn.addEventListener("click", () => {
            this.deepProbe = !this.deepProbe;
            deepChipBtn.dataset.active = String(this.deepProbe);
            void this.refreshNow(this.deepProbe);
        });

        const refreshBtn = document.createElement("button");
        refreshBtn.type = "button";
        refreshBtn.className = "ctm-tool-btn ctm-tool-btn--icon";
        refreshBtn.innerHTML = ICON_REFRESH;
        refreshBtn.title = "立即刷新采样";
        refreshBtn.addEventListener("click", () => {
            if (this.activeTab === "plugins") {
                void this.refreshPlugins();
            }
            void this.refreshNow(this.deepProbe);
        });

        toolCluster.append(treeToggleBtn, poolToggleBtn, pluginFolderBtn, deepChipBtn, refreshBtn);
        pageHead.append(pageTitleWrap, toolCluster);

        // ── 4 Sparkline Metric Cards ──
        const sparkStrip = document.createElement("div");
        sparkStrip.className = "ctm-sparkstrip";

        const makeSparkCard = (
            title: string,
            gradId: string,
            color: string,
            onClick: () => void,
        ): SparkCardRefs => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "ctm-sparkcard";
            btn.addEventListener("click", onClick);

            const top = document.createElement("div");
            top.className = "ctm-sparkcard__top";
            const t = document.createElement("span");
            t.className = "ctm-sparkcard__title";
            t.innerHTML = `<span class="ctm-sparkcard__dot" style="background:${color}"></span><span>${title}</span>`;
            const ceil = document.createElement("span");
            ceil.className = "ctm-sparkcard__ceil";
            ceil.textContent = "—";
            top.append(t, ceil);

            const valRow = document.createElement("div");
            valRow.className = "ctm-sparkcard__val-row";
            const val = document.createElement("span");
            val.className = "ctm-sparkcard__val";
            val.textContent = "—";
            const unit = document.createElement("span");
            unit.className = "ctm-sparkcard__unit";
            valRow.append(val, unit);

            const sub = document.createElement("div");
            sub.className = "ctm-sparkcard__sub";
            sub.textContent = "—";

            const chart = createReusableSvgChart({
                className: "ctm-sparkcard__chart",
                color,
                gradId,
                width: 180,
                height: 24,
                padTop: 3,
                padBottom: 2,
                strokeWidth: 1.6,
                topOpacity: 0.26,
            });

            btn.append(top, valRow, sub, chart.svg);
            return { btn, ceil, val, unit, sub, chart };
        };

        this.sparkCpu = makeSparkCard("CPU", "ctm-sg-cpu", "#0ea5e9", () => this.toggleSort("cpu"));
        this.sparkMem = makeSparkCard("内存", "ctm-sg-mem", "#7c6cff", () => this.toggleSort("memory"));
        this.sparkMedia = makeSparkCard("图像位图", "ctm-sg-media", "#f59e0b", () => this.toggleSort("media"));
        this.sparkHeap = makeSparkCard("V8 堆", "ctm-sg-heap", "#10b981", () => {
            this.activeTab = "performance";
            this.syncViewState();
            if (this.lastSnapshot) {
                this.renderWorkspace(this.lastSnapshot);
            }
        });
        sparkStrip.append(
            this.sparkCpu.btn,
            this.sparkMem.btn,
            this.sparkMedia.btn,
            this.sparkHeap.btn,
        );

        // ── Data Grid Card ──
        const tableCard = document.createElement("div");
        tableCard.className = "ctm-table-card";
        const gridHead = document.createElement("div");
        gridHead.className = "ctm-grid-head";
        const tableBody = document.createElement("div");
        tableBody.className = "ctm-table-body";
        tableCard.append(gridHead, tableBody);

        // ── Performance Wrap ──
        const perfWrap = document.createElement("div");
        perfWrap.className = "ctm-perf-wrap";
        perfWrap.style.display = "none";

        workspace.append(pageHead, sparkStrip, tableCard, perfWrap);
        body.append(rail, workspace);

        // ── Bottom Argus Status Bar ──
        const statusbar = document.createElement("div");
        statusbar.className = "ctm-statusbar";

        const statusLeft = document.createElement("div");
        statusLeft.className = "ctm-status-left";
        statusLeft.textContent = "正在连接 QQ 进程指标…";

        const statusRight = document.createElement("div");
        statusRight.className = "ctm-status-right";

        const livePill = document.createElement("div");
        livePill.className = "ctm-live-pill";
        const liveDot = document.createElement("span");
        liveDot.className = "ctm-live-dot";
        liveDot.dataset.paused = String(this.paused);

        const intervalSelect = document.createElement("select");
        intervalSelect.className = "ctm-status-select";
        intervalSelect.title = "采样刷新频率";
        const intervalOpts: Array<[string, string]> = [
            ["1000", "每 1 秒刷新"],
            ["2000", "每 2 秒刷新"],
            ["5000", "每 5 秒刷新"],
            ["0", "手动刷新"],
        ];
        for (const [val, lbl] of intervalOpts) {
            const opt = document.createElement("option");
            opt.value = val;
            opt.textContent = lbl;
            intervalSelect.append(opt);
        }
        intervalSelect.value = this.paused ? "0" : String(this.intervalMs);
        intervalSelect.addEventListener("change", () => {
            const val = Number(intervalSelect.value);
            if (!Number.isFinite(val) || val <= 0) {
                this.paused = true;
                this.stopTimer();
            }
            else {
                this.intervalMs = val;
                this.paused = false;
                this.restartTimer();
                void this.refreshNow(this.deepProbe);
            }
            this.syncStatusControls();
        });
        livePill.append(liveDot, intervalSelect);

        const pauseBtn = document.createElement("button");
        pauseBtn.type = "button";
        pauseBtn.className = "ctm-status-btn";
        pauseBtn.innerHTML = this.paused ? ICON_PLAY : ICON_PAUSE;
        pauseBtn.title = this.paused ? "恢复实时刷新" : "暂停刷新";
        pauseBtn.addEventListener("click", () => {
            this.paused = !this.paused;
            if (!this.paused && this.intervalMs <= 0) {
                this.intervalMs = 2000;
            }
            this.syncStatusControls();
            if (this.paused) {
                this.stopTimer();
            }
            else {
                this.restartTimer();
                void this.refreshNow(this.deepProbe);
            }
        });

        const kbdPill = document.createElement("span");
        kbdPill.className = "ctm-kbd";
        kbdPill.textContent = "Shift+Esc";
        kbdPill.title = "全局快捷键：Shift + Esc 呼出或关闭";

        statusRight.append(livePill, pauseBtn, kbdPill);
        statusbar.append(statusLeft, statusRight);

        shell.append(header, body, statusbar);
        dialog.append(shell);
        document.body.append(dialog);

        this.dialogEl = dialog;
        this.searchInputEl = searchInput;
        this.searchClearEl = searchClear;
        this.pageTitleEl = pageTitle;
        this.pageSubEl = pageSub;
        this.treeToggleBtnEl = treeToggleBtn;
        this.poolToggleBtnEl = poolToggleBtn;
        this.poolToggleIconEl = poolToggleIcon;
        this.poolToggleLabelEl = poolToggleLabel;
        this.pluginFolderBtnEl = pluginFolderBtn;
        this.deepChipBtnEl = deepChipBtn;
        this.sparkStripEl = sparkStrip;
        this.tableCardEl = tableCard;
        this.gridHeadEl = gridHead;
        this.tableBodyEl = tableBody;
        this.perfWrapEl = perfWrap;
        this.statusLeftEl = statusLeft;
        this.liveDotEl = liveDot;
        this.intervalSelectEl = intervalSelect;
        this.pauseBtnEl = pauseBtn;

        this.buildGridHeader();
        this.syncViewState();
        this.syncPoolButton();
        this.syncStatusControls();

        this.dock = createDockableWindow({
            id: "task-manager",
            title: "任务管理器",
            iconSvg: TASK_MANAGER_ICON_SVG,
            element: dialog,
            onClose: () => this.close(),
            isOpen: () => this.isOpen(),
            onMinimizedChange: minimized => {
                if (!minimized && !this.disposed && this.isOpen()) {
                    if (this.lastSnapshot) {
                        const winStats = computeAggregateWindowStats(this.lastSnapshot.windows);
                        if (this.activeTab !== "performance") {
                            this.renderSparkStrip(this.lastSnapshot, winStats);
                        }
                        this.renderWorkspace(this.lastSnapshot, winStats);
                    }
                    if (!this.paused) {
                        void this.refreshNow(this.deepProbe);
                    }
                }
            },
            sideWidth: "560px",
            cornerWidth: "520px",
        });
        this.dock.mountControls({
            container: headerActions,
            before: closeBtn,
            dragHandle: header,
        });
    }

    private toggleSort(field: SortField): void {
        if (this.sortField === field) {
            this.sortDir = this.sortDir === "desc" ? "asc" : "desc";
        }
        else {
            this.sortField = field;
            this.sortDir = field === "name" || field === "pid" ? "asc" : "desc";
        }
        if (this.lastSnapshot) {
            this.renderWorkspace(this.lastSnapshot);
        }
    }

    private syncViewState(): void {
        for (const [tab, btn] of this.railNavBtns) {
            btn.dataset.active = String(tab === this.activeTab);
        }
        if (this.pageTitleEl) {
            this.pageTitleEl.textContent = this.activeTab === "processes"
                ? "进程"
                : this.activeTab === "windows"
                    ? "界面"
                    : this.activeTab === "plugins"
                        ? "插件"
                        : "性能";
        }
        const isPerf = this.activeTab === "performance";
        const isPlugins = this.activeTab === "plugins";
        if (this.treeToggleBtnEl) {
            this.treeToggleBtnEl.style.display = this.activeTab === "processes" ? "" : "none";
        }
        if (this.poolToggleBtnEl) {
            this.poolToggleBtnEl.style.display = isPerf || isPlugins ? "none" : "";
        }
        if (this.pluginFolderBtnEl) {
            this.pluginFolderBtnEl.style.display = isPlugins ? "" : "none";
        }
        if (isPlugins && this.pluginList.length === 0) {
            void this.refreshPlugins();
        }
        if (this.deepChipBtnEl) {
            this.deepChipBtnEl.style.display = "";
        }
        if (this.sparkStripEl) {
            this.sparkStripEl.style.display = isPerf ? "none" : "";
        }
        if (this.tableCardEl) {
            this.tableCardEl.style.display = isPerf ? "none" : "";
        }
        if (this.perfWrapEl) {
            this.perfWrapEl.style.display = isPerf ? "" : "none";
        }
        if (this.searchInputEl && this.searchClearEl) {
            this.searchClearEl.dataset.show = String(this.searchQuery.length > 0);
        }
    }

    private syncPoolButton(): void {
        if (!this.poolToggleBtnEl || !this.poolToggleIconEl || !this.poolToggleLabelEl) {
            return;
        }
        const poolCount = this.lastSnapshot?.summary.poolWindowCount ?? 0;
        const nextActive = String(this.hidePooled);
        if (this.poolToggleBtnEl.dataset.active !== nextActive) {
            this.poolToggleBtnEl.dataset.active = nextActive;
        }
        if (this.lastPoolHideState !== this.hidePooled) {
            this.lastPoolHideState = this.hidePooled;
            this.poolToggleIconEl.innerHTML = this.hidePooled ? ICON_EYE_OFF : ICON_EYE;
        }
        setTextIfChanged(
            this.poolToggleLabelEl,
            this.hidePooled ? `已隐池 (${poolCount})` : `后台池 (${poolCount})`,
        );
    }

    private syncStatusControls(): void {
        if (this.liveDotEl) {
            this.liveDotEl.dataset.paused = String(this.paused);
        }
        if (this.intervalSelectEl) {
            this.intervalSelectEl.value = this.paused ? "0" : String(this.intervalMs);
        }
        if (this.pauseBtnEl) {
            this.pauseBtnEl.innerHTML = this.paused ? ICON_PLAY : ICON_PAUSE;
            this.pauseBtnEl.title = this.paused ? "恢复实时刷新" : "暂停刷新";
        }
    }

    private renderSnapshot(
        snap: TaskManagerSnapshot,
        precomputedWinStats?: ReturnType<typeof computeAggregateWindowStats>,
    ): void {
        if (!snap.ok) {
            if (this.pageSubEl) {
                this.pageSubEl.textContent = snap.error || "采样异常";
            }
            return;
        }

        const { summary } = snap;
        const hasPrivate = summary.totalPrivateBytesKB > 0;
        const primaryTotalKB = hasPrivate ? summary.totalPrivateBytesKB : summary.totalWorkingSetKB;
        const totalMemText = formatKB(primaryTotalKB);

        if (this.pageSubEl) {
            this.pageSubEl.textContent = this.paused
                ? `已暂停 · ${formatClock(snap.capturedAt)}`
                : `实时 · ${formatClock(snap.capturedAt)}`;
        }

        // Update dock capsule badge even while minimized
        const badgeTone = primaryTotalKB >= 1536 * 1024 ? "warn" : "idle";
        this.dock?.setBadge(`${totalMemText} · ${summary.totalCpuPercent.toFixed(0)}%`, badgeTone);

        if (this.statusLeftEl) {
            const parts = [
                `进程 ${summary.processCount}`,
                `界面 ${summary.windowCount} (可见 ${summary.visibleWindowCount} · 池化 ${summary.poolWindowCount})`,
                `工作集 ${formatKB(summary.totalWorkingSetKB)}`,
                `已运行 ${formatUptime(summary.uptimeSec)}`,
            ];
            this.statusLeftEl.textContent = parts.join("  ·  ");
        }

        this.syncPoolButton();

        if (!this.dock?.isMinimized()) {
            const winStats = precomputedWinStats ?? computeAggregateWindowStats(snap.windows);
            if (this.activeTab !== "performance") {
                this.renderSparkStrip(snap, winStats);
            }
            this.renderWorkspace(snap, winStats);
        }
    }

    private renderSparkStrip(
        snap: TaskManagerSnapshot,
        precomputedWinStats?: ReturnType<typeof computeAggregateWindowStats>,
    ): void {
        const { summary, windows } = snap;
        const hasPrivate = summary.totalPrivateBytesKB > 0;
        const primaryTotalKB = hasPrivate ? summary.totalPrivateBytesKB : summary.totalWorkingSetKB;
        const primaryTotalMB = primaryTotalKB / 1024;
        const sysTotalBytes = Math.max(1, summary.systemTotalMemBytes);
        const sysPct = ((primaryTotalKB * 1024) / sysTotalBytes) * 100;
        const winStats = precomputedWinStats ?? computeAggregateWindowStats(windows);
        const totalHeapBytes = summary.mainHeapUsedBytes + winStats.rendererHeapUsedBytes;

        // Active highlight sync with sort
        this.sparkCpu.btn.dataset.active = String(this.sortField === "cpu");
        this.sparkMem.btn.dataset.active = String(this.sortField === "memory");
        this.sparkMedia.btn.dataset.active = String(this.sortField === "media");
        this.sparkHeap.btn.dataset.active = "false";

        // 1. CPU
        const cpuVals = this.history.map(h => h.cpu);
        const cpuCeil = niceScaleCeiling(Math.max(10, ...cpuVals), [25, 50, 100]);
        setTextIfChanged(this.sparkCpu.ceil, `${cpuCeil}%`);
        setTextIfChanged(this.sparkCpu.val, `${summary.totalCpuPercent.toFixed(1)}`);
        setTextIfChanged(this.sparkCpu.unit, "%");
        setTextIfChanged(this.sparkCpu.sub, `${summary.processCount} 个 QQ 进程 · ${summary.cpuCores || 1} 核`);
        updateSvgChart(this.sparkCpu.chart, cpuVals, cpuCeil);

        // 2. Memory (aligned with Windows Task Manager Private Working Set)
        const memVals = this.history.map(h => h.memPrivateMB);
        const memCeilMB = niceScaleCeiling(Math.max(primaryTotalMB, ...memVals, 512), [1024, 2048, 4096, 8192]);
        setTextIfChanged(this.sparkMem.ceil, formatGBNum(sysTotalBytes));
        if (primaryTotalMB >= 1024) {
            setTextIfChanged(this.sparkMem.val, (primaryTotalMB / 1024).toFixed(2));
            setTextIfChanged(this.sparkMem.unit, `GB / ${formatGBNum(sysTotalBytes)}`);
        }
        else {
            setTextIfChanged(this.sparkMem.val, primaryTotalMB.toFixed(0));
            setTextIfChanged(this.sparkMem.unit, `MB / ${formatGBNum(sysTotalBytes)}`);
        }
        setTextIfChanged(this.sparkMem.sub, `占系统 ${sysPct.toFixed(1)}% · 工作集 ${formatKB(summary.totalWorkingSetKB)}`);
        updateSvgChart(this.sparkMem.chart, memVals, memCeilMB);

        // 3. Decoded Image/Canvas Bitmap
        const mediaMB = winStats.totalMediaBytes / (1024 * 1024);
        const mediaVals = this.history.map(h => h.mediaMB);
        const mediaCeil = niceScaleCeiling(Math.max(mediaMB, ...mediaVals, 16), [32, 64, 128, 256, 512]);
        setTextIfChanged(this.sparkMedia.ceil, `${mediaCeil} MB`);
        setTextIfChanged(this.sparkMedia.val, mediaMB >= 100 ? mediaMB.toFixed(0) : mediaMB.toFixed(1));
        setTextIfChanged(this.sparkMedia.unit, "MB");
        setTextIfChanged(this.sparkMedia.sub, `${summary.windowCount} 界面 · ${winStats.totalImages} 图 · ${winStats.totalDomNodes.toLocaleString()} DOM`);
        updateSvgChart(this.sparkMedia.chart, mediaVals, mediaCeil);

        // 4. V8 JS Heap (Main + Renderer)
        const heapMB = totalHeapBytes / (1024 * 1024);
        const heapVals = this.history.map(h => h.heapTotalMB);
        const heapCeil = niceScaleCeiling(Math.max(heapMB, ...heapVals, 128), [256, 512, 1024, 2048]);
        setTextIfChanged(this.sparkHeap.ceil, `${heapCeil} MB`);
        setTextIfChanged(this.sparkHeap.val, heapMB >= 100 ? heapMB.toFixed(0) : heapMB.toFixed(1));
        setTextIfChanged(this.sparkHeap.unit, "MB");
        setTextIfChanged(
            this.sparkHeap.sub,
            winStats.rendererHeapUsedBytes > 0
                ? `主进程 ${formatBytes(summary.mainHeapUsedBytes)} · 渲染 ${formatBytes(winStats.rendererHeapUsedBytes)}`
                : `主进程 ${formatBytes(summary.mainHeapUsedBytes)} · 总堆 ${formatBytes(summary.mainHeapTotalBytes)}`,
        );
        updateSvgChart(this.sparkHeap.chart, heapVals, heapCeil);
    }

    private buildGridHeader(): void {
        if (!this.gridHeadEl || this.gridHeadRefs) {
            return;
        }
        const makeCol = (cls: string, field?: SortField): {
            btn: HTMLButtonElement;
            total: HTMLSpanElement;
            label: HTMLSpanElement;
        } => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = cls;
            const total = document.createElement("span");
            total.className = "ctm-th__total";
            const label = document.createElement("span");
            label.className = "ctm-th__label";
            btn.append(total, label);
            if (field) {
                btn.addEventListener("click", () => this.toggleSort(field));
            }
            return { btn, total, label };
        };

        const nameCol = makeCol("ctm-th ctm-th--name", "name");
        nameCol.total.className = "ctm-th__total ctm-th__total--filter";
        const filterIcon = document.createElement("span");
        filterIcon.style.display = "inline-flex";
        filterIcon.innerHTML = ICON_FILTER;
        const nameCount = document.createElement("span");
        nameCol.total.append(filterIcon, nameCount);

        const pidCol = makeCol("ctm-th ctm-col-pid", "pid");
        pidCol.total.textContent = "\u00A0";

        const cpuCol = makeCol("ctm-th", "cpu");
        const memCol = makeCol("ctm-th", "memory");
        const mediaCol = makeCol("ctm-th ctm-col-detail", "media");

        const actCol = makeCol("ctm-th ctm-th--static");
        actCol.total.textContent = "\u00A0";
        actCol.label.textContent = "操作";

        this.gridHeadEl.replaceChildren(
            nameCol.btn,
            pidCol.btn,
            cpuCol.btn,
            memCol.btn,
            mediaCol.btn,
            actCol.btn,
        );
        this.gridHeadRefs = {
            nameBtn: nameCol.btn,
            nameCount,
            nameLabel: nameCol.label,
            pidBtn: pidCol.btn,
            pidLabel: pidCol.label,
            cpuBtn: cpuCol.btn,
            cpuTotal: cpuCol.total,
            cpuLabel: cpuCol.label,
            memBtn: memCol.btn,
            memTotal: memCol.total,
            memLabel: memCol.label,
            mediaBtn: mediaCol.btn,
            mediaTotal: mediaCol.total,
            mediaLabel: mediaCol.label,
        };
    }

    private renderWorkspace(
        snap: TaskManagerSnapshot,
        precomputedWinStats?: ReturnType<typeof computeAggregateWindowStats>,
    ): void {
        if (this.activeTab === "performance") {
            this.renderPerformanceView(snap);
            return;
        }
        const winStats = precomputedWinStats ?? computeAggregateWindowStats(snap.windows);
        const pluginEntries = this.activeTab === "plugins" ? this.buildPluginAggEntries(snap) : undefined;
        this.renderTableHeader(snap, winStats, pluginEntries);
        this.renderTableBody(snap, pluginEntries);
    }

    private renderTableHeader(
        snap: TaskManagerSnapshot,
        precomputedWinStats?: ReturnType<typeof computeAggregateWindowStats>,
        precomputedPluginEntries?: PluginAggEntry[],
    ): void {
        const refs = this.gridHeadRefs;
        if (!refs) {
            return;
        }
        const { summary, windows } = snap;
        const primaryTotalKB = summary.totalPrivateBytesKB > 0
            ? summary.totalPrivateBytesKB
            : summary.totalWorkingSetKB;
        const winStats = precomputedWinStats ?? computeAggregateWindowStats(windows);

        const caret = (field: SortField): string => {
            if (this.sortField !== field) {
                return "";
            }
            return this.sortDir === "desc" ? " ⌄" : " ⌃";
        };

        if (this.activeTab === "plugins") {
            const agg = precomputedPluginEntries ?? this.buildPluginAggEntries(snap);
            const runningCnt = agg.filter(e => e.plugin.loaded && !e.plugin.disabled).length;
            const totalPluginBytes = agg.reduce((s, e) => s + e.primaryBytes, 0);
            const totalPluginDom = agg.reduce((s, e) => s + e.domNodeCount, 0);
            const totalPluginStyles = agg.reduce((s, e) => s + e.styleCount, 0);

            setTextIfChanged(refs.nameCount, `${agg.length} 插件 · ${runningCnt} 运行`);
            setTextIfChanged(refs.nameLabel, `插件名称${caret("name")}`);
            refs.nameBtn.dataset.sorted = String(this.sortField === "name");

            setTextIfChanged(refs.pidLabel, `类型${caret("pid")}`);
            refs.pidBtn.dataset.sorted = String(this.sortField === "pid");

            setTextIfChanged(refs.cpuTotal, `${runningCnt}/${agg.length}`);
            setTextIfChanged(refs.cpuLabel, `入口${caret("cpu")}`);
            refs.cpuBtn.dataset.sorted = String(this.sortField === "cpu");

            setTextIfChanged(refs.memTotal, formatBytes(totalPluginBytes));
            setTextIfChanged(refs.memLabel, `位图 / 内存${caret("memory")}`);
            refs.memBtn.dataset.sorted = String(this.sortField === "memory");

            setTextIfChanged(
                refs.mediaTotal,
                totalPluginDom > 0
                    ? `${totalPluginDom.toLocaleString()} DOM`
                    : `${totalPluginStyles} 样式`,
            );
            setTextIfChanged(refs.mediaLabel, `详情 / 样式${caret("media")}`);
            refs.mediaBtn.dataset.sorted = String(this.sortField === "media");
            return;
        }

        const countText = this.activeTab === "processes"
            ? `${summary.processCount} 进程 · ${summary.windowCount} 界面`
            : `${summary.windowCount} 个界面`;

        setTextIfChanged(refs.nameCount, countText);
        setTextIfChanged(refs.nameLabel, `名称${caret("name")}`);
        refs.nameBtn.dataset.sorted = String(this.sortField === "name");

        setTextIfChanged(refs.pidLabel, `${this.activeTab === "windows" ? "WC / PID" : "PID"}${caret("pid")}`);
        refs.pidBtn.dataset.sorted = String(this.sortField === "pid");

        setTextIfChanged(refs.cpuTotal, `${summary.totalCpuPercent.toFixed(1)}%`);
        setTextIfChanged(refs.cpuLabel, `CPU${caret("cpu")}`);
        refs.cpuBtn.dataset.sorted = String(this.sortField === "cpu");

        setTextIfChanged(refs.memTotal, formatKB(primaryTotalKB));
        setTextIfChanged(refs.memLabel, `${this.activeTab === "windows" ? "位图 / 内存" : "内存"}${caret("memory")}`);
        refs.memBtn.dataset.sorted = String(this.sortField === "memory");

        setTextIfChanged(
            refs.mediaTotal,
            winStats.totalMediaBytes > 0
                ? formatBytes(winStats.totalMediaBytes)
                : `${winStats.totalDomNodes.toLocaleString()} DOM`,
        );
        setTextIfChanged(refs.mediaLabel, `位图 / 详情${caret("media")}`);
        refs.mediaBtn.dataset.sorted = String(this.sortField === "media");
    }

    private reconcileBodyChildren(desired: readonly HTMLElement[]): void {
        const body = this.tableBodyEl;
        if (!body) {
            return;
        }
        const desiredSet = new Set<Node>(desired);
        // Remove nodes no longer in view
        let child = body.firstChild;
        while (child) {
            const next = child.nextSibling;
            if (!desiredSet.has(child)) {
                body.removeChild(child);
            }
            child = next;
        }
        // Patch order in place without detaching already-positioned elements
        for (let i = 0; i < desired.length; i += 1) {
            const target = desired[i];
            const current = body.childNodes[i] ?? null;
            if (current !== target) {
                body.insertBefore(target, current);
            }
        }
    }

    private renderTableBody(
        snap: TaskManagerSnapshot,
        precomputedPluginEntries?: PluginAggEntry[],
    ): void {
        if (!this.tableBodyEl) {
            return;
        }
        const desired: HTMLElement[] = [];
        const alivePids = new Set<number>(snap.processes.map(p => p.pid));
        const aliveWcIds = new Set<number>(snap.windows.map(w => w.webContentsId));

        if (this.activeTab === "processes") {
            this.collectProcessTreeRows(desired, snap);
        }
        else if (this.activeTab === "plugins") {
            this.collectPluginRows(desired, snap, precomputedPluginEntries);
        }
        else {
            this.collectFlatWindowRows(desired, snap);
        }

        if (desired.length === 0) {
            if (!this.emptyEl) {
                this.emptyEl = document.createElement("div");
                this.emptyEl.className = "ctm-empty";
            }
            setTextIfChanged(
                this.emptyEl,
                this.searchQuery
                    ? "没有匹配的进程、界面或插件"
                    : this.activeTab === "plugins"
                        ? "暂未检测到已安装的 CloverNT 插件"
                        : "暂无数据",
            );
            desired.push(this.emptyEl);
        }

        this.reconcileBodyChildren(desired);

        // Prune vanished PIDs / WebContents from row pools & state sets so detached rows never accumulate
        for (const pid of this.procRowPool.keys()) {
            if (!alivePids.has(pid)) {
                this.procRowPool.delete(pid);
                this.renMemHeaderPool.delete(pid);
            }
        }
        for (const key of this.procDetailRowPool.keys()) {
            if (key.startsWith("ren:")) {
                const secondColon = key.indexOf(":", 4);
                const pid = Number(secondColon > 4 ? key.slice(4, secondColon) : "");
                if (!Number.isFinite(pid) || !alivePids.has(pid)) {
                    this.procDetailRowPool.delete(key);
                }
            }
        }
        for (const pid of this.collapsedPids) {
            if (!alivePids.has(pid)) this.collapsedPids.delete(pid);
        }
        for (const pid of this.collapsedRendererMemPids) {
            if (!alivePids.has(pid)) this.collapsedRendererMemPids.delete(pid);
        }
        for (const wcId of this.collapsedWindowIds) {
            if (!aliveWcIds.has(wcId)) this.collapsedWindowIds.delete(wcId);
        }
        for (const wcId of this.expandedWindowIds) {
            if (!aliveWcIds.has(wcId)) this.expandedWindowIds.delete(wcId);
        }
        for (const [key, ref] of this.winRowPool) {
            if (!aliveWcIds.has(ref.wcId)) {
                this.winRowPool.delete(key);
            }
        }
        const aliveModKeys = new Set<string>();
        for (const w of snap.windows) {
            if (w.modules) {
                for (const m of w.modules) {
                    aliveModKeys.add(`t:${w.webContentsId}:${m.id}`);
                    aliveModKeys.add(`f:${w.webContentsId}:${m.id}`);
                }
            }
        }
        for (const key of this.modRowPool.keys()) {
            if (!aliveModKeys.has(key)) {
                this.modRowPool.delete(key);
            }
        }
        if (this.pluginList.length > 0) {
            const alivePluginKeys = new Set<string>(this.pluginList.map(p => p.id || p.name));
            for (const key of this.pluginRowPool.keys()) {
                if (!alivePluginKeys.has(key) && !key.startsWith("unmatched:")) {
                    this.pluginRowPool.delete(key);
                }
            }
        }
    }

    private isPluginExpanded(entry: PluginAggEntry): boolean {
        const hasKids = entry.modules.length > 0 || entry.devToolsWindows.length > 0;
        if (!hasKids) {
            return false;
        }
        if (this.searchQuery) {
            return true;
        }
        if (this.expandedPluginKeys.has(entry.key)) {
            return true;
        }
        if (this.collapsedPluginKeys.has(entry.key)) {
            return false;
        }
        if (entry.isNativeDevTools && entry.devToolsWindows.length > 0) {
            return true;
        }
        if (entry.isSelf) {
            return entry.modules.some(m => m.mod.decodedMediaBytes > 0 || (m.mod.id !== "task-manager" && (m.mod.state === "open" || m.mod.state === "minimized")));
        }
        return entry.modules.length === 1 && entry.decodedMediaBytes >= 1024 * 1024;
    }

    private togglePluginExpand(entry: PluginAggEntry): void {
        if (this.isPluginExpanded(entry)) {
            this.collapsedPluginKeys.add(entry.key);
            this.expandedPluginKeys.delete(entry.key);
        }
        else {
            this.collapsedPluginKeys.delete(entry.key);
            this.expandedPluginKeys.add(entry.key);
        }
        if (this.lastSnapshot) {
            this.renderTableBody(this.lastSnapshot);
        }
    }

    private buildPluginAggEntries(snap: TaskManagerSnapshot): PluginAggEntry[] {
        const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");
        const procByPid = new Map<number, TaskManagerProcessItem>();
        for (const p of snap.processes) {
            procByPid.set(p.pid, p);
        }

        // Collect all UI modules, styles, and devtools windows across all WebContents
        const allSelfModules: Array<{ wcId: number; winLabel: string; mod: TaskManagerWindowModule }> = [];
        const allThirdPartyModules: Array<{ wcId: number; winLabel: string; mod: TaskManagerWindowModule }> = [];
        const stylesByNorm = new Map<string, { count: number; bytes: number }>();
        const dtWindows: TaskManagerWindowItem[] = [];

        for (const w of snap.windows) {
            if (w.category === "devtools") {
                dtWindows.push(w);
            }
            if (w.modules) {
                for (const mod of w.modules) {
                    if (mod.kind === "plugin") {
                        allSelfModules.push({ wcId: w.webContentsId, winLabel: w.label, mod });
                    }
                    else if (mod.kind === "third-party") {
                        allThirdPartyModules.push({ wcId: w.webContentsId, winLabel: w.label, mod });
                    }
                }
            }
            if (w.pluginStyles) {
                for (const st of w.pluginStyles) {
                    const nk = norm(st.pluginKey);
                    if (!nk) continue;
                    const cur = stylesByNorm.get(nk) ?? { count: 0, bytes: 0 };
                    cur.count += st.count;
                    cur.bytes += st.bytes;
                    stylesByNorm.set(nk, cur);
                }
            }
        }

        // Dedicated renderer processes serving only DevTools windows -> attribute directly to NativeDevTools!
        const dtDedicatedPids = new Set<number>();
        const windowsByPid = new Map<number, TaskManagerWindowItem[]>();
        for (const w of snap.windows) {
            const arr = windowsByPid.get(w.pid) ?? [];
            arr.push(w);
            windowsByPid.set(w.pid, arr);
        }
        for (const dtWin of dtWindows) {
            const siblings = windowsByPid.get(dtWin.pid) ?? [];
            if (siblings.length > 0 && siblings.every(s => s.category === "devtools")) {
                dtDedicatedPids.add(dtWin.pid);
            }
        }
        let dtDedicatedBytes = 0;
        for (const pid of dtDedicatedPids) {
            const proc = procByPid.get(pid);
            if (proc) {
                dtDedicatedBytes += effectiveMemKB(proc) * 1024;
            }
        }

        const matchedThirdPartyIdx = new Set<number>();
        const entries: PluginAggEntry[] = [];

        for (const plugin of this.pluginList) {
            const pn = norm(plugin.name);
            const isSelf = pn === "clovertaskmanager";
            const isNativeDevTools = pn === "nativedevtools";

            const modules: Array<{ wcId: number; winLabel: string; mod: TaskManagerWindowModule }> = [];
            const isRunningPlugin = plugin.loaded && !plugin.disabled;
            if (isRunningPlugin) {
                if (isSelf) {
                    modules.push(...allSelfModules);
                }
                else {
                    for (let i = 0; i < allThirdPartyModules.length; i += 1) {
                        const item = allThirdPartyModules[i];
                        const explicitOwner = item.mod.pluginName ? norm(item.mod.pluginName) : "";
                        if (explicitOwner) {
                            if (explicitOwner === pn) {
                                modules.push(item);
                                matchedThirdPartyIdx.add(i);
                            }
                            continue;
                        }
                        const ml = norm(item.mod.label);
                        const mi = norm(item.mod.id.replace(/^tp:/i, ""));
                        const exact = (ml && ml === pn) || (mi && mi === pn);
                        const partial = pn.length >= 3 && ((ml.length >= 3 && (ml.includes(pn) || pn.includes(ml))) || (mi.length >= 3 && (mi.includes(pn) || pn.includes(mi))));
                        if (exact || partial) {
                            modules.push(item);
                            matchedThirdPartyIdx.add(i);
                        }
                    }
                }
            }

            const devToolsWindows = isRunningPlugin && isNativeDevTools ? dtWindows : [];
            const dedicatedProcBytes = isRunningPlugin && isNativeDevTools ? dtDedicatedBytes : 0;

            let decodedMediaBytes = 0;
            let domNodeCount = 0;
            let imageCount = 0;
            for (const m of modules) {
                decodedMediaBytes += m.mod.decodedMediaBytes;
                domNodeCount += m.mod.domNodeCount;
                imageCount += m.mod.imageCount;
            }
            for (const dw of devToolsWindows) {
                decodedMediaBytes += dw.decodedMediaBytes ?? 0;
                domNodeCount += dw.domNodeCount ?? 0;
                imageCount += dw.imageCount ?? 0;
            }

            let styleCount = 0;
            let styleBytes = 0;
            if (isRunningPlugin) {
                for (const [sk, sv] of stylesByNorm) {
                    if (pn && (sk === pn || (sk.length >= 3 && pn.length >= 3 && (sk.includes(pn) || pn.includes(sk))))) {
                        styleCount += sv.count;
                        styleBytes += sv.bytes;
                    }
                }
            }

            const primaryBytes = dedicatedProcBytes > 0 ? dedicatedProcBytes : decodedMediaBytes;
            entries.push({
                key: plugin.id || plugin.name,
                plugin,
                normName: pn,
                isSelf,
                isNativeDevTools,
                modules,
                devToolsWindows,
                dedicatedProcBytes,
                decodedMediaBytes,
                domNodeCount,
                imageCount,
                styleCount,
                styleBytes,
                primaryBytes,
            });
        }

        // Fallback entry for any unmatched third-party DOM overlays not listed in runtime.plugins()
        const unmatched = allThirdPartyModules.filter((_, idx) => !matchedThirdPartyIdx.has(idx));
        if (unmatched.length > 0) {
            let uMedia = 0;
            let uDom = 0;
            let uImgs = 0;
            for (const m of unmatched) {
                uMedia += m.mod.decodedMediaBytes;
                uDom += m.mod.domNodeCount;
                uImgs += m.mod.imageCount;
            }
            entries.push({
                key: "unmatched:third-party",
                plugin: {
                    id: "unmatched:third-party",
                    name: "其他第三方注入",
                    type: "external",
                    kind: "external",
                    description: "未在 CloverNT 插件列表登记但检测到注入元素的第三方界面",
                    passive: false,
                    loaded: true,
                    disabled: false,
                    unloadable: false,
                    entries: ["renderer"],
                    dependencies: [],
                },
                normName: "unmatched",
                isSelf: false,
                isNativeDevTools: false,
                modules: unmatched,
                devToolsWindows: [],
                dedicatedProcBytes: 0,
                decodedMediaBytes: uMedia,
                domNodeCount: uDom,
                imageCount: uImgs,
                styleCount: 0,
                styleBytes: 0,
                primaryBytes: uMedia,
            });
        }

        return entries;
    }

    private getOrCreatePluginRow(entry: PluginAggEntry): PluginRowRefs {
        const existing = this.pluginRowPool.get(entry.key);
        if (existing) {
            return existing;
        }
        const row = document.createElement("div");

        const nameCell = document.createElement("div");
        nameCell.className = "ctm-cell ctm-cell--name";

        const chevron = document.createElement("button");
        chevron.type = "button";
        chevron.className = "ctm-chevron";
        chevron.innerHTML = ICON_CHEVRON;

        const chevronSpacer = document.createElement("span");
        chevronSpacer.className = "ctm-chevron-spacer";

        const icon = document.createElement("span");

        const stack = document.createElement("div");
        stack.className = "ctm-name-stack";
        const line = document.createElement("div");
        line.className = "ctm-name-line";
        const title = document.createElement("span");
        title.className = "ctm-name-text";
        const badge = document.createElement("span");
        const verTag = document.createElement("span");
        verTag.className = "ctm-muted-tag";
        line.append(title, badge, verTag);

        const subline = document.createElement("div");
        subline.className = "ctm-subline";
        stack.append(line, subline);
        nameCell.append(chevron, chevronSpacer, icon, stack);

        const typeCell = document.createElement("div");
        typeCell.className = "ctm-cell ctm-cell--pid ctm-col-pid";

        const entryCell = document.createElement("div");
        entryCell.className = "ctm-cell ctm-cell--num ctm-muted-tag";

        const memCell = document.createElement("div");
        const detailCell = document.createElement("div");
        const detailSpan = document.createElement("span");
        detailSpan.className = "ctm-ellipsis";
        detailCell.append(detailSpan);

        const actCell = document.createElement("div");
        actCell.className = "ctm-cell ctm-cell--actions";

        const folderBtn = document.createElement("button");
        folderBtn.type = "button";
        folderBtn.className = "ctm-act-btn";
        folderBtn.innerHTML = ICON_FOLDER;
        folderBtn.title = "打开插件所在目录";

        const reloadBtn = document.createElement("button");
        reloadBtn.type = "button";
        reloadBtn.className = "ctm-act-btn";
        reloadBtn.innerHTML = ICON_RELOAD;

        const toggleBtn = document.createElement("button");
        toggleBtn.type = "button";
        toggleBtn.className = "ctm-act-btn";
        toggleBtn.innerHTML = ICON_POWER;

        actCell.append(folderBtn, reloadBtn, toggleBtn);
        row.append(nameCell, typeCell, entryCell, memCell, detailCell, actCell);

        const refs: PluginRowRefs = {
            pluginKey: entry.key,
            pluginId: entry.plugin.id,
            pluginName: entry.plugin.name,
            isDisabled: entry.plugin.disabled,
            row,
            chevron,
            chevronSpacer,
            icon,
            iconKey: "",
            title,
            badge,
            verTag,
            subline,
            typeCell,
            entryCell,
            memCell,
            detailCell,
            detailSpan,
            folderBtn,
            reloadBtn,
            toggleBtn,
        };

        chevron.addEventListener("click", e => {
            e.stopPropagation();
            if (!this.lastSnapshot) return;
            const latest = this.buildPluginAggEntries(this.lastSnapshot).find(x => x.key === refs.pluginKey);
            if (latest) {
                this.togglePluginExpand(latest);
            }
        });
        folderBtn.addEventListener("click", () => {
            void this.runPluginLifecycleAction("folder", refs.pluginId, refs.pluginName, folderBtn);
        });
        reloadBtn.addEventListener("click", () => {
            void this.runPluginLifecycleAction("reload", refs.pluginId, refs.pluginName, reloadBtn);
        });
        toggleBtn.addEventListener("click", () => {
            void this.runPluginLifecycleAction(
                refs.isDisabled ? "enable" : "disable",
                refs.pluginId,
                refs.pluginName,
                toggleBtn,
            );
        });

        this.pluginRowPool.set(entry.key, refs);
        return refs;
    }

    private collectPluginRows(
        out: HTMLElement[],
        snap: TaskManagerSnapshot,
        precomputedEntries?: PluginAggEntry[],
    ): void {
        const allEntries = precomputedEntries ?? this.buildPluginAggEntries(snap);
        if (allEntries.length === 0) {
            return;
        }

        const q = this.searchQuery;
        const filtered = allEntries.filter(e => {
            if (!q) return true;
            const p = e.plugin;
            if (
                p.name.toLowerCase().includes(q)
                || p.id.toLowerCase().includes(q)
                || (p.description?.toLowerCase().includes(q) ?? false)
                || (p.author?.toLowerCase().includes(q) ?? false)
                || p.kind.toLowerCase().includes(q)
                || (p.loaded && !p.disabled && "运行中".includes(q))
                || (p.disabled && "已禁用".includes(q))
            ) {
                return true;
            }
            return e.modules.some(m => this.matchModule(m.mod))
                || e.devToolsWindows.some(dw => dw.label.toLowerCase().includes(q));
        });

        const dir = this.sortDir === "desc" ? 1 : -1;
        filtered.sort((a, b) => {
            const aRun = a.plugin.loaded && !a.plugin.disabled ? 1 : 0;
            const bRun = b.plugin.loaded && !b.plugin.disabled ? 1 : 0;
            if (this.sortField === "name") {
                return a.plugin.name.localeCompare(b.plugin.name, "zh-CN") * -dir;
            }
            if (this.sortField === "pid") {
                return a.plugin.kind.localeCompare(b.plugin.kind) * -dir;
            }
            if (this.sortField === "cpu") {
                return ((bRun - aRun) || (b.primaryBytes - a.primaryBytes)) * dir;
            }
            if (this.sortField === "media") {
                return ((b.domNodeCount - a.domNodeCount) || (b.styleCount - a.styleCount)) * dir;
            }
            // Default / memory: running plugins first, then highest memory/DOM
            return (bRun - aRun)
                || (b.primaryBytes - a.primaryBytes) * dir
                || (b.domNodeCount - a.domNodeCount) * dir
                || a.plugin.name.localeCompare(b.plugin.name, "zh-CN");
        });

        const runningCnt = allEntries.filter(e => e.plugin.loaded && !e.plugin.disabled).length;
        const disabledCnt = allEntries.filter(e => e.plugin.disabled).length;
        const totalPluginMedia = allEntries.reduce((s, e) => s + e.decodedMediaBytes, 0);
        const totalDedicated = allEntries.reduce((s, e) => s + e.dedicatedProcBytes, 0);
        const totalStyles = allEntries.reduce((s, e) => s + e.styleCount, 0);
        const stripKey = `${allEntries.length}|${runningCnt}|${disabledCnt}|${formatBytes(totalPluginMedia)}|${formatBytes(totalDedicated)}|${totalStyles}`;
        if (!this.pluginStripEl) {
            this.pluginStripEl = document.createElement("div");
            this.pluginStripEl.className = "ctm-shared-strip";
        }
        if (this.pluginStripKey !== stripKey) {
            this.pluginStripKey = stripKey;
            const dtPart = totalDedicated > 0 ? ` · DevTools <strong>${formatBytes(totalDedicated)}</strong>` : "";
            this.pluginStripEl.innerHTML = `共 <strong>${allEntries.length}</strong> 个插件（运行中 <strong>${runningCnt}</strong> · 已禁用 ${disabledCnt}），界面位图 <strong>${formatBytes(totalPluginMedia)}</strong>${dtPart} · ${totalStyles} 样式。`;
        }
        out.push(this.pluginStripEl);

        const kindLabelMap: Record<string, string> = {
            js: "JS",
            mixed: "混合",
            native: "原生",
            external: "外部",
        };
        const entryLabel = (p: CloverPluginInfo): string => {
            if (p.disabled) return "已禁用";
            const e = p.entries || [];
            const hasMain = e.includes("main");
            const hasRen = e.includes("renderer");
            const hasNat = e.includes("native");
            if (hasNat && hasRen) return "原生+渲染";
            if (hasMain && hasRen) return "主+渲染";
            if (hasNat) return "原生DLL";
            if (hasMain) return "主进程";
            if (hasRen) return "渲染层";
            return p.loaded ? "已加载" : "未加载";
        };

        for (const entry of filtered) {
            const p = entry.plugin;
            const ref = this.getOrCreatePluginRow(entry);
            ref.pluginId = p.id;
            ref.pluginName = p.name;
            ref.isDisabled = p.disabled;

            const hasKids = entry.modules.length > 0 || entry.devToolsWindows.length > 0;
            const expanded = hasKids && this.isPluginExpanded(entry);
            const isRunning = p.loaded && !p.disabled;

            setClassIfChanged(ref.row, `ctm-row${p.disabled ? " ctm-row--disabled-plugin" : ""}`);
            ref.chevron.style.display = hasKids ? "" : "none";
            ref.chevronSpacer.style.display = hasKids ? "none" : "";
            if (hasKids) {
                ref.chevron.dataset.collapsed = String(!expanded);
                const kidCnt = entry.modules.length + entry.devToolsWindows.length;
                ref.chevron.title = expanded ? `折叠「${p.name}」的 ${kidCnt} 个活动子项` : `展开查看「${p.name}」的 ${kidCnt} 个活动子项`;
            }

            const desiredIconKey = p.logoDataUrl
                ? `img:${p.logoDataUrl.slice(0, 32)}`
                : (!isRunning ? "off" : p.kind);
            if (ref.iconKey !== desiredIconKey) {
                ref.iconKey = desiredIconKey;
                const iconCls = !isRunning
                    ? "ctm-row-icon ctm-row-icon--plugin-off"
                    : p.kind === "native"
                        ? "ctm-row-icon ctm-row-icon--plugin-native"
                        : p.kind === "mixed"
                            ? "ctm-row-icon ctm-row-icon--plugin-mixed"
                            : "ctm-row-icon ctm-row-icon--plugin-js";
                ref.icon.className = iconCls;
                if (p.logoDataUrl) {
                    const im = document.createElement("img");
                    im.src = p.logoDataUrl;
                    im.alt = "";
                    ref.icon.replaceChildren(im);
                }
                else {
                    ref.icon.innerHTML = ICON_NAV_PLUGIN;
                }
            }

            setTextIfChanged(ref.title, p.name);
            ref.title.title = [
                p.name,
                p.version ? `v${p.version}` : "",
                p.author ? `by ${p.author}` : "",
                p.description || "",
            ].filter(Boolean).join(" · ");

            if (isRunning) {
                setClassIfChanged(ref.badge, "ctm-badge ctm-badge--focused");
                setTextIfChanged(ref.badge, "运行中");
            }
            else if (p.disabled) {
                setClassIfChanged(ref.badge, "ctm-badge");
                setTextIfChanged(ref.badge, "已禁用");
            }
            else {
                setClassIfChanged(ref.badge, "ctm-badge ctm-badge--minimized");
                setTextIfChanged(ref.badge, "未加载");
            }

            if (p.version) {
                ref.verTag.style.display = "";
                setTextIfChanged(ref.verTag, `v${p.version}`);
            }
            else {
                ref.verTag.style.display = "none";
            }

            const descText = p.description || (p.author ? `作者：${p.author}` : p.id);
            setTextIfChanged(ref.subline, descText);
            ref.subline.title = descText;

            setTextIfChanged(ref.typeCell, kindLabelMap[p.kind] || p.type || "插件");
            setTextIfChanged(ref.entryCell, entryLabel(p));

            if (entry.dedicatedProcBytes > 0) {
                const lvl = memHeatLevel(entry.dedicatedProcBytes / 1024);
                setClassIfChanged(ref.memCell, `ctm-cell ctm-cell--num ${heatClass(lvl)}`);
                setTextIfChanged(ref.memCell, formatBytes(entry.dedicatedProcBytes));
                ref.memCell.title = `独立 DevTools 渲染进程专用内存 ${formatBytes(entry.dedicatedProcBytes)}`;
            }
            else if (entry.decodedMediaBytes > 0) {
                const lvl = mediaHeatLevel(entry.decodedMediaBytes, 0);
                setClassIfChanged(ref.memCell, `ctm-cell ctm-cell--num ${heatClass(lvl)}`);
                setTextIfChanged(ref.memCell, formatBytes(entry.decodedMediaBytes));
                ref.memCell.title = `所有界面累计解码位图约 ${formatBytes(entry.decodedMediaBytes)}（${entry.imageCount} 图 · ${entry.domNodeCount.toLocaleString()} DOM）`;
            }
            else if (entry.domNodeCount > 0) {
                const lvl = mediaHeatLevel(0, entry.domNodeCount);
                setClassIfChanged(ref.memCell, `ctm-cell ctm-cell--num ${heatClass(lvl)}`);
                setTextIfChanged(ref.memCell, `${entry.domNodeCount.toLocaleString()} DOM`);
                ref.memCell.title = `当前在界面中挂载 ${entry.domNodeCount.toLocaleString()} 个 DOM 节点，无解码图片位图`;
            }
            else if (entry.styleBytes > 0) {
                setClassIfChanged(ref.memCell, "ctm-cell ctm-cell--num ctm-muted-tag");
                setTextIfChanged(ref.memCell, `${formatBytes(entry.styleBytes)} CSS`);
                ref.memCell.title = `注入 ${entry.styleCount} 个样式表，共 ${formatBytes(entry.styleBytes)}`;
            }
            else if (!isRunning) {
                setClassIfChanged(ref.memCell, "ctm-cell ctm-cell--num ctm-muted-tag");
                setTextIfChanged(ref.memCell, "—");
                ref.memCell.title = p.disabled ? "插件已禁用，未占用内存" : "插件尚未加载";
            }
            else if (p.kind === "native") {
                setClassIfChanged(ref.memCell, "ctm-cell ctm-cell--num ctm-muted-tag");
                setTextIfChanged(ref.memCell, entry.isNativeDevTools ? "待命" : "共享主进程");
                ref.memCell.title = entry.isNativeDevTools
                    ? "NativeDevTools 已就绪，打开 DevTools 窗口后将显示其独立进程内存"
                    : "原生 DLL 加载于 QQ 主进程内，共享主进程堆内存";
            }
            else {
                setClassIfChanged(ref.memCell, "ctm-cell ctm-cell--num ctm-muted-tag");
                setTextIfChanged(ref.memCell, "后台驻留");
                ref.memCell.title = "当前无界面位图或可见 DOM，仅与主/渲染进程共享 V8 JS 堆";
            }

            const fullParts: string[] = [];
            if (entry.devToolsWindows.length > 0) {
                fullParts.push(`${entry.devToolsWindows.length} DevTools`);
            }
            if (entry.modules.length > 0) {
                fullParts.push(`${entry.modules.length} 模块`);
            }
            if (entry.domNodeCount > 0) {
                fullParts.push(`${entry.domNodeCount.toLocaleString()} DOM`);
            }
            if (entry.imageCount > 0) {
                fullParts.push(`${entry.imageCount} 图`);
            }
            if (entry.styleCount > 0) {
                fullParts.push(`${entry.styleCount} 样式`);
            }
            if (fullParts.length === 0) {
                if (p.disabled) fullParts.push("已禁用");
                else if (entry.isNativeDevTools) fullParts.push("F12 / 任务管理器联动");
                else if (p.kind === "native") fullParts.push("原生 DLL 注入");
                else fullParts.push("后台运行中");
            }
            const inlineParts: string[] = [];
            if (entry.devToolsWindows.length > 0) {
                inlineParts.push(`${entry.devToolsWindows.length} DevTools`);
            }
            if (entry.domNodeCount > 0) {
                inlineParts.push(`${entry.domNodeCount.toLocaleString()} DOM`);
            }
            if (entry.imageCount > 0) {
                inlineParts.push(`${entry.imageCount} 图`);
            }
            else if (entry.styleCount > 0 && inlineParts.length < 2) {
                inlineParts.push(`${entry.styleCount} 样式`);
            }
            const inlineText = inlineParts.length > 0 ? inlineParts.join(" · ") : fullParts.join(" · ");
            const warnCls = entry.primaryBytes >= 40 * 1024 * 1024
                ? " ctm-cell--detail-hot"
                : entry.primaryBytes >= 15 * 1024 * 1024
                    ? " ctm-cell--detail-warn"
                    : "";
            setClassIfChanged(ref.detailCell, `ctm-cell ctm-cell--detail ctm-col-detail${warnCls}`);
            setTextIfChanged(ref.detailSpan, inlineText);
            ref.detailCell.title = fullParts.join(" · ");

            const isExternalFallback = entry.key.startsWith("unmatched:");
            ref.folderBtn.style.display = isExternalFallback ? "none" : "";
            ref.reloadBtn.style.display = isExternalFallback ? "none" : "";
            ref.reloadBtn.disabled = !(isRunning && p.unloadable);
            ref.reloadBtn.title = isRunning && p.unloadable
                ? `热重载「${p.name}」`
                : !isRunning
                    ? "插件未运行，无法重载"
                    : "该原生插件不支持热重载";

            const canToggle = !isExternalFallback && !entry.isSelf && entry.normName !== "clovercore";
            ref.toggleBtn.style.display = isExternalFallback ? "none" : "";
            ref.toggleBtn.disabled = !canToggle;
            setClassIfChanged(
                ref.toggleBtn,
                `ctm-act-btn${p.disabled ? " ctm-act-btn--enable" : " ctm-act-btn--danger"}`,
            );
            ref.toggleBtn.title = !canToggle
                ? (entry.isSelf ? "当前正在运行任务管理器本身，请前往 CloverNT 插件管理禁用" : "核心运行库不允许禁用")
                : p.disabled
                    ? `启用插件「${p.name}」`
                    : `禁用插件「${p.name}」`;

            out.push(ref.row);

            if (hasKids && expanded) {
                for (const m of entry.modules) {
                    out.push(this.patchModuleRow(m.wcId, m.mod, false));
                }
                for (const dw of entry.devToolsWindows) {
                    out.push(this.patchWindowRow(dw, true));
                }
            }
        }
    }

    private matchModule(m: TaskManagerWindowModule): boolean {
        if (!this.searchQuery) {
            return true;
        }
        const q = this.searchQuery;
        return (
            m.label.toLowerCase().includes(q)
            || m.id.toLowerCase().includes(q)
            || (m.note?.toLowerCase().includes(q) ?? false)
            || (m.kind === "plugin" && "插件".includes(q))
            || (m.kind === "third-party" && ("第三方插件".includes(q) || "第三方".includes(q)))
            || (m.kind === "native" && "原生".includes(q))
        );
    }

    private matchWindowDirect(w: TaskManagerWindowItem): boolean {
        if (!this.searchQuery) {
            return true;
        }
        const q = this.searchQuery;
        return (
            w.label.toLowerCase().includes(q)
            || w.route.toLowerCase().includes(q)
            || w.title.toLowerCase().includes(q)
            || String(w.pid).includes(q)
            || String(w.webContentsId).includes(q)
        );
    }

    private matchWindow(w: TaskManagerWindowItem): boolean {
        if (this.hidePooled && w.category === "pool") {
            return false;
        }
        if (!this.searchQuery) {
            return true;
        }
        if (this.matchWindowDirect(w)) {
            return true;
        }
        return Boolean(w.modules?.some(m => this.matchModule(m)));
    }

    private isWindowExpanded(w: TaskManagerWindowItem): boolean {
        if (!w.modules || w.modules.length === 0) {
            return false;
        }
        if (this.searchQuery) {
            return true;
        }
        if (w.category === "main") {
            return !this.collapsedWindowIds.has(w.webContentsId);
        }
        if (this.expandedWindowIds.has(w.webContentsId)) {
            return true;
        }
        if (this.collapsedWindowIds.has(w.webContentsId)) {
            return false;
        }
        return w.modules.some(m => m.kind === "plugin" && m.id !== "task-manager" && (m.state === "open" || m.state === "minimized"));
    }

    private toggleWindowExpand(w: TaskManagerWindowItem): void {
        const currentlyExpanded = this.isWindowExpanded(w);
        if (currentlyExpanded) {
            this.collapsedWindowIds.add(w.webContentsId);
            this.expandedWindowIds.delete(w.webContentsId);
        }
        else {
            this.collapsedWindowIds.delete(w.webContentsId);
            this.expandedWindowIds.add(w.webContentsId);
        }
        if (this.lastSnapshot) {
            this.renderTableBody(this.lastSnapshot);
        }
    }

    private matchProcess(p: TaskManagerProcessItem): boolean {
        if (!this.searchQuery) {
            return true;
        }
        const q = this.searchQuery;
        const { name, tag } = shortProcessTitle(p);
        if (p.category === "browser" && ("ntkernel".includes(q) || "v8".includes(q) || "buffer".includes(q) || "原生".includes(q))) {
            return true;
        }
        if (p.category === "renderer" && ("blink".includes(q) || "v8".includes(q) || "cache".includes(q) || "缓存".includes(q) || "jit".includes(q) || "内存构成".includes(q))) {
            return true;
        }
        return (
            name.toLowerCase().includes(q)
            || tag.toLowerCase().includes(q)
            || p.roleLabel.toLowerCase().includes(q)
            || p.type.toLowerCase().includes(q)
            || p.serviceName.toLowerCase().includes(q)
            || String(p.pid).includes(q)
        );
    }

    private sortWindows(list: TaskManagerWindowItem[]): TaskManagerWindowItem[] {
        const dir = this.sortDir === "desc" ? 1 : -1;
        const weight = (w: TaskManagerWindowItem): number =>
            (w.decodedMediaBytes ?? 0) + (w.domNodeCount ?? 0) * 2048;

        return list.sort((a, b) => {
            if (this.sortField === "name") {
                return a.label.localeCompare(b.label, "zh-CN") * -dir;
            }
            if (this.sortField === "pid") {
                return (a.webContentsId - b.webContentsId) * -dir;
            }
            if (this.sortField === "cpu") {
                return ((b.cpuPercent - a.cpuPercent) || (weight(b) - weight(a))) * dir;
            }
            if (this.sortField === "media") {
                return (
                    ((b.decodedMediaBytes ?? 0) - (a.decodedMediaBytes ?? 0))
                    || ((b.domNodeCount ?? 0) - (a.domNodeCount ?? 0))
                ) * dir;
            }
            // memory / default: keep main window prioritized when same PID
            if (a.pid === b.pid) {
                return (
                    (Number(b.category === "main") - Number(a.category === "main"))
                    || (weight(b) - weight(a)) * dir
                    || (Number(b.visible) - Number(a.visible))
                );
            }
            return (effectiveMemKB(b) - effectiveMemKB(a)) * dir;
        });
    }

    private sortProcesses(list: TaskManagerProcessItem[], windowsByPid: Map<number, TaskManagerWindowItem[]>): TaskManagerProcessItem[] {
        const dir = this.sortDir === "desc" ? 1 : -1;
        const pidMedia = (pid: number): number =>
            (windowsByPid.get(pid) ?? []).reduce((sum, w) => sum + (w.decodedMediaBytes ?? 0), 0);

        return list.sort((a, b) => {
            if (this.sortField === "name") {
                return shortProcessTitle(a).name.localeCompare(shortProcessTitle(b).name, "zh-CN") * -dir;
            }
            if (this.sortField === "pid") {
                return (a.pid - b.pid) * -dir;
            }
            if (this.sortField === "cpu") {
                return ((b.cpuPercent - a.cpuPercent) || (effectiveMemKB(b) - effectiveMemKB(a))) * dir;
            }
            if (this.sortField === "media") {
                return ((pidMedia(b.pid) - pidMedia(a.pid)) || (effectiveMemKB(b) - effectiveMemKB(a))) * dir;
            }
            return ((effectiveMemKB(b) - effectiveMemKB(a)) || (b.cpuPercent - a.cpuPercent)) * dir;
        });
    }

    private getOrCreateRootRow(): RootRowRefs {
        if (this.rootRowRefs) {
            return this.rootRowRefs;
        }
        const row = document.createElement("div");
        row.className = "ctm-row ctm-row--root";

        const nameCell = document.createElement("div");
        nameCell.className = "ctm-cell ctm-cell--name";

        const chevron = document.createElement("button");
        chevron.type = "button";
        chevron.className = "ctm-chevron";
        chevron.innerHTML = ICON_CHEVRON;
        chevron.addEventListener("click", () => {
            this.rootCollapsed = !this.rootCollapsed;
            if (this.lastSnapshot) {
                this.renderTableBody(this.lastSnapshot);
            }
        });

        const icon = document.createElement("span");
        icon.className = "ctm-row-icon ctm-row-icon--qq";
        icon.innerHTML = ICON_QQ_BADGE;

        const title = document.createElement("span");
        title.className = "ctm-name-text";
        title.textContent = "QQ";

        const count = document.createElement("span");
        count.className = "ctm-count-pill";

        const exe = document.createElement("span");
        exe.className = "ctm-muted-tag";
        exe.textContent = "QQ.exe";

        nameCell.append(chevron, icon, title, count, exe);

        const pidCell = document.createElement("div");
        pidCell.className = "ctm-cell ctm-cell--pid ctm-col-pid";

        const cpuCell = document.createElement("div");
        const memCell = document.createElement("div");

        const detailCell = document.createElement("div");
        detailCell.className = "ctm-cell ctm-cell--detail ctm-col-detail";
        const detailSpan = document.createElement("span");
        detailSpan.className = "ctm-ellipsis";
        detailCell.append(detailSpan);

        const actCell = document.createElement("div");
        actCell.className = "ctm-cell ctm-cell--actions";
        const quickTrim = document.createElement("button");
        quickTrim.type = "button";
        quickTrim.className = "ctm-mini-pill-btn";
        quickTrim.textContent = "内存整理";
        quickTrim.title = "一键整理 QQ 工作集内存";
        quickTrim.addEventListener("click", () => {
            void this.runAction({ action: "trim-memory" }, quickTrim);
        });
        actCell.append(quickTrim);

        row.append(nameCell, pidCell, cpuCell, memCell, detailCell, actCell);
        this.rootRowRefs = { row, chevron, count, cpuCell, memCell, detailSpan, quickTrim };
        return this.rootRowRefs;
    }

    private getOrCreateProcessRow(pid: number): ProcessRowRefs {
        const existing = this.procRowPool.get(pid);
        if (existing) {
            return existing;
        }
        const row = document.createElement("div");
        row.className = "ctm-row";

        const nameCell = document.createElement("div");
        nameCell.className = "ctm-cell ctm-cell--name ctm-cell--lvl1";

        const chevron = document.createElement("button");
        chevron.type = "button";
        chevron.className = "ctm-chevron";
        chevron.innerHTML = ICON_CHEVRON;
        chevron.addEventListener("click", () => {
            const proc = this.lastSnapshot?.processes.find(p => p.pid === pid);
            if (proc?.category === "browser") {
                this.browserExpanded = !this.browserExpanded;
            }
            else if (this.collapsedPids.has(pid)) {
                this.collapsedPids.delete(pid);
            }
            else {
                this.collapsedPids.add(pid);
            }
            if (this.lastSnapshot) {
                this.renderTableBody(this.lastSnapshot);
            }
        });

        const spacer = document.createElement("span");
        spacer.className = "ctm-chevron-spacer";

        const icon = document.createElement("span");
        const title = document.createElement("span");
        title.className = "ctm-name-text";
        const tag = document.createElement("span");
        tag.className = "ctm-muted-tag";

        nameCell.append(chevron, spacer, icon, title, tag);

        const pidCell = document.createElement("div");
        pidCell.className = "ctm-cell ctm-cell--pid ctm-col-pid";
        pidCell.textContent = String(pid);

        const cpuCell = document.createElement("div");
        const memCell = document.createElement("div");

        const detailCell = document.createElement("div");
        detailCell.className = "ctm-cell ctm-cell--detail ctm-col-detail";
        const detailSpan = document.createElement("span");
        detailSpan.className = "ctm-ellipsis";
        detailCell.append(detailSpan);

        const actCell = document.createElement("div");
        actCell.className = "ctm-cell ctm-cell--actions";
        const uptime = document.createElement("span");
        uptime.className = "ctm-muted-tag";
        actCell.append(uptime);

        row.append(nameCell, pidCell, cpuCell, memCell, detailCell, actCell);
        const refs: ProcessRowRefs = {
            pid,
            row,
            chevron,
            spacer,
            icon,
            iconCat: "",
            title,
            tag,
            pidCell,
            cpuCell,
            memCell,
            detailCell,
            detailSpan,
            uptime,
        };
        this.procRowPool.set(pid, refs);
        return refs;
    }

    private getOrCreateWindowRow(wcId: number, indented: boolean): WindowRowRefs {
        const key = `${indented ? "t" : "f"}:${wcId}`;
        const existing = this.winRowPool.get(key);
        if (existing) {
            return existing;
        }
        const row = document.createElement("div");
        const nameCell = document.createElement("div");
        const chevron = document.createElement("button");
        chevron.type = "button";
        chevron.className = "ctm-chevron";
        chevron.innerHTML = ICON_CHEVRON;
        chevron.addEventListener("click", e => {
            e.stopPropagation();
            const win = this.lastSnapshot?.windows.find(w => w.webContentsId === wcId);
            if (win) {
                this.toggleWindowExpand(win);
            }
        });
        const chevronSpacer = document.createElement("span");
        chevronSpacer.className = "ctm-chevron-spacer";

        const dot = document.createElement("span");
        const stack = document.createElement("div");
        stack.className = "ctm-name-stack";
        const line = document.createElement("div");
        line.className = "ctm-name-line";

        const title = document.createElement("span");
        title.className = "ctm-name-text";
        const badge = document.createElement("span");
        const inlineBounds = document.createElement("span");
        inlineBounds.className = "ctm-muted-tag";
        line.append(title, badge, inlineBounds);

        const subline = document.createElement("div");
        subline.className = "ctm-subline";
        stack.append(line, subline);
        nameCell.append(chevron, chevronSpacer, dot, stack);

        const pidCell = document.createElement("div");
        pidCell.className = "ctm-cell ctm-cell--pid ctm-col-pid";
        pidCell.textContent = `WC #${wcId}`;

        const cpuCell = document.createElement("div");
        const memCell = document.createElement("div");
        const detailCell = document.createElement("div");
        const detailSpan = document.createElement("span");
        detailSpan.className = "ctm-ellipsis";
        detailCell.append(detailSpan);

        const actCell = document.createElement("div");
        actCell.className = "ctm-cell ctm-cell--actions";

        const focusBtn = document.createElement("button");
        focusBtn.type = "button";
        focusBtn.className = "ctm-act-btn";
        focusBtn.innerHTML = ICON_FOCUS;
        focusBtn.title = "聚焦窗口";
        focusBtn.addEventListener("click", () => {
            void this.runAction({ action: "focus", webContentsId: wcId }, focusBtn);
        });

        const reloadBtn = document.createElement("button");
        reloadBtn.type = "button";
        reloadBtn.className = "ctm-act-btn";
        reloadBtn.innerHTML = ICON_RELOAD;
        reloadBtn.addEventListener("click", () => {
            void this.runAction({ action: "reload", webContentsId: wcId }, reloadBtn);
        });

        const dtBtn = document.createElement("button");
        dtBtn.type = "button";
        dtBtn.className = "ctm-act-btn";
        dtBtn.innerHTML = ICON_DEVTOOLS;
        dtBtn.title = "打开 DevTools";
        dtBtn.addEventListener("click", () => {
            void this.runAction({ action: "devtools", webContentsId: wcId }, dtBtn);
        });

        const closeBtn = document.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = "ctm-act-btn ctm-act-btn--danger";
        closeBtn.innerHTML = ICON_CLOSE_WIN;
        closeBtn.addEventListener("click", () => {
            void this.runAction({ action: "close", webContentsId: wcId }, closeBtn);
        });

        actCell.append(focusBtn, reloadBtn, dtBtn, closeBtn);
        row.append(nameCell, pidCell, cpuCell, memCell, detailCell, actCell);

        const refs: WindowRowRefs = {
            wcId,
            indented,
            row,
            nameCell,
            chevron,
            chevronSpacer,
            dot,
            title,
            badge,
            inlineBounds,
            subline,
            pidCell,
            cpuCell,
            memCell,
            detailCell,
            detailSpan,
            focusBtn,
            reloadBtn,
            dtBtn,
            closeBtn,
        };
        this.winRowPool.set(key, refs);
        return refs;
    }

    private getOrCreateModuleRow(wcId: number, moduleId: string, indented: boolean): ModuleRowRefs {
        const key = `${indented ? "t" : "f"}:${wcId}:${moduleId}`;
        const existing = this.modRowPool.get(key);
        if (existing) {
            return existing;
        }
        const row = document.createElement("div");
        const nameCell = document.createElement("div");
        const dot = document.createElement("span");
        const title = document.createElement("span");
        title.className = "ctm-name-text";
        const badge = document.createElement("span");
        const note = document.createElement("span");
        note.className = "ctm-muted-tag";
        nameCell.append(dot, title, badge, note);

        const pidCell = document.createElement("div");
        pidCell.className = "ctm-cell ctm-cell--pid ctm-col-pid";

        const cpuCell = document.createElement("div");
        cpuCell.className = "ctm-cell ctm-cell--num ctm-muted-tag";
        cpuCell.textContent = "—";

        const memCell = document.createElement("div");
        const detailCell = document.createElement("div");
        const detailSpan = document.createElement("span");
        detailSpan.className = "ctm-ellipsis";
        detailCell.append(detailSpan);

        const actCell = document.createElement("div");
        actCell.className = "ctm-cell ctm-cell--actions";

        const focusBtn = document.createElement("button");
        focusBtn.type = "button";
        focusBtn.className = "ctm-act-btn";
        focusBtn.innerHTML = ICON_FOCUS;
        focusBtn.title = "聚焦 / 展开该模块";
        focusBtn.addEventListener("click", () => {
            void this.runAction({ action: "focus-module", webContentsId: wcId, moduleId }, focusBtn);
        });

        const closeBtn = document.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = "ctm-act-btn ctm-act-btn--danger";
        closeBtn.innerHTML = ICON_CLOSE_WIN;
        closeBtn.title = "关闭该模块以释放内存";
        closeBtn.addEventListener("click", () => {
            void this.runAction({ action: "close-module", webContentsId: wcId, moduleId }, closeBtn);
        });

        actCell.append(focusBtn, closeBtn);
        row.append(nameCell, pidCell, cpuCell, memCell, detailCell, actCell);

        const refs: ModuleRowRefs = {
            key,
            wcId,
            moduleId,
            row,
            nameCell,
            dot,
            title,
            badge,
            note,
            pidCell,
            cpuCell,
            memCell,
            detailCell,
            detailSpan,
            focusBtn,
            closeBtn,
        };
        this.modRowPool.set(key, refs);
        return refs;
    }

    private patchModuleRow(wcId: number, mod: TaskManagerWindowModule, indented: boolean): HTMLDivElement {
        const ref = this.getOrCreateModuleRow(wcId, mod.id, indented);
        const isPlugin = mod.kind === "plugin";
        const isThirdParty = mod.kind === "third-party";

        setClassIfChanged(
            ref.row,
            `ctm-row ctm-row--module${isPlugin ? " ctm-row--module-plugin" : isThirdParty ? " ctm-row--module-third-party" : ""}`,
        );
        setClassIfChanged(
            ref.nameCell,
            `ctm-cell ctm-cell--name ${indented ? "ctm-cell--lvl3" : "ctm-cell--flat-mod"}`,
        );
        setClassIfChanged(ref.dot, `ctm-mod-dot ctm-mod-dot--${mod.kind}`);
        setTextIfChanged(ref.title, mod.label);

        if (isPlugin) {
            ref.badge.style.display = "";
            if (mod.state === "minimized") {
                setClassIfChanged(ref.badge, "ctm-badge ctm-badge--minimized");
                setTextIfChanged(ref.badge, "收折");
            }
            else if (mod.state === "open") {
                setClassIfChanged(ref.badge, "ctm-badge ctm-badge--focused");
                setTextIfChanged(ref.badge, "打开");
            }
            else {
                setClassIfChanged(ref.badge, "ctm-badge ctm-badge--plugin");
                setTextIfChanged(ref.badge, "插件");
            }
        }
        else if (isThirdParty) {
            ref.badge.style.display = "";
            setClassIfChanged(ref.badge, "ctm-badge ctm-badge--third-party");
            setTextIfChanged(ref.badge, "第三方");
        }
        else {
            ref.badge.style.display = "none";
        }

        if (mod.note) {
            ref.note.style.display = "";
            setTextIfChanged(ref.note, mod.note);
            ref.note.title = mod.note;
        }
        else {
            ref.note.style.display = "none";
        }

        setTextIfChanged(ref.pidCell, isPlugin ? "插件" : isThirdParty ? "三方" : mod.kind === "native" ? "原生" : "其他");

        const bytes = mod.decodedMediaBytes;
        const dom = mod.domNodeCount;
        const lvl = mediaHeatLevel(bytes, bytes > 0 ? 0 : dom);
        setClassIfChanged(ref.memCell, `ctm-cell ctm-cell--num ${heatClass(lvl)}`);
        setTextIfChanged(ref.memCell, bytes > 0 ? formatBytes(bytes) : `${dom.toLocaleString()} DOM`);

        const ownerTag = mod.pluginName
            ? `${mod.pluginName} 模块`
            : (isPlugin ? "任务管理器模块" : isThirdParty ? "第三方插件" : mod.kind === "native" ? "QQ 原生区域" : "界面其他");
        const tipParts: string[] = [
            `${mod.label}（${ownerTag}）`,
            bytes > 0 ? `已解码位图约 ${formatBytes(bytes)}` : "无解码图片位图",
            `${dom.toLocaleString()} DOM`,
        ];
        if (mod.imageCount > 0) {
            tipParts.push(`${mod.imageCount} 张图`);
        }
        if (mod.canvasCount > 0) {
            tipParts.push(`${mod.canvasCount} 画布`);
        }
        if (mod.videoCount > 0) {
            tipParts.push(`${mod.videoCount} 视频`);
        }
        if (mod.maxImageBytes && mod.maxImageBytes > 0) {
            tipParts.push(`最大单图 ${formatBytes(mod.maxImageBytes)}${mod.maxImageSize ? ` (${mod.maxImageSize})` : ""}`);
        }
        const tipText = tipParts.join(" · ");
        ref.title.title = tipText;
        ref.memCell.title = tipText;

        const detailParts: string[] = [];
        if (bytes > 0 && dom > 0) {
            detailParts.push(`${dom.toLocaleString()} DOM`);
        }
        if (mod.imageCount > 0) {
            detailParts.push(`${mod.imageCount} 图`);
        }
        if (mod.maxImageBytes && mod.maxImageBytes >= 4 * 1024 * 1024) {
            detailParts.push(`最大 ${formatBytes(mod.maxImageBytes)}`);
        }
        else if (mod.videoCount > 0) {
            detailParts.push(`${mod.videoCount} 视频`);
        }
        else if (mod.canvasCount > 0) {
            detailParts.push(`${mod.canvasCount} 画布`);
        }
        if (detailParts.length === 0) {
            detailParts.push(bytes === 0 ? "无图片位图" : "轻量模块");
        }
        const domWarnCls = bytes >= 40 * 1024 * 1024 || dom >= 3000
            ? " ctm-cell--detail-hot"
            : bytes >= 15 * 1024 * 1024 || dom >= 1200
                ? " ctm-cell--detail-warn"
                : "";
        setClassIfChanged(ref.detailCell, `ctm-cell ctm-cell--detail ctm-col-detail${domWarnCls}`);
        setTextIfChanged(ref.detailSpan, detailParts.join(" · "));
        ref.detailCell.title = tipText;

        ref.focusBtn.style.display = mod.canFocus ? "" : "none";
        ref.closeBtn.style.display = mod.canClose ? "" : "none";
        if (mod.canFocus) {
            ref.focusBtn.title = mod.state === "minimized" ? `展开「${mod.label}」` : `切换到「${mod.label}」`;
        }
        if (mod.canClose) {
            ref.closeBtn.title = `关闭「${mod.label}」以释放内存`;
        }

        return ref.row;
    }

    private getOrCreateProcDetailRow(key: string): ProcDetailRowRefs {
        const existing = this.procDetailRowPool.get(key);
        if (existing) {
            return existing;
        }
        const row = document.createElement("div");
        row.className = "ctm-row ctm-row--module";

        const nameCell = document.createElement("div");
        nameCell.className = "ctm-cell ctm-cell--name ctm-cell--lvl2";
        const dot = document.createElement("span");
        dot.className = "ctm-mod-dot ctm-mod-dot--mem";
        const title = document.createElement("span");
        title.className = "ctm-name-text";
        const note = document.createElement("span");
        note.className = "ctm-muted-tag";
        nameCell.append(dot, title, note);

        const pidCell = document.createElement("div");
        pidCell.className = "ctm-cell ctm-cell--pid ctm-col-pid";

        const cpuCell = document.createElement("div");
        cpuCell.className = "ctm-cell ctm-cell--num ctm-muted-tag";
        cpuCell.textContent = "—";

        const memCell = document.createElement("div");
        const detailCell = document.createElement("div");
        detailCell.className = "ctm-cell ctm-cell--detail ctm-col-detail";
        const detailSpan = document.createElement("span");
        detailSpan.className = "ctm-ellipsis";
        detailCell.append(detailSpan);

        const actCell = document.createElement("div");
        actCell.className = "ctm-cell ctm-cell--actions";
        const actionBtn = document.createElement("button");
        actionBtn.type = "button";
        actionBtn.className = "ctm-mini-pill-btn";
        actionBtn.style.display = "none";
        actCell.append(actionBtn);

        row.append(nameCell, pidCell, cpuCell, memCell, detailCell, actCell);
        const refs: ProcDetailRowRefs = { key, row, nameCell, dot, title, note, pidCell, memCell, detailSpan, actionBtn };
        this.procDetailRowPool.set(key, refs);
        return refs;
    }

    private getOrCreateRendererMemHeader(pid: number): RendererMemHeaderRefs {
        const existing = this.renMemHeaderPool.get(pid);
        if (existing) {
            return existing;
        }
        const row = document.createElement("div");
        row.className = "ctm-row ctm-row--child";

        const nameCell = document.createElement("div");
        nameCell.className = "ctm-cell ctm-cell--name ctm-cell--lvl2";
        const chevron = document.createElement("button");
        chevron.type = "button";
        chevron.className = "ctm-chevron";
        chevron.innerHTML = ICON_CHEVRON;
        chevron.addEventListener("click", e => {
            e.stopPropagation();
            if (this.collapsedRendererMemPids.has(pid)) {
                this.collapsedRendererMemPids.delete(pid);
            }
            else {
                this.collapsedRendererMemPids.add(pid);
            }
            if (this.lastSnapshot) {
                this.renderTableBody(this.lastSnapshot);
            }
        });
        const dot = document.createElement("span");
        dot.className = "ctm-mod-dot ctm-mod-dot--mem";
        const title = document.createElement("span");
        title.className = "ctm-name-text";
        title.textContent = "内存构成";
        const badge = document.createElement("span");
        badge.className = "ctm-badge ctm-badge--plugin";
        const note = document.createElement("span");
        note.className = "ctm-muted-tag";
        nameCell.append(chevron, dot, title, badge, note);

        const pidCell = document.createElement("div");
        pidCell.className = "ctm-cell ctm-cell--pid ctm-col-pid";
        pidCell.textContent = "明细";

        const cpuCell = document.createElement("div");
        cpuCell.className = "ctm-cell ctm-cell--num ctm-muted-tag";
        cpuCell.textContent = "—";

        const memCell = document.createElement("div");
        const detailCell = document.createElement("div");
        detailCell.className = "ctm-cell ctm-cell--detail ctm-col-detail";
        const detailSpan = document.createElement("span");
        detailSpan.className = "ctm-ellipsis";
        detailCell.append(detailSpan);

        const actCell = document.createElement("div");
        actCell.className = "ctm-cell ctm-cell--actions";
        const clearBtn = document.createElement("button");
        clearBtn.type = "button";
        clearBtn.className = "ctm-mini-pill-btn";
        clearBtn.textContent = "清缓存";
        clearBtn.title = "清理该渲染进程的 Blink 图片与脚本内存缓存";
        clearBtn.addEventListener("click", () => {
            void this.runAction({ action: "clear-blink-cache" }, clearBtn);
        });
        actCell.append(clearBtn);

        row.append(nameCell, pidCell, cpuCell, memCell, detailCell, actCell);
        const refs: RendererMemHeaderRefs = { pid, row, chevron, title, badge, note, memCell, detailSpan, clearBtn };
        this.renMemHeaderPool.set(pid, refs);
        return refs;
    }

    private computeRendererSlices(proc: TaskManagerProcessItem, allWindowsForPid: readonly TaskManagerWindowItem[]): {
        preloadAvailable: boolean;
        procBytes: number;
        v8Used: number;
        v8Idle: number;
        v8Exec: number;
        v8Ext: number;
        blinkAlloc: number;
        blinkIdle: number;
        blinkTotal: number;
        cacheTotal: number;
        cacheLive: number;
        cacheImgsBytes: number;
        cacheImgsCount: number;
        cacheScriptsBytes: number;
        cacheCssFontBytes: number;
        activeMedia: number;
        otherNative: number;
        poolWinCount: number;
        totalWinCount: number;
    } {
        const rm = proc.rendererMemory;
        const procBytes = Math.max(0, effectiveMemKB(proc) * 1024);
        const poolWinCount = allWindowsForPid.filter(w => w.category === "pool").length;
        const totalWinCount = allWindowsForPid.length;
        const activeMedia = rm?.activeDomMediaBytes
            ?? allWindowsForPid.reduce((s, w) => s + (w.decodedMediaBytes ?? 0), 0);

        if (rm?.preloadAvailable) {
            const v8Used = rm.v8UsedHeapBytes;
            const v8Idle = Math.max(0, rm.v8TotalHeapBytes - v8Used);
            const v8Exec = rm.v8ExecutableBytes;
            const v8Ext = rm.v8ExternalBytes;
            const blinkAlloc = rm.blinkAllocatedBytes;
            const blinkTotal = Math.max(blinkAlloc, rm.blinkTotalBytes);
            const blinkIdle = Math.max(0, blinkTotal - blinkAlloc);
            const cacheTotal = rm.cacheTotalBytes;
            const cacheLive = rm.cacheLiveBytes;
            const cacheImgsBytes = rm.cacheImages?.sizeBytes ?? 0;
            const cacheImgsCount = rm.cacheImages?.count ?? 0;
            const cacheScriptsBytes = rm.cacheScripts?.sizeBytes ?? 0;
            const cacheCssFontBytes = (rm.cacheCss?.sizeBytes ?? 0) + (rm.cacheFonts?.sizeBytes ?? 0);
            // Active DOM bitmaps may overlap with Blink MemoryCache live images; avoid over-subtracting from procBytes
            const extraMediaBeyondCache = Math.max(0, activeMedia - cacheImgsBytes);
            const accounted = v8Used + v8Idle + v8Ext + blinkTotal + cacheTotal + extraMediaBeyondCache;
            const otherNative = Math.max(0, procBytes - accounted);
            return {
                preloadAvailable: true,
                procBytes,
                v8Used,
                v8Idle,
                v8Exec,
                v8Ext,
                blinkAlloc,
                blinkIdle,
                blinkTotal,
                cacheTotal,
                cacheLive,
                cacheImgsBytes,
                cacheImgsCount,
                cacheScriptsBytes,
                cacheCssFontBytes,
                activeMedia,
                otherNative,
                poolWinCount,
                totalWinCount,
            };
        }

        const v8Used = rm?.v8UsedHeapBytes
            ?? allWindowsForPid.find(w => w.jsHeapUsedBytes && w.jsHeapUsedBytes > 0)?.jsHeapUsedBytes
            ?? 0;
        const v8Total = rm?.v8TotalHeapBytes
            ?? allWindowsForPid.find(w => w.jsHeapTotalBytes && w.jsHeapTotalBytes > 0)?.jsHeapTotalBytes
            ?? v8Used;
        const v8Idle = Math.max(0, v8Total - v8Used);
        const otherNative = Math.max(0, procBytes - v8Total - activeMedia);
        return {
            preloadAvailable: false,
            procBytes,
            v8Used,
            v8Idle,
            v8Exec: 0,
            v8Ext: 0,
            blinkAlloc: 0,
            blinkIdle: 0,
            blinkTotal: 0,
            cacheTotal: 0,
            cacheLive: 0,
            cacheImgsBytes: 0,
            cacheImgsCount: 0,
            cacheScriptsBytes: 0,
            cacheCssFontBytes: 0,
            activeMedia,
            otherNative,
            poolWinCount,
            totalWinCount,
        };
    }

    private appendRendererMemoryRows(
        out: HTMLElement[],
        proc: TaskManagerProcessItem,
        allWindowsForPid: readonly TaskManagerWindowItem[],
    ): void {
        const s = this.computeRendererSlices(proc, allWindowsForPid);
        if (s.procBytes <= 0) {
            return;
        }
        const collapsed = this.collapsedRendererMemPids.has(proc.pid) && !this.searchQuery;
        const hdr = this.getOrCreateRendererMemHeader(proc.pid);
        hdr.chevron.dataset.collapsed = String(collapsed);
        hdr.chevron.title = collapsed ? "展开渲染进程内部内存构成明细" : "折叠渲染进程内存构成";
        setTextIfChanged(hdr.badge, s.preloadAvailable ? "精确" : "基础");
        setTextIfChanged(
            hdr.note,
            s.preloadAvailable
                ? `V8 ${formatCompactBytes(s.v8Used + s.v8Idle)} · 引擎 ${formatCompactBytes(s.blinkTotal)} · 缓存 ${formatCompactBytes(s.cacheTotal)}`
                : "重启 QQ 后显示精确细分",
        );
        setClassIfChanged(hdr.memCell, `ctm-cell ctm-cell--num ${heatClass(memHeatLevel(s.procBytes / 1024))}`);
        setTextIfChanged(hdr.memCell, formatBytes(s.procBytes));
        setTextIfChanged(
            hdr.detailSpan,
            s.poolWinCount > 0 ? `含 ${s.poolWinCount} 个后台预热池` : `${s.totalWinCount} 个共享界面`,
        );
        hdr.clearBtn.style.display = s.preloadAvailable ? "" : "none";
        out.push(hdr.row);

        if (collapsed) {
            return;
        }

        const pct = (b: number): string => (s.procBytes > 0 ? `${((b / s.procBytes) * 100).toFixed(1)}%` : "0%");
        const rows: Array<{
            key: string;
            label: string;
            tag: string;
            note: string;
            tip: string;
            bytes: number;
            detail: string;
            dotColor: string;
        }> = [];

        if (s.v8Used > 0) {
            const jitShort = s.v8Exec > 0 ? ` · JIT ${formatCompactBytes(s.v8Exec)}` : "";
            rows.push({
                key: `ren:${proc.pid}:v8-used`,
                label: "JS 活跃堆",
                tag: "V8",
                note: "前端模块、聊天状态与插件",
                tip: `V8 JavaScript 活跃对象堆：${formatBytes(s.v8Used)}（含 JIT 编译代码 ${formatBytes(s.v8Exec)}）`,
                bytes: s.v8Used,
                detail: `${pct(s.v8Used)}${jitShort}`,
                dotColor: "#10b981",
            });
        }
        if (s.v8Idle >= 512 * 1024) {
            rows.push({
                key: `ren:${proc.pid}:v8-idle`,
                label: "JS 空闲堆",
                tag: "V8",
                note: "GC 后留作复用",
                tip: `V8 空闲堆页：${formatBytes(s.v8Idle)}（垃圾回收释放后保留给后续分配复用，点「清缓存」或「内存整理」可收缩）`,
                bytes: s.v8Idle,
                detail: `占比 ${pct(s.v8Idle)}`,
                dotColor: "#34d399",
            });
        }
        if (s.preloadAvailable && s.v8Ext >= 256 * 1024) {
            rows.push({
                key: `ren:${proc.pid}:v8-ext`,
                label: "JS 外部缓冲",
                tag: "V8",
                note: "二进制与原生对象",
                tip: `V8 外部内存 / ArrayBuffer：${formatBytes(s.v8Ext)}`,
                bytes: s.v8Ext,
                detail: `占比 ${pct(s.v8Ext)}`,
                dotColor: "#06b6d4",
            });
        }
        if (s.preloadAvailable && s.blinkAlloc > 0) {
            rows.push({
                key: `ren:${proc.pid}:blink`,
                label: "网页引擎堆",
                tag: "Blink",
                note: "DOM、样式与布局",
                tip: `Blink 渲染引擎活跃分配（DOM 树、CSSOM、布局与绘制）：${formatBytes(s.blinkAlloc)}`,
                bytes: s.blinkAlloc,
                detail: `占比 ${pct(s.blinkAlloc)}`,
                dotColor: "#3b82f6",
            });
        }
        if (s.preloadAvailable && s.blinkIdle >= 512 * 1024) {
            rows.push({
                key: `ren:${proc.pid}:blink-idle`,
                label: "引擎空闲页",
                tag: "Blink",
                note: "关闭页面后未归还",
                tip: `Blink PartitionAlloc 空闲保留页：${formatBytes(s.blinkIdle)}（关闭弹窗或切换会话后留在池中复用、尚未归还系统）`,
                bytes: s.blinkIdle,
                detail: `占比 ${pct(s.blinkIdle)}`,
                dotColor: "#60a5fa",
            });
        }
        if (s.preloadAvailable && s.cacheTotal > 0) {
            const cParts: string[] = [];
            if (s.cacheImgsBytes > 0) cParts.push(`${s.cacheImgsCount} 图 ${formatCompactBytes(s.cacheImgsBytes)}`);
            if (s.cacheScriptsBytes > 0) cParts.push(`JS ${formatCompactBytes(s.cacheScriptsBytes)}`);
            if (s.cacheCssFontBytes > 0) cParts.push(`字体样式 ${formatCompactBytes(s.cacheCssFontBytes)}`);
            rows.push({
                key: `ren:${proc.pid}:cache`,
                label: "内存缓存",
                tag: "缓存",
                note: cParts.join(" · ") || "历史图片与脚本",
                tip: `Blink MemoryCache 内存缓存：共 ${formatBytes(s.cacheTotal)}（活跃 ${formatBytes(s.cacheLive)}），包含 ${cParts.join("、")}，可点上方「清缓存」释放`,
                bytes: s.cacheTotal,
                detail: `活跃 ${formatCompactBytes(s.cacheLive)} · ${pct(s.cacheTotal)}`,
                dotColor: "#f59e0b",
            });
        }
        if (s.activeMedia > 0) {
            rows.push({
                key: `ren:${proc.pid}:media`,
                label: "界面活图",
                tag: "位图",
                note: `${s.totalWinCount} 个窗口在显图片`,
                tip: `当前 DOM 中已解码图片与画布位图：${formatBytes(s.activeMedia)}`,
                bytes: s.activeMedia,
                detail: `占比 ${pct(s.activeMedia)}`,
                dotColor: "#ec4899",
            });
        }
        if (s.otherNative > 0) {
            rows.push({
                key: `ren:${proc.pid}:native`,
                label: s.preloadAvailable ? "底层与预热池" : "引擎、缓存与底噪",
                tag: "底层",
                note: s.preloadAvailable
                    ? `${s.poolWinCount} 个预热池与合成瓦片`
                    : `${s.poolWinCount} 个预热池、缓存与底层`,
                tip: s.preloadAvailable
                    ? `Chromium 底层与合成缓冲：${formatBytes(s.otherNative)}（含 ${s.poolWinCount} 个后台预热池窗口框架、Skia 光栅化瓦片与共享库私有页）`
                    : `Blink 引擎、内存缓存与底层开销：${formatBytes(s.otherNative)}（重启 QQ 后可自动细拆）`,
                bytes: s.otherNative,
                detail: `占比 ${pct(s.otherNative)}`,
                dotColor: "#94a3b8",
            });
        }

        for (const it of rows) {
            const ref = this.getOrCreateProcDetailRow(it.key);
            setClassIfChanged(ref.nameCell, "ctm-cell ctm-cell--name ctm-cell--lvl3");
            ref.dot.style.background = it.dotColor;
            setTextIfChanged(ref.title, it.label);
            ref.title.title = it.tip;
            setTextIfChanged(ref.note, it.note);
            ref.note.title = it.tip;
            setTextIfChanged(ref.pidCell, it.tag);
            const lvl = memHeatLevel(it.bytes / 1024);
            setClassIfChanged(ref.memCell, `ctm-cell ctm-cell--num ${heatClass(lvl)}`);
            setTextIfChanged(ref.memCell, formatBytes(it.bytes));
            ref.memCell.title = it.tip;
            setTextIfChanged(ref.detailSpan, it.detail);
            ref.actionBtn.style.display = "none";
            out.push(ref.row);
        }
    }

    private appendBrowserDetailRows(out: HTMLElement[], proc: TaskManagerProcessItem, snap: TaskManagerSnapshot): void {
        const { summary } = snap;
        const totalBaseBytes = Math.max(
            summary.mainRssBytes,
            effectiveMemKB(proc) * 1024,
        );
        const heapUsed = Math.max(0, summary.mainHeapUsedBytes);
        const external = Math.max(0, summary.mainExternalBytes);
        const arrayBufs = Math.max(0, Math.min(external, summary.mainArrayBuffersBytes));
        const extNonBuf = Math.max(0, external - arrayBufs);
        const nativeBytes = Math.max(0, totalBaseBytes - heapUsed - external);

        const items: Array<{ key: string; label: string; tag: string; bytes: number; detail: string }> = [
            {
                key: "browser:native",
                label: "NTKernel 原生",
                tag: "核心",
                bytes: nativeBytes,
                detail: "QQ 底层与框架",
            },
            {
                key: "browser:v8",
                label: "JS 活跃堆",
                tag: "V8",
                bytes: heapUsed,
                detail: `总堆 ${formatCompactBytes(summary.mainHeapTotalBytes)}`,
            },
            {
                key: "browser:ab",
                label: "二进制缓冲",
                tag: "Buffer",
                bytes: arrayBufs,
                detail: "IPC 与数据包",
            },
            {
                key: "browser:ext",
                label: "外部对象",
                tag: "原生",
                bytes: extNonBuf,
                detail: "Addon 绑定引用",
            },
        ];

        for (const it of items) {
            if (it.bytes <= 0 && it.key !== "browser:v8") {
                continue;
            }
            const ref = this.getOrCreateProcDetailRow(it.key);
            setClassIfChanged(ref.nameCell, "ctm-cell ctm-cell--name ctm-cell--lvl2");
            ref.dot.style.background = "#8b5cf6";
            setTextIfChanged(ref.title, it.label);
            setTextIfChanged(ref.note, it.detail);
            setTextIfChanged(ref.pidCell, it.tag);
            const lvl = memHeatLevel(it.bytes / 1024);
            setClassIfChanged(ref.memCell, `ctm-cell ctm-cell--num ${heatClass(lvl)}`);
            setTextIfChanged(ref.memCell, formatBytes(it.bytes));
            const pct = totalBaseBytes > 0 ? ((it.bytes / totalBaseBytes) * 100).toFixed(1) : "0.0";
            setTextIfChanged(ref.detailSpan, `占比 ${pct}%`);
            ref.actionBtn.style.display = "none";
            out.push(ref.row);
        }
    }

    private collectProcessTreeRows(out: HTMLElement[], snap: TaskManagerSnapshot): void {
        const { summary, processes, windows } = snap;
        const windowsByPid = new Map<number, TaskManagerWindowItem[]>();
        for (const w of windows) {
            const arr = windowsByPid.get(w.pid) ?? [];
            arr.push(w);
            windowsByPid.set(w.pid, arr);
        }

        const matchedProcesses: Array<{ proc: TaskManagerProcessItem; children: TaskManagerWindowItem[] }> = [];
        for (const proc of this.sortProcesses([...processes], windowsByPid)) {
            const allChildren = windowsByPid.get(proc.pid) ?? [];
            const filteredChildren = this.sortWindows(allChildren.filter(w => this.matchWindow(w)));
            const procMatched = this.matchProcess(proc);
            if (!this.searchQuery || procMatched || filteredChildren.length > 0) {
                matchedProcesses.push({
                    proc,
                    children: this.searchQuery && procMatched && filteredChildren.length === 0
                        ? this.sortWindows(allChildren.filter(w => !(this.hidePooled && w.category === "pool")))
                        : filteredChildren,
                });
            }
        }

        if (matchedProcesses.length === 0) {
            return;
        }

        const primaryTotalKB = summary.totalPrivateBytesKB > 0
            ? summary.totalPrivateBytesKB
            : summary.totalWorkingSetKB;

        const root = this.getOrCreateRootRow();
        root.chevron.dataset.collapsed = String(this.rootCollapsed);
        root.chevron.title = this.rootCollapsed ? "展开 QQ 进程组" : "折叠 QQ 进程组";
        setTextIfChanged(root.count, String(summary.processCount));
        setClassIfChanged(root.cpuCell, `ctm-cell ctm-cell--num ${heatClass(cpuHeatLevel(summary.totalCpuPercent))}`);
        setTextIfChanged(root.cpuCell, `${summary.totalCpuPercent.toFixed(1)}%`);
        setClassIfChanged(root.memCell, `ctm-cell ctm-cell--num ${heatClass(memHeatLevel(primaryTotalKB, true))}`);
        setTextIfChanged(root.memCell, formatKB(primaryTotalKB));
        root.memCell.title = `专用内存总计 ${formatKB(primaryTotalKB)} · 总工作集 ${formatKB(summary.totalWorkingSetKB)}`;
        setTextIfChanged(root.detailSpan, `工作集 ${formatKB(summary.totalWorkingSetKB)}`);
        out.push(root.row);

        if (this.rootCollapsed && !this.searchQuery) {
            return;
        }

        const totalMediaBytesAll = computeAggregateWindowStats(windows).totalMediaBytes;

        for (const { proc, children } of matchedProcesses) {
            const procMemKB = effectiveMemKB(proc);
            const { name: procName, tag: procTag } = shortProcessTitle(proc);
            const isBrowser = proc.category === "browser";
            const hasChildren = children.length > 0 || isBrowser;
            const isCollapsed = isBrowser
                ? (!this.browserExpanded && !this.searchQuery)
                : (this.collapsedPids.has(proc.pid) && !this.searchQuery);

            const ref = this.getOrCreateProcessRow(proc.pid);
            ref.chevron.style.display = hasChildren ? "" : "none";
            ref.spacer.style.display = hasChildren ? "none" : "";
            if (hasChildren) {
                ref.chevron.dataset.collapsed = String(isCollapsed);
                ref.chevron.title = isBrowser
                    ? (isCollapsed ? "展开主进程内存构成明细" : "折叠主进程内存明细")
                    : (isCollapsed ? "展开该进程下的 QQ 界面" : "折叠子界面");
            }
            if (ref.iconCat !== proc.category) {
                ref.iconCat = proc.category;
                ref.icon.className = `ctm-row-icon ctm-row-icon--${proc.category}`;
                ref.icon.innerHTML = processIcon(proc.category);
            }
            setTextIfChanged(ref.title, procName);
            ref.title.title = proc.roleLabel;
            setTextIfChanged(ref.tag, procTag);
            setClassIfChanged(ref.cpuCell, `ctm-cell ctm-cell--num ${heatClass(cpuHeatLevel(proc.cpuPercent))}`);
            setTextIfChanged(ref.cpuCell, `${proc.cpuPercent.toFixed(1)}%`);
            setClassIfChanged(ref.memCell, `ctm-cell ctm-cell--num ${heatClass(memHeatLevel(procMemKB))}`);
            setTextIfChanged(ref.memCell, formatKB(procMemKB));
            ref.memCell.title = proc.privateBytesKB > 0
                ? `专用内存 ${formatKB(proc.privateBytesKB)} · 工作集 ${formatKB(proc.workingSetKB)} · 峰值 ${formatKB(proc.peakWorkingSetKB)}`
                : `工作集 ${formatKB(proc.workingSetKB)} · 峰值 ${formatKB(proc.peakWorkingSetKB)}`;

            if (isBrowser) {
                setTextIfChanged(ref.detailSpan, `V8 ${formatCompactBytes(summary.mainHeapUsedBytes)} · 集 ${formatCompactKB(proc.workingSetKB)}`);
            }
            else if (proc.category === "renderer" && children.length > 0) {
                const sampleHeap = children.find(c => c.jsHeapUsedBytes && c.jsHeapUsedBytes > 0)?.jsHeapUsedBytes;
                setTextIfChanged(
                    ref.detailSpan,
                    sampleHeap
                        ? `V8 ${formatCompactBytes(sampleHeap)} · 集 ${formatCompactKB(proc.workingSetKB)}`
                        : `工作集 ${formatKB(proc.workingSetKB)}`,
                );
            }
            else if (proc.category === "gpu" && totalMediaBytesAll > 0) {
                setTextIfChanged(ref.detailSpan, `集 ${formatCompactKB(proc.workingSetKB)} · 图 ${formatCompactBytes(totalMediaBytesAll)}`);
            }
            else {
                setTextIfChanged(ref.detailSpan, `工作集 ${formatKB(proc.workingSetKB)}`);
            }
            ref.detailCell.title = proc.category === "gpu"
                ? `GPU 图形进程工作集 ${formatKB(proc.workingSetKB)} · 峰值 ${formatKB(proc.peakWorkingSetKB)}（显存与纹理缓存随界面图片位图波动，当前全界面位图 ${formatBytes(totalMediaBytesAll)}）`
                : `工作集 ${formatKB(proc.workingSetKB)} · 峰值 ${formatKB(proc.peakWorkingSetKB)}${proc.idleWakeupsPerSecond > 0 ? ` · 唤醒 ${proc.idleWakeupsPerSecond}/s` : ""}`;
            const upText = formatUptime(proc.uptimeSec);
            setTextIfChanged(ref.uptime, upText);
            ref.uptime.title = `已运行 ${upText}`;
            out.push(ref.row);

            if (isBrowser && !isCollapsed) {
                this.appendBrowserDetailRows(out, proc, snap);
            }
            else if (children.length > 0 && !isCollapsed) {
                for (const win of children) {
                    out.push(this.patchWindowRow(win, true));
                    this.appendWindowModuleRows(out, win, true);
                }
                if (proc.category === "renderer") {
                    this.appendRendererMemoryRows(out, proc, windowsByPid.get(proc.pid) ?? children);
                }
            }
        }
    }

    private appendWindowModuleRows(out: HTMLElement[], win: TaskManagerWindowItem, indented: boolean): void {
        if (!win.modules || win.modules.length === 0 || !this.isWindowExpanded(win)) {
            return;
        }
        const winDirectlyMatched = this.matchWindowDirect(win);
        const list = this.searchQuery && !winDirectlyMatched
            ? win.modules.filter(m => this.matchModule(m))
            : win.modules;
        for (const mod of list) {
            out.push(this.patchModuleRow(win.webContentsId, mod, indented));
        }
    }

    private collectFlatWindowRows(out: HTMLElement[], snap: TaskManagerSnapshot): void {
        const filtered = this.sortWindows(snap.windows.filter(w => this.matchWindow(w)));
        if (filtered.length === 0) {
            return;
        }

        const allSamePid = snap.windows.length > 1
            && snap.windows.every(w => w.pid > 0 && w.pid === snap.windows[0].pid);

        if (allSamePid) {
            const sample = snap.windows.find(w => w.jsHeapUsedBytes && w.jsHeapUsedBytes > 0) ?? snap.windows[0];
            const procMem = effectiveMemKB(sample);
            const nextKey = `${snap.windows.length}|${sample.pid}|${formatKB(procMem)}|${formatKB(sample.workingSetKB)}|${sample.jsHeapUsedBytes ? formatBytes(sample.jsHeapUsedBytes) : ""}`;
            if (!this.sharedStripEl) {
                this.sharedStripEl = document.createElement("div");
                this.sharedStripEl.className = "ctm-shared-strip";
            }
            if (this.sharedStripKey !== nextKey) {
                this.sharedStripKey = nextKey;
                const heapPart = sample.jsHeapUsedBytes
                    ? ` · V8 堆 <strong>${formatBytes(sample.jsHeapUsedBytes)}</strong>`
                    : "";
                this.sharedStripEl.innerHTML = `全部 ${snap.windows.length} 个界面共享渲染进程 <strong>PID ${sample.pid}</strong>（专用 <strong>${formatKB(procMem)}</strong> · 工作集 ${formatKB(sample.workingSetKB)}${heapPart}），下表内存列按<strong>单界面图像位图 / DOM</strong> 区分轻重。`;
            }
            out.push(this.sharedStripEl);
        }

        for (const win of filtered) {
            out.push(this.patchWindowRow(win, false));
            this.appendWindowModuleRows(out, win, false);
        }
    }

    private patchWindowRow(item: TaskManagerWindowItem, indented: boolean): HTMLDivElement {
        const ref = this.getOrCreateWindowRow(item.webContentsId, indented);

        const hasModules = Boolean(item.modules && item.modules.length > 0);
        const expanded = hasModules && this.isWindowExpanded(item);
        ref.chevron.style.display = hasModules ? "" : "none";
        ref.chevronSpacer.style.display = hasModules ? "none" : "";
        if (hasModules) {
            ref.chevron.dataset.collapsed = String(!expanded);
            ref.chevron.title = expanded
                ? `折叠「${item.label}」内的 ${item.modules!.length} 个功能模块`
                : `展开查看「${item.label}」内的 ${item.modules!.length} 个功能模块内存分布`;
        }

        setClassIfChanged(ref.row, `ctm-row${indented ? " ctm-row--child" : ""}${item.category === "pool" ? " ctm-row--pool" : ""}`);
        setClassIfChanged(ref.nameCell, `ctm-cell ctm-cell--name${indented ? " ctm-cell--lvl2" : ""}`);
        setClassIfChanged(ref.dot, `ctm-dot ctm-dot--${item.category}`);

        setTextIfChanged(ref.title, item.label);
        ref.title.title = item.title ? `${item.label} (${item.title})` : item.label;

        if (item.focused) {
            setClassIfChanged(ref.badge, "ctm-badge ctm-badge--focused");
            setTextIfChanged(ref.badge, "聚焦");
        }
        else if (item.visible) {
            setClassIfChanged(ref.badge, "ctm-badge ctm-badge--visible");
            setTextIfChanged(ref.badge, item.minimized ? "最小化" : "可见");
        }
        else {
            setClassIfChanged(ref.badge, "ctm-badge");
            setTextIfChanged(ref.badge, item.category === "pool" ? "池化" : "隐藏");
        }

        if (!indented) {
            ref.inlineBounds.style.display = "none";
            ref.subline.style.display = "";
            const parts: string[] = [];
            if (item.bounds) {
                parts.push(`${item.bounds.width}×${item.bounds.height}`);
            }
            if (item.route) {
                parts.push(item.route);
            }
            const subText = parts.join(" · ");
            setTextIfChanged(ref.subline, subText);
            ref.subline.title = subText;
        }
        else {
            ref.subline.style.display = "none";
            if (item.bounds && item.category !== "pool") {
                ref.inlineBounds.style.display = "";
                setTextIfChanged(ref.inlineBounds, `${item.bounds.width}×${item.bounds.height}`);
            }
            else {
                ref.inlineBounds.style.display = "none";
            }
        }

        ref.pidCell.title = `WebContents #${item.webContentsId} · 所属进程 PID ${item.pid}`;

        if (indented || item.sharedPidCount > 1) {
            setClassIfChanged(ref.cpuCell, "ctm-cell ctm-cell--num ctm-muted-tag");
            setTextIfChanged(ref.cpuCell, "—");
            ref.cpuCell.title = `与 PID ${item.pid} 共享 CPU（总 ${item.cpuPercent.toFixed(1)}%）`;
        }
        else {
            setClassIfChanged(ref.cpuCell, `ctm-cell ctm-cell--num ${heatClass(cpuHeatLevel(item.cpuPercent))}`);
            setTextIfChanged(ref.cpuCell, `${item.cpuPercent.toFixed(1)}%`);
            ref.cpuCell.title = "";
        }

        const mediaBytes = item.decodedMediaBytes ?? 0;
        const domCount = item.domNodeCount ?? 0;
        const hasProbe = typeof item.domNodeCount === "number" || typeof item.decodedMediaBytes === "number";

        if (hasProbe) {
            const lvl = mediaHeatLevel(mediaBytes, mediaBytes > 0 ? 0 : domCount);
            setClassIfChanged(ref.memCell, `ctm-cell ctm-cell--num ${heatClass(lvl)}`);
            setTextIfChanged(
                ref.memCell,
                mediaBytes > 0 ? formatBytes(mediaBytes) : `${domCount.toLocaleString()} DOM`,
            );
            ref.memCell.title = mediaBytes > 0
                ? `该界面已解码图片/画布位图约 ${formatBytes(mediaBytes)}（所属进程专用 ${formatKB(effectiveMemKB(item))}）`
                : `该界面当前无解码图片位图，DOM 节点 ${domCount.toLocaleString()} 个`;
        }
        else if (this.deepProbe) {
            setClassIfChanged(ref.memCell, "ctm-cell ctm-cell--num ctm-muted-tag");
            setTextIfChanged(ref.memCell, item.route === "about:blank" ? "空白页" : "未采样");
            ref.memCell.title = "";
        }
        else {
            const pMem = effectiveMemKB(item);
            setClassIfChanged(ref.memCell, `ctm-cell ctm-cell--num ${heatClass(memHeatLevel(pMem))}`);
            setTextIfChanged(ref.memCell, formatKB(pMem));
            ref.memCell.title = "";
        }

        const domWarnCls = domCount >= 3500
            ? " ctm-cell--detail-hot"
            : domCount >= 1500
                ? " ctm-cell--detail-warn"
                : "";
        setClassIfChanged(ref.detailCell, `ctm-cell ctm-cell--detail ctm-col-detail${domWarnCls}`);
        if (hasProbe) {
            const dParts: string[] = [];
            if (mediaBytes > 0 && domCount > 0) {
                dParts.push(`${domCount.toLocaleString()} DOM`);
            }
            if (typeof item.imageCount === "number" && item.imageCount > 0) {
                dParts.push(`${item.imageCount} 图`);
            }
            if (typeof item.videoCount === "number" && item.videoCount > 0) {
                dParts.push(`${item.videoCount} 视频`);
            }
            if (dParts.length === 0) {
                dParts.push(mediaBytes === 0 ? "无图片位图" : "轻量界面");
            }
            setTextIfChanged(ref.detailSpan, dParts.join(" · "));
        }
        else {
            setTextIfChanged(ref.detailSpan, item.route || "共享进程");
        }

        ref.focusBtn.disabled = item.category === "pool";
        ref.reloadBtn.disabled = item.category === "pool";
        ref.reloadBtn.title = item.category === "pool" ? "池化窗口不建议直接重载" : "刷新重载该界面";
        ref.dtBtn.disabled = item.category === "devtools";
        const hasNativeDt = Boolean(this.lastSnapshot?.summary.nativeDevToolsLoaded);
        ref.dtBtn.title = item.category === "devtools"
            ? "当前已是 DevTools 窗口"
            : hasNativeDt
                ? "通过 NativeDevTools 打开开发者工具"
                : "打开开发者工具（需启用 NativeDevTools 插件）";
        ref.closeBtn.disabled = item.protected;
        ref.closeBtn.title = item.protected ? "受保护的核心 / 池化窗口，不允许关闭" : "关闭此窗口以释放内存";

        return ref.row;
    }

    private ensurePerformanceDom(): PerfViewRefs | null {
        if (this.perfRefs) {
            return this.perfRefs;
        }
        if (!this.perfWrapEl) {
            return null;
        }

        const makePerfCard = (
            title: string,
            color: string,
            gradId: string,
            secondaryColor?: string,
        ): { card: HTMLDivElement; refs: PerfChartRefs } => {
            const card = document.createElement("div");
            card.className = "ctm-perf-card";

            const head = document.createElement("div");
            head.className = "ctm-perf-card__head";
            const t = document.createElement("span");
            t.className = "ctm-perf-card__title";
            t.innerHTML = `<span class="ctm-sparkcard__dot" style="background:${color}"></span><span>${title}</span>`;
            const val = document.createElement("span");
            val.className = "ctm-perf-card__val";
            val.textContent = "—";
            head.append(t, val);

            const chart = createReusableSvgChart({
                className: "ctm-perf-svg",
                color,
                gradId,
                width: 340,
                height: 112,
                padTop: 8,
                padBottom: 6,
                strokeWidth: 1.8,
                topOpacity: 0.28,
                gridLines: true,
                secondaryColor,
            });

            const meta = document.createElement("div");
            meta.className = "ctm-perf-card__meta";
            const metaLeft = document.createElement("span");
            const metaRight = document.createElement("span");
            meta.append(metaLeft, metaRight);

            card.append(head, chart.svg, meta);
            return { card, refs: { val, metaLeft, metaRight, chart } };
        };

        const grid = document.createElement("div");
        grid.className = "ctm-perf-grid";
        const memCard = makePerfCard("内存趋势（专用 / 工作集）", "#7c6cff", "ctm-lg-mem", "#94a3b8");
        const cpuCard = makePerfCard("CPU 趋势", "#0ea5e9", "ctm-lg-cpu");
        const heapCard = makePerfCard("V8 JS 堆", "#10b981", "ctm-lg-heap");
        const mediaCard = makePerfCard("界面图像位图", "#f59e0b", "ctm-lg-media");
        grid.append(memCard.card, cpuCard.card, heapCard.card, mediaCard.card);

        const bdCard = document.createElement("div");
        bdCard.className = "ctm-breakdown-card";
        const bdHead = document.createElement("div");
        bdHead.className = "ctm-perf-card__head";
        const bdTitle = document.createElement("span");
        bdTitle.className = "ctm-perf-card__title";
        bdTitle.textContent = "各进程内存占比";
        const sysMeta = document.createElement("span");
        sysMeta.className = "ctm-muted-tag";
        bdHead.append(bdTitle, sysMeta);

        const bar = document.createElement("div");
        bar.className = "ctm-bar";
        const makeSeg = (bg: string): HTMLDivElement => {
            const seg = document.createElement("div");
            seg.className = "ctm-bar__seg";
            seg.style.background = bg;
            return seg;
        };
        const segRenderer = makeSeg("#3b82f6");
        const segBrowser = makeSeg("#8b5cf6");
        const segGpu = makeSeg("#f59e0b");
        const segUtility = makeSeg("#14b8a6");
        bar.append(segRenderer, segBrowser, segGpu, segUtility);

        const bdGrid = document.createElement("div");
        bdGrid.className = "ctm-breakdown-grid";
        const makeBdItem = (color: string): {
            el: HTMLDivElement;
            lbl: HTMLSpanElement;
            val: HTMLSpanElement;
            sub: HTMLSpanElement;
        } => {
            const el = document.createElement("div");
            el.className = "ctm-breakdown-item";
            const lblWrap = document.createElement("span");
            lblWrap.className = "ctm-breakdown-item__lbl";
            const dot = document.createElement("span");
            dot.className = "ctm-sparkcard__dot";
            dot.style.background = color;
            const lbl = document.createElement("span");
            lblWrap.append(dot, lbl);
            const val = document.createElement("span");
            val.className = "ctm-breakdown-item__val";
            const sub = document.createElement("span");
            sub.className = "ctm-breakdown-item__sub";
            el.append(lblWrap, val, sub);
            return { el, lbl, val, sub };
        };

        const bdRenderer = makeBdItem("#3b82f6");
        const bdBrowser = makeBdItem("#8b5cf6");
        const bdGpu = makeBdItem("#f59e0b");
        const bdUtility = makeBdItem("#14b8a6");
        bdGrid.append(bdRenderer.el, bdBrowser.el, bdGpu.el, bdUtility.el);

        bdCard.append(bdHead, bar, bdGrid);

        // ── Renderer Process Internal Memory Breakdown Card ──
        const renCard = document.createElement("div");
        renCard.className = "ctm-breakdown-card";
        const renHead = document.createElement("div");
        renHead.className = "ctm-perf-card__head";
        const renTitle = document.createElement("span");
        renTitle.className = "ctm-perf-card__title";
        renTitle.textContent = "渲染进程内存构成";
        const renHeadRight = document.createElement("div");
        renHeadRight.style.display = "inline-flex";
        renHeadRight.style.alignItems = "center";
        renHeadRight.style.gap = "8px";
        const renMemMeta = document.createElement("span");
        renMemMeta.className = "ctm-muted-tag";
        const renMemClearBtn = document.createElement("button");
        renMemClearBtn.type = "button";
        renMemClearBtn.className = "ctm-mini-pill-btn";
        renMemClearBtn.textContent = "清缓存";
        renMemClearBtn.title = "清理 Blink 图片、脚本与字体内存缓存";
        renMemClearBtn.addEventListener("click", () => {
            void this.runAction({ action: "clear-blink-cache" }, renMemClearBtn);
        });
        renHeadRight.append(renMemMeta, renMemClearBtn);
        renHead.append(renTitle, renHeadRight);

        const renBar = document.createElement("div");
        renBar.className = "ctm-bar";
        const renSegV8 = makeSeg("#10b981");
        const renSegBlink = makeSeg("#3b82f6");
        const renSegCache = makeSeg("#f59e0b");
        const renSegMedia = makeSeg("#ec4899");
        const renSegOther = makeSeg("#94a3b8");
        renBar.append(renSegV8, renSegBlink, renSegCache, renSegMedia, renSegOther);

        const renGrid = document.createElement("div");
        renGrid.className = "ctm-breakdown-grid";
        const renBdV8 = makeBdItem("#10b981");
        const renBdBlink = makeBdItem("#3b82f6");
        const renBdCache = makeBdItem("#f59e0b");
        const renBdOther = makeBdItem("#94a3b8");
        renGrid.append(renBdV8.el, renBdBlink.el, renBdCache.el, renBdOther.el);
        renCard.append(renHead, renBar, renGrid);

        // ── Top UI Modules Bitmap Ranking Card ──
        const modCard = document.createElement("div");
        modCard.className = "ctm-breakdown-card";
        const modHead = document.createElement("div");
        modHead.className = "ctm-perf-card__head";
        const modTitle = document.createElement("span");
        modTitle.className = "ctm-perf-card__title";
        modTitle.textContent = "界面模块位图排行";
        const modRankMeta = document.createElement("span");
        modRankMeta.className = "ctm-muted-tag";
        modHead.append(modTitle, modRankMeta);

        const modRankList = document.createElement("div");
        modRankList.className = "ctm-modrank-list";
        const modRankEmpty = document.createElement("div");
        modRankEmpty.className = "ctm-muted-tag";
        modRankEmpty.style.padding = "6px 2px";
        modRankEmpty.textContent = "开启「JS 堆 / 位图」采样后可查看各插件与原生区域的细分占用";

        const modRankRows: PerfModRankRowRefs[] = [];
        for (let i = 0; i < 6; i += 1) {
            const row = document.createElement("div");
            row.className = "ctm-modrank-row";
            row.style.display = "none";

            const nameWrap = document.createElement("div");
            nameWrap.className = "ctm-modrank-name";
            const dot = document.createElement("span");
            const title = document.createElement("span");
            title.className = "ctm-name-text";
            const badge = document.createElement("span");
            nameWrap.append(dot, title, badge);

            const track = document.createElement("div");
            track.className = "ctm-modrank-bar-track";
            const barFill = document.createElement("div");
            barFill.className = "ctm-modrank-bar-fill";
            track.append(barFill);

            const val = document.createElement("span");
            val.className = "ctm-modrank-val";
            const sub = document.createElement("span");
            sub.className = "ctm-modrank-sub";

            const closeBtn = document.createElement("button");
            closeBtn.type = "button";
            closeBtn.className = "ctm-act-btn ctm-act-btn--danger";
            closeBtn.innerHTML = ICON_CLOSE_WIN;
            closeBtn.style.display = "none";

            const itemRef: PerfModRankRowRefs = {
                row,
                dot,
                title,
                badge,
                barFill,
                val,
                sub,
                closeBtn,
                targetWcId: 0,
                targetModId: "",
            };
            closeBtn.addEventListener("click", () => {
                if (itemRef.targetWcId > 0 && itemRef.targetModId) {
                    void this.runAction(
                        { action: "close-module", webContentsId: itemRef.targetWcId, moduleId: itemRef.targetModId },
                        closeBtn,
                    );
                }
            });

            row.append(nameWrap, track, val, sub, closeBtn);
            modRankList.append(row);
            modRankRows.push(itemRef);
        }
        modRankList.append(modRankEmpty);
        modCard.append(modHead, modRankList);

        this.perfWrapEl.replaceChildren(grid, bdCard, renCard, modCard);

        this.perfRefs = {
            mem: memCard.refs,
            cpu: cpuCard.refs,
            heap: heapCard.refs,
            media: mediaCard.refs,
            sysMeta,
            segRenderer,
            segBrowser,
            segGpu,
            segUtility,
            bdRendererLbl: bdRenderer.lbl,
            bdRendererVal: bdRenderer.val,
            bdRendererSub: bdRenderer.sub,
            bdBrowserLbl: bdBrowser.lbl,
            bdBrowserVal: bdBrowser.val,
            bdBrowserSub: bdBrowser.sub,
            bdGpuLbl: bdGpu.lbl,
            bdGpuVal: bdGpu.val,
            bdGpuSub: bdGpu.sub,
            bdUtilityLbl: bdUtility.lbl,
            bdUtilityVal: bdUtility.val,
            bdUtilitySub: bdUtility.sub,
            renMemMeta,
            renMemClearBtn,
            renSegV8,
            renSegBlink,
            renSegCache,
            renSegMedia,
            renSegOther,
            renBdV8Lbl: renBdV8.lbl,
            renBdV8Val: renBdV8.val,
            renBdV8Sub: renBdV8.sub,
            renBdBlinkLbl: renBdBlink.lbl,
            renBdBlinkVal: renBdBlink.val,
            renBdBlinkSub: renBdBlink.sub,
            renBdCacheLbl: renBdCache.lbl,
            renBdCacheVal: renBdCache.val,
            renBdCacheSub: renBdCache.sub,
            renBdOtherLbl: renBdOther.lbl,
            renBdOtherVal: renBdOther.val,
            renBdOtherSub: renBdOther.sub,
            modRankMeta,
            modRankEmpty,
            modRankRows,
        };
        return this.perfRefs;
    }

    private renderPerformanceView(snap: TaskManagerSnapshot): void {
        const refs = this.ensurePerformanceDom();
        if (!refs) {
            return;
        }
        const { summary, windows } = snap;
        const hasPrivate = summary.totalPrivateBytesKB > 0;
        const primaryTotalKB = hasPrivate ? summary.totalPrivateBytesKB : summary.totalWorkingSetKB;
        const winStats = computeAggregateWindowStats(windows);
        const totalHeapBytes = summary.mainHeapUsedBytes + winStats.rendererHeapUsedBytes;

        const memPrivSeries = this.history.map(h => h.memPrivateMB);
        const memWorkSeries = this.history.map(h => h.memWorkingMB);
        const cpuSeries = this.history.map(h => h.cpu);
        const heapSeries = this.history.map(h => h.heapTotalMB);
        const mediaSeries = this.history.map(h => h.mediaMB);

        const peakMemMB = Math.max(primaryTotalKB / 1024, ...memPrivSeries);
        const memCeil = niceScaleCeiling(Math.max(peakMemMB, ...memWorkSeries, 512), [1024, 2048, 3072, 4096, 8192]);
        const peakCpu = Math.max(summary.totalCpuPercent, ...cpuSeries);
        const cpuCeil = niceScaleCeiling(Math.max(peakCpu, 10), [25, 50, 100]);
        const peakHeapMB = Math.max(totalHeapBytes / (1024 * 1024), ...heapSeries);
        const heapCeil = niceScaleCeiling(Math.max(peakHeapMB, 128), [256, 512, 1024, 2048]);
        const peakMediaMB = Math.max(winStats.totalMediaBytes / (1024 * 1024), ...mediaSeries);
        const mediaCeil = niceScaleCeiling(Math.max(peakMediaMB, 16), [32, 64, 128, 256, 512]);

        const sysPct = summary.systemTotalMemBytes > 0
            ? ((primaryTotalKB * 1024) / summary.systemTotalMemBytes) * 100
            : 0;

        setTextIfChanged(refs.mem.val, formatKB(primaryTotalKB));
        setTextIfChanged(refs.mem.metaLeft, `工作集 ${formatKB(summary.totalWorkingSetKB)} · 占系统 ${sysPct.toFixed(1)}%`);
        setTextIfChanged(refs.mem.metaRight, `峰值 ${peakMemMB >= 1024 ? `${(peakMemMB / 1024).toFixed(2)} GB` : `${peakMemMB.toFixed(1)} MB`}`);
        updateSvgChart(refs.mem.chart, memPrivSeries, memCeil, memWorkSeries);

        setTextIfChanged(refs.cpu.val, `${summary.totalCpuPercent.toFixed(1)}%`);
        setTextIfChanged(refs.cpu.metaLeft, `${summary.processCount} 个进程 · ${summary.cpuCores || 1} 逻辑核心`);
        setTextIfChanged(refs.cpu.metaRight, `峰值 ${peakCpu.toFixed(1)}%`);
        updateSvgChart(refs.cpu.chart, cpuSeries, cpuCeil);

        setTextIfChanged(refs.heap.val, formatBytes(totalHeapBytes));
        setTextIfChanged(refs.heap.metaLeft, `主进程 ${formatBytes(summary.mainHeapUsedBytes)} · 渲染 ${formatBytes(winStats.rendererHeapUsedBytes)}`);
        setTextIfChanged(refs.heap.metaRight, `采样点 ${this.history.length}`);
        updateSvgChart(refs.heap.chart, heapSeries, heapCeil);

        setTextIfChanged(refs.media.val, formatBytes(winStats.totalMediaBytes));
        setTextIfChanged(refs.media.metaLeft, `${winStats.totalImages} 张图片 · ${winStats.totalDomNodes.toLocaleString()} DOM 节点`);
        setTextIfChanged(refs.media.metaRight, `峰值 ${peakMediaMB.toFixed(1)} MB`);
        updateSvgChart(refs.media.chart, mediaSeries, mediaCeil);

        const b = hasPrivate ? summary.breakdownPrivateKB : summary.breakdownKB;
        const bw = summary.breakdownKB;
        const bTotal = Math.max(1, b.renderer + b.browser + b.gpu + b.utility);
        const segPct = (v: number): string => `${((v / bTotal) * 100).toFixed(1)}%`;

        setTextIfChanged(refs.sysMeta, `系统总内存 ${formatGBNum(summary.systemTotalMemBytes)} · 可用 ${formatGBNum(summary.systemFreeMemBytes)}`);
        refs.segRenderer.style.width = segPct(b.renderer);
        refs.segBrowser.style.width = segPct(b.browser);
        refs.segGpu.style.width = segPct(b.gpu);
        refs.segUtility.style.width = segPct(b.utility);

        setTextIfChanged(refs.bdRendererLbl, `渲染界面 (${segPct(b.renderer)})`);
        setTextIfChanged(refs.bdRendererVal, formatKB(b.renderer));
        setTextIfChanged(refs.bdRendererSub, `工作集 ${formatKB(bw.renderer)}`);

        setTextIfChanged(refs.bdBrowserLbl, `浏览器主进程 (${segPct(b.browser)})`);
        setTextIfChanged(refs.bdBrowserVal, formatKB(b.browser));
        setTextIfChanged(refs.bdBrowserSub, `工作集 ${formatKB(bw.browser)}`);

        setTextIfChanged(refs.bdGpuLbl, `GPU 图形 (${segPct(b.gpu)})`);
        setTextIfChanged(refs.bdGpuVal, formatKB(b.gpu));
        setTextIfChanged(refs.bdGpuSub, `工作集 ${formatKB(bw.gpu)}`);

        setTextIfChanged(refs.bdUtilityLbl, `网络与服务 (${segPct(b.utility)})`);
        setTextIfChanged(refs.bdUtilityVal, formatKB(b.utility));
        setTextIfChanged(refs.bdUtilitySub, `工作集 ${formatKB(bw.utility)}`);

        // Update Renderer Internal Breakdown Card (primary renderer process)
        const primaryRenderer = snap.processes
            .filter(p => p.category === "renderer")
            .sort((a, c) => effectiveMemKB(c) - effectiveMemKB(a))[0];
        if (primaryRenderer) {
            const renWins = windows.filter(w => w.pid === primaryRenderer.pid);
            const rs = this.computeRendererSlices(primaryRenderer, renWins);
            const rTot = Math.max(1, rs.procBytes);
            const rPct = (v: number): string => `${((v / rTot) * 100).toFixed(1)}%`;
            const v8Sum = rs.v8Used + rs.v8Idle + rs.v8Ext;
            setTextIfChanged(
                refs.renMemMeta,
                `PID ${primaryRenderer.pid} · 专用 ${formatBytes(rs.procBytes)}${rs.preloadAvailable ? " · 精确模式" : " · 基础模式"}`,
            );
            refs.renMemClearBtn.style.display = rs.preloadAvailable ? "" : "none";
            refs.renSegV8.style.width = rPct(v8Sum);
            refs.renSegBlink.style.width = rPct(rs.blinkTotal);
            refs.renSegCache.style.width = rPct(rs.cacheTotal);
            refs.renSegMedia.style.width = rPct(Math.max(0, rs.activeMedia - rs.cacheImgsBytes));
            refs.renSegOther.style.width = rPct(rs.otherNative);

            setTextIfChanged(refs.renBdV8Lbl, `JS 堆 (${rPct(v8Sum)})`);
            setTextIfChanged(refs.renBdV8Val, formatBytes(v8Sum));
            setTextIfChanged(
                refs.renBdV8Sub,
                `活跃 ${formatCompactBytes(rs.v8Used)} · 空闲 ${formatCompactBytes(rs.v8Idle)}`,
            );

            setTextIfChanged(refs.renBdBlinkLbl, `网页引擎堆 (${rPct(rs.blinkTotal)})`);
            setTextIfChanged(refs.renBdBlinkVal, rs.preloadAvailable ? formatBytes(rs.blinkTotal) : "需重启细拆");
            setTextIfChanged(refs.renBdBlinkSub, rs.preloadAvailable ? `活跃 ${formatCompactBytes(rs.blinkAlloc)} · 空闲 ${formatCompactBytes(rs.blinkIdle)}` : "DOM / 样式 / 布局");

            setTextIfChanged(refs.renBdCacheLbl, `内存缓存 (${rPct(rs.cacheTotal)})`);
            setTextIfChanged(refs.renBdCacheVal, rs.preloadAvailable ? formatBytes(rs.cacheTotal) : formatBytes(rs.activeMedia));
            setTextIfChanged(
                refs.renBdCacheSub,
                rs.preloadAvailable
                    ? `图 ${formatCompactBytes(rs.cacheImgsBytes)} · JS ${formatCompactBytes(rs.cacheScriptsBytes)}`
                    : "当前活跃位图",
            );

            setTextIfChanged(refs.renBdOtherLbl, `底层与预热池 (${rPct(rs.otherNative)})`);
            setTextIfChanged(refs.renBdOtherVal, formatBytes(rs.otherNative));
            setTextIfChanged(refs.renBdOtherSub, `含 ${rs.poolWinCount} 个预热池`);
        }

        // Update Top UI Modules Ranking Card
        const ranked: Array<{ wcId: number; winLabel: string; mod: TaskManagerWindowModule }> = [];
        for (const w of windows) {
            if (!w.modules) {
                continue;
            }
            for (const mod of w.modules) {
                ranked.push({ wcId: w.webContentsId, winLabel: w.label, mod });
            }
        }
        ranked.sort((a, c) => (c.mod.decodedMediaBytes - a.mod.decodedMediaBytes) || (c.mod.domNodeCount - a.mod.domNodeCount));
        const top = ranked.slice(0, refs.modRankRows.length);
        const totalModBytes = Math.max(1, ranked.reduce((s, r) => s + r.mod.decodedMediaBytes, 0));
        const maxBarBytes = Math.max(1, top[0]?.mod.decodedMediaBytes ?? 1);

        setTextIfChanged(
            refs.modRankMeta,
            ranked.length > 0
                ? `共 ${ranked.length} 个模块 · 位图合计 ${formatBytes(winStats.totalMediaBytes)}`
                : "暂无模块明细",
        );
        refs.modRankEmpty.style.display = top.length === 0 ? "" : "none";

        for (let i = 0; i < refs.modRankRows.length; i += 1) {
            const rowRef = refs.modRankRows[i];
            const entry = top[i];
            if (!entry) {
                rowRef.row.style.display = "none";
                continue;
            }
            const { mod, wcId } = entry;
            rowRef.row.style.display = "";
            rowRef.targetWcId = wcId;
            rowRef.targetModId = mod.id;

            setClassIfChanged(rowRef.dot, `ctm-mod-dot ctm-mod-dot--${mod.kind}`);
            setTextIfChanged(rowRef.title, mod.label);
            if (mod.kind === "plugin") {
                rowRef.badge.style.display = "";
                setClassIfChanged(
                    rowRef.badge,
                    mod.state === "minimized"
                        ? "ctm-badge ctm-badge--minimized"
                        : "ctm-badge ctm-badge--plugin",
                );
                setTextIfChanged(rowRef.badge, mod.state === "minimized" ? "收折" : "插件");
            }
            else if (mod.kind === "third-party") {
                rowRef.badge.style.display = "";
                setClassIfChanged(rowRef.badge, "ctm-badge ctm-badge--third-party");
                setTextIfChanged(rowRef.badge, "第三方");
            }
            else {
                rowRef.badge.style.display = "none";
            }

            const widthPct = mod.decodedMediaBytes > 0
                ? Math.max(4, Math.min(100, (mod.decodedMediaBytes / maxBarBytes) * 100))
                : 3;
            rowRef.barFill.style.width = `${widthPct.toFixed(1)}%`;
            rowRef.barFill.style.background = mod.kind === "plugin"
                ? "#7c6cff"
                : mod.kind === "third-party"
                    ? "#14b8a6"
                    : "#0ea5e9";

            const sharePct = mod.decodedMediaBytes > 0
                ? `${((mod.decodedMediaBytes / totalModBytes) * 100).toFixed(0)}%`
                : "";
            setTextIfChanged(
                rowRef.val,
                mod.decodedMediaBytes > 0 ? formatBytes(mod.decodedMediaBytes) : `${mod.domNodeCount} DOM`,
            );
            const subParts: string[] = [];
            if (sharePct) subParts.push(sharePct);
            if (mod.imageCount > 0) subParts.push(`${mod.imageCount} 图`);
            else subParts.push(`${mod.domNodeCount} DOM`);
            setTextIfChanged(rowRef.sub, subParts.join(" · "));

            rowRef.closeBtn.style.display = mod.canClose ? "" : "none";
            if (mod.canClose) {
                rowRef.closeBtn.title = `关闭「${mod.label}」以释放内存`;
            }
        }
    }
}

let standaloneDialog: TaskManagerDialog | null = null;

export function openStandaloneTaskManagerDialog(config: TaskManagerConfig): void {
    const dlg = standaloneDialog ?? (standaloneDialog = new TaskManagerDialog(config));
    dlg.updateConfig(config);
    dlg.open();
}

export function disposeStandaloneTaskManagerDialog(): void {
    standaloneDialog?.dispose();
    standaloneDialog = null;
}
