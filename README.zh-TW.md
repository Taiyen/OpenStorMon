# OpenStorMon

OpenStorMon 由 Taiyen H 獨立維護，以官方 XorMon 2.4.30 原始碼和執行環境為基礎。XorMon 與 Xorux 名稱用於上游署名、來源、相容性及歷史紀錄。官方支援服務由 Xorux 提供。

OpenStorMon 與衍生的 XorMon 原始碼以 GNU GPL 第 3 版或更新版本（`GPL-3.0-or-later`）散布，並保留著作權、作者與授權聲明。請見 [LICENSE](LICENSE)、[COPYRIGHT](COPYRIGHT)、[NOTICE](NOTICE) 及[修改紀錄](MODIFICATIONS.zh-TW.md)。

## 版本基準

| 元件 | 版本 |
| --- | --- |
| OpenStorMon 候選版 | `2.4.30-osm.1` |
| 上游原始碼與 Runtime | XorMon `2.4.30` |
| TimescaleDB 映像 | `2.29.2-pg16` |
| PostgreSQL | `16` |

TimescaleDB 是獨立的第三方映像，適用其原有名稱、著作權與授權條件。請見[第三方聲明](THIRD_PARTY_NOTICES.zh-TW.md)。

## 發行狀態

`v2.3.21-osm.1` 於 2026-09-04 通過 CI 與發行工作流程，以私有預發行版提供離線映像、部署包、原始碼、SBOM、來源紀錄與校驗檔。企業環境仍需完成設備採集、存取控制、備份還原、容量和維運驗收。請見[發行驗證紀錄](docs/RELEASE-ACCEPTANCE-2.3.21-osm.1.md)。

## 發行版策略

明確設定下列環境變數時才啟用 OpenStorMon 策略。未設定或使用其他值時，沿用 XorMon 的授權解析與 RSA 簽章驗證。

```text
OPENSTORMON_DISTRIBUTION=independent
```

## 建置

在可連網的 Linux amd64 主機使用 Docker BuildKit。Node 建置階段使用與 Runtime 相同的固定上游映像和 Node ABI。在 Git checkout 中執行：

```bash
python3 -m pip install -r scripts/requirements-release.txt
bash scripts/build-image.sh
bash scripts/package-deployment.sh release
```

候選工作流程在隔離 Runner 建置與驗證。映像搬移、TLS、升級及還原詳見[部署說明](deployment/README-DEPLOYMENT.md)。目前私有預發行版是 `v2.3.21-osm.1`。

## 部署與文件

本專案透過 Docker Compose 部署。[文件索引](docs/README.md)涵蓋離線部署、企業驗收、使用說明、維運及版本記錄，[中英索引](docs/DOCUMENTATION-LANGUAGES.md)可按語言與用途查找文件。既有 `v2.3.21-osm.1` 標籤維持原發行內容。

- [來源與映像](PROVENANCE.zh-TW.md)記錄實際上游檔案與校驗值。
- [修改紀錄](MODIFICATIONS.zh-TW.md)列出重要變更。
- [2.3 建置狀態](BUILD-STATUS.zh-TW.md)及 [2.4 測試結果](docs/upgrade/2.4/TEST-RESULTS.zh-TW.md)說明已驗證及待驗證項目。
- GitHub Releases 保存已發行的離線容器映像、SBOM 和校驗檔。

## 授權

XorMon 原始著作權與授權聲明適用於其對應程式碼。OpenStorMon 以 GNU GPL 第 3 版或更新版本散布。完整條款請閱讀 [LICENSE](LICENSE)。
