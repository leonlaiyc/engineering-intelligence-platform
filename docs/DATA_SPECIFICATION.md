# Data Specification

**Every record in this dataset is SYNTHETIC.** It was produced by `backend/workbench/data/generator.py`
to exercise the workbench. It does not describe any real tool, fab, vendor or process.

## 1. Scope

| Item | Value |
|---|---|
| Tools | A, B, C (generic "synthetic plasma etch tool") |
| Chambers | 2 per tool (`A-CH1` ... `C-CH2`), 6 in total |
| Period | 60 days, 2026-10-02 to 2026-11-30 (snapshot date 2026-11-30) |
| Grain | one row per processed wafer; state segments split at midnight |
| Seed | 20261130 (fixed; `GeneratorConfig.seed`) |
| Build | `python scripts/build_dataset.py` -> `data/equipment.sqlite` (~100k wafer rows, ~30 s) |

## 2. Tables

| Table | Grain / key | Purpose |
|---|---|---|
| `dataset_metadata` | key | classification (`SYNTHETIC ...`), generator version, seed, snapshot date, time convention |
| `equipment` | `tool_id` | tool list |
| `chamber` | `chamber_id` -> `equipment` | chamber list |
| `recipe` | `recipe_id` | three synthetic recipes: nominal minutes per wafer and an illustrative pressure setpoint |
| `equipment_state_log` | `segment_id` -> `chamber`, `equipment_events` | non-overlapping state segments, never crossing midnight |
| `production_runs` | `run_id` -> `chamber`, `recipe` | one row per wafer: lot, recipe, start/end, process minutes |
| `sensor_summary` | `run_id` -> `production_runs` | per-wafer pressure setpoint, actual pressure, throttle valve position |
| `equipment_events` | `event_id` -> `chamber` | scheduled PM and unscheduled stops; linked from DOWN segments |

Tables that were considered and not created: `data_quality_records` (data quality is *detected* by the data
service from the data itself instead of being declared in a table).

### Recipes (synthetic)

| recipe_id | nominal min/wafer | pressure setpoint (mTorr) |
|---|---|---|
| R-S | 2.5 | 20 |
| R-M | 4.0 | 35 |
| R-L | 6.0 | 50 |

The pressure values are illustrative numbers for a demonstration, not process recommendations.

## 3. Equipment states

The state model borrows the *idea* of separating productive, standby and down time from public descriptions of
SEMI E10. It is a simplification and does **not** claim conformance with SEMI E10.

| State | Meaning here | Reason codes |
|---|---|---|
| `PRODUCTIVE` | a wafer is being processed | `PROCESSING` |
| `STANDBY` | available but not processing | `IDLE`, `NO_MATERIAL`, `SHIFT_HANDOVER` |
| `SCHEDULED_DOWN` | planned maintenance | `PREVENTIVE_MAINTENANCE` |
| `UNSCHEDULED_DOWN` | unplanned stop | `PROCESS_ALARM`, `TRANSFER_ALARM`, `VACUUM_ALARM` |
| `UNKNOWN` | no data was collected | `DATA_COLLECTION_GAP` |

Invariants (all tested in `tests/test_data_generator.py`):

* segments of one chamber never overlap, have positive duration and never cross midnight;
* the segments of every chamber-day sum to exactly 1,440 minutes;
* every wafer lies inside a `PRODUCTIVE` segment, and `PRODUCTIVE` minutes per chamber-day equal the sum of wafer
  process minutes;
* every DOWN segment links to an event; event duration equals the sum of its segments.

## 4. Time accounting and KPI definitions

All time KPIs are **chamber-hours**. A two-chamber tool observed for one day has 48 chamber-hours. Tool totals
are sums over chambers and are never presented as wall-clock tool-hours.

| KPI | Numerator | Denominator | Unit | Grain |
|---|---|---|---|---|
| `output_wafers` | wafers completed | - | wafers | any |
| `output_per_day` | wafers | days in window | wafers/day | tool or chamber |
| `productive_h` | PRODUCTIVE minutes / 60 | - | chamber-hours | any |
| `standby_h`, `no_material_h` | STANDBY minutes (all / NO_MATERIAL) / 60 | - | chamber-hours | any |
| `scheduled_down_h`, `unscheduled_down_h`, `unknown_h` | state minutes / 60 | - | chamber-hours | any |
| `observed_h` | all state minutes / 60 | - | chamber-hours | any |
| `productive_share` | productive_h | observed_h - unknown_h | fraction | any |
| `throughput_wph` | output_wafers | productive_h | wafers per productive chamber-hour | any |
| `avg_process_min` | sum of process minutes | wafers | min/wafer | any |
| pressure deviation | actual - setpoint | - | mTorr | wafer, averaged per chamber-day |

Identity used by the case study: `output = productive_h x throughput_wph`, and because productive time equals
the sum of process times, `throughput_wph = 60 / avg_process_min`.

**Comparison conditions.** Historical comparison uses the 28 days before the requested window (truncated at the
dataset start, with a stated limitation). Comparable-tool comparison uses the same days on the other tools and
does not control for recipe mix; the data package says so.

## 5. Simulation model

Per chamber, the simulator alternates a standby gap (exponential, mean 25 min; reason `NO_MATERIAL` with
probability 0.30, else `IDLE`) and a lot of 25 wafers with one recipe (baseline mix R-S/R-M/R-L = 40/40/20).
Wafer process time = nominal x chamber speed factor (0.99-1.02) x lognormal noise (sd 0.03).
PM: every 14 days, 6 h, staggered. Faults: Poisson arrivals (mean 6 days; 5 days on Tool B), lognormal durations
(median 75 min, clipped 20 min - 8 h). Faults wait for the current wafer to finish.

**Simplification:** a wafer that would cross midnight waits for the next day (`SHIFT_HANDOVER` standby, at most
one wafer duration per chamber-day). This keeps daily aggregation exact.

All random numbers for a lot are drawn up front, so switching an injected effect off leaves the random streams
unchanged. This makes counterfactual datasets comparable.

## 6. Ground truth (separate file)

`evaluation/ground_truth/ground_truth.json` is written by the generator and is **only** read by the appendix of
the case study notebook and by evaluation scripts. A test asserts that no module under `backend/workbench/`
other than the generator references it, and another test asserts that the notebook only opens it after the
analysis and report are complete.

| ID | Injected effect | Affected | Start | Simulated magnitude |
|---|---|---|---|---|
| H1 | more standby (waiting for material) | C-CH1, C-CH2 | 2026-11-24 | inter-lot gap mean x1.8; NO_MATERIAL probability 0.30 -> 0.70 |
| H2 | slower processing | C-CH2 | 2026-11-24 | process time +0% rising linearly to +15% at end of 2026-11-30 |
| H3 | recipe mix shift | C-CH1, C-CH2 | 2026-11-24 | R-S/R-M/R-L 40/40/20 -> 25/35/40 |
| H4 | pressure deviation and valve position shift | C-CH2 | 2026-11-22 | bias up to +1.5 mTorr, noise up to x3, valve +8 % |

**H2-H4 relationship.** Both come from one latent "chamber condition index" that ramps from 0 (2026-11-22) to 1
(end of 2026-11-30). The sensor shift appears two days before the slowdown. The sensor does not cause the
slowdown in the simulation; they share a driver. An analysis can establish association, not mechanism.

**Interactions.** H1 changes available time; H2 and H3 change minutes per wafer. Because gaps are drawn per lot,
longer lots also mean fewer gaps per day, so the effects are not additive.
`scripts/build_counterfactuals.py` measures the true one-at-a-time impact of each effect:

| Counterfactual (Tool C, final 7 days) | Output/day |
|---|---|
| all effects on (published data) | 449.6 |
| H1 off | 514.4 |
| H2 off | 463.9 |
| H3 off | 487.4 |
| H1, H2, H3 off | 583.1 |

## 7. Injected data quality issues

| ID | Issue | Where |
|---|---|---|
| DQ-1 | state and production collection gap (state `UNKNOWN`, no runs), about 08:00-12:00, snapped to wafer boundaries | B-CH1, 2026-11-27 |
| DQ-2 | sensor rows missing for every run of the day | C-CH1, 2026-11-27 |
| DQ-3 | ~0.4 % of `pressure_actual_mtorr` values NULL | all chambers |
| DQ-4 | 5 physically invalid readings (`-1.0` mTorr) | random |

The data service detects and reports all four; it excludes NULL and negative readings from sensor statistics.

## 8. Analysis-ready export (CSV) data dictionary

The chamber-day CSV export (`/api/equipment/export.csv`) has one row per chamber-day for the requested window and its
baseline. Columns are documented in `DATA_DICTIONARY` in `backend/workbench/equipment/service.py` and returned by
`/api/equipment/data-dictionary`. Every row carries `data_classification = SYNTHETIC`.
