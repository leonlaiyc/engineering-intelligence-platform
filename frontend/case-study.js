import { E, L, p, title, link, list, detail, section, table, fmt, pct, delta, dl, figure, source } from "./ui.js";

const formula = content => '<div class="case-formula"><math display="block">' + content + '</math></div>';
const mathText = value => '<mtext>' + E(value) + '</mtext>';

const heading = (level, en, zh) => '<h' + level + '>' + E(L(en, zh)) + '</h' + level + '>';
const fixed = n => n.toFixed(2);

function timeExploration(snapshot, base, window, stateUnit) {
  const { kpi_baseline: before, kpi_window: after } = snapshot.descriptive;
  const baselineDays = snapshot.baseline_window.days;
  const queryDays = snapshot.window.days;
  const reason = snapshot.diagnostic.standby_reasons;
  const waitBefore = fixed(reason.baseline_h.NO_MATERIAL / baselineDays);
  const waitAfter = fixed(reason.window_h.NO_MATERIAL / queryDays);
  return heading(4, "What took up the time previously spent in production?", "原本用於生產的時間轉移到了哪些設備狀態？") +
    p(L("Tool C’s two chambers give me 48 observable chamber-hours per day in each period. I compared the daily average for each state to see which non-production states took up more time as productive time fell.",
      "Tool C 的兩個腔體每天共有 48 個可觀察腔體小時。我比較各狀態的每日平均時數，看生產時間減少的同時，哪些非生產狀態占用了更多時間。")) +
    table([L("Equipment state", "設備狀態"), base, window, L("Change", "變化")], [
      ["productive_h", L("Productive", "生產")], ["standby_h", L("Standby", "待機")],
      ["scheduled_down_h", L("Scheduled downtime", "計畫停機")],
      ["unscheduled_down_h", L("Unscheduled downtime", "非計畫停機")], ["observed_h", L("Total", "合計")]
    ].map(([key, label]) => {
      const b = before[key] / baselineDays, w = after[key] / queryDays;
      const change = w - b;
      return [label, fixed(b), fixed(w), (change > 0 ? "+" : change < 0 ? "−" : "") + fixed(Math.abs(change))];
    }), L("Daily average by state", "各狀態每日平均時數") + " · " + stateUnit) +
    p(L("Standby time increased, while scheduled and unscheduled downtime both fell. I looked at the standby reason codes to see which activity accounted for the increase.",
      "從設備狀態紀錄來看，Tool C 在查詢期的待機時間增加，但計畫停機與非計畫停機時間反而減少。因此，我進一步查看待機原因，找出哪些項目的時數增加。")) +
    p(L("I divided each reason’s total hours by the number of days in its period to compare the 28-day baseline with the seven-day query period. The daily averages add up the time from both chambers.",
      "基準期有 28 天，查詢期有 7 天。我把各項待機原因的總時數除以各期天數，以兩個腔體合計的每日平均時數來比較。")) +
    table([L("Standby reason", "待機原因"), base, window], [
      ["NO_MATERIAL", L("Waiting for material", "待料")],
      ["IDLE", L("Idle", "閒置")], ["SHIFT_HANDOVER", L("Shift handover", "交接班")]
    ].map(([key, label]) => [label, fixed(reason.baseline_h[key] / baselineDays), fixed(reason.window_h[key] / queryDays)]),
    L("Daily average by standby reason", "各待機原因每日平均時數") + " · " + stateUnit) +
    p(L(`Daily material waits rose from ${waitBefore} to ${waitAfter} chamber-hours, while idle and shift handover time fell. I made material waits my first lead for the productive-time branch.`,
      `每日平均待料時間從約 ${waitBefore} 增至 ${waitAfter} 個腔體小時，閒置與交接班時數都沒有增加。根據這個發現，我把待料列為生產時間分支優先檢驗的方向。`));
}

function throughputExploration(snapshot, lotCounts, base, window) {
  const { recipe_distribution: recipes, chamber_recipe_process_time: chamberRecipes } = snapshot.diagnostic;
  const share = (counts, recipe) => (100 * counts[recipe] / Object.values(counts).reduce((total, n) => total + n, 0)).toFixed(2) + "%";
  return heading(4, "What changed while Tool C was in production?", "Tool C 在生產時，有哪些變化？") +
    p(L("I looked at two possibilities in parallel: whether the tool ran more time-consuming recipes, and whether it actually took longer to run the same recipe in either chamber.",
      "我從兩個方向探索：較耗時的配方是否變多，以及同一種配方在個別腔體的處理時間是否變長。")) +
    heading(5, "Did the recipe mix shift toward longer runs?", "較耗時的配方是否變多？") +
    p(L("I counted lots because each lot is a scheduling unit. The nominal times show how long each recipe is designed to take per wafer.",
      "我以批次為單位比較，因為生產是按批次排程。各配方的名目處理時間則用來比較每片晶圓原本需要的時間。")) +
    (lotCounts ? table([L("Recipe", "配方"), L("Nominal min/wafer", "名目分鐘／片"), base, window],
      [...recipes].sort((x, y) => x.nominal_process_min - y.nominal_process_min).map(row =>
        [row.recipe_id, row.nominal_process_min.toFixed(1), share(lotCounts.baseline, row.recipe_id), share(lotCounts.window, row.recipe_id)]),
      L("Share of lots by recipe", "各配方的批次占比")) +
      p(L(`R-L takes the longest at a nominal six minutes per wafer. Its share of lots rose from ${share(lotCounts.baseline, "R-L")} to ${share(lotCounts.window, "R-L")}. I wanted to test whether the overall recipe distribution had changed.`,
        `R-L 的名目處理時間最長，每片為 6 分鐘。它的批次占比從 ${share(lotCounts.baseline, "R-L")} 上升至 ${share(lotCounts.window, "R-L")}，讓我想進一步檢驗整體配方分布是否改變。`)) :
      p(L("The lot-level recipe breakdown is unavailable.", "目前無法讀取批次層級的配方分布。"))) +
    heading(5, "Did the same recipes take longer in either chamber?", "哪個腔體的同配方處理時間變長？") +
    p(L("I compared the mean time per wafer for each recipe within the same chamber. Keeping the recipe and chamber fixed in each row lets me see where processing times changed before bringing in the other tools for comparison.",
      "我固定腔體與配方，比較兩段期間平均每片的處理時間。這樣可以先看出時間變化集中在哪個腔體，再用其他機台做同期對照。")) +
    table([L("Chamber · Recipe", "腔體 · 配方"), base, window],
      chamberRecipes.map(row => [row.chamber_id + " · " + row.recipe_id, row.mean_process_min_baseline.toFixed(4), row.mean_process_min_window.toFixed(4)]),
      L("Mean processing time · minutes/wafer", "平均處理時間 · 分鐘／片")) +
    p(L("All three recipes took longer on C-CH2. The matched recipe averages changed little on C-CH1. I wanted to check whether the C-CH2 pattern persisted after accounting for changes on Tools A and B.",
      "C-CH2 的三種配方平均都處理得更久，C-CH1 各配方的平均時間則變動很小。接下來，我想確認把 A、B 的同期變化納入比較後，C-CH2 的變慢是否仍然明顯。"));
}

export function caseStudy(site, { findings: a, recipe_lot_counts: lotCounts }, sample) {
  const { step1, decomposition: d, h3, h2_by_chamber: chamber, h4_first_signal: signal } = a;
  const gap = step1.baseline_mean - step1.window_mean;
  const outputDrop = pct(gap / step1.baseline_mean);
  const ciLow = fmt(-step1.hac_shift.ci_high);
  const ciHigh = fmt(-step1.hac_shift.ci_low);
  const threshold = fmt(step1.baseline_mean - 2 * step1.baseline_sd, 2);
  const base = L("Baseline", "基準期");
  const window = L("Investigation", "查詢期");
  const metric = L("Metric", "指標");
  const stateUnit = L("chamber-hours/day", "腔體小時／日");
  const comparisonColumns = [metric, base, window, L("Change", "變化")];
  const timeTable = table(comparisonColumns, [[L("Productive time", "生產時間"),
    d.prod_h_base.toFixed(2), d.prod_h_win.toFixed(2), "−" + (d.prod_h_base - d.prod_h_win).toFixed(2) + " (" + delta(d.prod_h_win / d.prod_h_base - 1) + ")"
  ]], L("Daily average across both chambers", "兩個腔體每日平均") + " · " + stateUnit);
  const snapshot = sample?.pkg;
  const unavailable = p(L("The Tool C / 7-day package is currently unavailable.", "目前無法讀取 Tool C 七天資料包。"));
  const { kpi_baseline: before, kpi_window: after } = snapshot?.descriptive ?? {};
  const throughputTable = before && after ? table(comparisonColumns, [[L("Throughput", "生產速率"),
    before.throughput_wph.toFixed(4), after.throughput_wph.toFixed(4), delta(after.throughput_wph / before.throughput_wph - 1)
  ]], L("Tool C throughput", "Tool C 生產速率") + " · " + L("wafers/productive chamber-hour", "片／生產腔體小時")) : unavailable;
  const slower = (chamber["C-CH2"].pct * 100).toFixed(2) + "%";
  const siblingEffect = (chamber["C-CH1"].pct * 100).toFixed(3) + "%";
  const dates = window => window.start + " – " + window.end;
  const contributors = [
    L("Productive time", "生產時間"), L("Recipe and chamber mix", "配方與腔體組成"),
    L("Same-recipe speed · C-CH1", "同配方處理速度 · C-CH1"), L("Same-recipe speed · C-CH2", "同配方處理速度 · C-CH2")
  ];
  const allocations = Object.values(a.allocation_wafers_per_day);
  const scenarios = Object.values(a.scenarios);
  const allocationTotal = allocations.reduce((total, value) => total + value, 0);
  const scenarioTotal = scenarios.reduce((total, value) => total + value, 0);
  const chartNotes = [
    ["Daily output by tool. C fell on all seven days; A and B had smaller period-to-period changes.",
      "每日產出。Tool C 在查詢期的七天都低於基準平均兩個標準差；Tool A、B 的期間平均變動較小。"],
    ["The original chart shows the contributions to the gap in log points.",
      "原圖以對數點數呈現各因素對產出差距的貢獻。"],
    ["Recipe-adjusted process time crossed its EWMA limit in C-CH2 on November 24. C-CH1 did not signal.",
      "扣除配方差異後，C-CH2 的處理時間於 11 月 24 日超出 EWMA 管制界線；C-CH1 未觸線。"],
    ["Daily mean pressure deviation and its EWMA for C-CH1 and C-CH2, with historical control limits.",
      "C-CH1 與 C-CH2 的每日平均壓力偏差、EWMA 與歷史管制界線。"]
  ];
  const chartSizes = [[995, 439], [1147, 359], [1104, 379], [1095, 379]];
  const chart = i => {
    const href = "./" + site.case_study.figures[i].src;
    const note = L(...chartNotes[i]);
    return '<div class="case-figure">' + figure(href, note, note, ...chartSizes[i]) +
      link(href, L("Open original chart", "查看原尺寸圖表") + " ↗") + '</div>';
  };
  const framework = [
    L("Confirm the problem", "確認問題"),
    L("Break down the problem", "拆解問題"),
    L("Form and test hypotheses", "建立並檢驗假設"),
    L("Quantify the impact", "量化影響"),
    L("Recommend improvements", "提出改善建議"),
    L("Validate and improve", "驗證與持續改善")
  ];
  const step = (i, content) => '<li><article class="panel stack"><h3>' + (i + 1) + '. ' +
    E(framework[i]) + '</h3>' + content + '</article></li>';
  const handoff = (href, en, zh) => '<div class="actions">' + link(href, L(en, zh), "button") + '</div>';
  return title(L("Tool C productivity investigation", "Tool C 產出下降調查"),
    L("I use synthetic equipment data to show how I think through an investigation after an engineer reports a problem.",
      "我用合成設備資料示範接到工程師回報後的思考分析過程。")) +
    section(L("Simulated scenario", "模擬情境"),
      p(L("An engineer noticed that Tool C was processing fewer wafers per day over the past week and asked me to find out why.",
        "工程師發現 Tool C 最近一週每天處理的晶圓變少，希望找出原因。")) +
      dl([[L("Reported week", "回報期間"), dates(a.window)], [L("Historical baseline", "歷史基準"), dates(a.baseline_window)]])) +
    section(L("My analysis framework", "我的分析框架"),
      '<ol class="analysis-framework" role="list">' + framework.map((name, i) =>
        '<li><strong>' + E(name) + '</strong>' +
        (i < framework.length - 1 ? '<span class="framework-arrow" aria-hidden="true"></span>' : '') + '</li>').join("") + '</ol>') +
    section(L("How I investigated Tool C", "實際分析過程"), '<ol class="case-steps" id="methodology">' +
      step(0, p(L("Is the drop unusual for Tool C? I wanted the last seven days of output, a longer baseline to estimate normal variation, and data from A and B on the same dates to check whether the change was shared.",
        "Tool C 的產出下滑是日常波動，還是真的出現異常？我想先看最近七天的每日產出，再用較長的歷史基準估計平常波動，並比對 A、B 的同期紀錄。")) +
        p(L("I would normally pull equipment records from several tables, align the reporting periods and calculate the metrics. With the AI Engineering Assistant, I can get the initial operational data and metrics in a single request.",
          "我通常得從不同資料表取出設備紀錄、對齊期間，再計算各項指標。但有了 AI 工程助理，我可以用一句話取得初步整理好的營運資料。")) +
        handoff("#equipment-case", "Open the assistant with the Tool C / 7-day question", "到工程助理查詢 Tool C 最近七天的資料") +
        p(L("Review the prefilled question and submit it. The simulated Analyst role can open the package and export its CSV.",
          "請確認預填問題後送出。使用 Analyst 模擬角色即可查看資料包與匯出 CSV。")) +
        chart(0) +
        p(L(`Compared with its historical baseline (October 27–November 23) and with Tools A and B over the same dates, Tool C showed an unusual drop in output from November 24 to 30. It produced an estimated ${fmt(gap)} fewer wafers per day on average, a ${outputDrop} drop (95% HAC confidence interval for the mean decline: ${ciLow} to ${ciHigh} fewer wafers per day).`,
          `對照歷史基準（10/27–11/23）與同期機台（Tool A、B），Tool C 在 11/24–11/30 期間出現明顯異常減產，平均每天少產出 ${fmt(gap)} 片，降幅約 ${outputDrop}（HAC 校正後的 95% 信賴區間為每日少 ${ciLow} 至 ${ciHigh} 片）。`)) +
        p(L(`Starting November 24, all seven daily totals fell below the historical mean minus two standard deviations, a daily reference of about ${threshold} wafers. Over the same period, average output fell by ${pct(-step1.other_tools_change.A)} on Tool A and ${pct(-step1.other_tools_change.B)} on Tool B.`,
          `自 11 月 24 日起，Tool C 連續七天的產出都低於歷史平均減兩個標準差的單日參考界線（約 ${threshold} 片），而 Tool A、B 的同期平均產出僅下降 ${pct(-step1.other_tools_change.A)} 與 ${pct(-step1.other_tools_change.B)}。`)) +
        p(L("The data show a sustained, abnormal decline in Tool C’s output, so I’ll focus the rest of my investigation on Tool C to understand what caused the decline.",
          "因為從數據發現 Tool C 出現持續異常減產，所以接下來我會把調查集中在 Tool C，找出產出下降的原因。"))) +
      step(1, p(L("I broke the drop in output into two questions using the relationship between production time and throughput.",
        "我從產出、生產時間與生產速率的關係出發，把減產拆成兩個問題。")) +
        formula(mathText(L("Output", "產出")) + '<mo>=</mo>' + mathText(L("Productive Time", "生產時間")) +
          '<mo>×</mo>' + mathText(L("Throughput", "生產速率"))) +
        p(L("Productive time and throughput multiply, so I treat their percentage declines separately.",
          "生產時間與生產速率是相乘關係，兩項降幅不能直接相加。")) +
        heading(4, "Did productive time decrease?", "生產時間是否減少？") +
        p(L("I added the time both chambers spent in the PRODUCTIVE state and compared daily averages across the two periods.",
          "我從設備狀態紀錄加總兩個腔體處於 PRODUCTIVE（生產）狀態的時數，再比較兩段期間的每日平均。")) +
        timeTable +
        p(L("Compared with the baseline period, Tool C spent less time in production during the query period. My next question is what caused that reduction.",
          "對比基準期，Tool C 查詢期的生產時間確實減少，因此接下來我想確認是甚麼導致生產時間減少？")) +
        heading(4, "Did throughput fall?", "生產速率是否降低？") +
        p(L("I divided each period’s total wafer output by its total productive chamber-hours to compare how much Tool C produced while it was running.",
          "我用各期的總晶圓產出除以總生產腔體時數，比較 Tool C 實際生產時的速率。")) +
        formula(mathText(L("Throughput", "生產速率")) + '<mo>=</mo><mfrac>' + mathText(L("Output", "產出")) +
          mathText(L("Productive Time", "生產時間")) + '</mfrac>') +
        throughputTable +
        (before && after ? p(L(`As supporting evidence, mean processing time per wafer rose from ${before.avg_process_min.toFixed(4)} to ${after.avg_process_min.toFixed(4)} minutes.`,
          `平均每片晶圓的處理時間也從 ${before.avg_process_min.toFixed(4)} 分鐘增至 ${after.avg_process_min.toFixed(4)} 分鐘。`)) +
          p(L("Compared with the baseline period, Tool C’s throughput was lower during the query period. My next question is what caused that decline.",
            "對比基準期，Tool C 查詢期的生產速率確實降低，因此接下來我想確認是甚麼導致生產速率降低？")) +
          p(L("I explored the two questions in parallel, using the state logs for productive time and the recipe and wafer records for throughput.",
            "我並行探索這兩個問題：用設備狀態紀錄查生產時間，用配方與逐片處理紀錄查生產速率。")) +
          timeExploration(snapshot, base, window, stateUnit) + throughputExploration(snapshot, lotCounts, base, window) +
          p(L("The comparisons pointed to material waits, a shift toward longer recipes and longer same-recipe runs on C-CH2. I carried those observations into the hypothesis tests.",
            "描述性比較讓我找到三條線索：待料增加、長配方占比上升，以及 C-CH2 的同配方處理時間變長。接下來，我用正式檢驗確認這些現象是否有進一步的證據支持。")) : "")) +
      step(2, p(L("I used the observations from Step 2 to form three hypotheses. I tested changes in recipe mix and processing time as parallel explanations for the drop in throughput.",
        "我根據第二步的數據建立三項假設。配方組成與處理時間是生產速率分支的兩個並行方向，各自檢驗。")) +
        heading(4, "H1 · Less productive time may coincide with more material waits", "H1 · Tool C 的生產時間減少，可能與待料時間增加有關") +
        p(L("Tool C’s material waits rose to more than twice their baseline, while both kinds of downtime fell. I compared the change on Tool C with changes on Tools A and B to see whether the pattern was concentrated on Tool C.",
          "Tool C 的每日待料時數超過基準期的兩倍，兩種停機時數都減少了。我將 Tool C 的前後變化與 A、B 的同期變化比較，確認這個現象是否主要集中在 Tool C。")) +
        p(L("I used chamber-day difference-in-differences with chamber and date fixed effects and standard errors clustered by date. I estimated separate changes in the share of observed, known state time spent producing and in the hours spent waiting for material.",
          "我以腔體日為單位做雙重差分（DiD），納入腔體與日期固定效果，標準誤按日期分群。生產占比以已知狀態時數為分母，並與待料時數分別估計。")) +
        p(L("Compared with the change on A and B, Tool C’s productive share fell by 6.7 percentage points (p=0.039) and its material waits rose by about 2.91 hours per chamber-day. The downtime estimates did not support an increase.",
          "相對 A、B 的同期變化，Tool C 的生產時數占比下降 6.7 個百分點（p=0.039），待料增加約 2.91 小時／腔體日。停機的估計結果未支持時數增加。")) +
        p(L("The comparison depends on A and B providing a reasonable reference trend. The two estimates support investigating material waits, but leave their independent effect and the reason for the waits unresolved.",
          "解讀結果時，須考量 A、B 的趨勢能否作為合理對照。兩項估計支持優先查證待料，但待料對生產時間的獨立影響，以及待料為何增加，仍待查證。")) +
        heading(4, "H3 · The lot mix may have shifted toward longer recipes", "H3 · 批次組成可能轉向較耗時的配方") +
        p(L("R-L accounted for a larger share of Tool C’s lots in Step 2. I used a chi-square test on lot counts across all three recipes to check whether the overall distribution differed between periods. The test treats lots as independent and requires sufficient expected counts.",
          "第二步顯示 Tool C 的 R-L 批次占比上升。我用三種配方的批次數做卡方檢定，確認兩期整體分布是否有差異。檢定以各批次彼此獨立且期望次數足夠為前提。")) +
        p(L(`The distributions differed (χ²=${fmt(h3.chi2)}, df=${h3.dof}, p=${h3.p_value.toPrecision(2)}; ${h3.lots_window} query-period lots, smallest expected count ${fmt(h3.min_expected)}). In the concurrent checks, R-L’s share fell on Tool A, and Tool B showed no clear mix shift. I carried the mix shift forward to quantify its contribution in Step 4.`,
          `檢定支持兩期配方分布有差異（χ²=${fmt(h3.chi2)}、df=${h3.dof}、p=${h3.p_value.toPrecision(2)}，查詢期 ${h3.lots_window} 批，最小期望次數 ${fmt(h3.min_expected)}）。同期比較顯示，Tool A 的 R-L 占比下降，Tool B 的配方分布沒有明顯變化。至於組成變化對產出的影響有多大，我留到第四步估算。`)) +
        heading(4, "H2 · One chamber may have slowed on the same recipes", "H2 · 同配方處理變慢可能集中在特定腔體") +
        p(L("The three recipe averages increased on C-CH2 and barely moved on C-CH1. I adjusted wafer processing times using the fleet baseline for each recipe, averaged the log index within each chamber-day, and compared each C chamber separately with A and B using DiD with chamber and date fixed effects.",
          "第二步顯示，C-CH2 三種配方的平均處理時間都增加，C-CH1 的變動則很小。我用各配方在全機台的基準期平均校正逐片處理時間，把對數指標彙整到腔體日，再以腔體與日期固定效果的 DiD，分別比較 Tool C 各腔體與 A、B 的變化。")) +
        p(L(`Relative to A and B, the adjusted processing time rose by ${slower} on C-CH2 (p=0.000022). The C-CH1 estimate was +${siblingEffect} (p=0.69), which gives little evidence of a shift there. Interpretation depends on comparable trends and enough observations for each recipe.`,
          `相對 A、B 的同期變化，C-CH2 的配方校正後處理時間增加 ${slower}（p=0.000022）。C-CH1 的估計值為 +${siblingEffect}（p=0.69），證據未顯示明確變化。解讀時須考量對照趨勢是否可比，以及各配方是否有足夠觀測值。`)) + chart(2) +
        p(L("Because the recipe-adjusted slowdown was concentrated in C-CH2, I looked for equipment signals on that chamber that changed around the same time.",
          "因為校正配方差異後，處理時間增加主要集中在 C-CH2，所以我接著排查這個腔體的設備紀錄，看看同一期間是否也出現異常訊號。")) +
        heading(4, "H4 · Did C-CH2 pressure also deviate during the slowdown?", "H4 · C-CH2 是否在處理速度降低的期間出現壓力異常？") +
        p(L("I started with pressure because the chamber’s control loop regulates it around a recipe setpoint. The sensor summaries include both the measurement and its setpoint, so I could check whether C-CH2 drifted away from the target.",
          "我先查腔體壓力，因為設備會依配方設定值控制腔壓。感測摘要同時記錄實測值與設定值，讓我可以檢查 C-CH2 在變慢期間，維持目標壓力的情況是否有變化。")) +
        handoff("#knowledge-case", "Look up how chamber pressure is controlled", "到工程助理查詢腔體壓力如何控制") +
        p(L("For each chamber and day, I averaged valid readings of measured pressure minus setpoint (mTorr). I compared November 24–30 with each chamber’s own October 27–November 23 baseline, using C-CH1 as the sibling comparison and Tools A and B as fleet context.",
          "我用實測壓力減去設定值（mTorr），排除空值與無效讀值，再按腔體與日期取平均。我以各腔體 10/27–11/23 的紀錄作為基準，檢查 11/24–11/30 的變化，並參考同機台的 C-CH1 與 Tool A、B 的同期結果。")) +
        p(L("I used an exponentially weighted moving average (EWMA) to make sustained shifts easier to see amid daily noise. It weights recent readings more heavily (λ=0.2), with time-varying limits based on each chamber’s baseline mean and variability (limit multiplier 3).",
          "為了從日常波動中辨認持續偏移，我用指數加權移動平均（EWMA），讓近期讀值占較高權重（λ=0.2）。各腔體的管制界線隨時間調整，依自身基準期的平均與變異估計（界線倍率為 3）。")) + chart(3) +
        p(L(`C-CH2 first crossed its pressure limit on ${signal["C-CH2"]}, the first day of the slowdown window. C-CH1 did not cross on days with readings, and neither did the chambers on A or B. C-CH1 lacked 256 run sensor summaries on November 27, so I could not assess its pressure that day.`,
          `C-CH2 的壓力偏差於 ${signal["C-CH2"]} 首次超線，正好是變慢期間的第一天。C-CH1 有讀值的日期未觸線，Tool A、B 的腔體也未觸線。C-CH1 在 11 月 27 日缺少 256 筆感測摘要，當天的腔壓狀況仍未知。`)) +
        p(L("The chart identified an unusual pressure signal on the same chamber and around the same time as the slowdown. That timing gave me a reason to check whether the two measures were associated.",
          "管制圖顯示，壓力異常與處理變慢出現在同一個腔體、相近的期間。這讓我想進一步確認，兩項指標是否有關聯。")) +
        heading(4, "H4.1 · Did wafers take longer when pressure deviation was higher?", "H4.1 · 壓力偏差越大時，晶圓處理時間也越長嗎？") +
        p(L("I first paired C-CH2’s daily mean pressure deviation with its daily mean log index of recipe-adjusted processing time. Spearman correlation compares the ranks of the seven chamber-day pairs after the signal, so I could check whether the two measures rose together without assuming a straight-line relationship.",
          "我先把 C-CH2 的每日平均壓力偏差，與當天配方校正後處理時間的平均對數指標配對。觸線起共有七組腔體日資料，我用 Spearman 相關比較兩項指標的排名，確認是否一起升高，無須假設兩者呈線性關係。")) +
        p(L("The daily ranks matched exactly (ρ=1.00). Both measures could have drifted upward over the same days, so I needed to check whether the pattern held among wafers processed on the same date.",
          "七天的排名完全一致（ρ=1.00）。但兩項指標可能只是隨日期一起上升，因此我接著比較同一天內處理的晶圓，看看這個關係是否仍然存在。")) +
        p(L("I matched individual runs to their pressure summaries and regressed the recipe-adjusted log time index on measured minus setpoint pressure. I included date and recipe fixed effects and clustered standard errors by lot to account for similarities within a batch.",
          "我按逐片處理紀錄配對感測摘要，用壓力偏差解釋配方校正後的處理時間對數指標。迴歸納入日期及配方固定效果，並按批次分群計算標準誤，考量同批晶圓的相似性。")) +
        p(L("Across 1,555 wafers, the estimated coefficient was +0.00139 log points per mTorr (p=0.206). With date and recipe differences accounted for, the evidence was insufficient to establish an association. I kept pressure as a lead for equipment engineering. What caused C-CH2 to slow remains open.",
          "1,555 片晶圓的估計係數為每 mTorr +0.00139 個對數單位（p=0.206）。控制日期和配方差異後，證據仍不足以確認兩者有關。我把壓力保留為設備工程調查的線索，C-CH2 變慢的原因仍待查證。")) +
        p(L("I observed less productive time alongside longer material waits, and the fleet comparison supported a drop in productive share. The throughput tests supported a shift in the recipe distribution and longer recipe-adjusted processing times on C-CH2. Before deciding what to investigate first, I needed to estimate how much each observed change contributed to Tool C’s output gap.",
          "我觀察到生產時間減少、待料增加，與其他機台的比較也支持生產時數占比下降。生產速率分支的檢驗則支持配方分布改變，以及 C-CH2 校正後的處理時間增加。要決定哪些問題優先查，我還得估算各項變化占 Tool C 產出差距多少。"))) +
      step(3, heading(4, "How much did each observed change contribute to the output gap?", "各項已觀察到的變化，分別占 Tool C 產出差距多少？") +
        p(L("The wafer averages rose as the mix shifted and same-recipe runs took longer. To distinguish those two sources of extra minutes per wafer, I used shift-share on the share of wafers in each recipe–chamber combination and its mean processing time.",
          "平均每片處理時間增加，同時伴隨配方組成改變與同配方變慢。為了拆開這兩項變化，我用份額分解（shift-share），比較各配方與腔體組合的晶圓占比及平均處理時間。")) +
        p(L("Changing the mix first at baseline speeds attributed 0.462 extra minutes per wafer to mix and 0.161 to within-recipe times. Reversing the order gave 0.485 and 0.137 minutes. The shares depend on the order because the wafer mix and processing times change together.",
          "先固定基準期速度、換入查詢期組成，得到每片增加 0.462 分鐘來自組成、0.161 分鐘來自同配方時間。反過來算則為 0.485 與 0.137 分鐘。晶圓占比與處理時間同時變動，因此分攤結果會隨順序而異。")) +
        p(L("To express the observed daily gap in wafers, I used the log shares of the output change. This accounts for productive time and throughput multiplying: I separate productive time, then recipe–chamber mix at baseline speeds, then within-recipe speed at the observed mix.",
          "為了把已觀察到的每日產出差距換算成各因素的片數，我依各因素對產出變動的對數占比來分攤。生產時間與生產速率是相乘關係，我依序拆出生產時間、基準速度下的配方與腔體組成，以及查詢期組成下的同配方速度。")) + chart(1) +
        table([L("Contributor", "因素"), L("Observed gap · wafers/day", "觀察差距（片／日）")],
          [...contributors.map((label, i) => [label, allocations[i].toFixed(5)]), [L("Total observed gap", "觀察差距合計"), gap.toFixed(5)]],
          L("Allocation of the observed output gap", "已觀察產出差距的分攤")) +
        p(L(`The original allocations total ${allocationTotal.toFixed(5)} wafers/day, about ${Math.abs(allocationTotal - gap).toFixed(5)} above the observed gap. This small difference arises because reconstructing output from productive hours and mean minutes per wafer yields slightly different daily totals from the wafer counts.`,
          `依原始分攤估計，各因素合計每日 ${allocationTotal.toFixed(5)} 片，比觀察差距多約 ${Math.abs(allocationTotal - gap).toFixed(5)} 片。這個微小差異來自用生產時數與每片平均處理時間反推產出，與直接按晶圓片數統計的結果略有差距。`)) +
        heading(4, "What would output look like if one factor returned to baseline?", "若只有一項因素回到基準，產出會差多少？") +
        p(L("To gauge one change at a time, I restored each factor to its baseline in turn and held everything else at the query-period values. The estimate for each scenario is its gain relative to the observed query period.",
          "為了估算單獨改變一項因素的差異，我每次只把一項因素調回基準、其餘維持查詢期水準，再比較該情境與查詢期實際產出的差距。")) +
        table([L("Restored factor", "調回基準的因素"), L("Estimated gain · wafers/day", "估計增加（片／日）")],
          contributors.map((label, i) => [label, scenarios[i].toFixed(5)]), L("Separate baseline-restoration scenarios", "各自獨立的單因素情境")) +
        p(L(`The arithmetic sum of the separate scenarios is ${fmt(scenarioTotal)} wafers/day, ${fmt(a.interaction_wafers_per_day)} below the observed gap. That difference reflects interactions in the calculation. A combined change would need its own estimate, and real gains would have to be measured after action.`,
          `各情境的算術合計為每日 ${fmt(scenarioTotal)} 片，與觀察差距相差 ${fmt(a.interaction_wafers_per_day)} 片。這反映因素在計算中的交互影響。若同時改變多個因素，須另行估算；實際改善則要等採取行動後量測。`)) +
        p(L("Mix and productive time explain the largest shares of the observed gap. To decide what to do first, I also considered how strong the evidence was, what each team could verify or change, and which causes remained open.",
          "配方與腔體組成、生產時間占了較大的差距。安排後續行動時，我還要看證據有多強、各團隊能查證或處理哪些問題，以及哪些原因仍待確認。"))) +
      step(4, list([
        L("Production planning. The recipe–chamber mix accounted for 56.6 wafers/day of the gap, and R-L rose from 20.1% to 34.6% of lots. I would check with planning whether demand or the schedule explains the shift. If it does, I would adjust output expectations to reflect the planned mix and use those expectations to assess any remaining loss.",
          "生產規劃。配方與腔體組成分攤了每日 56.6 片，長配方 R-L 的批次占比也從 20.1% 升至 34.6%。我會先和規劃團隊核對排程與需求。若屬計畫內變化，就按實際組成調整產出預期，再看是否還有額外的效率損失。"),
        L("Operations and scheduling. Productive time accounted for 50.1 wafers/day, and material waits rose even in the comparison with A and B. I would review material delivery, scheduling and dispatch records with operations to find when and where the waits arose, then use NO_MATERIAL hours and productive share to check any changes.",
          "營運與派工。生產時間分攤了每日 50.1 片，相對 A、B 的同期變化，Tool C 的待料也增加。我會和營運團隊核對供料、排程及派工紀錄，查清楚等待發生在何時、哪個環節，再用待料時數與生產時數占比驗證後續處置。"),
        L("Equipment engineering. The recipe-adjusted slowdown was concentrated in C-CH2, whose speed component accounted for 19.6 wafers/day. I would ask engineers to verify the timing and comparability of those runs against C-CH1 and the fleet on the same recipes, using their baseline differences as a reference.",
          "設備工程。校正配方後的變慢集中在 C-CH2，其速度變化分攤了每日 19.6 片。我會請設備工程師核對 C-CH2 處理變慢的時間與紀錄，參考基準期差距，再以相同配方比對 C-CH1 與其他機台的腔體。"),
        L("Equipment engineering and data. C-CH2 signalled on pressure, and the within-day test was inconclusive. I would verify sensor calibration and data quality with both teams before comparing the timing of the pressure and process-time changes again.",
          "設備工程與資料。C-CH2 的壓力超線，但日內比較的證據不足。我會請兩個團隊先核對感測器校正與讀值品質，再把壓力偏差和處理時間放在同一時間軸上查證。"),
        L("Data. C-CH1’s November 27 gap limited the chamber comparison. I would work with the data team to address the missing sensor summaries and any state-log coverage gaps, then verify coverage during follow-up.",
          "資料。C-CH1 在 11 月 27 日缺少感測摘要，限制了同機台比較。我會和資料團隊處理感測摘要缺漏及狀態紀錄的涵蓋問題，再於追蹤期間確認資料是否完整。")
      ], true) +
        p(L("I would start with planning and material waits: both have substantial allocations and records the teams can review. C-CH2 is the focus for equipment engineering, with pressure checks and data coverage supporting that investigation. The order reflects evidence and next actions. Estimating return on investment would require costs and measured gains.",
          "我會先核對生產計畫與待料，因為兩者占的差距較大，也有紀錄可供各團隊查證。設備調查集中在 C-CH2，並以壓力訊號查證和資料品質檢查輔助。這是調查順序，投資報酬仍須有成本及實測改善幅度才能估算。"))) +
      step(5, p(L("Once a team acts on a verified issue, I would collect 14 full days to see whether the targeted metric improves and Tool C’s output recovers. I would compare with the 28-day historical baseline and use Tools A and B over the same dates to help distinguish fleet-wide changes from changes specific to Tool C.",
        "等團隊查證問題並採取行動後，我會收集完整 14 天的資料，確認對應指標是否改善、Tool C 的產出是否回升。我會對照 28 天歷史基準，並比對 Tool A、B 的同期變化，分辨是多台機台共同變動，還是主要發生在 Tool C。")) +
        list([
          L("Track daily wafer output as the overall outcome and keep recipe mix as context for changes in planned demand.", "以每日晶圓產出衡量整體結果，同時記錄配方組成，解讀計畫需求變化帶來的影響。"),
          L("Track productive hours and their share alongside material-wait hours to see whether reduced waits free up time for production.", "一起追蹤生產時數、生產時數占比與待料時數，確認若待料減少，是否有更多時間用於生產。"),
          L("Track same-recipe processing time by chamber, so a shift in mix does not mask a speed change on C-CH2.", "按腔體追蹤同配方處理時間，避免組成變動掩蓋 C-CH2 的速度變化。"),
          L("Monitor pressure deviation as an open lead and check sensor and state-log coverage before interpreting trends, given the gap on C-CH1.", "把壓力偏差列為待查的監控線索。由於 C-CH1 曾缺少感測摘要，解讀趨勢前先核對感測與狀態紀錄的涵蓋率。")
        ]) +
        p(L("I would use EWMA charts with limits from a stable baseline to monitor sustained changes. The 14-day plan has an estimated minimum detectable difference of 57.9 wafers/day (10.1%), under the assumptions in the appendix. This is the sensitivity of the comparison. Follow-up data have yet to be collected.",
          "我會用穩定基準期設定 EWMA 界線，持續監控指標是否偏移。按附錄的假設，14 天計畫的最小可偵測差距約為每日 57.9 片（10.1%），代表這項比較的靈敏度。改善後的資料尚未收集。"))) + '</ol>') +
    section(L("Technical appendix","技術附錄"),
      detail(L("Methods and assumptions", "方法與假設"),
        list([
          L("Minimum detectable change assumes approximately normal daily output, two-sided α=0.05 and 80% power. Baseline SD 46.1 wafers/day and lag-one autocorrelation 0.31 inform an AR(1)-style variance adjustment.",
            "最小可偵測變化假設日產出近似常態、雙尾 α=0.05、80% 檢定力。以基準標準差每日 46.1 片、落後一期自相關 0.31 做 AR(1) 型變異數調整。"),
          L("The primary analysis uses historical and fleet observations. Ground truth is opened only after Steps 1–6.", "六步分析使用歷史與同期設備資料。做完主分析後才開啟模擬真值，比對推論與資料生成設定。"),
          L("H2 uses recipe adjustment and day/chamber fixed effects relative to A/B. Estimates rely on reasonable comparison trends and sufficient recipe support.", "H2 先校正配方，再納入日期與腔體固定效果、以 A 與 B 為對照。解讀結果時須考量其趨勢是否可比，以及各配方是否有足夠資料。"),
        ])) +
      detail(L("Synthetic ground truth comparison", "模擬真值比對"),
        p(L("After completing the investigation, I compared my findings with the simulator settings to see which injected changes the analysis picked up.",
          "做完六步分析後，我才比對模擬器設定，檢查分析辨認出哪些預先植入的變化。")) + p(
          L("The simulation uses a shared driver for H4 and H2 with no pressure-to-speed causal link. A same-day simulation with H1–H3 switched off recovers 133.6 wafers/day. The H1, H2 and H3 individual recoveries are 64.9, 14.3 and 37.9 wafers/day. These use the same random streams and differ from estimates based on historical observations.",
            "模擬器讓 H4 與 H2 共用一項驅動因素，未設定壓力造成處理變慢。以相同亂數序列重跑同一期間，關閉 H1–H3 後每日多出 133.6 片。逐項關閉 H1、H2、H3 時，則分別多出 64.9、14.3、37.9 片。這些數字來自模擬設定，和用歷史觀察估出的片數有不同基準。"))) +
      '<div class="actions">' + link("./case-study/report.html", L("English Findings Report","英文分析報告") + " ↗") +
      link("./case-study/notebook.html", L("View Jupyter Notebook","查看 Jupyter Notebook") + " ↗") +
      link(source("analytics/tool_productivity_investigation.ipynb"), L("GitHub source","GitHub 原始碼") + " ↗") + '</div>');
}
