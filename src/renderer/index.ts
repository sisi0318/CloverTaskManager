import type { CloverTaskManagerConfig } from "../shared";

import { page } from "clover:renderer";
import { DEFAULT_CONFIG, PLUGIN_NAME } from "../shared";
import { rendererLog, taskManagerApi } from "./bridge-client";
import { registerTaskManagerSettingsPage } from "./settings-page";
import { TaskManagerController } from "./task-manager";
import { applyDockConfig, disposeDockManager } from "./ui/dockable-dialog";

function shouldSkipWindow(kind: string, url: string): boolean {
    if (kind === "setting" || kind === "login" || kind === "profile") {
        return true;
    }
    const lowerUrl = url.toLowerCase();
    return (
        lowerUrl.includes("login.html")
        || lowerUrl.includes("screenshot.html")
        || lowerUrl.includes("qqbrowser")
        || lowerUrl.includes("av-plugin")
        || lowerUrl.includes("hiddenpoolbasewin=1")
        || lowerUrl.startsWith("http://")
        || lowerUrl.startsWith("https://")
    );
}

export function initRenderer(): () => void {
    const unregisterSettings = registerTaskManagerSettingsPage();
    const initialPage = page.info();

    if (shouldSkipWindow(initialPage.kind, initialPage.url)) {
        rendererLog.debug(`${PLUGIN_NAME} skipped UI mount in ${initialPage.kind} window`);
        return unregisterSettings;
    }

    const controller = new TaskManagerController();
    let currentConfig: CloverTaskManagerConfig = structuredClone(DEFAULT_CONFIG);
    let initialized = false;
    let disposed = false;
    let unsubConfig: (() => void) | null = null;

    const cleanupAll = (): void => {
        if (disposed) {
            return;
        }
        disposed = true;
        unregisterSettings();
        unsubConfig?.();
        unsubConfig = null;
        if (initialized) {
            controller.dispose();
        }
        disposeDockManager();
    };

    const bootstrap = async (): Promise<void> => {
        const readyInfo = await page.whenReady();
        if (disposed || shouldSkipWindow(readyInfo.kind, readyInfo.url)) {
            return;
        }

        const isFullChatWindow
            = readyInfo.kind === "main"
                || readyInfo.kind === "chat"
                || readyInfo.kind === "guild"
                || readyInfo.kind === "record";
        if (!isFullChatWindow) {
            return;
        }

        try {
            currentConfig = await taskManagerApi.getConfig();
        }
        catch (err) {
            rendererLog.warn(`Using default config in renderer: ${String(err)}`);
        }

        if (disposed) {
            return;
        }

        applyDockConfig(currentConfig.floatingUi);
        controller.init(currentConfig);
        initialized = true;

        try {
            unsubConfig = await taskManagerApi.subscribeConfig(next => {
                if (disposed) {
                    return;
                }
                currentConfig = next;
                applyDockConfig(next.floatingUi);
                controller.onConfigChange(next);
            });
        }
        catch (err) {
            rendererLog.warn(`Failed to subscribe config stream: ${String(err)}`);
        }
    };

    window.addEventListener("beforeunload", cleanupAll, { once: true });
    void bootstrap();

    return cleanupAll;
}
