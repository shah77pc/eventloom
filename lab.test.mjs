import test from 'node:test';
import assert from 'node:assert/strict';
import { makeNetwork, simulate, compareRuns, makeQuotes, trainDetector, detectQuotes, compareDetections } from './lab.mjs';

function fixture(weights, { initial = [0], threshold = [100], ticks = 2, edges = [] } = {}) {
  return { neurons: initial.length, ticks, initial, threshold, edges,
    external: weights.map(([tick, target, weight]) => ({ tick, target, weight })) };
}
function reverse(n) { return { ...n, external: n.external.slice().reverse() }; }
test('exhaustive cancellation fixture has one batch outcome and two sequential decisions', () => {
  const permutations = [[120,-30,10],[120,10,-30],[-30,120,10],[-30,10,120],[10,120,-30],[10,-30,120]];
  const a = permutations.map(w => simulate(fixture(w.map(v => [0,0,v])), {mode:'batch'}));
  // Sum = 100, exactly threshold; all six batch permutations spike once.
  assert.ok(a.every(x => x.spikeCount === 1 && x.trajectory[0][0] === 0));
  const b = permutations.map(w => simulate(fixture(w.map(v => [0,0,v])), {mode:'sequential'}));
  assert.ok(b.every(x => x.spikeCount <= 1));
  const cancel = [ [120,-50,10],[120,10,-50],[-50,120,10],[-50,10,120],[10,120,-50],[10,-50,120] ];
  const seq = cancel.map(w => simulate(fixture(w.map(v => [0,0,v])), {mode:'sequential'}).spikeCount);
  const bat = cancel.map(w => simulate(fixture(w.map(v => [0,0,v])), {mode:'batch'}).spikeCount);
  assert.deepEqual(bat, [0,0,0,0,0,0]);
  assert.ok(seq.includes(0) && seq.includes(1));
});
test('no-target-tie control: ordering and both semantics coincide', () => {
  const n = fixture([[0,0,120],[0,1,-10],[1,1,120],[2,0,10]],
    {initial:[0,0],threshold:[100,100],ticks:4,edges:[]});
  assert.deepEqual(simulate(n,{mode:'batch'}),simulate(reverse(n),{mode:'sequential'}));
});
test('sequential immediate reset ignores further same-tick arrivals', () => {
  const n=fixture([[0,0,110],[0,0,130],[0,0,-30]]);
  const s=simulate(n,{mode:'sequential'});
  assert.deepEqual(s.spikes,[[1],[0]]);
  assert.deepEqual(s.trajectory,[[0],[0]]);
});
test('positive recurrent delay enforces causal isolation across timestamps', () => {
  const n = fixture([[0,0,120]],{initial:[0,0],threshold:[100,100],ticks:4,
    edges:[{source:0,target:1,weight:110,delay:2}]});
  for(const mode of ['batch','sequential']) assert.deepEqual(simulate(n,{mode}).spikes,[[1,0],[0,0],[0,1],[0,0]]);
  assert.throws(()=>simulate({...n,edges:[{...n.edges[0],delay:0}]}),RangeError);
});
test('seeded networks reproduce exactly and batch is integer-order invariant', () => {
  const n = makeNetwork(42);
  assert.deepEqual(n,makeNetwork(42));
  const baseline=simulate(n,{mode:'batch'});
  for(let seed=1; seed<20; seed++) {
    assert.deepEqual(simulate(n,{mode:'batch',orderSeed:seed}),baseline);
  }
  assert.deepEqual(simulate(n,{mode:'sequential',orderSeed:303}),simulate(n,{mode:'sequential',orderSeed:303}));
  const c = compareRuns(baseline,baseline);
  assert.equal(c.spikeDecisionDifferences,0);assert.equal(c.stateMae,0);assert.equal(c.firstDivergentTick,null);
});
test('trained detector is deterministic, held-out aggregate is permutation invariant', () => {
  const model = trainDetector([100,101]);
  assert.deepEqual(model,trainDetector([100,101]));
  const quotes = makeQuotes(500, 12);
  const baseline=detectQuotes(quotes,model,{mode:'batch'});
  for(let seed=1;seed<12;seed++) assert.deepEqual(detectQuotes(quotes,model,{mode:'batch',orderSeed:seed}),baseline);
  assert.equal(compareDetections(baseline,baseline).scoreDifferences,0);
});
test('quote row-vs-timestamp control with one quote per tick has identical scores', () => {
  const model=trainDetector([100,101]);
  const quotes=makeQuotes(500,12,1);
  assert.deepEqual(detectQuotes(quotes,model,{mode:'batch'}),detectQuotes(quotes,model,{mode:'sequential',orderSeed:7}));
});
test('fixed fictional quote tie can change rowwise but not grouped detector', () => {
  const model={weights:[-2,6,1]};
  const quotes=[{tick:0,label:0,quotes:[{source:0,bid:1000,ask:1002},{source:1,bid:1000,ask:1014}]}];
  const reversed=[{...quotes[0],quotes:quotes[0].quotes.slice().reverse()}];
  assert.deepEqual(detectQuotes(quotes,model,{mode:'batch'}),detectQuotes(reversed,model,{mode:'batch'}));
  const changed=compareDetections(detectQuotes(quotes,model,{mode:'sequential'}),detectQuotes(reversed,model,{mode:'sequential'}));
  assert.equal(changed.scoreDifferences,1);
  assert.equal(changed.alertDifferences,1);
});
