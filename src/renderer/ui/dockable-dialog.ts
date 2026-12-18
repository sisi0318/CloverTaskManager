import type { CloverStyleHandle } from "clover:renderer";
import type { FloatingDockEdge, FloatingUiConfig, FloatingWindowPlacement } from "../../shared";

import { dom } from "clover:renderer";

export type DockEdge = FloatingDockEdge;
export type WindowPlacement = FloatingWindowPlacement;
export type DockBadgeTone = "idle" | "loading" | "success" | "warn" | "error";

export interface DockableControlsMountOptions {
    /** 挂载到现有 flex 操作区（例如 topbar__actions），插入到 before 之前 */
    container?: HTMLElement;
    before?: Element | null;
    /** 当关闭按钮是绝对定位在卡片右上角时，自动以绝对定位挂载在关闭按钮左侧 */
    floatingIn?: HTMLElement;
    rightOffset?: number;
    topOffset?: number;
    /** 拖拽移动与双击收折的标题栏元素 */
    dragHandle: HTMLElement;
}

export interface DockableWindowOptions {
    /** 窗口唯一标识（用于记忆展开停靠方位） */
    id: string;
    /** 收折胶囊显示的标题 */
    title: string;
    /** 14~16px SVG 图标 */
    iconSvg: string;
    /** 浮窗根节点（<dialog> 或固定定位容器） */
    element: HTMLElement;
    /** 关闭当前窗口回调 */
    onClose: () => void;
    /** 判断窗口当前是否打开 */
    isOpen?: () => boolean;
    /** 自定义按 Esc 的处理（例如空友爱看先关闭内部大图灯箱，默认调用 onClose） */
    onEscape?: () => void;
    /** 贴左 / 贴右抽屉宽度 */
    sideWidth?: string;
    /** 右下角浮窗宽度 */
    cornerWidth?: string;
    /** 紧凑弹窗（贴边时保持内容自然高度，不拉伸占满整屏高） */
    compact?: boolean;
    /** 首次打开时的默认位置 */
    defaultPlacement?: WindowPlacement;
    /** 收折/展开状态实际发生变化时触发（不会在拖拽移动时误触发） */
    onMinimizedChange?: (minimized: boolean) => void;
}

export interface DockableWindowHandle {
    mountControls: (opts: DockableControlsMountOptions) => void;
    open: () => void;
    minimize: () => void;
    restore: () => void;
    isMinimized: () => boolean;
    bringToFront: () => void;
    setPlacement: (placement: WindowPlacement) => void;
    getPlacement: () => WindowPlacement;
    setTitle: (title: string) => void;
    setBadge: (subtitle: string, tone?: DockBadgeTone) => void;
    notifyClosed: () => void;
    destroy: () => void;
}

const STYLE_ID = "clovernt-task-manager-dockable-styles";
const STORAGE_KEY_DOCK_EDGE = "ctm:ui:dock-edge:v1";
const STORAGE_KEY_TRAY_POS = "ctm:ui:tray-pos:v1";
const STORAGE_KEY_PLACEMENT_PREFIX = "ctm:ui:placement:v1:";
const BASE_Z_INDEX = 9520;
const TRAY_Z_INDEX = 10120;
const POPOVER_Z_INDEX = 10140;

const ICON_MINIMIZE = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M3.2 10.5H12.8"/></svg>`;
const ICON_DOCK = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="2.2"/><path d="M9.6 2.7V13.3"/></svg>`;
const ICON_CLOSE = `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4L12 12M12 4L4 12"/></svg>`;
const ICON_POS_CENTER = `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="2"/><rect x="4.8" y="5" width="6.4" height="6" rx="1" fill="currentColor" stroke="none" opacity="0.65"/></svg>`;
const ICON_POS_LEFT = `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="2"/><rect x="3.4" y="4" width="4.2" height="8" rx="0.9" fill="currentColor" stroke="none" opacity="0.7"/></svg>`;
const ICON_POS_RIGHT = `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="2"/><rect x="8.4" y="4" width="4.2" height="8" rx="0.9" fill="currentColor" stroke="none" opacity="0.7"/></svg>`;
const ICON_POS_BR = `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="2"/><rect x="7.4" y="7.5" width="5.2" height="4.5" rx="0.9" fill="currentColor" stroke="none" opacity="0.7"/></svg>`;

const DOCK_EDGE_LABELS: Record<DockEdge, string> = {
    "bottom-right": "右下角",
    "right": "右侧",
    "left": "左侧",
};

const DOCKABLE_CSS = `
/* ── Dockable floating dialogs (non-blocking, draggable, side/corner dockable) ── */
dialog[data-ctm-dockable="1"][open],
[data-ctm-dockable="1"][data-ctm-dock-open="1"] {
    position: fixed !important;
    margin: 0 !important;
    inset: auto !important;
    transition: opacity 0.14s ease;
}

dialog[data-ctm-dockable="1"][open][data-ctm-dragging="1"],
[data-ctm-dockable="1"][data-ctm-dock-open="1"][data-ctm-dragging="1"] {
    transition: none !important;
    user-select: none !important;
}

dialog[data-ctm-dockable="1"][open][data-ctm-minimized="1"],
[data-ctm-dockable="1"][data-ctm-dock-open="1"][data-ctm-minimized="1"] {
    display: none !important;
    pointer-events: none !important;
}

/* Center floating placement */
dialog[data-ctm-dockable="1"][open][data-ctm-placement="center"],
[data-ctm-dockable="1"][data-ctm-dock-open="1"][data-ctm-placement="center"] {
    top: 50% !important;
    left: 50% !important;
    right: auto !important;
    bottom: auto !important;
    transform: translate(
        calc(-50% + var(--ctm-drag-x, 0px)),
        calc(-50% + var(--ctm-drag-y, 0px))
    ) !important;
}

/* Right side drawer placement */
dialog[data-ctm-dockable="1"][open][data-ctm-placement="right"],
[data-ctm-dockable="1"][data-ctm-dock-open="1"][data-ctm-placement="right"] {
    top: 12px !important;
    right: 12px !important;
    bottom: 12px !important;
    left: auto !important;
    width: min(var(--ctm-dock-side-width, 460px), calc(100vw - 24px)) !important;
    max-width: calc(100vw - 24px) !important;
    height: calc(100vh - 24px) !important;
    max-height: calc(100vh - 24px) !important;
    transform: none !important;
}

dialog[data-ctm-dockable="1"][open][data-ctm-placement="right"][data-ctm-compact="1"],
[data-ctm-dockable="1"][data-ctm-dock-open="1"][data-ctm-placement="right"][data-ctm-compact="1"] {
    top: 50% !important;
    bottom: auto !important;
    height: auto !important;
    max-height: calc(100vh - 36px) !important;
    transform: translateY(-50%) !important;
}

/* Left side drawer placement */
dialog[data-ctm-dockable="1"][open][data-ctm-placement="left"],
[data-ctm-dockable="1"][data-ctm-dock-open="1"][data-ctm-placement="left"] {
    top: 12px !important;
    left: 12px !important;
    bottom: 12px !important;
    right: auto !important;
    width: min(var(--ctm-dock-side-width, 460px), calc(100vw - 24px)) !important;
    max-width: calc(100vw - 24px) !important;
    height: calc(100vh - 24px) !important;
    max-height: calc(100vh - 24px) !important;
    transform: none !important;
}

dialog[data-ctm-dockable="1"][open][data-ctm-placement="left"][data-ctm-compact="1"],
[data-ctm-dockable="1"][data-ctm-dock-open="1"][data-ctm-placement="left"][data-ctm-compact="1"] {
    top: 50% !important;
    bottom: auto !important;
    height: auto !important;
    max-height: calc(100vh - 36px) !important;
    transform: translateY(-50%) !important;
}

/* Bottom-right corner panel placement */
dialog[data-ctm-dockable="1"][open][data-ctm-placement="bottom-right"],
[data-ctm-dockable="1"][data-ctm-dock-open="1"][data-ctm-placement="bottom-right"] {
    top: auto !important;
    left: auto !important;
    right: 16px !important;
    bottom: 58px !important;
    width: min(var(--ctm-dock-corner-width, 430px), calc(100vw - 32px)) !important;
    max-width: calc(100vw - 32px) !important;
    height: auto !important;
    max-height: min(620px, calc(100vh - 84px)) !important;
    transform: none !important;
}

dialog[data-ctm-dockable="1"][open][data-ctm-placement="bottom-right"]:not([data-ctm-compact="1"]),
[data-ctm-dockable="1"][data-ctm-dock-open="1"][data-ctm-placement="bottom-right"]:not([data-ctm-compact="1"]) {
    height: min(560px, calc(100vh - 84px)) !important;
}

/* Ensure inner card/shell fills height cleanly when docked */
dialog[data-ctm-dockable="1"][open][data-ctm-placement="right"]:not([data-ctm-compact="1"]) > :first-child,
dialog[data-ctm-dockable="1"][open][data-ctm-placement="left"]:not([data-ctm-compact="1"]) > :first-child,
dialog[data-ctm-dockable="1"][open][data-ctm-placement="bottom-right"]:not([data-ctm-compact="1"]) > :first-child,
[data-ctm-dockable="1"][data-ctm-dock-open="1"][data-ctm-placement="right"]:not([data-ctm-compact="1"]) > :first-child,
[data-ctm-dockable="1"][data-ctm-dock-open="1"][data-ctm-placement="left"]:not([data-ctm-compact="1"]) > :first-child,
[data-ctm-dockable="1"][data-ctm-dock-open="1"][data-ctm-placement="bottom-right"]:not([data-ctm-compact="1"]) > :first-child {
    width: 100% !important;
    max-width: 100% !important;
    height: 100% !important;
    max-height: 100% !important;
}

/* Header drag affordance & controls cluster */
[data-ctm-drag-handle="1"] {
    cursor: grab;
    user-select: none;
}

[data-ctm-drag-handle="1"]:active {
    cursor: grabbing;
}

[data-ctm-drag-handle="1"][data-ctm-floating-pad="1"] {
    padding-right: 104px !important;
}

.ctm-dock-controls {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    flex-shrink: 0;
}

.ctm-dock-controls--floating {
    position: absolute;
    z-index: 4;
}

.ctm-dock-ctrl-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--icon_primary, var(--text_secondary, rgba(0, 0, 0, 0.65)));
    cursor: pointer;
    transition: background-color 0.14s ease, color 0.14s ease;
}

.ctm-dock-ctrl-btn:hover {
    background: var(--overlay_hover, rgba(0, 0, 0, 0.07));
    color: var(--text_primary, #111827);
}

.ctm-dock-ctrl-btn[data-active="1"] {
    background: color-mix(in srgb, var(--brand_standard, #0099ff) 14%, transparent);
    color: var(--brand_standard, #0099ff);
}

body[q-theme="dark"] .ctm-dock-ctrl-btn,
body.q-theme-tokens-dark .ctm-dock-ctrl-btn {
    color: rgba(255, 255, 255, 0.72);
}

body[q-theme="dark"] .ctm-dock-ctrl-btn:hover,
body.q-theme-tokens-dark .ctm-dock-ctrl-btn:hover {
    background: var(--overlay_hover, rgba(255, 255, 255, 0.1));
    color: rgba(255, 255, 255, 0.94);
}

/* ── Placement chooser popover ── */
.ctm-dock-popover {
    position: fixed;
    z-index: ${POPOVER_Z_INDEX};
    min-width: 214px;
    padding: 8px;
    border-radius: 11px;
    border: 1px solid var(--border_primary, rgba(0, 0, 0, 0.09));
    background: color-mix(in srgb, var(--bg_top_light, #ffffff) 92%, transparent);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    box-shadow: 0 12px 34px rgba(0, 0, 0, 0.18), 0 2px 8px rgba(0, 0, 0, 0.08);
    color: var(--text_primary, #1f2329);
    font-size: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    box-sizing: border-box;
    animation: ctm-dock-pop-in 0.12s ease-out;
}

body[q-theme="dark"] .ctm-dock-popover,
body.q-theme-tokens-dark .ctm-dock-popover {
    background: color-mix(in srgb, var(--bg_top_light, #24262b) 94%, transparent);
    border-color: rgba(255, 255, 255, 0.12);
    color: rgba(255, 255, 255, 0.92);
    box-shadow: 0 14px 36px rgba(0, 0, 0, 0.45);
}

.ctm-dock-popover__section {
    display: flex;
    flex-direction: column;
    gap: 5px;
}

.ctm-dock-popover__label {
    font-size: 11px;
    font-weight: 600;
    color: var(--text_secondary, #7b818f);
    padding: 0 3px;
}

.ctm-dock-popover__grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 4px;
}

.ctm-dock-popover__grid--3 {
    grid-template-columns: repeat(3, 1fr);
}

.ctm-dock-popover__opt {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    height: 28px;
    padding: 0 8px;
    border: 1px solid transparent;
    border-radius: 7px;
    background: var(--fill_standard_secondary, rgba(128, 128, 128, 0.08));
    color: inherit;
    font-size: 11.5px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    transition: background-color 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}

.ctm-dock-popover__opt:hover {
    background: color-mix(in srgb, var(--brand_standard, #0099ff) 12%, transparent);
}

.ctm-dock-popover__opt[data-selected="1"] {
    background: color-mix(in srgb, var(--brand_standard, #0099ff) 16%, transparent);
    border-color: color-mix(in srgb, var(--brand_standard, #0099ff) 42%, transparent);
    color: var(--brand_standard, #0099ff);
    font-weight: 600;
}

.ctm-dock-popover__divider {
    height: 1px;
    background: var(--border_dark, rgba(128, 128, 128, 0.14));
}

/* ── Magnetic edge snap preview overlay ── */
.ctm-dock-snap-guide {
    position: fixed;
    z-index: ${TRAY_Z_INDEX - 10};
    pointer-events: none;
    border-radius: 14px;
    border: 2px dashed color-mix(in srgb, var(--brand_standard, #0099ff) 75%, transparent);
    background: color-mix(in srgb, var(--brand_standard, #0099ff) 12%, transparent);
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.2);
    transition: all 0.14s cubic-bezier(0.2, 0.8, 0.2, 1);
}

/* ── Minimized dock tray (freely draggable, glassmorphic pill & auto-tuck edge tab) ── */
.ctm-dock-tray {
    position: fixed;
    z-index: ${TRAY_Z_INDEX};
    display: flex;
    flex-direction: column;
    gap: 6px;
    pointer-events: none;
    max-width: min(260px, calc(100vw - 16px));
}

.ctm-dock-tray[data-free="0"][data-edge="bottom-right"] {
    right: 16px;
    bottom: 64px;
    align-items: flex-end;
}

.ctm-dock-tray[data-free="0"][data-edge="right"] {
    right: 0;
    top: 50%;
    transform: translateY(-50%);
    align-items: flex-end;
}

.ctm-dock-tray[data-free="0"][data-edge="left"] {
    left: 0;
    top: 50%;
    transform: translateY(-50%);
    align-items: flex-start;
}

.ctm-dock-tray[data-free="1"] {
    align-items: flex-start;
}

.ctm-dock-tray[data-free="1"][data-edge="right"] {
    align-items: flex-end;
}

.ctm-dock-tray__list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: inherit;
    pointer-events: none;
}

.ctm-dock-pill {
    pointer-events: auto;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    max-width: 240px;
    padding: 0 11px 0 5px;
    border: 1px solid rgba(15, 23, 42, 0.08);
    border-radius: 999px;
    background: color-mix(in srgb, var(--bg_top_light, #ffffff) 74%, transparent);
    backdrop-filter: blur(20px) saturate(160%);
    -webkit-backdrop-filter: blur(20px) saturate(160%);
    box-shadow:
        0 4px 14px rgba(15, 23, 42, 0.09),
        0 1px 2px rgba(15, 23, 42, 0.05),
        inset 0 0.5px 0 rgba(255, 255, 255, 0.72);
    color: var(--text_primary, #1f2329);
    font-size: 12px;
    cursor: grab;
    user-select: none;
    touch-action: none;
    opacity: 0.9;
    transition:
        opacity 0.16s ease,
        padding 0.18s cubic-bezier(0.2, 0.8, 0.2, 1),
        gap 0.18s cubic-bezier(0.2, 0.8, 0.2, 1),
        transform 0.16s ease,
        box-shadow 0.16s ease,
        background-color 0.16s ease,
        border-radius 0.16s ease;
    animation: ctm-dock-pop-in 0.16s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.ctm-dock-pill:hover {
    opacity: 1;
    padding-right: 6px;
    background: color-mix(in srgb, var(--bg_top_light, #ffffff) 92%, transparent);
    box-shadow:
        0 7px 20px rgba(15, 23, 42, 0.13),
        0 1px 3px rgba(15, 23, 42, 0.06),
        inset 0 0.5px 0 rgba(255, 255, 255, 0.85);
}

.ctm-dock-tray[data-dragging="1"] .ctm-dock-pill {
    opacity: 1;
    cursor: grabbing;
    transition: none;
    box-shadow:
        0 12px 28px rgba(15, 23, 42, 0.2),
        0 2px 6px rgba(15, 23, 42, 0.08),
        inset 0 0.5px 0 rgba(255, 255, 255, 0.8);
}

.ctm-dock-tray:not([data-dragging="1"])[data-edge="bottom-right"] .ctm-dock-pill:hover,
.ctm-dock-tray:not([data-dragging="1"])[data-edge="free"] .ctm-dock-pill:hover {
    /* 避免 translateY 改变命中区导致边缘 hover 抖动，仅增强浮起阴影 */
    filter: brightness(1.01);
}

/* Flush left / right edge: slim icon ear-tab at rest, expands smoothly on hover */
.ctm-dock-tray[data-edge="right"] .ctm-dock-pill {
    border-radius: 16px 0 0 16px;
    border-right: none;
    padding: 0 7px 0 5px;
    gap: 0;
}

.ctm-dock-tray[data-edge="left"] .ctm-dock-pill {
    border-radius: 0 16px 16px 0;
    border-left: none;
    padding: 0 5px 0 7px;
    gap: 0;
}

.ctm-dock-tray[data-edge="right"]:not([data-dragging="1"]) .ctm-dock-pill:not(:hover) .ctm-dock-pill__text,
.ctm-dock-tray[data-edge="left"]:not([data-dragging="1"]) .ctm-dock-pill:not(:hover) .ctm-dock-pill__text {
    max-width: 0;
    opacity: 0;
    margin: 0;
}

.ctm-dock-tray[data-edge="right"]:not([data-dragging="1"]) .ctm-dock-pill:not(:hover) .ctm-dock-pill__close,
.ctm-dock-tray[data-edge="left"]:not([data-dragging="1"]) .ctm-dock-pill:not(:hover) .ctm-dock-pill__close {
    margin-left: 0;
}

.ctm-dock-tray[data-edge="right"] .ctm-dock-pill:hover,
.ctm-dock-tray[data-edge="right"][data-dragging="1"] .ctm-dock-pill {
    gap: 6px;
    padding: 0 7px 0 5px;
}

.ctm-dock-tray[data-edge="left"] .ctm-dock-pill:hover,
.ctm-dock-tray[data-edge="left"][data-dragging="1"] .ctm-dock-pill {
    gap: 6px;
    padding: 0 6px 0 7px;
}

body[q-theme="dark"] .ctm-dock-pill,
body.q-theme-tokens-dark .ctm-dock-pill {
    background: color-mix(in srgb, var(--bg_top_light, #1f2228) 76%, transparent);
    border-color: rgba(255, 255, 255, 0.12);
    color: rgba(255, 255, 255, 0.92);
    box-shadow:
        0 6px 20px rgba(0, 0, 0, 0.36),
        inset 0 0.5px 0 rgba(255, 255, 255, 0.14);
}

body[q-theme="dark"] .ctm-dock-pill:hover,
body.q-theme-tokens-dark .ctm-dock-pill:hover {
    background: color-mix(in srgb, var(--bg_top_light, #282c34) 94%, transparent);
}

.ctm-dock-pill[data-pulse="1"] {
    animation: ctm-dock-pulse 1.2s ease-out 2;
}

.ctm-dock-pill__icon {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--brand_standard, #0099ff) 13%, transparent);
    color: var(--brand_standard, #0099ff);
    flex-shrink: 0;
}

.ctm-dock-pill__icon svg {
    width: 13px;
    height: 13px;
    display: block;
}

.ctm-dock-pill__dot {
    position: absolute;
    right: -1px;
    bottom: -1px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    border: 1.5px solid var(--bg_top_light, #ffffff);
    display: none;
}

body[q-theme="dark"] .ctm-dock-pill__dot,
body.q-theme-tokens-dark .ctm-dock-pill__dot {
    border-color: #1f2228;
}

.ctm-dock-pill[data-tone="loading"] .ctm-dock-pill__dot {
    display: block;
    background: #3b82f6;
    animation: ctm-dock-blink 0.9s ease-in-out infinite;
}

.ctm-dock-pill[data-tone="success"] .ctm-dock-pill__dot {
    display: block;
    background: #10b981;
}

.ctm-dock-pill[data-tone="warn"] .ctm-dock-pill__dot {
    display: block;
    background: #f59e0b;
}

.ctm-dock-pill[data-tone="error"] .ctm-dock-pill__dot {
    display: block;
    background: #ef4444;
}

.ctm-dock-pill__text {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    max-width: 180px;
    overflow: hidden;
    line-height: 1;
    transition: max-width 0.2s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.16s ease;
}

.ctm-dock-pill__title {
    font-size: 12px;
    font-weight: 500;
    letter-spacing: -0.01em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ctm-dock-pill__sub {
    font-size: 10.5px;
    font-weight: 500;
    color: var(--text_secondary, #7b818f);
    font-variant-numeric: tabular-nums;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex-shrink: 0;
}

.ctm-dock-pill__sub::before {
    content: "·";
    margin-right: 4px;
    opacity: 0.65;
}

.ctm-dock-pill[data-tone="loading"] .ctm-dock-pill__sub {
    color: #3b82f6;
}

.ctm-dock-pill[data-tone="success"] .ctm-dock-pill__sub {
    color: #10b981;
}

.ctm-dock-pill[data-tone="warn"] .ctm-dock-pill__sub {
    color: #d97706;
}

.ctm-dock-pill[data-tone="error"] .ctm-dock-pill__sub {
    color: #ef4444;
}

.ctm-dock-pill__sub:empty {
    display: none;
}

.ctm-dock-pill__close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 0;
    height: 18px;
    margin-left: -6px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: transparent;
    color: var(--text_secondary, #7b818f);
    cursor: pointer;
    flex-shrink: 0;
    overflow: hidden;
    opacity: 0;
    pointer-events: none;
    transition:
        width 0.16s cubic-bezier(0.2, 0.8, 0.2, 1),
        margin-left 0.16s cubic-bezier(0.2, 0.8, 0.2, 1),
        opacity 0.14s ease,
        background-color 0.12s ease,
        color 0.12s ease;
}

.ctm-dock-tray:not([data-dragging="1"]) .ctm-dock-pill:hover .ctm-dock-pill__close {
    width: 18px;
    margin-left: 0;
    opacity: 0.72;
    pointer-events: auto;
}

.ctm-dock-pill__close:hover {
    opacity: 1 !important;
    background: rgba(239, 68, 68, 0.14);
    color: #ef4444;
}

@keyframes ctm-dock-pop-in {
    from {
        opacity: 0;
        transform: scale(0.95);
    }
    to {
        opacity: 1;
        transform: scale(1);
    }
}

@keyframes ctm-dock-blink {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.4; transform: scale(0.82); }
}

@keyframes ctm-dock-pulse {
    0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--brand_standard, #0099ff) 55%, transparent); }
    100% { box-shadow: 0 0 0 10px transparent; }
}
`;

interface ManagedWindow {
    id: string;
    title: string;
    subtitle: string;
    tone: DockBadgeTone;
    iconSvg: string;
    element: HTMLElement;
    onClose: () => void;
    isOpen: () => boolean;
    onEscape: () => void;
    onMinimizedChange?: (minimized: boolean) => void;
    compact: boolean;
    minimized: boolean;
    placement: WindowPlacement;
    dragX: number;
    dragY: number;
    zIndex: number;
    controlsEl: HTMLDivElement | null;
    minimizeBtn: HTMLButtonElement | null;
    dockBtn: HTMLButtonElement | null;
    pillEl: HTMLDivElement | null;
    dragCleanup: (() => void) | null;
    elementPointerListener: (ev: PointerEvent) => void;
    dockActionListener: (ev: Event) => void;
    destroy: () => void;
    destroyed: boolean;
}

let styleHandle: CloverStyleHandle | null = null;
let dockTrayEl: HTMLDivElement | null = null;
let dockListEl: HTMLDivElement | null = null;
let popoverEl: HTMLDivElement | null = null;
let popoverOwnerId = "";
let snapGuideEl: HTMLDivElement | null = null;
let lastSnapGuideTarget: WindowPlacement | null = null;
let topZIndex = BASE_Z_INDEX;
let globalKeyListener: ((ev: KeyboardEvent) => void) | null = null;
let globalPointerDownListener: ((ev: PointerEvent) => void) | null = null;
let globalResizeListener: (() => void) | null = null;

const managedWindows = new Set<ManagedWindow>();

interface FreeTrayPos {
    x: number;
    y: number;
    snap?: "left" | "right" | "none";
}

function loadDockEdge(): DockEdge {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY_DOCK_EDGE);
        if (raw === "bottom-right" || raw === "right" || raw === "left") {
            return raw;
        }
    }
    catch {}
    return "bottom-right";
}

function saveDockEdge(edge: DockEdge): void {
    try {
        window.localStorage.setItem(STORAGE_KEY_DOCK_EDGE, edge);
    }
    catch {}
}

function loadFreeTrayPos(): FreeTrayPos | null {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY_TRAY_POS);
        if (!raw) {
            return null;
        }
        const parsed = JSON.parse(raw) as Partial<FreeTrayPos>;
        if (
            typeof parsed.x === "number" && Number.isFinite(parsed.x)
            && typeof parsed.y === "number" && Number.isFinite(parsed.y)
        ) {
            const snap = parsed.snap === "left" || parsed.snap === "right" ? parsed.snap : "none";
            return { x: parsed.x, y: parsed.y, snap };
        }
    }
    catch {}
    return null;
}

function saveFreeTrayPos(pos: FreeTrayPos | null): void {
    try {
        if (pos) {
            window.localStorage.setItem(STORAGE_KEY_TRAY_POS, JSON.stringify(pos));
        }
        else {
            window.localStorage.removeItem(STORAGE_KEY_TRAY_POS);
        }
    }
    catch {}
}

function loadWindowPlacement(id: string, fallback: WindowPlacement): WindowPlacement {
    try {
        const raw = window.localStorage.getItem(`${STORAGE_KEY_PLACEMENT_PREFIX}${id}`);
        if (raw === "center" || raw === "right" || raw === "left" || raw === "bottom-right") {
            return raw;
        }
    }
    catch {}
    return fallback;
}

function saveWindowPlacement(id: string, placement: WindowPlacement): void {
    try {
        window.localStorage.setItem(`${STORAGE_KEY_PLACEMENT_PREFIX}${id}`, placement);
    }
    catch {}
}

function clearAllWindowPlacementOverrides(): void {
    try {
        const toRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i += 1) {
            const key = window.localStorage.key(i);
            if (key?.startsWith(STORAGE_KEY_PLACEMENT_PREFIX)) {
                toRemove.push(key);
            }
        }
        for (const key of toRemove) {
            window.localStorage.removeItem(key);
        }
    }
    catch {}
}

let currentDockEdge: DockEdge = loadDockEdge();
let globalDefaultPlacement: WindowPlacement = "center";
let freeTrayPos: FreeTrayPos | null = loadFreeTrayPos();
let hasAppliedConfig = false;

function ensureGlobalDockRuntime(): void {
    if (!styleHandle) {
        styleHandle = dom.injectStyle(DOCKABLE_CSS, {
            id: STYLE_ID,
            kinds: ["main", "chat", "guild", "record", "setting"],
        });
    }

    if (!globalKeyListener) {
        globalKeyListener = (ev: KeyboardEvent): void => {
            if (ev.key !== "Escape") {
                return;
            }
            if (popoverEl) {
                ev.preventDefault();
                ev.stopPropagation();
                closePlacementPopover();
                return;
            }
            const topWin = findTopmostVisibleWindow();
            if (!topWin) {
                return;
            }
            ev.preventDefault();
            ev.stopPropagation();
            topWin.onEscape();
        };
        window.addEventListener("keydown", globalKeyListener, true);
    }

    if (!globalPointerDownListener) {
        globalPointerDownListener = (ev: PointerEvent): void => {
            if (!popoverEl) {
                return;
            }
            const target = ev.target as Node | null;
            if (target && popoverEl.contains(target)) {
                return;
            }
            for (const win of managedWindows) {
                if (win.id === popoverOwnerId && win.dockBtn && target && win.dockBtn.contains(target)) {
                    return;
                }
            }
            closePlacementPopover();
        };
        document.addEventListener("pointerdown", globalPointerDownListener, true);
    }

    if (!globalResizeListener) {
        globalResizeListener = (): void => {
            closePlacementPopover();
            for (const win of managedWindows) {
                if (!win.minimized && win.placement === "center" && win.isOpen()) {
                    clampDragOffsets(win);
                    applyWindowLayout(win);
                }
            }
            if (dockTrayEl && freeTrayPos) {
                applyDockTrayPosition(dockTrayEl);
            }
        };
        window.addEventListener("resize", globalResizeListener);
    }
}

function findTopmostVisibleWindow(): ManagedWindow | null {
    let best: ManagedWindow | null = null;
    for (const win of managedWindows) {
        if (win.destroyed || win.minimized || !win.isOpen()) {
            continue;
        }
        if (!best || win.zIndex > best.zIndex) {
            best = win;
        }
    }
    return best;
}

function closePlacementPopover(): void {
    popoverEl?.remove();
    popoverEl = null;
    popoverOwnerId = "";
    for (const win of managedWindows) {
        if (win.dockBtn) {
            win.dockBtn.dataset.active = win.placement !== "center" ? "1" : "0";
        }
    }
}

function showSnapGuide(target: WindowPlacement | null): void {
    const normalized = target && target !== "center" ? target : null;
    if (normalized === lastSnapGuideTarget) {
        return;
    }
    lastSnapGuideTarget = normalized;
    if (!normalized) {
        snapGuideEl?.remove();
        snapGuideEl = null;
        return;
    }
    if (!snapGuideEl) {
        snapGuideEl = document.createElement("div");
        snapGuideEl.className = "ctm-dock-snap-guide";
        document.body.append(snapGuideEl);
    }
    if (normalized === "left") {
        snapGuideEl.style.cssText = "top:12px;left:12px;bottom:12px;right:auto;width:min(440px,42vw);height:auto;";
    }
    else if (normalized === "right") {
        snapGuideEl.style.cssText = "top:12px;right:12px;bottom:12px;left:auto;width:min(440px,42vw);height:auto;";
    }
    else {
        snapGuideEl.style.cssText = "right:16px;bottom:58px;top:auto;left:auto;width:min(420px,44vw);height:min(480px,56vh);";
    }
}

function clampDragOffsets(win: ManagedWindow, cachedHalfW?: number, cachedHalfH?: number): void {
    let halfW = cachedHalfW;
    let halfH = cachedHalfH;
    if (halfW === undefined || halfH === undefined) {
        const rect = win.element.getBoundingClientRect();
        halfW = Math.max(120, rect.width / 2);
        halfH = Math.max(80, rect.height / 2);
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const maxOffsetX = Math.max(40, vw / 2 - 48);
    const maxOffsetY = Math.max(40, vh / 2 - 48);
    const limitX = Math.max(0, Math.min(maxOffsetX, vw / 2 - Math.min(halfW, vw / 2) + 80));
    const limitY = Math.max(0, Math.min(maxOffsetY, vh / 2 - Math.min(halfH, vh / 2) + 60));
    win.dragX = Math.max(-limitX, Math.min(limitX, win.dragX));
    win.dragY = Math.max(-limitY, Math.min(limitY, win.dragY));
}

function setDatasetIfChanged(el: HTMLElement, key: string, val: string): void {
    if (el.dataset[key] !== val) {
        el.dataset[key] = val;
    }
}

function applyWindowLayout(win: ManagedWindow): void {
    setDatasetIfChanged(win.element, "ctmDockable", "1");
    setDatasetIfChanged(win.element, "ctmDockId", win.id);
    setDatasetIfChanged(win.element, "ctmDockTitle", win.title);
    setDatasetIfChanged(win.element, "ctmPlacement", win.placement);
    setDatasetIfChanged(win.element, "ctmMinimized", win.minimized ? "1" : "0");
    if (win.compact) {
        setDatasetIfChanged(win.element, "ctmCompact", "1");
    }
    const nextZ = String(win.zIndex);
    if (win.element.style.zIndex !== nextZ) {
        win.element.style.zIndex = nextZ;
    }
    const nextX = `${Math.round(win.dragX)}px`;
    const nextY = `${Math.round(win.dragY)}px`;
    if (win.element.style.getPropertyValue("--ctm-drag-x") !== nextX) {
        win.element.style.setProperty("--ctm-drag-x", nextX);
    }
    if (win.element.style.getPropertyValue("--ctm-drag-y") !== nextY) {
        win.element.style.setProperty("--ctm-drag-y", nextY);
    }

    if (win.minimizeBtn) {
        const edgeLabel = DOCK_EDGE_LABELS[currentDockEdge];
        const nextTitle = `收折到${edgeLabel}（双击标题栏也可收折）`;
        const nextAria = `收折到${edgeLabel}`;
        if (win.minimizeBtn.title !== nextTitle) {
            win.minimizeBtn.title = nextTitle;
        }
        if (win.minimizeBtn.getAttribute("aria-label") !== nextAria) {
            win.minimizeBtn.setAttribute("aria-label", nextAria);
        }
    }
    if (win.dockBtn) {
        const nextActive = (popoverEl && popoverOwnerId === win.id) || win.placement !== "center" ? "1" : "0";
        setDatasetIfChanged(win.dockBtn, "active", nextActive);
    }
}

function applyDockTrayPosition(tray: HTMLDivElement): void {
    if (!freeTrayPos) {
        tray.dataset.free = "0";
        tray.dataset.edge = currentDockEdge;
        tray.style.left = "";
        tray.style.top = "";
        tray.style.right = "";
        tray.style.bottom = "";
        tray.style.transform = "";
        return;
    }

    const rect = tray.getBoundingClientRect();
    const width = rect.width || 140;
    const height = rect.height || 34;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isDragging = tray.dataset.dragging === "1";
    const clampedY = Math.max(8, Math.min(vh - height - 8, freeTrayPos.y));

    if (!isDragging && freeTrayPos.snap === "right") {
        freeTrayPos = { x: Math.max(0, vw - width), y: clampedY, snap: "right" };
        tray.dataset.free = "1";
        tray.dataset.edge = "right";
        tray.style.left = "auto";
        tray.style.right = "0";
        tray.style.top = `${Math.round(clampedY)}px`;
        tray.style.bottom = "auto";
        tray.style.transform = "none";
        return;
    }

    if (!isDragging && freeTrayPos.snap === "left") {
        freeTrayPos = { x: 0, y: clampedY, snap: "left" };
        tray.dataset.free = "1";
        tray.dataset.edge = "left";
        tray.style.left = "0";
        tray.style.right = "auto";
        tray.style.top = `${Math.round(clampedY)}px`;
        tray.style.bottom = "auto";
        tray.style.transform = "none";
        return;
    }

    const clampedX = Math.max(0, Math.min(vw - width, freeTrayPos.x));
    freeTrayPos = { x: clampedX, y: clampedY, snap: isDragging ? "none" : (freeTrayPos.snap ?? "none") };

    tray.dataset.free = "1";
    tray.dataset.edge = isDragging
        ? "free"
        : clampedX <= 4
            ? "left"
            : clampedX + width >= vw - 4
                ? "right"
                : "free";
    tray.style.left = `${Math.round(clampedX)}px`;
    tray.style.top = `${Math.round(clampedY)}px`;
    tray.style.right = "auto";
    tray.style.bottom = "auto";
    tray.style.transform = "none";
}

export function applyDockConfig(cfg: FloatingUiConfig): void {
    const edgeChanged = hasAppliedConfig && cfg.dockEdge !== currentDockEdge;
    const placementChanged = hasAppliedConfig && cfg.defaultPlacement !== globalDefaultPlacement;
    hasAppliedConfig = true;

    currentDockEdge = cfg.dockEdge;
    globalDefaultPlacement = cfg.defaultPlacement;
    saveDockEdge(cfg.dockEdge);

    if (edgeChanged) {
        freeTrayPos = null;
        saveFreeTrayPos(null);
    }

    if (placementChanged) {
        clearAllWindowPlacementOverrides();
        for (const win of managedWindows) {
            if (!win.destroyed) {
                win.placement = cfg.defaultPlacement;
                win.dragX = 0;
                win.dragY = 0;
                applyWindowLayout(win);
            }
        }
    }
    else {
        for (const win of managedWindows) {
            if (!win.destroyed) {
                applyWindowLayout(win);
            }
        }
    }

    if (dockTrayEl) {
        applyDockTrayPosition(dockTrayEl);
    }
}

function ensureDockTray(): HTMLDivElement {
    if (dockTrayEl && dockTrayEl.isConnected) {
        applyDockTrayPosition(dockTrayEl);
        return dockTrayEl;
    }
    const tray = document.createElement("div");
    tray.className = "ctm-dock-tray";

    const list = document.createElement("div");
    list.className = "ctm-dock-tray__list";

    tray.append(list);
    document.body.append(tray);
    dockTrayEl = tray;
    dockListEl = list;
    applyDockTrayPosition(tray);
    return tray;
}

function cleanupDockTrayIfEmpty(): void {
    if (!dockTrayEl || !dockListEl) {
        return;
    }
    if (dockListEl.childElementCount === 0) {
        dockTrayEl.remove();
        dockTrayEl = null;
        dockListEl = null;
    }
}

function buildMinimizedPill(win: ManagedWindow): HTMLDivElement {
    const pill = document.createElement("div");
    pill.className = "ctm-dock-pill";
    pill.dataset.tone = win.tone;
    pill.title = `左键展开 · 按住任意拖动 · 中键关闭 · 右键复位「${win.title}」`;

    const iconWrap = document.createElement("span");
    iconWrap.className = "ctm-dock-pill__icon";
    iconWrap.innerHTML = win.iconSvg;
    const dot = document.createElement("span");
    dot.className = "ctm-dock-pill__dot";
    iconWrap.append(dot);

    const textWrap = document.createElement("div");
    textWrap.className = "ctm-dock-pill__text";
    const titleEl = document.createElement("span");
    titleEl.className = "ctm-dock-pill__title";
    titleEl.textContent = win.title;
    const subEl = document.createElement("span");
    subEl.className = "ctm-dock-pill__sub";
    subEl.textContent = win.subtitle;
    textWrap.append(titleEl, subEl);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "ctm-dock-pill__close";
    closeBtn.title = "关闭";
    closeBtn.setAttribute("aria-label", `关闭${win.title}`);
    closeBtn.innerHTML = ICON_CLOSE;
    closeBtn.addEventListener("pointerdown", ev => ev.stopPropagation());
    closeBtn.addEventListener("click", ev => {
        ev.stopPropagation();
        win.onClose();
    });

    pill.append(iconWrap, textWrap, closeBtn);

    // Middle-click to close quickly, right-click to reset to default edge
    pill.addEventListener("auxclick", ev => {
        if (ev.button === 1) {
            ev.preventDefault();
            ev.stopPropagation();
            win.onClose();
        }
    });
    pill.addEventListener("contextmenu", ev => {
        ev.preventDefault();
        ev.stopPropagation();
        freeTrayPos = null;
        saveFreeTrayPos(null);
        if (dockTrayEl) {
            applyDockTrayPosition(dockTrayEl);
        }
    });

    // Click to restore, or drag freely to any coordinate inside viewport
    let dragging = false;
    let moved = false;
    let startClientX = 0;
    let startClientY = 0;
    let originLeft = 0;
    let originTop = 0;
    let pillRafId = 0;
    let pendingClientX = 0;
    let pendingClientY = 0;

    pill.addEventListener("pointerdown", ev => {
        if (ev.button !== 0 || closeBtn.contains(ev.target as Node) || !dockTrayEl) {
            return;
        }
        const trayRect = dockTrayEl.getBoundingClientRect();
        dragging = true;
        moved = false;
        startClientX = ev.clientX;
        startClientY = ev.clientY;
        originLeft = trayRect.left;
        originTop = trayRect.top;
        try {
            pill.setPointerCapture(ev.pointerId);
        }
        catch {}
    });

    const flushPillDrag = (): void => {
        pillRafId = 0;
        if (!dragging || !moved || !dockTrayEl) {
            return;
        }
        const dx = pendingClientX - startClientX;
        const dy = pendingClientY - startClientY;
        freeTrayPos = {
            x: originLeft + dx,
            y: originTop + dy,
            snap: "none",
        };
        applyDockTrayPosition(dockTrayEl);
    };

    pill.addEventListener("pointermove", ev => {
        if (!dragging || !dockTrayEl) {
            return;
        }
        pendingClientX = ev.clientX;
        pendingClientY = ev.clientY;
        const dx = ev.clientX - startClientX;
        const dy = ev.clientY - startClientY;
        if (!moved && Math.hypot(dx, dy) > 4) {
            moved = true;
            dockTrayEl.dataset.dragging = "1";
            // 贴边胶囊初次拖动时展开宽度会变化，重新锚定光标与胶囊左上角偏移避免跳变
            const expandedRect = dockTrayEl.getBoundingClientRect();
            originLeft = Math.min(originLeft, window.innerWidth - expandedRect.width);
        }
        if (moved && !pillRafId) {
            pillRafId = window.requestAnimationFrame(flushPillDrag);
        }
    });

    const finishDrag = (ev: PointerEvent, cancelled: boolean): void => {
        if (!dragging) {
            return;
        }
        dragging = false;
        if (pillRafId) {
            window.cancelAnimationFrame(pillRafId);
            pillRafId = 0;
        }
        const tray = dockTrayEl;
        if (tray) {
            delete tray.dataset.dragging;
        }
        try {
            if (pill.hasPointerCapture(ev.pointerId)) {
                pill.releasePointerCapture(ev.pointerId);
            }
        }
        catch {}
        if (!cancelled && moved && freeTrayPos && tray) {
            const rect = tray.getBoundingClientRect();
            const vw = window.innerWidth;
            const snap: "left" | "right" | "none" = freeTrayPos.x <= 16
                ? "left"
                : freeTrayPos.x + rect.width >= vw - 16
                    ? "right"
                    : "none";
            freeTrayPos = { x: freeTrayPos.x, y: freeTrayPos.y, snap };
            applyDockTrayPosition(tray);
            saveFreeTrayPos(freeTrayPos);
            return;
        }
        if (!cancelled && !moved) {
            restoreManagedWindow(win);
        }
    };

    pill.addEventListener("pointerup", ev => finishDrag(ev, false));
    pill.addEventListener("pointercancel", ev => finishDrag(ev, true));

    return pill;
}

function updatePillContent(win: ManagedWindow, pulse = false): void {
    const pill = win.pillEl;
    if (!pill) {
        return;
    }
    pill.dataset.tone = win.tone;
    pill.title = `左键展开 · 按住任意拖动 · 中键关闭 · 右键复位「${win.title}」`;
    const titleEl = pill.querySelector<HTMLElement>(".ctm-dock-pill__title");
    const subEl = pill.querySelector<HTMLElement>(".ctm-dock-pill__sub");
    if (titleEl) {
        titleEl.textContent = win.title;
    }
    if (subEl) {
        subEl.textContent = win.subtitle;
    }
    if (pulse) {
        pill.dataset.pulse = "0";
        void pill.offsetWidth;
        pill.dataset.pulse = "1";
    }
}

function bringManagedWindowToFront(win: ManagedWindow): void {
    topZIndex += 1;
    if (topZIndex >= TRAY_Z_INDEX - 40) {
        // Re-pack z-index values safely if user clicks thousands of times
        const sorted = [...managedWindows].sort((a, b) => a.zIndex - b.zIndex);
        topZIndex = BASE_Z_INDEX;
        for (const item of sorted) {
            topZIndex += 1;
            item.zIndex = topZIndex;
            item.element.style.zIndex = String(item.zIndex);
        }
        topZIndex += 1;
    }
    win.zIndex = topZIndex;
    win.element.style.zIndex = String(win.zIndex);
}

function minimizeManagedWindow(win: ManagedWindow): void {
    if (win.destroyed || !win.isOpen()) {
        return;
    }
    const wasMinimized = win.minimized;
    closePlacementPopover();
    win.minimized = true;
    applyWindowLayout(win);
    const tray = ensureDockTray();
    if (!win.pillEl) {
        win.pillEl = buildMinimizedPill(win);
        dockListEl?.append(win.pillEl);
    }
    else {
        updatePillContent(win);
    }
    applyDockTrayPosition(tray);
    if (!wasMinimized) {
        win.onMinimizedChange?.(true);
    }
}

function restoreManagedWindow(win: ManagedWindow): void {
    if (win.destroyed) {
        return;
    }
    const wasMinimized = win.minimized;
    win.minimized = false;
    win.pillEl?.remove();
    win.pillEl = null;
    cleanupDockTrayIfEmpty();
    bringManagedWindowToFront(win);
    applyWindowLayout(win);
    if (win.placement === "center" && win.isOpen()) {
        clampDragOffsets(win);
        applyWindowLayout(win);
    }
    if (wasMinimized) {
        win.onMinimizedChange?.(false);
    }
}

function openPlacementPopover(win: ManagedWindow, anchorBtn: HTMLButtonElement): void {
    if (popoverEl && popoverOwnerId === win.id) {
        closePlacementPopover();
        return;
    }
    closePlacementPopover();

    const pop = document.createElement("div");
    pop.className = "ctm-dock-popover";
    pop.setAttribute("role", "menu");

    const secPlace = document.createElement("div");
    secPlace.className = "ctm-dock-popover__section";
    const lblPlace = document.createElement("div");
    lblPlace.className = "ctm-dock-popover__label";
    lblPlace.textContent = "窗口停靠位置";
    const gridPlace = document.createElement("div");
    gridPlace.className = "ctm-dock-popover__grid";

    for (const [val, label, icon] of [
        ["center", "居中", ICON_POS_CENTER],
        ["bottom-right", "右下角", ICON_POS_BR],
        ["left", "左侧", ICON_POS_LEFT],
        ["right", "右侧", ICON_POS_RIGHT],
    ] as const) {
        const opt = document.createElement("button");
        opt.type = "button";
        opt.className = "ctm-dock-popover__opt";
        opt.dataset.selected = win.placement === val ? "1" : "0";
        opt.innerHTML = `${icon}<span>${label}</span>`;
        opt.addEventListener("click", ev => {
            ev.stopPropagation();
            win.placement = val;
            win.dragX = 0;
            win.dragY = 0;
            saveWindowPlacement(win.id, val);
            applyWindowLayout(win);
            bringManagedWindowToFront(win);
            closePlacementPopover();
        });
        gridPlace.append(opt);
    }
    secPlace.append(lblPlace, gridPlace);

    pop.append(secPlace);
    document.body.append(pop);
    popoverEl = pop;
    popoverOwnerId = win.id;
    anchorBtn.dataset.active = "1";

    // Clamp popover inside viewport below anchor button
    const rect = anchorBtn.getBoundingClientRect();
    const popRect = pop.getBoundingClientRect();
    const left = Math.max(8, Math.min(window.innerWidth - popRect.width - 8, rect.right - popRect.width));
    let top = rect.bottom + 6;
    if (top + popRect.height > window.innerHeight - 8) {
        top = Math.max(8, rect.top - popRect.height - 6);
    }
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) {
        return false;
    }
    return Boolean(target.closest("button, a, input, textarea, select, [role='button'], [contenteditable='true']"));
}

function bindDragHandle(win: ManagedWindow, dragHandle: HTMLElement): () => void {
    dragHandle.dataset.ctmDragHandle = "1";

    let dragging = false;
    let startedDrag = false;
    let startClientX = 0;
    let startClientY = 0;
    let originDragX = 0;
    let originDragY = 0;
    let cachedHalfW = 240;
    let cachedHalfH = 200;
    let pendingClientX = 0;
    let pendingClientY = 0;
    let dragRafId = 0;
    let snapCandidate: WindowPlacement | null = null;

    const onDblClick = (ev: MouseEvent): void => {
        if (isInteractiveTarget(ev.target)) {
            return;
        }
        ev.preventDefault();
        minimizeManagedWindow(win);
    };

    const onPointerDown = (ev: PointerEvent): void => {
        if (ev.button !== 0 || isInteractiveTarget(ev.target)) {
            return;
        }
        bringManagedWindowToFront(win);
        closePlacementPopover();

        dragging = true;
        startedDrag = false;
        startClientX = ev.clientX;
        startClientY = ev.clientY;
        pendingClientX = ev.clientX;
        pendingClientY = ev.clientY;
        snapCandidate = null;

        const rect = win.element.getBoundingClientRect();
        cachedHalfW = Math.max(120, rect.width / 2);
        cachedHalfH = Math.max(80, rect.height / 2);
        if (win.placement === "center") {
            originDragX = win.dragX;
            originDragY = win.dragY;
        }
        else {
            originDragX = rect.left + rect.width / 2 - window.innerWidth / 2;
            originDragY = rect.top + rect.height / 2 - window.innerHeight / 2;
        }

        try {
            dragHandle.setPointerCapture(ev.pointerId);
        }
        catch {}
    };

    const flushWindowDrag = (): void => {
        dragRafId = 0;
        if (!dragging || !startedDrag) {
            return;
        }
        const dx = pendingClientX - startClientX;
        const dy = pendingClientY - startClientY;
        win.dragX = originDragX + dx;
        win.dragY = originDragY + dy;
        clampDragOffsets(win, cachedHalfW, cachedHalfH);

        // 拖拽帧仅更新轻量 CSS 变量，不触发全量布局属性重写或同步回流
        win.element.style.setProperty("--ctm-drag-x", `${Math.round(win.dragX)}px`);
        win.element.style.setProperty("--ctm-drag-y", `${Math.round(win.dragY)}px`);

        const vw = window.innerWidth;
        const vh = window.innerHeight;
        if (pendingClientX <= 38) {
            snapCandidate = "left";
        }
        else if (pendingClientX >= vw - 38 && pendingClientY < vh - 120) {
            snapCandidate = "right";
        }
        else if (pendingClientX >= vw - 130 && pendingClientY >= vh - 120) {
            snapCandidate = "bottom-right";
        }
        else {
            snapCandidate = null;
        }
        showSnapGuide(snapCandidate);
    };

    const onPointerMove = (ev: PointerEvent): void => {
        if (!dragging) {
            return;
        }
        pendingClientX = ev.clientX;
        pendingClientY = ev.clientY;
        const dx = ev.clientX - startClientX;
        const dy = ev.clientY - startClientY;
        if (!startedDrag && Math.hypot(dx, dy) < 6) {
            return;
        }
        if (!startedDrag) {
            startedDrag = true;
            win.element.dataset.ctmDragging = "1";
            if (win.placement !== "center") {
                win.placement = "center";
                applyWindowLayout(win);
                const centerRect = win.element.getBoundingClientRect();
                cachedHalfW = Math.max(120, centerRect.width / 2);
                cachedHalfH = Math.max(80, centerRect.height / 2);
            }
        }
        if (!dragRafId) {
            dragRafId = window.requestAnimationFrame(flushWindowDrag);
        }
    };

    const finishDrag = (ev: PointerEvent, cancelled: boolean): void => {
        if (!dragging) {
            return;
        }
        dragging = false;
        if (dragRafId) {
            window.cancelAnimationFrame(dragRafId);
            dragRafId = 0;
        }
        delete win.element.dataset.ctmDragging;
        try {
            if (dragHandle.hasPointerCapture(ev.pointerId)) {
                dragHandle.releasePointerCapture(ev.pointerId);
            }
        }
        catch {}
        showSnapGuide(null);
        if (!cancelled && startedDrag) {
            if (snapCandidate) {
                win.placement = snapCandidate;
                win.dragX = 0;
                win.dragY = 0;
                saveWindowPlacement(win.id, snapCandidate);
            }
            else {
                saveWindowPlacement(win.id, "center");
            }
            applyWindowLayout(win);
        }
        startedDrag = false;
        snapCandidate = null;
    };

    const onPointerUp = (ev: PointerEvent): void => finishDrag(ev, false);
    const onPointerCancel = (ev: PointerEvent): void => finishDrag(ev, true);

    dragHandle.addEventListener("dblclick", onDblClick);
    dragHandle.addEventListener("pointerdown", onPointerDown);
    dragHandle.addEventListener("pointermove", onPointerMove);
    dragHandle.addEventListener("pointerup", onPointerUp);
    dragHandle.addEventListener("pointercancel", onPointerCancel);

    return () => {
        if (dragRafId) {
            window.cancelAnimationFrame(dragRafId);
            dragRafId = 0;
        }
        dragHandle.removeEventListener("dblclick", onDblClick);
        dragHandle.removeEventListener("pointerdown", onPointerDown);
        dragHandle.removeEventListener("pointermove", onPointerMove);
        dragHandle.removeEventListener("pointerup", onPointerUp);
        dragHandle.removeEventListener("pointercancel", onPointerCancel);
    };
}

export function createDockableWindow(options: DockableWindowOptions): DockableWindowHandle {
    ensureGlobalDockRuntime();

    const el = options.element;
    if (el instanceof HTMLDialogElement) {
        el.removeAttribute("closedby");
    }
    if (options.sideWidth) {
        el.style.setProperty("--ctm-dock-side-width", options.sideWidth);
    }
    if (options.cornerWidth) {
        el.style.setProperty("--ctm-dock-corner-width", options.cornerWidth);
    }

    const isOpenFn = options.isOpen ?? (() => (
        el instanceof HTMLDialogElement ? el.open : el.isConnected
    ));

    const win: ManagedWindow = {
        id: options.id,
        title: options.title,
        subtitle: "",
        tone: "idle",
        iconSvg: options.iconSvg,
        element: el,
        onClose: options.onClose,
        isOpen: isOpenFn,
        onEscape: options.onEscape ?? options.onClose,
        onMinimizedChange: options.onMinimizedChange,
        compact: Boolean(options.compact),
        minimized: false,
        placement: loadWindowPlacement(options.id, options.defaultPlacement ?? globalDefaultPlacement),
        dragX: 0,
        dragY: 0,
        zIndex: ++topZIndex,
        controlsEl: null,
        minimizeBtn: null,
        dockBtn: null,
        pillEl: null,
        dragCleanup: null,
        elementPointerListener: () => {
            if (!win.destroyed && !win.minimized) {
                bringManagedWindowToFront(win);
            }
        },
        dockActionListener: (ev: Event) => {
            if (win.destroyed) {
                return;
            }
            const detail = (ev as CustomEvent<unknown>).detail;
            if (detail === "close") {
                win.onClose();
            }
            else if (detail === "focus") {
                if (win.minimized) {
                    restoreManagedWindow(win);
                }
                else {
                    bringManagedWindowToFront(win);
                }
            }
        },
        destroy: () => {},
        destroyed: false,
    };

    el.addEventListener("pointerdown", win.elementPointerListener, true);
    el.addEventListener("ctm-dock-action", win.dockActionListener);
    managedWindows.add(win);
    applyWindowLayout(win);

    const mountControls = (mountOpts: DockableControlsMountOptions): void => {
        if (win.destroyed) {
            return;
        }
        win.dragCleanup?.();
        win.dragCleanup = null;
        win.controlsEl?.remove();

        const controls = document.createElement("div");
        controls.className = mountOpts.floatingIn
            ? "ctm-dock-controls ctm-dock-controls--floating"
            : "ctm-dock-controls";

        const dockBtn = document.createElement("button");
        dockBtn.type = "button";
        dockBtn.className = "ctm-dock-ctrl-btn";
        dockBtn.title = "窗口停靠位置（居中 / 左侧 / 右侧 / 右下角）";
        dockBtn.setAttribute("aria-label", "切换窗口停靠位置");
        dockBtn.innerHTML = ICON_DOCK;
        dockBtn.addEventListener("click", ev => {
            ev.stopPropagation();
            bringManagedWindowToFront(win);
            openPlacementPopover(win, dockBtn);
        });

        const minimizeBtn = document.createElement("button");
        minimizeBtn.type = "button";
        minimizeBtn.className = "ctm-dock-ctrl-btn";
        minimizeBtn.innerHTML = ICON_MINIMIZE;
        minimizeBtn.addEventListener("click", ev => {
            ev.stopPropagation();
            minimizeManagedWindow(win);
        });

        controls.append(dockBtn, minimizeBtn);

        if (mountOpts.floatingIn) {
            controls.style.top = `${mountOpts.topOffset ?? 12}px`;
            controls.style.right = `${mountOpts.rightOffset ?? 42}px`;
            mountOpts.floatingIn.append(controls);
            mountOpts.dragHandle.dataset.ctmFloatingPad = "1";
        }
        else if (mountOpts.container) {
            if (mountOpts.before && mountOpts.before.parentElement === mountOpts.container) {
                mountOpts.container.insertBefore(controls, mountOpts.before);
            }
            else {
                mountOpts.container.append(controls);
            }
        }

        win.controlsEl = controls;
        win.dockBtn = dockBtn;
        win.minimizeBtn = minimizeBtn;
        win.dragCleanup = bindDragHandle(win, mountOpts.dragHandle);
        applyWindowLayout(win);
    };

    const open = (): void => {
        if (win.destroyed) {
            return;
        }
        win.placement = loadWindowPlacement(win.id, options.defaultPlacement ?? globalDefaultPlacement);
        if (el instanceof HTMLDialogElement) {
            if (!el.open) {
                el.show();
            }
        }
        else {
            el.dataset.ctmDockOpen = "1";
        }
        restoreManagedWindow(win);
    };

    const notifyClosed = (): void => {
        if (popoverOwnerId === win.id) {
            closePlacementPopover();
        }
        win.minimized = false;
        win.pillEl?.remove();
        win.pillEl = null;
        if (!(el instanceof HTMLDialogElement)) {
            delete el.dataset.ctmDockOpen;
        }
        cleanupDockTrayIfEmpty();
    };

    const destroy = (): void => {
        if (win.destroyed) {
            return;
        }
        win.destroyed = true;
        notifyClosed();
        win.dragCleanup?.();
        win.dragCleanup = null;
        win.controlsEl?.remove();
        win.controlsEl = null;
        win.dockBtn = null;
        win.minimizeBtn = null;
        el.removeEventListener("pointerdown", win.elementPointerListener, true);
        el.removeEventListener("ctm-dock-action", win.dockActionListener);
        managedWindows.delete(win);
    };
    win.destroy = destroy;

    return {
        mountControls,
        open,
        minimize: () => minimizeManagedWindow(win),
        restore: () => restoreManagedWindow(win),
        isMinimized: () => win.minimized,
        bringToFront: () => bringManagedWindowToFront(win),
        setPlacement: (placement: WindowPlacement) => {
            win.placement = placement;
            win.dragX = 0;
            win.dragY = 0;
            saveWindowPlacement(win.id, placement);
            applyWindowLayout(win);
        },
        getPlacement: () => win.placement,
        setTitle: (title: string) => {
            win.title = title.trim() || options.title;
            setDatasetIfChanged(win.element, "ctmDockTitle", win.title);
            updatePillContent(win);
        },
        setBadge: (subtitle: string, tone: DockBadgeTone = "idle") => {
            const changed = win.subtitle !== subtitle || win.tone !== tone;
            const prevTone = win.tone;
            win.subtitle = subtitle;
            win.tone = tone;
            const shouldPulse = Boolean(
                win.minimized
                && changed
                && prevTone === "loading"
                && (tone === "success" || tone === "warn" || tone === "error"),
            );
            updatePillContent(win, shouldPulse);
        },
        notifyClosed,
        destroy,
    };
}

export function disposeDockManager(): void {
    for (const win of [...managedWindows]) {
        win.destroy();
    }
    managedWindows.clear();
    closePlacementPopover();
    snapGuideEl?.remove();
    snapGuideEl = null;
    lastSnapGuideTarget = null;
    dockTrayEl?.remove();
    dockTrayEl = null;
    dockListEl = null;

    if (globalKeyListener) {
        window.removeEventListener("keydown", globalKeyListener, true);
        globalKeyListener = null;
    }
    if (globalPointerDownListener) {
        document.removeEventListener("pointerdown", globalPointerDownListener, true);
        globalPointerDownListener = null;
    }
    if (globalResizeListener) {
        window.removeEventListener("resize", globalResizeListener);
        globalResizeListener = null;
    }
    styleHandle?.();
    styleHandle = null;
}
