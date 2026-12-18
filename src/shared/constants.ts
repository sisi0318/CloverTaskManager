export const PLUGIN_NAME = "CloverTaskManager";
export const PLUGIN_VERSION = "0.1.0";

export const BRIDGE_RPC = {
    GET_STATUS: "getStatus",
    GET_CONFIG: "getConfig",
    PATCH_CONFIG: "patchConfig",
    RESET_CONFIG: "resetConfig",
    GET_SNAPSHOT: "getTaskManagerSnapshot",
    ACTION: "taskManagerAction",
} as const;

export const BRIDGE_STREAM = {
    CONFIG_CHANGED: "config-changed",
} as const;

export interface PluginStatus {
    name: string;
    pluginVersion: string;
    coreVersion: string;
    qqVersion: string;
    mode: string;
    nativeDevToolsLoaded: boolean;
}
