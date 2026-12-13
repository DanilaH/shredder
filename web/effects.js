/* The bench is only a projection. Particles and screen coordinates never alter a save. */
(function (root) {
  'use strict';
  const ink='#291d27',mint='#59ce9e',yellow='#ffbf40',cream='#ffedbf';
  const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)), lerp=(x,y,t)=>x+(y-x)*t;
  const particles=['#fece55','#fff7be','#d98843','#f4ac44'];
  const confetti=['#ffefb2','#ef6f50','#76ddbf','#c79cde','#a7b8ee','#ffc553'];
  const shades={500:'#92d5ac',1000:'#c7be78',5000:'#93cbde',10000:'#db9479',
    50000:'#ca9cdb',100000:'#75cbbd',500000:'#f59467'};
  function compact(kop) {
    if(kop<100000000)return Economy.money(kop);
    const n=kop/100,unit=n>=1e12?1e12:n>=1e9?1e9:1e6;
    const x=Math.floor(n/unit*100)/100;
    return String(x).replace('.',',')+(unit===1e12?' трлн':unit===1e9?' млрд':' млн')+' ₽';
  }
  function star(c,x,y,r,col) {
    c.fillStyle=col;x=Math.round(x);y=Math.round(y);r=Math.ceil(r);
    c.fillRect(x-r,y-1,r*2,2);c.fillRect(x-1,y-r,2,r*2);
    c.fillRect(x-2,y-2,4,4);
  }
  function label(c,text,x,y,sz,color,maxW) {
    c.font='900 '+sz+'px "Courier New",monospace';
    c.textAlign='center';c.textBaseline='middle';
    c.strokeStyle=ink;c.lineJoin='round';c.lineWidth=4;
    c.strokeText(text,x,y,maxW);c.fillStyle=color;c.fillText(text,x,y,maxW);
  }
  function ticket(c,amount,x,y,age,grouped,reduced) {
    // The winnings are a small paper tag punched out with this cut, not a
    // generic label. A separate '+' stamp leaves the number and units readable.
    const text=Economy.money(amount), font=text.length>15?15:17;
    c.save();
    c.font='800 '+font+'px "Kassa Metal", monospace';
    c.textAlign='left';c.textBaseline='middle';
    const tw=Math.ceil(c.measureText(text).width),w=tw+34,half=w/2;
    c.translate(Math.round(clamp(x,half+4,356-half)),Math.round(y));
    if(!reduced&&age<125){
      const inflate=1+.11*Math.sin(Math.PI*clamp(age/125));
      c.scale(inflate,inflate);
    }
    function slip(color,bottom){
      c.fillStyle=color;c.beginPath();
      c.moveTo(-half+4,-13+bottom);c.lineTo(half-4,-13+bottom);
      c.lineTo(half,-9+bottom);c.lineTo(half,9+bottom);
      c.lineTo(half-4,13+bottom);c.lineTo(-half+4,13+bottom);
      c.lineTo(-half,9+bottom);c.lineTo(-half,-9+bottom);c.closePath();c.fill();
    }
    slip('#291d27',3);slip(grouped?'#ffe083':'#fff0bf',0);
    c.fillStyle='#bb8649';c.fillRect(-half+5,10,w-10,1);
    c.fillStyle='#286247';c.fillRect(-half+6,-7,16,14);
    c.fillStyle='#86d899';c.fillRect(-half+6,-8,16,1);
    c.fillStyle='#fff4c7';c.fillRect(-half+10,-1,8,2);c.fillRect(-half+13,-4,2,8);
    c.fillStyle='#214d3d';c.fillText(text,-half+27,1);
    c.restore();
  }
  function create(canvas,shelf,machine,album,settings,onLand) {
    const c=canvas.getContext('2d',{alpha:false}),shelfRect=()=>shelf.getBoundingClientRect();
    const dust=[], wallet=root.document?.getElementById('wallet');
    let receiptTag=null, walletPulse=null, lastWalletPulse=-Infinity;
    let flight=null,lastHit=-2000,drive=0,smoothTime=0,lastAction=0;
    let nextSpark=-1,impactDirty=false;
    function resize() {
      const dpr=clamp(root.devicePixelRatio||1,1,2.5);
      const scale=Math.max(1,Math.min(3,Math.round(10*dpr*canvas.clientWidth/360)/10));
      canvas.width=Math.round(360*scale);canvas.height=Math.round(400*scale);
      c.setTransform(canvas.width/360,0,0,canvas.height/400,0,0);
      c.imageSmoothingEnabled=false;
      if(flight)finishFlight();
    }
    function finishFlight() {
      if(!flight)return;
      flight.art.remove();
      flight=null;
      onLand?.();
    }
    function fly(x,entry) {
      if(settings.reduced||!entry)return;
      finishFlight();
      const art=document.createElement('canvas'),r=canvas.getBoundingClientRect(),s=shelfRect();
      art.className='trayFlight';art.width=160;art.height=160;art.setAttribute('aria-hidden','true');
      art.style.cssText='position:fixed;top:0;left:0;width:80px;height:80px;pointer-events:none;z-index:5;image-rendering:pixelated';
      const cx=art.getContext('2d');
      for(let i=0;i<9;i++){
        const a=i*Math.PI*2/9;
        star(cx,80+61*Math.cos(a),80+61*Math.sin(a),i%2===0?9:6,i%2===0?cream:yellow);
      }
      const size=entry.kind==='coin'?91:144;
      if(!Collection.draw(cx,entry,80,80,size,true)) globalThis.CatalogRuntime?.draw(cx,entry,80,80,size);
      flight={art,id:entry.id,at:machine.time,sx:r.left+x*r.width/360,sy:r.top+r.height*0.835,
        tx:s.left+s.width/2,ty:s.top+s.height*.45,arc:Math.min(136,r.height*.265),
        landing:Math.min(1.6,s.width/146)};
      document.body.appendChild(art);projectFlight();
    }
    function projectFlight() {
      if(!flight)return;
      const {art,at,sx,sy,tx,ty,arc,landing}=flight;
      const p=clamp((machine.time-at)/680),t=p*p*(3-2*p);
      if(settings.reduced||p===1){finishFlight();return;}
      // The first few frames climb directly from the real cut position; the
      // fast downhill half arrives over the centre of the existing pile.
      const lift=4*p*(1-p);
      const x=lerp(sx,tx,t), y=lerp(sy,ty,p)-lift*arc;
      art.style.transform='translate('+(x-40)+'px,'+(y-40)+'px) rotate('+(36*(1-t)-35*lift)+'deg) scale('+
        (lerp(.32,landing,t)+.55*lift)+')';
    }
    function spray(x,y,count,colors,style) {
      if(settings.reduced)return;
      for(let k=0;k<count;k++) {
        const a=Math.random()*2.3+.43, v=(style==='party'?100:70)+Math.random()*(style==='party'?180:150);
        dust.push({at:machine.time,x,y,vx:v*Math.cos(a),vy:-v*Math.sin(a),
          max:(style==='party'?.8:.42)+Math.random()*.22,rot:Math.random()*16-8,
          color:colors[k%colors.length],style});
      }
      if(dust.length>124)dust.splice(0,dust.length-124);
    }
    function hit(event) {
      const {item,exhibit,kopecks}=event,t=machine.time;
      const x=item.route.targetX;
      lastAction=t;lastHit=t;impactDirty=true;
      drive=1;
      if(event.rare){
        fly(x,exhibit);
        spray(x,326,17,[mint,cream,yellow],'star');
      }else{
        if(item.kind==='coin')spray(x,331,9,particles,'spark');
        else spray(x,329,14,[shades[item.kopecks]||mint,cream,'#f6dfa8'],'paper');
        // One active paper tag: a volley totals actual cuts as they occur.
        // The ledger still pays synchronously; never animate a second balance.
        if(kopecks>0) {
          if(receiptTag&&t-receiptTag.last<220&&t-receiptTag.began<1050) {
            receiptTag.amount+=kopecks;receiptTag.last=t;receiptTag.count++;
            receiptTag.x=lerp(receiptTag.x,x,.31);
          } else receiptTag={amount:kopecks,x,began:t,last:t,count:1};
          if(!settings.reduced&&wallet?.animate&&t-lastWalletPulse>=170) {
            lastWalletPulse=t;
            walletPulse?.cancel();
            walletPulse=wallet.animate([
              {color:'#fff3af',textShadow:'0 2px #585134,0 0 12px #ffd86e9c'},
              {color:'#9affbc',textShadow:'0 2px #185046'}
            ],{duration:270,easing:'ease-out'});
          }
        }
      }
      if(event.cleared) {
        spray(55,216,14,confetti,'party');spray(218,216,14,confetti,'party');
      }
    }
    function museumExit(exhibit) {
      const x=245;lastHit=lastAction=machine.time;impactDirty=true;
      if(!settings.reduced){
        fly(x,exhibit);spray(x,329,17,[mint,cream,yellow],'star');
      }
    }
    function noteAction() {lastAction=machine.time;}
    function reset() {finishFlight();dust.length=0;receiptTag=null;walletPulse?.cancel();noteAction();}
    function drawReceiptTag(t) {
      const b=receiptTag;
      if(!b)return;
      const age=t-b.began, idle=t-b.last;
      if(idle>=550){receiptTag=null;return;}
      c.save();
      c.globalAlpha=settings.reduced?1:clamp((550-idle)/160);
      const y=settings.reduced?298:318-52*(1-Math.exp(-age/185));
      ticket(c,b.amount,b.x,y,age,b.count>1,settings.reduced);
      c.restore();
    }
    function drawEffects(t) {
      if(settings.reduced){dust.length=0;finishFlight();walletPulse?.cancel();drawReceiptTag(t);return;}
      for(let n=dust.length-1;n>=0;n--) {
        const p=dust[n],age=(t-p.at)/1000;
        if(age>p.max){dust.splice(n,1);continue;}
        c.save();c.globalAlpha=clamp((p.max-age)*5);
        c.translate(Math.round(p.x+p.vx*age),Math.round(p.y+p.vy*age+age*age*235));
        if(p.style==='star')star(c,0,0,4,p.color);
        else {
          c.rotate(p.rot*age);
          c.fillStyle=ink;c.fillRect(-2,-1,4,p.style==='paper'?12:5);
          c.fillStyle=p.color;c.fillRect(-1,0,3,p.style==='paper'?10:4);
        }
        c.restore();
      }
      drawReceiptTag(t);
      projectFlight();
    }
    function receipt(s,p) {
      // Maker's receipt: punched paper, hand inked stamp, no overlay on the next action.
      c.save();
      const y=settings.reduced?112:112-Math.pow(1-p,3)*26;
      c.translate(134,y);c.rotate(-.04);
      c.globalAlpha=settings.reduced?1:clamp(p*3);
      c.fillStyle='#1e3b3b';c.fillRect(-91,-40,188,89);
      c.fillStyle=ink;c.fillRect(-94,-45,188,90);
      c.fillStyle=cream;c.fillRect(-91,-42,182,84);
      c.fillStyle='#e0ac72';c.fillRect(-89,37,178,4);
      for(let x=-83;x<=83;x+=10){
        c.fillStyle='#4e352f';c.fillRect(x,-41,5,4);c.fillRect(x,36,5,4);
      }
      c.textAlign='center';c.textBaseline='middle';
      c.font='bold 14px monospace';c.fillStyle='#26634f';
      c.fillText('ПАРТИЯ '+s.wave+' СДАНА',0,-21,172);
      c.fillStyle='#9b704e';for(let x=-81;x<=81;x+=7)c.fillRect(x,-9,4,1);
      c.font='bold 23px monospace';c.fillStyle=ink;c.fillText('+'+compact(s.batchKopecks||0),0,13,166);
      c.restore();
    }
    function drawItem(item,rare,t) {
      const a=machine.pose(item,settings.reduced);
      const x=a.x,y=a.y,held=a.held;
      if(item.rare&&rare) {
        const pulse=settings.reduced?0:Math.sin(t*.005);
        const r=(item.kind==='coin'?24:38)*a.size;
        c.save();c.translate(x,y);c.rotate(a.angle);
        c.lineWidth=2;c.strokeStyle=yellow;c.beginPath();
        if(item.kind==='coin')c.arc(0,0,r+1+pulse,0,Math.PI*2);
        else c.rect(-r-3,-r*.55-3,r*2+6,r*1.1+6);
        c.stroke();
        Collection.draw(c,rare,0,0,r*2-3,true);
        star(c,r*.78,-r*.71,5+Math.round(pulse),cream);
        star(c,-r*.9,r*.4,3,yellow);
        c.restore();
      }else{
        const negative=item.kind==='coin'&&[500,1000].includes(item.kopecks);
        Art.money(c,negative?-item.kopecks:item.kopecks,x,y,a.angle,a.size,!!held,item.stack);
      }
      if(settings.contrast&&!held&&!item.route) {
        c.save();c.fillStyle=ink;
        const value=item.rare&&rare?rare.face:Economy.money(item.kopecks).replace(' ₽','₽')+(item.stack>1?' ×'+item.stack:'');
        c.font='bold 10px sans-serif';c.textAlign='center';
        const width=Math.ceil(c.measureText(value).width)+6;
        c.fillRect(Math.round(x-width/2),y+11,width,14);
        c.fillStyle=cream;c.fillText(value,x,y+22);c.restore();
      }
      if(held&&machine.held.group[0]===item&&machine.held.group.length>1) {
        label(c,'×'+machine.held.group.length,x+23,y-23,15,yellow,48);
      }
    }
    // The machine removes the item BEFORE the cut callback. An empty queue
    // does not mean that the impact, its moving label or its sparks are done.
    // Reduced motion also needs one immediate paint, not the idle 180 ms tick.
    function animating() {
      return impactDirty || (!settings.reduced && (flight!==null || dust.length>0 ||
        receiptTag!==null || machine.time-lastHit<82 || drive>.01));
    }
    // Keep touch destinations discoverable without framing the whole screen in yellow.
    function targetMark(x,y,w,h,ready) {
      const k=ready?9:6;
      c.lineWidth=ready?2:1;
      c.strokeStyle=ready?'#bdedb7':'#d9b484';
      c.beginPath();
      c.moveTo(x,y+k);c.lineTo(x,y);c.lineTo(x+k,y);
      c.moveTo(x+w-k,y);c.lineTo(x+w,y);c.lineTo(x+w,y+k);
      c.moveTo(x+w,y+h-k);c.lineTo(x+w,y+h);c.lineTo(x+w-k,y+h);
      c.moveTo(x+k,y+h);c.lineTo(x,y+h);c.lineTo(x,y+h-k);
      c.stroke();
    }
    function frame(dt=0,transportSpeed=1) {
      impactDirty=false;
      const t=machine.time, s=machine.state,held=machine.held;
      const clear=machine.lastClear==null?0:clamp((t-machine.lastClear)/280);
      const reduced=settings.reduced;
      const active=machine.queue>0;
      drive=lerp(drive,active?.63:0,1-Math.exp(-dt/110));
      if(!reduced)smoothTime+=dt*.001*transportSpeed;
      c.save();
      if(!reduced&&t-lastHit<82) {
        c.translate(Math.round(Math.sin((t-lastHit)*.7)*(1-(t-lastHit)/82)*1.2),
          Math.round(Math.cos((t-lastHit)*.8)*(1-(t-lastHit)/82)));
      }
      Art.board(c,smoothTime,reduced?0:drive,clear);
      const rare=album.peek(),items=machine.items;
      for(const item of items) if(!item.route&&!held?.group.includes(item))drawItem(item,rare,t);
      // The far edge vanishes into the throat during the last frames, not all at once.
      c.save();c.beginPath();c.rect(0,0,360,335);c.clip();
      for(const item of items) if(item.route)drawItem(item,rare,t);
      c.restore();
      Art.front(c,smoothTime,reduced?0:drive);
      if(machine.lastClear!==null)receipt(s,clear);
      if(held){
        const belt=machine.target==='belt',direct=machine.target==='direct';
        c.save();
        targetMark(274,22,69,280,belt);
        targetMark(170,316,167,31,direct);
        c.restore();
        for(let i=held.group.length-1;i>=0;i--)drawItem(held.group[i],rare,t);
      }
      drawEffects(t);
      // At rest, a slow glint points to an actionable thing instead of a tutorial modal.
      if(!reduced&&t>lastAction+2250&&!held&&!active&&items.length) {
        if(nextSpark<0)nextSpark=t;
        const f=(t-nextSpark)%2300;
        if(f<660) {
          const i=items[(Math.floor((t-nextSpark)/2300)*5+items.length-1)%items.length];
          star(c,i.home.x+14,i.home.y-12,2+5*Math.sin(Math.PI*f/660),cream);
        }
      }else nextSpark=-1;
      c.restore();
    }
    resize();
    return {resize,frame,hit,museumExit,reset,noteAction,finishFlight,get animating(){return animating();},get arriving(){return flight?.id;}};
  }
  root.Effects=Object.freeze({create,compact});
})(globalThis);
