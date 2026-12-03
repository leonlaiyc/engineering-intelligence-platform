import grammar from "./data/equipment-grammar.json" with { type: "json" };

const rules = Object.fromEntries(Object.entries(grammar).map(([key, pattern]) => [key, new RegExp(pattern)]));
const small = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const tens = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const chinese = "零一二三四五六七八九";
const english = tens.map(word => word + "(?:[ -](?:" + small.slice(1, 10).join("|") + "))?").concat(small).join("|");
const han = "[零〇一二兩两三四五六七八九十]+";
const number = `(?:[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)|(?:negative\\s+|minus\\s+)?\\b(?:${english})\\b|[負负]?${han}(?:[點点]${han})?)`;
const period = `(${number})\\s*(?:個\\s*(?=[週周星期禮]))?(${grammar.unit})|${grammar.periodAlias}`;
const sharedUnit = new RegExp(`${number}\\s*(?:${grammar.unit})?\\s*${grammar.periodJoin}\\s*${number}\\s*${grammar.unit}`);
const aliasStop = new Set("past last next over for from show get give data kpi kpis then in by the days day".split(" "));
const afterQuantity = new RegExp("^\\s*" + grammar.unit);
const toolPeriodSeparator = new RegExp("@\\s*/\\s*(?=" + period + ")", "g");
const sourceTool = /\bfrom\s+(?=@)/g;

function durationDays(match) {
  const [alias, raw, unit] = match;
  if (!raw) {
    if (alias === "fortnight") return 14;
    return /month|月/.test(alias) ? 30 : 7;
  }
  if (/^[-負负]|^(?:negative|minus)\s|[.點点]/.test(raw)) return NaN;
  const [head, tail] = raw.split(/[ -]/);
  const digits = raw.replace(/[兩两]/g, "二").replaceAll("〇", "零");
  let value;
  if (/^\+?\d+$/.test(raw)) value = Number(raw);
  else if (small.includes(head)) value = small.indexOf(head);
  else if (tens.includes(head)) value = (tens.indexOf(head) + 2) * 10 + (tail ? small.indexOf(tail) : 0);
  else if ([...digits].every(d => chinese.includes(d))) value = Number([...digits].map(d => chinese.indexOf(d)).join(""));
  else {
    const parts = digits.split("十");
    const [a, b] = parts;
    value = parts.length === 2 && (!a || chinese.includes(a)) && (!b || chinese.includes(b)) ?
      (a ? chinese.indexOf(a) : 1) * 10 + (b ? chinese.indexOf(b) : 0) : NaN;
  }
  return value * (/month|月/.test(unit) ? 30 : /week|[週周星禮]/.test(unit) ? 7 : 1);
}

export const normalize = text => text.normalize("NFKC").toLowerCase().replaceAll("−", "-").trim();

export function extractEquipment(input) {
  const tools = new Set();
  const rest = normalize(input).replace(new RegExp(grammar.tool, "g"), (_, prefix, suffix) => {
    tools.add(prefix ?? suffix);
    return " @ ";
  }).replace(/@\s*['’]s\b/g, "@ ");
  for (const match of rest.matchAll(new RegExp(grammar.toolList, "g"))) {
    const [matched, alias] = match;
    if (/^\d+$/.test(alias) && afterQuantity.test(rest.slice(match.index + matched.length))) continue;
    if (new RegExp(`^(?:${grammar.toolAlias})$`).test(alias) && !aliasStop.has(alias)) tools.add(alias);
  }
  return {
    tools, withoutTools: rest.trim(), durations: [...rest.matchAll(new RegExp(period, "g"))],
    ambiguousPeriod: sharedUnit.test(rest) || rules.ambiguousPeriod.test(rest),
    unsupportedTime: rules.unsupportedTime.test(rest),
    remainder: rest.replace(rules.context, "").replace(sourceTool, "").replace(toolPeriodSeparator, "@ ")
      .replace(new RegExp(period, "g"), " ")
  };
}

export function parseEquipment(input) {
  const { tools, durations, ambiguousPeriod, unsupportedTime, remainder } = extractEquipment(input);
  if (tools.size > 1) return { error: "AMBIGUOUS_PARAMETERS" };
  if (unsupportedTime) return { error: "INVALID_TIME_RANGE" };
  if (durations.length > 1 || ambiguousPeriod) return { error: "AMBIGUOUS_PARAMETERS" };
  const tool = [...tools][0]?.toUpperCase();
  const days = durations.length ? durationDays(durations[0]) : null;
  if (days !== null && (!Number.isInteger(days) || days < 1 || days > 30)) {
    return { error: "INVALID_TIME_RANGE" };
  }
  if (tool && !["A", "B", "C"].includes(tool)) return { error: "INVALID_EQUIPMENT" };
  if (!tool || days === null) return { error: "CLARIFICATION_REQUIRED" };
  if (remainder.replace(new RegExp(grammar.requestWords, "g"), "").replace(new RegExp(grammar.punctuation, "g"), "")) {
    return { error: "OUT_OF_SCOPE" };
  }
  return { tool, days };
}

function equipmentSignal(text, extracted) {
  if (extracted.tools.size > 0) return true;
  if (/\b(?:weather|forecast)\b|天氣|氣象/.test(text)) return false;
  return rules.recordTerms.test(text) || ((extracted.durations.length > 0 || extracted.unsupportedTime) &&
    /^(?:past\b|last\b|previous\b|過去|最近|近|未來|接下來)/.test(text));
}

export function classifyEquipment(input) {
  const text = normalize(input);
  const extracted = extractEquipment(text);
  if (!equipmentSignal(text, extracted)) return null;
  const clauses = text.split(rules.clauses).filter(Boolean);
  if (extracted.tools.size && rules.diagnosis.test(text)) return { error: "UNSUPPORTED_DIAGNOSIS" };
  for (const clause of clauses) {
    if (rules.knowledgeAction.test(clause) && rules.knowledgeTopic.test(clause)) {
      if (clauses.some(other => other !== clause && equipmentSignal(other, extractEquipment(other)))) {
        return { error: "MIXED_INTENT" };
      }
      if (!extracted.durations.length && !extracted.unsupportedTime && !/\bwhat (?:was|were)\b/.test(text)) return null;
    }
  }
  if (rules.metricFragment.test(extracted.withoutTools)) return { error: "AMBIGUOUS_INTENT" };
  return { type: "equipment" };
}
