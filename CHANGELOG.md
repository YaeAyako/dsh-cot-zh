# Changelog

本项目所有重要变更都记录在此文件。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

## [Unreleased]

### Planned

- 设置页：目标语言、开关按钮、翻译端点选择；
- 多目标语言（繁体中文、日语、韩语等）；
- 可插拔翻译后端（Bing / 自备 Key 的 provider / 本地词典）；
- 术语表与自定义译法；
- macOS / Linux 桌面端验证。

## [0.1.0] - 2026-12-12

### Added

- 接管 `conversation.chat.reasoning.body` 槽，将英文思考过程实时翻译为简体中文；
- Host 路由 `POST /cot-zh/translate`：仅回环 Host + `x-cot-zh` 请求头放行，12000 字符上限，按句子边界分块（≤3500 字符），sha256 LRU 缓存 100 条，单块 15 秒超时；
- 流式增量翻译：运行中新增 ≥40 字符触发、500ms 静默防抖、1600ms 强制补齐、结束后新增 ≥6 字符收尾；
- 原文 / 中文一键切换，偏好写入 `localStorage`（`dsh-cot-zh:mode`）；
- 客户端译文缓存 24 条，失败最多重试 2 次（间隔 1.5s）；
- 失败原因内联展示（如 `http 429`、`bad-response`），不遮挡原文；
- 适配 DSH Desktop 的 `dsh-app://app` 自定义协议（相对路径由桌面壳转发到 Host）与 Web GUI 同源访问；
- 插件列表展示元数据与图标，中英文 locale。
