"""Small, explainable analysis helpers used by the case study notebook.

Each function does one statistical job and is short enough to read in full.
Inputs come from the Equipment Data Service (Function 2), so the notebook uses
the same KPI definitions as the application.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd
import statsmodels.formula.api as smf
from scipy import stats

# Fixed entity colors (validated reference palette, first three categorical slots)
COLORS = {"C": "#2a78d6", "A": "#eb6834", "B": "#1baf7a",
          "C-CH1": "#eb6834", "C-CH2": "#2a78d6"}
INK, INK2, GRID = "#0b0b0b", "#52514e", "#e4e3df"


def date_axis(ax):
    import matplotlib.dates as mdates
    ax.xaxis.set_major_locator(mdates.WeekdayLocator(byweekday=mdates.MO))
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%b %d"))
    for label in ax.get_xticklabels():
        label.set_rotation(0)


def style_axes(ax, title: str, ylabel: str | None = None):
    ax.set_title(title, loc="left", fontsize=11, color=INK)
    if ylabel:
        ax.set_ylabel(ylabel, color=INK2, fontsize=9)
    ax.grid(axis="y", color=GRID, linewidth=0.8)
    ax.set_axisbelow(True)
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)
    for side in ("left", "bottom"):
        ax.spines[side].set_color(GRID)
    ax.tick_params(colors=INK2, labelsize=8)


# ---------------------------------------------------------------------------
# Step 1: is the decline real?
# ---------------------------------------------------------------------------
def lag1_autocorr(x: pd.Series) -> float:
    x = pd.Series(x).dropna().to_numpy()
    if len(x) < 3:
        return float("nan")
    return float(np.corrcoef(x[:-1], x[1:])[0, 1])


def window_shift_hac(daily: pd.DataFrame, value: str, maxlags: int = 2) -> dict:
    """OLS of a daily metric on a window indicator with Newey-West (HAC) standard errors.

    HAC errors allow for day-to-day autocorrelation, so consecutive days are not
    treated as fully independent observations.
    """
    d = daily[[value, "in_window"]].dropna().astype(float)
    fit = smf.ols(f"{value} ~ in_window", data=d).fit(cov_type="HAC", cov_kwds={"maxlags": maxlags})
    lo, hi = fit.conf_int().loc["in_window"]
    return {"shift": float(fit.params["in_window"]), "ci_low": float(lo), "ci_high": float(hi),
            "p_value": float(fit.pvalues["in_window"]), "n_days": int(len(d))}


# ---------------------------------------------------------------------------
# Step 2: KPI decomposition
# ---------------------------------------------------------------------------
@dataclass
class Decomposition:
    output_base: float
    output_win: float
    prod_h_base: float
    prod_h_win: float
    minutes_base: float
    minutes_win: float
    mix_minutes: float              # change in minutes/wafer from recipe/chamber mix
    rate_minutes_by_chamber: dict   # change in minutes/wafer from within-cell speed, per chamber

    @property
    def dln_output(self):
        return np.log(self.output_win / self.output_base)

    @property
    def dln_prod_time(self):
        return np.log(self.prod_h_win / self.prod_h_base)

    @property
    def dln_minutes(self):
        return np.log(self.minutes_win / self.minutes_base)


def decompose(runs: pd.DataFrame, state_daily: pd.DataFrame, base_days: int, win_days: int) -> Decomposition:
    """Exact decomposition of the change in output per day.

    output/day = productive hours/day x 60 / (minutes per wafer)
    minutes per wafer = sum over (chamber, recipe) cells of share x cell mean minutes

    Shift-share split of the change in minutes per wafer (baseline -> window):
        mix  = sum (share_win - share_base) x minutes_base     (valued at baseline speed)
        rate = sum share_win x (minutes_win - minutes_base)    (valued at window mix)
    mix + rate equals the total change exactly. The split depends on this order;
    the reverse order (rate at baseline mix) is reported alongside in the notebook.
    """
    cells = runs.groupby(["period", "chamber_id", "recipe_id"])["process_time_min"].agg(["count", "mean"]).reset_index()
    piv = cells.pivot_table(index=["chamber_id", "recipe_id"], columns="period", values=["count", "mean"]).fillna(0)
    n_b, n_w = piv[("count", "baseline")], piv[("count", "window")]
    s_b, s_w = n_b / n_b.sum(), n_w / n_w.sum()
    m_b, m_w = piv[("mean", "baseline")], piv[("mean", "window")]
    m_w_filled = m_w.where(n_w > 0, m_b)
    mix = float(((s_w - s_b) * m_b).sum())
    rate_cells = s_w * (m_w_filled - m_b)
    rate_by_ch = rate_cells.groupby(level="chamber_id").sum().to_dict()
    sd = state_daily.groupby("period")["productive_h"].sum()
    out = runs.groupby("period")["wafers_out"].sum()
    return Decomposition(
        output_base=out["baseline"] / base_days, output_win=out["window"] / win_days,
        prod_h_base=sd["baseline"] / base_days, prod_h_win=sd["window"] / win_days,
        minutes_base=float((s_b * m_b).sum()), minutes_win=float((s_w * m_w_filled).sum()),
        mix_minutes=mix, rate_minutes_by_chamber={k: float(v) for k, v in rate_by_ch.items()},
    )


def reverse_order_split(runs: pd.DataFrame) -> dict:
    """Same shift-share with the opposite order (rate valued at baseline mix), to show order sensitivity."""
    cells = runs.groupby(["period", "chamber_id", "recipe_id"])["process_time_min"].agg(["count", "mean"]).reset_index()
    piv = cells.pivot_table(index=["chamber_id", "recipe_id"], columns="period", values=["count", "mean"]).fillna(0)
    n_b, n_w = piv[("count", "baseline")], piv[("count", "window")]
    s_b, s_w = n_b / n_b.sum(), n_w / n_w.sum()
    m_b, m_w = piv[("mean", "baseline")], piv[("mean", "window")]
    m_w = m_w.where(n_w > 0, m_b)
    return {"rate": float((s_b * (m_w - m_b)).sum()), "mix": float(((s_w - s_b) * m_w).sum())}


# ---------------------------------------------------------------------------
# Step 3: hypothesis tests
# ---------------------------------------------------------------------------
def did_fixed_effects(df: pd.DataFrame, y: str, treated: str) -> dict:
    """Difference-in-differences with chamber and day fixed effects, SE clustered by day.

    df: one row per chamber-day with columns chamber_id, day, in_window and a boolean
    column `treated` marking the chamber(s) under study. The coefficient on
    treated x window is the change in y for the studied chamber(s) relative to the
    fleet's change over the same days. Clustering by day allows rows from the same
    day to be correlated.
    """
    d = df[[y, "chamber_id", "day", "in_window", treated]].dropna().copy()
    d["did"] = (d[treated] & d["in_window"]).astype(float)
    fit = smf.ols(f"{y} ~ did + C(chamber_id) + C(day)", data=d).fit(
        cov_type="cluster", cov_kwds={"groups": pd.factorize(d["day"])[0]})
    lo, hi = fit.conf_int().loc["did"]
    return {"effect": float(fit.params["did"]), "ci_low": float(lo), "ci_high": float(hi),
            "p_value": float(fit.pvalues["did"]), "n_rows": int(len(d)), "n_day_clusters": int(d["day"].nunique())}


def ewma_chart(values: pd.Series, baseline_mask: pd.Series, lam: float = 0.2, L: float = 3.0) -> pd.DataFrame:
    """EWMA control chart with limits estimated from the baseline period.

    z_t = lam * x_t + (1 - lam) * z_{t-1}, z_0 = baseline mean.
    Limits use the exact time-varying variance:
        mu +/- L * sigma * sqrt(lam / (2 - lam) * (1 - (1 - lam)^(2t))).
    """
    x = values.astype(float)
    mu = float(x[baseline_mask].mean())
    sigma = float(x[baseline_mask].std(ddof=1))
    z, prev, rows = [], mu, []
    for t, (idx, v) in enumerate(x.items(), start=1):
        prev = prev if np.isnan(v) else lam * v + (1 - lam) * prev
        width = L * sigma * np.sqrt(lam / (2 - lam) * (1 - (1 - lam) ** (2 * t)))
        rows.append({"key": idx, "x": v, "ewma": prev, "lcl": mu - width, "ucl": mu + width,
                     "signal": bool(prev > mu + width or prev < mu - width)})
    out = pd.DataFrame(rows).set_index("key")
    out.attrs.update(mu=mu, sigma=sigma, lam=lam, L=L)
    return out


def chi_square_mix(counts: pd.DataFrame) -> dict:
    """Chi-square test of independence between period and recipe (counts of lots)."""
    chi2, p, dof, expected = stats.chi2_contingency(counts.to_numpy())
    return {"chi2": float(chi2), "dof": int(dof), "p_value": float(p), "min_expected": float(expected.min())}


def minimum_detectable_change(sigma: float, n1: int, n2: int, rho: float = 0.0,
                              alpha: float = 0.05, power: float = 0.8) -> float:
    """Approximate minimum detectable shift in a daily mean, inflated for lag-1 autocorrelation."""
    z = stats.norm.ppf(1 - alpha / 2) + stats.norm.ppf(power)
    inflation = np.sqrt((1 + rho) / (1 - rho)) if 0 <= rho < 1 else 1.0
    return float(z * sigma * inflation * np.sqrt(1 / n1 + 1 / n2))
