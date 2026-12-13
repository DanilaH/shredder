// Workshop drawing; optional pictured banknotes are local, one-sided CBR illustrations.
(function (root) {
  'use strict';
  const INK = '#291d27', LIGHT = '#ffedbf', MINT = '#59ce9e';
  const ROUND = Math.round, MIN = Math.min, MAX = Math.max, PI = Math.PI;
  const limit = v => MIN(1, MAX(0, Number(v) || 0));
  const spriteCache = new Map(), playheads = new WeakMap(), recentTabs = [];

  // One source pixel equals one 360 × 400 world unit (two per unit on paper).
  // Cached, non-displayed canvas pages keep particle frames independent of DOM layout.
  function stamp(c, key, w, h, draw) {
    let tile = spriteCache.get(key);
    if (tile) return tile;
    if (root.document && typeof root.document.createElement === 'function') {
      tile = root.document.createElement('canvas'); tile.width = w; tile.height = h;
    } else if (root.OffscreenCanvas) {
      tile = new root.OffscreenCanvas(w, h);
    } else {
      tile = new c.canvas.constructor(w, h);
    }
    const ctx = tile.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    draw(ctx);
    spriteCache.set(key, tile);
    return tile;
  }

  function box(c, x, y, w, h, color) {
    if (w <= 0 || h <= 0) return;
    c.fillStyle = color; c.fillRect(ROUND(x), ROUND(y), ROUND(w), ROUND(h));
  }

  function corners(c, x, y, w, h, cut, color) {
    const k = MIN(cut, w >> 1, h >> 1);
    box(c,x,y+k,w,h-2*k,color);
    for (let i=0; i<k; i++) {
      box(c,x+k-i,y+i,w-2*k+2*i,1,color);
      box(c,x+k-i,y+h-i-1,w-2*k+2*i,1,color);
    }
  }

  function line(c, x, y, xx, yy, color, weight = 1) {
    const steps = MAX(1, ROUND(MAX(Math.abs(xx-x), Math.abs(yy-y))));
    for (let i=0; i<=steps; i++) {
      const p=i/steps; box(c,x+(xx-x)*p,y+(yy-y)*p,weight,weight,color);
    }
  }

  function disk(c, cx, cy, r, color) {
    for (let j=-r; j<=r; j++) {
      const dx = Math.floor(Math.sqrt(r*r - j*j + r * 0.8));
      box(c, cx-dx, cy+j, 2*dx+1, 1, color);
    }
  }

  // Repeatable wear: scratches must never jump when a sprite is remade.
  function grain(seed) {
    return n => { seed=(Math.imul(seed, 1664525)+1013904223)>>>0; return Math.floor(n * seed / 4294967296); };
  }

  // Tiny hand-set face, with distinguishable kopeck and ruble stamps on small discs.
  // Each line is a four-bit mask. No dependence on the device's fallback typeface.
  const LETTERS = {
    '0':[6,9,9,9,9,9,6], '1':[2,6,10,2,2,2,7], '2':[6,9,1,2,4,8,15],
    '3':[14,1,1,6,1,1,14], '4':[2,6,10,10,15,2,2], '5':[15,8,8,14,1,9,6],
    '6':[6,8,8,14,9,9,6], '7':[15,1,2,2,4,4,4], '8':[6,9,9,6,9,9,6],
    '9':[6,9,9,7,1,1,6], '×':[0,0,9,6,9,0,0], '₽':[14,9,9,14,8,14,8],
    'К':[9,10,12,10,9], 'О':[6,9,9,9,6], 'П':[15,9,9,9,9],
    'Р':[14,9,14,8,8], 'У':[9,9,7,1,14], 'Б':[15,8,14,9,14]
  };
  function type(c, s, x, y, color, sx=1, sy=sx, extra=0) {
    for (const ch of s) {
      const rows = LETTERS[ch];
      if (rows) for (let j=0; j<rows.length; j++) {
        const row = rows[j];
        for (let i=0; i<4; i++) if (row & (8>>i)) box(c,x+i*sx,y+j*sy,sx+extra,sy,color);
      }
      x += sx*5;
    }
  }
  function digitsWidth(s, sx) { return (String(s).length * 5 - 1)*sx; }

  const COIN_DIAMETER = {1:35, 5:37, 10:37, 50:39, 100:39, 200:41, '-500':43, '-1000':43};
  // Models of circulating coins, not an image of the exhibit or a replica of its reverse.
  // A common north-west light makes each finish read as solid metal on the felt.
  const CUPRO = {edge:'#51494a', cut:'#8a8074', rim:['#f9ecd9','#b9aa99','#6d625c'],
    face:['#e9dfcf','#d4cabc','#aa9d8f'], ink:'#4d4542', relief:'#fff5dd', leaf:'#938476'};
  const NICKEL = {edge:'#3b4745', cut:'#758784', rim:['#edf2e7','#a9bdb9','#657676'],
    face:['#e4eadf','#cad8d4','#a2b0ae'], ink:'#364644', relief:'#f7fff3', leaf:'#829690'};
  const BRASS = {edge:'#704729', cut:'#a9733c', rim:['#fff0b9','#d5a154','#875831'],
    face:['#f6d68f','#efc275','#c49144'], ink:'#63401f', relief:'#ffefb3', leaf:'#a67a43'};
  const coinMetal = code => code===10||code===50||code===-1000 ? BRASS : code>=100||code<0 ? NICKEL : CUPRO;

  function disc(c,x,y,r,fill) {
    c.fillStyle=fill; c.beginPath(); c.arc(x,y,r,0,2*PI); c.fill();
  }
  function sweep(c,x,y,r,start,end,width,ink) {
    c.strokeStyle=ink; c.lineWidth=width;
    c.beginPath(); c.arc(x,y,r,start,end); c.stroke();
  }
  function ramp(c,x,y,r,colors) {
    const g=c.createLinearGradient(x-r*.72,y-r*.88,x+r*.63,y+r*.83);
    g.addColorStop(0,colors[0]); g.addColorStop(.52,colors[1]); g.addColorStop(1,colors[2]);
    return g;
  }

  // Hand-drawn numeral masters keep the four common denominations unmistakable
  // at 24 CSS px, even if WebView runs without a local font or an exhibit photo.
  function coinDigit(c,n,x,y,w,h,ink) {
    c.save(); c.translate(x,y); c.scale(w/8,h/10);
    c.fillStyle=ink; c.beginPath();
    if(n==='1') {
      c.moveTo(.8,2.1); c.lineTo(3.3,.2); c.lineTo(5.3,.2); c.lineTo(5.3,8.2);
      c.lineTo(7.3,8.2); c.lineTo(7.3,10); c.lineTo(.8,10); c.lineTo(.8,8.2);
      c.lineTo(3.1,8.2); c.lineTo(3.1,2.7); c.lineTo(.8,4.2); c.closePath();
    } else if(n==='5') {
      c.moveTo(1.2,.3); c.lineTo(7.2,.3); c.lineTo(7.2,2.1); c.lineTo(3.1,2.1);
      c.lineTo(2.8,4.1); c.bezierCurveTo(6,3.2,7.6,4.6,7.6,6.9);
      c.bezierCurveTo(7.6,10.2,3,11.2,.3,8.5); c.lineTo(1.5,7.1);
      c.bezierCurveTo(3,8.8,5.5,8.6,5.5,6.9); c.bezierCurveTo(5.5,5.4,3.4,5.2,2,6.3);
      c.lineTo(.6,5.4); c.closePath();
    } else if(n==='2') {
      c.moveTo(.35,2); c.bezierCurveTo(1.8,-.8,7.7,-.8,7.7,3);
      c.bezierCurveTo(7.7,5.5,4.8,6.5,3.2,8.2); c.lineTo(7.8,8.2); c.lineTo(7.8,10);
      c.lineTo(.25,10); c.lineTo(.25,8.45); c.bezierCurveTo(2.1,6.25,5.6,4.55,5.6,3.1);
      c.bezierCurveTo(5.6,1.3,3.05,1.45,2,3.1); c.closePath();
    } else {
      c.ellipse(4,5,3.8,5,-.06,0,2*PI);
      c.moveTo(5.6,5); c.ellipse(4,5,1.58,3.3,-.06,0,2*PI);
    }
    c.fill('evenodd');
    c.restore();
  }
  const UNIT = {
    'К':[[0,0,0,4],[2.5,0,0,2,2.5,4]],
    'О':[[.3,0,2.2,0,2.5,.5,2.5,3.5,2.2,4,.3,4,0,3.5,0,.5,.3,0]],
    'П':[[0,4,0,0,2.5,0,2.5,4]],
    'Р':[[0,4,0,0,2.2,0,2.5,.5,2.5,1.6,2.2,2,0,2]],
    'У':[[0,0,1.35,2.2],[2.5,0,1,3.7,.55,4,0,4]],
    'Б':[[2.3,0,0,0,0,4,2.2,4,2.5,3.5,2.5,2.3,2.2,1.9,0,1.9]]
  };
  function coinLettering(c,value,unit,cx,cy,p) {
    const w=value.length===1 ? 13 : 10.1, gap=1.5, h=14.2;
    const left=cx-(value.length*w+(value.length-1)*gap)/2, top=cy-10.5;
    for(let i=0;i<value.length;i++) {
      const x=left+i*(w+gap);
      coinDigit(c,value[i],x+.3,top+.75,w,h,p.relief);
      coinDigit(c,value[i],x,top,w,h,p.ink);
    }
    c.strokeStyle=p.ink; c.lineWidth=.8; c.lineCap='round'; c.lineJoin='round';
    c.beginPath();
    for(let i=0;i<unit.length;i++) for(const pts of UNIT[unit[i]]) {
      const x=cx-5.3+i*4, y=cy+6.3;
      c.moveTo(x+pts[0],y+pts[1]);
      for(let j=2;j<pts.length;j+=2)c.lineTo(x+pts[j],y+pts[j+1]);
    }
    c.stroke();
  }
  function coinStamp(c, code) {
    const r=(COIN_DIAMETER[code]-1)/2, p=coinMetal(code);
    const rubles=Math.abs(code)>=100, value=String(rubles?Math.abs(code)/100:code);
    const cx=23, cy=21, rd=code===1 ? 2.4 : code===50 || code===-1000 ? 3.9 : 3.3;
    // Thickness and the milled section remain below the face, never an ink outline.
    disc(c,cx,cy+2.7,r,p.edge);
    disc(c,cx,cy+2,r-.45,p.cut);
    if(code!==1 && code!==10) {
      for(let i=0;i<15;i++){
        const a=(.12+i*.054)*PI, x=cx+(r-1.2)*Math.cos(a), y=cy+(r-1)*Math.sin(a);
        c.strokeStyle=i%3===0?p.relief:p.edge; c.lineWidth=.55;
        c.beginPath(); c.moveTo(x,y+.9); c.lineTo(x,y+2.55); c.stroke();
      }
    }
    disc(c,cx,cy,r,ramp(c,cx,cy,r,p.rim));
    disc(c,cx,cy,r-rd+.45,p.cut);
    disc(c,cx,cy,r-rd,ramp(c,cx,cy,r,p.face));
    sweep(c,cx,cy,r-.8,1.08*PI,1.72*PI,.95,p.relief);
    sweep(c,cx,cy,r-.85,.12*PI,.63*PI,.7,p.cut);
    sweep(c,cx,cy,r-rd+.85,.18*PI,.84*PI,.62,p.relief);
    // Spare, asymmetric plant engraving on the rubles; mirrored sprigs on kopecks.
    c.lineWidth=.65; c.strokeStyle=p.leaf;
    for(const d of rubles?[1]:[-1,1]){
      c.save(); c.translate(cx,cy); c.scale(d,1);
      c.beginPath(); c.moveTo(4,12); c.quadraticCurveTo(11,11,13,3);
      c.moveTo(8.7,10.1); c.quadraticCurveTo(7.2,9,7.4,7.8);
      c.moveTo(10.4,8.6); c.quadraticCurveTo(12.9,8.6,13.9,7);
      c.stroke(); c.restore();
    }
    coinLettering(c,value,rubles?'РУБ':'КОП',cx,cy,p);
  }

  // Colour, silhouette, and denomination convey the issue at handheld scale.
  // Invented composition: no scanned border, seals, serial numbers or facsimile.
  const PAPER = {
    500:    ['#fff8ce','#cce5a3','#87bf76','#539464','#235a46','#cba458'],
    1000:   ['#fff1bb','#dedb91','#a8b85c','#7d824b','#55482b','#ae6336'],
    5000:   ['#fff9d8','#c2e8ed','#7fbddc','#5680b7','#273b76','#d8986a'],
    10000:  ['#fff4ce','#ffd29d','#dca966','#a1653a','#6b3838','#68875d'],
    50000:  ['#fff1de','#e7c9e7','#b99bd3','#7b6caf','#493565','#5087aa'],
    100000: ['#fffbdc','#a7ebd5','#56c8b0','#388a91','#114865','#5174a8'],
    500000: ['#fff5c9','#ffcb9a','#f6905e','#d85638','#942f31','#6e9063']
  };
  function skyline(c, code, p) {
    const [sun,sky,half,shade,ink,accent]=p;
    // 65 × 55 miniatures with a common horizon, drawn in note-space.
    function b(x,y,w,h,col=ink) { box(c,x,y,w,h,col); }
    function l(x,y,xx,yy,col=ink,n=1) { line(c,x,y,xx,yy,col,n); }
    function spire(x,y,w,h,col) {
      for (let i=0; i<h; i++) {
        const a=ROUND(w*i/h);
        b(x-a,y+i,2*a+1,1,col);
      }
    }
    function windows(x,y,n,dx,height,col) { for (let i=0; i<n; i++) b(x+i*dx,y,2,height,col); }
    function onion(x,y,w,col) {
      spire(x,y,w,7,col); disk(c,x,y+7,w,col);
      b(x-1,y+2,1,4,sun); b(x,y-5,1,5,col); b(x-2,y-3,5,1,col);
    }
    function bridge(x,y,n,w,h,boxTruss) {
      b(x,y,n*w+1,3,ink); b(x,y-1,n*w+1,1,sun);
      for(let i=0; i<n; i++) {
        const z=x+i*w;
        b(z,y,3,h,shade); b(z,y+h-2,4,2,ink); b(z,y,1,h-2,ink);
        if(boxTruss) {
          b(z,y-6,w,2,ink);
          l(z,y-5,z+(w>>1),y,shade); l(z+(w>>1),y,z+w,y-5,ink);
        } else {
          for (let j=0;j<w;j++) b(z+j,y+2+ROUND(5*(1-Math.sin(j*PI/w))),1,2,ink);
        }
      }
    }
    disk(c,31,24,24,half); disk(c,29,24,21,sky);
    for (let i=0; i<4; i++) {
      b(5+i*7,11+i*5,20,1,half); b(40-i*5,9+i*6,12,1,half);
    }
    b(1,38,63,14,half);
    for(let j=0;j<5;j++) {
      b(1+(j*11)%28,40+j*2,10+j%3*7,1,sun);
      b(44-j*2,41+j*2,12,1,shade);
    }
    switch(code) {
      case 500: // Novgorod: St Sophia's domes, walls and a watchtower.
        for (const [x,y] of [[12,20],[43,19],[27,9]]) {
          b(x-7,y+10,15,22,sun); b(x+3,y+10,5,22,half);
          b(x-8,y+10,16,2,shade); onion(x,y,5,ink); windows(x-4,y+14,3,4,7,shade);
        }
        b(1,32,63,13,shade); b(1,34,63,2,sun);
        for(let i=1;i<60;i+=7) b(i,29,4,4,shade);
        windows(4,38,15,4,4,ink); b(45,18,15,29,ink); b(46,20,10,26,accent);
        spire(52,3,10,16,ink); b(49,24,3,6,ink); b(47,34,9,13,ink); b(50,37,4,9,shade);
        break;
      case 1000: // Yenisei bridge and Paraskeva Pyatnitsa chapel.
        bridge(1,32,4,15,14,false);
        b(29,42,33,5,ink); b(37,37,23,5,shade);
        b(40,19,16,20,ink); b(42,21,8,18,sun); b(50,21,4,18,half);
        b(37,18,22,3,ink); spire(48,3,10,16,shade); l(48,3,40,17,ink,2);
        b(48,0,1,6,ink); b(46,2,5,1,ink); b(45,26,3,8,shade); b(40,36,16,2,accent);
        break;
      case 5000: // Neva: bourse colonnade and rostral column.
        b(5,20,40,19,shade); b(3,18,44,4,ink); b(6,19,38,2,sun);
        spire(25,9,21,9,shade); l(5,17,25,9,ink,2); l(25,9,45,17,ink,2);
        windows(8,22,6,6,15,sun); b(3,37,44,2,sun); b(1,39,48,3,ink);
        b(49,8,9,31,ink); b(50,11,5,26,accent); b(50,10,2,27,sun);
        for(let j=0;j<3;j++){const y=15+j*8; b(46,y,15,2,ink); b(44,y-2,3,3,ink); b(59,y-2,3,3,ink);}
        b(46,7,15,3,ink); b(49,4,9,3,shade); b(43,38,21,6,ink); b(45,39,15,2,accent);
        break;
      case 10000: // Bolshoi Theatre portico, pediment and tiny rooftop group.
        b(5,20,54,23,shade); b(2,18,60,5,ink); b(4,19,56,2,sun);
        spire(32,7,31,11,accent); l(2,18,32,7,ink,2); l(32,7,62,18,ink,2);
        l(13,16,32,10,sun); l(32,10,51,16,sun); b(28,5,9,3,ink);
        b(31,1,3,5,ink); b(24,3,3,5,ink); b(38,4,4,4,ink);
        for (let j=0;j<8;j++){const x=6+j*7;b(x,23,4,20,sun);b(x+3,23,1,20,half);b(x-1,22,6,2,sun);b(x-1,42,6,2,sun);}
        b(3,44,59,2,ink); b(1,46,63,2,sun); b(1,48,63,2,shade);
        break;
      case 50000: // Arkhangelsk harbour: three masts and a dark hull.
        for(const [x,y] of [[17,8],[31,2],[47,9]]) {
          b(x,y,2,36-y,ink); l(x,y,x+7,y+2,accent,2);
          for(let j=0;j<2;j++) {
            const btm=y+7+j*9;
            b(x-7,btm,16,2,ink); b(x-6,btm+2,12,6,sun);
            b(x+4,btm+3,3,5,half); b(x-5,btm+7,12,1,shade);
          }
          l(x,y+4,x-14,35,shade);
        }
        l(48,14,60,34,ink); l(50,33,63,28,ink,2);
        b(3,34,57,4,ink); b(7,38,49,4,ink); b(12,42,38,2,ink);
        b(8,36,48,1,sun); windows(14,39,9,4,1,half); b(10,46,42,2,shade);
        break;
      case 100000: // Yaroslavl: tiered belfry and St John the Baptist church.
        b(22,26,39,19,shade); b(23,26,36,3,sun);
        for (const [x,y] of [[28,17],[51,16],[39,8]]) {
          b(x-5,y+6,11,18,half); onion(x,y,4,ink);
          b(x-5,y+11,11,2,sun); b(x-2,y+13,3,5,shade);
        }
        b(25,33,33,3,ink); windows(27,37,6,6,7,sun);
        b(7,17,13,29,ink); b(9,18,7,27,accent);
        for(let j=0; j<3; j++) { b(5,19+8*j,17,2,sun); windows(9,21+8*j,2,5,5,ink); }
        spire(13,2,9,16,ink); l(13,4,9,15,half,2); b(5,44,58,2,ink);
        break;
      case 500000: // Khabarovsk: Amur truss bridge and the embankment monument.
        bridge(1,29,5,12,14,true); b(34,42,30,5,shade); b(40,35,21,7,ink);
        b(43,24,14,14,accent); b(43,24,5,14,sun); b(39,21,21,4,ink);
        b(47,7,8,15,ink); b(48,2,5,6,ink); b(53,9,4,8,ink); b(44,11,4,3,ink);
        b(47,9,2,8,half); b(41,22,12,1,sun); b(38,39,15,1,sun);
        break;
    }
  }

  function noteStamp(c, code) {
    const p=PAPER[code], s=String(code/100), [cream,ground,mid,shade,ink,accent]=p;
    corners(c,0,0,152,76,5,INK); corners(c,3,3,146,70,3,cream);
    corners(c,5,5,142,66,2,mid); corners(c,7,7,138,62,2,ground);
    // Two ribbons with isolated lozenges instead of tiny illegible words.
    for(let i=8; i<=141; i+=7) {
      box(c,i,6,4,4,shade); box(c,i+1,7,2,2,cream);
      box(c,i,66,4,4,shade); box(c,i+1,67,2,2,cream);
    }
    for (let i=13;i<=62;i+=5) {
      box(c,6,i,4,2,shade); box(c,141,i,4,2,shade);
    }
    // Concentric folded fan. No external raster data.
    for (let j=0;j<8;j++) {
      const r=7+j*3;
      for (let k=0;k<100;k++) {
        const a=k*PI/50;
        box(c,40+Math.cos(a)*r*1.1,37+Math.sin(a)*r,1,1, j%3===0?mid:cream);
      }
    }
    c.save(); c.translate(74,11); skyline(c,code,p); c.restore();
    box(c,73,62,66,2,shade); box(c,112,62,27,2,accent);
    // Dark mirrored cartouche in one corner, oversized value common to every note.
    const cornerW=digitsWidth(s,1)+7;
    corners(c,11,11,cornerW,11,2,ink); type(c,s,15,13,cream);
    corners(c,139-cornerW,54,cornerW,11,2,ink); type(c,s,143-cornerW,56,cream);
    const sx=s.length===4 ? 3 : 4, sy=4;
    const x=ROUND(41-digitsWidth(s,sx)/2), y=25;
    type(c,s,x+2,y+2,mid,sx,sy,2); type(c,s,x-1,y-1,cream,sx,sy,2);
    type(c,s,x,y,ink,sx,sy,1);
    box(c,18,57,15,2,shade); box(c,46,57,15,2,shade); type(c,'₽',38,55,ink);
    box(c,68,11,2,53,mid); box(c,71,11,1,53,cream);
    for(let i=0;i<4;i++) {
      box(c,67,14+14*i,4,7,accent); box(c,68,15+14*i,1,5,cream);
    }
    // A turned corner catches the same light as the roller casing.
    for(let i=0; i<8; i++) box(c,147-i,4+i,i,1,cream);
  }

  function cashShape(c,code) {
    if (PAPER[code]) return stamp(c,'n'+code,152,76,ctx=>noteStamp(ctx,code));
    return stamp(c,'c'+code,94,94,ctx=>{
      ctx.scale(2,2); coinStamp(ctx,code);
    });
  }

  function drawStackCount(c,stack,slip) {
    const s='×'+MIN(999,MAX(2,Math.floor(stack)));
    const w=digitsWidth(s,1.5)+8, x=(slip?38:22)-w, y=9;
    // Upright, attached tab: separate quantity from the printed denomination.
    const key='mult'+s;
    if(!spriteCache.has(key)) {
      if(recentTabs.length>=8) spriteCache.delete(recentTabs.shift());
      recentTabs.push(key);
    }
    const tile=stamp(c,key,ROUND(w*2),32,ctx=>{
      corners(ctx,0,0,w*2,32,5,INK);
      corners(ctx,3,3,w*2-6,26,3,'#ffe58c');
      type(ctx,s,8,5,INK,3,3,1);
    });
    c.drawImage(tile,ROUND(x),y,ROUND(w),16);
  }

  function money(c, kop, x, y, rotation = 0, scale = 1, held = false, stack = 1) {
    if (!Number.isInteger(kop) || !Number.isFinite(scale) || scale<=0 ||
        !Number.isFinite(rotation) || !Number.isFinite(x) || !Number.isFinite(y)) return;
    if (!Object.prototype.hasOwnProperty.call(PAPER,kop) &&
        !Object.prototype.hasOwnProperty.call(COIN_DIAMETER,kop)) return;
    const slip = !!PAPER[kop], photo = slip ? root.BanknotePhotos?.regular(kop) : null;
    const coin = slip ? null : root.CoinPhotos?.get(kop);
    const face = photo || coin || cashShape(c,kop);
    const faceW = photo ? MIN(76,38*photo.naturalWidth/photo.naturalHeight) : 76;
    const faceH = photo ? faceW*photo.naturalHeight/photo.naturalWidth : 38;
    const baseH = photo ? Math.ceil(faceH)+4 : 42;
    const baseW = photo ? Math.ceil(faceW)+4 : 80;
    const n=stack>=8 ? 3 : stack>=3 ? 2 : stack>=2 ? 1 : 0;
    const r=(COIN_DIAMETER[kop]-1)/2;
    const shade=stamp(c,'s'+(slip?'note-'+baseW+'-'+baseH:r),slip?baseW:49,slip?baseH:49,ctx=>{
      if (slip) corners(ctx,0,0,baseW,baseH,photo?2:5,INK);
      else {
        const g=ctx.createRadialGradient(24,24,r-3,24,24,r+2);
        g.addColorStop(0,'#282725'); g.addColorStop(1,'#28272500');
        disc(ctx,24,24,r+2,g);
      }
    });
    c.save();
    c.translate(x,y); c.scale(scale*(held&&slip?1.035:1),scale*(held&&slip?1.035:1));
    const alpha=c.globalAlpha, lift=held?8:0;
    c.imageSmoothingEnabled=false;
    c.save(); c.translate(1+lift*0.5,2+lift+n);
    c.rotate(rotation); c.globalAlpha=alpha*(held?0.34:0.39);
    c.drawImage(shade,slip?-baseW/2:-24,slip?-baseH/2:-24);
    c.restore();
    c.save(); c.rotate(rotation);
    if (held) {
      const edge=stamp(c,'h'+(slip?'note-'+baseW+'-'+baseH:r),slip?baseW+2:51,slip?baseH+2:51,ctx=>{
        if(slip) { corners(ctx,0,0,baseW+2,baseH+2,photo?3:6,MINT);corners(ctx,1,1,baseW,baseH,photo?2:5,LIGHT); }
        else { disc(ctx,25,24,r+3,MINT); disc(ctx,25,24,r+1.65,LIGHT); }
      });
      c.drawImage(edge,slip?-(baseW+2)/2:-25,slip?-(baseH+2)/2:-25);
    }
    // Draw only the exposed edges rather than several opaque banknotes.
    if (n>0) {
      const amount=n*2;
      if(slip) {
        const h=photo?Math.ceil(faceH)-8:30, w=Math.ceil(faceW);
        const edge=stamp(c,'seam'+n+'-'+w+'-'+h,w,h+amount,ctx=>{
          corners(ctx,0,0,w,h+amount,3,INK);
          for(let j=0;j<n;j++) box(ctx,2,h+j*2,w-4,1,LIGHT);
        });
        c.drawImage(edge,-w/2,-faceH/2+8);
      } else {
        const edge=stamp(c,'e'+kop+'-'+n,47,52,ctx=>{
          const p=coinMetal(kop);
          disc(ctx,23,23+amount,r,p.edge);
          for(let j=n;j>0;j--) {
            disc(ctx,23,23+2*j,r-.65,p.cut);
            sweep(ctx,23,22+2*j,r-1,.21*PI,.54*PI,.6,p.rim[1]);
          }
        });
        c.drawImage(edge,-23,-22);
      }
    }
    // Two-density source + bilinear rotation keeps glyphs on one-pixel
    // portrait canvases from losing stems as a note tilts in the air.
    c.imageSmoothingEnabled=true;
    if(photo) {
      c.imageSmoothingQuality='high';
      // Small keyline for legibility against the felt. Don't crop or tint the source.
      c.strokeStyle=INK;c.lineWidth=1.5;c.strokeRect(-faceW/2,-faceH/2,faceW,faceH);
      c.drawImage(photo,-faceW/2,-faceH/2,faceW,faceH);
    } else if(slip) c.drawImage(face,-38,-19,76,38);
    else if(coin) {
      // Actual denomination face with its transparent rim.
      const d=COIN_DIAMETER[kop];
      c.drawImage(coin,-d/2,-d/2,d,d);
    } else c.drawImage(face,-23,-22,47,47);
    c.restore();
    if(n>0) drawStackCount(c,stack,slip);
    c.restore();
  }

  function screw(c,x,y,dark,flip) {
    const p=dark?['#53404a','#967480','#d69c73']:['#685567','#b7adb0','#fff0c8'];
    corners(c,x-4,y-3,9,10,2,INK);
    corners(c,x-3,y-3,7,8,2,p[0]); corners(c,x-3,y-3,7,6,2,p[1]);
    box(c,x-2,y-3,4,1,p[2]); box(c,x-3,y-2,1,3,p[2]);
    line(c,x-2,y+(flip?2:-2),x+2,y+(flip?-2:2),INK);
  }

  function bench(c) {
    const random=grain(0xc3b);
    box(c,0,0,360,400,'#795f4a');
    for(let i=0;i<64;i++){
      const x=random(360), y=random(400), w=6+random(51);
      box(c,x,y,w,1,i%3===0?'#806550':'#735a46');
      if(i%7===0) box(c,x+4,y-2,w/2,1,'#816751');
    }
  }

  function drawer(c) {
    // One shallow, desk-mounted recess, not a second machine casing.
    corners(c,5,12,259,311,7,'#573e2f');
    corners(c,5,8,257,309,7,'#513f35');
    corners(c,6,9,255,305,6,'#a18466');
    corners(c,8,11,251,303,6,'#755d4b');
    corners(c,11,15,245,294,5,'#3c4239');
    box(c,18,15,230,2,'#303b34'); box(c,12,20,2,282,'#3c3d34');
    box(c,17,309,233,1,'#877359');
  }

  // Same green baize as the inspection mat. The weave stays in the cached tile.
  function felt(c,x,y,w,h,r,seed,count) {
    const g=c.createRadialGradient(x+w*.44,y+h*.29,4,x+w*.44,y+h*.39,Math.max(w,h)*.73);
    g.addColorStop(0,'#4d6759'); g.addColorStop(.62,'#3b574a'); g.addColorStop(1,'#2b473b');
    c.save(); c.beginPath(); c.moveTo(x+r,y);
    c.arcTo(x+w,y,x+w,y+h,r); c.arcTo(x+w,y+h,x,y+h,r);
    c.arcTo(x,y+h,x,y,r); c.arcTo(x,y,x+w,y,r); c.closePath();
    c.clip(); c.fillStyle=g; c.fillRect(x,y,w,h);
    const random=grain(seed);
    for(let i=0;i<count;i++) {
      const xx=x+random(w), yy=y+random(h), len=1+random(3);
      c.fillStyle=i%3===0?'#c6d1a916':'#122b291b';
      c.fillRect(xx,yy,len,.8);
    }
    c.fillStyle='#203b323b'; c.fillRect(x,y,w,2);
    c.restore();
  }

  function plate(c) {
    corners(c,0,0,234,287,3,'#243c35');
    felt(c,2,2,230,281,3,0xb8e,530);
    box(c,8,282,219,1,'#607369');
  }

  function rails(c) {
    // A thin visible gradient is enough to read the guides as folded steel.
    corners(c,269,10,85,311,6,'#4f4037');
    corners(c,269,7,83,311,6,'#302b30');
    corners(c,271,8,79,308,5,'#595b60');
    corners(c,274,12,73,301,5,'#333237');
    for(const x of [272,347]) {
      box(c,x,16,3,293,'#777478');
      box(c,x,25,1,274,'#929092');
      for(let i=0;i<3;i++)box(c,x,42+i*115,2,2,'#39363b');
    }
    corners(c,276,9,70,11,3,'#706c70');
    box(c,279,10,64,1,'#9c9690');
    box(c,279,17,64,2,'#4c494e');
    box(c,277,307,67,5,'#5a575c');
  }

  const BELT_PERIOD=96;
  function tread(c) {
    const random=grain(991);
    box(c,0,0,62,384,'#44454b');
    for(let j=0;j<24;j++) {
      const y=j*16;
      box(c,0,y,62,2,'#38383e');
      box(c,3,y+2,56,1,'#57565b');
      box(c,3,y+4,56,10,'#4a4b51');
      for(let k=0;k<3;k++)box(c,7+random(39),y+5+random(6),2+random(7),1,'#4e4e55');
      for(const x of [4,56])box(c,x,y+6,2,2,'#393940');
    }
    box(c,0,0,2,384,'#36353b'); box(c,60,0,2,384,'#36353b');
  }

  // Shallow brass catch pan, recessed felt and a small thumb notch. Its open
  // area is a single heap, never a grid of inventory cells.
  function tray(c) {
    corners(c,2,319,143,79,6,'#4d3d32');
    corners(c,3,317,140,77,6,'#aa8a67');
    corners(c,5,319,136,73,5,'#81654e');
    corners(c,8,322,130,62,5,'#243c35');
    felt(c,10,326,126,55,4,4093,145);
    // A maker's stamp on empty felt, not a button or an inventory cell.
    c.beginPath(); c.moveTo(73,344); c.lineTo(78,352); c.lineTo(73,360);
    c.lineTo(68,352); c.closePath(); c.lineWidth=.9; c.strokeStyle='#a0ad8d65'; c.stroke();
    box(c,12,318,122,1,'#c2a27a');
    corners(c,53,385,43,6,3,'#584936');
    box(c,57,385,35,1,'#a48d6c');
  }

  function housing(c) {
    corners(c,154,313,205,68,6,'#413833');
    corners(c,156,315,200,59,5,'#57585d');
    corners(c,159,316,194,46,4,'#29272b');
    for(const x of [154,345]) {
      corners(c,x,318,13,29,3,'#322e31');
      corners(c,x+2,319,9,26,2,'#685e5e');
      box(c,x+3,321,1,14,'#928579');
    }
  }

  function shaft(c,step,front) {
    // Interleaving discs with a travelling notch. The row gradients run
    // toward one another: pressure is always read as inward, never as a saw.
    const metal=['#393840','#45444d','#5a5961','#717077','#87858b','#a49f9f',
      '#beb9ae','#9c9796','#908b8d','#717077','#747278','#5e5c66','#53515a','#46454d','#36343b'];
    function strip(x,y,w,h,col) { box(c,x,front?14-y-h+1:y,w,h,col); }
    box(c,0,0,332,19,INK);
    for(let i=0; i<15; i++) strip(0,i,332,1,metal[MAX(0,ROUND(i*.6)-1)]);
    for(let j= -1;j<22;j++) {
      const x=j*16+(front?8:0), phase=(step+(j+1)%4*3)%16;
      // Deep plum sockets and buffed edges on every opposing disc.
      strip(x-1,0,14,15,INK);
      for(let y=0;y<15;y++) {
        const taper=y<2 || y>12 ? 1 : 0;
        strip(x+taper,y,12-2*taper,1,metal[y]); strip(x+9,y,2,1,metal[MAX(0,y-4)]);
        strip(x+1,y,2,1,metal[MIN(14,y+2)]);
      }
      const dy=phase<8?phase*2:16;
      if (dy<15) {
        strip(x,dy,12,3,'#504f59'); strip(x+1,dy,10,1,INK);
        strip(x+1,dy+2,10,1,'#a8a19a');
        strip(x+2,dy+3,8,1,'#858088');
      }
    }
  }

  function labelPlate(c) {
    corners(c,0,2,360,52,8,INK);
    corners(c,3,3,354,48,6,'#484146'); corners(c,3,3,354,41,5,'#565157');
    corners(c,4,4,352,34,5,'#656167'); corners(c,6,5,348,25,4,'#69666a');
    box(c,9,4,341,3,'#938982'); box(c,6,8,2,25,'#8b7e79');
    box(c,10,39,340,2,'#474145'); box(c,11,45,338,1,'#555056');
    box(c,15,48,325,2,'#443f46');
    // Bolted side caps, painted steel lip with short warning stripes.
    for(const x of [1,336]) {
      corners(c,x,5,23,44,4,INK); corners(c,x+2,7,19,38,3,'#50484a');
      corners(c,x+2,7,19,33,3,'#625a5d'); box(c,x+3,10,2,24,'#75696a');
      box(c,x+5,7,13,2,'#918683');
      for(const y of [14,32]) screw(c,x+11,y,false,y===14);
    }
    for(const x of [31,263]) {
      corners(c,x,1,66,10,2,INK);
      for(let j=0;j<4;j++) {
        const xx=x+3+j*15;
        for(let k=0;k<6;k++) {
          const left=xx+(x>100?5-k:k);
          box(c,left,3+k,8,1,k===0?'#ba9f72':k===5?'#8a735d':'#ac9068');
        }
      }
    }
    // Painted vermilion handhold anchors the graphite machine; metal retains the secondary hierarchy.
    corners(c,31,12,66,27,3,'#764f49');
    corners(c,32,13,64,23,3,'#9b6254');
    box(c,37,14,53,1,'#bb7f69');
    for(let j=0;j<3;j++) {
      const y=16+j*7;
      corners(c,36,y,58,6,2,'#a77261'); corners(c,36,y-1,58,6,2,'#73514c');
      corners(c,37,y,56,4,1,INK); box(c,40,y+3,50,1,'#45434c');
    }
    // A small plate with the maker's wing mark duplicated from the felt.
    corners(c,102,11,43,27,4,INK); corners(c,104,13,39,22,3,'#827366');
    corners(c,105,13,37,19,3,'#9d8b72'); box(c,107,14,32,2,'#ab987b');
    for (const d of [-1,1]) {
      for(let j=0;j<3;j++) box(c,d<0?108+j*2:130,19+j*3,7-2*j,2,'#675a51');
    }
    box(c,117,17,12,12,'#514844'); box(c,119,19,8,8,'#b2a285');
    for(let j=0;j<3;j++) box(c,118+4*j,25,2,6,'#685b4f');
    // Pressure gauge, dial and tick marks.
    const gx=180, gy=24;
    disk(c,gx,gy+3,23,INK); disk(c,gx,gy,23,INK);
    disk(c,gx,gy,21,'#605b64'); disk(c,gx,gy-1,20,'#ac9e93');
    disk(c,gx-1,gy-2,19,'#d0c0ab'); disk(c,gx,gy,18,INK);
    disk(c,gx,gy,16,'#8f7767'); disk(c,gx,gy+1,15,'#bbb098');
    disk(c,gx,gy+3,13,'#d4c6ac');
    for(let j=0;j<=10;j++) {
      const a=(1+j/10)*PI;
      const len=j%5===0?5:3, color=j>7?'#b55548':'#594945';
      line(c,gx+13*Math.cos(a),gy+13*Math.sin(a),gx+(13-len)*Math.cos(a),gy+(13-len)*Math.sin(a),color,2);
    }
    box(c,174,34,13,2,'#75645a');
    // Mint pilot light and chute window. The paper strips move behind the glass.
    corners(c,215,10,22,29,4,INK); corners(c,217,12,18,24,3,'#514a4f');
    corners(c,218,12,16,22,3,'#716368');
    box(c,219,13,13,2,'#93847d'); disk(c,226,24,7,INK);
    corners(c,245,12,83,26,4,INK); corners(c,247,14,79,21,2,'#595661');
    corners(c,248,14,77,19,2,'#38353e'); box(c,249,15,75,3,'#2c2932');
    box(c,251,34,72,2,'#73686a');
    // Small paint chips in the corners stay fixed, including while driving.
    const random=grain(6401);
    for(let i=0;i<26;i++) {
      const x=24+random(307), y=38+random(5);
      if(x>151&&x<209) continue;
      box(c,x,y,1+random(4),1,i%2?'#50484a':'#746a6c');
    }
  }

  function glass(c,step) {
    const colors=['#ffd064','#f6a493','#79c996','#ccc2e0','#9fe3cf','#efdbc4'];
    const random=grain(9177);
    for(let i=0;i<22;i++) {
      const x=3+random(68);
      const y=3+(random(22)+(i%2+1)*step)%24, l=3+random(6);
      const d=i%2?1:-1;
      if(y>15)continue;
      line(c,x,y,x+d*2,MIN(15,y+l),colors[i%6],2);
    }
    for(let i=0;i<36;i++) {
      const x=3+random(67), y=13+random(4);
      const col=colors[random(6)];
      line(c,x,y,x+4,y-(i%2+1),col,2);
    }
    box(c,2,1,71,1,'#6c5966'); box(c,2,2,1,12,'#82727c');
    line(c,8,9,13,4,'#ada2a4',2); line(c,13,10,19,4,'#ada2a4');
  }

  function clock(c,t,drive,clear) {
    let clock=playheads.get(c);
    if(!clock || t<clock.t) {
      clock={t,travel:t*38,rotation:t*5,press:0,empty:-1};
      playheads.set(c,clock);
    }
    const dt=MIN(.1,MAX(0,t-clock.t));
    clock.t=t;
    clock.travel=(clock.travel+dt*(38+drive*245))%BELT_PERIOD;
    clock.rotation=(clock.rotation+dt*(5+drive*54))%16;
    clock.press=(clock.press+dt*48*drive)%24;
    if(clear<=0) clock.empty=-1;
    else if(clock.empty<0) clock.empty=t;
    return clock;
  }

  function emptySignal(c,t,elapsed,lift) {
    // Decompression exposes spring seats. No canvas instructions or faux CTA.
    const spring=stamp(c,'spring'+lift,15,lift+2,ctx=>{
      box(ctx,0,0,15,lift+1,INK); box(ctx,2,0,11,lift+1,'#654958');
      for(let i=0;i<3;i++) {
        const start=ROUND(lift*i/3),end=ROUND(lift*(i+.65)/3);
        line(ctx,2,start,11,end,'#d1ada0',2);
        line(ctx,2,start,11,end,'#fce8b2');
      }
    });
    for(const x of [55,110,158,213]) c.drawImage(spring,x-7,310-lift);
    box(c,33,311,203,2,'#40796a'); box(c,43,311,182,1,MINT);
    if(elapsed<.68) {
      const phase=limit(elapsed/.68);
      c.save();
      c.globalAlpha*=.9*Math.sin(PI*phase);
      // Let the released tray catch light along its mouth, not around the whole field.
      const x=43+ROUND(150*phase);
      box(c,x,311,32,1,'#9ac8a6');
      box(c,x+8,311,16,1,LIGHT);
      c.restore();
    }
    // Two restrained gleams on the rim when the plate has come to rest.
    const light=ROUND((Math.sin(t*2.2)*.5+.5)*163);
    box(c,47+light,311,11,2,'#c3ffe1'); box(c,53+light,311,3,2,'#f6ffcf');
  }

  function board(c, t = 0, drive = 0, clear = 0) {
    t=Number.isFinite(t)?MAX(0,t):0;
    drive=limit(drive); clear=limit(clear);
    const k=clock(c,t,drive,clear);
    c.save();
    c.imageSmoothingEnabled=false;
    const back=stamp(c,'bench',360,400,ctx=>{bench(ctx);drawer(ctx);rails(ctx);tray(ctx);housing(ctx);});
    c.drawImage(back,0,0);
    const elapsed=k.empty<0?0:t-k.empty;
    const lift=ROUND(6*clear+7*Math.sin(clear*PI));
    const felt=stamp(c,'bed',234,287,plate);
    c.drawImage(felt,17,23-lift);
    if(k.empty>=0)emptySignal(c,t,elapsed,lift);

    // One chalk mark on the moving part, legible but quieter than the notes.
    const ribbon=stamp(c,'tread',62,384,tread);
    c.drawImage(ribbon,0,BELT_PERIOD-Math.floor(k.travel),62,288,279,21,62,288);
    box(c,279,21,62,2,'#323134');
    c.lineCap='round'; c.lineJoin='round'; c.lineWidth=2.4;
    c.strokeStyle=drive>.12?'#e9d9b1':'#c2b697';
    c.beginPath(); c.moveTo(302,143); c.lineTo(310,150.5); c.lineTo(318,143); c.stroke();
    const frame=Math.floor(k.rotation);
    c.drawImage(stamp(c,'rear'+frame,332,19,ctx=>shaft(ctx,frame,false)),0,0,180,19,166,316,180,19);
    c.restore();
  }

  function front(c,t=0,drive=0) {
    const clock=playheads.get(c), step=clock?Math.floor(clock.rotation):0;
    drive=limit(drive);
    c.save(); c.imageSmoothingEnabled=false;
    c.drawImage(stamp(c,'jaw'+step,332,19,ctx=>shaft(ctx,step,true)),0,0,180,19,166,333,180,19);
    // Re-space the front casting instead of squashing the circular gauge,
    // teeth and end caps. Only the louvres and glass change width.
    const face=stamp(c,'face',360,54,labelPlate);
    c.drawImage(face,0,0,26,54,152,346,26,54);
    c.drawImage(face,26,0,76,54,178,346,37,54);
    c.drawImage(face,154,0,88,54,215,346,88,54);
    c.drawImage(face,242,0,92,54,303,346,31,54);
    c.drawImage(face,334,0,26,54,334,346,26,54);
    const bits=clock?Math.floor(clock.press):0;
    c.drawImage(stamp(c,'slivers'+bits,76,18,ctx=>glass(ctx,bits)),305,15+346,26,18);
    const pressure=ROUND(32*Math.sqrt(drive));
    const needle=stamp(c,'needle'+pressure,30,20,ctx=>{
      const a=PI*(1.12+.74*pressure/32);
      line(ctx,14,15,14+12*Math.cos(a),15+12*Math.sin(a),'#752c30',3);
      line(ctx,14,14,14+12*Math.cos(a),14+12*Math.sin(a),'#ef4d31',2);
      disk(ctx,14,15,3,INK); disk(ctx,14,15,2,'#d29058');
      box(ctx,13,14,2,1,'#ffeaac');
    });
    const lamp=stamp(c,drive>.15?'hot':'cool',11,11,ctx=>{
      disk(ctx,5,5,5,drive>.15?'#a64731':'#4c5e50');
      disk(ctx,5,4,4,drive>.15?'#e99160':'#74816a');
      box(ctx,3,2,4,2,drive>.15?'#f8c38c':'#a89f87');
    });
    c.drawImage(needle,227,357);
    c.drawImage(lamp,282,365);
    c.restore();
  }

  const art=Object.freeze({board,money,front});
  root.Art=art;
  if(typeof module!=='undefined'&&module.exports)module.exports=art;
})(globalThis);
