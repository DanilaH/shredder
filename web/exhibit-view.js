/* A local, modal presentation of one exhibit. No writes, player assets or network. */
((root)=>{
'use strict';
const labels={field:'К полю',rack:'К лотку',catalog:'К каталогу',album:'В альбом',shelf:'К подборке',inbox:'К стопке'};
function shortStory(value, limit=148) {
  const s=String(value||'').trim();if(s.length<=limit)return s;
  const units=s.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g)||[];
  const first=units[0]?.trim()||'';
  return first&&first.length<=limit?first:'';
}
function uri(x){return typeof x==='string'&&/^data:image\/(?:png|jpeg|webp);base64,/.test(x)?x:null;}
function open(args){
  const {body,show,back,id='exhibit-card',read,origin='catalog',replace=false,fromId,
    justClaimed=false,onClaim,returnId='exhibit-return'}=args;
  if(!body||!show||!back||typeof read!=='function')return false;
  const doc=body.ownerDocument;
  let newCard=justClaimed===true, revealPassport=false;
  let activeImage=0;
  const x=(tag,cls,text,key)=>{
    const a=doc.createElement(tag);if(cls)a.className=cls;if(text!=null)a.textContent=String(text);if(key)a.id=key;return a;
  };
  const button=(label,fn,id,cls='secondary')=>{
    const b=x('button',cls,label,id);b.type='button';
    if(fn)b.addEventListener('click',fn);else b.disabled=true;return b;
  };
  const getShots=d=>(Array.isArray(d.shots)?d.shots:[]).filter(p=>uri(p?.src)).slice(0,2);
  function image(shot,kind,record,eager=true){
    const a=x('img','ev-photo'+(kind==='coin'?' ev-coin':' ev-note'));
    a.alt='';a.decoding='async';a.loading=eager?'eager':'lazy';a.draggable=false;
    a.setAttribute('src',shot.src);root.ShredTexture?.apply(a,shot.textureId||record.key);
    const ratio=(w,h)=>{
      if(Number.isFinite(w)&&Number.isFinite(h)&&w>0&&h>0)a.style.setProperty('--ev-ratio',String(w/h));
    };
    if(shot.width&&shot.height){a.width=shot.width;a.height=shot.height;ratio(shot.width,shot.height);}
    else a.addEventListener('load',()=>ratio(a.naturalWidth,a.naturalHeight),{once:true});
    return a;
  }
  function artMount(p,d,shot){
    if(shot){
      const a=image(shot,d.kind,d);
      a.addEventListener('error',()=>{
        p.replaceChildren(x('p','ev-media-note','Снимок недоступен.'));
      },{once:true});
      p.append(a);return;
    }
    const value=d.draw?.();
    if(value?.nodeType){
      p.append(value,x('span','ev-media-note','Игровая иллюстрация'));
    }
  }
  function zoom(d){
    show('Снимок: '+d.name,()=>{
      const shots=getShots(d),card=x('section','ev ev-zoom',null,'exhibit-zoom');
      const title=x('h2','ev-title',d.name,'exhibit-zoom-title');title.tabIndex=-1;
      const mount=x('div','ev-surface ev-zoom-surface',null,'exhibit-zoom-image');
      const side=x('p','ev-side',null,'exhibit-side');
      const control=x('div','ev-sides');
      function update(){
        mount.replaceChildren();artMount(mount,d,shots[activeImage]||shots[0]);
        const p=shots[activeImage]||shots[0];
        if(p?.side)side.textContent=String(p.side);
        else side.textContent='';
        for(const [i,node] of [...control.children].entries())node.setAttribute('aria-pressed',String(i===activeImage));
      }
      // Even metadata for a sides control does not confer permission to fake
      // a reverse. Only enable if separately supplied, distinct saved images.
      if(shots.length===2&&shots[0].src!==shots[1].src)
        shots.forEach((shot,i)=>control.append(button(shot.side||(i?'Сторона 2':'Сторона 1'),()=>{activeImage=i;update();},'exhibit-side-'+i)));
      card.append(title,mount,side);
      if(control.children.length)card.append(control);
      const foot=x('div','ev-foot');foot.append(button('К экспонату',back,'exhibit-zoom-back','action'));card.append(foot);
      body.append(card);update();
    },false,{kind:'exhibit-zoom',firstFocus:'exhibit-zoom-title',fromId:'exhibit-photo'});
  }
  function render(){
    const d=read();if(!d)return;
    const shots=getShots(d),main=shots[0],fresh=justClaimed===true&&d.owned&&!d.archived;
    const group=x('section','ev'+(d.archived?' ev-archive':'')+(fresh&&newCard?' ev-arrival':''),null,id);
    group.dataset.key=d.key;group.dataset.origin=origin;
    const context=x('p','ev-context',null,'exhibit-context');
    if(fresh)context.append(x('span','ev-fresh','Новая находка'));
    else if(d.archived)context.append(x('span','ev-folder','Архивная карточка'));
    else if(d.reference)context.append(x('span','ev-folder','Справка'));
    if(d.face||d.year)context.append(x('span','ev-face',[d.face,d.year].filter(Boolean).join(' · ')));
    group.append(context);
    if(!d.archived&&(main||d.draw)){
      const view=main?button(null,()=>zoom(d),'exhibit-photo','ev-surface ev-photo-key cv-hero'):
        x('div','ev-surface ev-rendered cv-hero');
      if(main){view.setAttribute('aria-label','Увеличить снимок: '+d.name);view.title='Увеличить снимок';}
      artMount(view,d,main);
      if(main){const z=x('span','ev-magnify','⌕');z.setAttribute('aria-hidden','true');view.append(z);}
      group.append(view);
    }
    const title=x('h2','ev-title cv-title',d.name,'exhibit-title');title.tabIndex=-1;group.append(title);
    const visibleStatus=d.pending||d.archived||d.reference||d.next;
    const status=x('p','ev-status'+(visibleStatus?'':' ev-sr'),d.status,'catalog-status');
    group.append(status);
    const fun=shortStory(d.fact);
    if(fun&&!d.reference)group.append(x('p','ev-fact',fun,'exhibit-fact'));
    if(d.progress)group.append(x('p','ev-series',d.progress,'exhibit-series'));
    if(d.pending&&typeof onClaim==='function'){
      const take=button(d.claimText||'Забрать из лотка',()=>{
        take.disabled=true;
        if(onClaim()!==true){take.disabled=false;status.textContent='Не удалось забрать. Состояние лотка изменилось.';}
      },'catalog-claim','action');group.append(take);
    }
    const props=(d.facts||[]).filter(x=>x?.[0]&&x[1]!=null&&String(x[1]).trim()!=='');
    if(props.length||d.credit||d.source||d.addendum||d.archived){
      const release=x('div','ev-passport-body',null,'exhibit-passport-body');
      const cap=button('Паспорт',()=>{
        revealPassport=!revealPassport;
        cap.setAttribute('aria-expanded',String(revealPassport));release.hidden=!revealPassport;
      },'exhibit-passport','ev-passport');
      cap.setAttribute('aria-controls',release.id);cap.setAttribute('aria-expanded',String(revealPassport));release.hidden=!revealPassport;
      const more=x('span','ev-chevron','⌄');more.setAttribute('aria-hidden','true');cap.append(more);
      if(d.archived)release.append(x('p','ev-credit','Карточка выпуска. Фотография не приложена.'));
      if(d.addendum)release.append(x('p','ev-credit',d.addendum));
      if(props.length){
        const spec=x('dl','ev-spec');
        for(const [label,value] of props)spec.append(x('dt',null,label),x('dd',null,value));
        release.append(spec);
      }
      const src=typeof d.source==='function'?d.source():d.source;
      if(src?.nodeType)release.append(src);else if(src)release.append(x('p','ev-credit',src));
      if(d.credit)release.append(x('p','ev-credit',d.credit));
      group.append(cap,release);
    }
    const foot=x('div','ev-foot');foot.append(button(labels[origin]||'Назад',back,returnId,'action'));group.append(foot);
    body.append(group);newCard=false;
  }
  const d=read();if(!d)return false;
  show(d.name,render,replace,{kind:'exhibit',firstFocus:'exhibit-title',fromId});
  return true;
}
const api=Object.freeze({open,shortStory});
root.ExhibitView=api;if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);
