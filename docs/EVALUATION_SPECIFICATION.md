# Evaluation Specification

## 1. Case set (`evaluation/cases.jsonl`, 36 hand-written cases)

| Group | Cases | Dev | Held-out |
|---|---|---|---|
| Knowledge core: 4 questions x 5 phrasings (EN formal, ZH formal, mixed; EN casual, ZH casual) | 20 | 12 | 8 |
| Out of scope | 2 | 1 | 1 |
| Insufficient evidence (in-domain, not covered by sources) | 2 | 1 | 1 |
| Data: valid parameter extraction | 6 | 3 | 3 |
| Data: invalid / missing parameters | 6 | 3 | 3 |

Fields: id, input, language, style, role, expected intent, expected parameters, expected response code, expected
sources, key facts (ids into `evaluation/key_facts.json`), split. The split is stratified so each core question
has dev phrasings (formal + mixed) and held-out phrasings (casual).

**Held-out discipline.** Thresholds, chunking and prompts are tuned on dev only. The held-out split was run once,
after the EXP-003 decision (`evaluation/results/release_v1_heldout.json`). Any future change re-runs dev first;
held-out runs are logged in `EXPERIMENT_LOG.md`.

**Label changes.** Two data labels were corrected after the first run (NOTE-001 in the experiment log) because
they contradicted the data specification (random NULL readings exist on every tool). No knowledge label was changed.

## 2. Knowledge metrics

| Metric | Definition |
|---|---|
| Response code accuracy | returned code == expected code |
| Intent accuracy | knowledge path taken for knowledge cases; OUT_OF_SCOPE for out-of-scope cases |
| **Hit Rate@K** (K=5) | share of in-scope cases where at least one of the top-K authorised chunks is relevant. Named Hit Rate, not Recall, because it only asks for one relevant chunk. |
| **Key-fact Recall@K** | per case: share of the case's key facts that appear in at least one top-K chunk, averaged. A chunk "contains" a fact when it comes from one of the fact's sources and matches the fact's regular expression (`key_facts.json`), so the measure does not depend on chunk boundaries. |
| False rejection | in-scope case answered OUT_OF_SCOPE or INSUFFICIENT_EVIDENCE |
| Refused when it should refuse | out-of-scope / insufficient cases that received either refusal code |
| Exact rejection code | out-of-scope / insufficient cases with exactly the expected code |
| Citation precision (automated proxy) | share of cited chunks that contain at least one key fact |
| Answer fact coverage (automated proxy) | share of key-fact patterns matched in the answer text |
| Paraphrase consistency | per core question, how many phrasings received the majority response code |
| By language / by core question | the metrics above split by `language` and `core_question` |

**Answer correctness and citation accuracy (human rubric, pending a real model).** For each answered case a
reviewer marks: (1) each key fact present and correctly stated: yes / partly / no; (2) any statement not supported
by its cited block (unsupported claim); (3) each citation supports the sentence it is attached to: yes / no.
Answer correctness = facts present / facts expected with zero unsupported claims; citation accuracy = supporting
citations / all citations. LLM-as-judge may pre-fill the rubric but a human confirms every score. With the mock
provider these scores would describe an extractive placeholder and are therefore **not reported**.

## 3. Data assistant metrics

| Metric | Definition |
|---|---|
| Intent accuracy | equipment-data path taken |
| Parameter exact match | (tool_id, lookback_days) equal expected |
| Response code accuracy | includes INVALID_EQUIPMENT, INVALID_TIME_RANGE, CLARIFICATION_REQUIRED, PARTIAL_DATA |
| Numerical accuracy | KPI values equal an independent reference implementation (pure-Python loops over raw rows) within stated tolerances: counts exact, hours 1e-3, rates 1e-4 (`tests/test_equipment_service.py`), and output wafers equal an independent SQL count (`run_eval.py`) |
| Export accuracy | export rows reconcile with the package totals (`test_analysis_frame_consistent_with_package`) |
| Data completeness | the data quality section reports every injected issue (`test_data_quality_reports_known_issues`) |

The reference implementation does not import the production KPI functions.

## 4. Statistical reporting rules

* Report counts (`correct/total`), not only percentages; the sets are small.
* Five phrasings of the same question are correlated; they are not independent samples, so no confidence
  intervals or significance tests are reported for these comparisons.
* Results always state the provider. Mock-provider runs evaluate retrieval, routing, refusals, authorisation and
  validation, not language-model answer quality.

## 5. Results (2026-12-01, mock provider, index kb-index-v1)

| Metric | Baseline dev | Release v1 dev | Release v1 held-out |
|---|---|---|---|
| Knowledge response code correct | 11/14 | 13/14 | 9/10 |
| Hit Rate@5 | 12/12 | 12/12 | 8/8 |
| Key-fact Recall@5 (mean) | 0.93 | 0.93 | 1.00 |
| False rejections | 2/12 | 0/12 | 0/8 |
| Refused when it should refuse | 2/2 | 2/2 | 2/2 |
| Exact rejection code | 1/2 | 1/2 | 1/2 |
| Citation precision proxy (mean) | 0.87 | 0.81 | 0.83 |
| Data response code correct | 6/6 | 6/6 | 6/6 |
| Data parameter exact match | 3/3 | 3/3 | 3/3 |
| Data output vs independent SQL | 3/3 | 3/3 | 3/3 |

Baseline = threshold 0.45 (initial guess). Release v1 = threshold 0.38 (EXP-003). Remaining error in both splits:
the in-domain "insufficient evidence" questions (RF generator lifetime, O-ring replacement interval) are refused
as OUT_OF_SCOPE rather than INSUFFICIENT_EVIDENCE: the right decision (no answer) with a different code.
By language (release v1, held-out): EN 4/4, zh-Hant 4/4 answered with a relevant chunk in the top 5.

## 6. Software regression tests (`pytest`)

| File | Covers |
|---|---|
| `test_data_generator.py` | schema, PK/FK, timestamps, duplicates, state durations, KPI consistency, seed reproducibility, counterfactual stream stability, aggregation, ground-truth separation |
| `test_equipment_service.py` | KPI numbers vs independent reference, baselines, identities, recipe and sensor statistics, data quality, invalid parameters, SQL-injection-like input, NL parameter extraction |
| `test_case_study.py` | Given/Use/To structure, ground truth only after the analysis, reuse of Function 2, notebook execution for another tool (slow) |
| `test_security.py` | role matrix, tokens, retrieval ACL, canary leaks, prompt injection, images, export |
| `test_application.py` | input validation, templates (EN/ZH), rate limits, concurrent budget, settlement, provider failures, citation validation, logging, feedback, data path codes |

The security suite exercises protected endpoints for all three roles, rejects missing, malformed, expired,
foreign-secret and tampered tokens, and covers export labelling and invalid parameters. It checks ACL filtering
before scoring even when a query vector matches a restricted document, checks canaries in lower-role results and
logs, compares unauthorized image access with missing images, checks `no-store`, and verifies citation withholding.
The application suite exercises SQLite reservations with 40 concurrent attempts: at USD 0.004 per attempt against
a USD 0.05 cap, 12 are allowed. Such tests cover the local sandbox and ledger protocol. Paid-provider billing,
enterprise identity, deployment and multi-instance limits need separate evidence.

## 7. Owner acceptance traceability

The [Owner-approved goals §11](EIP_PROJECT_GOALS.md#11-acceptance-criteria--原始驗收矩陣適用現行三角色)
define the original criteria. The Demo column describes static acceptance. The local API evidence uses the
repository implementation and saved offline evaluation. The
[Demo Acceptance Report](reviews/DEMO_ACCEPTANCE_REPORT.md#實際驗證) records the Phase 3 runs.

| ID | Expected final behavior | Demo scope and evidence | Local backend evidence and final gap |
|---|---|---|---|
| F1-01 | Four evidence-grounded answers | Prototype answers and citations for Q1–Q4 | Saved Mock and retrieval evaluation. Real-provider human rubric pending. |
| F1-02 | Paraphrases retain key facts | Tested language variants of each curated answer | Saved correlated paraphrase cases. Real-provider consistency pending. |
| F1-03 | EN/ZH-TW/Mixed intent | 12 prompt checks in the browser | Saved offline evaluation across languages. Real-provider assessment pending. |
| F1-04 | Authorized documents and images, cited with caption retrieval | Two public diagrams and original source links | Caption retrieval, ACL and image tests. No vision feature. |
| F1-05 | Explain out-of-scope requests | Prototype `OUT_OF_SCOPE` and next action | Saved Mock refusal evidence. |
| F1-06 | Decline when evidence is insufficient | Prototype `INSUFFICIENT_EVIDENCE` | Saved Mock declines the expected cases, with one code mismatch per split. |
| F2-01 | Parse or clarify legitimate requests | Prototype aliases, EN/ZH/mixed, ambiguity, numeric errors and preserved input | Existing local parser tests. Phase 3 ambiguity behavior is specific to the static Demo. |
| F2-02 | Different tool/period values agree with the database | All 90 Recorded packages and window CSV totals | Independent SQL in offline evaluation and numeric regression. |
| F2-03 | Descriptive statistics reconcile independently | Recorded KPIs plus query/baseline comparisons | Independent pure-Python reference tests with stated tolerances. |
| F2-04 | Diagnostic data is correctly joined and usable | Recorded state, recipe, chamber, sensors and events | Local data service and regression tests. |
| F2-05 | CSV reconciles with submitted query and baseline | Browser download, filename and data checks across 90 packages | Export and analysis-frame regression. |
| F2-06 | Explain incomplete coverage and preserve usable data | Recorded issues, scope, comparison limits and CSV | Known issues and completeness regression. |
| SEC-01 | Restrict functions and documents by role | Prototype three-role exercise | Sandbox token, ACL and image tests. Production identity pending. |
| SEC-02 | Deny non-Analyst equipment access and export | Viewer/Engineer cannot retrieve equipment or use the export controls in the Demo | Protected endpoint tests. Static JSON remains public synthetic data. |
| SEC-03 | Prompt injection cannot bypass permissions and tool boundaries | Live injection enforcement is outside static Prototype verification | Local Mock/ACL/citation tests. Real-provider adversarial evaluation pending. |
| COST-01 | Stop new paid calls at the personal daily limit | Simulated request allowance with fallback. No model-token consumption. | Sandbox token-cap reservation tests. Account-level paid measurement pending. |
| COST-02 | Stop paid calls at the site budget and offer fallback | Quota and service-unavailable simulations exercise the static route | Local daily/monthly limits and fallback tests. Hosted budget validation pending. |
| COST-03 | Concurrent calls cannot exceed the hard budget | Backend concurrency is outside static Demo verification | SQLite atomic reserve test. Shared deployment and retry behavior with paid provider pending. |
| LOG-01 | Trace successful and rejected requests | Recorded local Mock monitoring and session feedback | Local structured-log and feedback tests. Deployed monitoring pending. |
| LANG-01 | Equivalent bilingual output and limits | Bilingual browser matrix and independent output control | Local bilingual template coverage. Real-provider generation quality pending. |
