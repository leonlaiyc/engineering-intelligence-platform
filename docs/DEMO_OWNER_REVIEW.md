# Owner Review Guide

> 前一階段的交付證據留存。請使用 [Demo Acceptance Report](reviews/DEMO_ACCEPTANCE_REPORT.md) 進行 Phase 3 驗收。

## 啟動與停止

在 Repository 的 PowerShell 執行下列命令（Node.js 22 已驗證）。

```powershell
node scripts/demo-preview.mjs
```

開啟 [本機 Demo](http://127.0.0.1:4173/engineering-intelligence-platform/)。啟動終端機按 Ctrl+C 可停止。若 4173 已有 preview 在執行，可以直接使用該網址，或以 `node scripts/demo-preview.mjs 4174` 啟動另一個埠。

## 驗收順序

1. **Overview** 確認首頁是否交代清楚問題、領域和兩個助理。依序找到「Try the Demo」、「Explore the Case Study」和 GitHub。
2. **Knowledge** 保持 Viewer，選節流閥建議題。送出後檢查回答、佐證、示意圖、來源頁碼、限制與回饋。接著用「節流閥的功能是什麼？」及「Chamber 裡面的 throttle valve 是做什麼的？」提問，分別試 Auto 與 English 輸出。
3. **Role permissions** 在「試用例外情境」填入文件權限演練。用 Viewer 提交，再切 Engineer 提交相同文字。切回 Viewer，確認上一個回覆消失。切到設備助理時用 Viewer 送出，應顯示拒絕。
4. **Equipment** 切 Analyst，查 Tool C 七天。檢查日期、基準、輸出、圖表、診斷資料、PARTIAL_DATA、下載和資料字典。下載檔含 70 筆腔體日資料，其中 14 筆屬查詢期，合計 3,147 片。用參數選擇器查 Tool A 一天，再輸入「設備 B 最近三十天的營運資料」。
5. **Errors** 試天氣問題、未知腔體型號的確切腔壓容許值、Tool D、45 天及缺少天數。用沙盒情境觸發額度不足／服務中斷，確認可前往錄製範例、切換角色並查看合成資料。必要時用重設模擬用量恢復。
6. **Case Study** 從客戶問題、發現、業務影響、建議與驗證計畫開始讀。展開問題樹下六個步驟與技術證據，確認分析由資料延伸到假設及驗證。試開報告、Notebook、資料字典及來源。
7. **Technical Review** 閱讀架構、評估、實驗與監測及參考資料。確認各頁能辨別本機 Mock、錄製、原型及待驗證事項。
8. **Responsive** 用手機瀏覽首頁及資料結果。表格區可以獨立左右捲動，頁面本身維持適合裝置寬度。

## 驗收判斷

- [ ] 兩個助理的用途和分析案例的角色分工符合預期。
- [ ] 兩個助理的結果結構、權限與錯誤體驗足以支持驗收。
- [ ] 資料包包含後續調查所需的證據，CSV 可沿用。
- [ ] 知識、設備資料與案例的來源和限制都容易找到。
- [ ] 案例的三層閱讀順序能讓不同技術背景的訪客理解方法。
- [ ] Recorded 與 Prototype 的標示清楚，能回到 [功能狀態矩陣](DEMO_FEATURE_STATUS.md) 對照。

## 重現與來源

[產品規格](DEMO_PRODUCT_SPEC.md) · [驗證報告](DEMO_BROWSER_VERIFICATION.md) · [功能狀態](DEMO_FEATURE_STATUS.md)

設備快照由 `python scripts/build_demo_snapshots.py` 使用既有 SQLite 和資料服務重建。缺少 SQLite 時，可先依 README 執行原有資料生成命令。此步驟僅在需要重建快照時使用。
