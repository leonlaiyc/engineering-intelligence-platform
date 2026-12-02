# Demo Browser Verification

> 前一階段的交付證據留存。請使用 [Demo Acceptance Report](reviews/DEMO_ACCEPTANCE_REPORT.md) 進行 Phase 3 驗收。

執行日期 2026-12-01。Windows PowerShell、Node.js 22.23.2、Headless Chromium 145.0.7632.6，以 Chrome DevTools Protocol 操作實際 DOM、鍵盤、下載及截圖。裝置寬度由瀏覽器模擬。測試使用與 GitHub Pages Project Site 相同形式的子路徑 `/engineering-intelligence-platform/`，由本機靜態 HTTP 伺服器提供。

## 結果

| 視窗 | 尺寸 | 實際驗證 |
|---|---|---|
| Desktop | 1440 × 1000 | A–H、鍵盤、下載、完整導覽、案例與設備折疊區、無頁面溢出 |
| Laptop | 1280 × 900 | 完整導覽、案例與設備折疊區、無頁面溢出 |
| Tablet | 768 × 1024 | 完整導覽、案例與設備折疊區、無頁面溢出 |
| Mobile | 390 × 844 | 完整導覽、案例與設備折疊區、繁中設備頁、完成後聚焦結果、無頁面溢出 |
| Small mobile | 360 × 800 | 完整導覽、案例與設備折疊區、繁中設備頁、完成後聚焦結果、無頁面溢出 |

| 情境 | 實際操作與結果 |
|---|---|
| A · 初次進站 | Overview 載入，以主按鈕進 Demo。全域導覽、章節路由與 Skip to main content 可用，鍵盤焦點可見。 |
| B · 知識檢索 | 點節流閥建議問題並送出。可編輯內容，看到載入狀態、回答、證據、示意圖及專利頁碼。Helpful 回饋更新。 |
| C · 多語 | 送出繁中及混合節流閥問題。Auto 回繁中，指定 English 回英文。切換繁中介面後，以繁中建議題取得繁中蝕刻回答。 |
| D · 權限 | Viewer 問文件演練遭拒，Engineer 可取得公開演練結果，切回 Viewer 時清除該結果。Viewer 送設備查詢遭拒，Analyst 可查看及匯出。 |
| E · 設備資料 | 查 C／7、A／1、B／30、A／14。檢查 KPI、圖表、期間與診斷。Chrome 實際下載 Tool C CSV，70 筆腔體日資料，查詢期 14 筆合計 3,147 片，與畫面一致。 |
| F · 異常與替代 | 檢查範圍外、證據不足、機台及期間無效、缺少參數、部分資料、實際模擬額度耗盡、手動模擬額度不足、模擬服務中斷、額度重設及錄製替代。錄製設備 CSV 仍依沙盒角色控制。 |
| G · 案例 | 核對問題樹 4 個分支、六步驟；展開所有案例區塊。報告與已執行 Notebook 可在本機瀏覽器開啟。 |
| H · 技術審閱 | 開啟 Architecture、Evaluation、Improvement、References、資料字典和分析方法。靜態舊入口跳轉至 Recorded Examples。 |

- 最終重跑未見 JavaScript 例外、Console error、外部資源錯誤或本機 HTTP 錯誤。主網站資產由本機提供。既有 Notebook HTML 使用 CDN 資源，於此環境開啟正常。
- 對 2 個本機文件連結做 HTTP HEAD，另在瀏覽器打開該文件與舊錄製入口。用 curl 跟隨重定向驗證瀏覽器收集的 23 個外部連結目標（同 PDF 的不同頁碼計入），全部回傳 HTTP 200。此檢查涵蓋 URL 可達性，外部網站內容及狀態可能改變。
- 設備與案例相關 pytest 37 項通過。Windows 上執行 Notebook 測試時，zmq Proactor 有一項非阻斷警告。
- 額外核對 90 組設備資料包。查詢期與基準期共 180 次 CSV 對帳均符合快照 KPI。Tool C／7 完整重組資料包與既有錄製服務回覆一致。掃描前端資產未發現既有受限識別碼或 canary。

## 驗證中發現與修正

1. 個案使用連字號的 JSON 欄位誤用成 JavaScript 減號運算，造成案例頁載入錯誤。改用括號存取後重跑。
2. 早期測試用 `innerWidth` 與 `scrollWidth` 比較，將 Windows 垂直捲軸占位讀成寬度差異。改比對 `documentElement.clientWidth` 與 `scrollWidth`，仍另外核對視窗本身尺寸。
3. 桌面首頁在上方占用較多高度，行動版的主標題和趨勢座標過於擁擠。縮短首頁版面、提高趨勢刻度可讀性，並讓窄視窗在請求完成時將焦點移到結果。重新檢查所有尺寸。

## 截圖

| Desktop | Mobile |
|---|---|
| [Overview](demo-screenshots/desktop-overview.png) | [Overview](demo-screenshots/mobile-overview.png) |
| [Knowledge Assistant](demo-screenshots/desktop-knowledge.png) | |
| [Equipment Data Assistant](demo-screenshots/desktop-equipment.png) | [Equipment result](demo-screenshots/mobile-equipment.png) |
| [Tool C Case Study](demo-screenshots/desktop-case-study.png) | |

## 重跑方式

先執行 `node scripts/demo-preview.mjs`。在另一個 PowerShell 執行以下命令，將路徑換成本機 Chromium 執行檔。瀏覽器 profile、已下載 CSV 與連結清單寫入專案內的 `var/`。

```powershell
$env:EIP_CHROMIUM = 'C:/path/to/chrome-headless-shell.exe'
node scripts/verify-demo-browser.mjs
.venv/Scripts/python.exe -m pytest -q tests/test_equipment_service.py tests/test_case_study.py
```

驗證環境限本機 Chromium。跨瀏覽器、實體手機、螢幕閱讀器、真實 Provider、正式身分與部署驗證在本輪範圍外。
