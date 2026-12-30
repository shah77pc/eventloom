# Event Order Reliability Lab

I built this dependency-free experiment to measure how same-timestamp event order affects a recurrent spiking model and a synthetic quote-event classifier. Each comparison starts with the same external inputs and initial network; recurrent arrivals can diverge after the first difference in spike decisions. All data is simulated.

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

## Synthetic quote detector
The quote-stream example uses three simulated quotes per integer timestamp, with arbitrary bid/ask units and an injected spread label. I fit logistic regression on 720 synthetic aggregate timestamp rows from 12 independently seeded training streams (seeds 100–111). Rows within a stream share a causal EMA. Training uses 600 gradient descent epochs at learning rate 0.8. Features are normalized spread and absolute distance from the EMA; weights and the 0.5 alert threshold are fixed before testing.

The held-out seeds 500–531 produce 32 streams of 60 timestamps each. Timestamp grouping averages quote mid and spread before one scoring/EMA update. The explicit rowwise policy updates the EMA for each quote and reports the last quote's score at each timestamp; changing row order can therefore change its output. Both policies use the same frozen weights. I compare each mode with its canonical ordering using score epsilon 1e-12 and alert equality. A one-quote-per-timestamp control confirms that the policies coincide in that case. Label agreement measures only the injected synthetic regimes, not real-market performance.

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

This original AI-assisted educational experiment was developed under human direction and does not replicate either paper's implementation. It demonstrates the stated policies in bounded synthetic examples; it does not validate a biological neuron or market detector. True causal order within a timestamp may matter, and aggregation discards it.
