# Product Requirements: Engineering Intelligence Platform (EIP)

An AI-enabled workbench for reliable engineering knowledge retrieval, equipment data exploration, and
reproducible equipment performance investigations.

[Owner-approved project goals](EIP_PROJECT_GOALS.md) govern this PRD. The Demo-first phase gives the owner a complete
local review of the workflow through a static site before the next backend gap assessment.

## Product principles

1. **Small functional scope, complete lifecycle.** Cover requirements, design, implementation, evaluation,
   deployment, monitoring and improvement for two narrowly scoped functions and one case study.
2. **Learning through implementation.** Build and evaluate the retrieval and generation stages of RAG.
   The static portfolio prototype can use curated answers. The final Knowledge Assistant requires the RAG path.
3. **Domain-aware design.** Use plasma etching and chamber-pressure control as a credible context for a
   transferable investigation process.
4. **Explainable and reproducible analytics.** Choose methods the analyst can explain, verify and rerun.
5. **Human-led investigation.** The assistants supply cited knowledge and data. Analysts and equipment experts
   test hypotheses, assess limitations and make decisions.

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
Ask for a single equipment identifier and a single whole-day lookback when the input is missing or ambiguous.
Preserve the input for correction. Report the cause, affected scope, available metrics and limits of partial
data. Export the submitted query and historical baseline even when a different draft is on screen.

**Boundary.** Function 2 ends at trustworthy, analysis-ready data. It does not claim root causes, choose the
statistical framework, recommend repairs or change equipment parameters.

### Independent Analytics Case Study (not an agent)

One user story: *the customer reported a decline in productivity for Tool C over the past seven days.* A
parameterised notebook takes the Function 2 data through problem understanding, decomposition, hypothesis testing,
impact quantification, recommendations and a follow-up validation plan. The case study explains why each step is
needed, what it uses, what it asks, what the evidence shows and what goes into the next step. The analyst compares
findings with the simulation ground truth after the primary investigation. The Tool C case entry selects C/7 and
replaces the prior query context. Users still submit the request under their selected role.

## 4. Roles

| Role | General knowledge | Restricted knowledge | Equipment data | Export |
|---|---|---|---|---|
| Viewer (default) | yes | no | no | no |
| Engineer | yes | yes | no | no |
| Analyst | yes | no | yes | yes |

Sandbox roles demonstrate enforcement in a public demo; they are not enterprise identity.

## 5. Non-functional requirements

* The interface language controls labels, fields and charts. Output language controls answer content. Auto uses
  Traditional Chinese for input with Han characters. Preserve source titles, original quotes and saved Mock output.
* Independent cost controls for daily session and IP requests, personal daily model tokens, and global daily and
  monthly paid-model budgets with atomic reservation. Local sandbox sessions stand in for personal accounts.
  The static demo gives each page load eight simulated requests. Denied requests can count toward that allowance.
  Static fallback examples use zero simulated requests, model tokens and paid budget.
* Structured request logs without full question text by default; optional Helpful / Not helpful feedback.
* Static fallback pages that work without the backend, clearly labelled as recorded examples.
* Brand neutrality: no target-company branding; third-party sources keep their own publisher attribution.

## Demo presentation and acceptance

| Page | What it shows |
|---|---|
| Overview | Entry points for both assistants and the sole Tool C case, with explicit synthetic-data and mode labels. |
| Live Demo | Editable questions with visible Prototype or Recorded status before submit. The first question shows the licensed RIE schematic, and questions 2–4 show the public pressure-control schematic. Analyst can query and export any of the 90 saved equipment cases. Exercises cover the three roles, error responses, usage exhaustion and service interruption. |
| Recorded Examples | Saved Mock answers preserve original content, date and citations. Equipment samples and CSV require Analyst in this sandbox. Return to the originating assistant and draft. |
| Case Study | Customer report, findings, six steps with evidence, prioritized actions, validation plan and technical appendix. Open the chart originals, report and executed Notebook. |
| Architecture and Evaluation | Shared checks, separate function paths, results validation, local safeguards, offline measurements and real-provider test gaps. |
| Improvement and References | Experiments, adopted and rejected trade-offs, monitoring evidence, source and image licenses, project limits and direct CSV data dictionary access. |

Use linkable fragments and a keyboard-operable layout. Keep the main query within the first mobile viewport, label
wide scrollable tables, and announce request completion. The [Demo Acceptance Report](reviews/DEMO_ACCEPTANCE_REPORT.md)
records the browser checks and the owner review sequence. The [Evaluation Specification](EVALUATION_SPECIFICATION.md)
tracks the 20 final-product criteria and their coverage in the demo.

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
