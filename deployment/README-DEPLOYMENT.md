# OpenStorMon 2.4.30-osm.1 容器化部署說明

候選版。升級前先讀 [升級、還原及回退](../docs/upgrade/2.4/UPGRADE-ROLLBACK.md)；在部署包內請開啟 `docs/UPGRADE-ROLLBACK.md`。
準備及驗證方式以該文件為準，先在隔離環境完成演練。

本版提供 Docker Engine 與 Docker Compose 的離線部署方式；不包含 Kubernetes
manifest、Helm Chart 或 Operator。

## 固定版本與授權邊界

| 元件 | 映像 | 用途與授權 |
| --- | --- | --- |
| OpenStorMon | `openstormon:2.4.30-osm.1` | Web、API、資料收集；XorMon 衍生程式碼依 GPL-3.0-or-later |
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
預設 `1001:1001`。上游 entrypoint 用這組身分啟動新版 process manager；
`install.sh` 會準備 `files/` 與 `ssh-keys/` 的擁有者。`verify.sh` 會核對實際程序身分。
自訂 UID/GID 需在相同掛載方式的測試環境先驗證。

## 候選版部署檔與離線映像

試用、保存正式成品及日後重建主機的流程，見[升級、還原及回退手冊](../docs/upgrade/2.4/UPGRADE-ROLLBACK.md#試用正式成品與日後重建)。

CI 產出部署包、來源 metadata、SHA256SUMS 與映像 SBOM。
部署包內含 Compose、環境範本、安裝、驗證、備份及還原腳本。
映像請依升級與回退文件從對應候選 commit 建置、匯出並校驗。
正式的舊版安裝包仍可從 v2.3.21-osm.1 prerelease 取得。

```bash
sha256sum -c --strict SHA256SUMS
docker load -i openstormon-2.4.30-osm.1-linux-amd64.tar.gz
docker load -i timescaledb-2.29.2-pg16-linux-amd64.tar.gz
```

## 安裝

```bash
sudo mkdir -p /opt/openstormon
sudo tar -xzf openstormon-deployment-2.4.30-osm.1.tar.gz \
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
sudo OPENSTORMON_VERIFY_URL=https://monitor.example.internal:8443/ ./verify.sh
```

管理介面為 `https://<主機位址>:8443/`。第一次登入後變更初始密碼。

## Hitachi VSP 採集方式

2.4.30 可在每台設備選擇 **Ops Center** 或 **Direct**。已部署相容的 Hitachi Ops Center Analyzer 時，可走 REST API 取得效能及組態，OpenStorMon 容器不需掛載 Java、Export Tool 或 CCI。繼續用 **Direct** 時，效能採集仍依賴 Export Tool／Export Tool 2；其中的 REST API 或 Configuration Manager 選項用於組態採集。請先看 [Hitachi VSP 採集方式（中英對照）](HITACHI-VSP.md)。基本 Compose 不含 Hitachi 工具掛載。

### Direct：外部 Java 與 Export Tool

部分 Hitachi VSP 型號的效能資料收集需要 **Hitachi Export Tool／Export Tool 2** 與相容的 **Java Runtime**。這是可選的設備接入步驟；不監控這類設備時不必安裝 Java。依 [XorMon Hitachi VSP 監控說明](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php)，先確認型號、Firmware／Microcode、Export Tool 版本、效能監控授權與必要的設備權限。舊設備可能需 Java 8，部分新設備需 Java 11；**不可用單一 Java 版本套用所有設備**。

以下是 OpenStorMon Docker Compose **選用的外部掛載方式**：保持正式發行的應用 Image 不變，由部署者管理 Java 和 Export Tool。這不是 [XorMon 官方 Java in Docker 文件](https://xormon.com/install-java-in-docker.php)所示的「重建含 Java 的 Image」流程，掛載後的實際收集能力仍需就各設備驗證。

在部署主機的 `/opt/openstormon` 下自行建立下列**範例**目錄（不包含於 Release，也不要將第三方工具或 Runtime 提交到原始碼庫）：

```text
hitachi/
├── java/
│   └── jre8/                   # 範例：完整、相容的 Linux amd64 Java 8 Runtime
└── export-tools/
    └── 83-01-28/               # 範例：依設備 Microcode 命名
        ├── runUnix.sh
        └── lib/
```

取得設備廠商提供、與韌體相容的 Export Tool／Export Tool 2，按實際工具內容放到不同版本目錄；Java 請保留**完整 Runtime**（不只是 `bin/java`），確認其 Linux 架構、原生函式庫、執行權限及符號連結在容器內均可使用。來源、版本、授權與檔案校驗值應另外保存。安裝檔需允許容器內的執行使用者（預設 UID/GID `1001:1001`）讀取與進入；Export Tool 若需在其目錄寫入日誌／暫存檔，也須給予最小必要寫入權限。

在**實際部署副本**的 `compose.yml`，於既有 `openstormon.volumes` **保留原兩行並增加**以下掛載（依所選 Java 版本修改路徑）：

```yaml
services:
  openstormon:
    volumes:
      - ./files:/app/server-nest/files
      - ./ssh-keys:/home/xormon/.ssh
      - ./hitachi/java/jre8:/opt/hitachi/java/jre8:ro
      - ./hitachi/export-tools:/opt/hds
```

以上僅展示該服務的 `volumes` 區塊，**不要用整段覆蓋正式的 `compose.yml`**。Java 以唯讀方式掛載；Export Tool 因部分版本可能在工具目錄產生輸出，範例未強制唯讀，請限制主機目錄可寫對象並依工具實際行為調整。若需同時使用不同 Java 版本，可再為另一完整 Runtime 增加一筆掛載，個別設備選擇相容路徑。部署時先確認相對路徑均存在且不是被 Docker 自動建立的空目錄。

目前 `install.sh`、`verify.sh` 均明確使用 `-f compose.yml`，**不會自動載入另外建立的 `compose.override.yml`**。編輯部署副本後，於 `/opt/openstormon` 執行：

```bash
docker compose --env-file .env -f compose.yml config --quiet
docker compose --env-file .env -f compose.yml up -d --no-build --force-recreate openstormon
docker compose --env-file .env -f compose.yml exec -T openstormon /opt/hitachi/java/jre8/bin/java -version
docker compose --env-file .env -f compose.yml exec -T openstormon test -r /opt/hds/83-01-28/runUnix.sh
```

將範例 Microcode 與 Java 目錄替換為實際版本；若 `java -version` 失敗，先檢查執行權限、Runtime 完整性、架構及系統函式庫，不應直接推定是設備問題。依原廠 [Hitachi Export Tool 故障排除](https://xormon.com/Hitachi-CCI-Export-Tool_troubleshooting.php)，可在 XorMon 相容的管理畫面使用 `Settings → Device → Storage → Advanced` 設定個別設備的 `java_path_export_tool`，例如 `/opt/hitachi/java/jre8/bin`；如有多版本設備，優先使用個別設備設定，不任意更換整套應用的 Java。也須核對設備設定中 Export Tool 所在目錄，例如 `/opt/hds/83-01-28`。

最後使用設備連線測試確認 Java／Export Tool 能啟動、設備權限及必要連線有效，再觀察效能資料的**最新收集時間**與持續更新情形；僅有容器健康或 `config --quiet` 通過不能代表 Hitachi 已完成驗證。避免在 Shell 指令、日誌或問題單中暴露設備密碼。日後更換版本、停止採集與還原說明見 [維運手冊](../docs/OPERATIONS-RUNBOOK.md)。

## 驗收清單

1. License／About 頁面顯示 `OpenStorMon` 與 `2.4.30-osm.1`。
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
docker compose --env-file .env -f compose.yml stop openstormon
./backup.sh
docker compose --env-file .env -f compose.yml start openstormon
```

`backup.sh` 會建立 PostgreSQL custom-format dump、`files/` 壓縮檔、部署環境檔與
SHA-256。GitHub Release 是安裝媒體的第二份備份，不是執行中資料庫的備份位置；
資料備份仍須進既有企業備份平台並定期做還原演練。

## 還原與應用版本升級

依升級與回退文件操作。還原使用新目錄和新 Compose project，資料庫、files 與
環境設定必須配對。現有資料目錄不執行覆蓋式還原。

## TimescaleDB 升級原則

只要新版 OpenStorMon／上游 XorMon 仍要求 PostgreSQL 16，應優先保留已驗證的
TimescaleDB 2.29.2。只有官方相容性、安全修補或明確功能需求要求時，才在獨立變更
中升級 TimescaleDB。不要在同一次維護同時更換 OpenStorMon、PostgreSQL major 與
TimescaleDB extension；若 migration 不可逆，回復必須同時還原資料庫與 `files/`。
