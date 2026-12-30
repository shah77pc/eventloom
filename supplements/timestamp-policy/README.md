# Timestamp Policy Stress Lab

I built this followup to the [Event Order Reliability Lab](../../README.md) to separate arrival-order stability from robustness of the chosen aggregation policy. It uses synthetic quote streams with an injected group-wide spread label.

![Measured policy stability and synthetic label agreement](results/measured-chart.svg)

## Run

Node.js 18+ and its standard library are sufficient.

```sh
node --test lab.test.mjs
node run.mjs results
```

[Measured report](results/MEASURED-RESULTS.md) · [summary JSON](results/summary.json)

## Fixed design

- 32 paired seeds 2000–2031, 48 timestamps per stream, five unique source IDs per timestamp. Quote bid/ask values are arbitrary integer units. Clean labels and source mids are preserved in the shifted scenario: an independent seeded mask selects 25% of timestamps in expectation, then exactly one designated source (seed modulo 5) has its width increased by ten units symmetrically. The actual number of modified quotes is recorded.
- Every stream/condition is run with all 120 fixed source permutations, two spread-sorted orders (high/low final row), and eight seed-controlled varying orders. Each fixed permutation uses the same source ordering for all timestamps, so this is not exhaustive over independent permutations at every time. The identity reference and every alternative must preserve each timestamp's exact source/bid/ask multiset and labels.
- A logistic detector frozen from the [base study](../../results/summary.json) has weights `[-4.76452070427291,10.220357115641399,0.07245858317008698]`, trained previously on 720 timestamp-mean rows from 12 separately seeded streams (100–111). No training or parameter adjustment takes place here. The base summary's SHA-256 is in the result metadata.
- Features are intercept, spread/20 and absolute mid-to-EMA deviation/20; initialize EMA with the first observation and update it by 0.8 previous plus 0.2 current. A score ≥ 0.5 is an alert. Labels are used only for evaluation, never for detection or ordering.
- **Row-arrival** processes as received and reports the last row's score in each timestamp. **Canonical ascending/descending rows** sort unique source IDs before the same rowwise scoring and EMA updates. The two opposite conventions are separately evaluated.
- **Batch mean/median/max** each process a timestamp's mean mid with the selected spread statistic and update the EMA once. Those different statistics represent different estimands, not interchangeable implementations.
- Within each policy, compare every non-reference order with its identity-order output using score difference >1e-12 and binary alert disagreement. Separately compute canonical-policy pooled label agreement, confusion counts, Brier score, recall and false-positive rate, plus paired seed changes across the contamination condition. Null rates with zero denominator stay null; CSV nulls are empty cells. The independent samples are seeds, not the repeated within-stream order comparisons.

## Evidence

- `order-stress.csv`: per stream, policy, condition and non-reference ordering, exact event count and score/alert changes.
- `canonical-policy-metrics.csv`, `paired-shift.csv`: held-out synthetic label metrics on canonical inputs and matched clean-to-shift differences.
- `input-multisets.csv`: per condition and seed, order-independent SHA-256, event/timestamp counts, actual changed quote count and dispersion.
- `canonical-cross-policy.csv`: canonical policy disagreements against batch mean. `canonical-directions.csv`: direct comparison of the two stable source-ID row conventions.
- `fixed-example-inputs.json`, `fixed-example-scores.csv`: first-seed predetermined example, never selected for a desired outcome.
- `summary.json`, `MEASURED-RESULTS.md`, `measured-chart.svg`: direct aggregate evidence.

## Context

This study follows the established distinction between deterministic event ordering and order-sensitive outcomes in [McGlohon & Carothers (2021)](https://arxiv.org/abs/2105.00069). Different location estimators react differently to contamination; [Huber (1964)](https://doi.org/10.1214/aoms/1177703732) is foundational statistical background, not an algorithm implemented here. See the repository [provenance](../../PROVENANCE.md).

Stable source ordering is reproducible but arbitrary; the mean, median and maximum discard source-level detail. The selected shift stresses one source-outlier mechanism. Label agreement and Brier score measure this synthetic task; no external datasets or real-market outcomes are involved. Released under the [MIT License](LICENSE).
