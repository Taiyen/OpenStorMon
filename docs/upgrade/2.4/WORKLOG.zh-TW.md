# 工作紀錄：XorMon 2.4.30

分支 `upgrade/xormon-2.4.30)，[PR #3](https://github.com/Taiyen/OpenStorMon/pull/3)。

## 2026-11-23（台灣時間）：恢復與準備

1. 恢復 2026-09-22 升級計畫，檢查 repository、README、目錄、分支、標籤、CI、發行附件、Issues 與 PR。
2. 固定 main 基線 `94795edc64fc754322b94a7bd3ffef3a7cc3dd73`，保留 Hitachi PR #2 及 111 個衍生變更路徑。
3. 核對官方發行說明與 SourceForge。2.4.30 的原始碼、安裝及 Docker 封裝日期為 2026-11-12。先記錄原始碼和 Docker SHA-256，後於整合階段補齊安裝檔。
4. Commit `8a173c4bdf50bdd267b3dfeb5432f5449819d269` 新增唯讀封裝稽核與 Actions。
5. Commit `3d9d5915397456d35e5cab2960db5e1b8203687e` 隔離 Compose 範例，加入 4 項 .env 回歸測試並通過 CI。
6. Commit `faa46318bd3a83253c9397fb66e98ac42e03a846` 固定 PyYAML，加入中繼資料檢查、JSON 輸出及 6 項回歸測試。改用官方下載服務有限次重試，準備流程通過 CI。
7. Windows 執行環境中途失去連線，既有遠端 commit、證據與 Actions 持續可用。

此階段沿用 2.3.21 的版本、授權／RSA、品牌、相容名稱、資料庫及架構，完成準備工具、CI 和文件。正式來源關卡通過後才移植。

## 上游原始碼查核

兩次稽核均核對 2.4.30 原始碼 SHA-256。大小 45,193,427 位元組，後端版本 2.4.30，根 COPYRIGHT 宣告 GPLv3 或更新版本。確認新的前端建置入口與後端 process manager。早期安裝檔下載截斷（curl 18），尚未執行該輪 Docker 檢查。Commit `c2fb35b4fdaae3ac5afbd4834d7117f5e649f4e4` 將三個封裝稽核分開，加入校驗快取、隔離解壓及上游建置。[後續流程 45045659941](https://github.com/Taiyen/OpenStorMon/actions/runs/45045659941) · [原始碼證據 14763144166，保留至 2026-12-23](https://github.com/Taiyen/OpenStorMon/actions/runs/45044396864/artifacts/14763144166)

## 候選版整合

- 完成三個官方封裝 SHA-256 核對，確認安裝檔內部版本及 Docker 封裝／registry config digest 一致。
- 以 `e14e77173f8c18f22dcbda30b2e806f778cd0bd5` 乾淨匯入並整合 2.4.30。
- 重建應用並驗證非 root 啟動、資料庫版本、一致性備份、新目錄還原和 2.3.21 升級／回退。
- `c40215351619c55b5d218bb9dfc8a06a741508cd` 通過[主 CI](https://github.com/Taiyen/OpenStorMon/actions/runs/45058830752)及[候選容器流程的功能驗證](https://github.com/Taiyen/OpenStorMon/actions/runs/45058830724)。`0f8919c` 修正封裝目錄後，[打包與上傳流程](https://github.com/Taiyen/OpenStorMon/actions/runs/45059772794)全數通過。
- 正式環境驗收及 Runtime 再散布屬後續工作。[測試結果](TEST-RESULTS.zh-TW.md)
