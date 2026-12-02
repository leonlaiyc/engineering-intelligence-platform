import { E, L, copy, p, detail, list, link, table, dl, fmt, pct, delta, timeline, json } from "./ui.js";

const cache = new Map();
const small = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const tens = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const chinese = "零一二三四五六七八九";

function numberFrom(text) {
  if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text);
  const words = text.toLowerCase().split(/[ -]/);
  if (words.length === 1 && small.includes(words[0])) return small.indexOf(words[0]);
  if (tens.includes(words[0])) return tens.indexOf(words[0]) * 10 + (words[1] ? small.indexOf(words[1]) : 0);
  const normalized = text.replace(/[兩两]/g, "二").replace("〇", "零");
  if (normalized.length === 1 && chinese.includes(normalized)) return chinese.indexOf(normalized);
  const [a, b] = normalized.split("十");
  if (b !== undefined) return (a ? chinese.indexOf(a) : 1) * 10 + (b ? chinese.indexOf(b) : 0);
  return null;
}

export function parseEquipment(input) {
  const q = input.normalize("NFKC").toLowerCase().replaceAll("−", "-");
  const tools = new Set();
  const withoutTools = q.replace(/(?:\b(?:tool|equipment)\b[\s_:#-]*|(?:機台|設備|機器)\s*)([a-z]|[a-z]*\d+[a-z0-9]*)\b|\b([a-z])\s*(?:機台|設備)/g,
    (_, prefix, suffix) => {
      tools.add(prefix ?? suffix);
      return " @ ";
    });
  for (const match of withoutTools.matchAll(/(?:@|\b[a-z]\b)\s*(?:[,/&、]|and\b|or\b|和|與|及|或|到|至|[-–—~])\s*([a-z])\b/g)) {
    tools.add(match[1]);
  }

  const english = tens.filter(Boolean).map(t => t + "(?:[ -](?:" + small.slice(1, 10).join("|") + "))?").concat(small).join("|");
  const digits = "[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
  const hanDigits = "[零〇一二兩两三四五六七八九十]+";
  const number = `(?:${digits}|(?:negative\\s+|minus\\s+)?\\b(?:${english})\\b|[負负]?${hanDigits}(?:[點点]${hanDigits})?)`;
  const unit = "(?:days?\\b|d\\b|weeks?\\b|天|日|週)";
  const connector = "(?:and\\b|or\\b|to\\b|through\\b|至|到|或|和|及|與|[,/、~–—-])";
  const sharedUnit = new RegExp(`${number}\\s*(?:${unit})?\\s*${connector}\\s*${number}\\s*${unit}`);
  const durations = [...withoutTools.matchAll(new RegExp(`(${number})\\s*(${unit})|(last|past|previous)\\s+(week|month)\\b|上週|最近一個月`, "g"))];
  if (tools.size > 1 || durations.length > 1 || sharedUnit.test(withoutTools) ||
      /\d{4}[-/]\d{1,2}[-/]\d{1,2}|(?:between|up to|less than|at least|at most|more than)\s|(?:不超過|至少|最多|以上|以下)/.test(withoutTools)) {
    return { error: "AMBIGUOUS_PARAMETERS" };
  }
  const tool = [...tools][0]?.toUpperCase();
  const duration = durations[0];
  let days = null;
  if (duration?.[1]) {
    const raw = duration[1];
    const negative = /^(?:negative\s+|minus\s+|[負负])/.test(raw);
    const quantity = raw.replace(/^(?:negative\s+|minus\s+|[負负])/, "");
    const value = /^[-+.\d]/.test(quantity) ? Number(quantity) : numberFrom(quantity);
    days = value === null || /[.點点]/.test(quantity) || !Number.isInteger(value) ? NaN :
      value * (negative ? -1 : 1) * (/week|週/.test(duration[2]) ? 7 : 1);
  } else if (duration) {
    days = /month|月/.test(duration[0]) ? 30 : 7;
  }
  if (tool && !["A", "B", "C"].includes(tool)) return { error: "INVALID_EQUIPMENT" };
  if (days !== null && (!Number.isInteger(days) || days < 1 || days > 30)) return { error: "INVALID_TIME_RANGE" };
  if (!tool || days === null) return { error: "CLARIFICATION_REQUIRED" };
  return { tool, days };
}

export async function loadPackage(tool, days) {
  if (!cache.has(tool)) cache.set(tool, json("./data/tool-" + tool + ".json").catch(error => {
    cache.delete(tool);
    throw error;
  }));
  const data = await cache.get(tool);
  const pkg = data.packages[days];
  const start = pkg.baseline_window?.start ?? pkg.window.start;
  return {
    pkg,
    daily: data.daily.filter(row => row.day >= start),
    sensors: data.sensors.filter(row => row.day >= start),
    csv: data.csv
  };
}

const range = window => window ? window.start + " → " + window.end + " (" + window.days + " " + L("days", "天") + ")" : "—";
const H = (en, zh) => '<h3>' + E(L(en, zh)) + '</h3>';
const qualityLimits = [
  "這些資料由模擬程式產生，只供 Demo 使用。",
  "時間指標是各腔體的時數加總。一台設備的兩個腔體同時生產一小時，合計為兩個腔體小時。",
  "同類設備的配方組成可能不同。若要比較處理速度，請用相同配方。",
  "模擬資料假設晶圓處理不會跨過午夜。"
];

function qualityIssue(issue) {
  const { type, chamber_id: chamber, detail: raw } = issue;
  const parts = raw.match(/^(\d+) runs on (\S+) have no sensor summary$/);
  const gap = raw.match(/^No state or production data (.+) to (.+) \((\d+) min\)$/);
  const count = raw.match(/^\d+/)?.[0];
  if (parts) return L(`${chamber} · ${raw}`, `${chamber} 在 ${parts[2]} 有 ${parts[1]} 筆製程紀錄缺少感測器摘要。`);
  if (gap) return L(`${chamber} · ${raw}`, `${chamber} 從 ${gap[1]} 至 ${gap[2]} 缺少狀態與生產資料，共 ${gap[3]} 分鐘。`);
  if (type === "NULL_VALUES" && count) return L(raw, `計算壓力指標時已排除 ${count} 筆 NULL 讀值。`);
  if (type === "INVALID_VALUES" && count) return L(raw, `計算壓力指標時已排除 ${count} 筆低於 0 mTorr 的無效讀值。`);
  return [type, chamber, raw].filter(Boolean).join(" · ");
}
const definitions = [
  ["output_per_day", "Production output", "每日產出", "wafers/day", "片／日"],
  ["throughput_wph", "Throughput", "生產速率", "wafers/productive chamber-hour", "片／生產腔體小時"],
  ["avg_process_min", "Processing time", "平均處理時間", "min/wafer", "分鐘／片"],
  ["productive_h_per_day", "Productive time", "生產時間", "chamber-hours/day", "腔體小時／日"],
  ["standby_h_per_day", "Standby time", "待機時間", "chamber-hours/day", "腔體小時／日"],
  ["scheduled_down_h_per_day", "Scheduled downtime", "計畫停機", "chamber-hours/day", "腔體小時／日"],
  ["unscheduled_down_h_per_day", "Unscheduled downtime", "非計畫停機", "chamber-hours/day", "腔體小時／日"]
];
const stateNames = {
  PRODUCTIVE: ["Productive", "生產"], STANDBY: ["Standby", "待機"],
  SCHEDULED_DOWN: ["Scheduled down", "計畫停機"], UNSCHEDULED_DOWN: ["Unscheduled down", "非計畫停機"], UNKNOWN: ["Unknown", "未知"]
};

function groupedBars(rows, digit, max, title) {
  const series = (name, value, className) => value == null ? "" :
    '<div>' + E(name) + ' · ' + E(digit(value)) + '<div class="bar-track ' + className +
    '" aria-hidden="true"><i style="width:' + (value / max * 100) + '%"></i></div></div>';
  return '<figure aria-label="' + E(title) + '">' + rows.map(([name, current, baseline]) =>
    '<div class="bar-row"><strong>' + E(name) + '</strong>' +
    series(L("Query", "查詢期"), current, "") + series(L("Baseline", "基準期"), baseline, "baseline") + '</div>').join("") + '</figure>';
}

function performance({ pkg, daily }) {
  const { descriptive: d, window, baseline_window: baseline } = pkg;
  const hist = new Map(d.historical_comparison.rows?.map(r => [r.kpi, r]));
  const compare = definitions.map(([key, label, zh, unit, unitZh]) => {
    const h = hist.get(key);
    return [L(label, zh), L(unit, unitZh), h?.window ?? d.kpi_window[key], h?.baseline, h?.pct_change];
  });
  const fleet = d.comparable_tools.map(c => ["Tool " + c.tool_id, c.window.output_per_day, c.baseline?.output_per_day, delta(c.output_per_day_change)]);
  const chamber = d.chamber_comparison.map(c => [c.chamber_id, c.window.output_per_day, c.baseline?.output_per_day]);
  const scale = Math.max(1, ...[fleet, chamber].flatMap(group => group.flatMap(row => row.slice(1, 3).filter(Number.isFinite))));
  return H("Performance overview", "效能總覽") +
    p(L("Window production total", "查詢期總產出") + " · " + fmt(d.kpi_window.output_wafers, 0) + L(" wafers", " 片")) +
    '<div class="kpis">' + compare.slice(0, 5).map(([name, unit, value, , change]) =>
      '<div class="kpi"><small>' + E(name) + '</small><b>' + E(fmt(value, 2)) + '</b><small>' + E(unit) +
      '</small><small>' + E(delta(change) + L(" vs baseline", " 對基準期")) + '</small></div>').join("") + '</div>' +
    detail(L("Historical comparison with units", "歷史比較與單位"), table(
      [L("Metric", "指標"), L("Unit", "單位"), L("Window", "查詢期"), L("Baseline", "基準期"), L("Change", "變化")],
      compare.map(([name, unit, cur, base, change]) => [name, unit, fmt(cur, 3), fmt(base, 3), delta(change)]),
      L("Historical KPI comparison", "歷史指標比較")), true) +
    H("Daily production output", "每日產出趨勢") +
    timeline(daily, window.start, L("Wafers/day · ", "片／日 · ") + "Tool " + pkg.request.tool_id) +
    detail(L("Daily chart values", "每日圖表數值"), table([L("Date", "日期"), L("Period", "期間"), L("Wafers", "晶圓片數")],
      daily.map(r => [r.day, r.day >= window.start ? L("Query", "查詢期") : L("Baseline", "基準期"), fmt(r.output_wafers, 0)]),
      L("Daily wafer output data", "每日晶圓產出"))) +
    '<div class="split"><div>' + H("Comparable tools", "同類設備") +
    groupedBars(fleet, v => fmt(v) + L(" wafers/day", " 片／日"), scale, L("Tool output", "設備產出")) +
    '</div><div>' + H("Chamber comparison", "腔體比較") +
    groupedBars(chamber, v => fmt(v) + L(" wafers/day", " 片／日"), scale, L("Chamber output", "腔體產出")) + '</div></div>' +
    (baseline ? p(L("Both comparisons use the same output scale and dates. Recipe mix may differ.", "設備與腔體比較使用相同產出刻度及日期。配方組成可能不同。")) : "");
}

function diagnostics({ pkg, sensors }, lang) {
  const A = (en, zh) => copy(en, zh, lang);
  const d = pkg.diagnostic;
  const states = Object.entries(d.state_distribution.window).map(([key,val]) =>
    [L(...stateNames[key]), val, d.state_distribution.baseline?.[key]]);
  const reasonRows = Object.entries(d.standby_reasons.window_h).map(([key,value]) =>
    [key, fmt(value, 3), fmt(d.standby_reasons.baseline_h?.[key], 3)]);
  const windowSensors = sensors.filter(r => r.day >= pkg.window.start);
  return H("Diagnostic data", "診斷相關資料") +
    p(A("Use these observations to guide investigation. They do not establish a root cause.", "這些觀察可用於後續調查，目前無法據此確認根因。")) +
    '<div class="split"><div>' + H("Equipment state distribution", "設備狀態分布") +
    groupedBars(states, pct, 1, L("Share of chamber-hours", "腔體時數占比")) + '</div><div>' +
    H("Recipe distribution", "配方分布") + table([L("Recipe", "配方"), L("Nominal min", "名目分鐘"), L("Query", "查詢期"), L("Baseline", "基準期")],
      d.recipe_distribution.map(r => [r.recipe_id, fmt(r.nominal_process_min), pct(r.share_window), pct(r.share_baseline)]),
      L("Wafer share by recipe", "各配方的晶圓片數占比")) +
    '</div></div>' +
    detail(L("Processing time by chamber and recipe", "各腔體與配方的處理時間"), table(
      [L("Chamber", "腔體"), L("Recipe", "配方"), L("Wafers", "片數"), L("Query min/wafer", "查詢期 分鐘／片"), L("Baseline min/wafer", "基準期 分鐘／片"), L("Change", "變化")],
      d.chamber_recipe_process_time.map(r => [r.chamber_id, r.recipe_id, fmt(r.wafers_window, 0), fmt(r.mean_process_min_window, 3), fmt(r.mean_process_min_baseline, 3), delta(r.pct_change)]),
      L("Processing times by chamber and recipe", "各腔體與配方的處理時間"))) +
    detail(L("Sensor data and pressure deviation", "感測器與壓力偏差") + " (" + windowSensors.length + ")", table(
      [L("Chamber / day", "腔體／日期"), L("Valid", "有效"), L("Mean dev. mTorr", "平均偏差 mTorr"), L("SD mTorr", "標準差 mTorr"), L("Valve % open", "閥門開度 %"), "NULL", L("Invalid", "無效")],
      windowSensors.map(r => [r.chamber_id + " · " + r.day, r.n_valid, fmt(r.pressure_dev_mean, 3), fmt(r.pressure_dev_std, 3), fmt(r.valve_position_mean, 2), r.n_null, r.n_invalid]),
      L("Pressure and valve sensor readings", "壓力與閥門感測紀錄"))) +
    detail(L("Equipment events", "設備事件") + " (" + d.events.length + ")", d.events.length ? table(
      [L("Event", "事件"), L("Chamber", "腔體"), L("Type", "類型"), L("Reason", "原因"), L("Start", "開始"), L("End", "結束")],
      d.events.map(e => [e.event_id,e.chamber_id,e.event_type,e.reason_code,e.start_ts,e.end_ts]), L("Equipment event log", "設備事件紀錄")) : p(L("No recorded events in this window.", "期間內無事件紀錄。"))) +
    detail(L("Standby and downtime reasons", "待機與停機原因"), table([L("Standby reason", "待機原因"), L("Query ch-h", "查詢期腔體時數"), L("Baseline ch-h", "基準期腔體時數")], reasonRows, L("Standby hours by reason", "各待機原因的時數")) +
      p(L("Downtime reason codes are listed in the equipment events table. The historical comparison shows scheduled and unscheduled time per day.", "停機原因代碼見設備事件表。歷史比較列有每日計畫與非計畫停機時數。")));
}

export function equipmentResult(result, lang) {
  const { pkg } = result;
  const q = pkg.data_quality;
  const A = (en, zh) => copy(en, zh, lang);
  const hasStateGap = q.issues.some(issue => issue.type === "STATE_DATA_GAP");
  return '<p lang="' + E(lang) + '">' + E(A("Operational data for Tool ", "營運資料｜Tool ") + pkg.request.tool_id + " · " +
    pkg.request.lookback_days + A(" days through snapshot", " 天，截至快照日")) + '</p>' +
    dl([[L("Window", "查詢期間"), range(pkg.window)], [L("Historical baseline", "歷史基準"), range(pkg.baseline_window)],
      [L("Snapshot", "快照日期"), pkg.data_source.snapshot_date], [L("Dataset", "資料集"), "SYNTHETIC · " + pkg.data_source.dataset_version]]) +
    (q.issues.length ? '<div class="notice warn"><strong>PARTIAL_DATA</strong>' +
      p(L(`Issues for Tool ${pkg.request.tool_id} during ${range(pkg.window)}`, `Tool ${pkg.request.tool_id} 的資料缺漏與排除紀錄（${range(pkg.window)}）`)) +
      list(q.issues.map(qualityIssue)) +
      p(hasStateGap ? L("Output and state-time metrics describe the available records. Check the state gap before comparing production or utilization across periods or tools.",
        "產出與狀態時數按現有紀錄計算。跨期間或跨設備比較產出與利用率時，請把缺少的時段一併考量。") :
        L("Recorded output and state-time metrics remain available. Compare pressure and valve summaries with care when sensor coverage differs across chambers or periods.",
          "仍可使用產出與設備狀態時數。比較不同腔體或期間的壓力與閥門開度時，請先確認感測資料的涵蓋率。")) +
      '<button type="button" data-quality>' + E(L("View data quality", "查看資料品質")) + '</button></div>' : "") +
    '<div class="actions"><button type="button" data-export>' + E(L("Download analysis-ready CSV", "下載分析用 CSV")) + '</button>' +
    link("#dictionary", L("Data dictionary", "資料字典")) + '</div>' +
    '<p id="download-status" class="hint" role="status"></p>' +
    performance(result) + diagnostics(result, lang) +
    '<h3 id="data-quality" tabindex="-1">' + E(L("Data quality", "資料品質")) + '</h3>' +
    p(q.status + " · " + L(q.data_source, "合成 SQLite 資料集（data/equipment.sqlite）")) +
    dl([[L("Known state time", "已知狀態時數"), pct(q.completeness.state_known_fraction)],
      [L("Sensor row coverage", "感測資料列涵蓋率"), pct(q.completeness.sensor_row_fraction)],
      [L("Available tables", "可用資料表"), q.available_tables.join(", ")]]) +
    (q.issues.length ? list(q.issues.map(qualityIssue)) : p(L("No flagged issues in the window.", "這段期間沒有標記資料品質問題。"))) +
    detail(L("Comparison limitations", "比較限制"), list(q.limitations.map((line, i) => L(line, qualityLimits[i] ?? line))));
}

export function download(result) {
  const { pkg, csv } = result;
  const [headers, ...rows] = csv;
  const dayIndex = headers.indexOf("day"), periodIndex = headers.indexOf("period");
  const firstDay = pkg.baseline_window?.start ?? pkg.window.start;
  const selected = rows.filter(row => row[dayIndex] >= firstDay).map(row =>
    row.map((cell, index) => index === periodIndex ? (row[dayIndex] >= pkg.window.start ? "window" : "baseline") : cell));
  const csvText = [headers, ...selected].map(row => row.map(cell => /[",\r\n]/.test(cell) ? '"' + cell.replaceAll('"', '""') + '"' : cell).join(",")).join("\r\n") + "\r\n";
  const url = URL.createObjectURL(new Blob([csvText], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "synthetic_tool_" + pkg.request.tool_id + "_" + pkg.window.days + "d_chamber_day.csv";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return a.download;
}
