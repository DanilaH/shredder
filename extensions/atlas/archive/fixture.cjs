'use strict';
// Invented software-test records. These are not Russian money or collector issues.
const cards=Array.from({length:24},(_,i)=>Object.freeze({
  id:'test-'+(i+1),name:'Учебная запись '+(i+1),kind:i<12?'coin':'paper',
  denominationRub:1,year:2000,synthetic:true
}));
const testsOnly=Object.freeze({id:'archive-test-only-r1',format:1,unlock:80,period:2,
  chapters:[
  {id:'sample-objects-a',title:'Учебная серия А',cards:cards.slice(0,12).map(x=>x.id)},
  {id:'sample-objects-b',title:'Учебная серия Б',cards:cards.slice(12).map(x=>x.id)}
  ]});
module.exports={spec:testsOnly,approved:()=>id=>cards.find(x=>x.id===id)||null,
  approve:r=>r.synthetic===true};

