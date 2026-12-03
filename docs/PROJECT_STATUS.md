# Project Status

Last updated: 2026-12-03

## Current phase

The Owner approved Gate A and Scope Freeze on 2026-12-03. The [public portfolio](https://leonlaiyc.github.io/engineering-intelligence-platform/) is a static release, with Portfolio Release Owner Acceptance pending.

| Scope | Status |
|---|---|
| Public Portfolio Release | GitHub Pages serves the Overview, Interactive Demo, six-step Tool C case study, System Architecture, Evaluation, Continuous Improvement, and References. |
| Recorded / Prototype | F1 uses prepared answers. F2 uses 90 saved equipment results with synthetic data. Role simulation, language controls, charts, tables, and CSV run in the browser. |
| Local Live | WP1 integrates F2 with the local FastAPI and SQLite sandbox on the development branch. WP1 Preflight and Owner Acceptance remain pending. |
| Backend development | The backend runs locally. WP2 is pending acceptance after the WP1 gate. Real-provider verification, trusted identity, shared budget enforcement, and hosted operations remain pending. |
| Remaining gates | Portfolio Release Owner Acceptance is separate from WP1 Preflight and Owner Acceptance, WP2 acceptance, and the WP3 Owner Cost Approval Gate. WP4–WP6 retain their existing order. |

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
| Deployment | The Pages workflow deploys the static portfolio. The main CI workflow covers tests and the Docker smoke test. The hosted API remains pending. |
| Licensing | Wikipedia excerpts, patent references and the Wikimedia Commons diagram are attributed in [NOTICE](../NOTICE.md) and [References](REFERENCES.md). |
| Unverified assumptions | Claude model id and prices taken from Anthropic's model table cached 2026-11-03; must be re-confirmed before enabling. Cloud free-tier terms not checked. |
| Incomplete features | LLM fallback for intent/parameter extraction implemented in the provider but not wired (no measured need); hosted deployment; managed database for a multi-instance ledger; dependency scanning. |
| Technical risks | SQLite ledger on an ephemeral, multi-instance container would enforce budgets per instance; mitigation: single instance or managed DB. |

## Next phase

Portfolio Release Owner Acceptance covers the public site. Development resumes with the existing WP1 acceptance and WP2 work. Paid model evaluation requires the WP3 Owner Cost Approval Gate. Hosted identity and API deployment remain later development work.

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
