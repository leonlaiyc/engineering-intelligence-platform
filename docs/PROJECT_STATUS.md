# Project Status

Last updated: 2026-12-01

## Current phase

P0-P5 complete and verified locally. P6 artefacts written (Dockerfile, CI, Pages workflow, static fallback,
reports) but the Docker build and CI have **not been executed** (no Docker on the development machine, no Git
remote). P7 started: one improvement cycle (baseline -> two controlled experiments -> one adopted -> one held-out
release run) on retrieval behaviour with the mock provider; real-model experiments pending.

| Phase | Status | Evidence |
|---|---|---|
| P0 Specification and research | Done | `docs/PRD.md`, `TECHNICAL_DESIGN.md`, `DATA_SPECIFICATION.md`, `EVALUATION_SPECIFICATION.md`, `REFERENCES.md`, `knowledge/source_manifest.json` |
| P1 Synthetic data foundation | Done | `backend/workbench/data/generator.py`; 19 tests in `tests/test_data_generator.py` |
| P2 Equipment Data Assistant | Done | `backend/workbench/equipment/`; 32 tests vs an independent reference |
| P3 Analytics case study (Milestone 1) | Done | `analytics/tool_productivity_investigation.ipynb` (executed), `docs/case_study/CUSTOMER_FINDINGS_REPORT_TOOL_C.md`, 5 tests incl. clean-kernel execution for another tool |
| P4 Engineering Knowledge Assistant | Done with mock provider | `backend/workbench/knowledge/`, `knowledge/index/`, evaluation results |
| P5 Integration and governance | Done | API, frontend, roles, rate limits, budget ledger, logs, feedback; 125 security/application tests (67 + 58) |
| P6 Public demo and evaluation | Partly done | Local full-stack run verified in a browser (desktop + mobile width); static fallback verified; Docker/CI/Pages not run |
| P7 Continuous improvement | Started | `docs/EXPERIMENT_LOG.md` (EXP-001..003, NOTE-001), `docs/MONITORING_REPORT.md` (local test traffic) |

## Architecture decisions (summary; details in TECHNICAL_DESIGN.md)

* NumPy flat vector index with the ACL row mask applied before scoring (corpus ~90 chunks).
* Local multilingual embeddings (`paraphrase-multilingual-MiniLM-L12-v2`, ONNX via fastembed): no per-call cost.
* LLM behind a provider interface; mock by default, Claude via the official SDK when configured
  (`claude-opus-5-5`, effort `low`; `claude-haiku-5-5` documented as the cheaper option).
* SQLite ledger with `BEGIN IMMEDIATE` for rate limits and budget reservations.
* Deterministic intent rules + embedding scope check; no LLM call for routing or parameters.
* Fixed SQL templates and pandas for every number; notebook reuses the same service.

## Tests executed (2026-12-01)

`python -m pytest -q` -> **181 passed** (includes the slow notebook-execution test), runtime ~4 min.

| Suite | Tests |
|---|---|
| test_data_generator.py | 19 |
| test_equipment_service.py | 32 |
| test_case_study.py | 5 |
| test_security.py | 67 |
| test_application.py | 58 |

Evaluation (mock provider, `evaluation/results/`): release v1 dev knowledge codes 13/14, held-out 9/10;
Hit Rate@5 12/12 and 8/8; false rejections 0; data assistant 6/6 on both splits.

## Known issues

* In-domain "insufficient evidence" questions are refused with OUT_OF_SCOPE instead of INSUFFICIENT_EVIDENCE
  (right decision, wrong code); 1/2 in each split.
* Evidence-threshold margins are thin for some Chinese questions (lowest passing held-out top score 0.406 vs
  floor 0.38).
* Embedding model input window (128 word pieces) is shorter than the 160-word chunks.
* The mock provider's extractive answers often start mid-sentence; they are placeholders, clearly labelled.
* Budget reservation covers one attempt; SDK retries (`max_retries = 1`) are not reserved separately.
* Feedback retention (30 days) is configured but not automatically purged.
* Case study: the decomposition credits part of the H1 (standby) loss to recipe mix (estimated 46 vs true 65
  wafers/day for H1; 52 vs 38 for H3) because longer lots mean fewer idle gaps per day; explained in the notebook.
* First request after start-up loads the embedding model (~5 s); this dominates the P95 latency in the
  monitoring report.

## Outstanding risks / blockers

| Type | Item |
|---|---|
| Missing credentials | No LLM API key: real answer quality, cost per request and real-model experiments are not measured. |
| External services | No Git remote, no cloud account: CI, Docker build, GitHub Pages and the hosted API have not run. Docker is not installed locally. |
| Licensing | Wikipedia text (CC BY-SA 4.0) is redistributed in the index with attribution (`NOTICE.md`); share-alike applies to that text. Patent text treated as not subject to copyright per USPTO's general position; owner should confirm comfort with this. Commons image is linked, not hosted. |
| Unverified assumptions | Claude model id and prices taken from Anthropic's model table cached 2026-11-03; must be re-confirmed before enabling. Cloud free-tier terms not checked. |
| Incomplete features | LLM fallback for intent/parameter extraction implemented in the provider but not wired (no measured need); hosted deployment; managed database for a multi-instance ledger; dependency scanning. |
| Technical risks | SQLite ledger on an ephemeral, multi-instance container would enforce budgets per instance; mitigation: single instance or managed DB. |

## Next phase

1. Owner decisions: model (Opus 5.5 vs Haiku 5.5) and API key; Git remote; whether to deploy (paid services).
2. With a key: run dev evaluation with the real provider, score answers with the human rubric, record as EXP-004.
3. Push to a remote, let CI run (tests, notebook, Docker smoke test), then trigger the Pages workflow.
4. Deploy the API (single instance first), set `EIW_TOKEN_SECRET`, `EIW_CORS_ORIGINS`, and point `frontend/config.js` at it.

## How to reproduce

See README "Quick start" and "Reproduce the results". Key commands:

```bash
python scripts/build_dataset.py
python -m pytest -q
python analytics/build_notebook.py --execute
python evaluation/run_eval.py --name release_v1 --split dev
python -m uvicorn workbench.api:app --app-dir backend --port 8000
```

## Files created

Backend (`backend/workbench/**`), analytics (`analytics/**`), evaluation (`evaluation/**`), knowledge
(`knowledge/**` except `raw/` and `index_exp/`), frontend (`frontend/**`), scripts (`scripts/*.py`), tests
(`tests/*.py`), docs (`docs/**`), `config/settings.toml`, `Dockerfile`, `.github/workflows/*.yml`, README, LICENSE,
NOTICE. Local machine change outside the repository: a Jupyter kernel spec named `python3` was registered for the
project virtual environment (`ipykernel install --user`).
