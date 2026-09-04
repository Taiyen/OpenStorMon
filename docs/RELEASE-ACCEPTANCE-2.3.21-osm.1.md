# OpenStorMon 2.3.21-osm.1 Release 驗證紀錄

## 結論

`OpenStorMon 2.3.21-osm.1` 的發行工程已成功完成。2026-09-04（Asia/Taipei）
GitHub Actions 完成 CI 與 release workflow，建立不可混淆的版本 tag、private
prerelease、離線映像與驗證附件。

本結論代表「可下載、可驗證、可載入、可用既定 Compose 啟動的 Release 已產生」，
不代表公司正式生產驗收已完成。版本仍為 prerelease，直到
[企業環境驗收清單](ENTERPRISE-ACCEPTANCE-CHECKLIST.md)完成並經權責人員核准。

## 發行識別

| 項目 | 值 |
| --- | --- |
| OpenStorMon 版本 | `2.3.21-osm.1` |
| 上游基準 | XorMon 2.3.21 |
| Release commit | `2f83c0e84923ff40f75d24f6f9ecff3033805871` |
| Tag | `v2.3.21-osm.1` |
| CI | [ci #8](https://github.com/Taiyen/OpenStorMon/actions/runs/33820434048)，成功，2026-09-04 08:16:15 |
| Release workflow | [release #8](https://github.com/Taiyen/OpenStorMon/actions/runs/33820434028)，成功，2026-09-04 08:32:01 |
| Release | [OpenStorMon 2.3.21-osm.1](https://github.com/Taiyen/OpenStorMon/releases/tag/v2.3.21-osm.1)，private prerelease |

以上連結需要具備本私有儲存庫的 GitHub 權限。

## 已通過的自動化關卡

| 類別 | 驗證內容 | 結果 |
| --- | --- | --- |
| 原始碼 | Policy 單元測試、後端 NestJS build、前端 Vite build | 通過 |
| 編譯產物 | OpenStorMon policy、UI identity、執行期必要 template | 通過 |
| 上游 runtime | 官方 XorMon 2.3.21 runtime SHA-512 | 通過 |
| OpenStorMon 映像 | 組裝、OCI/Docker archive 結構與設定檢查、Docker 載入 | 通過 |
| TimescaleDB 映像 | 固定 tag、index digest、linux/amd64 manifest、Docker 載入 | 通過 |
| 整合啟動 | 實際使用交付的 Compose 啟動 OpenStorMon 與 TimescaleDB | 通過 |
| 資料庫 | PostgreSQL 16、TimescaleDB 2.29.2、`timescale` feature set | 通過 |
| 應用端點 | `OPENSTORMON_DISTRIBUTION=independent` 與 HTTPS smoke test | 通過 |
| 供應鏈紀錄 | SPDX SBOM、provenance、第三方授權清單、SHA-256 | 通過 |
| 發布 | 建立 tag 與 private prerelease，附件齊全 | 通過 |

## Release 附件

- `openstormon-2.3.21-osm.1-linux-amd64.tar.gz`
- `openstormon-2.3.21-osm.1-linux-amd64.spdx.json`
- `openstormon-2.3.21-osm.1-provenance.json`
- `openstormon-deployment-2.3.21-osm.1.tar.gz`
- `openstormon-source-2.3.21-osm.1.tar.gz`
- `openstormon-third-party-licenses-2.3.21-osm.1.txt`
- `timescaledb-2.29.2-pg16-linux-amd64.tar.xz`
- `timescaledb-2.29.2-pg16-linux-amd64.spdx.json`
- `timescaledb-2.29.2-pg16-provenance.json`
- `SHA256SUMS`
- `VERIFICATION-REPORT.md`

部署時應下載同一 Release 的全部附件，並在外網交付端與內網接收端各執行一次：

```bash
sha256sum -c SHA256SUMS
```

## 尚未由 Release workflow 證明的事項

下列項目需要真實公司環境、公司帳號、設備及既有維運系統，不能由 GitHub Actions
取代：

- 使用公司核准的身分與初始密碼流程登入；
- 連線代表性的 Storage、SAN、Server、Database 或其他實際設備並持續收集資料；
- 驗證管理者、唯讀者、群組、ACL 與 API Key 的隔離；
- 驗證告警送達、報表、匯出、Topology、CMDB 與 Change Tracker；
- 接入正式 TLS、DNS、反向代理、監控、日誌、備份及變更流程；
- 執行可還原的資料庫與 `files/` 備份演練；
- 依實際設備數、採集頻率、保存期及報表負載完成容量與效能驗收。

## Release 成功的判定層級

| 層級 | 本版本狀態 |
| --- | --- |
| 原始碼可建置、測試通過 | 已完成 |
| 安裝媒體可重現、完整性可驗證 | 已完成 |
| 容器可載入、Compose 可啟動、基礎服務健康 | 已完成 |
| 公司目標環境功能／資安／維運驗收 | 待完成 |
| 正式生產版本核准 | 尚未核准，維持 prerelease |

## 可追溯性原則

本文件是 Release 發布後的驗證紀錄，因此不屬於原始
`v2.3.21-osm.1` source archive。不得移動或重寫既有 tag；後續若修改執行碼、
部署包或希望把本文件納入 Release，應遞增版本並重新執行完整 release workflow。
