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

### 地端 GitLab 打包

在目標 GitLab 執行 **CI Lint** 後，從核准的受保護分支選擇 **Run pipeline**。
使用標籤 `openstormon-linux-amd64` 選派專用 Linux amd64 Shell Runner。主機需具備
Bash、Git、Node.js 24、支援 `venv` 的 Python、含 Buildx 與 Compose 的
Docker BuildKit，以及 GNU 基本工具。這個專案使用獨立的 Docker 執行環境，因為
工作會移除兩個部署映像標籤，再從匯出檔重新載入。Runner 與建置容器只允許連到
核准的內部端點，並在 Runner、Docker 及 Node 設定對應的 TLS 信任與依賴讀取權限。

| GitLab 專案變數 | 內部設定 |
| --- | --- |
| `OPENSTORMON_NAS_ROOT` | 已掛載的 NAS 根目錄，提供唯讀的 `dependencies/python/` 及可寫的 `releases/`。交付團隊需能讀取已完成目錄。 |
| `OPENSTORMON_OCI_MIRROR` | 內部 Registry 前綴，省略協定及尾端斜線。以原始 Repository 路徑匯入 `xorux/xormon-ng` 及 `timescale/timescaledb`，保留 [UPSTREAM.yml](UPSTREAM.yml) 指定的 digest。 |
| `OPENSTORMON_BUILDKIT_FRONTEND` | 內部 OCI Registry 中核准的 amd64 Dockerfile frontend，固定到 digest。 |
| `OPENSTORMON_NPM_REGISTRY` | 內部 HTTPS npm Registry，提供兩份 lockfile 對應 Linux amd64 的套件，保留原有 integrity 值。 |
| `OPENSTORMON_CANVAS_BINARY_HOST` | Canvas 原生預編譯檔的內部 HTTPS 根網址，沿用上游 `v<版本>/<檔名>` 路徑。選用符合建置映像 libc 的 Linux amd64 檔案。 |

依 [`scripts/requirements-release.txt`](scripts/requirements-release.txt) 將固定版本的
PyYAML wheel 放到 NAS。匯入時逐項記錄核准來源、版本及 SHA-256 或 OCI digest。
真實端點和認證資訊留在內部環境，並讓 Runner 能讀取鏡像而無需在建置網址中帶入憑證。
首次驗證使用空白 Docker 建置快取並封鎖對外連線。

工作從指定 commit 建置、製作部署包，重新載入兩個匯出映像後核對其 ID 與平台。
NAS 會以版本、完整 commit 及 Job ID 建立目錄，保存部署包、兩個映像、SHA-256
清單、來源資訊與驗證報告。GitLab 保存 NAS 路徑和小型紀錄。從 NAS 取回成品後，
在該目錄執行 `sha256sum --check --strict SHA256SUMS`。第一階段涵蓋手動打包與
映像重新載入。Compose 實際部署驗收及版本 tag 自動發布再另行接續。

## 部署與文件

本專案透過 Docker Compose 部署。[文件索引](docs/README.md)涵蓋離線部署、企業驗收、使用說明、維運及版本記錄，[中英索引](docs/DOCUMENTATION-LANGUAGES.md)可按語言與用途查找文件。既有 `v2.3.21-osm.1` 標籤維持原發行內容。

- [來源與映像](PROVENANCE.zh-TW.md)記錄實際上游檔案與校驗值。
- [修改紀錄](MODIFICATIONS.zh-TW.md)列出重要變更。
- [2.3 建置狀態](BUILD-STATUS.zh-TW.md)及 [2.4 測試結果](docs/upgrade/2.4/TEST-RESULTS.zh-TW.md)說明已驗證及待驗證項目。
- GitHub Releases 保存已發行的離線容器映像、SBOM 和校驗檔。

## 授權

XorMon 原始著作權與授權聲明適用於其對應程式碼。OpenStorMon 以 GNU GPL 第 3 版或更新版本散布。完整條款請閱讀 [LICENSE](LICENSE)。
