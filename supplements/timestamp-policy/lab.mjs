import { createHash } from 'node:crypto';

// Frozen weights from the preceding synthetic event-order study; no fitting here.
export const FROZEN_WEIGHTS = Object.freeze([-4.76452070427291,10.220357115641399,0.07245858317008698]);
export const POLICIES = Object.freeze(['row-arrival','row-canonical-asc','row-canonical-desc','batch-mean','batch-median','batch-max']);
export const SCORE_EPSILON = 1e-12;
export function rng(seed) {
  let s=seed>>>0; return ()=>{s=(s+0x6d2b79f5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
}
const int=(r,a,b)=>a+Math.floor(r()*(b-a+1));
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const spread=q=>q.ask-q.bid;
const bySource=(a,b)=>a.source-b.source;
const sigmoid=x=>1/(1+Math.exp(-x));
export function makePairedStreams(seed,{ticks=48,sources=5}={}) {
  if(!Number.isInteger(seed)||seed<0||!Number.isInteger(ticks)||ticks<1||ticks>500||
    !Number.isInteger(sources)||sources<1||sources>5)throw new RangeError('Invalid bounded scenario');
  const r=rng(seed),noise=rng((seed^0x3c9f1177)>>>0);
  const clean=[],shifted=[]; let center=1000;
  const contaminatedSource=seed%sources;
  let injectedQuoteCount=0;
  for(let t=0;t<ticks;t++){
    center+=int(r,-3,3);
    const label=Number(r()<.22);
    const commonSpread=label?int(r,8,13):int(r,2,8);
    const quotes=[];
    for(let source=0;source<sources;source++){
      const bid=center+int(r,-5,5),width=Math.max(1,commonSpread+int(r,-3,3));
      quotes.push({source,bid,ask:bid+width});
    }
    const contaminated=noise()<.25; // chosen independently of synthetic label
    if(contaminated)injectedQuoteCount++;
    clean.push({tick:t,label,quotes});
    shifted.push({tick:t,label,quotes:quotes.map(q=>
      contaminated&&q.source===contaminatedSource?{...q,bid:q.bid-5,ask:q.ask+5}:{...q})});
  }
  return {clean,shifted,contaminatedSource,injectedQuoteCount};
}
function checkQuotes(qs){
  if(!Array.isArray(qs)||!qs.length||qs.length>5||
    qs.some(q=>!Number.isInteger(q.source)||!Number.isInteger(q.bid)||!Number.isInteger(q.ask)||
      q.ask<q.bid||Math.abs(q.bid)>1e6||Math.abs(q.ask)>1e6)||
    new Set(qs.map(q=>q.source)).size!==qs.length)throw new RangeError('Invalid unique-source synthetic quote group');
}
const groupSignature=qs=>qs.slice().sort(bySource).map(q=>`${q.source}:${q.bid}:${q.ask}`).join(';');
export function digestStream(batches){
  const h=createHash('sha256'); let events=0;
  for(const b of batches){checkQuotes(b.quotes);h.update(`${b.tick}|${b.label}|${groupSignature(b.quotes)}\n`);events+=b.quotes.length;}
  return {sha256:h.digest('hex'),events,timestamps:batches.length};
}
export function assertSameMultiset(reference,ordered) {
  if(reference.length!==ordered.length)throw new Error('Timestamp count differs');
  for(let i=0;i<reference.length;i++){
    const a=reference[i],b=ordered[i];
    if(a.tick!==b.tick||a.label!==b.label||a.quotes.length!==b.quotes.length||
      groupSignature(a.quotes)!==groupSignature(b.quotes))throw new Error('Changed event multiset');
  }
  return true;
}
export function allPermutations(values) {
  if(!Array.isArray(values)||values.length>5||new Set(values).size!==values.length)throw new RangeError('Permutations bounded to five distinct items');
  if(values.length===0)return [[]];
  return values.flatMap((v,i)=>allPermutations(values.filter((_,j)=>i!==j)).map(rest=>[v,...rest]));
}
function shuffled(qs,r){const out=qs.slice();for(let i=out.length-1;i>0;i--){const j=int(r,0,i);[out[i],out[j]]=[out[j],out[i]];}return out;}
export function orderSpecs(sources=5) {
  return [
    ...allPermutations(Array.from({length:sources},(_,i)=>i)).map((indices,i)=>({id:`fixed-${String(i).padStart(3,'0')}`,kind:'fixed',indices})),
    {id:'spread-ascending',kind:'spread-asc'},{id:'spread-descending',kind:'spread-desc'},
    ...Array.from({length:8},(_,i)=>({id:`varying-${i}`,kind:'varying',seed:7000+i})),
  ];
}
export function applyOrder(batches,spec,streamSeed=0){
  const random=spec.kind==='varying'?rng((spec.seed ^ streamSeed)>>>0):null;
  return batches.map(b=>{
    let quotes;
    if(spec.kind==='fixed')quotes=spec.indices.map(i=>b.quotes[i]);
    else if(spec.kind==='spread-asc')quotes=b.quotes.slice().sort((a,c)=>spread(a)-spread(c)||bySource(a,c));
    else if(spec.kind==='spread-desc')quotes=b.quotes.slice().sort((a,c)=>spread(c)-spread(a)||bySource(a,c));
    else if(spec.kind==='varying')quotes=shuffled(b.quotes,random);
    else throw new RangeError('Unknown order');
    return {...b,quotes};
  });
}
function groupFeature(qs, aggregation){
  const widths=qs.map(spread);
  const mid=sum(qs.map(q=>q.bid+q.ask))/(2*qs.length);
  let width;
  if(aggregation==='mean')width=sum(widths)/widths.length;
  else if(aggregation==='median'){
    widths.sort((a,b)=>a-b);const i=Math.floor(widths.length/2);
    width=widths.length%2?widths[i]:(widths[i-1]+widths[i])/2;
  } else if(aggregation==='max')width=Math.max(...widths);
  else throw new RangeError('Unknown aggregation');
  return {mid,width};
}
function scoreStep(value,ema) {
  const base=ema===null?value.mid:ema;
  const x=[1,value.width/20,Math.abs(value.mid-base)/20];
  return {score:sigmoid(sum(x.map((v,i)=>v*FROZEN_WEIGHTS[i]))),ema:.8*base+.2*value.mid};
}
export function detect(batches,policy) {
  if(!POLICIES.includes(policy))throw new RangeError('Unknown policy');
  let ema=null;
  return batches.map(b=>{
    const row=policy.startsWith('row-');
    let quotes=b.quotes,groups;
    if(row){
      if(policy==='row-canonical-asc')quotes=quotes.slice().sort(bySource);
      else if(policy==='row-canonical-desc')quotes=quotes.slice().sort((a,c)=>bySource(c,a));
      groups=quotes.map(q=>[q]);
    } else groups=[quotes];
    let score=null;
    for(const q of groups){
      const value=groupFeature(q,row?'mean':policy.slice(6));const next=scoreStep(value,ema);
      ema=next.ema;score=next.score;
    }
    return {tick:b.tick,label:b.label,score,alert:Number(score>=.5)};
  });
}
export function compare(a,b){
  if(!a.length||a.length!==b.length)throw new RangeError('Different result lengths');
  let scoreChanges=0,alertChanges=0,absScoreSum=0,maxDelta=0;
  for(let i=0;i<a.length;i++){
    if(a[i].tick!==b[i].tick||a[i].label!==b[i].label)throw new Error('Timestamp/label mismatch');
    const d=Math.abs(a[i].score-b[i].score);if(d>SCORE_EPSILON)scoreChanges++;
    if(a[i].alert!==b[i].alert)alertChanges++;absScoreSum+=d;maxDelta=Math.max(maxDelta,d);
  }
  return {scoreChanges,alertChanges,meanScoreDelta:absScoreSum/a.length,maxScoreDelta:maxDelta};
}
export function classification(rows){
  let tp=0,tn=0,fp=0,fn=0,brierSum=0;
  for(const row of rows){
    if(row.alert===1&&row.label===1)tp++;else if(row.alert===0&&row.label===0)tn++;
    else if(row.alert===1)fp++;else fn++;
    brierSum+=(row.score-row.label)**2;
  }
  return {rows:rows.length,tp,tn,fp,fn,agreement:rows.length?(tp+tn)/rows.length:null,
    recall:tp+fn?tp/(tp+fn):null,falsePositiveRate:fp+tn?fp/(fp+tn):null,
    brier:rows.length?brierSum/rows.length:null,brierSum};
}
export const widthDispersion=batches=>sum(batches.map(b=>{
  const widths=b.quotes.map(spread);return Math.max(...widths)-Math.min(...widths);
}))/batches.length;
