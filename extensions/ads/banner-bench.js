'use strict';
const fs=require('node:fs'),path=require('node:path');
const A=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const {root,web}=require('./project');
const {chromium}=require(require.resolve('playwright',{paths:[root]}));
const {mayReserve,lane}=require('./placements');
const screens=[
 [320,568,56],[320,568,0],[320,612,56],[320,662,56],
 [360,592,56],[360,606,56],[360,640,56],[360,640,0],[360,662,56],
 [360,720,56],[384,684,56],[393,852,71],[412,660,56],
 [412,720,56],[412,915,72],[600,960,64],[720,400,56]
];
async function test(){
 const html=path.resolve(process.env.TEST_HTML||path.join(web,'index.html'));
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,headless:true});
 const data=[['w','h','insets','hSafe','webIfReserved','currentEligibility','candidateEligibility','boardW','boardIfReserved','areaLossPct','bottomGutter','smallestButton','overflow']];
 const errors=[];
 try {
   const page=await browser.newPage({viewport:{width:360,height:640},hasTouch:true,isMobile:true,offline:true,deviceScaleFactor:1,locale:'ru-RU'});
   page.on('pageerror',e=>errors.push(e.message));
   page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
   await page.goto(pathToFileURL(html).href);await page.waitForFunction(()=>document.getElementById('stage').textContent==='Копейки');
   await page.evaluate(()=>document.fonts.ready);
   async function measure(width,height) {
     await page.setViewportSize({width,height});
     return page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
       const $=x=>document.getElementById(x);
       // Force the most crowded real navigation for one synchronous read only.
       const boost=$('boostBtn'),hide=boost.hidden,label=$('boostText').textContent;
       boost.hidden=false;$('boostText').textContent='×2 Видео';
       const r=x=>x.getBoundingClientRect();
       const buttons=Array.from(document.querySelectorAll('#game nav button, #shelfBtn, #settingsBtn'));
       const boxes=buttons.map(r);
       const result={board:r($('board')).width,gutter:innerHeight-Math.max(...boxes.map(b=>b.bottom))+6,
         min:Math.min(...boxes.map(b=>Math.min(b.width,b.height))),
         overflow:Number(buttons.some(x=>x.scrollWidth>x.clientWidth+2||x.scrollHeight>x.clientHeight+3)||
            boxes.some(b=>b.left<-.1||b.right>innerWidth+.1||b.top<-.1||b.bottom>innerHeight+.1))};
       boost.hidden=hide;$('boostText').textContent=label;
       resolve(result);
     }))));
   }
   for(const [w,h,bars] of screens) {
     const safe=h-bars,web=safe-lane;
     const normal=await measure(w,safe),withAd=await measure(w,web);
     const current=safe>=536&&w>=320,candidate=mayReserve(w,safe);
     const loss=100*(1-(withAd.board/normal.board)**2);
     data.push([w,h,bars,safe,web,+current,+candidate,normal.board.toFixed(1),withAd.board.toFixed(1),
       loss.toFixed(1),withAd.gutter.toFixed(1),withAd.min.toFixed(1),withAd.overflow]);
     if(candidate){
       A.ok(withAd.gutter>=15&&withAd.min>=47.9,'small controls or gutter '+w+'x'+h);
       A.ok(loss<=12&&!withAd.overflow,'board clipping '+w+'x'+h);
     }
   }
   A.deepEqual(errors,[]);
 }finally{await browser.close();}
 const csv=data.map(line=>line.join(',')).join('\n')+'\n';process.stdout.write(csv);
 const dst=path.join(__dirname,'banner-bench.csv');
 if(process.argv.includes('--write'))fs.writeFileSync(dst,csv);
 if(process.argv.includes('--verify'))A.equal(csv,fs.readFileSync(dst,'utf8'));
}
test().catch(e=>{console.error(e);process.exitCode=1;});
