/* Proposals for a build-time experiment. Disabled by default. No SDK, network,
 * showing, tracking or crediting. Evaluate on natural boundaries, never on a tap
 * or frame. Counters are for the current session unless otherwise specified.
 */
'use strict';
const lane=56, grace=120000, quiet=180000, rewardCooldown=600000;
const number=n=>Number.isSafeInteger(n)&&n>=0;
const elapsed=(n,ms)=>n===Infinity||number(n)&&n>=ms;
const clear=(s,ms)=>elapsed(s.sinceAdMs,ms)&&elapsed(s.sinceRefusalMs,quiet);
const known=s=>s&&s.consent===true&&s.available===true&&s.canSave===true&&
  s.busy===false&&s.foreground===true&&s.systemInsets===true;
function mayReserve(w,h){
  // Native safe area, prior to subtracting the lane, in dp. Geometry is
  // specific to the current portrait CSS. Re-test after layout changes.
  if(![w,h].every(Number.isFinite)||w<320||h<=w||h-lane<550)return false;
  return (h-lane-174)*.9>=.94*Math.min(564,w-12);
}
function banner(s,arm='off'){
  // A missing fill never destroys the reserved geometry. Never stack experiments.
  return arm==='fixed'&&!!known(s)&&s.surface==='board'&&s.slotReserved===true&&
    s.firstManualRefill===true&&mayReserve(s.width,s.height)&&clear(s,quiet);
}
function placement(s,arm='off'){
  if(!['turbo','press','break'].includes(arm)||!known(s)||s.bannerVisible!==false||
     !number(s.activeMs)||s.activeMs<grace||!clear(s,quiet)||s.clearState!==true||
     s.foundThisWave!==false||s.nextStage!==false||s.prestige!==false||s.boost!==false||
     !number(s.wave)||!number(s.workshop)||!s.workshop||!number(s.completedSinceOffer)||
     s.completedSinceOffer<10)return null;
  // Automatic refill must not be interrupted or slowed down to surface a CTA.
  const manual=s.surface==='clear'&&s.automatic===false;
  const store=s.surface==='workshop'&&s.openedByPlayer===true&&s.purchased===true;
  if(!manual&&!store)return null;
  if(arm==='break'){
    return manual&&s.explicitRefill===true&&s.workshop>=2&&s.activeMs>=420000&&
      clear(s,420000)&&s.completedSinceAd>=24&&s.sessionBreaks===0?
      {kind:'break',id:'one_refill'}:null;
  }
  // Tested windows are in the first workshop only. Debounce by exposure, not
  // by reward: cancelling does not make an immediate second offer eligible.
  if(s.workshop!==1||s.alreadyOffered!==false||!clear(s,rewardCooldown)||
     !elapsed(s.sinceRefusalMs,rewardCooldown))return null;
  // Here wave means the batch just finished, so the next one is #21–49.
  if(arm==='turbo'&&s.wave>=20&&s.wave<=48)
    return {kind:'optional',id:'shredder_turbo',seconds:150,finishStartedBatch:false};
  if(arm==='press'&&s.wave>=68&&s.wave<=78)
    return {kind:'optional',id:'press_boost',seconds:120,amount:'ordinary-cuts'};
  return null;
}
module.exports=Object.freeze({placement,banner,mayReserve,lane,grace,quiet,rewardCooldown});
