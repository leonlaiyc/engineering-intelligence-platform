# Customer Findings Report: Tool C productivity

**Data: SYNTHETIC demonstration dataset** | Window 2026-11-24 to 2026-11-30 | Baseline 2026-10-27 to 2026-11-23

## What we found
- Output fell from 576 to 450 wafers/day (-22%; HAC 95% CI of the shift -151 to -102 wafers/day). The other tools changed by A -2%, B -1% over the same days, so the decline is specific to Tool C.
- About 40% of the decline comes from fewer productive hours (37.0 to 33.6 chamber-hours/day), mainly longer waits for material.
- About 45% comes from a heavier recipe mix: the long recipe's share of lots went from 20% to 35%.
- C-CH1 shows no supported change in same-recipe process time (+0.0% vs the fleet, not significant).
- C-CH2 takes +7.3% longer than the fleet on the same recipes, relative to its own baseline (statistically supported).
- The pressure-deviation signal left its normal range on: C-CH2 2026-11-24. This is a candidate lead to verify with equipment engineers; the data shows an association in time, not a confirmed cause.

## Recommended next steps (in priority order)
1. **Planning / customer**: Confirm whether the shift to the long recipe is planned demand. If it is, reset the output expectation for this tool rather than treating it as a fault.
2. **Operations / scheduling**: Review material delivery and dispatch for Tool C: standby time with reason NO_MATERIAL rose relative to the fleet.
3. **Equipment engineering**: Ask the equipment engineers to inspect C-CH2: same-recipe process time is higher than the fleet and drifted upward over the window. Compare against other chambers on the same recipe.
4. **Equipment engineering / data**: Verify the pressure-deviation signal: confirm sensor calibration and data quality first, then review it together with the process-time drift (association only, not a confirmed mechanism).
5. **Data**: Close the data-quality gaps listed by the data package (missing sensor rows, collection gaps) before the follow-up measurement.

## How we will confirm improvement
Track output/day, productive share, NO_MATERIAL hours and the same-recipe process-time index per chamber against the other tools (difference-in-differences) with EWMA monitoring. With current day-to-day variation, a follow-up of 14 days can detect a change of about 58 wafers/day.

## Limitations
Synthetic data; statistical association is not proof of a physical root cause; a 7-day window limits precision; recipe mix may be planned demand rather than a problem. Analysis method and code: analytics/tool_productivity_investigation.ipynb.
