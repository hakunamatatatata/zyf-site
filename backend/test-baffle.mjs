import test from 'node:test';
import assert from 'node:assert/strict';
import {baffle,insideBaffle,crossesBaffle,widthOf} from '../lab/baffle.js';
import {solve} from '../lab/flow.js';
import {defaults,result} from '../lab/results.js';
import parts from '../lab/parts.js';
const make=on=>({thermal:{...defaults},on:Object.fromEntries(Object.keys(parts).map(k=>[k,k==='baffle'?on:!['glass','aux','slot1','slot2'].includes(k)])),flip:{},rpm:{}});
test('finite sloped baffle blocks its span while leaving routes around its depth edges',()=>{
 assert.equal(baffle.thickness,1.6);
 assert.ok(insideBaffle([290,100,298.5]));
 assert.ok(crossesBaffle([290,100,290],[290,100,310]));
 assert.ok(crossesBaffle([275,100,300],[305,100,300]));
 assert.ok(!crossesBaffle([290,5,290],[290,5,310]));
 assert.ok(!crossesBaffle([290,205,290],[290,205,310]));
});
test('installation changes computed airflow, blocks cross-sheet heat mixing and prevents tracer penetration',()=>{
 const installed=solve(make(true),parts),removed=solve(make(false),parts);
 assert.ok(installed.diagnostics.baffleFaces>100);
 assert.equal(removed.diagnostics.baffleFaces,0);
 assert.equal(installed.sample([290,100,298.5]),null);
 assert.ok(Number.isFinite(removed.sample([290,100,298.5])));
 assert.deepEqual(installed.velocity([290,100,298.5]),[0,0,0]);
 assert.notDeepEqual(installed.velocity([280,100,310]),removed.velocity([280,100,310]));
 for(const line of installed.lines)for(let i=1;i<line.points.length;i++)
   assert.ok(!crossesBaffle(line.points[i-1],line.points[i]),'tracer crosses the sheet');
 assert.notEqual(installed.cpuTemp,removed.cpuTemp);
 assert.ok(installed.diagnostics.heatError<.02&&installed.diagnostics.flowError<.02);
});
test('width changes blocked area and solved flow while preserving the side profile',()=>{
 const rows=[20,80,160,180].map(baffleWidth=>{
  const state={...make(true),baffleWidth};const solved=result(state);
  assert.equal(solved.diagnostics.baffleWidth,baffleWidth);
  assert.ok(solved.diagnostics.flowError<.02&&solved.diagnostics.heatError<.02);
  return solved;
 });
 assert.ok(rows.every((r,i)=>!i||r.diagnostics.baffleFaces>rows[i-1].diagnostics.baffleFaces));
 assert.notEqual(rows[0].airMean,rows[3].airMean);
 assert.notDeepEqual(rows[0].velocity([290,40,305]),rows[3].velocity([290,40,305]));
 assert.equal(rows[0].intersects([290,40,290],[290,40,310]),false);
 assert.equal(rows[3].intersects([290,40,290],[290,40,310]),true);
 assert.ok(rows.every(r=>r.totalWatts===rows[0].totalWatts));
 assert.equal(widthOf(-1),20);assert.equal(widthOf(500),180);assert.equal(widthOf(undefined),160);
 const off=make(false);
 assert.equal(solve({...off,baffleWidth:20},parts).airMean,solve({...off,baffleWidth:180},parts).airMean);
});
