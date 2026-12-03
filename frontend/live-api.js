import { apiBase } from "./config.js";

const timeoutMs = 15000;
const language = value => value === "en" || value === "zh-Hant";
const text = value => typeof value === "string" && value.length > 0;
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
export const expired = expiresAt => expiresAt * 1000 <= Date.now();

export class LiveError extends Error {
  constructor(code, requestId) {
    super(code);
    this.code = code;
    this.requestId = requestId;
  }
}

async function post(path, body, session, read) {
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const headers = { "Content-Type": "application/json" };
    if (session) headers.Authorization = "Bearer " + session.token;
    const response = await fetch(apiBase.replace(/\/$/, "") + path, {
      method: "POST", headers, body: JSON.stringify(body), signal, cache: "no-store", credentials: "omit"
    });
    return await read(response);
  } catch (error) {
    if (error instanceof LiveError) throw error;
    throw new LiveError(signal.aborted ? "TIMEOUT" : "SERVICE_UNAVAILABLE");
  }
}

async function readJson(response) {
  let value;
  try {
    value = await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) throw new LiveError(response.status >= 500 ? "SERVICE_UNAVAILABLE" : "INVALID_RESPONSE");
    throw error;
  }
  if (!object(value)) throw new LiveError("INVALID_RESPONSE");
  return value;
}

export function createSession(role) {
  return post("/api/session", { role }, null, async response => {
    if (!response.ok) throw new LiveError("SERVICE_UNAVAILABLE");
    const value = await readJson(response);
    if (value.role !== role || !text(value.token) || !Number.isSafeInteger(value.expires_at) || expired(value.expires_at)) {
      throw new LiveError("INVALID_RESPONSE");
    }
    return value;
  });
}

export function askLive(session, question, output, ui) {
  return post("/api/ask", { question, output_language: output, ui_language: ui, equipment_only: true }, session, async response => {
    const answer = await readJson(response);
    const invalid = () => new LiveError("INVALID_RESPONSE", text(answer.request_id) ? answer.request_id : undefined);
    if (!text(answer.request_id) || !language(answer.output_language) || !text(answer.code) ||
        typeof answer.message !== "string" || typeof answer.user_action !== "string") throw invalid();

    if (answer.code === "SUCCESS" || answer.code === "PARTIAL_DATA") {
      const pkg = answer.data_package, params = answer.parameters;
      const expectedQuality = answer.code === "PARTIAL_DATA" ? "PARTIAL_DATA" : "COMPLETE";
      if (!response.ok || answer.intent !== "equipment_data_overview" || answer.authorization !== "granted" ||
          session.role !== "analyst" || !["A", "B", "C"].includes(params?.tool_id) ||
          !Number.isInteger(params?.lookback_days) || params.lookback_days < 1 || params.lookback_days > 30 ||
          params.tool_id !== pkg?.request?.tool_id || params.lookback_days !== pkg?.request?.lookback_days ||
          params.output_language !== answer.output_language || pkg.window?.days !== params.lookback_days ||
          !text(pkg.window?.start) || !text(pkg.window?.end) ||
          !Number.isFinite(pkg.descriptive?.kpi_window?.output_wafers) ||
          pkg.data_quality?.status !== expectedQuality || !Array.isArray(pkg.data_quality?.issues) ||
          !Array.isArray(pkg.daily_trend) || !Array.isArray(pkg.diagnostic?.sensor_daily) ||
          !text(answer.result_reference) || !Number.isSafeInteger(answer.result_expires_at) ||
          answer.result_expires_at > session.expires_at) throw invalid();
      return { kind: "data", answer, data: { pkg, daily: pkg.daily_trend, sensors: pkg.diagnostic.sensor_daily } };
    }
    if (answer.code === "PROTOTYPE_HANDOFF") {
      if (!response.ok || answer.intent !== "knowledge_question" || answer.data_package || answer.result_reference) throw invalid();
      return { kind: "prototype", answer };
    }
    if (answer.data_package || answer.result_reference || !answer.message) throw invalid();
    return { kind: "error", answer };
  });
}

export function exportLive(session, reference) {
  return post("/api/equipment/export", { result_reference: reference }, session, async response => {
    if (!response.ok) {
      const codes = { 401: "UNAUTHORIZED", 403: "ACCESS_DENIED", 404: "NOT_FOUND" };
      throw new LiveError(codes[response.status] ?? "SERVICE_UNAVAILABLE");
    }
    if (!/^text\/csv\b/i.test(response.headers.get("Content-Type") ?? "")) throw new LiveError("INVALID_RESPONSE");
    const blob = await response.blob();
    if (!blob.size) throw new LiveError("INVALID_RESPONSE");
    return blob;
  });
}
