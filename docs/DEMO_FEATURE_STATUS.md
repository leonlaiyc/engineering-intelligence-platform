# Demo 功能狀態

> 前一階段的交付證據留存。請使用 [Demo Acceptance Report](reviews/DEMO_ACCEPTANCE_REPORT.md) 進行 Phase 3 驗收。

Demo 模式使用 Live、Recorded、Prototype。Backend Status 指 Repository 的服務狀態。Verification Status 指本輪可重現的瀏覽器查核項目，詳見 [Browser Verification Report](DEMO_BROWSER_VERIFICATION.md)。目前的本機驗收入口使用 Recorded 與 Prototype。

| Feature ID | Website Section | Expected Behavior | Current Demo Mode | Backend Status | Verification Status |
|---|---|---|---|---|---|
| EIP-OV-01 | Overview | 問題、產品領域、合成與模式標示、兩個助理入口、案例、GitHub、調查流程 | Prototype | Not Implemented | A、H |
| EIP-SH-01 | Live Demo | UI 英／繁中、輸出 Auto／英／繁中、多語輸入 | Prototype | Partially Implemented | B、C、E |
| EIP-SH-02 | Live Demo | 角色切換、角色說明、功能級及文件級拒絕、結果清除 | Prototype | Implemented | D |
| EIP-SH-03 | Live Demo | 模擬每日請求遞減、額度不足、重設、token 適用性及靜態替代 | Prototype | Partially Implemented | F |
| EIP-SH-04 | Live Demo | 加載、模擬中斷、錯誤碼、可操作的靜態替代 | Prototype | Implemented | B、E、F |
| EIP-KN-01 | Knowledge Assistant | 四題英／繁中建議，自由文字與有限改寫 | Prototype | Partially Implemented | B、C |
| EIP-KN-02 | Knowledge Assistant | 排版後的回答、佐證、圖像、引用定位、限制與回饋 | Prototype | Partially Implemented | B、C |
| EIP-KN-03 | Knowledge Assistant | 公開文件演練、一般角色拒絕、範圍外及證據不足 | Prototype | Partially Implemented | D、F |
| EIP-KN-04 | Recorded Examples | 本機 Mock Provider 錄製內容含原始引用及日期 | Recorded | Implemented | F |
| EIP-EQ-01 | Equipment Data Assistant | 自然語言、機台／天數選擇器及參數驗證 | Prototype | Implemented | D、E、F |
| EIP-EQ-02 | Equipment Data Assistant | A–C × 1–30 天、兩腔、快照／期間／基準／資料集標示 | Recorded | Implemented | E |
| EIP-EQ-03 | Equipment Data Assistant | KPI、趨勢、歷史／設備／腔體比較與狀態圖 | Recorded | Implemented | E |
| EIP-EQ-04 | Equipment Data Assistant | 配方、處理時間、感測與壓力偏差、事件、待機停機原因 | Recorded | Implemented | E |
| EIP-EQ-05 | Equipment Data Assistant | 可用表格、資料涵蓋率、缺漏、排除原因與比較限制 | Recorded | Implemented | E、F |
| EIP-EQ-06 | Equipment Data Assistant / Recorded | 分析師下載一致的腔體日 CSV、查看資料字典與版本 | Recorded | Implemented | D、E、F |
| EIP-CS-01 | Case Study | 客戶問題、資料取得、分工、實際發現及營運影響 | Recorded | Implemented | G |
| EIP-CS-02 | Case Study | 問題樹、六步 Given／Use／To／Output、建議與驗證計畫 | Recorded | Implemented | G |
| EIP-CS-03 | Case Study | 證據、模型假設、限制、真值、報告、Notebook 與 GitHub | Recorded | Implemented | G、H |
| EIP-AR-01 | Architecture | 端到端、RAG、資料管線、治理及狀態 | Recorded | Partially Implemented | H |
| EIP-EV-01 | Evaluation | 設計、保留集、檢索及 Mock 生成指標與定義 | Recorded | Implemented | H |
| EIP-EV-02 | Evaluation | 參數、數值、匯出、完整性、授權測試 | Recorded | Implemented | H |
| EIP-EV-03 | Evaluation | 模型成本和延遲的各項待評估指標 | Prototype | Unverified | H（顯示待評估） |
| EIP-CI-01 | Improvement | 錯誤流程、EXP-001–003、實驗取捨與結果限制 | Recorded | Implemented | H |
| EIP-CI-02 | Improvement | 本機測試流量與監測維度 | Recorded | Partially Implemented | H |
| EIP-RF-01 | References | 知識與圖片、出處、授權、日期／章節、限制 | Recorded | Implemented | H |
| EIP-RF-02 | References | 合成資料方法、欄位字典、限制與公開狀態 | Recorded | Implemented | E、H |

Backend 狀態描述既有 implementation 的可用程度，包含既有工程資產。真實 Provider 生成品質／使用計量、正式身分服務及正式部署未納入本機驗收。
