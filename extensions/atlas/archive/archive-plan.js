/* Optional archive: independent immutable issuances, no economy or ad imports. */
((root)=>{
'use strict';
const VERSION=1,MAX_WAVE=1000000000,MAX_CARDS=3000,MAX_SHELVES=1000;
const asInt=(n,lo,hi)=>Number.isSafeInteger(n)&&n>=lo&&n<=hi;
const validId=s=>typeof s==='string'&&/^[a-z][a-z0-9-]{1,63}$/.test(s);
const HEX='0123456789abcdef';
const hexOf=n=>HEX[n];
const each=(obj,k,what)=>{if(!(Array.isArray(obj)&&obj.length<=k))throw new Error('Invalid '+what);};
function plan(spec,excluded=[]){
  if(!spec||!validId(spec.id))throw new Error('Invalid archive revision');
  const unlock=spec.unlock??80, period=spec.period??2;
  if(!asInt(unlock,1,MAX_WAVE)||!asInt(period,1,99))throw new Error('Invalid archive gates');
  each(spec.chapters,MAX_SHELVES,'archive chapters');
  // Ordered position is permanent in this manifest. A later edition appends or
  // carries an old manifest for migration; cannot silently reuse the revision.
  const indices=new Map(),rows=new Map(),ids=[],groups=[];
  const protectedIds=new Set(excluded);
  for(const [pos,part] of spec.chapters.entries()){
    if(!part||!validId(part.id)||indices.has(part.id))throw new Error('Invalid chapter key');
    each(part.cards,32,'chapter cards');
    if(!part.cards.length)throw new Error('Empty archive chapter');
    const start=ids.length;
    for(const [slot,id] of part.cards.entries()){
      if(!validId(id)||rows.has(id)||protectedIds.has(id))throw new Error('Non-unique archive card');
      rows.set(id,Object.freeze({pos,slot,index:ids.length}));ids.push(id);
    }
    groups.push(Object.freeze({id:part.id,start,cards:Object.freeze(part.cards.slice())}));indices.set(part.id,pos);
  }
  if(!ids.length||ids.length>MAX_CARDS)throw new Error('Wrong total archives');
  const key=spec.id, hexLen=Math.ceil(ids.length/4), emptyBits='0'.repeat(hexLen);
  if(spec.format!==undefined&&spec.format!==VERSION)throw new Error('Unsupported plan format');
  const fresh=wave=>{
    if(!asInt(wave,1,MAX_WAVE))throw new Error('Invalid live wave');
    const anchorWave=Math.max(unlock,wave);
    return {version:VERSION,manifest:key,anchorWave,lastCompleted:anchorWave,spent:0,
      cursors:groups.map(()=>0),claimedBits:emptyBits};
  };
  const credit=x=>Math.floor((x.lastCompleted-x.anchorWave)/period);
  const bitsOn=(hex,i)=>(parseInt(hex[i>>2],16)&(1<<(i&3)))!==0;
  const cap=n=>n<60?3:n<240?5:8;
  const upper=spent=>spent<=20?spent*3:spent<=56?60+(spent-20)*5:240+(spent-56)*8;
  function valid(s,completed){
    if(!s||s.version!==VERSION||s.manifest!==key||!asInt(s.anchorWave,unlock,MAX_WAVE)||
       !asInt(s.lastCompleted,s.anchorWave,MAX_WAVE)||
       !asInt(s.spent,0,Math.min(ids.length,credit(s)))||!Array.isArray(s.cursors)||s.cursors.length!==groups.length||
       !s.cursors.every((n,i)=>asInt(n,0,groups[i].cards.length))||
       typeof s.claimedBits!=='string'||s.claimedBits.length!==hexLen||!/^[0-9a-f]+$/.test(s.claimedBits))return false;
    if(completed!==undefined&&(!asInt(completed,0,MAX_WAVE)||s.lastCompleted!==Math.max(s.anchorWave,completed)))return false;
    if(hexLen*4!==ids.length&&parseInt(s.claimedBits[hexLen-1],16)>=(1<<(ids.length%4)))return false;
    let found=0;
    for(let i=0;i<groups.length;i++){
      const {start,cards}=groups[i], count=s.cursors[i];
      found+=count;
      for(let j=count;j<cards.length;j++)if(bitsOn(s.claimedBits,start+j))return false;
    }
    // A last small order remains spendable, but even the fastest packing
    // cannot produce more than this from a particular number of stamps.
    return found>=s.spent&&found<=upper(s.spent);
  }
  function create({existing=null,liveWave=1}={}){
    const copy=s=>({...s,cursors:s.cursors.slice()});
    if(existing&&!valid(existing))throw new Error('Refusing invalid archive save');
    let s=existing?copy(existing):fresh(liveWave),count=0,claimed=0;
    const bit=new Uint8Array(hexLen);
    function recalc(){
      bit.forEach((_,i)=>{bit[i]=parseInt(s.claimedBits[i],16);});
      count=s.cursors.reduce((a,b)=>a+b,0);claimed=0;
      for(const value of bit)for(let x=value;x;x>>=1)claimed+=x&1;
    }
    recalc();
    const isTaken=i=>(bit[i>>2]&(1<<(i&3)))!==0;
    const credits=()=>credit(s)-s.spent;
    const belongs=id=>rows.has(id);
    function status(id){
      const row=rows.get(id);
      return !row?null:row.slot>=s.cursors[row.pos]?'unissued':isTaken(row.index)?'owned':'pending';
    }
    function complete(wave){
      if(!asInt(wave,s.lastCompleted+1,s.lastCompleted+1)||wave>MAX_WAVE)return false;
      const prior=credits();s.lastCompleted=wave;return credits()>prior&&count<ids.length;
    }
    function quote(primary,extra=null){
      if(extra===primary)extra=null;
      const capacity=cap(count),codes=[],revs=[],a=indices.get(primary),b=indices.get(extra);
      if(a===undefined||s.cursors[a]===groups[a].cards.length||(extra!==null&&b===undefined))return null;
      for(const pos of [a,b]){
        if(pos===undefined||codes.length>=capacity)continue;
        const group=groups[pos], start=s.cursors[pos], end=Math.min(start+capacity-codes.length,group.cards.length);
        if(end===start)continue;
        codes.push(...group.cards.slice(start,end));
        revs.push(Object.freeze({id:group.id,pos,start,end,count:end-start}));
      }
      return Object.freeze({v:key,serial:s.spent,primary,extra,cap:capacity,
        ids:Object.freeze(codes),chapters:Object.freeze(revs),affordable:credits()>0});
    }
    function receive(proposed){
      if(!proposed||proposed.v!==key||proposed.serial!==s.spent||credits()<=0)return null;
      const now=quote(proposed.primary,proposed.extra);
      if(!now?.affordable||!Array.isArray(proposed.ids)||proposed.ids.length!==now.ids.length||
         !now.ids.every((id,i)=>proposed.ids[i]===id))return null;
      for(const ch of now.chapters)s.cursors[ch.pos]=ch.end;
      s.spent++;count+=now.ids.length;
      return now.ids.slice();
    }
    function take(selected){
      if(!Array.isArray(selected)||selected.length>MAX_CARDS)return 0;
      let n=0;
      for(const id of selected)if(status(id)==='pending'){
        const i=rows.get(id).index;
        bit[i>>2]|=1<<(i&3);n++;
      }
      if(n){
        s.claimedBits=Array.from(bit,hexOf).join('');
        claimed+=n;
      }
      return n;
    }
    function pending(limit=32){
      const out=[];
      if(count===claimed)return out;
      for(let i=0;i<groups.length;i++){
        const {start,cards}=groups[i],end=s.cursors[i];
        for(let j=0;j<end;j++)if(!isTaken(start+j)){
          out.push(cards[j]);if(out.length>=limit)return out;
        }
      }
      return out;
    }
    function progress(id){
      const pos=indices.get(id);
      if(pos===undefined)return null;
      const group=groups[pos],found=s.cursors[pos];
      let taken=0;
      for(let i=0;i<found;i++)taken+=Number(isTaken(group.start+i));
      return {id,total:group.cards.length,found,claimed:taken};
    }
    function snapshot(){
      const viewed=pending(MAX_CARDS),owned=[];
      for(let i=0;i<groups.length;i++){
        const {start,cards}=groups[i];
        for(let j=0;j<s.cursors[i];j++)if(isTaken(start+j))owned.push(cards[j]);
      }
      return {activeIds:ids,found:viewed,claimed:owned,summary:summary()};
    }
    function summary(){
      return {anchorWave:s.anchorWave,completed:s.lastCompleted,stamps:credits(),spent:s.spent,
        found:count,claimed,pending:count-claimed,total:ids.length,cap:cap(count),
        nextStampWave:s.anchorWave+(credit(s)+1)*period};
    }
    return Object.freeze({complete,quote,receive,take,pending,summary,progress,snapshot,status,belongs,
      bitsLength:hexLen,save:()=>copy(s),restore:x=>{if(!valid(x))return false;s=copy(x);recalc();return true;}});
  }
  return Object.freeze({version:VERSION,id:key,unlock,period,valid,create,ids:Object.freeze(ids),groups:Object.freeze(groups)});
}
const api=Object.freeze({plan,version:VERSION,maxCards:MAX_CARDS});
root.ArchivePlan=api;if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);
