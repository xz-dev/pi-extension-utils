# @xz-dev/ai-transport

独立的 HTTP 请求压缩、WebSocket 协商策略、传输标签和环境代理，不依赖 Pi。

- `createEnvironmentProxyFetch(fetch, env)` 保留调用方 fetch，通过 Undici dispatcher 支持 HTTP(S)、SOCKS 和 PAC；包装在 HTTP 压缩器内侧即可保留 `Request` 路径的代理设置。
- `createEnvironmentProxyFetch(fetch, env, fixedProxy)` 将请求和所有重定向绑定到同一代理，忽略进程及调用方的代理环境变量（含 `NO_PROXY`），代理失败时不换路由。自定义 fetch 仍须转发 Undici `dispatcher`。
- `createEnvironmentProxyFetch(fetchImpl, env, fixedProxy, proxyCa)` 和 `createWebSocketProxyAgent(proxy, proxyCa)` 可传入 PEM 格式的 `proxyCa`，仅用于固定 HTTPS 代理的 TLS 验证，不改变目标服务器或进程的信任配置。
- `validateFixedProxyUrl(value)` 返回规范化的固定代理 URL（HTTP、HTTPS、SOCKS、SOCKS4、SOCKS4a、SOCKS5、SOCKS5h；不支持 PAC），无效值抛出不含配置内容的 `TypeError`。固定代理的 WebSocket 调用方可将校验后的 URL 直接传给 `createWebSocketProxyAgent(proxy)`。
- `resolveEnvironmentProxy(target, env)` 按目标 URL 返回代理配置；环境模式的 WebSocket 调用方传入 `ws:` 或 `wss:` URL，再用 `createWebSocketProxyAgent(proxy)` 创建 `ws` 的 `agent`。
- [环境变量、绕过规则与 PAC 限制](https://github.com/xz-dev/openai-api-pi-extension/blob/6e2ac8c6e6cd9bf8b52fafbc1d210ec2e91169f5/docs/transports.md#environment-proxies)

此分支从 [插件的传输包](https://github.com/xz-dev/openai-api-pi-extension/tree/6e2ac8c6e6cd9bf8b52fafbc1d210ec2e91169f5/packages/transport) 独立维护。使用 `git+https://github.com/xz-dev/pi-extension-utils.git#<完整提交 SHA>` 安装，无需登录 GitHub Packages。提交前运行 `npm ci && npm run build && npm test`，将 `dist/` 中的 JavaScript 和类型声明一并提交。

## 请求阶段

从 `@xz-dev/ai-transport/progress` 导入，不加载 Node 代理或压缩依赖。
每个请求创建一个 `createRequestProgress(observer, signal)`。用 `report(phase, transport?)` 上报真实进度：`request`、`connecting`、`waiting`、`waiting output`。无法观测的阶段可以跳过。重试从 `request` 重新开始。

`observeRequestDispatch(send, onDispatch)` 包在压缩器内侧，报告每次 POST 提交给 HTTP 发送器时的编码，不保证服务端已收到。收到响应头或首事件后进入 `waiting output`。将规范化的输出事件交给 `observeOutput(event)`，首次有效文本、推理或工具调用触发 `response`。用 `formatRequestPhase(phase, transport?)` 渲染标签。宿主负责请求结束后的 UI 清理。

## 来源与许可

实现与契约测试来自 `xz-dev/pi` 的 `072847a42b0e8e7dc15df923e8874a4eeb6a5792`（`@earendil-works/pi-ai` 1.8.0）。原始 MIT 许可和 Earendil Inc. 版权声明见 [LICENSE](LICENSE)。

- `packages/ai/src/utils/request-compression.ts`：`createRequestCompressionFetch` 和 `getRequestCompressionEncoding`。
- `packages/ai/src/utils/websocket-compression.ts`：`getWebSocketCompressionPolicy` 和 `getWebSocketCompressionEncoding`。
- `packages/ai/src/utils/event-stream.ts`：`transportLabel` 及编码标签映射。
- `packages/ai/src/utils/abort.ts` 和 `packages/ai/src/utils/response-checkpoints.ts`：仅提取取消等待和 Web Crypto SHA-256 工具函数。

迁移前验证：使用 `/usr/bin/node` v26.15.0，不使用预加载脚本，原版 `@earendil-works/pi-ai` 0.84.2 缺少以上五个导出。插件的临时传输适配向注入的 fetch 发送一次原始 JSON，未添加 `Content-Encoding`。
