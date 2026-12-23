# 更新記錄

## v1.1.0 · 2026-12-23

- 把外部 MCP 橋 `blackboard-mcp@0.1.2` 的 31 個 `bb_*` 工具 vendor 進本包，共用 CPCE Portal 的自動登入 session。
- 加入 CPCE tenant 的 XSRF、to-do 時間窗、考勤與成績詳情修正。
- 憑據 ref 由 `CPCE_LIBRARY_*` 改為 `CPCE_USERNAME` / `CPCE_PASSWORD`（本機 `.credentials.yaml` 已遷移）。
- 舊 `@local/cpce-blackboard-mcp` bridge 已停用；不要再啟用，否則會與本包重複。

## v1.0.1 · 2026-12-19

共用核心已內置到 `vendor/cpce-core`，不再依賴工作區外的 `插件源碼` 同級目錄；原先的 35 個工具及 7 項單元測試均已核對。

## 更早

前身是 `@local/cpce-library`（v0.6）和 `@local/cpce-lms`（v0.2）。兩者的工具原樣遷入本包；啟用本包時不要再同時啟用那兩個舊 bundle，否則會出現重複的 `library_*` / `lms_*` 工具名。
