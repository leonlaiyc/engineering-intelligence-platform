// API base URL. Empty string = same origin (local `uvicorn` run serves this page).
// On a static host without a backend (e.g. GitHub Pages) set this to the deployed API URL,
// or leave it empty: the page detects the missing backend and shows recorded examples instead.
window.EIW_API_BASE = window.EIW_API_BASE || "";
