# OpenStorMon 2.4.30-osm.1 部署、升級與回退

這是 Linux amd64、Docker Compose、PostgreSQL 16 與 TimescaleDB 2.29.2 的候選版。
查閱同一份候選 commit 的 GitHub Actions 結果及 `release-metadata.json`。保留既有
2.3.21 套件與舊映像。工作資料、備份、密碼都留在作業環境。

## 取得部署材料

1. 在可連網的 Linux amd64 建置機 checkout 候選 commit，安裝 Docker BuildKit、
   Compose v2、Python 3 與固定版本的 metadata parser 依賴。
2. 執行 `python3 -m pip install -r scripts/requirements-release.txt`、
   `bash scripts/build-image.sh` 及 `bash scripts/package-deployment.sh release`。
   組裝映像時使用 UPSTREAM.yml 的官方 registry digest。Build 需要 npm 與映像的來源連線。
3. 取得並固定 TimescaleDB 映像，例如執行：

   ```sh
   docker pull --platform linux/amd64 timescale/timescaledb@sha256:343e54b05d0b039b5867cf054a6422d595f598af93b94507d61f9addd4815fef
   docker tag timescale/timescaledb@sha256:343e54b05d0b039b5867cf054a6422d595f598af93b94507d61f9addd4815fef timescale/timescaledb:2.29.2-pg16
   bash scripts/export-offline-image.sh release/openstormon-2.4.30-osm.1-linux-amd64.tar.gz
   docker save timescale/timescaledb:2.29.2-pg16 | gzip -n > release/timescaledb-2.29.2-pg16-linux-amd64.tar.gz
   (cd release && sha256sum openstormon-deployment-*.tar.gz openstormon-*-linux-amd64.tar.gz timescaledb-*-linux-amd64.tar.gz > SHA256SUMS)
   ```

4. 在來源端與目標端分別執行 `sha256sum -c --strict SHA256SUMS`，核對對應候選
   commit 及映像身分。依公司核准方式搬移後用 `docker load -i` 載入兩個映像。
5. 確認再散布的範圍及第三方義務。公司的隔離驗證與其他法人或對外散布需分開判斷。
   PR 不包含重新發布 upstream 容器的授權判定。完成高風險相依套件評估後再批准正式部署。

## 首次安裝

在新的本機資料目錄解開部署包，以部署機 GUI 所用網址配置 TLS。複製
`.env.example` 為權限 0600 的 `.env`，設定高強度且彼此不同的 DB 密碼、
`APP_SECRET`、監聽位址與 UID/GID。用具有目錄權限的帳號執行 `./install.sh`。
使用企業信任的 TLS 憑證呼叫 `OPENSTORMON_VERIFY_URL=https://監控主機:8443/ ./verify.sh`。
隔離測試的自簽憑證可用 `OPENSTORMON_VERIFY_INSECURE=1`。驗證登入、ACL、至少一組採集
及既有 Grafana 巡檢。OTLP/HTTP 僅在上游 entitlement 有效時配置到核准的 collector。
2.4.30 新增 tags，先檢查 metric 單位、標籤與基數。不要以公開 API access 推論 OTLP 授權。

## 從 2.3.21 升級

1. 先在複製的測試環境演練。記錄舊映像 ID、DB major 與 extension、容器路徑、
   網路、有效的服務帳號和設備取樣基線。準備獨立還原資料目錄。
2. 排定維護窗，停止 OpenStorMon 並保持 TimescaleDB 運作。用本版本的 `backup.sh`
   在舊部署目錄執行一致性備份，或依公司備份程序完成等價操作。
   核對 DB dump、`files` 和 `.env`。另行加密備份外掛 SSH key；原本使用 Hitachi Direct 時，
   保存 Java／Export Tool 與設定，供回退使用。把備份複製到另一個位置再驗證雜湊。
3. 保留原 `.env` 和相同 `APP_SECRET`。只更新部署檔與 OpenStorMon 映像，保留原
   PostgreSQL 及 TimescaleDB pin。啟動前確認 Compose 使用原本資料位置及正確 project。
   啟動新版讓應用執行原生 migration，再執行 `verify.sh`。
4. 驗證使用者登入／權限、設備認證解密、既有資料與告警、Grafana／API 整合。
   持續觀察兩個採集週期。migration、資料檢查或權限有異常即停止本次升級。
5. 使用 Hitachi VSP 時，先用原採集方式驗證升級，再依部署說明的 Hitachi 指引，
   用同一設備試切 Ops Center。Ops Center 必須有新效能及組態資料，原 Direct 掛載仍保留作回退。

## 還原及回退

1. 停止候選應用並保留失敗現場。選一個全新目錄，放入經驗證的 Compose 與
   `restore.sh`。如需回退，採用舊版 Compose 與舊映像，DB 使用備份當時版本。
2. 準備 Linux Docker、Python 3.12 以上與可調整檔案 ownership 的權限。執行
   `./restore.sh /安全路徑/備份目錄 openstormon-restore-change123`。
   腳本拒絕現有資料目錄與相同 project 的容器，只啟動 DB，使用 TimescaleDB
   pre/post restore，並還原備份當時的 `APP_SECRET`。操作須以原本 DB 備份與檔案配對。
3. 單獨還原 SSH key 及選用 Hitachi 工具，確認掛載、權限和版本。檢查資料與
   連接埠無衝突後，明確使用相同 project ID 啟動對應版 App。
   完成登入、資料解密、樣本與補採確認後才切回流量。
4. 回退的資料復原點是升級前備份時點。須保留其後的資料時，由維運人員先
   確認補採或匯出方式。只替換映像或將舊 App 指向已升級的 DB 無法完成回退。
