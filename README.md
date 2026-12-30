# Event Order Reliability Lab

When several events share a timestamp, can their arrival order change a simulation? I tested two explicit policies in a recurrent spiking model and a synthetic quote-event detector. Each comparison starts with the same external inputs and initial state; later recurrent arrivals can differ after spike decisions diverge. All data is simulated.

Across 64 networks and 1,472 non-reference order comparisons, sequential processing changed spike decisions in **753** cases; timestamp batching changed them in **0**. In 32 held-out synthetic quote streams and 736 comparisons, the sequential rowwise policy changed alerts in **735** cases; timestamp grouping changed them in **0**. These are within-policy comparisons against each policy's canonical order.

![Measured order comparison results](results/measured-summary.svg)

The [measured report](results/MEASURED-RESULTS.md), [summary JSON](results/summary.json), [PNG chart](results/measured-summary.png), and CSV traces show the underlying results. The PNG is rendered from the measured SVG.

## Reproduce

<details>
<summary>Run the tests and regenerate results</summary>

Requires Node.js 18+; no package installation.

```sh
node --test lab.test.mjs
node run.mjs results-reproduction
```

Compare `results-reproduction/` with the included `results/` files.

</details>

## Method

### Same-timestamp event policies

```mermaid
sequenceDiagram
    participant E as Same-timestamp events
    participant S as Sequential policy
    participant B as Batch policy
    participant R as Spike decisions
    Note over S,B: Both start from the same state after tick leak
    E->>S: Deliver arrivals in a chosen order
    loop Until first spike or all arrivals
        S->>S: Add weight and check threshold
    end
    S-->>R: At most one spike; ignore later arrivals after a spike
    E->>B: Deliver the same arrivals as one group
    B->>B: Sum weights, apply once, check threshold once
    B-->>R: At most one spike
```

- **Spiking model:** 64 seeded networks (1000–1063), eight abstract neurons and 36 ticks each. Signed integer synapse weights have positive one-to-three-tick delays. Each tick applies `v = trunc(7*v/8)` before arrivals. A neuron can spike once per tick and resets to zero.
- **Event policies:** sequential processing checks the threshold after each arrival, then ignores further arrivals to a neuron that spikes in that tick. Timestamp batching sums arrivals per neuron before one threshold check. Exact integer arithmetic makes the batch sum order invariant. Both policies enqueue recurrent events with the same delays and weights.
- **Comparisons:** one canonical order and 23 seeded permutations per network and policy. Each permuted run is compared with its own policy's canonical run. The 1,472 comparisons per policy reuse 64 networks; they are not independent networks. Tests include a six-order cancellation fixture, a no-target-tie control, repeatability, positive delays, and batch invariance.
- **Synthetic quotes:** three simulated quotes per timestamp, with arbitrary bid/ask units and an injected spread label. Logistic regression trains on 720 aggregate timestamp rows from 12 independently seeded streams (100–111); rows within a stream share a causal EMA. Training uses 600 gradient descent epochs at learning rate 0.8. Weights and the 0.5 alert threshold are fixed before testing on 32 streams (seeds 500–531), each with 60 timestamps.
- **Quote policies:** grouping averages mid and spread before one score and EMA update. The explicit rowwise policy updates the EMA for each quote and reports the last quote's score at each timestamp. Both use the same trained weights. A one-quote-per-timestamp control gives identical scores.

The [result files](results/) include every permutation comparison, canonical cross-policy comparison, held-out quote label agreement, and fixed first-scenario traces. Zero and null differences are retained. Batch invariance follows from the chosen aggregation rule; timestamp aggregation can discard true causal order. The injected quote labels measure this simulated setting, not real-market performance.

## Background

Same-time event ordering is an established issue in discrete-event simulation. [Brette (2006)](https://romainbrette.fr/WordPress3/wp-content/uploads/2014/06/Brette2006NC.pdf) describes event-driven spiking models with specified between-event dynamics; this experiment uses a simpler integer tick model. [McGlohon and Carothers (2021)](https://arxiv.org/abs/2105.00069) examine deterministic total ordering of simultaneous events. See [provenance](PROVENANCE.md) and the [MIT License](LICENSE).
