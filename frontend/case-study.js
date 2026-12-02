import { E, L, badge, recorded, p, title, link, list, detail, section, table, fmt, pct, delta, dl, figure, source } from "./ui.js";

export function caseStudy(site, { findings: a }) {
  const { step1, decomposition: d, h3, h2_by_chamber: chamber, h4_first_signal: signal } = a;
  const gap = step1.baseline_mean - step1.window_mean;
  const decline = delta(-gap / step1.baseline_mean);
  const time = fmt(d.prod_h_base, 2) + " → " + fmt(d.prod_h_win, 2);
  const mix = pct(h3["share_R-L_baseline"]) + " → " + pct(h3["share_R-L_window"]);
  const slower = delta(chamber["C-CH2"].pct);
  const dates = window => window.start + " – " + window.end;
  const contributors = [
    L("Productive time", "生產時間"), L("Recipe and chamber mix", "配方與腔體組成"),
    L("Same-recipe speed · C-CH1", "同配方處理速度 · C-CH1"), L("Same-recipe speed · C-CH2", "同配方處理速度 · C-CH2")
  ];
  const allocations = Object.values(a.allocation_wafers_per_day);
  const scenarios = Object.values(a.scenarios);
  const owners = ["規劃與客戶", "營運與派工", "設備工程", "設備工程與資料", "資料"];
  const actions = [
    "請先確認長配方的需求是否原本就在生產計畫內。如屬預期變化，應按配方組合調整 Tool C 的產出目標。",
    "查看 Tool C 的物料配送與派工紀錄，找出待料時間增加的原因。",
    "請設備工程師將 C-CH2 的處理時間與其他腔體比較。比較時固定配方，並確認兩者在基準期的差距。",
    "先確認感測器校正與資料品質，再把壓力偏差與處理時間放在同一時間軸檢視。",
    "安排補齊感測摘要及狀態紀錄的措施，並在追蹤期間確認涵蓋率。"
  ];
  const recommendations = '<ol>' + a.recommendations.map((item, i) =>
    '<li><strong>' + E(L(item.owner, owners[i])) + '</strong> ' + E(L(item.action, actions[i])) + '</li>').join("") + '</ol>';
  const chartNotes = [
    ["Daily output by tool. C fell on all seven days; A and B had smaller period-to-period changes.",
      "每日產出。Tool C 在查詢期的七天都低於基準平均兩個標準差；Tool A、B 的期間平均變動較小。"],
    ["The original chart shows log-point contributions; the wafers/day allocation appears in Step 4.",
      "原圖以對數點數顯示分解結果。換算成每日晶圓片數的結果見第四步。"],
    ["Recipe-adjusted process time crossed its EWMA limit in C-CH2 on November 24. C-CH1 did not signal.",
      "扣除配方差異後，C-CH2 的處理時間於 11 月 24 日超出 EWMA 管制界線；C-CH1 未觸線。"],
    ["C-CH2 pressure deviation crossed its EWMA limit on November 24. C-CH1 had one day of missing sensor summaries.",
      "C-CH2 的壓力偏差於 11 月 24 日超出 EWMA 管制界線。C-CH1 有一天缺少感測器摘要。"]
  ];
  const chartSizes = [[995, 439], [1147, 359], [1104, 379], [1095, 379]];
  const chart = i => {
    const href = "./" + site.case_study.figures[i].src;
    const note = L(...chartNotes[i]);
    return '<div class="case-figure">' + figure(href, note, note, ...chartSizes[i]) +
      link(href, L("Open original chart", "查看原尺寸圖表") + " ↗") + '</div>';
  };
  const step = (i, name, fields, evidence, output) => '<li><article class="panel stack"><h3>' + i + ". " + E(name) +
    '</h3>' + dl([L("Why","為什麼"), L("Given","根據"), L("Use","方法"), L("To","要回答的問題")]
      .map((label, j) => [label, fields[j]])) + '<h4>' + E(L("Evidence","證據")) + '</h4>' + evidence +
    dl([[L("Findings","判讀"), output[0]], [L("Output","交給下一步"), output[1]]]) + '</article></li>';
  const hypotheses = [
    ["H1", L("Supported · Productive share fell 6.7 percentage points versus the fleet (p=0.039); NO_MATERIAL increased 2.91 h/chamber-day. Downtime did not show a supported rise.",
      "支持。相對其他機台，生產時數占比少了 6.7 個百分點（p=0.039），各腔體每天平均多等料 2.91 小時。資料未顯示停機時間有顯著增加。")],
    ["H2", L(`Supported · C-CH2 was ${slower} slower on the same recipe relative to its own baseline change versus A/B (p=0.000022). C-CH1 did not show a supported change (p=0.69).`,
      `支持。與 A、B 的同期變化相比，C-CH2 的同配方處理時間相對自身基準延長 ${slower}（p=0.000022）。C-CH1 的變化未達顯著（p=0.69）。`)],
    ["H3", L(`Supported · R-L rose from ${mix.replace(" → ", " to ")} of lots (127 lots in the window; χ²=13.9, df=2, p=0.00096). The denominator is lots.`,
      `支持。長配方 R-L 的批次占比為 ${mix}（查詢期共 127 批；χ²=13.9，df=2，p=0.00096）。分母是批次數。`)],
    ["H4", L(`Supported · C-CH2’s pressure deviation first crossed its EWMA limit on ${signal["C-CH2"]}; C-CH1 did not cross. The sensor measure is actual pressure minus setpoint.`,
      `支持。C-CH2 的壓力偏差於 ${signal["C-CH2"]} 首次超出 EWMA 管制界線，C-CH1 未觸線。壓力偏差用實測壓力減去設定值計算。`)],
    ["H4.1", L("Insufficient evidence · After H4 signalled, a seven-day Spearman correlation (ρ=1.00) prompted a within-day check. The day-fixed-effects regression on 1,555 wafers did not support an association (p=0.206).",
      "證據不足。H4 觸線後，七天的 Spearman 相關係數為 1.00。再用 1,555 片晶圓做日內比較，控制日期差異後，結果未支持兩者的關聯（p=0.206）。")]
  ];
  const validation = L("Collect 14 full follow-up days, compare changes with A and B, and track output, productive share, NO_MATERIAL, same-recipe processing time and pressure deviation with EWMA. Check data completeness before interpreting a trend.",
    "收集完整 14 天的追蹤資料，以 A、B 的同期變化為對照。用 EWMA 追蹤產出、生產時數占比、待料、同配方處理時間與壓力偏差，解讀趨勢前先確認資料涵蓋率。");
  const figures = '<div class="split">' + chart(2) + chart(3) + '</div>';
  return title(L("Tool C productivity investigation", "Tool C 產出下降調查"),
    L("An analyst investigates a customer report using synthetic equipment data.", "分析師接到客戶回報後，以合成設備資料示範調查過程。")) +
    section(L("Customer problem", "客戶回報"), badge(recorded()) +
      p(L("The customer reported that Tool C was producing fewer wafers per day over the past week and asked what had changed.",
        "客戶發現 Tool C 最近一週每天處理的晶圓變少，希望找出哪些條件和以往不同。")) +
      dl([[L("Observation","查詢期"), dates(a.window)], [L("Baseline","基準期"), dates(a.baseline_window)]]) +
      '<div class="actions">' + link("#equipment-case", L("Get the Tool C data package", "取得 Tool C 資料包") + " →", "button") + '</div>') +
    section(L("Key findings", "主要發現"), list([
      L(`Tool C fell from 576 to about 450 wafers/day (${decline}); A fell 2.1% and B fell 0.7% over the same periods.`,
        `Tool C 從每天 576 片降到約 450 片（${decline}）。同期 Tool A 降了 2.1%，Tool B 降了 0.7%。`),
      L("Less productive time and a shift toward longer recipes explain most of the gap. Same-recipe speed in C-CH2 explains another 19.6 wafers/day in the allocation.",
        "主要差距來自生產時間縮短和長配方增加。依分解結果，C-CH2 的同配方處理變慢也占了每天約 19.6 片。"),
      L("C-CH2 had a pressure-control signal. A physical equipment fault remains unconfirmed.",
        "C-CH2 出現壓力異常訊號，設備是否故障仍待工程師確認。")
    ])) +
    section(L("Six-step analysis", "六步分析"), '<ol class="case-steps" id="methodology">' +
      step(1, L("Understand the problem", "確認問題"), [
        L("A short production drop can reflect day-to-day variation or a shared factory change.", "短期產出下滑可能只是日常波動，也可能是多台設備同時受到影響。"),
        L("The customer report, Tool C’s daily output and the same dates for Tools A and B.", "客戶回報、Tool C 的每日產出，以及 Tool A、B 在同一段時間的紀錄。"),
        L("Compare two periods and use HAC intervals to account for daily autocorrelation.", "比較兩段期間的日均產出，用 HAC 信賴區間處理相鄰日期的產出可能互相關聯的問題。"),
        L("How large was the decline, when did it start, and did it affect the fleet?", "產出少了多少、從哪一天開始？其他機台是否也有相同變化？")
      ], p(L("The estimated change was −126.4 wafers/day (95% HAC CI −151.2 to −101.6). The first low day was 2026-11-24.",
        "估計每天少了 126.4 片（95% HAC 信賴區間為 −151.2 至 −101.6 片）。11 月 24 日首次跌破基準平均兩個標準差。")) + chart(0), [
        L("A and B changed much less over the same dates. The concentrated drop warrants investigating Tool C.", "A、B 的同期變動幅度小得多，調查可先集中在 Tool C。"),
        L("A Tool C gap of 126.4 wafers/day to explain against the preceding 28 days.", "以先前 28 天為基準，下一步要解釋 Tool C 每天少掉的 126.4 片。")
      ]) +
      step(2, L("Decompose the problem", "拆解問題"), [
        L("The same throughput drop can come from less production time, a different recipe mix, or slower runs.", "生產時間變少、長配方增加或同配方處理變慢，都可能拉低每日產出。"),
        L("The Step 1 gap, state logs and wafer-level runs by recipe and chamber.", "第一步算出的產出差距，加上設備狀態紀錄，以及各配方、各腔體的逐片處理資料。"),
        L("Reconcile output as productive chamber-hours × 60 ÷ minutes per wafer, then separate mix from within-recipe time using shift-share.", "先用生產腔體時數 × 60 ÷ 每片處理分鐘數，核對每日產出，再用份額分解拆出配方組成與同配方時間的變化。"),
        L("Which measurements could explain the gap?", "哪些項目的變化能解釋產出下降？")
      ], p(L(`Productive time was ${time} chamber-hours/day, summed across both chambers while they processed wafers. Minutes per wafer rose 3.858 → 4.480: +0.462 mix and +0.161 within-recipe time with the chosen ordering.`,
        `兩個腔體實際處理晶圓的時數加總後，每日為 ${time} 腔體小時。每片耗時從 3.858 增到 4.480 分鐘。按本次分解順序，組成差異增加 0.462 分鐘，同配方時間增加 0.161 分鐘。`)) + chart(1), [
        L("Both time and speed shifted. Reversing the mix/speed order gives +0.485 and +0.137 minutes, so the split depends on the reference.", "生產時間縮短，每片耗時也增加。如果對調組成與速度的計算順序，估計值會成為 +0.485 與 +0.137 分鐘。"),
        L("Test material waits, within-recipe speed, recipe mix and pressure signals separately.", "接著分別檢驗待料、同配方速度、配方組成及壓力訊號。")
      ]) +
      step(3, L("Form and test hypotheses", "建立並檢驗假設"), [
        L("KPI components measure what changed. Fleet comparisons and chamber diagnostics narrow the possible explanations.", "拆解結果能看出哪些指標變了。要釐清差異，還得比較其他機台、配方及腔體。"),
        L("Step 2 components, dates, recipe lots, equipment events and valid sensor readings.", "第二步拆出的各項變化，以及按日期整理的配方批次、設備事件和有效感測讀值。"),
        L("Use fixed-effects difference-in-differences for time and speed, a χ² test for lot mix, and EWMA charts for persistent sensor deviations.", "用固定效果差異中的差異比較時數與速度，用卡方檢定比較批次組成，再用 EWMA 管制圖找出持續的感測偏移。"),
        L("Which explanations have support, and does the pressure signal track processing time within a day?", "哪些假設獲得支持？在同一天內，壓力偏差是否隨處理時間變化？")
      ], dl(hypotheses) + figures, [
        L("Waiting, mix and chamber speed warrant quantification. The pressure anomaly is a separate lead for engineering to investigate.", "待料、配方組成與腔體速度可用來估算產出影響。壓力異常先交由工程師查證。"),
        L("Take H1–H3 into the impact calculation and retain H4 as a diagnostic lead. H4.1 remains inconclusive.", "把 H1–H3 帶入影響估算。保留 H4 作為調查線索，H4.1 目前仍無法定論。")
      ]) +
      step(4, L("Quantify business impact", "量化營運影響"), [
        L("The team needs an order of magnitude to decide where to investigate first.", "各因素影響的片數不同，估出量級才能安排調查順序。"),
        L("Step 3 supported contributors and Step 2 estimates of time, mix and speed.", "第三步獲得支持的因素，以及第二步算出的時間、組成和速度變化。"),
        L("Allocate the observed loss by log contribution. Separately restore one input at a time to its baseline in the KPI identity.", "依對數變動分攤已觀察到的產出差距，再用同一個 KPI 公式，每次只把一個因素調回基準值，估算可能增加的日產出。"),
        L("How much of the observed gap is assigned to each factor, and how much could each single change recover?", "各因素分攤到多少片？若只改善其中一項，可能增加多少片？")
      ], table([L("Contributor","因素"), L("Allocated loss · wafers/day","分攤損失（片／日）"),
        L("One-factor gain · wafers/day","單項估計增量（片／日）")],
        contributors.map((label, i) => [label, fmt(allocations[i]), fmt(scenarios[i])]), L("Output impact by contributor","各因素的產出影響")) +
        p(L("Observed loss 126.4; sum of individual gains 114.8; difference 11.6 wafers/day. Time and speed multiply, so separate gains cannot be added as a combined forecast.",
          "觀察到的損失為每日 126.4 片，逐項估計增量合計 114.8 片，兩者相差 11.6 片。時間與速度在公式中相乘，不能把各項估計值直接相加當成總改善量。")), [
        L("Mix and productive time are the largest components. C-CH2 is smaller and specific enough for a targeted investigation.", "配方組成與生產時間占最大比重。C-CH2 的影響較小，但已能鎖定腔體調查。"),
        L("Rank the investigations by impact and whether the customer or engineers can verify the change.", "依影響量級與查證所需的分工，排出下一步。")
      ]) +
      step(5, L("Recommend next steps", "提出下一步建議"), [
        L("A mix shift may reflect planned demand, while waiting or chamber slowdown may be actionable.", "長配方增加可能符合原本的生產計畫。待料與腔體處理變慢，則需要分別找人查證。"),
        L("Step 4 estimates and Step 3 evidence, including the unresolved pressure link.", "第四步算出的產出影響、第三步的比較結果，以及尚未釐清的壓力訊號。"),
        L("Rank actions by estimated output impact, evidence and who can check the explanation.", "考量影響片數、證據及查證人員，安排優先順序。"),
        L("Who should check each explanation before any operational change is made?", "現場調整前，每個假設應由誰查證？")
      ], p(L("Mix and time account for 56.6 and 50.1 wafers/day in the allocation. The C-CH2 same-recipe result warrants equipment review.",
        "分解結果中，配方組成與生產時間分別占每天 56.6 片與 50.1 片。C-CH2 的同配方時間已出現可供工程師查證的變化。")), [
        L("Planning can establish whether the mix change was expected. Operations and equipment engineers have separate checks.", "先由規劃與客戶確認配方是否按需求調整，再由營運與設備工程分頭查待料及腔體。"),
        L("A prioritized worklist with owners and measurements for follow-up.", "列出負責人、優先順序與後續要量測的指標。")
      ]) +
      step(6, L("Validation and continuous improvement", "驗證與持續改善"), [
        L("A few better days could reflect ordinary variation or a changed mix.", "連續幾天的產出回升，也可能來自日常波動或配方變化。"),
        L("Step 5 worklist, baseline SD 46.1 wafers/day and lag-one autocorrelation 0.31. Follow-up data has yet to be collected.", "第五步的分工、基準期每日產出的標準差 46.1 片，以及落後一期自相關 0.31。追蹤資料仍待收集。"),
        L("Plan a fleet-adjusted comparison and EWMA monitoring. Size the window using an approximate detectable change.", "規劃與其他設備的同期比較，以 EWMA 追蹤指標，並依可偵測的變化量估算觀察天數。"),
        L("Can we detect a sustained change beyond routine daily variation?", "持續的產出變化要有多大，才能與日常波動區分？")
      ], p(L("14 follow-up days against 28 baseline days can detect approximately 57.9 wafers/day (10.1% of baseline) under two-sided α=0.05, 80% power, approximately normal daily totals and AR(1)-style variance inflation.",
        "以 28 天基準期與 14 天追蹤期比較，約可偵測每天 57.9 片的變化（基準產出的 10.1%）。估計採雙尾 α=0.05、80% 檢定力，假設日產出近似常態，並用 AR(1) 型式調整變異數。")), [
        L("Smaller changes can require more days. Compare within recipe and inspect data gaps before judging a result.", "若預期變化較小，可能需要延長觀察期。判讀前也要固定配方並確認有無資料缺口。"),
        L("A pre-specified validation plan. No follow-up measurements are available yet.", "產出一份事先訂好的驗證計畫。目前還沒有後續實測結果。")
      ]) + '</ol>') +
    section(L("Recommendations","建議與分工"), recommendations) +
    section(L("Validation plan","後續驗證計畫"), p(validation)) +
    section(L("Technical appendix","技術附錄"),
      detail(L("Models, assumptions and simulation ground truth","模型、假設與模擬真值"),
        list([
          L("The primary analysis uses historical and fleet observations. Ground truth is opened only after Steps 1–6.", "六步分析使用歷史與同期設備資料。做完主分析後才開啟模擬真值，比對推論與資料生成設定。"),
          L("H2 uses recipe adjustment and day/chamber fixed effects relative to A/B. Estimates rely on reasonable comparison trends and sufficient recipe support.", "H2 先校正配方，再納入日期與腔體固定效果、以 A 與 B 為對照。解讀結果時須考量其趨勢是否可比，以及各配方是否有足夠資料。"),
          L("The simulation uses a shared driver for H4 and H2 with no pressure-to-speed causal link. A same-day simulation with H1–H3 switched off recovers 133.6 wafers/day. The H1, H2 and H3 individual recoveries are 64.9, 14.3 and 37.9 wafers/day. These use the same random streams and differ from estimates based on historical observations.",
            "模擬器讓 H4 與 H2 共用一項驅動因素，未設定壓力造成處理變慢。以相同亂數序列重跑同一期間，關閉 H1–H3 後每日多出 133.6 片。逐項關閉 H1、H2、H3 時，則分別多出 64.9、14.3、37.9 片。這些數字來自模擬設定，和用歷史觀察估出的片數有不同基準。")
        ])) +
      '<div class="actions">' + link("./case-study/report.html", L("Customer Findings Report","客戶發現報告") + " ↗") +
      link("./case-study/notebook.html", L("View Jupyter Notebook","查看 Jupyter Notebook") + " ↗") +
      link(source("analytics/tool_productivity_investigation.ipynb"), L("GitHub source","GitHub 原始碼") + " ↗") + '</div>');
}
