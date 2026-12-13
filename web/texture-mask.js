/* Optional render-only silhouette profile. No source edits, remote fetches, pixel
   reads or brightness keys in gameplay. Unknown/replaced images stay intact. */
((root)=>{
  'use strict';
  const unit=n=>Number.isFinite(n)&&n>=0&&n<=1;
  const valid=p=>p&&typeof p.id==='string'&&p.id.length<100&&
    /^[a-f0-9]{64}$/.test(p.sourceSha)&&/^[a-f0-9]{1,8}$/.test(p.tag)&&
    Number.isInteger(p.w)&&p.w>0&&Number.isInteger(p.h)&&p.h>0&&
    [p.sx,p.sy,p.sw,p.sh].every(unit)&&p.sw>0&&p.sh>0&&
    p.sx+p.sw<=1.000002&&p.sy+p.sh<=1.000002&&
    (p.geometry==='ellipse'||p.geometry==='rectangle')&&
    (!p.clip||Array.isArray(p.clip)&&p.clip.length>=3&&p.clip.length<=256&&
      p.clip.every(pt=>Array.isArray(pt)&&pt.length===2&&pt.every(unit)));
  // Verify the complete immutable bytes by SHA-256 at packaging. In the hot
  // path, match the data URI once, cache by element and refuse stale geometry.
  function signature(text){
    let h=0x811c9dc5;
    for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);
    return (h>>>0).toString(16);
  }
  function create(profiles=[]) {
    const index=new Map(),cache=new WeakMap();
    for(const r of profiles){
      if(!valid(r))continue;
      if(!r.clip&&r.geometry==='rectangle'&&r.sx===0&&r.sy===0&&r.sw===1&&r.sh===1)continue;
      index.set(r.id,Object.freeze({...r}));
    }
    function lookup(img,id){
      const row=index.get(id)||index.get('exhibit:'+id);
      if(!row||!img)return null;
      const active=cache.get(img),uri=img.getAttribute?.('src')||img.src;
      if(active&&active.uri===uri&&active.row===row)return active.ok?row:null;
      if(typeof uri!=='string'||!uri.startsWith('data:image/'))return null;
      const ok=signature(uri)===row.tag;
      cache.set(img,{uri,row,ok});return ok?row:null;
    }
    const pct=n=>Number((n*100).toFixed(4))+'%';
    const clipSpec=p=>p.clip?'polygon('+p.clip.map(([x,y])=>pct(x)+' '+pct(y)).join(',')+')':
      p.geometry==='ellipse'?'ellipse('+pct(p.sw/2)+' '+pct(p.sh/2)+' at '+pct(p.sx+p.sw/2)+' '+pct(p.sy+p.sh/2)+')':
      'inset('+[p.sy,Math.max(0,1-p.sx-p.sw),Math.max(0,1-p.sy-p.sh),p.sx].map(pct).join(' ')+')';
    function apply(img,id){
      const row=lookup(img,id);
      if(!row){
        if(img?.classList?.contains('shred-texture-masked')){
          img.classList.remove('shred-texture-masked','shred-texture-coin','shred-texture-paper');
          img.style.removeProperty('clip-path');
        }
        return false;
      }
      const coin=row.geometry==='ellipse';
      img.classList.add('shred-texture-masked');
      img.classList.toggle('shred-texture-coin',coin);
      img.classList.toggle('shred-texture-paper',!coin);
      img.style.clipPath=clipSpec(row);
      return true;
    }
    function draw(ctx,img,id,x,y,w,h){
      const p=lookup(img,id);
      if(!p)return false;
      if(img.naturalWidth&&img.naturalHeight&&(img.naturalWidth!==p.w||img.naturalHeight!==p.h))return false;
      ctx.save();
      try{
        const shape=root.Path2D?new root.Path2D():ctx;
        if(shape===ctx)ctx.beginPath();
        if(p.clip){
          const [start,...rest]=p.clip;
          shape.moveTo(x+start[0]*w,y+start[1]*h);
          for(const [u,v] of rest)shape.lineTo(x+u*w,y+v*h);
          shape.closePath();
        }else if(p.geometry==='ellipse'){
          shape.ellipse(x+(p.sx+p.sw/2)*w,y+(p.sy+p.sh/2)*h,p.sw*w/2,p.sh*h/2,0,0,Math.PI*2);
        }else shape.rect(x+p.sx*w,y+p.sy*h,p.sw*w,p.sh*h);
        if(shape===ctx)ctx.clip();else ctx.clip(shape);
        ctx.drawImage(img,x,y,w,h);
      }finally {ctx.restore();}
      return true;
    }
    return Object.freeze({apply,draw});
  }
  root.ShredTexture=create(root.ShredTextureProfile||[]);
  if(typeof module==='object')module.exports={create,signature,valid};
})(globalThis);
