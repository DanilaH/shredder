// Standalone pixel-art workshop. All artwork is constructed here; no scans, fonts, or network needed.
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
  const GOLD = ['#6f351b','#a45821','#ce7924','#f7ab3c','#ffce54','#ffe58c','#fffadb'];
  const STEEL = ['#3b364a','#62576a','#847789','#b2a4ad','#d1c8c4','#ede2cb','#fffbe5'];
  const NICKEL = ['#342e49','#4b526f','#76879e','#9eafc6','#c5d5e1','#e2f4ed','#fffef1'];
  function twig(c, x, y, flip, color) {
    function px(a,b,w=1,h=1) { box(c, x + flip*a - (flip<0?w-1:0), y+b,w,h,color); }
    px(0,0,4); px(4,-1,2); px(6,-2,2); px(8,-3,2); px(10,-5,1,2);
    px(11,-7,1,3); px(11,-10,2,3); px(10,-8,1,2);
    px(8,-6,2); px(7,-7,2); px(7,-8); px(8,-5);
    px(5,-4,1,2); px(4,-5,2); px(3,-5);
    px(5,0,3); px(8,-1,2); px(9,-2);
  }
  function coinStamp(c, code) {
    const r=(COIN_DIAMETER[code]-1)/2;
    const rubles=Math.abs(code)>=100;
    const value=String(rubles ? Math.abs(code)/100 : code);
    const gold = code === 10 || code === 50 || code === -1000;
    const p=gold ? GOLD : rubles ? NICKEL : STEEL;
    const cx=23, cy=21;
    // Short milled edge and ink outline underneath the face.
    disk(c,cx,cy+3,r,INK); disk(c,cx,cy+2,r-1,p[0]); disk(c,cx,cy+1,r-1,p[2]);
    for(let x=-r+3; x<r; x+=3) {
      const y=Math.floor(Math.sqrt(r*r-x*x));
      box(c,cx+x,cy+y-1,1,3,p[1]);
      box(c,cx+x-1,cy+y-1,1,2,p[4]);
    }
    disk(c,cx,cy,r,INK); disk(c,cx,cy,r-2,p[2]); disk(c,cx-1,cy-1,r-3,p[5]);
    disk(c,cx,cy,r-4,p[1]); disk(c,cx,cy+1,r-5,p[4]);
    const q=r-5;
    for(let y=-q; y<=q; y++) {
      const dx=Math.floor(Math.sqrt(q*q-y*y));
      for(let x=-dx;x<=dx;x++) {
        const l=x-y*0.77;
        let tone=l < -11?3 : l < -6?4 : l < -3?5 : l < 7?4 : l<11?3:4;
        if (y< -q+3 || y>q-2) tone--;
        box(c,cx+x,cy+1+y,1,1,p[tone]);
      }
    }
    // Glints and punched marks on the raised rim.
    for(let i=0;i<32;i++) {
      const a=i*PI/16;
      box(c,cx+Math.cos(a)*(r-3),cy+Math.sin(a)*(r-3),1,1,i>15?p[6]:p[1]);
    }
    box(c,cx-5,cy-r+2,9,1,p[6]); box(c,cx-r+2,cy-4,1,6,p[6]);
    const sx=value.length===1 && rubles ? 3:2;
    const sy=2, ty=cy-10-(rubles?2:0);
    const tx=cx - Math.floor(digitsWidth(value,sx)/2) - (rubles && value.length===1 ? 2:0);
    // Relief numeral, unit, and two branch / single curved branch variations.
    type(c,value,tx-1,ty-1,p[6],sx,sy,1);
    type(c,value,tx+1,ty+1,p[2],sx,sy,1);
    type(c,value,tx,ty,p[0],sx,sy,1);
    const branchY=cy+q-1;
    if (!rubles) {
      // Small coins have only a couple of spare pixels beyond the unit.
      // Keep the paired stems around those letters, not on top of them.
      for (const d of [-1,1]) {
        for(let i=0; i<22; i++) {
          const a=.16+i*.068;
          const x=cx+d*ROUND((q+.5)*Math.cos(a)), y=cy+ROUND((q+.5)*Math.sin(a));
          box(c,x,y,1,1,p[6]); box(c,x,y+1,1,1,p[1]);
        }
        box(c,cx+d*(q-2),cy+3,1,3,p[1]); box(c,cx+d*(q-3),cy+4,1,1,p[1]);
        box(c,cx+d*(q-5),cy+10,1,2,p[1]);
      }
    } else {
      twig(c,cx+1,branchY-1,1,p[6]); twig(c,cx+1,branchY,1,p[1]);
      line(c,cx-8,branchY-2,cx-5,branchY,p[1]);
      box(c,cx-6,branchY,6,1,p[1]); box(c,cx-4,branchY-2,4,1,p[2]);
      box(c,cx+q-2,cy-5,1,6,p[1]); box(c,cx+q-3,cy,2,3,p[1]);
      box(c,cx+q-5,cy-3,2,2,p[1]); box(c,cx+q-4,cy-2,1,3,p[1]);
    }
    const unit=rubles?'РУБ':'КОП', uy=ty+15;
    corners(c,cx-8,uy-1,16,7,2,p[5]);
    type(c,unit,cx-7,uy,p[0]);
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
    const slip = !!PAPER[kop], face=cashShape(c,kop);
    const n=stack>=8 ? 3 : stack>=3 ? 2 : stack>=2 ? 1 : 0;
    const r=(COIN_DIAMETER[kop]-1)/2;
    const shade=stamp(c,'s'+(slip?'note':r),slip?80:49,slip?42:49,ctx=>{
      if (slip) corners(ctx,0,0,80,42,5,INK);
      else disk(ctx,24,24,r+1,INK);
    });
    c.save();
    c.translate(x,y); c.scale(scale,scale);
    const alpha=c.globalAlpha, lift=held?7:0;
    c.imageSmoothingEnabled=false;
    c.save(); c.translate(1+lift*0.5,2+lift+n);
    c.rotate(rotation); c.globalAlpha=alpha*(held?0.36:0.48);
    c.drawImage(shade,slip?-40:-24,slip?-21:-24);
    c.restore();
    c.save(); c.rotate(rotation);
    if (held) {
      const edge=stamp(c,'h'+(slip?'note':r),slip?82:51,slip?44:51,ctx=>{
        if(slip) { corners(ctx,0,0,82,44,6,MINT);corners(ctx,1,1,80,42,5,LIGHT); }
        else { disk(ctx,25,25,r+3,MINT);disk(ctx,25,25,r+2,LIGHT); }
      });
      c.drawImage(edge,slip?-41:-25,slip?-22:-25);
    }
    // Draw only the exposed edges rather than several opaque banknotes.
    if (n>0) {
      const amount=n*2;
      if(slip) {
        const edge=stamp(c,'seam'+n,76,30+amount,ctx=>{
          corners(ctx,0,0,76,30+amount,3,INK);
          for(let j=0;j<n;j++) box(ctx,2,30+j*2,72,1,LIGHT);
        });
        c.drawImage(edge,-38,-11);
      } else {
        const edge=stamp(c,'e'+kop+'-'+n,47,52,ctx=>{
          const col=kop===10||kop===50||kop===-1000?GOLD:NICKEL;
          disk(ctx,23,23+amount,r,INK);
          for(let j=n;j>0;j--) {
            disk(ctx,23,23+2*j,r-1,col[2]);
            disk(ctx,23,22+2*j,r-1,col[0]);
          }
        });
        c.drawImage(edge,-23,-22);
      }
    }
    // Two-density source + bilinear rotation keeps glyphs on one-pixel
    // portrait canvases from losing stems as a note tilts in the air.
    c.imageSmoothingEnabled=true;
    if(slip) c.drawImage(face,-38,-19,76,38);
    else c.drawImage(face,-23,-22,47,47);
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
    const random=grain(0xc3b), colors=['#b6683d','#ae5b35','#a95136','#b55f37','#ad5b37'];
    box(c,0,0,360,400,'#5c342d');
    for(let i=0;i<7;i++) {
      const y=i*54-8;
      box(c,0,y,360,51,colors[i%5]); box(c,0,y+1,360,2,'#db8953');
      box(c,0,y+49,360,2,'#85412f');
      for(let j=0;j<55;j++) {
        const x=random(360), ry=y+3+random(45), w=5+random(45), h=1+random(2);
        box(c,x,ry,w,h,random(3)?'#92452e':'#d5844d');
        if (random(2)) box(c,x+w-2,ry-2,5+random(15),h,'#99462d');
      }
    }
    for(const x of [1,259,350]) {
      box(c,x,0,2,318,'#d98a50');
      box(c,x+4,0,1,318,'#64302b');
    }
  }

  function drawer(c) {
    // Recess, polished lip, inner frame and a dark felt pressure plate.
    corners(c,3,3,262,325,8,INK); corners(c,6,6,256,318,6,'#7a392b');
    corners(c,6,6,256,311,6,'#b96836'); corners(c,7,6,253,308,6,'#ed9a4d');
    box(c,14,6,237,2,'#ffcf7f'); box(c,6,14,2,289,'#fbbe6d');
    box(c,259,15,2,296,'#87382e');
    const random=grain(112);
    for (let i=0;i<48;i++) {
      const y=18+random(266);
      box(c,i%2?8:256,y,1+random(2),2+random(11),i%2?'#cf773e':'#c16435');
    }
    corners(c,11,11,246,306,6,INK);
    corners(c,13,13,242,299,5,'#34242d');
    corners(c,14,16,240,296,5,'#5f322b');
    box(c,18,17,232,5,'#48282a'); box(c,14,24,3,282,'#763d2d');
    box(c,251,21,3,283,'#844230');
    for(let j=0;j<6;j++) {
      box(c,15+j,17+j,2,3,INK); box(c,252-j,17+j,2,3,INK);
    }
  }

  function plate(c) {
    const random=grain(0xb8e);
    corners(c,0,0,234,287,5,'#281e2c');
    corners(c,2,2,230,283,4,'#174043');
    corners(c,4,5,226,278,4,'#21605a');
    corners(c,5,9,224,274,4,'#286b60');
    corners(c,7,12,220,268,4,'#2b7165');
    box(c,7,279,219,2,'#3e8370');
    box(c,227,14,1,264,'#448371');
    // Stitched perimeter and gently woven twill. Only painted once.
    for(let y=18; y<269; y+=6) {
      box(c,10,y,1,3,'#5c9480'); box(c,223,y,1,3,'#5c9480');
    }
    for(let x=16; x<220; x+=6) {
      box(c,x,15,3,1,'#5c9480'); box(c,x,274,3,1,'#5c9480');
    }
    for(let i=0;i<1750;i++) {
      const x=6+random(221), y=11+random(266);
      const color=i%3?'#306c5f':'#377965';
      box(c,x,y,1+random(3),1,color);
      if (i%6===0) box(c,x+1,y-1,1,1,color);
    }
    // Worn maker's mark: a little folded winged sheet, embossed in the felt.
    for(let pass=0;pass<2;pass++) {
      const col=pass?'#246255':'#377e6a', ox=117, oy=140-pass;
      const stroke=(x,y,xx,yy,w=2)=>line(c,ox+x,oy+y,ox+xx,oy+yy,col,w);
      for(const d of [-1,1]) {
        for(let j=0;j<3;j++) {
          stroke(d*22,-5+j*6,d*(39-j*5),-5+j*6);
          stroke(d*(39-j*5),-5+j*6,d*(43-j*5),-9+j*6);
        }
      }
      stroke(-15,-21,5,-21); stroke(6,-21,15,-12); stroke(15,-12,15,14);
      stroke(5,-21,5,-12); stroke(5,-12,15,-12); stroke(-15,-21,-15,14);
      for(let j=0; j<3; j++) stroke(-8,-7+j*5,7-(j%2)*3,-7+j*5);
      for(let j=0; j<5; j++) stroke(-12+6*j,9,-12+6*j,18+3*(j%2));
    }
  }

  function rails(c) {
    // Channel is only 62 px wide: the rails stay visible behind the largest bill.
    corners(c,267,3,87,324,8,INK); corners(c,270,6,81,316,6,'#665166');
    corners(c,270,6,81,307,6,'#a095a0'); corners(c,275,11,71,309,4,INK);
    for(const x of [270,346]) {
      box(c,x,15,4,296,'#716477'); box(c,x,16,1,295,'#d5c3ad');
      for(let j=0;j<5;j++) {
        const y=35+j*57;
        box(c,x,y,4,16,'#443745'); box(c,x,y+1,3,12,'#b17747');
        box(c,x,y+1,2,5,'#ffcd70');
      }
    }
    // Capstan: drum axis, shadow and little brass bearings.
    corners(c,272,7,76,17,4,INK); corners(c,275,9,70,12,3,'#625466');
    box(c,278,10,64,5,'#bbaeb0'); box(c,280,10,60,2,'#f5e5c1');
    for(const x of [284,335]) {
      box(c,x,9,3,11,'#54404d'); box(c,x+2,10,1,7,'#f9c786');
    }
    for(const x of [274,346]) {
      corners(c,x-5,9,11,16,3,INK); corners(c,x-4,10,9,12,2,'#d0954f');
      screw(c,x,14,true,x>300);
    }
    box(c,275,307,70,9,INK); box(c,279,310,62,4,'#9d785d');
  }

  const BELT_PERIOD=96;
  function tread(c) {
    const random=grain(991);
    box(c,0,0,62,384,'#433746');
    for(let j=0;j<24;j++) {
      const y=j*16;
      box(c,0,y,62,2,'#2b2231'); box(c,0,y+2,62,1,'#675567');
      box(c,0,y+3,62,9,'#514558'); box(c,1,y+3,3,9,'#342c3a');
      box(c,58,y+3,3,9,'#342c3a'); box(c,7,y+3,1,11,'#483b50');
      box(c,54,y+3,1,11,'#483b50');
      for(let k=0;k<4;k++) {
        const x=8+random(36);
        box(c,x,y+4+random(7),2+random(8),1,'#584c5a');
      }
      for (const x of [4,56]) {
        box(c,x,y+6,2,3,'#322b3b'); box(c,x,y+6,2,1,'#877682');
      }
    }
    for (let i=0;i<4;i++) {
      const y=i*BELT_PERIOD+29;
      for (let j=0;j<2;j++) {
        for(let x=-18; x<19; x++) {
          const yy=y+12*j-Math.floor(Math.abs(x)*.55);
          box(c,31+x,yy,1,10,'#372934'); box(c,31+x,yy+1,1,7,j?'#f4b34d':'#ad7548');
          box(c,31+x,yy+1,1,1,j?'#ffe29c':'#d68c52');
          box(c,31+x,yy+6,1,1,j?'#c1763f':'#8d5646');
        }
      }
    }
    box(c,0,0,2,384,'#2a2332'); box(c,60,0,2,384,'#2a2332');
  }

  function housing(c) {
    // Black throat and pivot hubs. The blades are two separate, moving layers.
    corners(c,1,311,358,68,7,INK); corners(c,4,314,352,59,6,'#703a3b');
    corners(c,7,315,346,46,5,INK);
    for(const x of [2,345]) {
      corners(c,x,318,13,29,3,INK); corners(c,x+2,319,9,26,2,'#ad5d35');
      box(c,x+3,321,6,14,'#ffa645'); box(c,x+3,321,2,18,'#ffdf89');
      screw(c,x+6,327,true,x>120);
    }
  }

  function shaft(c,step,front) {
    // Interleaving discs with a travelling notch. The row gradients run
    // toward one another: pressure is always read as inward, never as a saw.
    const metal=['#362c3c','#49394b','#605568','#8a7f8e','#ad9eac','#e3cfb7',
      '#fff0ce','#d8c7ba','#bcaeb3','#8a7f8e','#908499','#62566a','#534354','#403445','#342b38'];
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
        strip(x,dy,12,3,'#514152'); strip(x+1,dy,10,1,INK);
        strip(x+1,dy+2,10,1,'#ffebc9');
        strip(x+2,dy+3,8,1,'#b8a9b7');
      }
    }
  }

  function labelPlate(c) {
    corners(c,0,2,360,52,8,INK);
    corners(c,3,3,354,48,6,'#7f2c34'); corners(c,3,3,354,41,5,'#b33737');
    corners(c,4,4,352,34,5,'#e65342'); corners(c,6,5,348,25,4,'#ed6344');
    box(c,9,4,341,3,'#ffbd71'); box(c,6,8,2,25,'#fa8f54');
    box(c,10,39,340,2,'#922d33'); box(c,11,45,338,1,'#c44338');
    box(c,15,48,325,2,'#532536');
    // Bolted side caps, painted steel lip with short warning stripes.
    for(const x of [1,336]) {
      corners(c,x,5,23,44,4,INK); corners(c,x+2,7,19,38,3,'#693342');
      corners(c,x+2,7,19,33,3,'#ac4537'); box(c,x+3,10,2,24,'#f6824a');
      box(c,x+5,7,13,2,'#ffac61');
      for(const y of [14,32]) screw(c,x+11,y,false,y===14);
    }
    for(const x of [31,263]) {
      corners(c,x,1,66,10,2,INK);
      for(let j=0;j<4;j++) {
        const xx=x+3+j*15;
        for(let k=0;k<6;k++) {
          const left=xx+(x>100?5-k:k);
          box(c,left,3+k,8,1,k===0?'#ffe389':k===5?'#cc7030':'#ffb738');
        }
      }
    }
    // Left louvres have an upper shadow and a polished lower edge.
    for(let j=0;j<3;j++) {
      const y=16+j*7;
      corners(c,36,y,58,6,2,'#ff9c50'); corners(c,36,y-1,58,6,2,'#9c3434');
      corners(c,37,y,56,4,1,INK); box(c,40,y+3,50,1,'#554051');
    }
    // A small plate with the maker's wing mark duplicated from the felt.
    corners(c,102,11,43,27,4,INK); corners(c,104,13,39,22,3,'#d9913c');
    corners(c,105,13,37,19,3,'#ffcc68'); box(c,107,14,32,2,'#ffe395');
    for (const d of [-1,1]) {
      for(let j=0;j<3;j++) box(c,d<0?108+j*2:130,19+j*3,7-2*j,2,'#7a3b32');
    }
    box(c,117,17,12,12,'#753332'); box(c,119,19,8,8,'#fff1b6');
    for(let j=0;j<3;j++) box(c,118+4*j,25,2,6,'#783531');
    // Pressure gauge, dial and tick marks.
    const gx=180, gy=24;
    disk(c,gx,gy+3,23,INK); disk(c,gx,gy,23,INK);
    disk(c,gx,gy,21,'#7e6471'); disk(c,gx,gy-1,20,'#d3b6a3');
    disk(c,gx-1,gy-2,19,'#ffeac0'); disk(c,gx,gy,18,INK);
    disk(c,gx,gy,16,'#ca8a54'); disk(c,gx,gy+1,15,'#ffe4a2');
    disk(c,gx,gy+3,13,'#fff1bc');
    for(let j=0;j<=10;j++) {
      const a=(1+j/10)*PI;
      const len=j%5===0?5:3, color=j>7?'#cf3627':'#563239';
      line(c,gx+13*Math.cos(a),gy+13*Math.sin(a),gx+(13-len)*Math.cos(a),gy+(13-len)*Math.sin(a),color,2);
    }
    box(c,174,34,13,2,'#885249');
    // Mint pilot light and chute window. The paper strips move behind the glass.
    corners(c,215,10,22,29,4,INK); corners(c,217,12,18,24,3,'#723642');
    corners(c,218,12,16,22,3,'#967075');
    box(c,219,13,13,2,'#e1ac83'); disk(c,226,24,7,INK);
    corners(c,245,12,83,26,4,INK); corners(c,247,14,79,21,2,'#534359');
    corners(c,248,14,77,19,2,'#302536'); box(c,249,15,75,3,'#211924');
    box(c,251,34,72,2,'#8e6b68');
    // Small paint chips in the corners stay fixed, including while driving.
    const random=grain(6401);
    for(let i=0;i<26;i++) {
      const x=24+random(307), y=38+random(5);
      if(x>151&&x<209) continue;
      box(c,x,y,1+random(4),1,i%2?'#912a34':'#f27b47');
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
      // Frame the receipt and refill action without drawing over either.
      const y=262-ROUND(222*phase);
      for(const x of [26,239]) {
        box(c,x,39,3,250,MINT);
        box(c,x,y,3,26,LIGHT);
      }
      for(const row of [33,294]) box(c,34,row,200,2,MINT);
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
    const back=stamp(c,'bench',360,400,ctx=>{bench(ctx);drawer(ctx);rails(ctx);housing(ctx);});
    c.drawImage(back,0,0);
    const elapsed=k.empty<0?0:t-k.empty;
    const lift=ROUND(6*clear+7*Math.sin(clear*PI));
    const felt=stamp(c,'bed',234,287,plate);
    c.drawImage(felt,17,23-lift);
    if(k.empty>=0)emptySignal(c,t,elapsed,lift);
    // Keep the four drawer clips in front of the rising plate.
    const clip=stamp(c,'keeper',23,18,ctx=>{
      corners(ctx,0,0,23,18,3,INK); corners(ctx,2,2,19,14,2,'#a55c27');
      corners(ctx,2,2,19,11,2,'#fabc4d'); box(ctx,4,2,15,2,'#ffe899');
      screw(ctx,11,7,true,false);
    });
    for(const x of [6,239])for(const y of [6,295])c.drawImage(clip,x,y);
    const ribbon=stamp(c,'tread',62,384,tread);
    c.drawImage(ribbon,0,BELT_PERIOD-Math.floor(k.travel),62,288,279,21,62,288);
    box(c,279,21,62,2,'#302532');
    const frame=Math.floor(k.rotation);
    c.drawImage(stamp(c,'rear'+frame,332,19,ctx=>shaft(ctx,frame,false)),14,316);
    c.restore();
  }

  function front(c,t=0,drive=0) {
    const clock=playheads.get(c), step=clock?Math.floor(clock.rotation):0;
    drive=limit(drive);
    c.save(); c.imageSmoothingEnabled=false;
    c.drawImage(stamp(c,'jaw'+step,332,19,ctx=>shaft(ctx,step,true)),14,333);
    c.drawImage(stamp(c,'face',360,54,labelPlate),0,346);
    const bits=clock?Math.floor(clock.press):0;
    c.drawImage(stamp(c,'slivers'+bits,76,18,ctx=>glass(ctx,bits)),248,15+346);
    const pressure=ROUND(32*Math.sqrt(drive));
    const needle=stamp(c,'needle'+pressure,30,20,ctx=>{
      const a=PI*(1.12+.74*pressure/32);
      line(ctx,14,15,14+12*Math.cos(a),15+12*Math.sin(a),'#752c30',3);
      line(ctx,14,14,14+12*Math.cos(a),14+12*Math.sin(a),'#ef4d31',2);
      disk(ctx,14,15,3,INK); disk(ctx,14,15,2,'#d29058');
      box(ctx,13,14,2,1,'#ffeaac');
    });
    const lamp=stamp(c,drive>.15?'hot':'cool',11,11,ctx=>{
      disk(ctx,5,5,5,drive>.15?'#f17d36':'#30876e');
      disk(ctx,5,4,4,drive>.15?'#ffce56':MINT);
      box(ctx,3,2,4,2,'#fffcc6');
    });
    c.drawImage(needle,166,357);
    c.drawImage(lamp,221,365);
    c.restore();
  }

  const art=Object.freeze({board,money,front});
  root.Art=art;
  if(typeof module!=='undefined'&&module.exports)module.exports=art;
})(globalThis);
