'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const {root,web}=require('./project.js');
const settings={...process.env,SHREDDER_ROOT:root};
for(const key of ['TEST_HTML','CHROME_BIN'])if(settings[key])settings[key]=path.resolve(settings[key]);
const mode=process.argv[2]||'--core';
if(process.argv.length>3||!['--core','--all','--smoke','--geometry','--runtime'].includes(mode))
  throw Error('Usage: node verify.js [--core|--smoke|--all|--geometry|--runtime]');
function run(args,arm='paired',fps=60){
  const result=cp.spawnSync(process.execPath,args,{
    cwd:__dirname,encoding:'utf8',env:{...settings,TURBO_ARM:arm,TEST_FPS:String(fps)}
  });
  if(result.error)throw result.error;
  if(result.status!==0) {
    process.stderr.write(result.stdout+result.stderr);
    process.exit(result.status||1);
  }
  console.log('PASS '+args.join(' ')+(args[0]==='turbo-integrated.js'?' · '+arm+' @ '+fps+' fps':''));
}
const compare=(arm,fps)=>run(['turbo-integrated.js','--verify'],arm,fps);
run(['--test','placements.test.js']);
if(mode==='--core'||mode==='--all'){
  run(['adbench.js','--verify']);
  run(['turbo-bench.js','--verify']);
  compare('paired',60);
  compare('transport',60);
}
if(mode==='--all')for(const hz of [30,90])compare('paired',hz);
if(mode==='--runtime'||mode==='--all'){
  if(!fs.existsSync(path.join(web,'ad-policy.js'))){
    if(mode==='--runtime')throw Error('This checkout has no web/ad-policy.js; no runtime pass.');
    console.log('SKIP ad-policy runtime: module not present in this checkout.');
  }else{
    compare('runtime',60);compare('runtime-motion',60);
    if(mode==='--all')for(const hz of [30,90])compare('runtime',hz);
  }
}
if(mode==='--geometry'||mode==='--all')run(['banner-bench.js','--verify']);
