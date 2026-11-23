# Hitachi VSP 採集方式 / Hitachi VSP collection methods

適用於 OpenStorMon `2.4.30-osm.1`。依每台設備選擇採集方式。  
Applies to OpenStorMon `2.4.30-osm.1`. Choose an access method per device.

| 採集方式 / Access method | 效能與組態 / Performance and configuration | OpenStorMon 容器需求 / Container requirements |
| --- | --- | --- |
| **Ops Center** | Analyzer RAID Agent API 提供效能，Configuration Manager API 提供組態。 / The Analyzer RAID Agent API supplies performance data. The Configuration Manager API supplies configuration data. | 無需 Java、Export Tool 或 CCI。 / No Java, Export Tool or CCI installation is required. |
| **Direct** | Export Tool 或 Export Tool 2 提供效能。表單的 REST API 或 Hitachi Configuration Manager 選項用於組態。 / Export Tool or Export Tool 2 collects performance. The REST API or Hitachi Configuration Manager option is for configuration. | 掛載與設備韌體相容的 Java Runtime 和 Export Tool。 / Mount the Java runtime and Export Tool compatible with the device firmware. |

## Ops Center 前置條件 / Prerequisites

- Hitachi Ops Center **10.8 以上**。Common Services、Analyzer、含 RAID Agent 的 Analyzer Probe，以及 Configuration Manager 均需按原廠指引部署。設備須已註冊並由 Analyzer 採集，Storage Navigator 須啟用效能監控。  
  Use Hitachi Ops Center **10.8 or later**. Configure Common Services, Analyzer, the Analyzer Probe with RAID Agent, and Configuration Manager. Register the device in Analyzer and enable performance monitoring in Storage Navigator.
- 上游列出的範圍是該 Analyzer 支援的 VSP G/F/E/H、VSP 5000、VSP One Block 與 HUS-VM。依實際型號、韌體與 Analyzer 支援組合確認。  
  Upstream lists VSP G/F/E/H, VSP 5000, VSP One Block and HUS-VM within the Analyzer support matrix. Verify the actual model, firmware and Analyzer combination.
- 依上游指引使用專用 Ops Center 帳號，加入 `opscenter-users`，並有 Analyzer 的 Modify 權限及可用的 Configuration Manager 存取。  
  Use a dedicated account in `opscenter-users` with Analyzer Modify permission and working Configuration Manager access, per upstream instructions.

| TCP | 目的端 / Destination |
| --- | --- |
| `443` | Common Services 驗證 / Common Services authentication |
| `22016` | Analyzer RAID Agent 效能 API / Analyzer RAID Agent performance API |
| `23451` | Configuration Manager 組態 API，可為獨立主機 / Configuration Manager API, possibly on a separate host |

## 設定與驗收 / Configuration and acceptance

1. 在 OpenStorMon 的 **Settings → Device → Storage** 選 **Hitachi VSP-G**，將 **Access method** 設為 **Ops Center**。填入 Ops Center 主機、帳號、密碼及 Configuration Manager 提供的 `storageDeviceId`。Configuration Manager 在另一台主機時，另填其主機。  
   In **Settings → Device → Storage**, choose **Hitachi VSP-G** and set **Access method** to **Ops Center**. Enter the Ops Center host, credentials and the `storageDeviceId` from Configuration Manager. Specify its host separately if applicable.
2. 先做設備連線測試。接著核對設備識別、連接埠／磁碟區／儲存池組態，以及至少兩個採集週期的最新效能資料。有 HBAS 或主機效能需求時，也確認主機層指標。  
   Run the device connection test. Verify identity, port/volume/pool configuration, and fresh performance samples over two collection cycles. Check host-level metrics where HBAS or host performance matters.
3. 從 Direct 切換時，保留原設備設定與外掛工具，先備份，使用原設備項目試切並核對歷史圖表及新資料。現場驗收通過後，再評估移除該部署中沒有其他設備使用的掛載。  
   Before switching from Direct, retain the original settings and tool directories and take a backup. Change the access method on the existing device entry and check historical charts and new samples. Remove unused mounts only after site acceptance and after checking other devices.

驗證範圍為上游文件與 2.4.30 原始碼。PR #3 的 CI 未連接真實 Hitachi 設備或 Ops Center。  
Verification covers the upstream documentation and 2.4.30 source. PR #3 CI used no live Hitachi device or Ops Center.

- [XorMon Hitachi VSP 監控 / Upstream Hitachi VSP monitoring](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php)
- [XorMon 2.4 發行說明 / Upstream 2.4 release notes](https://xormon.com/note240.php)
- [OpenStorMon 部署說明 / Deployment guide](README-DEPLOYMENT.md)
- [2.4.30 採集分流 / Source collector routing](https://github.com/Taiyen/OpenStorMon/blob/e14e77173f8c18f22dcbda30b2e806f778cd0bd5/server-nest/microservices/vspg/vspg-service.pl#L86) · [設備設定 / Device settings](https://github.com/Taiyen/OpenStorMon/blob/e14e77173f8c18f22dcbda30b2e806f778cd0bd5/ui-react/src/content/configuration/device/stor/storage/VSPG.tsx#L69)
