# Measured results: Event Order Reliability Lab

Protocol: 64 deterministic recurrent networks, 8 abstract neurons, 36 ticks; 24 orders (canonical plus 23 seeded permutations), each mode independently compared with its own canonical result. One same-timestamp budget allows at most one spike per neuron. Delays are positive. The synthetic quote streams have 60 timestamp groups, 3 quotes per group and 32 independently seeded held-out streams. The logistic detector was trained on 720 aggregate timestamp rows from 12 independently seeded streams; rows within a stream share a causal EMA.

| Outcome | Sequential | Timestamp batch |
| --- | ---: | ---: |
| Neural spike decision divergence | 753/1472 | 0/1472 |
| Neural state divergence | 753/1472 | 0/1472 |
| Neural mean state MAE (abstract units) | 3.452738 | 0.000000 |
| Synthetic quote score divergence (epsilon 1e-12) | 736/736 | 0/736 |
| Synthetic quote alert divergence | 735/736 | 0/736 |
| Synthetic quote mean score MAE | 0.095776 | 0.000000 |

Within sequential mode, 138 divergent runs had the same total spike count as their reference. Canonical sequential and batch spike decisions differ in 34/64 networks. These figures separate changed trajectories from changed counts.

Held-out canonical quote label agreement: aggregate 1764/1920; rowwise 1683/1920. Labels describe injected synthetic spread regimes, not real-market performance. The rowwise policy reports the last quote's score after updating its EMA for each quote.

No spike-decision divergence yields a null first divergent tick in the summary and blank CSV cells. Zero score or alert differences are measured results. Batch invariance follows from its integer aggregation rule. Permutations are sampled except for the tiny exhaustively enumerated control. Comparisons share external inputs and initial networks; recurrent paths can diverge after their first spike difference. Timestamp aggregation can discard true causal order, so these results do not establish a universal policy for biological or market events.

See the exact CSVs, summary JSON, fixed first-scenario example inputs and measured chart in this directory. Reproduction requires Node.js only.
