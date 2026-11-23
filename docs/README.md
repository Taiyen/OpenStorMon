# OpenStorMon 文件索引

[English](README.en.md) · [完整中英文件索引](DOCUMENTATION-LANGUAGES.md)

本目錄提供 OpenStorMon `2.3.21-osm.1` 的發行、公司內部離線部署、驗收、
使用與維運文件。OpenStorMon 是以 XorMon 2.3.21 為基礎的獨立維護修改版本，
並非 XorMon／Xorux 官方發行版，也不包含官方支援。

## 目前狀態

`v2.3.21-osm.1` 已通過 GitHub Actions 的完整 release workflow，成功建立 tag、
private prerelease 與所有預定附件。這表示「發行工程與自動化技術驗證成功」；
在公司目標環境完成設備收集、權限、備份還原與容量驗收前，仍不等同正式生產驗收，
所以版本維持 prerelease。

## 閱讀順序

| 文件 | 適用對象 | 用途 |
| --- | --- | --- |
| [Release 驗證紀錄](RELEASE-ACCEPTANCE-2.3.21-osm.1.md) | 維護者、稽核人員 | 說明本次 Release 通過哪些關卡，以及尚未涵蓋的驗收範圍 |
| [部署說明](../deployment/README-DEPLOYMENT.md) | 系統管理員 | 下載、完整性驗證、離線匯入、安裝與基礎驗證 |
| [Hitachi VSP 採集方式](../deployment/HITACHI-VSP.md) | 系統管理員、儲存設備維運人員 | 依設備選擇 2.4 的 Ops Center 或 Direct 採集 |
| [企業環境驗收清單](ENTERPRISE-ACCEPTANCE-CHECKLIST.md) | 專案負責人、Infra、使用單位 | 在目標公司環境記錄 UAT、資安、備份與容量驗收 |
| [使用說明](USER-GUIDE.md) | 管理者、一般使用者 | 登入、加入設備、查看資料、告警、報表、API 與權限操作 |
| [維運手冊](OPERATIONS-RUNBOOK.md) | 平台維運人員 | 日常檢查、備份、還原、升級、回復與故障處理 |

## 建議交付方式

1. 從同一個 private GitHub Release 下載兩個映像、部署包、SBOM、provenance、
   `VERIFICATION-REPORT.md` 與 `SHA256SUMS`。
2. 在可連網的交付端先驗證 SHA-256，再透過公司核准的媒體或檔案交換流程傳入內網。
3. 內網端再次驗證 SHA-256，並依部署說明安裝。
4. 執行 `verify.sh` 後，再逐項完成企業環境驗收清單。
5. 驗收證據、備份與執行中資料不得存回 GitHub Release；應進入公司的變更、備份與
   稽核保存機制。

## 版本與文件一致性

已發布的 `v2.3.21-osm.1` tag 不應因補文件而移動。此目錄是該版本發布後補上的
操作與驗收紀錄；若未來要讓文件成為 Release source archive 的一部分，應以新版本號
建立新 tag 與 Release，不覆寫既有 tag。

## 2.4 升級工作

[執行計畫與狀態](upgrade/2.4/EXECUTION-PLAN.md)、[基線](upgrade/2.4/BASELINE.md)、
[上游差異](upgrade/2.4/UPSTREAM-DELTA.md)、[測試結果](upgrade/2.4/TEST-RESULTS.md)及
[工作紀錄](upgrade/2.4/WORKLOG.md)。另見 [2.4.30 候選版升級與回退](upgrade/2.4/UPGRADE-ROLLBACK.md)。
