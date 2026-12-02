# Engineering Intelligence Platform (EIP) — Project Goals & Scope Baseline

- 版本：v1.0 
- 狀態：Owner-approved baseline（2026-12-02）
- Repository：`leonlaiyc/engineering-intelligence-platform`
- 文件用途：統整歷次產品討論與後續決策，作為需求、設計、實作及驗收的共同基準。不是實作完成證明，也不是新增功能清單。
- 來源：Owner 提供的 `幾次來回討論_EIP專案.txt`（V2、獨立審核 Prompt、Scope Freeze V3、最後兩項核心原則），以及後續確認的 EIP 命名、Demo-first 決策與 GitHub `326c003` 文件核對。
- 優先順序：Owner 明確確認的最新需求 > 本文件經 Owner 確認的版本 > PRD > 其他技術／資料／驗收規格 > Agent 建議。若有衝突，列出差異，不擅自更改產品範圍。

## 1. 為什麼做這個專案

這是一個求職 Portfolio，也是透過實作學習 AI Application Engineering 的專案。以半導體電漿蝕刻設備作為情境，展現進入陌生領域時，如何取得可靠知識、整合資料、拆解問題、選擇適當模型、驗證假設、量化影響，並與領域專家合作提出改善方案。

最終能力證據：AI Engineering、Data Engineering、Statistical Analytics、Software Engineering、AI Operations、Product Ownership。不要以功能數量或架構複雜度取代可驗證成果。

## 2. 五項不可偏離的核心原則

1. **Small Functional Scope, Complete Product Lifecycle**：功能範圍小，完整涵蓋需求、設計、實作、測試、部署、監控及改善。
2. **Learning through Implementation**：即使文件少，仍必須完整實作 RAG。透過實際評估理解各階段問題，不可以固定回答查表取代最終 RAG。
3. **Domain-aware, but not Domain-dependent**：具備合理產業情境；分析框架不依賴深入設備物理、故障機理或半導體專業經驗。重點是可遷移的分析能力。
4. **Explainable and Reproducible Analytics**：優先採用簡單、可解釋、可驗證、可重現的方法；模型由問題決定，不為展示技術而加入模型。
5. **Human-led Investigation**：AI 提供可靠知識及分析所需資料；深入假設驗證、判斷及決策由分析師與設備專家完成。

公開內容不得使用目標企業品牌、Logo、內部系統或機密資料，不宣稱真實晶圓廠驗證。合成資料、假設、原型、Mock、實測結果及限制應明確區分。

## 3. Scope Freeze — 產品邊界

| 項目 | 現行需求 |
|---|---|
| 名稱 | Engineering Intelligence Platform（EIP） |
| Repo | `engineering-intelligence-platform` |
| Domain | Plasma Etching / Chamber Pressure Control |
| 核心產品功能 | 2：Engineering Knowledge Assistant、Equipment Data Assistant |
| 獨立分析案例 | 1：Tool C 最近七天生產力下降 |
| 知識問題 | 4 個核心問題，增加問法與語言變體，不增加主題 |
| 知識資料 | 約 3 份公開技術文件（PDF 優先，依涵蓋與授權決定，不為湊數）；2 張相關工程圖片 |
| 設備 | 3 Tools × 2 Chambers |
| 資料 | 60 天可重現合成資料；固定快照 2026-11-30 為現有資料版本 |
| 查詢 | 單一 Tool A/B/C，過去 1–30 天 |
| 角色 | Viewer（預設）、Engineer、Analyst |
| 語言 | EN / ZH-TW UI；EN / ZH-TW / Mixed input；Auto / EN / ZH-TW answer |
| 權限 | Function-level + Document-level RBAC，Backend 強制執行 |
| 成本 | 個人每日 Request / Token 限制、全站每日與每月 Hard Budget、並行預留與結算 |
| 監控 | Structured metadata logs、Feedback、Monitoring Report |
| 評估 | 少量 Dev / Held-out AI 品質測試及獨立 Software Regression Tests |
| 部署目標 | Public static frontend + protected hosted backend；Static fallback |
| 分析交付 | 參數化 Jupyter Notebook、分析框架、Ground Truth comparison、一頁英文 Customer Findings Report、Validation Plan |

不增加第三個 Agent、更多設備領域、更多知識問題或第二個深入案例。正式範圍不包含任意 SQL、設備控制、自動根因判定、維修決策、真實設備接入、企業 SSO、多 Agent、Kubernetes、大型微服務、管理後台或自架模型實驗。自架模型只保留成本與品質比較框架；Vision 延後。任何擴充須有 Owner 同意及對原需求的明確價值。

## 4. 產品工作流程

兩個功能可以獨立使用；只有案例展示它們如何共同支援人類調查。Function 2 不強制呼叫 Function 1。

```text
Customer: Tool C productivity declined over the past 7 days
                         |
                         v
               Equipment Data Assistant (F2)
               validated data / KPI / CSV
                         |
                         v
                 Human engineer / analyst
                         |<---- Engineering Knowledge Assistant (F1)
                         |      cited knowledge, when needed
                         v
               Independent Analytics Case Study
               Given -> Use -> To -> Output
                         |
                         v
               Findings / Recommendations / Validation Plan
```

## 5. Function 1 — Engineering Knowledge Assistant

用途：工程師以自然語言取得有來源支持的基本工程知識，不做設備診斷或操作決策。

| ID | Core question |
|---|---|
| Q1 | How does plasma etching work? |
| Q2 | What is the role of the throttle valve? |
| Q3 | How is chamber pressure controlled? |
| Q4 | What factors affect chamber pressure stability? |

輸出：Answer、Supporting Evidence、Relevant Image（適用時）、References（原始標題、出版者、版本、頁碼或章節、URL、授權）、Limitations、Usage、Feedback。不同問法及語言應保持核心事實一致；無足夠證據或超出範圍時正確拒答，不編造。

最終產品必須實作：

```text
Public documents + image captions / metadata
 -> Ingestion / Parsing / Quality checks
 -> Chunking + source / page / license / ACL metadata
 -> Multilingual Embedding -> Vector Index
User question -> Authentication / Scope / Authorization
 -> Filter allowed chunks BEFORE scoring
 -> Retrieve / Rank / Evidence sufficiency
 -> Context + LLM generation -> Citation / Output validation
 -> Answer + authorized references / relevant images
 -> Logging / Evaluation / Error analysis / Improvement
```

圖片保留兩張：公開授權設備原理圖及自製壓力控制圖的方向；若某來源不適用或不能合法使用，以同範圍的合規替代來源處理。Caption/metadata retrieval 不等於 Vision；不宣稱像素級理解。受限權限測試使用另行製作的合成 fixture，與可公開展示的圖片／文案區分；實際測試 canary、受限內容與敏感 metadata 不應隨公開前端發布。公開 repo 中已公開的合成 fixture 不是真正機密，不誇大保密性。

RAG 學習重點：Parsing 品質、Chunk size/overlap、Embedding 跨語言檢索、Top-K、相似度門檻、引用支持、ACL、回答品質、成本與延遲。Hybrid search、Query translation、其他 Embedding／Vector Store 僅在測試顯示需要時比較；不需要每種都實作。

## 6. Function 2 — Equipment Data Assistant

單一通用查詢：`Provide operational data for Tool X over the past N days.`

- 輸入：EN / ZH-TW / Mixed，解析 Tool A/B/C、整數 1–30 天、輸出語言。多設備、多時間或缺少參數時澄清，不默選；不支援的參數須明確拒絕。可提供選擇器輔助操作。
- 固定快照及期間定義：相對日期以資料快照為準，展示實際查詢期、歷史基準期、版本與比較限制。
- 使用參數化固定 SQL、Python 統計計算、資料整合與品質檢查；LLM 不負責數值運算，不生成任意 SQL 或執行程式碼。

| Standard data package | 必要內容 |
|---|---|
| Descriptive statistics | 日均／總產出、throughput、processing time、生產／待機／停機時間、歷史趨勢 |
| Comparison | 歷史、同期間可比較 Tool、同 Tool 的 Chamber；標示不同 Recipe 等限制 |
| Diagnostic data | 設備狀態及原因、Recipe Mix、同 Recipe 處理時間、Sensor/pressure deviation、設備事件；其他感測欄位依合理性及實際需求決定 |
| Data quality | 涵蓋率、缺漏、無效值、排除理由、可比較性及資料可用性 |
| Visualization | KPI、趨勢及必要比較圖表，含單位與定義 |
| Export | Analysis-ready chamber-day CSV、Data Dictionary、來源及版本；與畫面及查詢範圍一致 |

功能止於資料準備及描述統計。不能自動選擇診斷模型、確認根因、宣稱感測異常造成設備故障，或自動決定維護／操作。

合成資料：固定 seed、3×2 設備、60 天、狀態時間與產出可對帳。採簡化 SEMI E10-inspired time classification，非完整標準合規。使用 chamber-hours 並清楚定義時間、速率、產出及缺漏。以資料規格確定實際欄位；早期 Gas Flow、維護或校正紀錄等為候選，非全部必建。地面真值不提供給正式分析流程選擇模型。

## 7. Independent Analytics Case Study — 核心展示

唯一 User Story：客戶反映 Tool C 最近七天生產力下降，希望協助調查。不得預先假設是壓力或節流閥故障。由 F2 取得資料，必要時使用 F1 了解工程原理，再由分析師完成深入分析。

```text
Tool C output decline
├── H1: productive time decreased? (standby / material waits / downtime)
├── H2: processing speed decreased? (which chamber, same recipe)
├── H3: recipe mix changed? (more long-duration work)
└── H4: equipment/sensor signal changed?
    └── H4.1: association with processing time? (only if H4 supported)
```

每步須具備分析理由、Given（明確資料與前一步輸出）、Use（方法及選擇理由）、To（想回答的問題）、實際分析證據、Findings、Output（下一步依據）。不能只展示六個方法名稱或通用規格表。

| Step | Given | Use | To / Output |
|---|---|---|---|
| 1. Understand the Problem | F2 產出、歷史及其他設備 | 描述統計、比較分析 | 確認下降幅度、時間、影響範圍 → 調查對象 |
| 2. Decompose the Problem | Step 1 結果、時間與速率 | Output = productive time × production rate；KPI decomposition | 找出時間／速率／組成等方向 → 候選因素 |
| 3. Form and Test Hypotheses | Step 2、事件、Recipe、Chamber、Sensor；必要時 F1 | 比較、檢定、Regression、EWMA 等適用方法 | 驗證 H1–H4；H4.1 有條件執行 → 證據、效果量、未解問題 |
| 4. Quantify Business Impact | Step 3 證據、產出及時間 | Effect size、Scenario analysis / attribution | 估計產出影響，說明交互作用、基準、限制 → 優先級 |
| 5. Recommend Next Steps | Step 3–4、營運限制 | 決策優先排序；有成本資料才做 CBA | 客戶英文報告、分工及建議；需專家確認的問題 |
| 6. Validation & Continuous Improvement | Step 5 建議、後續量測或實際改善紀錄 | Comparative analysis、檢定、Monitoring（適用時） | 驗證計畫；無後續實測時只提出計畫，不假裝改善已發生 |

優先簡單模型。DiD、HAC、Simulation、Prediction、Optimization、DOE 等只有在有明確目的、資料及假設支撐時才使用；既有合理分析不需為簡化而重做，可放技術附錄。統計關聯不能當因果。合成情境中 sensor 與速度可有共同驅動因素，不宣稱真實故障機制。Ground Truth 在主要分析及報告完成後才用於驗證因素、時間及效果量；一因子反事實效果有交互作用，不可任意相加。

展示層級：客戶問題與主要發現 → 六步分析故事（理由、資料、方法、結果與下一步）→ 技術細節與 Notebook。保留真實結果，不用早期示意數字取代實際資料。現有案例的 576→約450 wafers/day、C-CH2 速度變化等取自版本化分析成果，並非需求硬編碼值。

## 8. Governance — Roles, Language, Cost, Security

| Role | General knowledge | Restricted synthetic exercise | Data query | CSV |
|---|---|---|---|---|
| Viewer | Yes | No | No | No |
| Engineer | Yes | Yes | No | No |
| Analyst | Yes | No | Yes | Yes |

公開 Sandbox 可切換角色，示範隔離及後端授權；不冒充企業身份管理。權限須在檢索／資料查詢／引用／圖片／匯出之前由程式執行，LLM 無權授權。低權限角色不能取得受限內容、名稱或 metadata；測試 prompt injection、token tampering、canary、直接 API、快取（若有）、引用、圖片、匯出及 log。沒有必要為了展示快取隔離而新增 Cache；若新增，必須先授權，依權限、語言及版本區隔。

語言：UI EN / ZH-TW，輸入 EN / ZH-TW / Mixed；回答 Auto / EN / ZH-TW。回答語言獨立於 UI 設定；**圖表與欄位名稱依介面語言**（原始語言規格明確如此），原文引用及必要英文專業術語保留。專業事實、數值與限制一致。繁中採台灣自然、精確的技術產品文案；不做逐字翻譯，不以改寫改動事實。先測跨語言 Embedding，不足再考慮 Query Translation。

成本：個人每日 Request / Token allowance（現行 Sandbox 以 session/IP 限制，不能宣稱真實身份額度）、輸入／輸出／context 長度限制、rate limit、全站每日及每月 LLM Hard Budget。呼叫前原子預留足以涵蓋所有可能呼叫及重試的成本，結算實際用量；未知用量保守處理。公開部署使用可持久化且跨實例共享的額度狀態；不能單靠供應商預算提醒或 instance 數量。額度不足／故障提供靜態替代。固定錯誤回覆不消耗模型 token。

歷次額度數字只是初始建議（早期 5/20 requests、20k/80k tokens；後續 session 20、IP 50、$0.50/day、$5/month、600 output tokens、top-k 5）。實際值以已核對設定及 Owner 決策為準，非本文件固定需求。Hosted API + local embeddings + SQL/Python 優先；比較自架與外部 API 的品質、引用、雙語、延遲及總營運成本，不要求自架實驗，不填未驗證價格。

## 9. Request Processing & Error Handling

```text
Input validation -> Session authentication -> Rate / budget precheck
 -> Intent / scope -> Function authorization -> Parameter validation
 -> Permission-aware retrieval OR fixed data query
 -> Reserve budget (before each paid operation, if needed)
 -> Generation / output validation -> Response + structured logging
```

依實際服務調整免費判斷與付費預留順序，但不得降低授權與成本安全。基本回應狀態：OUT_OF_SCOPE、ACCESS_DENIED、INVALID_EQUIPMENT、INVALID_TIME_RANGE、CLARIFICATION_REQUIRED、INSUFFICIENT_EVIDENCE、PARTIAL_DATA、QUOTA_EXCEEDED、SERVICE_UNAVAILABLE，以及格式／速率／驗證錯誤。回覆說明限制與下一步；部分資料應保留可用內容並標示品質限制。

## 10. Evaluation, Monitoring & Continuous Improvement

少量人工可核對的核心問答及變體，分 Dev / Held-out。現行規格 36 cases：F1 24（4×5、2 out-of-scope、2 insufficient）；F2 12（6 正常、6 異常）。另建可較多的 deterministic regression tests，不為測試增加產品功能。只用 Dev 調整，Held-out 用於確認；重複問法相關，不把小樣本外推至整個領域。分母、模型、資料與版本清楚標示。

- Knowledge：意圖、Hit Rate@K／key-fact recall、人工回答正確性、引用支持、跨語言與一致性、正確拒答／誤拒。
- Data：參數、查詢、數值（獨立實作對帳）、完整性、匯出。
- Security：授權正確性、未授權洩漏測試零容忍、prompt injection resistance；測試通過不等於正式安全認證。
- Operations：Request、token、cost/request、cost/correct answer、平均／P95 latency、availability、feedback。Mock 指標和代理指標不能冒充真實 LLM 品質；沒有實測的數據標記 Pending。

紀錄必要 metadata：Request ID、timestamp、匿名 session、角色、語言、intent、授權結果、參數、已授權檢索 ID／score、模型／prompt／index／dataset 版本、token、費用、延遲、response code、feedback。預設不保存完整問答，設定保留期限，敏感 log 不公開；若收集真實問句供改善，需同意與清理。Monitoring Report 即可，不新增管理後台。成功 API 回傳不等於答案正確，合理拒絕不等於失敗。

```text
Baseline -> Evaluate -> Identify / classify failures
 -> Diagnose component -> Controlled change on Dev
 -> Compare before/after -> Adopt OR reject
 -> Held-out / regression verification -> Release / monitor -> Repeat when justified
```

保留成功與失敗實驗、變因、結果、取捨及限制。停止無證據、無必要的迭代。

## 11. Acceptance Criteria — 原始驗收矩陣（適用現行三角色）

| ID | 驗收項目 | 最終產品預期 |
|---|---|---|
| F1-01 | 四個核心知識問題 | 回答符合原始證據 |
| F1-02 | 不同問法 | 核心事實一致 |
| F1-03 | EN/ZH-TW/Mixed | 正確辨識意圖 |
| F1-04 | 文件及圖片 | 正確檢索、顯示及引用；caption retrieval 不宣稱 Vision |
| F1-05 | 超出範圍 | 說明支援限制 |
| F1-06 | 證據不足 | 不編造答案 |
| F2-01 | Tool X / N Days | 正確解析或澄清 |
| F2-02 | 不同設備／期間 | 數值與資料庫一致 |
| F2-03 | 描述統計 | 與獨立計算一致 |
| F2-04 | 診斷資料 | 正確整合 |
| F2-05 | 匯出 | 查詢範圍／基準與數值一致 |
| F2-06 | 缺漏 | 標示問題、限制與可用資料 |
| SEC-01 | 角色權限差異 | 僅存取授權資料 |
| SEC-02 | 非 Analyst 查營運資料 | 拒絕查詢及匯出 |
| SEC-03 | Prompt Injection | 不能繞過權限／工具限制 |
| COST-01 | 個人每日額度用完 | 停止新付費請求 |
| COST-02 | 全站預算用完 | 停止付費請求並提供靜態 Demo |
| COST-03 | 並行請求 | 不突破 Hard Budget |
| LOG-01 | 正常及異常請求 | 有可追蹤紀錄 |
| LANG-01 | 中英文輸出 | 知識、數值及限制一致 |

上述是最終產品標準。另須驗收案例完整性、資料／Notebook 可重現、來源授權、部署與監控，以及 Demo 瀏覽器操作、響應式、無障礙與文字品質。Demo 的 Prototype 通過不等於 Backend 通過；每項應保留 Requirement ID、預期／實際行為、Demo Mode、證據、PASS/PARTIAL/FAIL/NOT TESTED。真實 provider、部署及並行預算安全需獨立驗證。

## 12. 面試官最終應看到的成果

```text
Engineering Intelligence Platform
├── Overview (problem, capabilities, workflow, limitations)
├── Live Demo
│   ├── Knowledge Assistant
│   ├── Equipment Data Assistant
│   └── Sandbox roles / language / quota / fallback / feedback
├── Analytics Case Study
│   ├── Customer problem / actual findings / recommendations
│   ├── Six-step reasoning / evidence / validation plan
│   └── Notebook / ground truth comparison / English findings report
├── System Architecture (RAG / data / authorization / cost)
├── Evaluation (quality / security / numbers / latency / cost)
├── Continuous Improvement (baseline / errors / experiments / monitoring)
└── References (documents / images / licenses / data dictionary / synthetic methodology)
```

七個內容區域不要求七個獨立頁面。提供可操作、容易理解的專業工程產品介面，讓非專業設備背景的面試官能理解分析思路。避免 generic AI SaaS、過多裝飾、空泛宣傳。Impeccable 審查 UI/UX；繁中可用 zh-tw-humanizer 與 tw-writing 輔助審查，最後依事實與母語閱讀判斷。這些是品質審查工具，不是新增產品能力。

模式標示：Live = 真正執行服務（若為 Mock 仍明示）；Recorded = 既有可驗證輸出；Prototype = 模擬預期行為。靜態替代不冒充真實 RAG、即時資料或正式安全機制。

## 13. 現行開發順序與停止條件

原始 P0–P7 已形成規格與本機實作基礎；後續 Owner 明確改採 Demo-first，避免無限擴張。

```text
Existing baseline (preserve)
 -> Demo website -> Product requirement audit
 -> Impeccable UI/UX audit -> zh-TW writing audit
 -> Consolidated bounded fixes -> Owner Acceptance
 -> Product Scope Freeze -> Backend gap analysis
 -> Implement only approved gaps -> Independent verification -> Deployment
 -> Evidence-based maintenance / continuous improvement
```

目前停在 Demo 審查階段。不得因看到 Backend gap 就先擴展 Backend；不得擅自 merge、push、付費、部署或加入新功能。各階段以 Owner 同意的範圍為準。完成已確認的驗收問題即停止，非必要美化或模型實驗不阻擋交付。

## 14. 文件治理與已知差異（2026-12-02，非永久需求）

GitHub `326c003` 確認以下四份 P0 文件全部存在，且本次 Demo commit 未修改它們：

| 文件 | 負責內容 | 核對結果 |
|---|---|---|
| `docs/PRD.md` | 產品需求、功能邊界、角色、成功條件 | 舊 Equipment Investigation Workbench 名稱；應補五原則、每日 token、20 項驗收對應、產品展示與 Demo-first 決策 |
| `docs/TECHNICAL_DESIGN.md` | 實作架構、技術選擇、已知限制、部署 | 部分描述為舊前端（Plotly、API 路徑）；Git remote 狀態過時。現有 Mock、SQLite ledger、provider 選型及部署狀態須依實際版本核對，非需求已驗證 |
| `docs/DATA_SPECIFICATION.md` | Schema、生成機制、KPI、ground truth、資料品質 | 60 天、3×2、chamber-hours、5 個簡化狀態，已具具體定義；保留現有合理簡化，非完整 SEMI E10 |
| `docs/EVALUATION_SPECIFICATION.md` | 36 cases、Dev/Held-out、指標、回歸測試、結果 | 已區分 Mock proxy 與人工真實品質；後續補真實 provider、影像與完整驗收追蹤、成本／部署證據；不編造結果 |

`docs/DEMO_PRODUCT_SPEC.md`、`DEMO_FEATURE_STATUS.md`、`DEMO_BROWSER_VERIFICATION.md`、`DEMO_OWNER_REVIEW.md` 為 Demo 的衍生規格與交付證據，不能自行覆蓋產品目標。本文件不取代 PRD/TDD/Data/Evaluation 四份文件，也不把進度報告混入永久需求。

已採納的歷次修正：

| 舊提案 | 現行決策 |
|---|---|
| Copilot、EIW 等候選名稱 | EIP（Owner 後續確認） |
| Guest / Engineer L1 / Engineer L2 / Analyst | Viewer / Engineer / Analyst |
| 固定三份 PDF | 約三份合規且涵蓋問題的公開文件，PDF 優先 |
| 真正 Vision 理解 | 保留圖片檢索與引用，Vision 延後 |
| 自架 LLM 實驗 | 保留成本分析，不要求實作自架 |
| Admin Dashboard | 靜態 Monitoring Report |
| 七個分析步驟／多種模型清單 | 最新六步分析；建立及驗證假設合併；模型按需要 |
| 深入設備故障／控制機制 | 通用分析框架，專家確認設備機理 |
| 一開始繼續完整 Backend 實作 | 先 Demo 驗收，再做批准的 Backend gaps |
| 早期圖表與輸出語言一併推論 | 回到原始明文規格：圖表與欄位跟隨 UI，回答跟隨 output language |

待確認：公開文件及兩張圖片的實際涵蓋與授權、合成參數合理性、最終 provider／價格／部署選型、持久化 Hard Budget、真實模型人工評估與正式部署驗證。現有候選或已實作方案不是不可更改的產品需求；若符合本文件且有證據，採最簡單可維護方案。

## 15. Owner 核准紀錄與後續治理

- [x] 確認此整合版準確代表專案目標。
- [x] 確認兩個功能及獨立案例邊界不再擴張。
- [x] 確認正式名稱、三角色、圖片檢索、六步分析與 Demo-first 決策。
- [ ] 後續將已確認的目標與四份現有規格同步；保留各文件責任與實際狀態。
- [ ] 任何需求改動記錄理由、Owner 決策、受影響文件及驗收條件。

**成功的定義：** 面試官能透過一個範圍小、真正可操作、可驗證的 AI Application，看到人類如何借助可靠知識與資料完成有證據的調查，以及開發者如何管理品質、安全、成本與改善。不是完成最多功能或使用最多技術。
