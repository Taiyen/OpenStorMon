# XorMon 2.4 上游差異與整合決策

核對日期：2026-11-23（台灣時間）。OpenStorMon 候選版整合完成。

## 公開版本與封裝

[官方發行紀錄](https://xormon.com/note240.php)列出 2.4.0、2.4.11、2.4.30。[SourceForge 的 2.40 目錄](https://sourceforge.net/projects/xormon/files/xormon-ng/2.40/)有 2.4.0（2026-10-14）及 2.4.11（2026-10-20）的原始碼和安裝檔，以及 2.4.30（2026-11-12）的三個封裝。核對時，SourceForge 最新下載與 Docker Hub 的 latest 均指向 2.4.30。Docker Hub 另有 Linux amd64 的 2.4.14，各發布管道的版本紀錄分別查核。

| 官方封裝 | 位元組 | 官方 SHA-256（已核對下載內容） | 查驗內容 |
| --- | ---: | --- | --- |
| `xormon-ng-2.4.30-source.tar.gz` | 45,193,427 | `5c52ef0a2124eff5801eca8fffffb14989b272dbf44e3baebc9d3f00fa1dac90` | 原始碼、版本、lockfiles、前端建置工具、Go modules、COPYRIGHT |
| `xormon-ng-2.4.30.tar.gz` | 253,677,293 | `1ea31a7b9cdc28520bca26f816c60b717f3db7d763dfcd8a6c557b474e2df500` | 主機安裝目錄、2.4.30 前後端、相依及 licenses.txt |
| `xormon-ng-docker-2.4.30.tar.gz` | 483,290,438 | `8f4f1297d5bf3df61c7df8db4a0926f5de54318af1d096d16a75c7d57e3848ad` | Linux amd64、33 層、`/startup.sh`、官方 registry config digest |

以上為發布者校驗值。實際下載使用 HTTP byte range 組合，再檢查完整大小與雜湊。Docker 封裝與 registry 映像的 config SHA-256 相同，為 `81095afd5486c0cb462944adf0665e6fbedcc5fecde2343b2189c972c1ff07fc`。`UPSTREAM.yml` 記錄獨立的 registry manifest digest `sha256:7b7a0960e5476fd5b01b049c78a5fc98e63056ab3798d88e2c2be32cac5589c5`。Runtime Node 為 24.22.3，原生模組 ABI 為 137。

## 整合關卡與查核過程

G1 除正式發布外，還需校驗值、內部版本、原始碼完整性、相容 Runtime 及授權。G2 建置與 G3 升級回退使用候選版實測。HTTP 限制與建置錯誤需各自追查。

[初始稽核 45044396864](https://github.com/Taiyen/OpenStorMon/actions/runs/45044396864)取得並核對原始碼 45,193,427 位元組：

- `server-nest/package.json` 的內部版本是 2.4.30、Node `>=24`。`ui-react/package.json` 的 `0.1.0` 是前端套件欄位，產品版本以實際發行為準。
- 根目錄 COPYRIGHT 保留 Xorux 署名及 GNU GPL 第 3 版或更新版本。
- 前端改用 `node scripts/build.js`。後端改用 `dist/process-manager/index.js` 和 `dist/process-manager/cli.js`，`start:runtime` 設 `XORMON_LOG_STDOUT=1`。
- 早期安裝檔傳輸在剩餘 248,482,114 位元組時中斷（curl 18），因此同一輪尚未檢查 Docker。之後改為獨立下載與建置，三個封裝最終均通過校驗。[測試結果](TEST-RESULTS.zh-TW.md)

## 三方差異與決策

比較乾淨 2.3.21、原始 main 和經核驗的 2.4.30。初始 [FORK-CHANGES.json](FORK-CHANGES.json)涵蓋 111 個衍生變更路徑。最終比較為衍生版獨有 60、上游獨有 4,924、可自動合併 34、文字衝突 17。整合 commit 的第二個 parent 是未改的上游匯入。[逐路徑比較](https://github.com/Taiyen/OpenStorMon/actions/runs/45046387252)

| 項目 | 整合處置 |
| --- | --- |
| 版本、授權及品牌 | 保留 OpenStorMon 名稱、介面、版本識別、套件中繼資料、著作權聲明及既有核心／API 選擇器。未選獨立發行策略時，沿用上游 RSA 驗簽。 |
| 上游應用 | 保留新 process manager、aliases、SSO popup、Grafana、CSV 請求資料格式、LDAP 表單及告警模型，保留 Nest 郵件／OIDC 資源打包。Oracle、NetApp、PowerStore 與 Hyper-V 資料仍需實機驗證。 |
| OTel 與 XBot | 2.4 新增 OTLP/HTTP、2.4.11 修正 Server 選擇，2.4.30 新增 tags。設定和授權判斷沿用上游的試用／支援條件。metric 單位、標籤、基數與目的端需現場查驗。 |
| Docker 與 DB | 固定同版官方 digest，沿用 entrypoint，保留 SSH 目錄權限，驗證實際程序 UID 及 DB 狀態。保留 PostgreSQL 16／TimescaleDB 2.29.2。2.4.11 說明非 root，原 Compose 已未啟用 privileged。 |
| 維運與資安 | 保留離線交付、備份還原及 Hitachi 選項。正式部署前需掃描完整映像；上游 Node.js 修正紀錄與實際組裝映像需分別驗證。 |
| 散布 | 保存 GPL、原作者聲明、修改紀錄及各元件授權，對應原始碼與建置材料依散布範圍審查。 |

## Hitachi VSP

2.4 新增 Ops Center。原始碼依 `accessMethod=opsCenter` 將採集及連線測試交給 `OpsCenter.pm`，Direct 由 `VSPG.pm` 處理，介面仍要求 `Export Tool home`。Ops Center API 同時提供效能及組態，OpenStorMon 不需 Java、Export Tool 或 CCI。2.4.30 改善 HBAS 效能不可用時的主機層指標。實體設備和現場切換仍需驗收。[Hitachi VSP 中英對照](../../../deployment/HITACHI-VSP.md)

## 原始碼、建置與授權

來源包含 TypeScript／React、Python、Go 採集器與 OTel Exporter，保留 Xorux GPL-3.0-or-later 聲明。上游已安裝的 Node／Python 相依、應用授權及 OS／內附元件均已盤點。官方原始碼封裝欠缺完整基礎映像 Docker 配方與固定 OS 建置輸入，當前整合以官方固定映像為底，重新建置並置入衍生前後端。官方安裝檔的授權清單與 registry SBOM 供後續審查。[Issue #1](https://github.com/Taiyen/OpenStorMon/issues/1)

上游 Go Exporter 封裝欠缺 `server-nest/src/otel-exporter/internal/otlppb` 內的產生檔，但含原始 `.proto` 定義。`scripts/build-otel-exporter.sh` 在隔離目錄使用固定版 protobuf Go plugin 與記錄的 protoc 版本產生繫結，再執行編譯。
