# OpenStorMon 維運手冊

本手冊的映像及一般維運範例以 OpenStorMon `2.3.21-osm.1` 為基準。2.4.30 的安裝與回退請查閱 [候選版手冊](upgrade/2.4/UPGRADE-ROLLBACK.md)，Hitachi 接入請查閱 [採集方式](../deployment/HITACHI-VSP.md)。安裝前置與完整
離線匯入步驟見 [`deployment/README-DEPLOYMENT.md`](../deployment/README-DEPLOYMENT.md)。

## 1. 固定基準

| 項目 | 值 |
| --- | --- |
| 部署目錄 | `/opt/openstormon` |
| 應用映像 | `openstormon:2.3.21-osm.1` |
| 資料庫映像 | `timescale/timescaledb:2.29.2-pg16` |
| PostgreSQL | 16 |
| HTTPS | `8443/TCP`，可由 `.env` 的 `APP_PORT` 調整 |
| Agent／Collector | `8162/TCP` |
| 資料庫 | Compose 內部 `5432/TCP`，不得發布至主機外部 |
| 持久資料 | `data/`、`files/`、`ssh-keys/` |
| 備份暫存 | `backups/`，完成後仍須送往公司備份平台 |

以下命令除非另有說明，均在 `/opt/openstormon` 執行：

```bash
cd /opt/openstormon
```

## 2. 日常健康檢查

### 每日或由監控持續執行

```bash
docker compose --env-file .env -f compose.yml ps
docker compose --env-file .env -f compose.yml logs --since 24h openstormon
docker compose --env-file .env -f compose.yml logs --since 24h timescaledb
df -h /opt/openstormon
```

應確認兩個容器為執行／健康狀態、HTTPS 可存取、沒有持續重啟、磁碟未逼近公司設定
門檻，並檢查最新資料時間。容器 healthy 只代表基礎服務可用，不代表所有設備仍在採集。

### 變更後或每週基礎驗證

```bash
sudo ./verify.sh
```

`verify.sh` 會驗證 Compose、映像 selector、PostgreSQL 16、TimescaleDB 2.29.2、
Timescale community feature set 與本機 HTTPS。

## 3. 安全啟停

```bash
# 重新啟動應用，不動資料庫
docker compose --env-file .env -f compose.yml restart openstormon

# 停止整套服務
docker compose --env-file .env -f compose.yml stop

# 啟動既有服務，不重新 build 或 pull
docker compose --env-file .env -f compose.yml up -d --no-build
```

不要使用會刪除 volume 或資料的參數。此部署使用 bind mount；任何清理 `data/` 或
`files/` 的動作都可能造成不可回復的資料遺失，必須先有已驗證備份與核准變更單。

## 4. 備份

```bash
sudo ./backup.sh
```

每次備份會在 `backups/<時間戳>/` 建立：

- `openstormon-db.dump`：PostgreSQL custom-format dump；
- `openstormon-files.tar.gz`：應用持久檔案；
- `environment.env`：部署設定，包含密碼，必須視為機密；
- `SHA256SUMS`：該次備份的完整性記錄。

完成後應立即將備份加密送入公司備份平台，限制 `environment.env` 的讀取權限，並依
政策設定異地保存、RPO、RTO 與保存期。GitHub Release 只保存安裝媒體，不保存公司
執行中資料。

## 5. 還原演練與正式還原

下列為 2.3.21 的既有還原流程；2.4 升級回退請依 [新目錄還原流程](upgrade/2.4/UPGRADE-ROLLBACK.md)。先在隔離測試環境演練。正式還原屬可能覆寫資料的操作，執行前必須確認正確的備份
時間戳、變更核准、目前資料的保全方式及回復點。

1. 驗證備份：

   ```bash
   cd /opt/openstormon/backups/<時間戳>
   sha256sum -c SHA256SUMS
   cd /opt/openstormon
   ```

2. 停止應用，保留資料庫：

   ```bash
   docker compose --env-file .env -f compose.yml stop openstormon
   ```

3. 另行保全現有 `files/` 後，還原已核准的檔案備份並修正 owner：

   ```bash
   tar -xzf backups/<時間戳>/openstormon-files.tar.gz -C files
   chown -R 1001:1001 files
   ```

4. 還原資料庫：

   ```bash
   set -a
   source ./.env
   set +a
   docker compose --env-file .env -f compose.yml exec -T timescaledb \
     pg_restore -U "$DB_USERNAME" -d "$DB_DATABASE" --clean --if-exists \
     < backups/<時間戳>/openstormon-db.dump
   ```

5. 啟動並驗證：

   ```bash
   docker compose --env-file .env -f compose.yml up -d --no-build
   ./verify.sh
   ```

6. 使用實際帳號抽驗登入、ACL、設備最新資料、告警與報表。將結果與耗時記錄到還原
   演練證據，不以 `verify.sh` 成功取代功能驗收。

## 6. 應用升級

OpenStorMon 容器版本不要使用畫面中的 `Help > Upgrade`。升級應由維運人員透過固定
映像與 Compose 變更執行：

1. 閱讀新版本 Release Notes、SBOM、已知限制與 migration 說明。
2. 執行 `backup.sh`，完成備份外送及還原可用性確認。
3. 保留目前映像、`compose.yml`、`.env` 與部署包。
4. 下載同一新 Release 的附件，在外網端與內網端各驗證 SHA-256。
5. 使用 `docker load -i` 匯入新 OpenStorMon 映像。
6. 僅修改 `compose.yml` 的應用 image tag；不要在同次變更 PostgreSQL major 或
   TimescaleDB extension。
7. 先執行 `docker compose ... config --quiet`，再於維護窗口重建應用容器。
8. 執行 `verify.sh`，並驗證 migration、登入、設備採集、ACL、API Key、告警及報表。
9. 觀察期結束後才清理舊映像；清理前確認仍有可用的離線 Release 媒體。

## 7. 回復

若新版本未產生不可逆資料變更，可將 `compose.yml` 改回已保留的舊 image tag，重建
應用容器並驗證。若已執行不相容或不可逆 migration，單純換回映像不夠，必須同時
還原升級前的資料庫與 `files/`。

回復後保留下列證據：變更時間、原／新版本、錯誤、日誌、資料庫 migration 狀態、
採集缺口、回復點、驗證結果與後續問題單。

## 8. 故障處理

### 應用無法開啟

```bash
docker compose --env-file .env -f compose.yml ps
docker compose --env-file .env -f compose.yml logs --tail 300 openstormon
curl --insecure --fail --show-error "https://127.0.0.1:${APP_PORT:-8443}/"
```

依序區分：容器未啟動、資料庫未健康、port 衝突、TLS／反向代理、應用錯誤或主機資源
不足。`--insecure` 只用於主機本機診斷，不代表正式 TLS 驗收通過。

### 資料庫不健康

```bash
docker compose --env-file .env -f compose.yml logs --tail 300 timescaledb
docker compose --env-file .env -f compose.yml exec -T timescaledb \
  pg_isready -U "$DB_USERNAME" -d postgres
```

先檢查磁碟、權限、OOM、非正常關機與資料庫日誌。未完成備份與影響評估前，不要刪除
`data/`、重新初始化資料庫或執行來源不明的修復指令。

### 設備停止採集

1. 判斷是單一設備、同類 collector 或全部設備。
2. 核對設備管理網路、DNS、時間、認證到期與帳號鎖定。
3. 對照最後成功採集時間與應用日誌。
4. 避免立刻提高設備帳號權限；先找出缺少的確切權限或連線條件。
5. 修復後確認歷史缺口、告警恢復及 Dashboard 最新時間。

### Hitachi VSP 的 Ops Center 與 Direct 採集

2.4.30 的 **Ops Center** 採集異常時，先檢查 Common Services 登入、Analyzer 是否有新資料、Configuration Manager 的設備 ID 與權限。既有 **Direct** 設備則使用下列 Java／Export Tool 排查步驟。切換前保存原設備設定與工具，切換後在同一設備確認歷史資料及新資料。[中英對照操作說明](../deployment/HITACHI-VSP.md)

#### Direct：Export Tool／Java 採集故障與版本維護

此項為選用設備接入方式，操作與掛載範例見 [部署文件的 Hitachi VSP 章節](../deployment/README-DEPLOYMENT.md#direct外部-java-與-export-tool)。

1. **設備韌體變更或新增設備**：記錄機型、Microcode、Export Tool／Export Tool 2 與 Java 版本，先取得相容工具、保留舊版本目錄與可回復設定；不可假定新 Export Tool 向下相容。確認效能監控授權、必要設備角色與網路連線。
2. **Runtime 無法執行**：使用 `docker compose --env-file .env -f compose.yml exec -T openstormon /opt/hitachi/java/jre8/bin/java -version`（依實際路徑調整）；核對 Java 架構、完整目錄、符號連結、相依函式庫及權限。遇 `UnsupportedClassVersionError`，先比對設備／Export Tool 的 Java 要求，不直接改用最新版 Java。
3. **Export Tool 無法啟動或沒有新資料**：檢查 `compose.yml` 中掛載是否生效、`/opt/hds/<microcode>` 內是否含完整工具、執行使用者能否讀取／寫入必要檔案，以及個別設備設定的 `java_path_export_tool`。執行產品設備連線測試，區分 Java、工具版本、效能授權、存取權限、網路及取樣設定；修正後觀察最新採集時間，而非僅檢查容器為 Running。
4. **回復／異地還原**：還原已知可用的 `compose.yml` 與個別設備設定，重新備妥對應的 Java 與 Export Tool 目錄，確認來源、檔案校驗值、權限及採集能力。既有 `backup.sh` 只包含資料庫、`files/` 及環境設定，**不備份外部 `hitachi/` 工具目錄**；依部署者的軟體媒體／備份程序另行保管，不應認為資料庫還原就代表 Hitachi 收集已恢復。

如需參考原廠操作資訊，請見 [XorMon Hitachi 監控](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php)與 [Export Tool 故障排除](https://xormon.com/Hitachi-CCI-Export-Tool_troubleshooting.php)。

## 9. 監控與紀錄

至少監控容器狀態、HTTPS、資料庫健康、CPU、RAM、磁碟、資料成長、備份結果與設備
資料新鮮度。所有變更、備份還原、失敗升級、權限調整與安全事件都應進入公司既有的
ITSM／稽核流程，並避免在日誌或問題單中暴露 `.env`、密碼、私鑰與 API Key。
