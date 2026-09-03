# OpenStorMon 2.3.21-osm.1 容器化部署說明

本版提供 Docker Engine 與 Docker Compose 的離線部署方式；不包含 Kubernetes
manifest、Helm Chart 或 Operator。

## 固定版本與授權邊界

| 元件 | 映像 | 用途與授權 |
| --- | --- | --- |
| OpenStorMon | `openstormon:2.3.21-osm.1` | Web、API、資料收集；XorMon 衍生程式碼依 GPL-3.0-or-later |
| TimescaleDB | `timescale/timescaledb:2.29.2-pg16` | 獨立第三方映像；維持原名稱、著作權與授權 |
| PostgreSQL | 16 | TimescaleDB 映像內的資料庫主版本 |

XorMon 官方 Docker 文件指定 `timescale/timescaledb:latest-pg16`，並要求
Timescale community feature set。本部署固定同一 PostgreSQL 16 系列中已驗證的
`2.29.2-pg16`，避免 `latest` 在重建時漂移；不使用 PostgreSQL 17 或 `-oss` 映像。

## 主機與目錄

測試起始規格建議為 4 vCPU、16 GiB RAM、100 GiB 可用磁碟。正式容量須依設備數、
採集頻率、保存期與報表負載估算。

```text
/opt/openstormon/
├── compose.yml
├── .env
├── data/       # TimescaleDB 資料
├── files/      # OpenStorMon 持久化檔案
├── ssh-keys/   # 選用設備金鑰
└── backups/    # 邏輯備份
```

| Port | 用途 |
| ---: | --- |
| 8443/TCP | HTTPS 管理介面與 API |
| 8162/TCP | Agent／Collector |
| 5432/TCP | 僅 Compose 內部網路，不發布到主機 |

`DB_DATABASE=xormon`、`XORMON_UID=1001`、`XORMON_GID=1001` 及
`/home/xormon/.ssh` 是繼承自上游執行環境的相容性識別，不是遺漏的品牌名稱。
UID/GID 依照[上游 Docker SSH-key 文件](https://xormon.com/docker-ssh-key.php)固定為
`1001:1001`；OpenStorMon 映像已預先建立相同 owner 的 runtime home、PM2 與 SSH
目錄。`install.sh` 會用同一組 ID 設定 `files/` 與 `ssh-keys/` 的擁有者。未重新
驗證新版上游 runtime 前不要任意修改，否則可能破壞檔案權限或升級相容性。

## Release 檔案

私人 GitHub Release 應包含：

- `openstormon-2.3.21-osm.1-linux-amd64.tar.gz`
- `timescaledb-2.29.2-pg16-linux-amd64.tar.xz`
- `openstormon-deployment-2.3.21-osm.1.tar.gz`
- `openstormon-source-2.3.21-osm.1.tar.gz`
- 兩個映像的 SPDX SBOM 與 provenance JSON
- `VERIFICATION-REPORT.md`
- `SHA256SUMS`

每次下載後先執行：

```bash
sha256sum -c SHA256SUMS
```

`SHA256SUMS` 由 Release 工作流程針對當次實際產物產生，不在原始碼內保存過期值。

## 離線載入

```bash
docker load -i openstormon-2.3.21-osm.1-linux-amd64.tar.gz
docker load -i timescaledb-2.29.2-pg16-linux-amd64.tar.xz
docker image inspect openstormon:2.3.21-osm.1
docker image inspect timescale/timescaledb:2.29.2-pg16
```

Docker 可直接載入 XZ 壓縮映像，不必先解壓。

## 安裝

```bash
sudo mkdir -p /opt/openstormon
sudo tar -xzf openstormon-deployment-2.3.21-osm.1.tar.gz \
  -C /opt/openstormon --strip-components=1
cd /opt/openstormon
sudo cp .env.example .env
sudo chmod 600 .env
openssl rand -hex 32
openssl rand -hex 32
```

將兩組不同亂數分別填入：

```ini
DB_PASSWORD=<第一組亂數>
APP_SECRET=<第二組亂數>
```

確認下列固定值不變：

```ini
DB_DATABASE=xormon
OPENSTORMON_DISTRIBUTION=independent
```

啟動：

```bash
sudo chmod +x install.sh verify.sh backup.sh
sudo ./install.sh
sudo ./verify.sh
```

管理介面為 `https://<主機位址>:8443/`。第一次登入後變更初始密碼。

## 驗收清單

1. License／About 頁面顯示 `OpenStorMon` 與 `2.3.21-osm.1`。
2. 顯示無官方 Xorux 支援，且沒有冒充官方發行版的字樣。
3. TimescaleDB 為 2.29.2、PostgreSQL major 為 16、license GUC 為 `timescale`。
4. 登入、設備加入、採集、告警、匯出、報表、Topology 與需要的 API 正常。
5. 缺少、無效及逾期 API Key 仍回覆 HTTP 401。
6. 未具 ACL 的帳號無法取得未授權資料。
7. 日誌沒有非預期的 HTTP 402 或 `Invalid license`。

在實際企業設備、ACL 與 API 情境完成以前，Release 維持 prerelease 狀態。

## 日常操作

```bash
docker compose --env-file .env -f compose.yml ps
docker compose --env-file .env -f compose.yml logs -f openstormon
docker compose --env-file .env -f compose.yml restart openstormon
./backup.sh
```

`backup.sh` 會建立 PostgreSQL custom-format dump、`files/` 壓縮檔、部署環境檔與
SHA-256。GitHub Release 是安裝媒體的第二份備份，不是執行中資料庫的備份位置；
資料備份仍須進既有企業備份平台並定期做還原演練。

## 還原

1. 停止 OpenStorMon 應用容器，保留 TimescaleDB 執行。
2. 驗證備份目錄內的 `SHA256SUMS`。
3. 以 `pg_restore --clean --if-exists` 還原 `openstormon-db.dump`。
4. 還原 `openstormon-files.tar.gz` 至 `files/` 並確認 UID/GID 權限。
5. 啟動 OpenStorMon，執行 `verify.sh` 與功能驗收。

## 應用版本升級

1. 執行 `backup.sh`，保留舊應用映像、部署檔與可還原的資料備份。
2. 將新版官方 source 匯入獨立 `upstream-vX.Y.Z` tag。
3. 在 upgrade 分支重新移植 OpenStorMon 修改；不可假設舊 patch 必然適用。
4. 重新跑 policy test、後端／前端 build、映像驗證與 Compose smoke test。
5. 匯入新 OpenStorMon 映像並只修改應用 image tag，再重建應用容器。
6. 驗證 migration、登入、功能、API Key、ACL 與裝置數。

## TimescaleDB 升級原則

只要新版 OpenStorMon／上游 XorMon 仍要求 PostgreSQL 16，應優先保留已驗證的
TimescaleDB 2.29.2。只有官方相容性、安全修補或明確功能需求要求時，才在獨立變更
中升級 TimescaleDB。不要在同一次維護同時更換 OpenStorMon、PostgreSQL major 與
TimescaleDB extension；若 migration 不可逆，回復必須同時還原資料庫與 `files/`。
