# auto-hono 架構

## 啟動流程

- 開發環境先註冊 Bun plugins 再載入 app，讓自動匯入在 app 載入時生效。自動匯入的型別宣告也由 plugin 初始化時產生。
- 打包前產生靜態路由 loader。開發環境與正式環境的 workers 共用 `src/index.ts`。Supervisor 依 `SERVER_WORKERS` 啟動 workers，各 worker 以 `reusePort` 共用同一個 port。

## 框架行為

- 開發環境記錄個別路由的匯入或註冊錯誤後繼續啟動，正式環境遇到這類錯誤會讓 worker 啟動失敗。
- 路由檔名採 `name.method[.dev|.prod].ts`，也接受 `.mjs`。`[x]` 對應 `:x`，`index.method.ts` 對應目錄本身（`users/index.get.ts` 是 `/users`）。加上 `.dev` 或 `.prod` 可限定載入環境。
