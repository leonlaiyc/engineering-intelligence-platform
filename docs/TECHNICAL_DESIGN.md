# Technical Design

Status legend: **Implemented** (code + tests in this repository), **Planned** (designed, not built),
**Deferred** (deliberately out of the first version).

## 1. Architecture

```
frontend/ (HTML/CSS/ES modules)  <──static──  Local preview or static hosting
                                           or FastAPI (backend/workbench/api.py)
                                                     │
                                         Workbench orchestrator (app.py)
          ┌───────────────┬──────────────┬───────────┴───────┬────────────────┬──────────────┐
     core/auth.py    core/ledger.py   core/responses.py  knowledge/*        equipment/*     core/logs.py
     signed tokens   quotas, budget   bilingual codes    RAG pipeline       SQL + pandas    JSONL logs
                     (SQLite)                            llm/providers.py   (SQLite dataset)
```

The static workflow uses Prototype knowledge responses and Recorded equipment packages even when FastAPI serves the
static files. It uses SVG and CSS for charts, with original matplotlib figures in the case study. The API runs in
one process with two service modules. The Git remote is
[`leonlaiyc/engineering-intelligence-platform`](https://github.com/leonlaiyc/engineering-intelligence-platform).

## 2. Request processing order (Implemented)

1. Input validation: non-empty string, <= 500 characters (`[limits] max_input_chars`), Pydantic models with
   `extra="forbid"`.
2. Session authentication: HMAC-SHA256 signed token issued by `/api/session`; role, session id, expiry inside.
3. Rate limit: per session and per hashed IP, per UTC day, counted atomically in the ledger.
4. Intent classification: deterministic rules (`equipment/params.py`) detect equipment-data requests; everything
   else is a knowledge question. Scope is decided with local embeddings (no paid call).
5. Function authorisation: equipment data needs `equipment:data`; export needs `equipment:export`.
6. Parameter validation: tool letter must exist; days in 1..30; missing values -> `CLARIFICATION_REQUIRED`.
7. Service: knowledge (section 3) or equipment (section 4).
8. Output validation and a structured log line.

Model-based intent classification and LLM structured-output parameter extraction are **implemented as provider
methods** (`extract_json` with a JSON schema) but **not wired into the request path**: the deterministic rules
cover all 36 evaluation cases, so a paid fallback would add cost without a measured need. Enabling it is a
**Planned** item that would run only after a budget reservation.

There is **no response cache**, so cache isolation cannot fail. (If one is added, the key must include role,
authorised access levels, index version and normalised question, and it must be read only after authorisation.)

## 3. Function 1: permission-aware RAG (Implemented)

| Stage | Implementation |
|---|---|
| Source acquisition | `scripts/fetch_sources.py` (Wikipedia revisions via MediaWiki API, patent PDF, Commons metadata). Raw files git-ignored. |
| Parsing + validation | `knowledge/ingest.py`: MediaWiki HTML (drops references, navboxes, TOC, edit links); patent PDF with OCR repair (ligatures) and exclusion of drawing sheets and the garbled front page; markdown for synthetic notes. Parse report at `knowledge/processed/parse_report.json`. |
| Chunking | 160-word sentence-aware windows, 40-word overlap, per section; metadata: source, title, section, page, access level, licence, URL. Image captions are separate `image_caption` chunks. |
| Embeddings | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` via fastembed (ONNX, CPU, local, no API cost). `HashingEmbedder` exists only for offline unit tests. |
| Vector store | NumPy flat index (`knowledge/index/`: `vectors.npy`, `chunks.json`, `manifest.json` with model, chunk parameters and a SHA-256 content hash checked on load). |
| Permission-aware retrieval | `VectorIndex.authorised_rows()` builds the allowed row set from the caller's access levels **before** any dot product; only those rows are scored and ranked. |
| Scope check | Max cosine similarity to eight bilingual topic descriptions (`SCOPE_ANCHORS`); below `min_scope_score` -> `OUT_OF_SCOPE`. |
| Evidence sufficiency | At least `min_evidence_chunks` text chunks with cosine >= `min_evidence_score` (0.38, dev-calibrated, EXP-003). |
| Context | Up to `top_k`=5 chunks, capped by `max_context_chars`, numbered `[E1]...` |
| Generation | Provider interface: `MockProvider` (default, offline, extractive) or `AnthropicProvider` (official SDK, `claude-opus-5-5`, effort `low`). Budget reserved before the call. |
| Output validation | Every `[E#]` must be in the provided evidence; at least one citation; `INSUFFICIENT_EVIDENCE` sentinel honoured. Failures -> `VALIDATION_FAILED` (answer withheld). |
| References | Built only from cited, authorised evidence (title, section, page, URL, licence, excerpt). |
| Images | Caption-based retrieval over reviewed captions; image bytes served by `/api/knowledge/images/{id}` after the same access check; Commons image is linked, not re-hosted. No pixel-level understanding is claimed. |

**Why a NumPy flat index rather than Chroma or FAISS.** About 90 chunks: exact search is sub-millisecond, there
is no server or native extension to deploy, and the authorisation filter is a plain row mask applied before
scoring. FAISS has no native metadata filter (we would have to pre-filter anyway); Chroma's `where` filter would
work but adds a persistence layer and dependency for no measurable gain at this size. Revisit above ~50k chunks.

**Index lifecycle.** Rebuild with `scripts/build_knowledge_index.py` (deterministic for fixed inputs). The
manifest records `index_version`, which every request log line carries. Experimental indexes go to
`knowledge/index_exp/` (git-ignored) so the release index is never overwritten by an experiment.

**Multilingual retrieval.** A multilingual sentence-embedding model maps Chinese questions and English sources
into one space. Cross-lingual similarities are systematically lower than same-language ones, which caused the
baseline false rejections; the threshold was recalibrated on development cases only (EXP-003). Query
translation and hybrid (BM25 + dense) retrieval were considered and **not** built: the dev set shows Hit Rate@5 of
12/12 already, so they have no measured failure to fix yet. They stay as candidate experiments.

**Known limitation.** The embedding model truncates input at 128 word pieces; 160-word chunks exceed this, so the
tail of a chunk does not influence its vector. EXP-002 tested 80-word chunks and rejected them (key-fact recall
fell from 0.93 to 0.63). A model with a longer window is a candidate experiment.

## 4. Function 2: Equipment Data Service (Implemented)

* Fixed SQL templates in `equipment/queries.py`, read-only SQLite connection (`mode=ro`), parameters bound by the
  driver. No text-to-SQL, no model-generated code.
* `equipment/service.py` computes KPIs (definitions in `DATA_SPECIFICATION.md`), historical / chamber /
  comparable-tool comparisons, diagnostic tables (states, standby reasons, recipe mix, chamber x recipe process
  time, daily pressure deviation, events), data quality (state gaps, missing sensor rows, NULL and invalid values,
  completeness) and limitations.
* `analysis_frame()` produces the chamber-day CSV export and is also what the case-study notebook uses, so the
  application and the analysis share one KPI implementation.
* Natural language -> `EquipmentDataRequest` via rules for English, Traditional Chinese numerals
  (七天, 兩週, 三十天), English number words, weeks/months, and mixed input.

## 5. Shared infrastructure (Implemented)

| Concern | Design |
|---|---|
| Roles | `viewer`, `engineer`, `analyst`; permission sets in `core/auth.py`. |
| Tokens | HMAC-SHA256; secret from `EIW_TOKEN_SECRET` (random per process if unset, so multi-instance deployments must set it). TTL 2 h. |
| Rate limits / budget | `core/ledger.py`: SQLite WAL, `BEGIN IMMEDIATE` transactions. See §8. |
| Errors | 14 response codes with layer, HTTP status, log level, EN/ZH templates, user action (`core/responses.py`). |
| Logging | JSONL per request: id, timestamp, short session id, role, language, intent, authorisation, parameters, retrieved/cited chunk ids and scores, model/provider, prompt/index/dataset versions, tokens, estimated cost, latency, response code. No question/answer text unless `store_full_text = true`; IPs only as salted hashes in the ledger. |
| Feedback | `/api/feedback`: helpful flag + optional category from a fixed list; no free text, no personal data. Retention 30 days is a configured policy; automatic purge is **Planned**. |
| Configuration | `config/settings.toml`; overrides via `EIW_<SECTION>__<KEY>` environment variables. |
| Frontend | No build step. `app.js` routes the bilingual UI and keeps draft, role, submitted result and download scope. `static-demo.html` links to the recorded route. The preview server is `scripts/demo-preview.mjs`. |

## 6. Deployment

| Item | Status |
|---|---|
| Local run (`uvicorn`) serving API + frontend | Implemented, verified |
| `Dockerfile` (dataset and embedding model baked into the image) | Written; **not built locally** (Docker is not installed on the development machine). CI job builds it. |
| GitHub Actions: tests, notebook execution, dev evaluation, Docker build + smoke test | Workflow files are present. CI results were not verified for this local Phase 3 change. |
| GitHub Pages workflow (manual trigger) for the static frontend | Written; not run |
| Hosted backend (e.g. Cloud Run) | **Planned**, needs owner approval: account, billing, secrets (`EIW_TOKEN_SECRET`, provider key) and a shared database for the ledger (SQLite on an ephemeral container is per-instance; with more than one instance the budget would be enforced per instance). Interim option: limit to a single instance. |

## 7. Alternatives considered

| Decision | Chosen | Alternatives and reason |
|---|---|---|
| LLM hosting | Hosted API behind a provider interface | Self-hosted LLM: GPU cost and operations out of proportion for a demo; excluded by scope. |
| Embeddings | Local multilingual MiniLM (ONNX) | Hosted embedding API: per-call cost and budget plumbing; e5-large (2.2 GB) / mpnet (1 GB): larger images, not yet justified by a measured failure. |
| Data store | SQLite file | Postgres: unnecessary for a read-only 26 MB synthetic dataset. |
| Charts | Local SVG/CSS in the Demo and matplotlib in the Notebook | Source plots open at original size. Exported Notebook HTML also has optional CDN dependencies. |

## 8. Usage and budget design

| Control | Local defaults in `config/settings.toml` | Static demo |
|---|---|---|
| Request limit | 20/session and 50/IP per UTC day. IP stored as a salted hash. | Eight simulated requests per page load, with denied or invalid non-empty requests counted. |
| Model token limit | 40,000/day per session. The sandbox session represents a personal allowance. | No model calls or personal Token metering. |
| Paid-model budget | USD 0.50/day, USD 5.00/month across the local service. | No paid usage. Quota and outage exercises link to saved examples. |
| Request envelope | 500 input characters, top 5 evidence chunks, 6,000 evidence characters, 600 target answer tokens, 1,000 hard output tokens. | Text input bound, curated knowledge responses and fixed SQL-based snapshot data. |

Local embeddings use ONNX on CPU. Equipment requests, expected error templates, routing and parameter
extraction use deterministic logic. Hosting, storage and egress belong to a separate deployment budget.

The ledger estimates a provider call's input by character count, prices it using the configured rates, and adds
the maximum output charge. `reserve()` atomically checks daily and monthly cost and the session's daily tokens
before inserting a reservation. `settle()` replaces it with reported usage. `release()` handles provider calls
known to be uncharged. `mark_unknown()` retains the full reservation for ambiguous outcomes (for example, a
timeout). The local Mock exercises the reservation gate and settles at zero cost. The current SDK can retry one
logical call, but the reservation covers one attempt. A retry multiplier and real-provider settlement validation
remain pending. Use the configuration and billing evidence to validate actual prices before enabling paid traffic.

| Decision input | Hosted API | Self-hosted |
|---|---|---|
| Cost model | Token rates × observed traffic | GPU time, utilization, storage, capacity headroom and operations |
| Latency and operations | Provider time and rate limits, application monitoring | Cold starts, throughput, patching and capacity ownership |
| Comparative measurement | Repeat the same workload and quality checks, then measure cost per request, cost per correct answer and mean/P95 latency. | Use the same workload and quality checks. Account for idle capacity and deployment overhead. |

GitHub Pages and a scale-to-zero backend are deployment candidates. Confirm hosting budgets, provider limits and
any pricing under owner approval. There is no self-hosted experiment or paid-provider measurement from this phase.

## 9. Authorization and security boundaries

| Asset | Local API controls |
|---|---|
| Sandbox role | Role comes from the server-signed bearer token. Request schema rejects an extra body role. Tampered, expired and foreign-secret tokens are rejected. Tokens can be issued for any demo role. |
| Restricted knowledge | ACL filtering precedes vector scoring, model context construction and citation assembly. Unauthorized and absent images both return 404 and the API prevents shared caching. Restricted-only knowledge questions use ordinary scope/evidence statuses for unauthorized callers. |
| Equipment | Function guards cover `/api/ask`, `/api/equipment/package`, `/api/equipment/export.csv` and `/api/equipment/data-dictionary`. SQL is fixed, bound, tool-validated and uses a read-only connection. |
| Untrusted inputs | Evidence is quoted as data, citations must refer to authorized evidence in the request, and invalid outputs are withheld. Source documents are curated. Static markup escapes dynamic text and the demo packages contain only synthetic data intended for public distribution. |
| Privacy | Logs omit text by default and do not record bearer tokens or provider keys. Only salted IP hashes are kept in the ledger. |

The static role selector exercises the experience using fictional public content, with no private ACL fixtures in
the site assets. Demo gating does not secure prepackaged public JSON. Production identity, configured CORS origins
(`EIW_CORS_ORIGINS`), a shared stable token secret, log policy enforcement, dependency scanning and a dedicated
real-provider refusal path remain deployment or validation work. A bearer token is sent in the authorization
header. Browser origins and production identity still require review. Test mappings are in the
[Evaluation Specification](EVALUATION_SPECIFICATION.md#7-owner-acceptance-traceability).

Re-export the saved Notebook and its stylesheet with `python scripts/build_site_data.py --notebook-only`. Run
the full build script to refresh saved Mock examples and static report HTML from the existing project outputs.
