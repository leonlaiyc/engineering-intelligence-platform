"""Builds analytics/tool_productivity_investigation.ipynb from the cell sources below.

Keeping the notebook source in a .py file makes review diffs readable. Run:
    python analytics/build_notebook.py            # write the notebook
    python analytics/build_notebook.py --execute  # write and execute it (outputs saved in place)
"""
from __future__ import annotations

import sys
from pathlib import Path

import nbformat as nbf

HERE = Path(__file__).resolve().parent
NB_PATH = HERE / "tool_productivity_investigation.ipynb"
GT_MARKER = "## Appendix: Comparison with the simulation ground truth"

cells: list[tuple[str, str]] = []
md = lambda s: cells.append(("md", s.strip("\n")))   # noqa: E731
code = lambda s: cells.append(("code", s.strip("\n")))  # noqa: E731

md("""
# Tool productivity investigation

**Data classification: SYNTHETIC.** Every number in this notebook comes from a generated demonstration dataset.
It does not describe any real tool, fab or vendor.

**User story.** *The customer reported a decline in productivity for Tool C over the past seven days and
requested assistance with the investigation.*

I structure each step as **Given {data}, Use {model}, To {expected result}**. I start from the data package that
the Equipment Data Assistant (Function 2) returns, so the KPIs here are computed by the same service the
application uses. I deliberately do not assume a cause at the start.

The analysis is parameterised: change `TOOL_ID`, `LOOKBACK_DAYS` or `SNAPSHOT_DATE` in the next cell and re-run.
The narrative markdown describes the method; the findings themselves are printed by code from the data.
""")

code("""
# Parameters (papermill-compatible tag: parameters)
TOOL_ID = "C"
LOOKBACK_DAYS = 7
SNAPSHOT_DATE = "2026-11-30"
DB_PATH = "data/equipment.sqlite"
""")

code("""
import json, sys, warnings
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from IPython.display import Image, Markdown, display

ROOT = Path.cwd()
while not (ROOT / "config" / "settings.toml").exists():
    ROOT = ROOT.parent
sys.path[:0] = [str(ROOT / "backend"), str(ROOT / "analytics")]
warnings.filterwarnings("ignore", category=FutureWarning)

from workbench.equipment.service import EquipmentDataService
import investigation as inv

FIG_DIR = ROOT / "analytics" / "outputs" / "figures"
FIG_DIR.mkdir(parents=True, exist_ok=True)
OUT_DIR = ROOT / "analytics" / "outputs"
pd.set_option("display.width", 140)

svc = EquipmentDataService(ROOT / DB_PATH, date.fromisoformat(SNAPSHOT_DATE))
pkg = svc.data_package(TOOL_ID, LOOKBACK_DAYS)          # Function 2 data package
WIN, BASE = pkg["window"], pkg["baseline_window"]
print("Data source:", pkg["data_source"]["classification"], "|", pkg["data_source"]["dataset_version"])
print(f"Requested window: {WIN['start']} to {WIN['end']} ({WIN['days']} days)")
print(f"Baseline window:  {BASE['start']} to {BASE['end']} ({BASE['days']} days)")
print("Data quality status:", pkg["data_quality"]["status"])
for issue in pkg["data_quality"]["issues"]:
    print("  -", issue["type"], issue["chamber_id"] or "", issue["detail"])

def save(fig, name):
    path = FIG_DIR / name
    fig.savefig(path, dpi=130, bbox_inches="tight", facecolor="#fcfcfb")
    plt.close(fig)
    display(Image(filename=str(path)))
""")

# ---------------------------------------------------------------- Step 1
md("""
## Step 1. Understand the problem

**Given** daily output, historical records and comparable tools from the Function 2 data package,
**use** descriptive statistics and comparative analysis,
**to** confirm whether the decline exists, how large it is, when it started and whether it is specific to this tool.

I would start with descriptive statistics because I want to understand whether the reported decline is
consistent across the equipment fleet. If every tool dropped at the same time, I would look at shared causes
(material supply, scheduling, the data pipeline) before looking inside one tool.

Daily output is my unit of analysis. Individual wafers within a day are not independent, and consecutive days may
be correlated too, so I check the lag-1 autocorrelation and use Newey-West (HAC) standard errors for the shift.
""")

code("""
fleet = pd.DataFrame([{
    "tool": c["tool_id"],
    "output/day (baseline)": c["baseline"]["output_per_day"],
    "output/day (window)": c["window"]["output_per_day"],
    "change": c["output_per_day_change"],
    "productive share (baseline)": c["baseline"]["productive_share"],
    "productive share (window)": c["window"]["productive_share"],
} for c in pkg["descriptive"]["comparable_tools"]]).set_index("tool")
display(fleet.style.format({"change": "{:+.1%}", "productive share (baseline)": "{:.1%}",
                            "productive share (window)": "{:.1%}", "output/day (baseline)": "{:.1f}",
                            "output/day (window)": "{:.1f}"}))

frames = {t: svc.analysis_frame(t, LOOKBACK_DAYS) for t in svc.tools}
tool_daily = {}
for t, f in frames.items():
    d = f.groupby("day").agg(output=("output_wafers", "sum"), productive_h=("productive_h", "sum"),
                             unknown_h=("unknown_h", "sum"), period=("period", "first")).reset_index()
    d["in_window"] = (d["period"] == "window").astype(int)
    tool_daily[t] = d

fig, ax = plt.subplots(figsize=(9, 3.6))
for t in svc.tools:
    d = tool_daily[t]
    ax.plot(pd.to_datetime(d["day"]), d["output"], color=inv.COLORS.get(t, "#888"), lw=2 if t == TOOL_ID else 1.4,
            label=f"Tool {t}" + (" (requested)" if t == TOOL_ID else ""))
ax.axvspan(pd.to_datetime(WIN["start"]) - pd.Timedelta(hours=12), pd.to_datetime(WIN["end"]) + pd.Timedelta(hours=12),
           color="#e4e3df", alpha=0.5, lw=0)
ax.text(pd.to_datetime(WIN["start"]), ax.get_ylim()[1], " requested window", color=inv.INK2, fontsize=8, va="top")
inv.style_axes(ax, "Daily output by tool (synthetic data)", "wafers per day")
inv.date_axis(ax)
ax.legend(frameon=False, fontsize=8, ncol=3, loc="lower left")
save(fig, "step1_daily_output_by_tool.png")
""")

code("""
d = tool_daily[TOOL_ID]
base = d[d.in_window == 0]["output"]
rho = inv.lag1_autocorr(base)
shift = inv.window_shift_hac(d, "output")
z = (d[d.in_window == 1]["output"] - base.mean()) / base.std(ddof=1)
step1 = {
    "baseline_mean": float(base.mean()), "baseline_sd": float(base.std(ddof=1)), "lag1_autocorr": rho,
    "window_mean": float(d[d.in_window == 1]["output"].mean()), "hac_shift": shift,
    "days_below_2sd": int((z < -2).sum()), "first_day_below_2sd": (d[d.in_window == 1]["day"][z < -2].min() if (z < -2).any() else None),
    "other_tools_change": {c["tool_id"]: c["output_per_day_change"] for c in pkg["descriptive"]["comparable_tools"] if c["tool_id"] != TOOL_ID},
}
print(f"Tool {TOOL_ID} baseline output: {step1['baseline_mean']:.1f} wafers/day (SD {step1['baseline_sd']:.1f}, lag-1 autocorrelation {rho:.2f})")
print(f"Window output: {step1['window_mean']:.1f} wafers/day")
print(f"Shift (HAC, maxlags=2): {shift['shift']:+.1f} wafers/day, 95% CI [{shift['ci_low']:.1f}, {shift['ci_high']:.1f}], p = {shift['p_value']:.2g}")
print(f"Window days more than 2 SD below the baseline mean: {step1['days_below_2sd']} of {LOOKBACK_DAYS} (first: {step1['first_day_below_2sd']})")
print("Other tools, change in output/day:", {k: f"{v:+.1%}" for k, v in step1["other_tools_change"].items()})
""")

md("""
**Reading Step 1.** The printed numbers above give the size, timing and specificity of the decline.
Two caveats I keep in mind: the comparable tools run the same synthetic recipe catalogue but are not a randomised
control, and the Function 2 data-quality section lists collection gaps that can depress output on specific days
(for example a state/production gap on one Tool B chamber). Those days lower that tool's total without reflecting
real production.

**Output of Step 1: problem definition.** The problem I carry forward is the change in output per day for the
requested tool, between the baseline window and the requested window.
""")

# ---------------------------------------------------------------- Step 2
md("""
## Step 2. Decompose the problem

**Given** the Step 1 result, productive time, equipment states, output and processing time,
**use** descriptive statistics and an exact KPI decomposition,
**to** separate a drop that comes from *less production time* from a drop that comes from *slower production per hour*.

Because productive time is exactly the sum of wafer process times in this dataset,

`output/day = productive hours/day x 60 / minutes per wafer`

and in logs the change splits additively:

`dln(output) = dln(productive hours) - dln(minutes per wafer)`.

Minutes per wafer can change because the work changed (recipe mix, and which chamber ran it) or because the same
work got slower. I split it with a shift-share over (chamber, recipe) cells. The split depends on the order of
the two terms, so I also print the reverse order.
""")

code("""
runs = svc.q.frame("runs", start_day=BASE["start"], end_day=WIN["end"])
runs = runs[runs.tool_id == TOOL_ID].copy()
runs["period"] = np.where(runs["day"] >= WIN["start"], "window", "baseline")
state_daily = frames[TOOL_ID]
dec = inv.decompose(runs, state_daily, BASE["days"], WIN["days"])
rev = inv.reverse_order_split(runs)

dm = dec.minutes_win - dec.minutes_base
rate_total = sum(dec.rate_minutes_by_chamber.values())
assert abs(dec.mix_minutes + rate_total - dm) < 1e-9, "shift-share must be exact"
check = dec.prod_h_win * 60 / dec.minutes_win
print(f"Identity check: productive h/day x 60 / min per wafer = {check:.2f} vs observed {dec.output_win:.2f} wafers/day")

def share(part):  # share of the minutes-per-wafer change in log terms
    return dec.dln_minutes * part / dm if dm else 0.0

components = pd.DataFrame([
    {"component": "Productive time per day", "log change": dec.dln_prod_time},
    {"component": "Recipe / chamber mix (minutes per wafer)", "log change": -share(dec.mix_minutes)},
    *[{"component": f"Within-recipe speed, {ch}", "log change": -share(v)} for ch, v in sorted(dec.rate_minutes_by_chamber.items())],
])
components["share of output change"] = components["log change"] / dec.dln_output
components.loc[len(components)] = ["Total (log change in output/day)", dec.dln_output, components["share of output change"].sum()]
display(components.style.format({"log change": "{:+.4f}", "share of output change": "{:.1%}"}))
print(f"Productive hours/day: {dec.prod_h_base:.2f} -> {dec.prod_h_win:.2f} chamber-hours")
print(f"Minutes per wafer:    {dec.minutes_base:.3f} -> {dec.minutes_win:.3f}  (mix {dec.mix_minutes:+.3f}, speed {rate_total:+.3f})")
print(f"Reverse order split:  mix {rev['mix']:+.3f}, speed {rev['rate']:+.3f}")
""")

code("""
fig, ax = plt.subplots(figsize=(8, 2.8))
comp = components.iloc[:-1]
ax.barh(comp["component"], comp["log change"] * 100, color=["#2a78d6" if v < 0 else "#eb6834" for v in comp["log change"]], height=0.55)
ax.axvline(0, color=inv.INK2, lw=0.8)
for y, v in enumerate(comp["log change"] * 100):
    ax.text(v, y, f" {v:+.1f}", va="center", ha="left" if v >= 0 else "right", fontsize=8, color=inv.INK)
ax.invert_yaxis()
inv.style_axes(ax, f"Tool {TOOL_ID}: contributions to the change in output/day (log points x100)")
ax.grid(axis="x", color=inv.GRID); ax.grid(axis="y", visible=False)
save(fig, "step2_decomposition.png")
""")

md("""
**Output of Step 2: performance components.** The table says how much of the decline is explained by fewer
productive hours, by a heavier recipe/chamber mix and by slower processing within the same recipe, chamber by
chamber. Each component becomes a hypothesis that I test with its own data in Step 3.
""")

# ---------------------------------------------------------------- Step 3
md("""
## Step 3. Form and test hypotheses

**Given** the Step 2 components plus recipe, chamber, event and sensor data (and public engineering knowledge from
the Knowledge Assistant where it helps interpret a signal),
**use** comparative analysis, fixed-effects regression, a chi-square test and EWMA charts,
**to** assess each hypothesis as *Supported*, *Not supported* or *Insufficient evidence*.

*Supported* means the synthetic data is consistent with the hypothesis. It does not prove a physical root cause.

| ID | Hypothesis | Rationale | Data | Model | Expected evidence if true |
|---|---|---|---|---|---|
| H1 | More standby / down time | Step 2 productive-time component | chamber-day state hours, standby reasons | Difference-in-differences vs. the other tools, day and chamber fixed effects, SE clustered by day | Productive share falls for the requested tool's chambers only; NO_MATERIAL or downtime hours rise |
| H2 | One chamber processes slower | Step 2 within-recipe speed component | wafer process time by recipe | Recipe-adjusted process-time index; DiD per chamber; EWMA chart | Index rises for one chamber, same recipe, relative to the fleet |
| H3 | Recipe mix shifted to longer recipes | Step 2 mix component | recipe per lot | Chi-square test on lot counts (lots are the scheduling unit); same test on other tools as a negative control | Share of long recipe rises on this tool only |
| H4 | A sensor shows abnormal change | Candidate explanation for H2 | daily pressure deviation and valve position | EWMA chart with baseline limits, per chamber | A chamber leaves its control band |
| H4.1 | If H4: sensor change relates to process time | Link H4 and H2 | chamber-day and wafer-level pairs | Correlation over days; within-day wafer-level regression with day fixed effects | Association; mechanism cannot be established from this data |

Confounders I control for: recipe (H2 compares within recipe), fleet-wide day effects (day fixed effects),
and chamber differences (chamber fixed effects). I aggregate to chamber-day or lot level so that wafers from the
same lot or day are not treated as independent observations.
""")

code("""
fleet_cd = pd.concat(frames.values(), ignore_index=True)
fleet_cd["in_window"] = fleet_cd["period"] == "window"
fleet_cd["treated"] = fleet_cd["tool_id"] == TOOL_ID
fleet_cd["standby_share"] = fleet_cd["standby_h"] / (fleet_cd["observed_h"] - fleet_cd["unknown_h"])
fleet_cd["down_h"] = fleet_cd["scheduled_down_h"] + fleet_cd["unscheduled_down_h"]

h1 = {y: inv.did_fixed_effects(fleet_cd, y, "treated")
      for y in ["productive_share", "standby_h", "no_material_h", "unscheduled_down_h", "down_h"]}
h1_table = pd.DataFrame(h1).T[["effect", "ci_low", "ci_high", "p_value", "n_rows", "n_day_clusters"]]
display(h1_table.style.format({"effect": "{:+.3f}", "ci_low": "{:+.3f}", "ci_high": "{:+.3f}", "p_value": "{:.2g}"}))

sr = pkg["diagnostic"]["standby_reasons"]
print("Standby hours by reason, baseline (28 days) vs window:", sr["baseline_h"], "|", sr["window_h"])
ev = pd.DataFrame(pkg["diagnostic"]["events"])
print(f"Equipment events overlapping the window for Tool {TOOL_ID}:", 0 if ev.empty else len(ev))
if not ev.empty:
    display(ev[["event_id", "chamber_id", "event_type", "reason_code", "start_ts", "end_ts"]])
""")

code("""
# H2: recipe-adjusted process-time index (fleet baseline mean per recipe = 1.0)
all_runs = svc.q.frame("runs", start_day=BASE["start"], end_day=WIN["end"])
all_runs["period"] = np.where(all_runs["day"] >= WIN["start"], "window", "baseline")
ref = all_runs[all_runs.period == "baseline"].groupby("recipe_id")["process_time_min"].mean()
all_runs["log_index"] = np.log(all_runs["process_time_min"] / all_runs["recipe_id"].map(ref))
cd = (all_runs.groupby(["chamber_id", "tool_id", "day", "period"])["log_index"].mean().reset_index())
cd["in_window"] = cd["period"] == "window"

h2 = {}
for ch in svc.chambers[TOOL_ID]:
    # Controls are the other tools' chambers only. Keeping the sibling chamber in the control group would let a
    # slowdown in one chamber shift the day fixed effects and bias the other chamber's estimate the opposite way.
    sub = cd[(cd.tool_id != TOOL_ID) | (cd.chamber_id == ch)].copy()
    sub["treated"] = sub["chamber_id"] == ch
    h2[ch] = inv.did_fixed_effects(sub, "log_index", "treated")
h2_table = pd.DataFrame(h2).T
h2_table["approx % slower"] = np.expm1(h2_table["effect"].astype(float))
display(h2_table[["effect", "approx % slower", "ci_low", "ci_high", "p_value"]].style.format(
    {"effect": "{:+.4f}", "approx % slower": "{:+.2%}", "ci_low": "{:+.4f}", "ci_high": "{:+.4f}", "p_value": "{:.2g}"}))

fig, axes = plt.subplots(1, len(svc.chambers[TOOL_ID]), figsize=(10, 3), sharey=True)
ewma_h2 = {}
for ax, ch in zip(np.atleast_1d(axes), svc.chambers[TOOL_ID]):
    s = cd[cd.chamber_id == ch].set_index("day")["log_index"]
    ch_ewma = inv.ewma_chart(s, s.index < WIN["start"])
    ewma_h2[ch] = ch_ewma
    x = pd.to_datetime(ch_ewma.index)
    ax.plot(x, ch_ewma["x"], color="#b8b7b0", lw=1, label="daily index")
    ax.plot(x, ch_ewma["ewma"], color=inv.COLORS.get(ch, "#2a78d6"), lw=2, label="EWMA (lambda 0.2)")
    ax.plot(x, ch_ewma["ucl"], color=inv.INK2, lw=0.8, ls="--", label="control limits")
    ax.plot(x, ch_ewma["lcl"], color=inv.INK2, lw=0.8, ls="--")
    inv.style_axes(ax, f"{ch}: recipe-adjusted process time", "log index vs fleet baseline")
    inv.date_axis(ax)
np.atleast_1d(axes)[0].legend(frameon=False, fontsize=7, loc="upper left")
save(fig, "step3_h2_process_time_ewma.png")
for ch, e in ewma_h2.items():
    sig = e[e.signal]
    print(f"{ch}: first EWMA signal = {sig.index.min() if len(sig) else 'none'}")
""")

code("""
# H3: recipe mix at lot level
lots = all_runs.groupby(["tool_id", "lot_id", "period"])["recipe_id"].first().reset_index()
h3 = {}
for t in svc.tools:
    counts = pd.crosstab(lots[lots.tool_id == t]["period"], lots[lots.tool_id == t]["recipe_id"])
    res = inv.chi_square_mix(counts)
    shares = counts.div(counts.sum(axis=1), axis=0)
    res["share_R-L_baseline"] = float(shares.loc["baseline", "R-L"])
    res["share_R-L_window"] = float(shares.loc["window", "R-L"])
    res["lots_window"] = int(counts.loc["window"].sum())
    h3[t] = res
h3_table = pd.DataFrame(h3).T
display(h3_table.style.format({"chi2": "{:.1f}", "p_value": "{:.2g}", "min_expected": "{:.1f}",
                               "share_R-L_baseline": "{:.1%}", "share_R-L_window": "{:.1%}"}))
rd = pd.DataFrame(pkg["diagnostic"]["recipe_distribution"]).set_index("recipe_id")
fig, ax = plt.subplots(figsize=(6, 2.8))
xpos = np.arange(len(rd))
ax.bar(xpos - 0.2, rd["share_baseline"], width=0.38, color="#b8b7b0", label="baseline")
ax.bar(xpos + 0.2, rd["share_window"], width=0.38, color=inv.COLORS[TOOL_ID] if TOOL_ID in inv.COLORS else "#2a78d6", label="window")
ax.set_xticks(xpos, [f"{i}\\n({m:g} min nominal)" for i, m in zip(rd.index, rd["nominal_process_min"])])
inv.style_axes(ax, f"Tool {TOOL_ID}: share of wafers by recipe", "share of wafers")
ax.legend(frameon=False, fontsize=8)
save(fig, "step3_h3_recipe_mix.png")
""")

code("""
# H4: sensor EWMA per chamber (pressure deviation = actual - setpoint; invalid and NULL readings excluded by Function 2)
sensor = pd.concat([f[["chamber_id", "day", "period", "pressure_dev_mean", "valve_position_mean", "sensor_n_valid"]]
                    for f in frames.values()], ignore_index=True)
h4 = {}
for ch, g in sensor.groupby("chamber_id"):
    g = g.set_index("day").sort_index()
    for col in ["pressure_dev_mean", "valve_position_mean"]:
        e = inv.ewma_chart(g[col], g.index < WIN["start"])
        sig = e[e.signal]
        h4[(ch, col)] = {"first_signal": sig.index.min() if len(sig) else None, "n_signal_days": int(len(sig)),
                         "last_ewma": float(e["ewma"].iloc[-1]), "baseline_mean": e.attrs["mu"], "baseline_sd": e.attrs["sigma"],
                         "missing_days": int(g[col].isna().sum())}
        if ch in svc.chambers[TOOL_ID] and col == "pressure_dev_mean":
            h4[(ch, col)]["_chart"] = e
# Valve position depends on the recipe's pressure setpoint, so a recipe-mix shift moves it even when nothing
# is wrong. Adjust it within recipe (wafer value minus the fleet baseline mean for that recipe) before charting.
sens_all = pd.concat([svc.q.frame("sensor", tool_id=t, start_day=BASE["start"], end_day=WIN["end"]) for t in svc.tools])
valve_ref = sens_all[sens_all.day < WIN["start"]].groupby("recipe_id")["throttle_valve_position_pct"].mean()
sens_all["valve_adj"] = sens_all["throttle_valve_position_pct"] - sens_all["recipe_id"].map(valve_ref)
valve_adj = sens_all.groupby(["chamber_id", "day"])["valve_adj"].mean().rename("valve_position_recipe_adj").reset_index()
sensor = sensor.merge(valve_adj, on=["chamber_id", "day"], how="left")
for ch, g in sensor.groupby("chamber_id"):
    g = g.set_index("day").sort_index()
    e = inv.ewma_chart(g["valve_position_recipe_adj"], g.index < WIN["start"])
    sig = e[e.signal]
    h4[(ch, "valve_position_recipe_adj")] = {"first_signal": sig.index.min() if len(sig) else None, "n_signal_days": int(len(sig)),
        "last_ewma": float(e["ewma"].iloc[-1]), "baseline_mean": e.attrs["mu"], "baseline_sd": e.attrs["sigma"],
        "missing_days": int(g["valve_position_recipe_adj"].isna().sum())}
h4_table = pd.DataFrame({k: {kk: vv for kk, vv in v.items() if kk != "_chart"} for k, v in h4.items()}).T.sort_index()
display(h4_table)
print("Raw valve position signals on a chamber whose recipe-adjusted valve position does not signal are a recipe-mix artefact:")
for ch in svc.chambers[TOOL_ID]:
    print(f"  {ch}: raw valve first signal {h4[(ch, 'valve_position_mean')]['first_signal']}, "
          f"recipe-adjusted first signal {h4[(ch, 'valve_position_recipe_adj')]['first_signal']}")

fig, axes = plt.subplots(1, len(svc.chambers[TOOL_ID]), figsize=(10, 3), sharey=True)
for ax, ch in zip(np.atleast_1d(axes), svc.chambers[TOOL_ID]):
    e = h4[(ch, "pressure_dev_mean")]["_chart"]
    x = pd.to_datetime(e.index)
    ax.plot(x, e["x"], color="#b8b7b0", lw=1, label="daily mean deviation")
    ax.plot(x, e["ewma"], color=inv.COLORS.get(ch, "#2a78d6"), lw=2, label="EWMA")
    ax.plot(x, e["ucl"], color=inv.INK2, lw=0.8, ls="--", label="control limits")
    ax.plot(x, e["lcl"], color=inv.INK2, lw=0.8, ls="--")
    inv.style_axes(ax, f"{ch}: pressure deviation", "mTorr (actual - setpoint)")
    inv.date_axis(ax)
np.atleast_1d(axes)[0].legend(frameon=False, fontsize=7, loc="upper left")
save(fig, "step3_h4_pressure_deviation_ewma.png")
""")

code("""
# H4.1: is the sensor change associated with process time? Only examined for chambers where H4 signalled.
from scipy import stats
import statsmodels.formula.api as smf
h41 = {}
signalled = [ch for ch in svc.chambers[TOOL_ID] if h4[(ch, "pressure_dev_mean")]["first_signal"]]
for ch in signalled:
    days = cd[cd.chamber_id == ch].merge(sensor[sensor.chamber_id == ch], on=["chamber_id", "day"], suffixes=("", "_s"))
    base_days = days[days.day < WIN["start"]].dropna(subset=["pressure_dev_mean"])
    late = days[days.day >= h4[(ch, "pressure_dev_mean")]["first_signal"]].dropna(subset=["pressure_dev_mean"])
    rho_base = stats.spearmanr(base_days["pressure_dev_mean"], base_days["log_index"])
    rho_late = stats.spearmanr(late["pressure_dev_mean"], late["log_index"]) if len(late) >= 4 else None
    # Wafer-level, within day: does a wafer with a larger deviation take longer than other wafers that same day?
    sens_w = svc.q.frame("sensor", tool_id=TOOL_ID, start_day=WIN["start"], end_day=WIN["end"])
    w = all_runs.merge(sens_w[["run_id", "pressure_actual_mtorr", "pressure_setpoint_mtorr"]], on="run_id")
    w = w[(w.chamber_id == ch) & (w.pressure_actual_mtorr >= 0)].copy()
    w["dev"] = w["pressure_actual_mtorr"] - w["pressure_setpoint_mtorr"]
    fit = smf.ols("log_index ~ dev + C(day) + C(recipe_id)", data=w).fit(cov_type="cluster", cov_kwds={"groups": pd.factorize(w["lot_id"])[0]})
    h41[ch] = {"spearman_baseline_days": float(rho_base.statistic), "p_baseline": float(rho_base.pvalue), "n_baseline_days": len(base_days),
               "spearman_after_signal_days": float(rho_late.statistic) if rho_late else None,
               "p_after_signal": float(rho_late.pvalue) if rho_late else None, "n_after_signal_days": len(late),
               "within_day_coef": float(fit.params["dev"]), "within_day_p": float(fit.pvalues["dev"]), "n_wafers": int(len(w))}
display(pd.DataFrame(h41).T)
""")

code("""
def verdict_from(p, effect, direction, threshold=0.05):
    if p is None or effect is None:
        return "Insufficient evidence"
    if p < threshold and np.sign(effect) == direction:
        return "Supported"
    return "Not supported"

verdicts = {}
verdicts["H1"] = verdict_from(h1["productive_share"]["p_value"], h1["productive_share"]["effect"], -1)
h2_sig = {ch: verdict_from(v["p_value"], v["effect"], +1) for ch, v in h2.items()}
verdicts["H2"] = "Supported" if any(v == "Supported" for v in h2_sig.values()) else "Not supported"
verdicts["H3"] = verdict_from(h3[TOOL_ID]["p_value"], h3[TOOL_ID]["share_R-L_window"] - h3[TOOL_ID]["share_R-L_baseline"], +1)
h4_sig = [ch for ch in svc.chambers[TOOL_ID] if h4[(ch, "pressure_dev_mean")]["n_signal_days"] >= 2]
verdicts["H4"] = "Supported" if h4_sig else "Not supported"
# H4.1: a temporal association alone (both drifting over the same days) cannot separate a link from a shared driver.
if not h41:
    verdicts["H4.1"] = "Not tested (H4 not supported)"
else:
    any_within = any(v["within_day_p"] < 0.05 and v["within_day_coef"] > 0 for v in h41.values())
    verdicts["H4.1"] = "Supported (within-day association)" if any_within else "Insufficient evidence"

assessment = pd.DataFrame([
    {"hypothesis": "H1 more standby/down time", "verdict": verdicts["H1"],
     "key evidence": f"productive share DiD {h1['productive_share']['effect']:+.3f} (p={h1['productive_share']['p_value']:.2g}); NO_MATERIAL h/chamber-day DiD {h1['no_material_h']['effect']:+.2f}"},
    {"hypothesis": "H2 slower chamber", "verdict": verdicts["H2"],
     "key evidence": "; ".join(f"{ch}: {np.expm1(v['effect']):+.1%} (p={v['p_value']:.2g})" for ch, v in h2.items())},
    {"hypothesis": "H3 recipe mix shift", "verdict": verdicts["H3"],
     "key evidence": f"R-L lot share {h3[TOOL_ID]['share_R-L_baseline']:.0%} -> {h3[TOOL_ID]['share_R-L_window']:.0%} (chi2 p={h3[TOOL_ID]['p_value']:.2g}); other tools p=" + ", ".join(f"{t}:{h3[t]['p_value']:.2g}" for t in svc.tools if t != TOOL_ID)},
    {"hypothesis": "H4 sensor anomaly", "verdict": verdicts["H4"],
     "key evidence": "; ".join(f"{ch}: first EWMA signal {h4[(ch, 'pressure_dev_mean')]['first_signal']}" for ch in svc.chambers[TOOL_ID])},
    {"hypothesis": "H4.1 sensor vs process time", "verdict": verdicts["H4.1"],
     "key evidence": "; ".join(f"{ch}: days rho={v['spearman_after_signal_days']:.2f} (n={v['n_after_signal_days']}), baseline rho={v['spearman_baseline_days']:.2f}, within-day coef={v['within_day_coef']:+.4f} (p={v['within_day_p']:.2g})" for ch, v in h41.items()) or "n/a"},
])
display(assessment.style.hide(axis="index"))
""")

md("""
**How I read H4.1.** When a sensor signal and a slowdown drift upward over the same days, a day-level correlation
will look strong whether the sensor change causes the slowdown, the slowdown causes the sensor change, or a third
condition of the chamber drives both. The within-day, wafer-level regression asks a narrower question: on a given
day, do wafers with larger deviations take longer? A null result there does not rule out a slow shared driver.
So unless the within-day test shows a link, I record H4.1 as *Insufficient evidence* and hand the question to an
equipment engineer instead of claiming a mechanism.

**Output of Step 3: hypothesis assessment and statistical evidence** (table above).
""")

# ---------------------------------------------------------------- Step 4
md("""
## Step 4. Quantify the operational impact

**Given** the Step 3 verdicts and the Step 2 effect sizes,
**use** effect-size estimation and one-at-a-time scenario analysis,
**to** estimate the output each factor may be costing.

Two views, because they answer different questions:

1. **Log-share allocation** splits the observed gap exactly, using the Step 2 decomposition (order: productive
   time first, then mix at baseline speed, then speed at window mix).
2. **One-at-a-time scenarios** restore a single factor to baseline while holding the rest at window values.
   Output is multiplicative in productive time and speed, so these gains do not sum to the total gap; the
   difference is the interaction term, which I report instead of hiding it.

These estimates describe the synthetic data and are not forecasts.
""")

code("""
gap = dec.output_base - dec.output_win
alloc = components.iloc[:-1].copy()
alloc["estimated wafers/day lost"] = alloc["share of output change"] * gap
display(alloc[["component", "share of output change", "estimated wafers/day lost"]].style.format(
    {"share of output change": "{:.1%}", "estimated wafers/day lost": "{:.1f}"}).hide(axis="index"))

def output(prod_h, minutes):
    return prod_h * 60 / minutes

scen = []
scen.append(("Restore productive time to baseline", output(dec.prod_h_base, dec.minutes_win)))
scen.append(("Restore recipe/chamber mix to baseline", output(dec.prod_h_win, dec.minutes_win - dec.mix_minutes)))
for ch, v in sorted(dec.rate_minutes_by_chamber.items()):
    scen.append((f"Restore within-recipe speed of {ch}", output(dec.prod_h_win, dec.minutes_win - v)))
scen_df = pd.DataFrame(scen, columns=["scenario", "output/day"])
scen_df["gain vs window (wafers/day)"] = scen_df["output/day"] - dec.output_win
display(scen_df.style.format({"output/day": "{:.1f}", "gain vs window (wafers/day)": "{:+.1f}"}).hide(axis="index"))
interaction = gap - scen_df["gain vs window (wafers/day)"].sum()
print(f"Observed gap: {gap:.1f} wafers/day; sum of one-at-a-time gains: {scen_df['gain vs window (wafers/day)'].sum():.1f}; interaction: {interaction:+.1f}")
""")

# ---------------------------------------------------------------- Step 5
md("""
## Step 5. Recommend next steps

**Given** the Step 3 evidence, the Step 4 impact estimates and the stated limitations,
**use** comparative analysis to rank follow-ups (there is no cost data in this dataset, so I do not run a
cost-benefit analysis),
**to** propose an investigation order.

I rank by estimated wafers/day at stake and by how directly the evidence points to an owner. I do not propose
repair actions or equipment parameter changes: those belong to the equipment engineers once they have confirmed
the condition on the real tool.
""")

code("""
recs = []
lost = dict(zip(alloc["component"], alloc["estimated wafers/day lost"]))
if verdicts["H1"] == "Supported":
    recs.append({"priority_value": lost.get("Productive time per day", 0), "owner": "Operations / scheduling",
                 "action": f"Review material delivery and dispatch for Tool {TOOL_ID}: standby time with reason NO_MATERIAL rose relative to the fleet."})
if verdicts["H3"] == "Supported":
    recs.append({"priority_value": lost.get("Recipe / chamber mix (minutes per wafer)", 0), "owner": "Planning / customer",
                 "action": "Confirm whether the shift to the long recipe is planned demand. If it is, reset the output expectation for this tool rather than treating it as a fault."})
for ch, v in h2_sig.items():
    if v == "Supported":
        recs.append({"priority_value": lost.get(f"Within-recipe speed, {ch}", 0), "owner": "Equipment engineering",
                     "action": f"Ask the equipment engineers to inspect {ch}: same-recipe process time is higher than the fleet and drifted upward over the window. Compare against other chambers on the same recipe."})
if verdicts["H4"] == "Supported":
    recs.append({"priority_value": 0, "owner": "Equipment engineering / data",
                 "action": "Verify the pressure-deviation signal: confirm sensor calibration and data quality first, then review it together with the process-time drift (association only, not a confirmed mechanism)."})
recs.append({"priority_value": -1, "owner": "Data",
             "action": "Close the data-quality gaps listed by the data package (missing sensor rows, collection gaps) before the follow-up measurement."})
recs_df = pd.DataFrame(recs).sort_values("priority_value", ascending=False).reset_index(drop=True)
recs_df.index = recs_df.index + 1
recs_df["est. wafers/day at stake"] = recs_df["priority_value"].map(lambda v: f"{v:.0f}" if v > 0 else "-")
display(recs_df[["owner", "action", "est. wafers/day at stake"]])
""")

# ---------------------------------------------------------------- Step 6
md("""
## Step 6. Validation and continuous improvement

**Given** the Step 5 recommendations and the equipment data that will arrive after any change,
**use** comparative analysis, monitoring (EWMA) and, where it fits, a pre-specified hypothesis test,
**to** decide whether an intervention actually restored output.

Plan (for a real environment; nothing here was run on a real tool):

1. **Define success before acting.** Primary metric: output/day of the tool. Secondary metrics map to the
   components: productive share and NO_MATERIAL hours (H1), recipe-adjusted process-time index per chamber (H2),
   recipe mix (H3, tracked as context rather than a target).
2. **Pick a comparison baseline.** Use the same chamber's pre-change days *and* the other tools over the same days
   (difference-in-differences), so a fleet-wide change in supply or mix is not credited to the intervention.
3. **Avoid false conclusions.** Compare within recipe; size the follow-up window so the change is detectable (the
   minimum detectable change below); do not stop early when the first good day appears; and keep the recipe-mix
   effect out of the success metric when the mix is customer-driven.
4. **Monitor continuously.** EWMA charts (lambda 0.2, limits from a stable baseline) on output/day, productive
   share, the process-time index per chamber and the pressure deviation per chamber.
5. **Re-analyse when** an EWMA chart signals for two consecutive days, the recipe catalogue or mix changes
   materially, the data-quality status turns PARTIAL for more than one day, or the follow-up window ends without
   reaching the pre-specified effect.

DOE or optimisation is not needed for this question. It would be justified later if engineers want to tune a
process parameter, which is outside the scope of this analysis.
""")

code("""
sigma = step1["baseline_sd"]; rho = max(0.0, step1["lag1_autocorr"])
mde = pd.DataFrame([{"follow-up days": n, "baseline days": BASE["days"],
                     "minimum detectable change (wafers/day)": inv.minimum_detectable_change(sigma, n, BASE["days"], rho)}
                    for n in (7, 14, 21, 28)])
mde["as % of baseline output"] = mde["minimum detectable change (wafers/day)"] / step1["baseline_mean"]
display(mde.style.format({"minimum detectable change (wafers/day)": "{:.1f}", "as % of baseline output": "{:.1%}"}).hide(axis="index"))
print("Assumptions: two-sided alpha 0.05, power 0.8, normal daily totals, AR(1)-style variance inflation using the baseline lag-1 autocorrelation.")
""")

md("""
## Assumptions and limitations

* **Synthetic data.** The dataset was generated to exercise this workflow. Effects were injected by a simulator;
  real equipment behaviour is more complex.
* **Association, not causation.** Fixed-effects comparisons control for fleet-wide day effects and stable chamber
  differences only. Unmeasured, tool-specific changes in the same window would be absorbed into the estimates.
* **Small window.** Seven days give limited power; confidence intervals are reported for that reason.
* **Order dependence.** The shift-share split depends on the order of mix and speed; both orders are shown.
* **Lots as independent units** in the recipe-mix test is an assumption about how recipes are scheduled.
* **Multiple comparisons.** Several tests run at alpha 0.05 (and the recipe-mix test is repeated on the other tools as a
  negative control), so an occasional p < 0.05 on an unaffected tool is expected by chance. I treat a single
  borderline p-value as a reason to look closer, not as a finding.
* **Interacting components.** Productive time is not independent of processing speed: when each lot takes longer,
  there are fewer gaps between lots per day. The decomposition is exact as arithmetic, but its attribution to
  operational causes can shift weight between the time and mix components.
* **Data quality.** Missing sensor rows, NULL and invalid readings are excluded by Function 2 and listed in the
  data package. A chamber-day with no sensor data has no EWMA update.
""")

code("""
summary = {
    "data_classification": "SYNTHETIC",
    "tool_id": TOOL_ID, "window": WIN, "baseline_window": BASE,
    "step1": {k: v for k, v in step1.items()},
    "decomposition": {"output_base": dec.output_base, "output_win": dec.output_win, "prod_h_base": dec.prod_h_base,
                      "prod_h_win": dec.prod_h_win, "minutes_base": dec.minutes_base, "minutes_win": dec.minutes_win,
                      "mix_minutes": dec.mix_minutes, "rate_minutes_by_chamber": dec.rate_minutes_by_chamber},
    "allocation_wafers_per_day": dict(zip(alloc["component"], alloc["estimated wafers/day lost"])),
    "scenarios": dict(zip(scen_df["scenario"], scen_df["gain vs window (wafers/day)"])),
    "interaction_wafers_per_day": interaction,
    "verdicts": verdicts, "h2_by_chamber": {ch: {"pct": float(np.expm1(v["effect"])), "p": v["p_value"]} for ch, v in h2.items()},
    "h3": h3[TOOL_ID], "h4_first_signal": {ch: h4[(ch, "pressure_dev_mean")]["first_signal"] for ch in svc.chambers[TOOL_ID]},
    "recommendations": recs_df[["owner", "action"]].to_dict(orient="records"),
}
(OUT_DIR / f"findings_summary_tool_{TOOL_ID}.json").write_text(json.dumps(summary, indent=2, default=str), encoding="utf-8")

pct = lambda x: f"{x:+.0%}"
lines = [
    f"# Customer Findings Report: Tool {TOOL_ID} productivity",
    "",
    f"**Data: SYNTHETIC demonstration dataset** | Window {WIN['start']} to {WIN['end']} | Baseline {BASE['start']} to {BASE['end']}",
    "",
    "## What we found",
    f"- Output {'fell' if dec.output_win < dec.output_base else 'changed'} from {dec.output_base:.0f} to {dec.output_win:.0f} wafers/day "
    f"({pct(dec.output_win / dec.output_base - 1)}; HAC 95% CI of the shift {step1['hac_shift']['ci_low']:+.0f} to {step1['hac_shift']['ci_high']:+.0f} wafers/day). "
    f"The other tools changed by {', '.join(f'{t} {pct(v)}' for t, v in step1['other_tools_change'].items())} over the same days"
    + (f", so the decline is specific to Tool {TOOL_ID}." if dec.output_win < dec.output_base and all(abs(v) < abs(dec.output_win / dec.output_base - 1) / 2 for v in step1['other_tools_change'].values()) else "."),
    f"- About {alloc.iloc[0]['share of output change']:.0%} of the decline comes from fewer productive hours "
    f"({dec.prod_h_base:.1f} to {dec.prod_h_win:.1f} chamber-hours/day), mainly longer waits for material.",
    f"- About {alloc.iloc[1]['share of output change']:.0%} comes from a heavier recipe mix: the long recipe's share of lots went from "
    f"{h3[TOOL_ID]['share_R-L_baseline']:.0%} to {h3[TOOL_ID]['share_R-L_window']:.0%}.",
] + [
    (f"- {ch} takes {h2_sig_pct:+.1%} longer than the fleet on the same recipes, relative to its own baseline (statistically supported)."
     if h2_sig[ch] == "Supported" else
     f"- {ch} shows no supported change in same-recipe process time ({h2_sig_pct:+.1%} vs the fleet, not significant).")
    for ch, h2_sig_pct in ((c, float(np.expm1(v['effect']))) for c, v in h2.items())
] + [
    f"- The pressure-deviation signal left its normal range on: {', '.join(f'{ch} {d}' for ch, d in summary['h4_first_signal'].items() if d) or 'no chamber'}. "
    "This is a candidate lead to verify with equipment engineers; the data shows an association in time, not a confirmed cause.",
    "",
    "## Recommended next steps (in priority order)",
] + [f"{i}. **{r['owner']}**: {r['action']}" for i, r in enumerate(summary["recommendations"], start=1)] + [
    "",
    "## How we will confirm improvement",
    "Track output/day, productive share, NO_MATERIAL hours and the same-recipe process-time index per chamber against the other tools "
    f"(difference-in-differences) with EWMA monitoring. With current day-to-day variation, a follow-up of 14 days can detect a change of about "
    f"{mde.loc[mde['follow-up days'] == 14, 'minimum detectable change (wafers/day)'].iloc[0]:.0f} wafers/day.",
    "",
    "## Limitations",
    "Synthetic data; statistical association is not proof of a physical root cause; a 7-day window limits precision; "
    "recipe mix may be planned demand rather than a problem. Analysis method and code: analytics/tool_productivity_investigation.ipynb.",
]
report_path = ROOT / "docs" / "case_study" / f"CUSTOMER_FINDINGS_REPORT_TOOL_{TOOL_ID}.md"
report_path.parent.mkdir(parents=True, exist_ok=True)
report_path.write_text("\\n".join(lines) + "\\n", encoding="utf-8")
display(Markdown("\\n".join(lines)))
""")

# ---------------------------------------------------------------- Ground truth appendix
md(GT_MARKER + """

Everything above was computed without the ground-truth file. This appendix opens it only now, to check how well
the analysis recovered what the simulator injected. It applies only to the published case (Tool C, 7 days,
snapshot 2026-11-30).

The "true" impacts come from counterfactual datasets generated with identical random streams and one effect
switched off at a time (`scripts/build_counterfactuals.py`).
""")

code("""
gt_dir = ROOT / "evaluation" / "ground_truth"
if TOOL_ID == "C" and LOOKBACK_DAYS == 7 and SNAPSHOT_DATE == "2026-11-30" and (gt_dir / "ground_truth.json").exists():
    gt = json.loads((gt_dir / "ground_truth.json").read_text(encoding="utf-8"))
    cf = json.loads((gt_dir / "counterfactual_impacts.json").read_text(encoding="utf-8"))
    injected = {e["id"]: e for e in gt["injected_effects"]}
    rows = []
    for hid in ["H1", "H2", "H3", "H4"]:
        e = injected[hid]
        rows.append({"hypothesis": hid, "injected": e["name"], "affected": ", ".join(e["affected"]["chambers"]),
                     "analysis verdict": verdicts[hid],
                     "recovered?": "yes" if verdicts[hid].startswith("Supported") else "no"})
    rows.append({"hypothesis": "H4.1", "injected": "No causal link (shared latent driver)", "affected": "C-CH2",
                 "analysis verdict": verdicts["H4.1"],
                 "recovered?": "yes" if not verdicts["H4.1"].startswith("Supported") else "no (spurious link claimed)"})
    display(pd.DataFrame(rows).style.hide(axis="index"))
    # Chamber attribution for H2
    print("H2 chamber attribution:", {ch: v for ch, v in h2_sig.items()}, "| injected:", injected["H2"]["affected"]["chambers"])
    # Impact comparison
    est = {"H1": scen_df.loc[scen_df.scenario.str.startswith("Restore productive"), "gain vs window (wafers/day)"].iloc[0],
           "H3": scen_df.loc[scen_df.scenario.str.startswith("Restore recipe"), "gain vs window (wafers/day)"].iloc[0],
           "H2": scen_df.loc[scen_df.scenario == f"Restore within-recipe speed of {injected['H2']['affected']['chambers'][0]}", "gain vs window (wafers/day)"].iloc[0]}
    comp = pd.DataFrame([{"effect": k, "estimated one-at-a-time gain": est[k],
                          "true gain (counterfactual)": cf["one_at_a_time_gain_wafers_per_day"][k]} for k in ["H1", "H2", "H3"]])
    comp["abs error"] = comp["estimated one-at-a-time gain"] - comp["true gain (counterfactual)"]
    display(comp.style.format({c: "{:+.1f}" for c in comp.columns if c != "effect"}).hide(axis="index"))
    print(f"True total gap (all effects off): {cf['total_gap_wafers_per_day']:.1f} wafers/day; observed gap vs baseline: {gap:.1f}")
    print("Note: the observed gap vs the baseline window also contains ordinary day-to-day noise and baseline-period events,")
    print("while the counterfactual gap compares the same days with and without the injected effects.")
    print("Known data-quality issues:", [d["id"] + " " + d["description"] for d in gt["known_data_quality_issues"]])
    print()
    print("Why the H1 and H3 estimates miss in opposite directions: in the simulator, idle gaps are drawn per lot. When")
    print("lots take longer (heavier mix, slower chamber), fewer gaps occur per day, so productive time partly recovers.")
    print("The data-based decomposition therefore credits some of the H1 loss to the mix component. The baseline window")
    print("also contains a scheduled PM for both Tool C chambers, which lowers baseline productive time.")
else:
    print("Ground-truth comparison applies only to the published case (Tool C, 7 days, 2026-11-30).")
""")


def build() -> nbf.NotebookNode:
    nb = nbf.v4.new_notebook()
    nb.metadata["kernelspec"] = {"name": "python3", "display_name": "Python 3", "language": "python"}
    for kind, src in cells:
        cell = nbf.v4.new_markdown_cell(src) if kind == "md" else nbf.v4.new_code_cell(src)
        if kind == "code" and src.startswith("# Parameters"):
            cell.metadata["tags"] = ["parameters"]
        nb.cells.append(cell)
    return nb


if __name__ == "__main__":
    nb = build()
    nbf.write(nb, NB_PATH)
    print(f"wrote {NB_PATH.relative_to(HERE.parent)}")
    if "--execute" in sys.argv:
        from nbclient import NotebookClient
        client = NotebookClient(nb, timeout=600, kernel_name="python3", resources={"metadata": {"path": str(HERE.parent)}})
        client.execute()
        nbf.write(nb, NB_PATH)
        print("executed and saved with outputs")
