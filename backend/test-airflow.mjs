import test from 'node:test';
import assert from 'node:assert/strict';
import {solve} from '../lab/flow.js';
import {defaults,configure} from '../lab/results.js';
import parts from '../lab/parts.js';
const keys=Object.keys(parts),fans=keys.filter(k=>parts[k][4]);
const make=()=>({thermal:{...defaults},on:Object.fromEntries(keys.map(k=>[k,!['glass','aux','slot1','slot2'].includes(k)])),flip:Object.fromEntries(fans.map(k=>[k,false])),rpm:Object.fromEntries(fans.map(k=>[k,parts[k][4][6]]))});
test('installed GPU, three top fans, PSU path and conservation across open and closed cases',()=>{
 assert.equal(keys.length,45);
 assert.equal(fans.filter(k=>k.startsWith('top')).length,3);
 for(const closed of [false,true])for(const mode of ['photo','up','mix','back']){
  const state=configure(make(),mode);state.on.glass=closed;
  const s=solve(state,parts);
  for(const k of ['cpuTemp','gpuTemp','gpuInlet','psuInlet','psuOutlet','airP95'])assert.ok(Number.isFinite(s[k]));
  assert.equal(s.diagnostics.gpuW,180);
  assert.ok(s.diagnostics.flowError<.02);
  assert.ok(s.diagnostics.heatError<.02);
  assert.ok(s.psuOutlet>s.psuInlet);
  assert.ok(s.lines.some(l=>l.id==='top3'));
  assert.ok(s.lines.some(l=>l.id==='psuInlet'));
  assert.ok(s.lines.some(l=>l.id==='psu'));
 }
 const actual=solve(make(),parts),topOff=make();
 topOff.on.top3=false;
 const off=solve(topOff,parts);
 assert.notEqual(actual.airMean,off.airMean);
 assert.ok(actual.warnings.some(w=>w.includes('顶部前扇')));
 const exhaust=solve(configure(make(),'up'),parts);
 assert.ok(!exhaust.warnings.some(w=>w.includes('顶部前扇')));
});
test('GPU and its power cable alter the heat budget and GPU does not block beyond 208mm envelope',()=>{
 const full=solve(make(),parts),missing=make();
 missing.on.gpuCable=false;
 const noCable=solve(missing,parts);
 assert.equal(noCable.diagnostics.gpuW,0);
 assert.ok(noCable.totalWatts<full.totalWatts-180);
 missing.on.gpu=false;
 assert.equal(solve(missing,parts).gpuInlet,null);
 assert.equal(full.sample([110,121,163]),null);
 assert.ok(Number.isFinite(full.sample([225,121,163])));
});
