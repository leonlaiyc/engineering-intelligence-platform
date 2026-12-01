# Product Requirements: Equipment Investigation Workbench

An AI-enabled workbench for reliable engineering knowledge retrieval, equipment data exploration, and
reproducible equipment performance investigations.

## 1. Problem

When a customer reports that a tool has become less productive, an engineer or analyst first spends time
(a) finding trustworthy background knowledge about the equipment and (b) pulling, cleaning and summarising
operational data, before any real investigation can start. Both steps are slow and error-prone, and generic chat
assistants make them riskier: they can invent references, compute numbers wrongly, or expose documents to people
who should not see them.

## 2. Users

| User | Need |
|---|---|
| Field / equipment engineer | quick, cited answers about the equipment principle and pressure control |
| Equipment data analyst | a consistent, validated data package for a tool and period |
| Reviewer / visitor (public demo) | try the workflow safely, see how it is evaluated |

## 3. Scope

Domain: **plasma etching equipment, chamber pressure control.** Two functions plus one analytics case study.

### Function 1: Engineering Knowledge Assistant (RAG)

Answers four core questions, in English, Traditional Chinese or mixed input, with citations to retrieved,
authorised evidence:

| ID | Question |
|---|---|
| Q1 | How does plasma etching work? |
| Q2 | What is the role of the throttle valve? |
| Q3 | How is chamber pressure controlled? |
| Q4 | What factors affect chamber pressure stability? |

Requirements: every normal answer goes through retrieval and generation (no lookup table of canned answers);
retrieval is filtered by the caller's role *before* similarity scoring; every citation ID must belong to evidence
retrieved and authorised for this request; when evidence is insufficient the assistant says so. Images are
retrieved through reviewed captions and metadata; the system does not claim visual understanding.

### Function 2: Equipment Data Assistant

"Provide operational data for Tool X over the past N days" for Tools A-C and N = 1-30, from English, Chinese or
mixed input. Output is a deterministic data package: descriptive KPIs with historical, chamber and comparable-tool
comparisons; diagnostic data (states, recipes, chamber process times, pressure deviation, events); data quality
and availability; charts; an analysis-ready CSV and data dictionary; and an entry point to Function 1.
All numbers are computed by Python/SQL. No free-form text-to-SQL and no model-executed code.

**Boundary.** Function 2 ends at trustworthy, analysis-ready data. It does not claim root causes, choose the
statistical framework, recommend repairs or change equipment parameters.

### Independent Analytics Case Study (not an agent)

One user story: *the customer reported a decline in productivity for Tool C over the past seven days.* A
parameterised notebook takes the Function 2 data and works through six Given -> Use -> To steps, then compares
findings to the simulation ground truth. It is a human-led analysis artefact, not a third assistant.

## 4. Roles

| Role | General knowledge | Restricted knowledge | Equipment data | Export |
|---|---|---|---|---|
| Viewer (default) | yes | no | no | no |
| Engineer | yes | yes | no | no |
| Analyst | yes | no | yes | yes |

Sandbox roles demonstrate enforcement in a public demo; they are not enterprise identity.

## 5. Non-functional requirements

* Bilingual UI and fixed bilingual templates for expected errors (no tokens spent on them).
* Cost control: per-session and per-IP request limits, global daily and monthly LLM budget with atomic
  reservation, all values in `config/settings.toml`.
* Structured request logs without full question text by default; optional Helpful / Not helpful feedback.
* Static fallback pages that work without the backend, clearly labelled as recorded examples.
* Brand neutrality: no target-company branding; third-party sources keep their own publisher attribution.

## 6. Out of scope

More knowledge topics; real equipment connections; arbitrary SQL; autonomous root-cause agents; self-hosted LLMs;
Kubernetes or microservices; enterprise SSO.

## 7. Success criteria

| Area | Criterion |
|---|---|
| Data | dataset reproducible from the seed; all invariants tested |
| Function 2 | KPIs match an independent reference implementation within stated tolerances |
| Case study | runs from a clean kernel for any tool/window; findings compared to ground truth after the analysis |
| Function 1 | retrieval evaluated on 24 cases (Hit Rate@K etc.); zero unauthorised documents retrieved in tests |
| Security | role matrix, token tampering, prompt injection and export tests pass |
| Cost | concurrent reservation test cannot exceed the configured budget |
| Honesty | documentation separates Implemented / Planned / Deferred; mock results never reported as model quality |
