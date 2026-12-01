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
