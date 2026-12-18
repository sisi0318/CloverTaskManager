# CloverTaskManager

[![Build Plugin](https://github.com/sisi0318/CloverTaskManager/actions/workflows/build.yml/badge.svg)](https://github.com/sisi0318/CloverTaskManager/actions/workflows/build.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

基于 [CloverNT (CloverCore)](https://github.com/CloverNT/CloverCore) 的纯 TypeScript（ESM）QQNT 任务管理器与资源监控插件，无 Native 编译依赖，跨平台开箱即用。

## 主要功能

- **四栏实时监控（进程 / 界面 / 插件 / 性能）**
  - 通过左侧导航栏监控图标（兼容 `QQ_Telegram` 宽侧边栏自动显示文字标签）、快捷键 `Shift+Esc` 或插件设置页随时呼出。
  - 集成可停靠与可收折浮窗系统：支持标题栏拖拽吸附（左 / 右 / 右下角）与双击收折为毛玻璃悬浮胶囊（实时显示总内存与 CPU 占比），关闭窗口立即停止轮询零占用。
- **进程树与渲染进程精确内存构成**
  - 按 Windows 任务管理器专用内存口径展示 QQ 主进程、渲染进程、GPU 进程与网络/后台服务的内存、工作集、CPU 与运行时长。
  - 借助 `preload.js` 原生暴露 `V8 JS 堆`、`Blink 网页引擎堆`、`MemoryCache（图片/脚本/样式/字体）` 与 `后台预热池` 精确细分，直观定位几百 MB 内存究竟被谁占用。
- **界面模块与第三方插件细粒度拆解**
  - 展开「主窗口 · 消息」等渲染界面即可细化到聊天消息（图 / 视频 / 挂件 / 表情）、群侧栏、会话列表、浮层弹窗以及各插件模块（自动识别 `CloverNTSiTools`、`CloverUtils`、`clover-link-cards`、`NativeDevTools` 及其他第三方插件 DOM/Shadow DOM 与注入样式）。
  - 独立「插件」栏聚合全部已安装 CloverNT 插件运行状态、样式与位图占用，并支持一键重载、启禁用与打开目录。
- **NativeDevTools 联动与一键内存优化**
  - DevTools 按钮自动联动已安装的 `NativeDevTools` 插件，直接聚焦或打开任意窗口调试面板。
  - 支持一键 **内存整理**（`trimWorkingSet`）、**清理 Blink 图片/脚本内存缓存**（`webFrame.clearCache()`）与 **清理 Chromium 默认渲染缓存**。

## 安装

1. 从 [GitHub Actions](../../actions) 下载最新构建的 `CloverTaskManager.zip`（或按下方步骤自行构建）。
2. 解压后将 `CloverTaskManager` 目录放入 CloverNT 的 `plugins/` 目录：

```text
plugins/
└── CloverTaskManager/
    ├── clover.json
    ├── main.js
    ├── preload.js
    └── renderer.js
```

3. 重启 QQ（或在 CloverNT 插件管理中点击「重新扫描」并启用后重载窗口以激活 `preload.js` 精确内存通道），即可通过快捷键 `Shift+Esc` 或左侧导航栏打开。

## 开发与构建

环境要求：Node.js 22+、pnpm 10+。

```bash
pnpm install
pnpm run typecheck
pnpm run build
```

构建产物输出至 `dist/CloverTaskManager/`；开发调试可使用 `pnpm run dev` 监听变更自动重编译。

### 目录结构

```text
CloverTaskManager/
├── clover.json                 # CloverNT 插件清单
├── src/
│   ├── main.ts                 # 主进程入口
│   ├── preload.ts              # 预加载脚本（渲染进程精确内存与缓存统计）
│   ├── renderer.ts             # 渲染进程入口
│   ├── shared/                 # 共享类型、RPC 常量与配置归一化
│   ├── main/                   # 配置存储与主进程进程/窗口采样服务
│   └── renderer/               # Bridge 客户端、导航入口、设置页与任务管理器 UI
├── tsup.config.ts
└── tsconfig.json
```

## License

[MIT](./LICENSE)
