export type TaskManagerWindowCategory =
    | "main"
    | "chat"
    | "setting"
    | "media"
    | "forward"
    | "pool"
    | "webview"
    | "devtools"
    | "other";

export type TaskManagerProcessCategory =
    | "browser"
    | "renderer"
    | "gpu"
    | "utility";

export type TaskManagerModuleKind = "plugin" | "third-party" | "native" | "other";

export type TaskManagerModuleState = "open" | "minimized" | "active";

export interface TaskManagerWindowModule {
    id: string;
    label: string;
    kind: TaskManagerModuleKind;
    state: TaskManagerModuleState;
    /** 归属插件名称（如 "CloverTaskManager" / "CloverNTSiTools" / "CloverUtils"），便于「插件」页准确归组 */
    pluginName?: string;
    /** 该模块内已解码图片与 Canvas 的 RGBA 位图内存估算（字节） */
    decodedMediaBytes: number;
    domNodeCount: number;
    imageCount: number;
    videoCount: number;
    canvasCount: number;
    /** 模块内单张最大图片解码位图（字节）及尺寸，便于定位大图元凶 */
    maxImageBytes?: number;
    maxImageSize?: string;
    /** 附加说明（如动态条数、卡片数量、图片分类摘要） */
    note?: string;
    canFocus?: boolean;
    canClose?: boolean;
}

export interface TaskManagerPluginStyleStat {
    /** 归属插件名称或规范化前缀，例如 "CloverTaskManager" / "CloverNTSiTools" / "CloverUtils" */
    pluginKey: string;
    count: number;
    bytes: number;
}

export interface TaskManagerWindowItem {
    webContentsId: number;
    pid: number;
    sharedPidCount: number;
    label: string;
    category: TaskManagerWindowCategory;
    route: string;
    title: string;
    wcType: string;
    visible: boolean;
    focused: boolean;
    minimized: boolean;
    /** 核心主窗口或 QQNT 内部预热池窗口，禁止直接关闭以免破坏客户端状态 */
    protected: boolean;
    workingSetKB: number;
    privateBytesKB: number;
    peakWorkingSetKB: number;
    cpuPercent: number;
    jsHeapUsedBytes?: number;
    jsHeapTotalBytes?: number;
    domNodeCount?: number;
    /** 该界面当前 DOM 中已解码图片与 Canvas 的 RGBA 位图内存估算（字节，单界面独立维度） */
    decodedMediaBytes?: number;
    imageCount?: number;
    videoCount?: number;
    /** 界面内部各插件功能与原生区域的细粒度内存/DOM 分布（互不重叠） */
    modules?: TaskManagerWindowModule[];
    /** 当前界面内按插件归组的注入样式统计 */
    pluginStyles?: TaskManagerPluginStyleStat[];
    bounds?: {
        width: number;
        height: number;
    };
}

export interface TaskManagerCacheBucket {
    count: number;
    sizeBytes: number;
    liveBytes: number;
}

export interface TaskManagerRendererMemoryBreakdown {
    /** 是否已获取 preload 暴露的原生 V8 / Blink / MemoryCache 细分数据 */
    preloadAvailable: boolean;
    v8UsedHeapBytes: number;
    v8TotalHeapBytes: number;
    v8PhysicalBytes: number;
    v8ExecutableBytes: number;
    v8ExternalBytes: number;
    blinkAllocatedBytes: number;
    blinkTotalBytes: number;
    cacheImages?: TaskManagerCacheBucket;
    cacheScripts?: TaskManagerCacheBucket;
    cacheCss?: TaskManagerCacheBucket;
    cacheFonts?: TaskManagerCacheBucket;
    cacheOther?: TaskManagerCacheBucket;
    cacheTotalBytes: number;
    cacheLiveBytes: number;
    /** 该渲染进程下所有界面 DOM 中活跃的图像/Canvas 位图总和 */
    activeDomMediaBytes: number;
}

export interface TaskManagerProcessItem {
    pid: number;
    type: string;
    roleLabel: string;
    category: TaskManagerProcessCategory;
    serviceName: string;
    workingSetKB: number;
    privateBytesKB: number;
    peakWorkingSetKB: number;
    cpuPercent: number;
    idleWakeupsPerSecond: number;
    uptimeSec: number;
    sandboxed: boolean;
    webContentsIds: number[];
    windowLabels: string[];
    isMainProcess: boolean;
    hasProtectedWindow: boolean;
    /** 渲染进程内部内存构成明细（V8 堆、Blink 引擎堆、MemoryCache 图片/脚本/字体缓存、合成底噪） */
    rendererMemory?: TaskManagerRendererMemoryBreakdown;
}

export interface TaskManagerSummary {
    totalWorkingSetKB: number;
    totalPrivateBytesKB: number;
    totalCpuPercent: number;
    processCount: number;
    windowCount: number;
    visibleWindowCount: number;
    poolWindowCount: number;
    mainRssBytes: number;
    mainHeapUsedBytes: number;
    mainHeapTotalBytes: number;
    mainExternalBytes: number;
    mainArrayBuffersBytes: number;
    /** 是否已加载 NativeDevTools 插件（用于任务管理器联动打开原生 DevTools） */
    nativeDevToolsLoaded: boolean;
    systemTotalMemBytes: number;
    systemFreeMemBytes: number;
    cpuCores: number;
    uptimeSec: number;
    breakdownKB: {
        browser: number;
        renderer: number;
        gpu: number;
        utility: number;
    };
    /** 按进程专用内存（回退工作集）汇总的分类占比，与系统任务管理器口径一致 */
    breakdownPrivateKB: {
        browser: number;
        renderer: number;
        gpu: number;
        utility: number;
    };
}

export interface TaskManagerSnapshotRequest {
    deepProbe?: boolean;
}

export interface TaskManagerSnapshot {
    ok: boolean;
    error?: string;
    capturedAt: number;
    deepProbed: boolean;
    summary: TaskManagerSummary;
    windows: TaskManagerWindowItem[];
    processes: TaskManagerProcessItem[];
}

export type TaskManagerActionRequest =
    | { action: "focus"; webContentsId: number }
    | { action: "reload"; webContentsId: number }
    | { action: "close"; webContentsId: number }
    | { action: "devtools"; webContentsId: number }
    | { action: "focus-module"; webContentsId: number; moduleId: string }
    | { action: "close-module"; webContentsId: number; moduleId: string }
    | { action: "trim-memory" }
    | { action: "clear-http-cache" }
    | { action: "clear-blink-cache" };

export interface TaskManagerActionResult {
    ok: boolean;
    message: string;
    beforeKB?: number;
    afterKB?: number;
}
