# OpenStorMon 2.3.21-osm.1

這是以官方 XorMon 2.3.21 為基礎、由 Taiyen H 維護的獨立修改版本，並非
XorMon 或 Xorux 官方發行版，也不包含 Xorux 官方支援。

## 此 prerelease 包含

- OpenStorMon linux/amd64 離線容器映像。
- `timescale/timescaledb:2.29.2-pg16` linux/amd64 離線容器映像。
- Docker Compose 部署包與繁體中文操作說明。
- 對應本次發行 commit 的完整原始碼封存檔。
- 兩個容器映像的 SPDX JSON SBOM。
- 前端第三方授權清單、容器 provenance、驗證報告與 `SHA256SUMS`。

TimescaleDB 是獨立的第三方映像，沒有重新命名或重新授權。OpenStorMon
沿用 PostgreSQL 16 系列，並把 TimescaleDB 固定在 `2.29.2-pg16`，以避免
官方文件中的浮動 `latest-pg16` 在重建時產生不可預期差異。

## 部署順序

1. 下載本 Release 的全部部署附件並執行 `sha256sum -c SHA256SUMS`。
2. 使用 `docker load -i` 載入兩個離線容器檔。
3. 解開 `openstormon-deployment-2.3.21-osm.1.tar.gz`。
4. 依 `README-DEPLOYMENT.md` 建立 `.env`、啟動並執行 `verify.sh`。

本版本先標示為 prerelease，待目標企業環境完成登入、設備收集、權限隔離、
備份還原及容量驗收後，再決定是否改標為正式版本。
