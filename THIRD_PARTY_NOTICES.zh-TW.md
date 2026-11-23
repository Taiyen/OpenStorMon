# 第三方聲明

OpenStorMon 基於 XorMon 並使用獨立的第三方軟體。本中文說明供參考，完整條款以各元件隨附的授權原文為準。

## XorMon

衍生原始碼採用 GNU GPL 第 3 版或更新版本。專案保留 `LICENSE` 的完整條款、檔案內聲明與上游 `COPYRIGHT`。XorMon 和 Xorux 名稱與標誌歸各權利人所有。

## JavaScript 與 Node.js 相依套件

後端及前端相依套件沿用各自授權。發行流程會產出 SPDX SBOM 與前端授權報告，精確套件版本以 lockfile 為準。上游元件包括 MIT、Apache-2.0、BSD、ISC、CDDL、AGPL 及專案專屬條款。散布時須保存各元件適用的聲明並履行其原始碼義務。

## 設備 SDK、MIB 與代理程式

上游 Runtime 內的廠商 SDK、MIB、協定定義及 agent 可能適用廠商條款。將映像散布到組織之外前，須逐項檢閱內附聲明。

## 官方 XorMon Runtime

2.3.21 版使用官方 XorMon 2.3.21 Runtime，加上重建的 OpenStorMon 前後端。基礎映像中的作業系統及套件管理器元件適用各自授權。

## TimescaleDB 映像

`timescale/timescaledb:2.29.2-pg16` 是獨立映像，保留原名稱、著作權、授權及聲明。部署使用上游 Runtime 所需的社群功能集。實際條款請查閱所選映像版本與上游專案。

## 2.4.30 Runtime 審查

`UPSTREAM.yml` 分別記錄官方 Docker Hub 映像 digest 與 SourceForge 封裝。設備 SDK、MIB、外部 agent、Java 和韌體工具沿用原權利人條款。官方 Runtime SBOM 可供逐項盤點。應用原始碼義務與整體 Runtime 再散布條件須各自核對。[GitHub Issue #1](https://github.com/Taiyen/OpenStorMon/issues/1)
