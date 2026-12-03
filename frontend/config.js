// The 4174 loopback preview defaults to WP1 Live. Static hosts use Recorded when no base is configured.
const localHost = location.hostname === "127.0.0.1";
export const apiBase = window.EIW_API_BASE ??
  (localHost && location.port === "4174" ? "http://127.0.0.1:8000" : "");
