# 2.4.30 執行計畫與關卡

更新日期：2026-11-23（Asia/Taipei）。目標：`2.4.30-osm.1`；
目前私人 prerelease 仍為 `2.3.21-osm.1`。此文件延續原 2026-09-22 計畫，
不將當時未發布的結論當成今日狀態。

| 任務 | 狀態 | 本分支結果／剩餘工作 |
| --- | --- | --- |
| T00 基線 | PASS | 已核對最新 main、原上游及 111 檔客製變更；保留後續 Hitachi 文件 |
| T01 .env 安全 | PASS | 共用隔離 Compose 檢查；四種原檔／成功失敗情境通過 CI |
| T02 metadata | PARTIAL | 新增 YAML parser 固定版本、跨 package/lock/Compose/workflow 檢查及 JSON 入口；尚未將全部 Build/部署消費端改成單一入口 |
| T03 備份還原 | NOT_RUN | 原計畫的可攜 checksum、備份一致性、Timescale restore、實際 DB extension 與運行中 image 驗證仍待實作 |
| T04 驗證與發布分離 | PARTIAL | 新增唯讀上游稽核；完整 image 驗證／不可變發布尚待完成；既有 release workflow 未改動 |
| T05 正式來源 G1 | PASS FOR PRIVATE INTEGRATION | 三套件均匹配官方 SHA-256。GPL 聲明、來源內容與同版 Runtime 已核對。對外再散布另見 Issue #1 |
| T06 移植 | IMPLEMENTED | 依三方比對進行整合，保留獨立發行政策、品牌與上游新版行為 |
| T07 建置 G2 | CANDIDATE | 前後端已編譯，使用固定 digest 的同版容器，映像測試見 TEST-RESULTS.md |
| T08 升級與回退 G3 | CANDIDATE | 腳本涵蓋乾淨啟動、舊版 migration、備份、還原、回退。依實際測試證據追蹤 |
| T09 文件／封裝 G4 | CANDIDATE | 已產出和校驗 2.4 部署包，映像與資料移轉程序見升級文件 |
| T10 審查 | DRAFT | PR #3；不合併、不推 tag、不發布、不部署 |

## 後續關卡

三套件、乾淨上游匯入及整合處置已記錄於 UPSTREAM-DELTA.md。
依 TEST-RESULTS.md 查看 CI 測試結果，並以 UPGRADE-ROLLBACK.md
在隔離環境驗證真實設備、LDAP/OIDC、企業 TLS、OTLP 與目標端離線載入。
Issue #1 保留完整 Runtime 與第三方元件對外散布的審查。

## metadata 檢查入口

在可連網的建置端安裝固定 parser，或事先備妥同版套件的離線 wheelhouse：

```bash
python3 -m pip install -r scripts/requirements-release.txt
python3 scripts/tests/test-release-metadata.py
python3 scripts/release-metadata.py
python3 scripts/release-metadata.py --format json
```

JSON schema 版本為 1；輸出版本、來源 hash、image、DB pin、實際 checkout
commit 與其時間，不讀取部署 `.env`。其 commit 是執行入口的 checkout，
PR CI 中可能為 GitHub 合成的 merge commit，不能和分支 head 混用。
目前它是檢查／輸出入口，尚未宣稱所有消費端完成轉換。
timestamp 固定或 metadata 檢查通過，不等於 bit-for-bit 可重現 Build。

## 正式部署與回退界線

本分支不可作為已驗收的 2.4 部署來源。未完成 G1–G4 前維持既有版本。
後續正式切換須先保存同一時點的 DB、files、設定、APP_SECRET 及舊 image，
在隔離環境實證還原；不得只降 image 或盲目執行 migration down。
回退 RPO 是升級前備份時點，升級後新增資料的處置須另行決定。
既有 Hitachi 外部 Java/Export Tool 的來源與版本也須另存恢復證據。
