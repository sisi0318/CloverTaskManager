export type FloatingDockEdge = "bottom-right" | "right" | "left";
export type FloatingWindowPlacement = "center" | "right" | "left" | "bottom-right";

export interface FloatingUiConfig {
    /** 弹窗收折后的默认停靠位置（胶囊也可随时自由拖动） */
    dockEdge: FloatingDockEdge;
    /** 弹窗默认展开位置 */
    defaultPlacement: FloatingWindowPlacement;
}

export type TaskManagerRefreshInterval = 1000 | 2000 | 5000;

export interface TaskManagerConfig {
    enabled: boolean;
    sidebarButton: boolean;
    refreshIntervalMs: TaskManagerRefreshInterval;
}

export interface CloverTaskManagerConfig {
    taskManager: TaskManagerConfig;
    floatingUi: FloatingUiConfig;
}

export type DeepPartial<T> = {
    [K in keyof T]?: T[K] extends Array<infer U>
        ? U[]
        : T[K] extends object
            ? DeepPartial<T[K]>
            : T[K];
};

export const DEFAULT_CONFIG: CloverTaskManagerConfig = {
    taskManager: {
        enabled: true,
        sidebarButton: true,
        refreshIntervalMs: 2000,
    },
    floatingUi: {
        dockEdge: "bottom-right",
        defaultPlacement: "center",
    },
};

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asBool(value: unknown, fallback: boolean): boolean {
    return typeof value === "boolean" ? value : fallback;
}

function asDockEdge(value: unknown, fallback: FloatingDockEdge): FloatingDockEdge {
    return value === "bottom-right" || value === "right" || value === "left"
        ? value
        : fallback;
}

function asWindowPlacement(
    value: unknown,
    fallback: FloatingWindowPlacement,
): FloatingWindowPlacement {
    return value === "center" || value === "right" || value === "left" || value === "bottom-right"
        ? value
        : fallback;
}

function asTaskManagerInterval(
    value: unknown,
    fallback: TaskManagerRefreshInterval,
): TaskManagerRefreshInterval {
    const n = Number(value);
    return n === 1000 || n === 2000 || n === 5000 ? n : fallback;
}

export function normalizeConfig(
    input: unknown,
    base: CloverTaskManagerConfig = DEFAULT_CONFIG,
): CloverTaskManagerConfig {
    const root = isRecord(input) ? input : {};
    const tm = isRecord(root.taskManager) ? root.taskManager : {};
    const fui = isRecord(root.floatingUi) ? root.floatingUi : {};

    return {
        taskManager: {
            enabled: asBool(tm.enabled, base.taskManager.enabled),
            sidebarButton: asBool(tm.sidebarButton, base.taskManager.sidebarButton),
            refreshIntervalMs: asTaskManagerInterval(
                tm.refreshIntervalMs,
                base.taskManager.refreshIntervalMs,
            ),
        },
        floatingUi: {
            dockEdge: asDockEdge(fui.dockEdge, base.floatingUi.dockEdge),
            defaultPlacement: asWindowPlacement(
                fui.defaultPlacement,
                base.floatingUi.defaultPlacement,
            ),
        },
    };
}
