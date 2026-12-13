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
  const CASH_CAP=24, ATLAS_COLS=4, CELL_W=140, CELL_H=28, AA=1.5;
  // Readable families rather than casino rainbow: cream change, mint
  // paper, brass for a genuinely large payment. Slight tint varies inside.
  const changeCash=['#fff3cc','#e6f3ec','#fffbdf','#dcefe2','#ffe3ac'];
  const mintCash=['#baf1cf','#dfffcc','#9ce9c8'];
  const noteCash={500:mintCash,1000:['#c0f7d8','#d8faaf','#9ef1d4'],
    5000:['#a6e5c5','#cdf3c6','#a7efdf'],10000:['#b4f2d8','#d9f8c5','#8ce4c2']};
  const brassCash=['#ffdb8d','#ffedb4','#ffc478'];
  function digits(canvas) {
    // One detached atlas and a ring of records, not one DOM node/text layout
    // per visible digit. Per paid cut: stamp once. Per rendered label: one blit.
    const slots=Array.from({length:CASH_CAP},(_,i)=>({live:false,
      u:i%ATLAS_COLS*CELL_W,v:Math.floor(i/ATLAS_COLS)*CELL_H}));
    let atlas=null, stamp=null, head=0, live=0;
    function init() {
      if(stamp)return true;
      atlas=root.document?.createElement?.('canvas')||
        (root.OffscreenCanvas?new root.OffscreenCanvas(1,1):new canvas.constructor(1,1));
      atlas.width=ATLAS_COLS*CELL_W*AA;atlas.height=Math.ceil(CASH_CAP/ATLAS_COLS)*CELL_H*AA;
      stamp=atlas.getContext('2d');if(!stamp)return false;
      stamp.setTransform(AA,0,0,AA,0,0);
      stamp.textAlign='center';stamp.textBaseline='middle';
      stamp.lineJoin='round';stamp.lineCap='round';stamp.lineWidth=3.4;
      stamp.strokeStyle='#271f29';
      return true;
    }
    function push(item,amount,x,now) {
      if(!init())return;
      const slot=slots[head];head=(head+1)%CASH_CAP;
      if(!slot.live){slot.live=true;live++;}
      // FNV-style cosmetic hash only; no use of the transport or economy RNG.
      const key=String(item.id||'');
      let h=0x811c9dc5;
      for(let i=0;i<key.length;i++)h=Math.imul(h^key.charCodeAt(i),16777619);
      h=Math.imul(h^h>>>16,0x7feb352d);
      h=Math.imul(h^h>>>15,0x846ca68b);h=(h^h>>>16)>>>0;
      const r=n=>((h>>>n)&63)/63;
      const coin=item.kind==='coin', large=amount>=50000;
      const band=amount<100?changeCash:large?brassCash:noteCash[item.kopecks]||mintCash;
      const color=band[band===changeCash?(h+(item.kopecks||0))%band.length:(head+CASH_CAP-1)%band.length];
      const text='+'+Economy.money(amount), font=text.length>13?16:17+(coin?0:1);
      stamp.clearRect(slot.u,slot.v,CELL_W,CELL_H);
      stamp.font='700 '+font+'px "Kassa Metal", system-ui, sans-serif';
      const w=Math.min(CELL_W-6,Math.ceil(stamp.measureText(text).width)+5);
      const cx=slot.u+w/2,cy=slot.v+CELL_H/2;
      stamp.strokeText(text,cx,cy,w-5);
      stamp.fillStyle=color;stamp.fillText(text,cx,cy,w-5);
      slot.w=w;slot.at=now;slot.life=420+r(24)*140;
      slot.x=x;slot.y=320-(head%3)*3;
      slot.up=53+(head%4)*9+r(5)*12;
      slot.drift=(r(10)-.5)*57;slot.curve=(r(18)-.5)*20;
      slot.size=(coin?.84:.89)+r(15)*.27+(item.stack>1||large ? .05 : 0);
      slot.tilt=(r(12)>.5?1:-1)*(.108+r(1)*.049);
      slot.turn=(r(21)-.5)*.08;
    }
    function clear() {
      if(!live)return false;
      for(const slot of slots)slot.live=false;
      live=0;head=0;return true;
    }
    function separate(n,younger) {
      if(!younger||Math.abs(n.px-younger.px)>(n.pw+younger.pw)*.46)return;
      const gap=Math.max(n.ph,younger.ph)*.69, d=n.py-younger.py;
      if(Math.abs(d)>=gap)return;
      const shove=Math.min(14,gap+d);
      n.py=Math.max(n.top,n.py-shove);
      n.alpha*=Math.abs(n.py-younger.py)<gap-2?.73:.94;
    }
    function draw(c,t) {
      if(!live)return;
      // Layout newest first, so a fresh credit never gets moved by its
      // elders. Only compare to the three newer neighbours; no allocations.
      let a=null,b=null,d=null;
      for(let i=CASH_CAP-1;i>=0;i--){
        const n=slots[(head+i)%CASH_CAP];if(!n.live)continue;
        const age=t-n.at,p=age/n.life;
        if(p>=1){n.live=false;live--;continue;}
        const swing=p*(1-p)*4, rise=p*(2-p);
        const enlarge=n.size*(.78+.26*clamp(age/105)+.06*swing-.13*p);
        n.angle=(1-p)*(n.tilt+n.turn*p);
        n.pw=n.w*enlarge;n.ph=CELL_H*enlarge;
        const half=(n.pw+Math.abs(n.angle)*n.ph)*.5+3;
        // Keep the green collection tray and its label unobstructed, even
        // with a large monetary string and a hit against the left bracket.
        n.px=clamp(n.x+n.drift*rise+n.curve*swing,152+half,358-half);
        n.py=n.y-n.up*rise;n.top=n.py-21;
        n.alpha=1-clamp((p-.49)/.51)**1.35;
        separate(n,a);separate(n,b);separate(n,d);
        d=b;b=a;a=n;
      }
      // Paint oldest first. One frame-level state save (not one per cue);
      // apply each local transform to the already-shaking bench matrix.
      if(!live)return;
      const base=c.getTransform(), opacity=c.globalAlpha;
      c.save();c.imageSmoothingEnabled=true;
      for(let i=0;i<CASH_CAP;i++){
        const n=slots[(head+i)%CASH_CAP];if(!n.live)continue;
        const x=Math.round(n.px),y=Math.round(n.py),cos=Math.cos(n.angle),sin=Math.sin(n.angle);
        c.globalAlpha=opacity*n.alpha;
        c.setTransform(base.a*cos+base.c*sin,base.b*cos+base.d*sin,
          base.c*cos-base.a*sin,base.d*cos-base.b*sin,
          base.e+base.a*x+base.c*y,base.f+base.b*x+base.d*y);
        c.drawImage(atlas,n.u*AA,n.v*AA,n.w*AA,CELL_H*AA,-n.pw/2,-n.ph/2,n.pw,n.ph);
      }
      c.restore();
    }
    return {push,draw,clear,get active(){return live>0;},get count(){return live;}};
  }
  function create(canvas,shelf,machine,album,settings,onLand) {
    const c=canvas.getContext('2d',{alpha:false}),shelfRect=()=>shelf?.getBoundingClientRect?.();
    const shelfArt=shelf?.querySelector?.('#shelfArt');
    const still=Object.freeze({x:0,y:0,screenX:0,screenY:0});
    let viewX=1,viewY=1,lastShake=still;
    const dust=[],cash=digits(canvas);
    const html=root.document;
    // A newer dedicated HUD owns its own counter accent, never animate the
    // same wallet twice. Keep legacy echo in older portable builds only.
    const wallet=html?.getElementById?.('cashGlint')?null:html?.getElementById?.('wallet');
    let walletPulse=null, lastWalletPulse=-Infinity;
    let flight=null,lastHit=-2000,drive=0,smoothTime=0,lastAction=0;
    let nextSpark=-1,impactDirty=false;
    function resize() {
      const dpr=clamp(root.devicePixelRatio||1,1,2.5);
      const scale=Math.max(1,Math.min(3,Math.round(10*dpr*canvas.clientWidth/360)/10));
      canvas.width=Math.round(360*scale);canvas.height=Math.round(400*scale);
      c.setTransform(canvas.width/360,0,0,canvas.height/400,0,0);
      c.imageSmoothingEnabled=false;
      const view=canvas.getBoundingClientRect?.()||{width:canvas.clientWidth||360,height:(canvas.clientWidth||360)*400/360};
      viewX=view.width/360;viewY=view.height/400;
      if(flight)finishFlight();
    }
    // The bench is drawn in world coordinates, but its contents and the
    // flying exhibit are DOM visuals. Convert the same sample once to CSS px;
    // the click target, badge, focus ring and world hit test stay unmoved.
    function shakeAt(t) {
      const age=t-lastHit;
      if(settings.reduced||age>=82||age<0)return still;
      const a=1-age/82;
      const x=Math.round(Math.sin(age*.7)*a*1.2),y=Math.round(Math.cos(age*.8)*a);
      return x||y?{x,y,screenX:x*viewX,screenY:y*viewY}:still;
    }
    function applyShake(sample) {
      if(sample.screenX!==lastShake.screenX||sample.screenY!==lastShake.screenY) {
        if(shelfArt) {
          shelfArt.style.setProperty('--shake-x',sample.screenX+'px');
          shelfArt.style.setProperty('--shake-y',sample.screenY+'px');
        }
      }
      lastShake=sample;
    }
    function restShake() {
      lastHit=-Infinity;
      const hadCash=cash.clear();walletPulse?.cancel();lastWalletPulse=-Infinity;
      // A transition may stop RAF on the very frame of an impact. Paint
      // the now-neutral bench without advancing game time or landing items.
      if(lastShake.x||lastShake.y||hadCash)frame();
    }
    function finishFlight() {
      if(!flight)return;
      flight.art.remove();
      flight=null;
      onLand?.();
    }
    function fly(x,entry) {
      const s=shelfRect();
      if(settings.reduced||!entry||!s)return;
      finishFlight();
      const art=document.createElement('canvas'),r=canvas.getBoundingClientRect();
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
      document.body.appendChild(art);projectFlight(shakeAt(machine.time));
    }
    function projectFlight(shake) {
      if(!flight)return;
      const {art,at,sx,sy,tx,ty,arc,landing}=flight;
      const p=clamp((machine.time-at)/680),t=p*p*(3-2*p);
      if(settings.reduced||p===1){finishFlight();return;}
      // The first few frames climb directly from the real cut position; the
      // fast downhill half arrives over the centre of the existing pile.
      const lift=4*p*(1-p);
      const x=lerp(sx,tx,t)+shake.screenX, y=lerp(sy,ty,p)-lift*arc+shake.screenY;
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
        // In a burst the individual amounts are the main read, so thin
        // only the decorative dust. Never reduce the count of real numbers.
        const crowded=cash.count>=3;
        if(item.kind==='coin')spray(x,331,crowded?5:9,particles,'spark');
        else spray(x,329,crowded?8:14,[shades[item.kopecks]||mint,cream,'#f6dfa8'],'paper');
        // Each positive settlement is a separate label. The visible wallet
        // still changes once from the ledger, never from these effects.
        if(kopecks>0&&!settings.reduced) {
          cash.push(item,kopecks,x,t);
          if(wallet?.animate&&t-lastWalletPulse>=170) {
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
    function reset() {finishFlight();dust.length=0;restShake();noteAction();}
    function drawEffects(t,shake) {
      if(settings.reduced){dust.length=0;finishFlight();walletPulse?.cancel();cash.clear();return;}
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
      cash.draw(c,t);
      projectFlight(shake);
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
        cash.active || machine.time-lastHit<82 || drive>.01));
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
      const shake=shakeAt(t);
      applyShake(shake);
      c.save();
      if(shake.x||shake.y)c.translate(shake.x,shake.y);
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
      drawEffects(t,shake);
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
    return {resize,frame,hit,museumExit,reset,noteAction,finishFlight,restShake,get animating(){return animating();},get arriving(){return flight?.id;}};
  }
  root.Effects=Object.freeze({create,compact});
})(globalThis);
