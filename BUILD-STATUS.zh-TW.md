# 建置與驗證狀態

適用於 `OpenStorMon 2.3.21-osm.1`。2.4 另見[候選版測試結果](docs/upgrade/2.4/TEST-RESULTS.zh-TW.md)。

## 發行結果

2026-09-04 對 commit `2f83c0e84923ff40f75d24f6f9ecff3033805871` 的發行工程驗證成功。

- [CI #8](https://github.com/Taiyen/OpenStorMon/actions/runs/33820434048)於台灣時間 08:16:15 成功。
- [Release #8](https://github.com/Taiyen/OpenStorMon/actions/runs/33820434028)於台灣時間 08:32:01 成功。
- 已建立 `v2.3.21-osm.1` 標籤及附有全部必要附件的[私有預發行版](https://github.com/Taiyen/OpenStorMon/releases/tag/v2.3.21-osm.1)。

原始碼建置、自動化測試、發行媒體、映像載入、Compose 部署及基本健康檢查已通過。目標企業環境仍需驗收真實設備採集、ACL/API 隔離、備份還原、告警報表及容量。[發行驗證紀錄](docs/RELEASE-ACCEPTANCE-2.3.21-osm.1.md) · [企業環境驗收清單](docs/ENTERPRISE-ACCEPTANCE-CHECKLIST.md)

## 來源與本機驗證

2026-09-03 已驗證官方 XorMon 2.3.21 原始碼 SHA-512、原版 GNU GPLv3 `LICENSE` 和原始 XorMon／Xorux 聲明。OpenStorMon 策略 3 項單元測試、後端 TypeScript/NestJS 與前端 TypeScript/Vite 正式建置、編譯後策略和介面識別驗證均通過。Python 封裝工具可編譯，Shell 語法檢查通過，有 Compose 時可成功解讀設定。現行發行檔已移除舊內部建置識別。

固定建置時間為 `2026-09-02T00:00:00Z`（`SOURCE_DATE_EPOCH=1788307200`）。

## 發行流程驗證

1. 驗證官方 XorMon 2.3.21 Runtime 的 SHA-512。
2. 組裝並驗證 OpenStorMon Docker/OCI 封裝，在實際 Docker daemon 載入。
3. 取得固定的 Linux amd64 TimescaleDB 映像並驗證兩個上游 digest。
4. 使用交付的 Compose 啟動雙映像，驗證 PostgreSQL 16、TimescaleDB 2.29.2、`timescale` 功能集、OpenStorMon 選擇器和 HTTPS。
5. 產出 SPDX JSON SBOM、第三方聲明、映像檢查紀錄、校驗檔與流程報告。所有關卡通過後建立私有預發行版。

發行媒體以附件 `VERIFICATION-REPORT.md` 及 `SHA256SUMS` 為準。封裝大小及 SHA-256 也記錄於後者。

## 上游相依性稽核快照

2026-09-01 依未修改的 XorMon 2.3.21 npm lockfile 稽核正式相依套件。

| 元件 | 嚴重 | 高 | 中 | 低 | 總計 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 後端 | 1 | 20 | 8 | 1 | 30 |
| 前端 | 0 | 7 | 2 | 0 | 9 |

這是上游相依性查核結果。正式使用前仍需分析可觸發性、測試升級並完成風險接受。發行建置未執行自動 `npm audit fix`。

## 固定成品識別

| 元件 | 識別 |
| --- | --- |
| 官方 Runtime | SHA-512 `a6e46e14eaccdc9146b96d0f8186bd1be70973a6a61836fbd12dcc9342320f4b7d0833fcbac4f3a84e010ca736138bfb73b454f104f564fdf18a8229a3bcd169` |
| TimescaleDB index | `sha256:289d55704b1b3ee8263cd3805c6930f9cd54506835a8f19f9b85dad17d5c5a8a` |
| TimescaleDB linux/amd64 manifest | `sha256:343e54b05d0b039b5867cf054a6422d595f598af93b94507d61f9addd4815fef` |
