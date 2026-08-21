# 易标 Web 模式

这个模式把原本依赖 Electron preload 的前端，改为通过本地 HTTP 服务在浏览器中打开。

## 启动

在 `client` 目录执行：

```powershell
npm run build
npm run web
```

然后打开：

```text
http://127.0.0.1:17860
```

也可以直接执行：

```powershell
npm run web:build
```

## 数据位置

Web 模式的数据会放在：

```text
client/.web-data
```

这个目录已加入 `.gitignore`，不会提交到仓库。

## 说明

- Web 模式会复用原 Electron 后端服务和 IPC 通道，并通过 `src/webBridge.ts` 在浏览器里提供兼容接口。
- 本地数据库在 Web 模式下使用 Node 自带 SQLite 兼容层，避免 `better-sqlite3` 的 Electron 原生组件和普通 Node 运行时不匹配。
- 自动更新、打开系统文件夹、Electron 子进程窗口等桌面专属能力在 Web 模式下会降级或暂不支持。
