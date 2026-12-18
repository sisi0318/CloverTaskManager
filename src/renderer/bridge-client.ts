import type {
    CloverTaskManagerConfig,
    DeepPartial,
    PluginStatus,
    TaskManagerActionRequest,
    TaskManagerActionResult,
    TaskManagerSnapshot,
    TaskManagerSnapshotRequest,
} from "../shared";

import { bridge, log } from "clover:renderer";
import { BRIDGE_RPC, BRIDGE_STREAM, PLUGIN_NAME } from "../shared";

export const rendererLog = log(PLUGIN_NAME);

const pluginBridge = bridge.plugin(PLUGIN_NAME);

export const taskManagerApi = {
    getStatus(): Promise<PluginStatus> {
        return pluginBridge.call<PluginStatus>(BRIDGE_RPC.GET_STATUS);
    },

    getConfig(): Promise<CloverTaskManagerConfig> {
        return pluginBridge.call<CloverTaskManagerConfig>(BRIDGE_RPC.GET_CONFIG);
    },

    patchConfig(partial: DeepPartial<CloverTaskManagerConfig>): Promise<CloverTaskManagerConfig> {
        return pluginBridge.call<CloverTaskManagerConfig>(BRIDGE_RPC.PATCH_CONFIG, partial);
    },

    resetConfig(): Promise<CloverTaskManagerConfig> {
        return pluginBridge.call<CloverTaskManagerConfig>(BRIDGE_RPC.RESET_CONFIG);
    },

    getSnapshot(req?: TaskManagerSnapshotRequest): Promise<TaskManagerSnapshot> {
        return pluginBridge.call<TaskManagerSnapshot>(BRIDGE_RPC.GET_SNAPSHOT, req ?? {});
    },

    runAction(req: TaskManagerActionRequest): Promise<TaskManagerActionResult> {
        return pluginBridge.call<TaskManagerActionResult>(BRIDGE_RPC.ACTION, req);
    },

    subscribeConfig(onChange: (cfg: CloverTaskManagerConfig) => void): Promise<() => void> {
        return pluginBridge.subscribe<CloverTaskManagerConfig>(
            BRIDGE_STREAM.CONFIG_CHANGED,
            batch => {
                const latest = batch[batch.length - 1];
                if (latest) {
                    onChange(latest);
                }
            },
        );
    },
};
