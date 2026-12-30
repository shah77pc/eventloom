# Measured equal-time event stress results

All input multisets were preserved exactly for 8320 order executions (399360 timestamp groups and 1996800 event instances checked, including repeated reference input). Each condition contains 7680 unique seed/time/source quote instances. The paired shift widened 391 source quotes by 10 arbitrary units, keeping mids and labels fixed. Mean within-group spread dispersion changed from 4.334 to 6.304.

| Policy | Clean alert-divergent order comparisons | Shifted alert-divergent order comparisons | Clean synthetic label agreement | Shifted synthetic label agreement | Brier clean → shifted |
| --- | ---: | ---: | ---: | ---: | ---: |
| Arrival-order rows | 3392/4128 | 3392/4128 | 86.91% | 84.18% | 0.0917 → 0.1164 |
| Canonical ID ascending | 0/4128 | 0/4128 | 86.91% | 84.18% | 0.0917 → 0.1164 |
| Canonical ID descending | 0/4128 | 0/4128 | 88.80% | 84.44% | 0.0848 → 0.1216 |
| Timestamp mean | 0/4128 | 0/4128 | 93.55% | 91.41% | 0.0644 → 0.0756 |
| Timestamp median | 0/4128 | 0/4128 | 91.93% | 91.73% | 0.0721 → 0.0746 |
| Timestamp maximum | 0/4128 | 0/4128 | 84.24% | 68.68% | 0.1156 → 0.2522 |

The stable policies are expected to be order invariant by their explicit definitions; their distinct held-out synthetic label agreement, Brier losses, and cross-policy disagreements measure differing estimands and input treatment. A source-ID order keeps an arbitrary source-last convention and recurrent EMA updates; timestamp aggregation keeps one summary observation and discards detail. Median can attenuate a single extreme width by design; maximum emphasizes it. The selected contamination design favors robust aggregation for that particular artificial group-label objective, not any universal order or estimator.

The two source-ID canonical directions obey deterministic rules but disagreed on 233/1536 clean and 328/1536 shifted alerts. See summary.json and canonical-cross-policy.csv for differing scores and alerts against timestamp mean, and paired-shift.csv for seed-level changes. Neither invariance nor synthetic label agreement proves usefulness on real quotes; there is no real data, future price target, profit/loss or trading decision.

This is a controlled robustness experiment on a frozen synthetic detector without retraining. Fixed-source order permutations are exhaustive (5!); mixed per-timestamp configurations are sampled by two feature-order stress cases and eight seeded sequences, not exhaustively enumerated across all timestamps.
