# 2.4.30 執行計畫與關卡

更新日期：2026-11-23（Asia/Taipei）。目標：`2.4.30-osm.1`；
目前產品仍為 `2.3.21-osm.1`。此文件延續原 2026-09-22 計畫，
不將當時未發布的結論當成今日狀態。

| 任務 | 狀態 | 本分支結果／剩餘工作 |
| --- | --- | --- |
| T00 基線 | PASS | 已核對最新 main、原上游及 111 檔客製變更；保留後續 Hitachi 文件 |
| T01 .env 安全 | PASS | 共用隔離 Compose 檢查；四種原檔／成功失敗情境通過 CI |
| T02 metadata | PARTIAL | 新增 YAML parser 固定版本、跨 package/lock/Compose/workflow 檢查及 JSON 入口；尚未將全部 Build/部署消費端改成單一入口 |
| T03 備份還原 | NOT_RUN | 原計畫的可攜 checksum、備份一致性、Timescale restore、實際 DB extension 與運行中 image 驗證仍待實作 |
| T04 驗證與發布分離 | PARTIAL | 新增唯讀上游稽核；完整 image 驗證／不可變發布尚待完成；既有 release workflow 未改動 |
| T05 正式來源 G1 | BLOCKED | 正式公開套件列表與兩項官方 SHA-256 已取得；下載位元組、內部版本、完整性及授權仍須全部核實 |
| T06 移植 | NOT_RUN | G1 未通過，不進行三方合併／版本更新 |
| T07 建置 G2 | NOT_RUN | 不組合不同版 source/runtime，不產出宣稱為 2.4 的映像 |
| T08 升級與回退 G3 | NOT_RUN | 新裝、舊資料、migration、登入/ACL、採集、OTel、離線及回復尚未執行 |
| T09 文件／封裝 G4 | PARTIAL | 本階段已新增調查、基線、狀態及測試紀錄；尚未產出 2.4 部署包 |
| T10 審查 | DRAFT | PR #3；不合併、不推 tag、不發布、不部署 |

## 狀態解讀

`BLOCKED_UPSTREAM_RELEASE` 的「尚未公開」子條件已有新證據；
不能繼續說 2.4.30 尚未發布。G1 其他條件仍未通過，
目前應記錄具體的來源取得／驗證阻塞，不能把網路錯誤推論為原始碼缺漏。

GitHub Actions 的既有前後端 Build 是 **2.3.21 準備分支**的驗證，
並非 2.4.30 Build。唯讀 archive 稽核即使成功，也不等於 G1 全數通過。

## 接續順序

1. 取得官方三套件，將實際位元組與獨立取得的官方 checksum 比對。
2. 讀取 archive inventory、內部版本、Build Scripts、相依／第三方聲明，
   確認 source 足以重建需使用的元件。檔名不同只列疑點，不逕稱缺漏。
3. 完成 UPSTREAM-DELTA.md 三方比較與 GPL／OTel／vendor runtime 判讀。
4. 完成 T02–T04 的剩餘項，再於 G1 通過後建立乾淨上游匯入物件，
   在升級分支逐檔移植。上游 branch/tag 仍保留人工控制。
5. 依原測試矩陣完成 G2–G4；真實設備與公司 UAT 另外列狀態。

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
