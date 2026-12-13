'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict');
const sim=require('./model.js');
const seed=i=>Math.imul(i+1,2654435761)>>>0;
const median=list=>list.slice().sort((a,b)=>a-b)[Math.floor((list.length-1)*.5)];
function run(policy,i,wave,away,ad) {
  const r=sim.run(policy,seed(i),{wave,away,ad});
  A.ok(r.firstPrestige&&r.testSecond);
  return r;
}
function bench(size=60){
  const data=[['play','atWave','awayMinutes','runs','wallP50','activeP50','manualClearRuns','purchaseRuns','baseReserveP50','reserveInLastBatchesP50','grossSavingP50','netSavingP50','netWins']];
  const check=(policy,wave,away=0)=>{
    const pairs=[];
    for(let i=0;i<size;i++){
      const a=run(policy,i,wave,away,false),b=run(policy,i,wave,away,true);
      if(away)A.ok(a.reserve&&b.reserve===a.reserve);
      const delta=a.firstPrestige-b.firstPrestige;
      pairs.push({...a,delta});
    }
    const med=k=>median(pairs.map(x=>x[k]));
    const count=k=>pairs.reduce((n,x)=>n+x[k],0);
    data.push([policy,wave,away,size,med('testSecond'),med('activeAtTest'),count('noAuto'),count('shopAtTest'),
      med('reserve')??'',Number.isFinite(med('batches'))?med('batches').toFixed(2):'',med('delta')+30,med('delta'),
      pairs.filter(x=>x.delta>0).length]);
  };
  for(const wave of [20,40,50,60,68,73,78,84,90,98])check('normal',wave);
  for(const p of ['quick','auto','manual'])check(p,68);
  for(const w of [20,68,84])for(const n of [5,60,180,240])check('normal',w,n);
  for(const p of ['auto','quick'])check(p,68,240);
  return data.map(line=>line.join(',')).join('\n')+'\n';
}
if(require.main===module){
  const csv=bench();process.stdout.write(csv);
  const dst=path.resolve(__dirname,'adbench.csv');
  if(process.argv.includes('--write'))fs.writeFileSync(dst,csv);
  if(process.argv.includes('--verify'))A.equal(csv,fs.readFileSync(dst,'utf8'));
}
