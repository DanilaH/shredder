'use strict';
const {test}=require('node:test'),A=require('node:assert/strict');
const {placement,banner,mayReserve,lane}=require('./placements.js');
const fresh={
  surface:'clear',clearState:true,activeMs:175000,sinceAdMs:Infinity,sinceRefusalMs:Infinity,
  available:true,consent:true,canSave:true,busy:false,foreground:true,systemInsets:true,bannerVisible:false,
  wave:20,completedSinceOffer:20,completedSinceAd:20,sessionBreaks:0,explicitRefill:false,workshop:1,
  automatic:false,foundThisWave:false,nextStage:false,prestige:false,boost:false,alreadyOffered:false
};
const panel={...fresh,surface:'workshop',openedByPlayer:true,purchased:true,automatic:true};
const big={...panel,wave:68,activeMs:440000};
const gap={...fresh,activeMs:480000,workshop:2,explicitRefill:true,completedSinceAd:24};
const board={...fresh,surface:'board',slotReserved:true,firstManualRefill:true,width:360,height:606};
test('off by default; arm, surface and trigger do not substitute for one another',()=>{
  for(const s of [fresh,panel,big,gap,board]){
    A.equal(placement(s),null);A.equal(banner(s),false);
    A.equal(placement(s,'fixed'),null);A.equal(placement(s,'unknown'),null);
    A.equal(banner(s,'turbo'),false);
  }
  A.equal(placement(fresh,'press'),null);A.equal(placement(gap,'turbo'),null);
  A.equal(placement({...fresh,surface:'return'},'turbo'),null);
});
test('early option at a real break or an intentional purchase, never on auto/refusal/album',()=>{
  for(const s of [fresh,panel]){
    A.deepEqual(placement(s,'turbo'),{kind:'optional',id:'shredder_turbo',seconds:150,finishStartedBatch:false});
    for(const patch of [{wave:19},{wave:49},{sinceRefusalMs:599999},{sinceAdMs:599999},{workshop:2},{activeMs:119999},{foundThisWave:true},{nextStage:true},
      {boost:true},{prestige:true},{clearState:false},{alreadyOffered:true},{surface:'album'},{completedSinceOffer:9}])
      A.equal(placement({...s,...patch},'turbo'),null);
  }
  A.equal(placement({...fresh,wave:48,sinceAdMs:600000},'turbo').id,'shredder_turbo');
  A.equal(placement({...fresh,automatic:true},'turbo'),null);
  A.equal(placement({...panel,openedByPlayer:false},'turbo'),null);
  A.equal(placement({...panel,purchased:false},'turbo'),null);
});
test('late trial is a different arm; never advertise the already-earned reserve',()=>{
  A.equal(placement(big,'press').id,'press_boost');
  A.equal(placement({...big,automatic:false,surface:'clear'},'press').seconds,120);
  for(const patch of [{wave:67},{wave:79},{workshop:2},{alreadyOffered:true},{surface:'return'}])
    A.equal(placement({...big,...patch},'press'),null);
});
test('no interstitial in reward arms, and conservative optional break test is capped',()=>{
  A.equal(placement(gap,'break').id,'one_refill');
  for(const patch of [{workshop:1},{explicitRefill:false},{completedSinceAd:23},{sessionBreaks:1},
      {sinceAdMs:419999},{activeMs:419999},{automatic:true},{surface:'workshop'}])
    A.equal(placement({...gap,...patch},'break'),null);
});
test('reject missing safety fields, overlay, recovery, refusal or revoked consent',()=>{
  for(const [s,arm] of [[fresh,'turbo'],[big,'press'],[gap,'break']]){
    for(const patch of [{bannerVisible:true},{sinceRefusalMs:179999},{sinceAdMs:0},{consent:false},
       {canSave:false},{systemInsets:false},{busy:true},{foreground:false},{available:false}])
      A.equal(placement({...s,...patch},arm),null);
    for(const key of ['sinceAdMs','sinceRefusalMs','consent','available','activeMs','wave','workshop','foundThisWave','boost'])
      A.equal(placement({...s,[key]:undefined},arm),null);
  }
});
test('fixed placement uses native system bars once and reserves a full 550dp play area',()=>{
  A.equal(lane,56);A.equal(mayReserve(320,606),true);A.equal(mayReserve(320,605),false);
  for(const size of [[319,800],[360,584],[412,606],[600,670],[720,360],[NaN,900]])
    A.equal(mayReserve(...size),false);
  A.ok(banner(board,'fixed'));
  for(const patch of [{firstManualRefill:false},{surface:'journal'},{height:584},{slotReserved:false},
      {foreground:false},{systemInsets:false},{busy:true},{canSave:false},{consent:false},{sinceAdMs:179999},{sinceRefusalMs:50}])
    A.equal(banner({...board,...patch},'fixed'),false);
});
