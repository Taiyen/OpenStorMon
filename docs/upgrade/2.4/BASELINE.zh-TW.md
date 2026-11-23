# 2.4.30 升級基線

核對日期：2026-11-23 台灣時間（UTC 為 2026-11-22）。

| 參照 | Commit |
| --- | --- |
| 原 main／升級分支起點 | `94795edc64fc754322b94a7bd3ffef3a7cc3dd73` |
| 乾淨的 XorMon 2.3.21／上游分支 | `7cf9f08ecf4a2b879befefc6bb3495da4c802698` |
| 原 OpenStorMon 發行版 | `2f83c0e84923ff40f75d24f6f9ecff3033805871` |

透過 GitHub Git API 解析 annotated tag，確認它仍指向上列乾淨匯入。上游與發行標籤均保留。當時的產品基線為 `2.3.21-osm.1`。驗證 G1 後才開始整合 `2.4.30-osm.1`。G1 包含原始碼完整性、建置及授權查核。

## 恢復的決策

先閱讀 [2026-09-22 原升級計畫](https://chatgpt.com/library?file_id=libfile_39559e5b471c819189427e84ed0a4f6e&account_id=personal)。T00–T04 是準備作業，G1 須在移植前通過。保留 Linux amd64、單主機 Compose、自行啟用的獨立發行策略、上游署名、離線封裝與 PostgreSQL 16／TimescaleDB 2.29.2。既有範圍以此為準，HA、Kubernetes、ARM64 及外部 AI 服務未納入。

相對於計畫中的 main `e4c1fcb77c80cae76818d404271cad393aaec873`，起點包含已合併的 PR #2。其 Hitachi Java／Export Tool 掛載、排查及還原文件均保留。

## Repository 查核

- main 根目錄無 AGENTS.md。前端工具目錄下有一份 AGENTS.md，準備階段未改前端。
- 當時存在 main、upstream 及 `docs/hitachi-optional-java-export-tool`。
- main 的 [CI 38566332346](https://github.com/Taiyen/OpenStorMon/actions/runs/38566332346) 和 [發行工作流程 38566332330](https://github.com/Taiyen/OpenStorMon/actions/runs/38566332330) 通過。該次執行屬既有版本。
- 私有預發行版 `v2.3.21-osm.1` 有 11 個附件。
- Issue #1 持續追蹤 Runtime、第三方及對應原始碼授權。問題單狀態本身無法判定違規。
- CI 使用 GitHub Actions。準備階段既有工作流程可由 main 發行並使用 `--clobber`。升級分支未觸發發行，當時由 T04 追蹤。
- 既有映像組裝使用同版本官方 Runtime 並覆疊重新建置的前後端。2.4 原始碼必須搭配同版 Runtime。

## Fork 差異

乾淨基線至起點 main 共 16 個 commit，111 個檔案變更（新增 3269 行、刪除 239 行）。[機器可讀清單](FORK-CHANGES.json)記錄各路徑。處置方式待核對 2.4.30 來源後確認。

## 執行環境

準備階段的 Windows ARM64 有 Git 2.55、Node 24.22.1、Python 3.14.7，當時無法透過 DNS 或網路存取 GitHub／SourceForge，也未安裝 Docker。Git Bash 無法初始化 Windows namespace。專案改用已授權的 GitHub API 與隔離 Ubuntu Runner，原環境的安全與網路設定維持原狀。
