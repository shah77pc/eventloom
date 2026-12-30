import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {FROZEN_WEIGHTS,POLICIES,SCORE_EPSILON,makePairedStreams,digestStream,assertSameMultiset,orderSpecs,applyOrder,detect,compare,classification,widthDispersion} from './lab.mjs';

const seeds=Array.from({length:32},(_,i)=>2000+i), ticks=48, sources=5;
const specs=orderSpecs(sources), conditions=['clean','shifted'];
const config={seeds,ticks,sources,orders:specs.length,orderKinds:{fixed:120,spreadSorted:2,varying:8},scoreEpsilon:SCORE_EPSILON,
  contamination:{probability:.25,oneSourcePerSeed:'seed % 5',symmetricSpreadIncrease:10,labelIndependent:true}};
const out=resolve(process.argv[2]??'results');mkdirSync(out,{recursive:true});
const json=(f,value)=>writeFileSync(join(out,f),JSON.stringify(value,null,2)+'\n');
const objectCsv=(f,rows)=>{const keys=Object.keys(rows[0]);writeFileSync(join(out,f),[keys.join(','),...rows.map(r=>keys.map(k=>r[k]??'').join(','))].join('\n')+'\n');};
const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
const orderRows=[],metrics=[],paired=[],digests=[],cross=[],directions=[],examples=[];
let checkedTimestampGroups=0,checkedEvents=0,changedQuoteCount=0;
for(const seed of seeds){
  const pair=makePairedStreams(seed,{ticks,sources});changedQuoteCount+=pair.injectedQuoteCount;
  const refs={};
  for(const condition of conditions){
    const stream=pair[condition],d=digestStream(stream);
    digests.push({seed,condition,...d,contaminatedSource:pair.contaminatedSource,
      changedQuotes:condition==='shifted'?pair.injectedQuoteCount:0,widthDispersion:widthDispersion(stream)});
    const ref=Object.fromEntries(POLICIES.map(p=>[p,detect(stream,p)]));refs[condition]=ref;
    directions.push({seed,condition,...compare(ref['row-canonical-asc'],ref['row-canonical-desc'])});
    for(const policy of POLICIES){
      metrics.push({seed,condition,policy,...classification(ref[policy])});
      cross.push({seed,condition,policy,reference:'batch-mean',...compare(ref['batch-mean'],ref[policy])});
    }
    for(const spec of specs){
      const ordered=applyOrder(stream,spec,seed);
      assertSameMultiset(stream,ordered);
      const orderedDigest=digestStream(ordered);
      if(d.sha256!==orderedDigest.sha256||d.events!==orderedDigest.events)throw Error('Order altered input data');
      checkedTimestampGroups+=d.timestamps;checkedEvents+=d.events;
      if(spec.id==='fixed-000')continue; // canonical reference still verified
      for(const policy of POLICIES){
        const observed=detect(ordered,policy);
        orderRows.push({seed,condition,policy,order:spec.id,kind:spec.kind,events:d.events,...compare(ref[policy],observed)});
        if(seed===seeds[0]&&spec.id==='spread-ascending'&&['row-arrival','row-canonical-asc','batch-mean','batch-median','batch-max'].includes(policy)){
          for(let i=0;i<ticks;i++)examples.push({seed,condition,policy,order:spec.id,tick:i,label:observed[i].label,referenceScore:ref[policy][i].score,orderedScore:observed[i].score,referenceAlert:ref[policy][i].alert,orderedAlert:observed[i].alert});
        }
      }
    }
  }
  for(const policy of POLICIES){
    const a=classification(refs.clean[policy]),b=classification(refs.shifted[policy]);
    paired.push({seed,policy,changedQuotes:pair.injectedQuoteCount,agreementDelta:b.agreement-a.agreement,brierDelta:b.brier-a.brier,
      recallDelta:a.recall===null||b.recall===null?null:b.recall-a.recall,
      falsePositiveRateDelta:a.falsePositiveRate===null||b.falsePositiveRate===null?null:b.falsePositiveRate-a.falsePositiveRate,
      ...compare(refs.clean[policy],refs.shifted[policy])});
  }
}
function pooled(condition,policy){
  const rows=metrics.filter(r=>r.condition===condition&&r.policy===policy);
  const agg=Object.fromEntries(['rows','tp','tn','fp','fn','brierSum'].map(k=>[k,rows.reduce((a,r)=>a+r[k],0)]));
  return {...agg,agreement:(agg.tp+agg.tn)/agg.rows,recall:agg.tp+agg.fn?agg.tp/(agg.tp+agg.fn):null,
    falsePositiveRate:agg.fp+agg.tn?agg.fp/(agg.fp+agg.tn):null,brier:agg.brierSum/agg.rows};
}
function invariance(condition,policy){
  const rows=orderRows.filter(r=>r.condition===condition&&r.policy===policy);
  return {comparisons:rows.length,scoreDivergent:rows.filter(r=>r.scoreChanges>0).length,
    alertDivergent:rows.filter(r=>r.alertChanges>0).length,maxScoreDelta:Math.max(...rows.map(r=>r.maxScoreDelta)),
    meanScoreDelta:mean(rows.map(r=>r.meanScoreDelta)),
    byKind:Object.fromEntries(['fixed','spread-asc','spread-desc','varying'].map(kind=>{const x=rows.filter(r=>r.kind===kind);return[kind,{comparisons:x.length,scoreDivergent:x.filter(r=>r.scoreChanges>0).length,alertDivergent:x.filter(r=>r.alertChanges>0).length}];}))};
}
function pairedStats(policy){
  const r=paired.filter(x=>x.policy===policy);
  return {seeds:r.length,meanAgreementDelta:mean(r.map(x=>x.agreementDelta)),meanBrierDelta:mean(r.map(x=>x.brierDelta)),
    agreementWorse:r.filter(x=>x.agreementDelta<0).length,agreementBetter:r.filter(x=>x.agreementDelta>0).length,agreementEqual:r.filter(x=>x.agreementDelta===0).length,
    meanScoreDelta:mean(r.map(x=>x.meanScoreDelta)),alertChanges:r.reduce((a,x)=>a+x.alertChanges,0)};
}
const summary={config,detector:{weights:[...FROZEN_WEIGHTS],frozen:true,trainingPerformedHere:false,
  source:'prior private Event Order Reliability Lab summary SHA256 89229be054de6e3bb6809c90504c0b6eb1da9fe321685b009915d8a634598398'},
  controls:{checkedOrders:seeds.length*conditions.length*specs.length,checkedTimestampGroups,checkedEvents,uniqueEventsPerCondition:seeds.length*ticks*sources,
    changedQuoteCount,cleanMeanWidthDispersion:mean(digests.filter(x=>x.condition==='clean').map(x=>x.widthDispersion)),
    shiftedMeanWidthDispersion:mean(digests.filter(x=>x.condition==='shifted').map(x=>x.widthDispersion))},
  canonicalDirections:Object.fromEntries(conditions.map(c=>{const rows=directions.filter(r=>r.condition===c);return[c,{scoreChanges:rows.reduce((a,r)=>a+r.scoreChanges,0),alertChanges:rows.reduce((a,r)=>a+r.alertChanges,0),timestamps:rows.length*ticks}];})),
  policies:Object.fromEntries(POLICIES.map(p=>[p,{clean:{metrics:pooled('clean',p),invariance:invariance('clean',p)},
    shifted:{metrics:pooled('shifted',p),invariance:invariance('shifted',p)},paired:pairedStats(p),
    canonicalDisagreementVsMean:Object.fromEntries(conditions.map(c=>[c,{scoreChanges:cross.filter(r=>r.condition===c&&r.policy===p).reduce((a,r)=>a+r.scoreChanges,0),
      alertChanges:cross.filter(r=>r.condition===c&&r.policy===p).reduce((a,r)=>a+r.alertChanges,0)}]))}]))};
json('summary.json',summary);
objectCsv('order-stress.csv',orderRows);objectCsv('canonical-policy-metrics.csv',metrics);objectCsv('paired-shift.csv',paired);
objectCsv('input-multisets.csv',digests);objectCsv('canonical-cross-policy.csv',cross);objectCsv('canonical-directions.csv',directions);objectCsv('fixed-example-scores.csv',examples);
json('fixed-example-inputs.json',makePairedStreams(seeds[0],{ticks,sources}));

// Measured chart: policy rows, clean and shifted labels; no illustrative data.
const labels={'row-arrival':'Arrival-order rows','row-canonical-asc':'Canonical ID ascending','row-canonical-desc':'Canonical ID descending','batch-mean':'Timestamp mean','batch-median':'Timestamp median','batch-max':'Timestamp maximum'};
const colors={clean:'#7ddbc8',shifted:'#ffc170'};
function bars(p,i){
  const y=172+i*68,a=summary.policies[p],barW=260;
  const aa=a.clean.invariance.alertDivergent/a.clean.invariance.comparisons,ab=a.shifted.invariance.alertDivergent/a.shifted.invariance.comparisons;
  const ba=a.clean.metrics.agreement,bb=a.shifted.metrics.agreement;
  const bar=(x,y,v,c)=>`<rect x="${x}" y="${y}" width="${barW}" height="10" rx="3" fill="#33464a"/><rect x="${x}" y="${y}" width="${v*barW}" height="10" rx="3" fill="${c}"/><text x="${x+barW+10}" y="${y+10}" font-size="12" fill="${c}">${(100*v).toFixed(1)}%</text>`;
  return `<text x="48" y="${y+14}" font-size="15" font-weight="650" fill="#f1eee2">${labels[p]}</text>
  ${bar(335,y,aa,colors.clean)}${bar(335,y+18,ab,colors.shifted)}
  ${bar(755,y,ba,colors.clean)}${bar(755,y+18,bb,colors.shifted)}
  <line x1="48" x2="1190" y1="${y+48}" y2="${y+48}" stroke="#32464a"/>`;
}
const chart=`<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="680" viewBox="0 0 1240 680" role="img" aria-labelledby="title desc">
<title id="title">Synthetic equal-time quote ordering and aggregation stress study</title><desc id="desc">${POLICIES.map(p=>{const s=summary.policies[p];return labels[p]+': alert instability '+s.clean.invariance.alertDivergent+'/'+s.clean.invariance.comparisons+' clean and '+s.shifted.invariance.alertDivergent+'/'+s.shifted.invariance.comparisons+' shifted; label agreement '+(100*s.clean.metrics.agreement).toFixed(1)+'% and '+(100*s.shifted.metrics.agreement).toFixed(1)+'%. ';}).join('')}</desc>
<rect width="1240" height="680" fill="#0d191d"/><g font-family="Arial,sans-serif">
<text x="48" y="42" font-size="13" letter-spacing="2" fill="#7ddbc8">SYNTHETIC EVENT-STREAM STRESS TEST</text>
<text x="48" y="86" font-size="35" font-weight="700" fill="#f1eee2">Stable order is not the same as stable policy.</text>
<text x="48" y="112" font-size="14" fill="#aebfc0">32 paired streams · 5 sources · 48 timestamps · 129 non-reference equal-time orders · frozen detector</text>
<rect x="48" y="130" width="12" height="12" fill="#7ddbc8"/><text x="66" y="141" font-size="12" fill="#e9ece6">Clean</text>
<rect x="124" y="130" width="12" height="12" fill="#ffc170"/><text x="142" y="141" font-size="12" fill="#e9ece6">Shifted</text>
<text x="335" y="153" font-size="15" fill="#f1eee2" font-weight="700">Alert-divergent order comparisons</text><text x="755" y="153" font-size="15" fill="#f1eee2" font-weight="700">Agreement with synthetic labels</text>
${POLICIES.map(bars).join('')}
<text x="48" y="610" font-size="14" fill="#b9c7c7">Exact quote multisets held fixed under permutation; deliberate source contamination evaluated in paired scenarios.</text>
<text x="48" y="635" font-size="14" fill="#b9c7c7">Source-ID tie-breaking is reproducible but arbitrary. Mean, median and maximum represent different aggregation policies.</text>
<text x="48" y="660" font-size="13" fill="#b9c7c7">No market data, future prices, trading outputs or financial performance evaluation.</text>
</g></svg>`;
writeFileSync(join(out,'measured-chart.svg'),chart+'\n');

const table=POLICIES.map(p=>{const r=summary.policies[p],c=r.clean,s=r.shifted;
  return `| ${labels[p]} | ${c.invariance.alertDivergent}/${c.invariance.comparisons} | ${s.invariance.alertDivergent}/${s.invariance.comparisons} | ${(100*c.metrics.agreement).toFixed(2)}% | ${(100*s.metrics.agreement).toFixed(2)}% | ${c.metrics.brier.toFixed(4)} → ${s.metrics.brier.toFixed(4)} |`;
}).join('\n');
const report=`# Measured equal-time event stress results

All input multisets were preserved exactly for ${summary.controls.checkedOrders} order executions (${checkedTimestampGroups} timestamp groups and ${checkedEvents} event instances checked, including repeated reference input). Each condition contains ${summary.controls.uniqueEventsPerCondition} unique seed/time/source quote instances. The paired shift widened ${changedQuoteCount} source quotes by 10 arbitrary units, keeping mids and labels fixed. Mean within-group spread dispersion changed from ${summary.controls.cleanMeanWidthDispersion.toFixed(3)} to ${summary.controls.shiftedMeanWidthDispersion.toFixed(3)}.

| Policy | Clean alert-divergent order comparisons | Shifted alert-divergent order comparisons | Clean synthetic label agreement | Shifted synthetic label agreement | Brier clean → shifted |
| --- | ---: | ---: | ---: | ---: | ---: |
${table}

The stable policies are expected to be order invariant by their explicit definitions; their distinct held-out synthetic label agreement, Brier losses, and cross-policy disagreements measure differing estimands and input treatment. A source-ID order keeps an arbitrary source-last convention and recurrent EMA updates; timestamp aggregation keeps one summary observation and discards detail. Median can attenuate a single extreme width by design; maximum emphasizes it. The selected contamination design favors robust aggregation for that particular artificial group-label objective, not any universal order or estimator.

The two source-ID canonical directions obey deterministic rules but disagreed on ${summary.canonicalDirections.clean.alertChanges}/${summary.canonicalDirections.clean.timestamps} clean and ${summary.canonicalDirections.shifted.alertChanges}/${summary.canonicalDirections.shifted.timestamps} shifted alerts. See summary.json and canonical-cross-policy.csv for differing scores and alerts against timestamp mean, and paired-shift.csv for seed-level changes. Neither invariance nor synthetic label agreement proves usefulness on real quotes; there is no real data, future price target, profit/loss or trading decision.

This is a controlled robustness experiment on a frozen synthetic detector without retraining. Fixed-source order permutations are exhaustive (5!); mixed per-timestamp configurations are sampled by two feature-order stress cases and eight seeded sequences, not exhaustively enumerated across all timestamps.
`;
writeFileSync(join(out,'MEASURED-RESULTS.md'),report);
console.log(JSON.stringify(summary,null,2));
for(const p of POLICIES.filter(x=>x!=='row-arrival'))for(const c of conditions){
  if(summary.policies[p][c].invariance.scoreDivergent!==0||summary.policies[p][c].invariance.alertDivergent!==0)throw Error('Stable policy failed invariance; retain measured artifact.');
}
