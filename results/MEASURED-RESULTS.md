# Measured results: Event Order Reliability Lab

Protocol: 64 deterministic recurrent networks, 8 abstract neurons, 36 ticks; 24 orders (canonical plus 23 seeded permutations), each mode independently compared with its own canonical result. One same-timestamp budget allows at most one spike per neuron. Delays are positive. The fictional quote streams have 60 timestamp groups, 3 synthetic quotes per group and 32 independent held-out seeds; the logistic detector's weights were trained only on 720 independent synthetic aggregate examples.

| Outcome | Sequential | Timestamp batch |
| --- | ---: | ---: |
| Neural spike decision divergence | 753/1472 | 0/1472 |
| Neural state divergence | 753/1472 | 0/1472 |
| Neural mean state MAE (abstract units) | 3.452738 | 0.000000 |
| Fictional quote score divergence (epsilon 1e-12) | 736/736 | 0/736 |
| Fictional quote alert divergence | 735/736 | 0/736 |
| Fictional quote mean score MAE | 0.095776 | 0.000000 |

Within sequential mode, 138 divergent runs had the same total spike count as their reference. Canonical sequential and batch spike decisions differ in 34/64 networks. These figures separate changed trajectories from changed counts.

Held-out canonical quote label agreement: aggregate 1764/1920; rowwise 1683/1920. Labels describe deliberately injected synthetic spread regimes. They are not real market conditions, price forecasting, trade signals, or trading recommendations.

No-spike-decision divergence yields null first divergent tick in JSON-style summary and blank CSV cells. Zero score or alert differences are valid observed results. The batch null hypothesis is expected by construction, not a scientific proof of biology. Permutations are sampled, except the explicitly enumerated tiny control in the tests; references and recurrent paths are permitted to diverge after their first observable state difference. All comparisons share the same external data and network configuration. In real event streams, timestamp aggregation may lose true causal information, and a different semantic policy can be appropriate. No result is claimed for sub-timestamp biological or real-market behavior.

See the exact CSVs, summary JSON, fixed first-scenario example inputs and measured chart in this directory. Reproduction requires Node.js only.
