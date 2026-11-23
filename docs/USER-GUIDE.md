# OpenStorMon 使用說明

本文件提供 OpenStorMon `2.3.21-osm.1` 的公司內部基本操作流程。實際可見選單會依
帳號角色、ACL、已啟用功能及已納管設備種類而不同。部分相容性名稱仍保留 XorMon，
原因是資料庫、runtime 使用者與上游資料模型相容性，不代表部署了另一個產品。

## 1. 登入與第一次確認

1. 使用瀏覽器開啟 `https://<OpenStorMon 主機或正式 DNS>:8443/`；若前方有公司
   反向代理，使用管理者提供的正式 URL。
2. 使用部署管理者交付的帳號登入。本專案文件不預設或散布初始帳號密碼。
3. 第一次登入後立即變更初始密碼，確認個人 Email 與時區。
4. 到 `Help > About` 與 `Help > License` 核對產品為 OpenStorMon
   `2.3.21-osm.1`，並可看到獨立維護、非官方 Xorux 支援的聲明。

不要忽略瀏覽器的 TLS 警告。測試環境可在受控情況使用自簽憑證；正式環境應使用
公司核准的憑證與 DNS 名稱。

## 2. 主要選單

| 區域 | 主要用途 |
| --- | --- |
| Storage、SAN、Server 等設備頁面 | 依設備、群組或硬體類型查看容量、效能與健康資料 |
| Dashboard | 查看或建立常用監控畫面 |
| `Settings > Configuration` | 加入設備、設定群組、Dashboard、Alias、Proxy、Application 與 Users |
| `Settings > Tools` | Alerting、Change Tracker、CMDB、Exporter、Reporter、Tags、Topology、Public API |
| `Settings > Help` | 文件、License、Logs、Support、About、Self Monitoring |
| 右上角使用者選單 | Profile、API Keys、Logout |

`Help > Upgrade` 可能是上游功能入口；OpenStorMon 的容器版本不得直接用 GUI 升級。
請由維運人員依[維運手冊](OPERATIONS-RUNBOOK.md)更換固定映像版本。

## 3. 加入第一個設備

1. 先建立專用的設備採集帳號。應優先使用唯讀或廠商文件所列的最低必要權限，
   不要使用個人帳號或共用系統管理員密碼。
2. 進入 `Settings > Configuration > Device`，依設備種類選擇 Storage、Server、
   Database、Container、Cloud、Network、Backup 或 Tape。
3. 選擇實際廠牌／平台並填入管理位址、連線方式及認證資訊。欄位以畫面及設備廠商
   文件為準；不同 collector 所需的 API、SSH、SNMP 或其他協定不相同。
4. 儲存後觀察連線狀態與第一次採集。若系統要求 SSH key，將核准的私鑰放在部署端
   `ssh-keys/`，確認擁有者為相容 UID/GID `1001:1001`，並限制檔案權限。
5. 等待至少一個完整採集週期，再核對設備名稱、時間、容量、效能及健康狀態。
6. 將設備放入適當的 Custom Group，必要時設定 Alias、Tag 與 Dashboard。

2.4 的 Hitachi VSP 請依 [Hitachi 採集方式](../deployment/HITACHI-VSP.md)選擇 Ops Center 或 Direct。

一次先導入少量代表設備。確認連線、資料正確性和系統負載後，再分批擴大，較容易
判斷問題來自帳號權限、網路、特定 collector 或平台容量。

## 4. 查看與整理監控資料

- 在 Storage 等主選單依 `Devices`、`Groups` 或 `HW Types` 切換檢視方式。
- 先確認最新資料時間，再判讀圖表；舊資料不等於設備目前狀態。
- 使用 Dashboard 集中呈現日常關注指標，避免把所有設備與圖表放在同一頁。
- 使用 Custom Group、Grouping、Alias 與 Tags 建立公司慣用的站點、服務、環境或
  責任單位分類；命名規則應由服務負責人統一。
- 使用 Search 快速尋找已納管設備或物件。

## 5. 告警、報表與匯出

### Alerting

1. 進入 `Settings > Tools > Alerting`。
2. 先用非正式或低風險範圍建立測試規則，確認條件、對象與通知接收者。
3. 人為製造可控制的測試條件，驗證觸發、送達、確認及恢復流程。
4. 正式啟用前記錄規則擁有者、嚴重度、值班處理方式與停用條件。

### Reporter／Exporter

- `Reporter` 用於建立或執行可用的報表；驗收時核對時間範圍、時區、欄位及 ACL。
- `Exporter` 用於系統支援的資料輸出；輸出檔仍可能含敏感的設備名稱與容量資料，
  應依公司資料分級保存。

### Change Tracker、CMDB 與 Topology

- `Change Tracker` 用於查看系統可辨識的設定或狀態變更。
- `CMDB`、`Custom links` 與 `Topology` 依環境與資料完整度呈現關聯；上線前應用已知
  架構抽查，不能只確認頁面打得開。

## 6. 使用者、ACL 與 API Key

- 管理者在 `Settings > Configuration > Users` 建立或維護帳號與權限。
- 至少以管理者、操作員及唯讀者三種實際帳號測試；不要用管理者畫面推定一般使用者
  也能正確隔離。
- 使用者可由右上角 `Profile > API Keys` 管理自己的 API Key；Public API 文件入口在
  `Settings > Tools > Public API`。
- API Key 應有用途、系統擁有者、有效期、保存位置及撤銷紀錄，不得放進程式碼、
  Ticket 截圖或共用文件。
- 驗收無 Key、錯誤 Key、過期 Key 與越權查詢都被拒絕；預期的未認證回應為 HTTP 401。

## 7. 常見問題

### 已加入設備但沒有資料

1. 確認設備管理位址可由 OpenStorMon 主機連通。
2. 確認 DNS、時間同步、防火牆及代理設定。
3. 重新核對採集帳號權限、API／SSH／SNMP 協定與設備端限制。
4. 查看 `Settings > Help > Logs`，並請維運人員查看容器日誌。
5. 確認等待時間已涵蓋一個完整採集週期。

### 顯示 401 或看不到特定設備

401 通常是未登入、Session／API Key 無效或過期；看不到特定設備也可能是 ACL 正常
阻擋。先用同一使用者重現，再由管理者核對角色與群組授權，不要直接擴大成管理權限。

### 出現 `Invalid license`、HTTP 402 或產品名稱錯誤

這不應出現在正確的 OpenStorMon independent distribution。請停止變更，保留畫面、
時間與日誌，交由維運人員確認映像 tag 與
`OPENSTORMON_DISTRIBUTION=independent`，不要自行修改資料庫或 license 資料。

### 系統或資料庫異常

記錄發生時間、使用者、操作、設備、URL、錯誤訊息與截圖後交給維運人員。維運處理
方式見[維運手冊](OPERATIONS-RUNBOOK.md)。

## 8. 使用者安全原則

- 不在 Ticket、Email、聊天或截圖中傳送密碼、私鑰與 API Key。
- 不讓瀏覽器長期保存共用管理帳號密碼。
- 不使用 `Help > Upgrade` 自行升級容器化 OpenStorMon。
- 不將監控資料、報表、SBOM 或 Release 附件上傳到未核准的外部服務。
- 發現異常權限、資料外洩或未知管理者帳號時，立即依公司資安事件流程通報。
