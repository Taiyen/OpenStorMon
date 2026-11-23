# OpenStorMon 原始碼與映像來源

候選版 `2.4.30-osm.1` 使用官方於 2026-11-12 發布的 XorMon 2.4.30 封裝。`UPSTREAM.yml` 與[上游差異報告](docs/upgrade/2.4/UPSTREAM-DELTA.zh-TW.md)記錄 SHA-256 與 registry manifest digest。原始碼封裝匯入前已核對校驗值，Git merge 的上游 parent 保留未修改的匯入。

Dockerfile 以 digest 固定官方 Linux amd64 Runtime，置入重新建置的後端、前端及衍生版中繼資料。容器沿用上游採集器、直譯器相依套件與 entrypoint。重建需要該基礎映像及 npm lockfile。TimescaleDB 為獨立映像，固定 PostgreSQL 16 對應的 digest。本 checkout 的 Dockerfile 與 lockfile 記錄 OpenStorMon 的建置方式，官方完整基礎映像配方由上游管理。

舊版來源紀錄保存在 `v2.3.21-osm.1` Git 標籤。
