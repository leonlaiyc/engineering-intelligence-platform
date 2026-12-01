# Experiment Log

Machine-readable summary: `evaluation/experiments.json` (rendered on the demo site). Raw results:
`evaluation/results/*.json`. All runs below used the **offline mock provider**; they measure retrieval, routing,
refusal, authorisation and validation behaviour, not language-model answer quality.
Real-model experiments are **Pending** (no API key configured).

---

## EXP-001 · Patent PDF parsing repairs

| Field | Value |
|---|---|
| Date | 2026-12-01 |
| Problem | First parse of US 5,758,680 showed `?` in place of the fi/fl ligatures (`con?gured`, `?ow`, `butter?y`), drawing sheets with only reference numerals, and a front page where OCR interleaves the bibliographic columns with the abstract (`A mum and apparatus ... equip~`). |
| Hypothesis | Repairing ligatures and excluding non-body pages improves chunk text quality without losing content needed for Q2-Q4. |
| Changed component | `knowledge/ingest.py` (parser) |
| Controlled conditions | Same PDF, same downstream chunking |
| Before | 19 unresolved `?` tokens after a first repair table; garbled front page indexed |
| After | 131 tokens repaired, 2 unresolved (`di?`, `?om`, OCR noise); front page and drawing sheets excluded (reported in the parse report) |
| Cost / latency | none at query time |
| Decision | Adopted |
| Limitations | The abstract is lost (its content is repeated in the summary and description). Words split across lines without a hyphen (`pro cessing`) and commas OCR'd as periods are not repaired. |

## Baseline (kb-index-v1, threshold 0.45)

Chunk 160/40 words, MiniLM multilingual embeddings, top-k 5, evidence floor 0.45 and scope floor 0.35 (initial
guesses). Dev split: knowledge codes 11/14; Hit Rate@5 12/12; key-fact recall 0.93; false rejections 2/12
(K-Q2-02 `節流閥在蝕刻腔體中扮演什麼角色？` top score 0.395; K-Q4-02 `哪些因素會影響腔體壓力的穩定性？` 0.448);
K-INS-01 refused as OUT_OF_SCOPE instead of INSUFFICIENT_EVIDENCE. Error classes: **incorrect rejection
(evidence threshold)** x2, **intent/code granularity** x1.

## NOTE-001 · Label correction (not an experiment)

D-V-01 and D-V-05 (Tool A, 14 days) were labelled SUCCESS. The data specification injects random NULL pressure
readings on every tool (DQ-3), so the specified response is PARTIAL_DATA. Labels corrected; no code changed.

## EXP-002 · Smaller chunks (rejected)

| Field | Value |
|---|---|
| Problem | The two Chinese false rejections above. |
| Hypothesis | The embedding model reads at most 128 word pieces, so 160-word chunks are truncated; smaller chunks would embed fully and score higher. |
| Changed component | Chunking: 160/40 -> 80/20 words (`knowledge/index_exp/c80`) |
| Controlled conditions | Same sources, model, top-k 5, thresholds 0.45 / 0.35, dev split |
| Before -> After | codes 11/14 -> 12/14; false rejections 2 -> 1; key-fact recall@5 0.93 -> 0.63; citation precision proxy 0.87 -> 0.64 |
| Cost / latency | 160 chunks instead of 86; negligible |
| Decision | **Rejected.** It fixed one rejection by luck of scores but five 80-word chunks cover far fewer facts than five 160-word chunks. |
| Limitations | Not tested: 80-word chunks with a larger top-k, which would change context size and cost. |

## EXP-003 · Recalibrated evidence threshold (adopted)

| Field | Value |
|---|---|
| Problem | Same two false rejections; in both, relevant chunks were ranked in the top 5 (Hit Rate 12/12) but the cross-lingual cosine was below 0.45. |
| Hypothesis | 0.45 was set for same-language similarity; cross-lingual scores are systematically lower. The largest threshold that admits all dev in-scope cases is just under 0.395. |
| Changed component | `min_evidence_score` 0.45 -> 0.38 |
| Controlled conditions | Index kb-index-v1, top-k 5, scope floor 0.35, dev split |
| Before -> After | codes 11/14 -> 13/14; false rejections 2 -> 0; refused when it should refuse 2/2 -> 2/2; citation precision proxy 0.87 -> 0.81 |
| Cost / latency | More questions reach the model (2 more on dev); with a paid model this raises spend per answered question |
| Decision | **Adopted.** Released as `release_v1`. |
| Release evaluation (held-out, run once) | codes 9/10; Hit Rate@5 8/8; key-fact recall 1.00; false rejections 0/8; refusals 2/2 (exact code 1/2) |
| Limitations | Margins are thin: K-Q2-05 (held-out) top score 0.406. A lower floor admits weaker evidence; citation precision dropped slightly. Safety relies on the scope check and citation validation, not on this threshold alone. |

## Candidate experiments (not run, no observed failure that requires them yet)

* Query translation (ZH -> EN) before retrieval vs. multilingual embeddings: needs an LLM call per question;
  run if Chinese held-out recall drops.
* Hybrid BM25 + dense retrieval: candidate if exact-term questions (part names, abbreviations like "TV") fail.
* A multilingual embedding model with a longer input window (e.g. `intfloat/multilingual-e5-large`, 2.2 GB):
  addresses the 128-token truncation; cost is image size and CPU latency.
* Distinguishing INSUFFICIENT_EVIDENCE from OUT_OF_SCOPE for in-domain questions outside the four topics.
* Real-model comparison (`claude-opus-5-5` vs `claude-haiku-5-5`) on the dev cases with the human rubric.
