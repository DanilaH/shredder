/* Optional, foreground-only ad policy. Neither the board nor the store controls
   availability. A native confirmed UUID and a saved, eligible request are both
   needed before an effect can be committed. This guards retries, not a hostile
   local runtime: the same checksummed two-slot Vault owns the saved data. */
((root)=>{
  'use strict';
  const TURBO='shredder_turbo', PRESS='press_boost';
  const MIN_TIME=120000, TURBO_MS=150000, SPEED=1.6, COOLDOWN=600000;
  const MAX=315360000000, MAX_RECEIPTS=32;
  const whole=(v,max=MAX)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
  const uuid=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
  const placement=k=>k===TURBO||k===PRESS;
  const windowFor=(k,w)=>k===TURBO?w>=21&&w<=49:k===PRESS&&w>=68&&w<=78;
  const tuning=Object.freeze({speed:SPEED,grip:2,feed:2});
  function valid(s,engine) {
    if(!s||s.version!==1||!whole(s.foreground)||!whole(s.played,s.foreground)||!whole(s.turboUntil,s.foreground+TURBO_MS)||
      !whole(s.cooldownUntil,s.played+COOLDOWN)||typeof s.pressUsed!=='boolean'||
      !Array.isArray(s.handled)||s.handled.length>MAX_RECEIPTS||!s.handled.every(uuid)||
      new Set(s.handled).size!==s.handled.length)return false;
    const wave=engine?.baseWaves+engine?.wave;
    if(s.turboUntil>s.foreground&&(!s.handled.length||
      engine&&Number.isFinite(wave)&&wave<20))return false;
    const i=s.intent;
    return i===null||!!(i&&placement(i.placement)&&whole(i.at,s.played)&&i.at>=MIN_TIME&&
      whole(i.wave,Number.isFinite(wave)?wave:MAX)&&windowFor(i.placement,i.wave)&&
      (i.placement!==PRESS||!s.pressUsed)&&s.cooldownUntil===i.at+COOLDOWN);
  }
  const base=()=>({version:1,foreground:0,played:0,turboUntil:0,cooldownUntil:0,pressUsed:false,handled:[],intent:null});
  const clone=s=>({...s,handled:s.handled.slice(),intent:s.intent&&{...s.intent}});
  function create(saved,engine) {
    let s=valid(saved,engine)?clone(saved):base(), fraction=0, playedFraction=0;
    const left=()=>Math.max(0,s.turboUntil-s.foreground-fraction);
    function tick(dt,playing) {
      if(!Number.isFinite(dt)||dt<=0||s.foreground>=MAX)return;
      dt=Math.min(100,dt);
      const time=dt+fraction, n=Math.floor(time);
      s.foreground=Math.min(MAX,s.foreground+n);fraction=time-n;
      if(playing){
        const p=dt+playedFraction, whole=Math.floor(p);
        s.played=Math.min(s.foreground,s.played+whole);playedFraction=p-whole;
      }
    }
    function speed(dt) {
      if(!(dt>0))return 1;
      return 1+(SPEED-1)*Math.min(1,left()/dt);
    }
    function offer(model) {
      if(!model||model.totalWaves<20||s.played<MIN_TIME||s.cooldownUntil>s.played||
        s.intent||left()||model.boostRemainingMs||model.phase!=='playing')return null;
      if(!s.pressUsed&&windowFor(PRESS,model.lifetimeWave))return PRESS;
      return windowFor(TURBO,model.lifetimeWave)?TURBO:null;
    }
    function begin(k,model,store) {
      if(offer(model)!==k)return false;
      const before=clone(s);
      s.intent={placement:k,at:s.played,wave:model.lifetimeWave};
      s.cooldownUntil=s.played+COOLDOWN;
      if(store())return true;
      s=before;return false;
    }
    function skip(k,model,store) {
      if(offer(model)!==k)return false;
      const before=s.cooldownUntil;
      s.cooldownUntil=s.played+COOLDOWN;
      if(store())return true;
      s.cooldownUntil=before;return false;
    }
    function cancel(k) {
      if(!s.intent||k&&k!==s.intent.placement)return false;
      s.intent=null;return true;
    }
    const has=id=>s.handled.includes(id);
    function capture(id) {
      s.handled.push(id);
      if(s.handled.length>MAX_RECEIPTS)s.handled.shift();
    }
    const matches=(k,model)=>k===s.intent?.placement&&
      windowFor(k,s.intent.wave)&&Number.isSafeInteger(model?.lifetimeWave)&&model.lifetimeWave>=s.intent.wave;
    function claim(receipt,model,store) {
      const {id,placement:k}=receipt||{};
      if(!uuid(id)||!placement(k)||has(id)||!matches(k,model))return false;
      const before=clone(s);
      capture(id);s.intent=null;
      if(k===TURBO)s.turboUntil=s.foreground+TURBO_MS;
      else s.pressUsed=true;
      if(store(k))return true;
      s=before;return false;
    }
    function discard(id,store) {
      if(!uuid(id))return false;
      if(has(id))return true;
      const before=s.handled.slice();capture(id);
      if(store())return true;
      s.handled=before;return false;
    }
    return Object.freeze({tick,speed,offer,begin,skip,cancel,claim,discard,has,matches,
      save:()=>clone(s),get engaged(){return s.played;},get remaining(){return left();},get pending(){return s.intent?.placement||null;}});
  }
  const api=Object.freeze({TURBO,PRESS,MIN_TIME,TURBO_MS,SPEED,COOLDOWN,placement,tuning,valid,create});
  root.AdPolicy=api;
  if(typeof module==='object')module.exports=api;
})(globalThis);
