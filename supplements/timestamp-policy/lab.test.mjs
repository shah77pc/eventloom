import test from 'node:test';
import assert from 'node:assert/strict';
import {FROZEN_WEIGHTS,POLICIES,makePairedStreams,digestStream,assertSameMultiset,
  allPermutations,orderSpecs,applyOrder,detect,compare,classification,widthDispersion} from './lab.mjs';
test('frozen detector is fixed and has no fit stage',()=>{
  assert.equal(Object.isFrozen(FROZEN_WEIGHTS),true);
  assert.deepEqual(FROZEN_WEIGHTS,[-4.76452070427291,10.220357115641399,0.07245858317008698]);
});
test('paired shift changes exactly one source width per injected timestamp, no labels or mids',()=>{
  const pair=makePairedStreams(2000);assert.deepEqual(pair,makePairedStreams(2000));
  let changed=0;
  for(let i=0;i<pair.clean.length;i++){
    const a=pair.clean[i],b=pair.shifted[i];assert.equal(a.tick,b.tick);assert.equal(a.label,b.label);
    assert.equal(a.quotes.length,b.quotes.length);
    for(let j=0;j<a.quotes.length;j++){
      const q=a.quotes[j],r=b.quotes[j];assert.equal(q.source,r.source);
      assert.equal(q.bid+q.ask,r.bid+r.ask);
      if(q.bid!==r.bid||q.ask!==r.ask){changed++;assert.equal(q.source,pair.contaminatedSource);assert.equal((r.ask-r.bid)-(q.ask-q.bid),10);}
    }
  }
  assert.equal(changed,pair.injectedQuoteCount);
  assert.equal(digestStream(pair.clean).events,digestStream(pair.shifted).events);
});
test('all 120 fixed permutations unique, plus ten order stress cases preserve exact multiset',()=>{
  const p=allPermutations([0,1,2,3,4]);assert.equal(p.length,120);assert.equal(new Set(p.map(x=>x.join(','))).size,120);
  const stream=makePairedStreams(2000,{ticks:3}).clean,specs=orderSpecs();
  assert.equal(specs.length,130);const base=digestStream(stream);
  for(const s of specs){const ordered=applyOrder(stream,s,2000);assert.equal(assertSameMultiset(stream,ordered),true);assert.deepEqual(digestStream(ordered),base);}
});
test('exact multiset control rejects corrupted quotes and timestamps',()=>{
  const a=makePairedStreams(2001,{ticks:2}).clean;
  const b=structuredClone(a);b[0].quotes[0].ask++;
  assert.throws(()=>assertSameMultiset(a,b),/multiset/);
  const c=structuredClone(a);c[0].tick++;assert.throws(()=>assertSameMultiset(a,c),/multiset/);
});
test('canonical and aggregate policies invariant under every five-source order',()=>{
  const stream=makePairedStreams(2002,{ticks:5}).shifted;
  for(const mode of POLICIES.filter(x=>x!=='row-arrival')){
    const ref=detect(stream,mode);
    for(const spec of orderSpecs())assert.deepEqual(detect(applyOrder(stream,spec,2002),mode),ref);
  }
});
test('row-arrival can change, and distinct canonical choices disagree despite invariance',()=>{
  const stream=[{tick:0,label:0,quotes:[{source:0,bid:999,ask:1001},{source:1,bid:993,ask:1007}]}];
  const reverse=[{...stream[0],quotes:stream[0].quotes.slice().reverse()}];
  assert.equal(compare(detect(stream,'row-arrival'),detect(reverse,'row-arrival')).alertChanges,1);
  assert.deepEqual(detect(reverse,'row-canonical-asc'),detect(stream,'row-canonical-asc'));
  assert.equal(compare(detect(stream,'row-canonical-asc'),detect(stream,'row-canonical-desc')).alertChanges,1);
});
test('median, mean and maximum are different estimands, one-source control identical',()=>{
  const b=[{tick:0,label:0,quotes:[{source:0,bid:999,ask:1001},{source:1,bid:999,ask:1001},{source:2,bid:990,ask:1010}]}];
  const med=detect(b,'batch-median')[0].score,mean=detect(b,'batch-mean')[0].score,max=detect(b,'batch-max')[0].score;
  assert.ok(med<mean&&mean<max);
  const one=makePairedStreams(2000,{ticks:6,sources:1}).clean;
  for(const mode of POLICIES)assert.deepEqual(detect(one,mode),detect(one,'row-arrival'));
});
test('classification nulls and width dispersion are explicit',()=>{
  assert.equal(classification([{score:.2,alert:0,label:0}]).recall,null);
  assert.equal(classification([]).agreement,null);
  const stream=makePairedStreams(2003,{ticks:5}).clean;
  assert.equal(widthDispersion(stream),widthDispersion(applyOrder(stream,{kind:'spread-desc'},2003)));
});
