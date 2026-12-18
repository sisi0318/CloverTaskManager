import type { CloverContext } from "@clovernt/sdk";
import type { PluginStatus } from "../shared";

import { BRIDGE_RPC, PLUGIN_VERSION } from "../shared";
import { ConfigStore } from "./config-store";
import { TaskManagerService } from "./task-manager";

export function initMain(ctx: CloverContext): void {
    const log = ctx.logger;
    new ConfigStore(ctx);
    const taskManager = new TaskManagerService(ctx);
    taskManager.init();

    ctx.bridge.handle(
        BRIDGE_RPC.GET_STATUS,
        (): PluginStatus => ({
            name: ctx.name,
            pluginVersion: PLUGIN_VERSION,
            coreVersion: ctx.version,
            qqVersion: ctx.qqVersion,
            mode: ctx.env.mode,
            nativeDevToolsLoaded: taskManager.isNativeDevToolsLoaded(),
        }),
        { exposure: "renderer" },
    );

    ctx.onUnload(() => {
        try {
            taskManager.dispose();
        }
        catch (err) {
            log.error(`TaskManager dispose error: ${String(err)}`);
        }
        log.info(`${ctx.name} unloaded`);
    });

    log.info(
        `${ctx.name} v${PLUGIN_VERSION} loaded (CloverCore ${ctx.version}, QQ ${ctx.qqVersion}, mode=${ctx.env.mode})`,
    );
}
