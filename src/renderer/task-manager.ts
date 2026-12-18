import type { CloverTaskManagerConfig } from "../shared";

import { TaskManagerDialog } from "./ui/task-manager-dialog";

const SIDEBAR_NAV_SELECTOR = ".sidebar .nav.sidebar__nav, .sidebar .nav";

const TASK_MANAGER_NAV_SVG = `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="14" rx="2.5"/><path d="M6.5 11.5h2.4l1.6-3.8 2.2 6.6 1.5-2.8h2.8"/><path d="M8.5 20.5h7"/></svg>`;

export class TaskManagerController {
    private config!: CloverTaskManagerConfig;
    private dialog: TaskManagerDialog | null = null;
    private navBtn: HTMLButtonElement | null = null;
    private observer: MutationObserver | null = null;
    private rafId = 0;
    private disposed = false;

    private readonly onKeyDown = (e: KeyboardEvent): void => {
        if (!this.config?.taskManager.enabled) {
            return;
        }
        if (e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            this.dialog?.toggle();
        }
    };

    init(config: CloverTaskManagerConfig): void {
        this.config = config;
        this.dialog = new TaskManagerDialog(config.taskManager, open => {
            this.syncNavActive(open);
        });
        this.dialog.ensureStyle();
        window.addEventListener("keydown", this.onKeyDown, true);
        this.startObserver();
        this.syncSidebarButton();
    }

    onConfigChange(next: CloverTaskManagerConfig): void {
        this.config = next;
        this.dialog?.updateConfig(next.taskManager);
        if (!next.taskManager.enabled) {
            this.dialog?.close();
        }
        this.syncSidebarButton();
    }

    dispose(): void {
        this.disposed = true;
        if (this.rafId) {
            cancelAnimationFrame(this.rafId);
            this.rafId = 0;
        }
        this.observer?.disconnect();
        this.observer = null;
        window.removeEventListener("keydown", this.onKeyDown, true);
        this.navBtn?.remove();
        this.navBtn = null;
        this.dialog?.dispose();
        this.dialog = null;
    }

    private syncNavActive(open: boolean): void {
        if (!this.navBtn) {
            return;
        }
        if (open) {
            this.navBtn.dataset.folderActive = "true";
        }
        else {
            delete this.navBtn.dataset.folderActive;
        }
    }

    private startObserver(): void {
        if (this.observer || !document.body) {
            return;
        }
        this.observer = new MutationObserver(() => {
            if (this.disposed || this.rafId) {
                return;
            }
            const shouldMount = Boolean(
                this.config?.taskManager.enabled && this.config?.taskManager.sidebarButton,
            );
            if (shouldMount && this.navBtn && this.navBtn.isConnected) {
                return;
            }
            if (!shouldMount && !this.navBtn) {
                return;
            }
            this.rafId = requestAnimationFrame(() => {
                this.rafId = 0;
                if (!this.disposed) {
                    this.syncSidebarButton();
                }
            });
        });
        this.observer.observe(document.body, { childList: true, subtree: true });
    }

    private syncSidebarButton(): void {
        const shouldMount = Boolean(
            this.config?.taskManager.enabled && this.config?.taskManager.sidebarButton,
        );
        if (!shouldMount) {
            this.navBtn?.remove();
            this.navBtn = null;
            return;
        }

        const nav = document.querySelector<HTMLElement>(SIDEBAR_NAV_SELECTOR);
        if (!nav) {
            return;
        }

        if (this.navBtn && this.navBtn.isConnected && nav.contains(this.navBtn)) {
            this.syncNavActive(Boolean(this.dialog?.isOpen()));
            return;
        }

        this.navBtn?.remove();
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ctm-nav-btn";
        btn.dataset.cloverFolderItem = "1";
        btn.dataset.ctmEntry = "1";
        btn.title = "QQ 任务管理器 (Shift+Esc)";
        btn.setAttribute("aria-label", "QQ 任务管理器");

        const iconSpan = document.createElement("span");
        iconSpan.className = "ctm-nav-btn__icon";
        iconSpan.innerHTML = TASK_MANAGER_NAV_SVG;

        const labelSpan = document.createElement("span");
        labelSpan.className = "ctm-nav-btn__label";
        labelSpan.textContent = "任务管理";

        btn.append(iconSpan, labelSpan);
        btn.addEventListener("click", e => {
            e.preventDefault();
            e.stopPropagation();
            this.dialog?.toggle();
        });

        nav.append(btn);
        this.navBtn = btn;
        this.syncNavActive(Boolean(this.dialog?.isOpen()));
    }
}
