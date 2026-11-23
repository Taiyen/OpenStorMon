# 測試結果：OpenStorMon 2.4.30-osm.1

日期：2026-11-23（台灣時間）。

## 候選版測試

最初驗證 commit 為 [`c402153`](https://github.com/Taiyen/OpenStorMon/commit/c40215351619c55b5d218bb9dfc8a06a741508cd)，對應 [主 CI](https://github.com/Taiyen/OpenStorMon/actions/runs/45058830752)及[候選流程](https://github.com/Taiyen/OpenStorMon/actions/runs/45058830724)。後續 `0f8919c` 的 [主 CI](https://github.com/Taiyen/OpenStorMon/actions/runs/45059772803)與[候選流程](https://github.com/Taiyen/OpenStorMon/actions/runs/45059772794)全數通過，包含封裝與上傳。

| 檢查 | 結果 |
| --- | --- |
| 依 lockfile 安裝前後端套件並執行正式建置 | 通過 |
| 前端型別、OpenStorMon 識別與資源 | 本機通過 |
| 核心授權策略 | 通過，3 項 |
| 中繼資料與 Compose `.env` 隔離 | 通過，分別 6 項與 4 項 |
| 重新產生 protobuf 繫結並編譯上游 Go OTLP Exporter | 通過 |
| 建置 Linux amd64 候選映像，取得固定 PG16／TimescaleDB 映像 | 通過 |
| 全新 Compose 啟動、HTTPS、非 root Node、使用中映像及 DB 擴充 | 通過 |
| 登入成功與拒絕，含上游試用與無授權情境的 Exporter 設定 | 通過 |
| 備份、新目錄還原、SQL 與持久檔案樣本 | 通過 |
| 2.3.21 舊映像校驗與 Docker 載入 | 通過 |
| 2.3.21 升級至候選版，回退到新目錄的 2.3.21 | 測試資料通過 |

候選工作流程可下載部署包與 SBOM、查看日誌和附件保存期限。`release-metadata.json` 記錄用來打包的 commit。相同本機 checkout 兩次打包得到一致結果。

## 上游驗證

- 三個官方封裝的 SHA-256 均與下載結果相符。Docker 封裝與官方固定的 registry 映像具有相同的 image configuration digest。參見[上游差異報告](UPSTREAM-DELTA.zh-TW.md)。
- [來源三方比較](https://github.com/Taiyen/OpenStorMon/actions/runs/45046387252)及[官方 Runtime 稽核](https://github.com/Taiyen/OpenStorMon/actions/runs/45046387348)屬上游檢查，後者使用官方映像。
- [封裝矩陣](https://github.com/Taiyen/OpenStorMon/actions/runs/45045659941)建置官方前後端。較早下載發生 HTTP 503 及截斷，之後另行完成三個封裝校驗。

## 現場驗收

真實設備、Hitachi Direct 或 Ops Center 採集、企業 TLS、LDAP/OIDC、實際 OTLP 接收及斷網主機安裝仍需現場驗證。CI 使用測試資料。回退演練還原升級前備份中的舊版資料庫及檔案。

更新 Handlebars 至 4.7.10 後，正式 npm 相依套件稽核為後端 0 Critical、12 High、15 Moderate、1 Low，前端 0 Critical、3 High、4 Low。正式核准前需分析剩餘公告並掃描完整 OS／基礎映像。[Issue #1](https://github.com/Taiyen/OpenStorMon/issues/1)追蹤第三方 Runtime 再散布。

較早的 2.3.21 準備流程亦已通過。[CI 45044396880](https://github.com/Taiyen/OpenStorMon/actions/runs/45044396880)
