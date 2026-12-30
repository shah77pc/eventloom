# Event Order Reliability Lab

I built this small, dependency-free computational experiment to measure the effect of ambiguous same-timestamp arrival order in a recurrent spiking model and a separate fictional quote-event classifier. Both use the same fixed inputs across permutations; neither uses live data, physical hardware, external services, or financial accounts.

## Reproduce
Requires Node.js 18+ (no package installation).
```sh
node --test lab.test.mjs
node run.mjs results
```
Run the second command with a different output directory to compare exact outputs without replacing the originals. This repository is released under the MIT License.

![Measured within-mode permutation results](results/measured-summary.svg)

The [PNG version](results/measured-summary.png) is rendered from this measured SVG; `node run.mjs results` regenerates the SVG and underlying data.

Read [measured results](results/MEASURED-RESULTS.md) and [summary JSON](results/summary.json). All data in the experiment is deterministically generated from source.

## Question and protocol
When arrival timestamps are identical and provide no within-timestamp ordering, does a deterministic but arbitrary row order alter a simulator's spike decisions or a synthetic event detector's output? A repeatable ordering is not necessarily invariant to another equally repeatable ordering. In this experiment I explicitly compare two different policies rather than claim one policy is universally correct.

- **Neural:** 64 synthetic seed-indexed networks (1000–1063), 8 abstract neurons each, 36 ticks, two recurrent edges per neuron, signed integer weights, strictly positive one-to-three tick delay. Each tick first applies one integer leak operation `v = trunc(7*v/8)`. Synapse arrivals alter the target state; thresholds are integer quantities; reset is zero. The per-neuron spike budget is one per tick. There are no spontaneous spikes between arrivals.
- **Sequential:** process arrivals in order, checking threshold after each; early firing immediately resets the state and ignores remaining arrivals to that neuron within that tick.
- **Timestamp batch:** sum all incoming signed weights on each neuron, apply the total once, and then check threshold. Exact bounded integer arithmetic avoids floating-point summation order differences. Spikes enqueue recurrent events with the same delays and weights in either mode. If outcomes diverge, future recurrent events can differ, even though external inputs remain the same.
- **Orders:** a canonical insertion order plus 23 seeded Fisher–Yates permutations at each timestamp. Each ordered run is compared to its own mode's canonical run, for 1,472 non-reference comparisons per mode. The cross-semantics comparison is separately reported for canonical runs. Those repeated comparisons are not 1,472 independent networks.
- **Outcomes:** count differing spike decisions per neuron/tick, first divergence (null when absent), count-preserving divergence, mean absolute end-of-tick state difference, maximum difference. A zero difference is a valid measurement. No post hoc exclusion or search for favourable seeds.
- **Controls:** exhaustive six-order small cancellation fixture, independent no-target-tie fixture, same-seed repeat, exact batch invariance, positive recurrent delays, one-spike budget. The tiny fixture is exhaustively enumerated; the full networks are sampled order permutations, not exhaustive.
- **Failure criterion:** any permutation-induced divergence under explicitly order-invariant batch mode fails its implementation check. Lack of sequential divergence would be reported without changing seed or design.

## Separate fictional quote detector
The quote-stream example is a cross-domain analogue, not a trading model. Each integer timestamp has three fictional quotes with arbitrary integer bid/ask units; no real instruments, prices or platform data. Each group is generated with a synthetic injected-spread label. I fit logistic regression to grouped features from independent training seeds 100–111 (720 rows) using fixed gradient descent settings (600 epochs, learning rate 0.8). Features are normalized spread and absolute distance from a causal EMA; the 0.5 alert threshold and frozen weights are not recalibrated on the test set.

The held-out seeds 500–531 produce 32 streams of 60 timestamps each. Timestamp grouping averages integer quote bid/ask-derived mid and spread before one scoring/EMA update. Rowwise scoring updates EMA for each quote, taking the final score in a timestamp, so same data in another order may change the reported score. Both policies use the same frozen weights. Compare each mode against its canonical ordering, with score difference epsilon 1e-12 and alert equality. A one-quote-per-timestamp control confirms identical policies. Reported label agreement refers only to injected toy labels, not real-world market prediction, trading advice, exchange execution, or risk management.

## Evidence files
- `results/neural-permutations.csv`: every non-reference order comparison by network/mode, seed, spike decision differences, state MAE and maximum, first divergence (blank means no spike decision difference), spike counts and count agreement.
- `results/neural-cross-semantics.csv`: one canonical comparison per network between policies.
- `results/quote-permutations.csv`: each held-out stream/order/mode comparison, changed scores and alert decisions.
- `results/quote-held-out.csv`: per-stream canonical agreement with synthetic injected labels.
- `results/neural-example.csv` and `results/quote-example.csv`: fixed first-seed, first-permutation actual traces, not selected by outcome.
- `results/example-inputs.json`: fixed examples' actual synthetic stimuli and network configuration.
- `results/summary.json`, `results/measured-summary.svg`, `results/MEASURED-RESULTS.md`: aggregation and measured visual report.

## Prior work and boundaries
The core ordering issue is established in discrete-event simulation. Relevant primary references:
- Romain Brette, [Exact simulation of integrate-and-fire models with exponential currents](https://romainbrette.fr/WordPress3/wp-content/uploads/2014/06/Brette2006NC.pdf), 2006 manuscript. Event-driven spiking models use specified between-event dynamics and spike scheduling; my integer tick model is deliberately simpler, and does not implement this exact continuous-time solver.
- Neil McGlohon and Christopher D. Carothers, [Unbiased Deterministic Total Ordering of Parallel Simulations with Simultaneous Events](https://arxiv.org/abs/2105.00069), 2021. Simultaneous events and deterministic tie-breaks can alter outcomes; this project instead holds inputs fixed and contrasts two explicitly defined same-time policies in small single-threaded examples. No claim that event-order ambiguity or the underlying mechanism is new.

This implementation is an original AI-assisted educational experiment under human direction, not a replication of either paper's implementation. It provides a bounded, reproducible demonstration, not biological validation, a physically calibrated neuron, a general correctness proof, a comprehensive stress test, or performance benchmarking. In particular, true causal ordering within a timestamp may carry information; aggregation deliberately discards that information.
