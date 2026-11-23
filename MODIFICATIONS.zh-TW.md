# OpenStorMon 修改紀錄

本文件記錄 Taiyen H 基於官方 XorMon 原始碼所做的主要變更。

## 2.3.21-osm.1（2026-09-03）

- 建立獨立的產品識別、套件資料、介面名稱及標誌、映像標籤與發行命名。
- 新增 `OpenStorMonPolicy`，由 `OPENSTORMON_DISTRIBUTION=independent` 明確啟用。其他策略維持上游授權解析及 RSA 驗簽。
- 新增介面版本、支援範圍與獨立維護聲明。
- 新增固定建置、離線映像組裝及驗證工具。
- 明確指定 Nest 郵件及 OIDC 範本的封裝規則與發行驗證。
- 新增固定 PostgreSQL 16、TimescaleDB 2.29.2 的 Compose，及安裝、驗證、備份程序。
- 依官方 UID/GID 預建 Runtime home、PM2 及 SSH 目錄，避免選用 SSH bind mount 建出 root 擁有的上層目錄。
- 新增 CI、發行檢查、SBOM、來源紀錄與私有預發行封裝。

為了升級相容，維持上游的 `@xormon/*` aliases、`xormon` 資料庫名稱、執行帳號、路徑、migration 識別和設定鍵。

## 2.4.30-osm.1 候選版（2026-11-23）

- 將已驗證的 XorMon 原始碼整合到衍生專案的既有 Git 歷史。
- 保留 OpenStorMon 品牌、既有核心授權策略與 Nest 資源規則。OTLP 與 XBot 的授權、試用沿用上游行為。
- 固定使用 2.4.30 Runtime 與其 process manager。在臨時 Compose 專案驗證執行權限及資料庫版本。
- 新增一致性備份及新目錄還原，候選工作流程採唯讀權限，既有發行標籤保留。
- 將後端 lockfile 及映像內 Handlebars 更新至 4.7.10。
