'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict');
const sim=require('./model.js');
const seed=i=>Math.imul(i+1,2654435761)>>>0;
const med=xs=>xs.slice().sort((a,b)=>a-b)[Math.floor((xs.length-1)*.5)];
function run(p,i,n){
  const r=sim.run(p,seed(i),{mode:'physical',seconds:n});
  A.ok(r.started&&r.done&&r.firstPrestige&&r.hundred&&r.firstPrestigeGestures&&r.thousand);
  return r;
}
function bench(count=60) {
  const lines=[['strategy','seconds','runPairs','startP50','atWaveP50','purchaseRuns','manualRefillRuns','burstP50','grossP50','netP10','netP50','netP90','wins','gesturesSavedP50','hundredP50','thousandP50','prestigeP50','pilesP50']];
  for(const p of ['normal','quick','manual','auto']){
    const before=Array.from({length:count},(_,i)=>run(p,i,0));
    for(const n of [90,120,135,150]){
      const snapshots=before.map((a,i)=>{
        const b=run(p,i,n);A.equal(b.started,a.started);A.equal(b.rare,a.rare);
        const dt=a.firstPrestige-b.firstPrestige;
        return {...b,delta:dt,gestures:a.firstPrestigeGestures-b.firstPrestigeGestures,burst:b.done-b.startTime-30};
      });
      const m=k=>med(snapshots.map(x=>x[k]));
      const sum=k=>snapshots.reduce((n,x)=>n+x[k],0);
      const delta=snapshots.map(x=>x.delta).sort((x,y)=>x-y);
      lines.push([p,n,count,m('startTime'),m('started'),sum('shop'),sum('manual'),m('burst'),
        m('delta')+30,delta[Math.floor((count-1)*.1)],m('delta'),delta[Math.floor((count-1)*.9)],
        delta.filter(d=>d>0).length,m('gestures'),m('hundred'),m('thousand'),m('firstPrestige'),m('batches')]);
    }
  }
  return lines.map(line=>line.join(',')).join('\n')+'\n';
}
if(require.main===module){
  const csv=bench();process.stdout.write(csv);
  const dst=path.resolve(__dirname,'turbo-timed-2.csv');
  if(process.argv.includes('--write'))fs.writeFileSync(dst,csv);
  if(process.argv.includes('--verify'))A.equal(csv,fs.readFileSync(dst,'utf8'));
}
