import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { makeNetwork, simulate, compareRuns, makeQuotes, trainDetector, detectQuotes, compareDetections } from './lab.mjs';

const config = Object.freeze({
  neuralSeeds: Array.from({length:64},(_,i)=>1000+i),
  quoteTestSeeds: Array.from({length:32},(_,i)=>500+i),
  orders: 24, neurons: 8, neuralTicks: 36, quoteTicks: 60, quoteSources: 3,
  scoreEpsilon: 1e-12, orderSeedRule: '100000 + scenario index * 100 + order index',
});
const out = resolve(process.argv[2] ?? 'results');
mkdirSync(out,{recursive:true});
const json = (file,obj) => writeFileSync(join(out,file),JSON.stringify(obj,null,2)+'\n');
const csv = (file,header,rows) => writeFileSync(join(out,file),
  [header.join(','),...rows.map(r=>r.map(v=>v??'').join(','))].join('\n')+'\n');
const mean = xs => xs.length ? xs.reduce((a,b)=>a+b,0)/xs.length : null;
const orders = Array.from({length:config.orders-1},(_,i)=>i+1);
const orderSeed = (i,k) => 100000+i*100+k;
const modes = ['sequential','batch'];

const neuralRows=[], crossRows=[], neuralExample=[];
for(let i=0;i<config.neuralSeeds.length;i++){
  const seed=config.neuralSeeds[i],network=makeNetwork(seed,{neurons:config.neurons,ticks:config.neuralTicks});
  const baseline=Object.fromEntries(modes.map(mode=>[mode,simulate(network,{mode})]));
  for(const mode of modes){
    for(const k of orders){
      const r=simulate(network,{mode,orderSeed:orderSeed(i,k)});
      const c=compareRuns(baseline[mode],r);
      neuralRows.push({seed,mode,order:k,orderSeed:orderSeed(i,k),baselineSpikes:baseline[mode].spikeCount,spikes:r.spikeCount,...c});
      if(i===0&&k===1){
        for(let tick=0;tick<config.neuralTicks;tick++)for(let neuron=0;neuron<config.neurons;neuron++)
          neuralExample.push([seed,mode,tick,neuron,baseline[mode].trajectory[tick][neuron],r.trajectory[tick][neuron],
            baseline[mode].spikes[tick][neuron],r.spikes[tick][neuron]]);
      }
    }
  }
  crossRows.push({seed,...compareRuns(baseline.sequential,baseline.batch),
    sequentialSpikes:baseline.sequential.spikeCount,batchSpikes:baseline.batch.spikeCount});
}
const weights=trainDetector();
const quoteRows=[],quoteExample=[],quoteSummaryRows=[];
for(let i=0;i<config.quoteTestSeeds.length;i++){
  const seed=config.quoteTestSeeds[i],quotes=makeQuotes(seed,config.quoteTicks,config.quoteSources);
  const baseline=Object.fromEntries(modes.map(mode=>[mode,detectQuotes(quotes,weights,{mode})]));
  quoteSummaryRows.push({seed,batchCorrect:baseline.batch.filter(x=>x.label===x.alert).length,
    sequentialCorrect:baseline.sequential.filter(x=>x.label===x.alert).length,
    anomalyCount:baseline.batch.filter(x=>x.label===1).length});
  for(const mode of modes)for(const k of orders){
    const r=detectQuotes(quotes,weights,{mode,orderSeed:orderSeed(i,k)});
    const c=compareDetections(baseline[mode],r,config.scoreEpsilon);
    quoteRows.push({seed,mode,order:k,orderSeed:orderSeed(i,k),...c});
    if(i===0&&k===1)for(let t=0;t<r.length;t++)
      quoteExample.push([seed,mode,t,r[t].label,baseline[mode][t].score,r[t].score,baseline[mode][t].alert,r[t].alert]);
  }
}
function neuralSummary(mode){
  const rows=neuralRows.filter(x=>x.mode===mode);
  const changed=rows.filter(x=>x.spikeDecisionDifferences>0);
  return {comparisons:rows.length,
    spikeDecisionDivergentComparisons:changed.length,
    spikeDecisionDivergentNetworks:new Set(changed.map(x=>x.seed)).size,
    stateDivergentComparisons:rows.filter(x=>x.stateMaxAbs>0).length,
    sameSpikeCountDespiteDecisionDivergence:changed.filter(x=>x.sameSpikeCount).length,
    meanDecisionDifferences:mean(rows.map(x=>x.spikeDecisionDifferences)),
    meanStateMae:mean(rows.map(x=>x.stateMae)),
    maxStateDelta:Math.max(...rows.map(x=>x.stateMaxAbs)),
    earliestDivergence:changed.length?Math.min(...changed.map(x=>x.firstDivergentTick)):null};
}
function quoteSummary(mode){
  const rows=quoteRows.filter(x=>x.mode===mode);
  return {comparisons:rows.length,
    scoreDivergentComparisons:rows.filter(x=>x.scoreDifferences>0).length,
    scoreDivergentStreams:new Set(rows.filter(x=>x.scoreDifferences>0).map(x=>x.seed)).size,
    alertDivergentComparisons:rows.filter(x=>x.alertDifferences>0).length,
    alertDivergentStreams:new Set(rows.filter(x=>x.alertDifferences>0).map(x=>x.seed)).size,
    meanScoreMae:mean(rows.map(x=>x.scoreMae)),maxScoreDelta:Math.max(...rows.map(x=>x.scoreMaxAbs))};
}
const summary={
  design:config, neural:Object.fromEntries(modes.map(m=>[m,neuralSummary(m)])),
  crossSemanticsCanonical:{networks:crossRows.length,decisionDivergent:crossRows.filter(x=>x.spikeDecisionDifferences>0).length,stateDivergent:crossRows.filter(x=>x.stateMaxAbs>0).length},
  fictionalQuote:{detector:weights,heldOutRows:config.quoteTestSeeds.length*config.quoteTicks,
    injectedAnomalyRows:quoteSummaryRows.reduce((a,r)=>a+r.anomalyCount,0),
    batchCanonicalCorrect:quoteSummaryRows.reduce((a,r)=>a+r.batchCorrect,0),
    sequentialCanonicalCorrect:quoteSummaryRows.reduce((a,r)=>a+r.sequentialCorrect,0),
    ...Object.fromEntries(modes.map(m=>[m,quoteSummary(m)]))},
};
json('summary.json',summary);
const objectCsv = (name,rows) => {const headers=Object.keys(rows[0]);csv(name,headers,rows.map(r=>headers.map(h=>r[h])));};
objectCsv('neural-permutations.csv',neuralRows);
objectCsv('neural-cross-semantics.csv',crossRows);
objectCsv('quote-permutations.csv',quoteRows);
objectCsv('quote-held-out.csv',quoteSummaryRows);
csv('neural-example.csv',['seed','mode','tick','neuron','referenceState','permutedState','referenceSpike','permutedSpike'],neuralExample);
csv('quote-example.csv',['seed','mode','tick','syntheticLabel','referenceScore','permutedScore','referenceAlert','permutedAlert'],quoteExample);
json('example-inputs.json',{neural:makeNetwork(config.neuralSeeds[0]),quotes:makeQuotes(config.quoteTestSeeds[0],config.quoteTicks,config.quoteSources),orderSeed:orderSeed(0,1)});

// Render neutral, reproducible comparison bars directly from measured totals.
const S=summary.neural.sequential,B=summary.neural.batch,QS=summary.fictionalQuote.sequential,QB=summary.fictionalQuote.batch;
const pct=(n,d)=>100*n/d;
const panels=[
  ['NEURON SPIKE DECISIONS','Comparisons with at least one changed spike decision',S.spikeDecisionDivergentComparisons,B.spikeDecisionDivergentComparisons,S.comparisons],
  ['NEURON STATE','Comparisons with at least one changed end-of-tick state',S.stateDivergentComparisons,B.stateDivergentComparisons,S.comparisons],
  ['FICTIONAL QUOTE DETECTOR','Comparisons with at least one changed alert decision',QS.alertDivergentComparisons,QB.alertDivergentComparisons,QS.comparisons],
];
function panelSvg(p,i){
  const [title,subtitle,seq,bat,total]=p,x=58+i*397,y=180,w=350;
  let content=`<rect x="${x}" y="${y}" width="${w}" height="315" rx="15" fill="#14262b" stroke="#3a4d50"/>
  <text x="${x+20}" y="${y+35}" font-size="17" font-weight="700" fill="#f0ede2">${title}</text>
  <text x="${x+20}" y="${y+57}" font-size="12" fill="#b4c4c4">${subtitle}</text>`;
  for(const [j,label,value,color] of [[0,'Sequential',seq,'#ffbc6b'],[1,'Timestamp batch',bat,'#75d9c0']]){
    const yy=y+92+j*100, ratio=value/total;
    content+=`<text x="${x+20}" y="${yy}" font-size="14" fill="#eceee5">${label}</text>
    <rect x="${x+20}" y="${yy+13}" width="310" height="21" rx="5" fill="#304247"/>
    <rect x="${x+20}" y="${yy+13}" width="${310*ratio}" height="21" rx="5" fill="${color}"/>
    <text x="${x+20}" y="${yy+56}" font-size="20" font-weight="700" fill="${color}">${pct(value,total).toFixed(1)}%</text>
    <text x="${x+117}" y="${yy+56}" font-size="13" fill="#c5d1d0">${value}/${total} comparisons</text>`;
  }
  return content;
}
const chart=`<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="620" viewBox="0 0 1280 620" role="img" aria-labelledby="title desc">
<title id="title">Event Order Reliability Lab measured permutation outcomes</title>
<desc id="desc">Sequential versus timestamp batch simulation comparisons. Neural spike decision differences ${S.spikeDecisionDivergentComparisons} versus ${B.spikeDecisionDivergentComparisons} out of ${S.comparisons}; state differences ${S.stateDivergentComparisons} versus ${B.stateDivergentComparisons}. Fictional quote alert differences ${QS.alertDivergentComparisons} versus ${QB.alertDivergentComparisons} out of ${QS.comparisons}.</desc>
<rect width="1280" height="620" fill="#0b181c"/>
<g font-family="Arial, sans-serif">
<text x="58" y="62" font-size="15" letter-spacing="3" fill="#75d9c0">CONTROLLED SYNTHETIC EXPERIMENT / FIXED SEEDS</text>
<text x="58" y="113" font-size="39" font-weight="700" fill="#f2f0e8">Event Order Reliability Lab</text>
<text x="58" y="142" font-size="17" fill="#b1c2c3">64 recurrent networks · 32 fictional quote streams · 23 non-reference orderings each</text>
${panels.map(panelSvg).join('')}
<text x="58" y="540" font-size="15" fill="#b1c2c3">Exact integer spiking states; within-mode permutation comparisons. Quote detector: frozen logistic model, synthetic labels.</text>
<text x="58" y="566" font-size="15" fill="#b1c2c3">Order-invariance in this defined atomic-batch semantics is not biological validity, trading performance, or universal correctness.</text>
</g></svg>`;
writeFileSync(join(out,'measured-summary.svg'),chart+'\n');

const report=`# Measured results: Event Order Reliability Lab

Protocol: 64 deterministic recurrent networks, 8 abstract neurons, 36 ticks; 24 orders (canonical plus 23 seeded permutations), each mode independently compared with its own canonical result. One same-timestamp budget allows at most one spike per neuron. Delays are positive. The fictional quote streams have 60 timestamp groups, 3 synthetic quotes per group and 32 independent held-out seeds; the logistic detector's weights were trained only on 720 independent synthetic aggregate examples.

| Outcome | Sequential | Timestamp batch |
| --- | ---: | ---: |
| Neural spike decision divergence | ${S.spikeDecisionDivergentComparisons}/${S.comparisons} | ${B.spikeDecisionDivergentComparisons}/${B.comparisons} |
| Neural state divergence | ${S.stateDivergentComparisons}/${S.comparisons} | ${B.stateDivergentComparisons}/${B.comparisons} |
| Neural mean state MAE (abstract units) | ${S.meanStateMae.toFixed(6)} | ${B.meanStateMae.toFixed(6)} |
| Fictional quote score divergence (epsilon 1e-12) | ${QS.scoreDivergentComparisons}/${QS.comparisons} | ${QB.scoreDivergentComparisons}/${QB.comparisons} |
| Fictional quote alert divergence | ${QS.alertDivergentComparisons}/${QS.comparisons} | ${QB.alertDivergentComparisons}/${QB.comparisons} |
| Fictional quote mean score MAE | ${QS.meanScoreMae.toFixed(6)} | ${QB.meanScoreMae.toFixed(6)} |

Within sequential mode, ${S.sameSpikeCountDespiteDecisionDivergence} divergent runs had the same total spike count as their reference. Canonical sequential and batch spike decisions differ in ${summary.crossSemanticsCanonical.decisionDivergent}/${summary.crossSemanticsCanonical.networks} networks. These figures separate changed trajectories from changed counts.

Held-out canonical quote label agreement: aggregate ${summary.fictionalQuote.batchCanonicalCorrect}/${summary.fictionalQuote.heldOutRows}; rowwise ${summary.fictionalQuote.sequentialCanonicalCorrect}/${summary.fictionalQuote.heldOutRows}. Labels describe deliberately injected synthetic spread regimes. They are not real market conditions, price forecasting, trade signals, or trading recommendations.

No-spike-decision divergence yields null first divergent tick in JSON-style summary and blank CSV cells. Zero score or alert differences are valid observed results. The batch null hypothesis is expected by construction, not a scientific proof of biology. Permutations are sampled, except the explicitly enumerated tiny control in the tests; references and recurrent paths are permitted to diverge after their first observable state difference. All comparisons share the same external data and network configuration. In real event streams, timestamp aggregation may lose true causal information, and a different semantic policy can be appropriate. No result is claimed for sub-timestamp biological or real-market behavior.

See the exact CSVs, summary JSON, fixed first-scenario example inputs and measured chart in this directory. Reproduction requires Node.js only.
`;
writeFileSync(join(out,'MEASURED-RESULTS.md'),report);
console.log(JSON.stringify(summary,null,2));
if(B.spikeDecisionDivergentComparisons||B.stateDivergentComparisons||QB.scoreDivergentComparisons||QB.alertDivergentComparisons)throw new Error('Batch invariance expectation failed. Measured output preserved.');
