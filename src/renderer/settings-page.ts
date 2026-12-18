import type {
    CloverTaskManagerConfig,
    DeepPartial,
    FloatingDockEdge,
    FloatingWindowPlacement,
    PluginStatus,
    TaskManagerRefreshInterval,
} from "../shared";

import { ui } from "clover:renderer";
import { PLUGIN_NAME, PLUGIN_VERSION } from "../shared";
import { rendererLog, taskManagerApi } from "./bridge-client";
import { applyDockConfig } from "./ui/dockable-dialog";
import {
    disposeStandaloneTaskManagerDialog,
    openStandaloneTaskManagerDialog,
} from "./ui/task-manager-dialog";

const { button, group, row, select, tag, toggle } = ui.components;

const PLUGIN_LOGO_SVG = `<svg viewBox="0 0 20 20" width="20" height="20" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect x="2.5" y="3.5" width="15" height="11.5" rx="2.2" stroke="currentColor" stroke-width="1.4"/><path d="M5.2 9.6h2l1.3-3.1 1.9 5.5 1.3-2.4h2.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M7.2 17.2h5.6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`;

function hasPreloadMemChannel(): boolean {
    const w = window as unknown as Record<string, unknown>;
    const api = w.__ctmRendererMem as Record<string, unknown> | undefined;
    return Boolean(api && typeof api.getMemoryBreakdown === "function");
}

export function registerTaskManagerSettingsPage(): () => void {
    return ui.registerSettingsPage({
        id: `${PLUGIN_NAME}:settings`,
        plugin: PLUGIN_NAME,
        title: PLUGIN_NAME,
        description: "QQNT 任务管理器与资源监控",
        icon: PLUGIN_LOGO_SVG,
        placement: "panel",
        order: 21,
        async render(container) {
            let disposed = false;
            let cfg: CloverTaskManagerConfig = await taskManagerApi.getConfig();
            let status: PluginStatus | null = null;

            const loadStatus = async (): Promise<void> => {
                try {
                    status = await taskManagerApi.getStatus();
                }
                catch (err) {
                    rendererLog.warn(`Failed to load status: ${String(err)}`);
                }
            };

            await loadStatus();
            if (disposed) {
                return;
            }

            const applyPatch = async (
                partial: DeepPartial<CloverTaskManagerConfig>,
            ): Promise<void> => {
                try {
                    cfg = await taskManagerApi.patchConfig(partial);
                    applyDockConfig(cfg.floatingUi);
                    if (!disposed) {
                        renderContent();
                    }
                }
                catch (err) {
                    rendererLog.error(`Failed to patch config: ${String(err)}`);
                    ui.toast("保存设置失败", "error");
                }
            };

            const renderContent = (): void => {
                const tm = cfg.taskManager;
                const fui = cfg.floatingUi;
                const preloadReady = hasPreloadMemChannel();

                const refreshBtn = document.createElement("button");
                refreshBtn.type = "button";
                refreshBtn.className = "clovernt-group__action";
                refreshBtn.textContent = "刷新";
                refreshBtn.addEventListener("click", () => {
                    void loadStatus().then(() => {
                        if (!disposed) {
                            renderContent();
                        }
                    });
                });

                const statusGroup = group("运行状态", [
                    row({
                        title: [
                            "版本与环境",
                            tag(`v${status?.pluginVersion ?? PLUGIN_VERSION}`, "blue"),
                            tag(status?.mode ?? "desktop", "grey"),
                        ],
                        tip: status
                            ? `CloverCore ${status.coreVersion} / QQ ${status.qqVersion}`
                            : "正在读取运行环境...",
                        tail: button("打开任务管理器", {
                            variant: "primary",
                            disabled: !tm.enabled,
                            onClick: () => {
                                applyDockConfig(fui);
                                openStandaloneTaskManagerDialog(tm);
                            },
                        }),
                    }),
                    row({
                        title: "Preload 精确监控",
                        tip: preloadReady
                            ? "已注入 V8 / Blink / 内存缓存统计与一键清缓存通道"
                            : "首次启用后重启 QQ 或重载窗口即可生效",
                        tail: tag(preloadReady ? "已就绪" : "待重载", preloadReady ? "ok" : "warn"),
                    }),
                    row({
                        title: "NativeDevTools 联动",
                        tip: status?.nativeDevToolsLoaded
                            ? "已检测到 NativeDevTools，可直接通过任务管理器打开任意窗口调试面板"
                            : "未检测到 NativeDevTools 插件，DevTools 按钮将回退 Electron 默认接口",
                        tail: tag(
                            status?.nativeDevToolsLoaded ? "已联动" : "未启用",
                            status?.nativeDevToolsLoaded ? "ok" : "grey",
                        ),
                    }),
                ], { extra: refreshBtn });

                const generalGroup = group("基本设置", [
                    row({
                        title: "启用 QQ 任务管理器",
                        tip: "监控各进程、窗口、界面模块与 CloverNT 插件资源占用，快捷键 Shift+Esc 随时呼出",
                        tail: toggle({
                            checked: tm.enabled,
                            onChange: enabled => {
                                void applyPatch({ taskManager: { enabled } });
                            },
                        }),
                    }),
                    row({
                        title: "左侧导航栏入口按钮",
                        tip: "兼容 QQ_Telegram 宽侧边栏自动展示文字标签",
                        disabled: !tm.enabled,
                        tail: toggle({
                            checked: tm.sidebarButton,
                            disabled: !tm.enabled,
                            onChange: sidebarButton => {
                                void applyPatch({ taskManager: { sidebarButton } });
                            },
                        }),
                    }),
                    row({
                        title: "默认采样间隔",
                        disabled: !tm.enabled,
                        tail: select<string>({
                            value: String(tm.refreshIntervalMs),
                            disabled: !tm.enabled,
                            options: [
                                { value: "1000", label: "1 秒" },
                                { value: "2000", label: "2 秒" },
                                { value: "5000", label: "5 秒" },
                            ],
                            onChange: val => {
                                const refreshIntervalMs = Number(val) as TaskManagerRefreshInterval;
                                void applyPatch({ taskManager: { refreshIntervalMs } });
                            },
                        }),
                    }),
                ]);

                const floatingUiGroup = group("浮窗与收折", [
                    row({
                        title: "收折停靠位置",
                        tip: "收折为胶囊后仍可按住拖动到窗口任意位置",
                        tail: select<FloatingDockEdge>({
                            value: fui.dockEdge,
                            options: [
                                { value: "bottom-right", label: "右下角" },
                                { value: "right", label: "窗口右侧" },
                                { value: "left", label: "窗口左侧" },
                            ],
                            onChange: dockEdge => {
                                void applyPatch({ floatingUi: { dockEdge } });
                            },
                        }),
                    }),
                    row({
                        title: "弹窗默认位置",
                        tip: "修改后会重置任务管理器浮窗的默认展开位置",
                        tail: select<FloatingWindowPlacement>({
                            value: fui.defaultPlacement,
                            options: [
                                { value: "center", label: "居中" },
                                { value: "right", label: "贴右侧" },
                                { value: "left", label: "贴左侧" },
                                { value: "bottom-right", label: "右下角" },
                            ],
                            onChange: defaultPlacement => {
                                void applyPatch({ floatingUi: { defaultPlacement } });
                            },
                        }),
                    }),
                ]);

                container.replaceChildren(statusGroup, generalGroup, floatingUiGroup);
            };

            renderContent();

            return () => {
                disposed = true;
                disposeStandaloneTaskManagerDialog();
            };
        },
    });
}
