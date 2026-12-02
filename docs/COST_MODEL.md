# Cost Model

> Historical cost notes. The current budget design and verification boundaries are in [Technical Design §8](TECHNICAL_DESIGN.md#8-usage-and-budget-design). Cached prices and example estimates below are preserved as historical inputs.

## 1. What is (and is not) an LLM cost

| Cost | Where it occurs | Controlled by |
|---|---|---|
| LLM tokens | Knowledge answers only (one call per answered question) | Ledger budget (this document) |
| Embeddings | Local ONNX model on CPU | No per-call charge; CPU time is part of hosting |
| Intent, parameters, statistics, data package | Deterministic Python/SQL | No model call |
| Hosting (container, storage, egress, managed DB) | Cloud provider | **Not** covered by the LLM budget; must be capped by the cloud account's own budget settings |

Expected errors (out of scope, access denied, invalid parameters, rate limited, quota exceeded) use fixed
templates and never call a model.

## 2. Configuration (`config/settings.toml`)

| Setting | Value | Note |
|---|---|---|
| `requests_per_session_per_day` | 20 | |
| `requests_per_ip_per_day` | 50 | IP stored as salted hash |
| `global_daily_usd` | 0.50 | |
| `global_monthly_usd` | 5.00 | |
| `per_session_daily_tokens` | 40,000 | |
| `max_output_tokens` | 1,000 | Hard API cap. Claude Opus 5.5 always thinks and thinking counts toward `max_tokens`; 600 is kept as the answer-length target in the prompt (`answer_target_tokens`). |
| `max_input_chars` | 500 | |
| `top_k`, `max_context_chars` | 5, 6,000 | Bounds prompt size (~1,700-2,000 input tokens) |
| model / price | `claude-opus-5-5`, $4 / $20 per MTok | From Anthropic's published model table (cached 2026-11-03). **Re-confirm on the official pricing page before enabling a paid provider.** |

## 3. Per-request estimate (not yet measured with a real model)

Reservation = estimated input tokens (conservative character-based estimate) x input price + `max_output_tokens`
x output price. For a typical context of ~2,000 input tokens:

* reservation: 2,000 x $4/M + 1,000 x $20/M = $0.008 + $0.020 = **$0.028**
* daily cap $0.50 -> at most ~17 answered knowledge questions per day if every call used the full output cap;
  more in practice because settlement replaces the reservation with measured usage.

The documented lower-cost option is `claude-haiku-5-5` ($0.10 / $0.50 per MTok), roughly 40x cheaper per
request. Choosing between them is a product decision that should be made with a quality comparison on the
development cases; no such comparison has been run yet (no API key configured).

## 4. Concurrency-safe budget protocol (Implemented, tested)

1. `reserve()` inside `BEGIN IMMEDIATE`: sums today's and this month's charges (`settled` -> actual, `reserved`
   and `unknown` -> full reservation, `released` -> 0) and inserts the reservation only if both caps and the
   session token cap still hold.
2. Paid call.
3. `settle()` with measured usage, or
   * `release()` only when the request provably never reached the provider (validation errors, 400, client-side
     rate limit),
   * `mark_unknown()` when it may have been processed (timeouts, connection errors, 5xx): the full reservation
     stays charged.

Test: 40 threads, each with its own connection, reserving $0.004 against a $0.05 cap -> exactly 12 succeed.

**Retries.** The SDK client is configured with `max_retries = 1`; the reservation covers one logical call. Because
retried attempts may each be billed, a stricter setting would reserve `(1 + max_retries) x` the estimate.
That adjustment is **Planned**; for now it is a documented gap.

**Mock provider.** Mock calls still pass through reservation (at the configured model's prices) so the gate is
exercised, then settle at $0.

## 5. Hosted vs. self-hosted LLM (not implemented; comparison only)

| | Hosted API | Self-hosted open model |
|---|---|---|
| Fixed cost | none | GPU instance running continuously or with slow cold starts |
| Variable cost | per token | near zero per token, but capacity-bound |
| Operations | provider handles scaling, updates | model serving, patching, monitoring |
| Fit for this demo (tens of questions/day) | good: cost bounded by the ledger | poor: idle GPU cost dominates |

## 6. Deployment cost (to confirm before deploying)

GitHub Pages for the static site; a container platform with scale-to-zero (e.g. Cloud Run) for the API. Free
tiers, prices and limits change; they must be checked on the providers' official pages at deployment time and
are not assumed here.
