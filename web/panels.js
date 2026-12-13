/* All panels share a single focus trap and a back stack. User choices are the only
   way to claim an exhibit, reset an upgraded line, or enter a rewarded placement. */
(function(root) {
  'use strict';
  const $=id=>document.getElementById(id);
  const money=Economy.money, compact=Effects.compact;
  const el=(tag,cls,text)=>{
    const x=document.createElement(tag);
    if(cls)x.className=cls;
    if(text!==undefined)x.textContent=String(text);
    return x;
  };
  function btn(label,cls,action,id) {
    const x=el('button',cls,label);x.type='button';
    if(id)x.id=id;
    if(action)x.addEventListener('click',action);else x.disabled=true;
    return x;
  }
  function toggle(label,value,action,id) {
    const x=btn(label,'toggle',()=>{action();x.setAttribute('aria-pressed',String(value()));},id);
    x.setAttribute('aria-pressed',String(value()));
    return x;
  }
  function sourceLink(text,url) {
    if(ShredNative.isAndroid){
      const control=btn(text,'sourceLink');
      control.disabled=false;
      control.addEventListener('click',e=>{
        if(e.isTrusted&&(!navigator.userActivation||navigator.userActivation.isActive)) ShredNative.banknoteSource?.(url);
      });
      return control;
    }
    const a=el('a','sourceLink',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
  }
  function icon(name,prefix='icon-') {
    const x=el('div','rowIcon'),ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg'),u=document.createElementNS(ns,'use');
    svg.setAttribute('viewBox','0 0 32 32');svg.setAttribute('aria-hidden','true');
    u.setAttribute('href','#'+prefix+name);svg.appendChild(u);x.appendChild(svg);
    return x;
  }
  const comment=t=>el('p','note',t);
  const copy=t=>el('p','copy',t);
  const title=t=>el('h3','sectionTitle',t);
  function bar(count,total) {
    const x=el('div','bar'),fill=el('i');
    fill.style.width=Math.min(100,Math.max(0,100*count/total))+'%';
    x.setAttribute('aria-hidden','true');x.appendChild(fill);
    return x;
  }
  function tile(item,width=200,detail=false,locked=false) {
    const x=el('canvas',detail?'detailArt':'');
    const photo=!locked ? globalThis.BanknotePhotos?.exhibit(item.id) : null;
    const portrait=photo&&photo.naturalHeight>photo.naturalWidth;
    x.width=width;x.height=Math.round(width*(portrait ? (detail?1.35:.85) : detail?(item.kind==='coin'?.78:.56):.63));
    x.setAttribute('aria-hidden','true');
    const c=x.getContext('2d');
    const size=photo ?
      .94*Math.max(photo.naturalWidth,photo.naturalHeight)*
        Math.min(x.width/photo.naturalWidth,x.height/photo.naturalHeight) :
      item.kind==='coin' ? x.height*.91 : x.width*.92;
    if(!locked){
      if(!Collection.draw(c,item,width/2,x.height/2,size))
        root.CatalogRuntime?.draw(c,item,width/2,x.height/2,size);
    }
    else{
      c.translate(x.width/2,x.height/2);c.fillStyle='#775133';
      if(item.kind==='coin') {c.beginPath();c.arc(0,0,size*.45,0,Math.PI*2);c.fill();}
      else c.fillRect(-size*.46,-size*.205,size*.92,size*.41);
      c.textAlign='center';c.textBaseline='middle';c.fillStyle='#ffe4aa';
      c.font='900 '+x.height*.42+'px monospace';c.fillText('?',0,0);
    }
    return x;
  }
  function rackArt(item) {
    const entry=root.CatalogImages?.lookup?.(item.id),uri=entry?.src;
    if(!uri||!/^data:image\/(png|jpeg|webp);base64,/.test(uri))return tile(item,96);
    // Use the verified, packaged photo. The existing renderer is only a
    // fallback for editions with no packaged asset or a failed local decode.
    const image=el('img','rack-thumb');
    image.alt='';image.decoding='async';image.draggable=false;
    image.addEventListener('error',()=>image.replaceWith(tile(item,96)),{once:true});
    image.src=uri;root.ShredTexture?.apply(image,item.id);
    return image;
  }
  function create({machine:m,album,atlas,settings,record,commands:doIt}) {
    const modal=$('modal'),body=$('sheetBody'),closeKey=$('closeBtn'),upgradeFooter=$('upgradeFooter');
    let history=[],focusFrom=null,opening=false;
    const catalog=atlas&&globalThis.CatalogView?.create({
      index:globalThis.CatalogIndex,legacy:()=>album.snapshot(),snapshot:atlas.snapshot,
      show,body,back,close,sourceLink,allowSources:!ShredNative.isAndroid,
      claim:doIt.claim,claimLegacy:doIt.claim,
      art:(e,large)=>{
        if(e.legacyId||!e.id.startsWith('cbr-'))return null;
        const c=el('canvas');c.width=large?360:124;
        c.height=e.kind==='paper'?c.width*.57:c.width;
        globalThis.CatalogRuntime?.draw(c.getContext('2d'),e,c.width/2,c.height/2,c.width*.90);
        return c;
      }
    });
    const visible=x=>!!x&&!x.disabled&&x.getClientRects().length>0&&!x.closest('[hidden],[inert]');
    const tabbed=() => Array.from($('sheet').querySelectorAll(
      'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),summary')).filter(visible);
    function close(){
      if(modal.hidden)return;
      modal.hidden=true;delete modal.dataset.sheetMode;closeKey.hidden=false;$('game').inert=false;
      history=[];body.replaceChildren();
      if(focusFrom&&focusFrom.isConnected&&!focusFrom.hidden)focusFrom.focus({preventScroll:true});
      focusFrom=null;doIt.onModal(false);
    }
    function render(){
      const page=history[history.length-1];if(!page)return;
      const mode=page.meta?.kind||'';
      if(mode)modal.dataset.sheetMode=mode;else delete modal.dataset.sheetMode;
      closeKey.hidden=mode.startsWith('exhibit');
      upgradeFooter.hidden=mode!=='upgrades';
      body.replaceChildren();$('sheetTitle').textContent=page.name;
      page.draw();body.scrollTop=page.scroll;
      const focus=page.focus&&$(page.focus);
      let near=null;
      if(!visible(focus)&&page.neighbor){
        const rows=Array.from(body.querySelectorAll(page.neighbor.selector)).filter(visible);
        near=rows[Math.min(rows.length-1,page.neighbor.index)]||null;
      }
      const first=page.meta?.firstFocus&&$(page.meta.firstFocus);
      const target=visible(focus)?focus:near||(visible(first)?first:tabbed()[0]);
      target?.focus({preventScroll:true});
    }
    function bookmark(fromId) {
      const p=history[history.length-1];if(!p)return;
      const a=(fromId&&$(fromId))||document.activeElement;
      p.scroll=body.scrollTop;p.focus=a?.id;p.neighbor=null;
      if(!a)return;
      const selector=a.classList.contains('cv-card')?'.cv-card':a.classList.contains('av-record')?'.av-record[id]':
        /^claim-/.test(a.id)?'button[id^="claim-"]':a.classList.contains('albumItem')?'.albumItem':null;
      if(selector){
        const index=Array.from(body.querySelectorAll(selector)).filter(visible).indexOf(a);
        if(index>=0)p.neighbor={selector,index};
      }
    }
    function show(name,draw,replace=false,meta=null) {
      if(opening)return;opening=true;
      try{
        if(modal.hidden) {
          focusFrom=(meta?.fromId&&$(meta.fromId))||document.activeElement;doIt.onModal(true);
          modal.hidden=false;$('game').inert=true;
        }
        bookmark(meta?.fromId);
        if(replace)history.pop();
        history.push({name,draw,scroll:0,focus:null,meta});render();
      } finally {opening=false;}
    }
    function back(){
      if(modal.hidden)return false;
      if(history.length<=1)close();
      else{history.pop();render();}
      return true;
    }
    function refresh(){bookmark();render();}
    function showControls(name,draw) { show(name,draw,false,{kind:'controls'}); }
    closeKey.addEventListener('click',close);
    $('upgradeBack').addEventListener('click',close);
    $('scrim').addEventListener('click',()=>{if(history.at(-1)?.meta?.kind?.startsWith('exhibit'))back();else close();});
    root.addEventListener('shred:back',e=>{if(back())e.preventDefault();});
    document.addEventListener('keydown',e=>{
      if(modal.hidden)return;
      if(e.key==='Escape'){e.preventDefault();back();}
      if(e.key!=='Tab')return;
      const nodes=tabbed();
      if(!nodes.length){e.preventDefault();return;}
      const first=nodes[0],last=nodes[nodes.length-1],active=document.activeElement,inside=nodes.includes(active);
      if(e.shiftKey&&(!inside||active===first)){last.focus();e.preventDefault();}
      else if(!e.shiftKey&&(!inside||active===last)){first.focus();e.preventDefault();}
    });
    function backButton(){return btn('Назад','secondary',back);}
    function row(left,name,desc,extra,button) {
      const r=el('div','row'),info=el('div','rowMain');
      if(left)r.appendChild(left);
      info.appendChild(el('strong',null,name));if(desc)info.appendChild(el('small',null,desc));
      if(extra)info.appendChild(el('small',null,extra));r.appendChild(info);if(button)r.appendChild(button);
      return r;
    }
    function attachments(){
      show('Оснастка',()=>{
        const x=doIt.tools.snapshot(), list=el('div','list');
        body.appendChild(el('p','amount','Детали: '+x.free));
        if(x.finished)body.append(comment('Все детали собраны. Оснастка доступна в любом цехе.'));
        else if(x.wave<3)body.append(comment('Первый заказ начнётся в партии №3.'));
        else {
          body.append(title(x.won?'Заказ выполнен':'До конца партии №'+x.until+' за всё время'));
          if(x.won)body.append(comment('Деталь в оснастке. Новый заказ с партии №'+(x.until+1)+'.'));
          else body.append(copy('Выполни любое условие. Одна деталь на заказ, без таймера.'),
            comment('Вручную в ножи: '+x.hand+'/12 · на ленту: '+x.belt+'/18 · приводом: '+x.motor+'/12'));
        }
        body.append(copy('С 3-й партии веди по куче, чтобы подхватить ещё предмет. С 7-й каждые 12 ручных подач на ленту запускают маховик.'));
        if(x.owned.includes('switch'))body.append(btn(x.lane==='hand'?'Рука → включить ленту':'Лента → включить руку','action',
          ()=>{if(doIt.install(x.lane==='hand'?'belt':'hand',true))refresh();},'switchLane'));
        for(const n of x.nodes){
          const need=n.needs&&!x.owned.includes(n.needs)?x.nodes.find(o=>o.id===n.needs)?.name:null;
          const why=n.owned?'Установлено':n.wave>x.wave?'После партии №'+(n.wave-1):need?'Сначала: '+need:null;
          list.appendChild(row(icon(n.icon),n.name,n.text,why,btn(n.owned?'✓':n.price+' шт.','buy',n.available?
            ()=>{if(doIt.install(n.id))refresh();}:null,'fit-'+n.id)));
        }
        body.append(list,comment('Детали и оснастка остаются с тобой при смене цеха.'),backButton());
      });
    }
    function shop(){
      let purchased=null;
      show('Улучшения',()=>{
        const s=m.state,p=s.prestige;
        const checkout=el('div','upgrade-checkout');
        checkout.append(el('span',null,'В кассе'),el('p','amount',money(s.walletKopecks)));
        body.append(checkout);
        if(s.offlineKopecks>0)body.appendChild(btn('Забрать со склада · '+compact(s.offlineKopecks),'action',offline));
        if(p.available)body.appendChild(btn('Открыть цех '+(p.level+2),'action',promotion,'openPrestige'));

        const fit=s.lifetimeWave>=3?doIt.tools.snapshot():null;
        const availableFit=fit?.nodes.find(n=>n.available);
        const fitEntry=fit?btn(availableFit?
          'Оснастка · '+availableFit.name+' ›':'Оснастка · '+fit.free+' дет. ›','secondary',attachments,'attachments'):null;
        const fitFirst=!!availableFit&&!s.offers.some(o=>o.available)&&!p.available;
        if(fitFirst)body.append(fitEntry);

        const list=el('div','list upgrade-list');
        for(const o of s.offers){
          const done=o.level===o.maxLevel;
          const state=done?'max':!o.unlocked?'locked':!o.available?'short':'ready';
          const r=el('div','row upgrade-row'),info=el('div','rowMain');
          r.dataset.state=state;
          r.append(icon(o.id==='drive'?'power':o.id,'ui-'));
          const heading=el('strong',null,o.name);
          if(o.level)heading.append(el('span','upgrade-level',' '+o.level+'/'+o.maxLevel));
          info.append(heading);
          const effect=done?'Сейчас: '+o.effect:
            o.id==='grip'?(o.level?'Дальше: по '+o.nextEffect:'Бери '+o.nextEffect.split(' ')[0]+' за раз вместо '+o.effect.split(' ')[0]):
            o.level?'Дальше: '+o.nextEffect:o.effect+' → '+o.nextEffect;
          if(purchased===o.id){
            const receipt=el('small','upgrade-installed','✓ Куплено: '+(o.id==='grip'?'по ':'')+o.effect);
            receipt.id='upgrade-receipt';receipt.tabIndex=-1;
            info.append(receipt);
          }else if(o.level&&!done)info.append(el('small','upgrade-owned','✓ Сейчас: '+o.effect));
          info.append(el('small','upgrade-effect',effect));
          const reason=done?'Максимум':o.requiresDrive?'Сначала установи привод':
            !o.unlocked?'После партии '+o.unlockAfter:
            !o.available?'Не хватает '+money(o.priceKopecks-s.walletKopecks):null;
          if(reason)info.append(el('small','upgrade-reason',reason));
          r.append(info);

          const pay=btn('', 'buy upgrade-pay',o.available?()=>{
            if(!doIt.buy(o.id))return;
            purchased=o.id;refresh();
            $('upgrade-receipt')?.focus({preventScroll:true});
          }:null,'buy-'+o.id);
          if(done)pay.append(el('span','upgrade-pay-verb','✓ Макс.'));
          else {
            if(o.available)pay.append(el('span','upgrade-pay-verb','Купить'));
            else if(!o.unlocked)pay.append(icon('lock','ui-'));
            pay.append(el('span','upgrade-pay-value',money(o.priceKopecks)));
          }
          pay.setAttribute('aria-label',o.name+': '+(done?'максимум':o.available?
            'купить за '+money(o.priceKopecks):reason+'. Цена '+money(o.priceKopecks)));
          r.append(pay);list.append(r);
        }
        body.append(list);
        if(fitEntry&&!fitFirst)body.append(fitEntry);
        if(s.upgrades.auto)body.appendChild(toggle('Автовыдача',()=>m.state.autoRefillEnabled,
          ()=>doIt.toggleAuto(), 'toggleAuto'));
        body.append(title('Цех '+(p.level+1)+' · +'+p.bonusPercent+'%'),bar(s.runEarnedKopecks,p.requires));
        if(!p.maxed) {
          body.append(comment('За смену: '+compact(s.runEarnedKopecks)+' из '+compact(p.requires)+
            '. Партии: '+s.completedWaves+' из '+p.minWaves+'.'));
          if(!p.available)body.append(comment(p.ready?'Закончи текущую партию, чтобы перейти в новый цех.':
            'В следующем цехе доход вырастет до +'+p.nextBonusPercent+'%. Альбом останется с тобой.'));
        } else body.append(copy('Последний цех. Все постоянные бонусы открыты.'));
        body.append(btn('Как работают улучшения','secondary',help));
      },false,{kind:'upgrades'});
    }
    function promotion() {
      const p=m.state.prestige;
      if(!p.available)return;
      showControls('Новый цех',()=>{
        body.append(icon('prestige'),el('p','amount','+'+p.nextBonusPercent+'% к доходу'),
          copy('Новая линия стартует с мелочи. Захват сразу берёт '+p.nextGrip+' за раз.'+
            (p.nextDrive?' Привод: ур. '+p.nextDrive+'.':'')+(p.nextAuto?' Выдача: ур. '+p.nextAuto+'.':'')),
          copy('Баланс, доход со склада и купленные улучшения сбросятся. Альбом, лоток находок и журнал сохранятся.'),
          btn('Открыть цех '+(p.level+2),'action',()=>{if(doIt.promote())close();},'confirmPrestige'),
          btn('Остаться здесь','secondary',back));
      });
    }
    function detail(id,replace=false,opts={}) {
      const item=album.snapshot().entries.find(entry=>entry.id===id);
      if(!item?.claimed)return;
      if(root.ExhibitView){
        return root.ExhibitView.open({body,show,back,id:'base-exhibit',replace,origin:opts.origin||'album',
          justClaimed:opts.justClaimed===true,fromId:opts.fromId,returnId:'returnBoard',read:()=>{
            const set=album.snapshot().sets.find(x=>x.id===item.set),source=globalThis.BanknotePhotos?.sources?.exhibit?.[id];
            const real=globalThis.BanknotePhotos?.exhibit(id);
            const alias=globalThis.CatalogIndex?.entries.find(r=>r.existingId===id);
            const text=root.ExhibitNotes?.lookup(alias?.id||id);
            const src=real?.currentSrc||real?.getAttribute('src');
            return {key:id,name:item.name,face:item.face,year:item.year,kind:item.kind,owned:true,
              shots:src?[{src,width:real.naturalWidth,height:real.naturalHeight,textureId:id}]:[],
              draw:()=>tile(item,500,true),
              fact:text?.fact||item.story,
              addendum:text?.addendum||
                (root.ExhibitView.shortStory(item.story)!==item.story||
                 (text?.fact&&text.fact!==item.story)?item.story:null),
              progress:set?'Серия «'+set.name+'» · '+set.claimed+' из '+set.total:null,status:'Уже в альбоме.',
              facts:[['Серия',set?.name],['Номинал',item.face],['Год',item.year],['Каталог',item.catalog]],
              source:source&&src?()=>sourceLink('Источник: '+source.credit,source.page):null};
          }});
      }
      show(item.name,()=>{
        const set=album.snapshot().sets.find(x=>x.id===item.set);
        body.append(tile(item,500,true),el('p','amount',item.face+' · '+item.year),
          copy(item.story),comment(set?'Серия «'+set.name+'» · '+set.claimed+' из '+set.total:'Экспонат альбома'));
        const source=globalThis.BanknotePhotos?.sources.exhibit[id];
        if(source&&BanknotePhotos.exhibit(id))body.append(sourceLink('Изображение: '+source.credit,source.page));
        if(set&&set.claimed===set.total)body.append(title('Серия собрана'));
        if(history.length>1)body.append(backButton());
        body.append(btn('К полю','action',close,'returnBoard'));
      },replace);
    }
    function rack() {
      showControls('Лоток находок',()=>{
        const snap=album.snapshot();
        if(atlas) snap.pending.push(...atlas.pending());
        if(!snap.pending.length)body.append(el('p','empty','Лоток пуст'),
          copy('Редкие деньги с искрой уйдут сюда, а не под нож. Их можно забрать в альбом даже через несколько партий.'));
        else {
          const list=el('div','list');
          for(const item of snap.pending){
            const left=el('div','rowIcon');left.appendChild(rackArt(item));
            list.appendChild(row(left,item.name,item.face+' · '+item.year,null,btn('Забрать','buy',()=>{
              if(doIt.claim(item.id)){
                const opts={origin:'rack',justClaimed:true,fromId:'claim-'+item.id};
                if(atlas?.entry(item.id)&&catalog)catalog.detail(item.id,false,opts);
                else detail(item.id,false,opts);
              }
            },'claim-'+item.id)));
          }
          body.appendChild(list);
        }
        if(history.length===1)body.append(btn('Открыть альбом','secondary',book,'rackToAlbum'));
        else body.append(backButton());
      });
    }
    const fmt=new Intl.NumberFormat('ru-RU');
    function collectionCounts() {
      // Accepted physical and archive manifests are disjoint. Unclaimed
      // objects belong in their trays, not in the collected subtotal.
      const snap=album.snapshot(),state=atlas?.snapshot(),a=null;
      const physical=snap.claimed+(state?.claimed.length||0);
      const physicalTotal=snap.total+(state?.activeIds.length||0);
      return {snap,state,a,physical,physicalTotal,
        owned:physical+(a?.claimed||0),total:physicalTotal+(a?.total||0),
        pending:snap.pending.length+(state?.found.length||0)-(state?.claimed.length||0)};
    }
    const physicalLabel=c=>'Находки '+fmt.format(c.physical)+'/'+fmt.format(c.physicalTotal);
    const archiveLabel=c=>c.a?'Архив '+fmt.format(c.a.claimed)+'/'+fmt.format(c.a.total):null;
    function book(){
      showControls('Альбом',()=>{
        const c=collectionCounts(),{snap,state,a,owned,total,pending}=c,upcoming=album.peek(),f=fmt;
        const summary=title('Всего собрано '+f.format(owned)+' из '+f.format(total));
        summary.id='album-progress';summary.dataset.claimed=owned;summary.dataset.total=total;
        const breakdown=comment([physicalLabel(c),archiveLabel(c)].filter(Boolean).join(' · '));
        breakdown.id='album-breakdown';
        body.append(summary,bar(owned,total),breakdown);
        if(pending)body.append(btn('В лотке: '+f.format(pending)+' · Забрать','action',rack,'bookToRack'));
        else{
          const next=Math.min(upcoming?.wave||Infinity,state?.nextWave||Infinity);
          if(Number.isFinite(next))body.append(comment('Следующая находка после партии №'+f.format(next)+'.'));
          else if(owned===total)body.append(copy('Альбом собран. Все истории можно перечитать.'));
        }
        if(catalog)body.append(btn('Большой каталог','secondary',()=>catalog.open(),'openCatalog'));
        body.append(title('Первые серии'));
        for(const set of snap.sets) {
          const grid=el('div','albumGrid');
          const h=title('Серия «'+set.name+'» · '+set.claimed+' из '+set.total+(set.claimed===set.total?' ✓':''));
          for(const item of snap.entries.filter(x=>x.set===set.id)) {
            const locked=!item.claimed&&!item.pending;
            const act=item.claimed?()=>detail(item.id,false,{origin:'album',fromId:'exhibit-'+item.id}):item.pending?rack:null;
            const x=btn(null,'albumItem'+(locked?' locked':''),act,'exhibit-'+item.id);
            x.replaceChildren(tile(item,240,false,locked),el('span',null,locked?item.name+' · №'+item.wave:
              item.pending?'В лотке':item.name));
            grid.appendChild(x);
          }
          body.append(h,grid);
        }
        body.append(comment('Номера партий сквозные для всех цехов. Редкость в игре не означает высокую рыночную стоимость.'));
      });
    }
    function log(){
      showControls('Журнал смен',()=>{
        const s=m.state,c=collectionCounts(),stamp=record.count;
        const coverage=row(icon('book','ui-'),physicalLabel(c),archiveLabel(c),
          'Первые серии: '+c.snap.sets.filter(x=>x.claimed===x.total).length+'/'+c.snap.sets.length);
        coverage.id='journal-coverage';
        body.append(title('Сегодня · '+stamp+' партий'),bar(stamp,5),
          copy(stamp>=5?'Отметка за сегодня получена.':'За пять сданных партий в журнале появится отметка.'),
          row(icon('press','ui-'),'Отметок: '+record.stamp,'Дней с игрой: '+record.days),
          row(icon('coin','ui-'),'Всего: '+compact(s.earnedKopecks),'Сдано партий: '+s.totalWaves,
            'Переработано позиций: '+s.cut),
          coverage,
          row(icon('grip','ui-'),'Ручная подача: '+record.manual,'По ленте: '+record.conveyor,
            'Время лучшей партии: '+(record.best?(record.best/1000).toFixed(1).replace('.',',')+' с':'—')),
          comment('Отметки остаются навсегда, даже если пропустить день. Лучшее время считается для цельной партии без перезапуска.'),backButton());
      });
    }
    function help(){
      showControls('Как играть',()=>{
        body.append(title('Два пути'),
          copy('Коснись денег или перетащи их вправо на ленту. Хочешь быстрее? Отпусти прямо над ножами внизу.'),
          copy('Деньги засчитываются, когда их прожевал шредер. Редкие экземпляры с искрой вылетят в лоток слева от шредера. Нажми на стопку, чтобы забрать верхнюю находку.'),
          copy('В конце партии нажми «Выдать ещё». Выдачу можно автоматизировать.'),
          title('Что купить'),
          row(icon('grip','ui-'),'Захват','Собирает соседние деньги за один жест.'),
          row(icon('cassette','ui-'),'Кассета','Больше денег со следующей выдачи. Позже появляются пачки.'),
          row(icon('power','ui-'),'Привод','Сам отправляет деньги на ленту. Пока тебя нет, склад копит доход до 4 часов.'),
          row(icon('press','ui-'),'Пресс','Увеличивает доход от переработки.'),
          row(icon('auto','ui-'),'Выдача','После паузы выдаёт следующую партию. Можно выключить.'),
          title('Клавиатура'),comment('На поле: пробел или Enter для подачи вниз, стрелка вправо для ленты. Esc закрывает окно.'),backButton());
      });
    }
    function settingsPanel(){
      showControls('Настройки',()=>{
        const list=[['sound','Звуки'],['haptic','Вибрация'],['reduced','Меньше движения'],['contrast','Подписи номиналов']];
        for(const [id,label] of list){
          if(id==='haptic'&&!ShredNative.isAndroid)continue;
          body.appendChild(toggle(label,()=>settings[id],()=>doIt.change(id),'setting-'+id));
        }
        if(m.state.offlineKopecks)body.append(btn('Забрать со склада','action',offline));
        body.append(btn('Журнал смен','secondary',log,'openLog'),btn('Как играть','secondary',help,'openHelp'),
          btn('Данные и реклама','secondary',privacy,'openPrivacy'),comment(doIt.saveStatus()));
        if(globalThis.BanknotePhotos)body.append(btn('Источники изображений','secondary',banknoteCredits,'banknoteCredits'));
        if((globalThis.CoinPhotos?.credits?.()||[]).length)body.append(btn('Фотографии монет','secondary',
          ()=>globalThis.CoinCreditPanel?.open({body,show:showControls,back}),'openCoinCredits'));
        if(doIt.canResetCorrupt())body.append(btn('Восстановление сохранения','secondary',corrupt));
      });
    }
    function banknoteCredits() {
      showControls('Изображения банкнот',()=>{
        body.append(copy('В этой сборке использованы изображения Банка России и архивные сканы. У каждой купюры свой источник.'));
        for(const [key,source] of Object.entries(BanknotePhotos.sources.regular)){
          if(!BanknotePhotos.regular(key))continue;
          body.append(sourceLink(source.label+' · '+source.title,source.page));
        }
        body.append(title('Альбом'));
        for(const [key,source] of Object.entries(BanknotePhotos.sources.exhibit)){
          if(!BanknotePhotos.exhibit(key))continue;
          body.append(sourceLink(source.title+' · '+source.credit,source.page));
        }
        body.append(backButton());
      });
    }
    function privacy() {
      showControls('Данные и реклама',()=>{
        body.append(copy('Прогресс и коллекция сохраняются на этом устройстве. Суммы в игре условные: покупок, выплат и вывода денег нет.'));
        if(ShredNative.isAndroid)body.append(copy('Реклама и аналитика зависят от твоего выбора в приложении. Проходить игру и собирать альбом можно без просмотра видео.'),
          btn('Открыть настройки данных','action',()=>ShredNative.privacy(),'nativePrivacy'));
        else body.append(copy('Эта версия работает локально, без рекламы и отправки статистики.'));
        body.append(backButton());
      });
    }
    function offline() {
      if(!m.state.offlineKopecks)return;
      showControls('На складе',()=>{
        body.append(icon('drive'),el('p','amount','+'+compact(m.state.offlineKopecks)),
          copy('Привод работал, пока тебя не было. Доход копится до 4 часов. Текущая партия и находки на месте.'),
          btn('Забрать','action',()=>{doIt.offline();close();},'takeOffline'),
          btn('Позже','secondary',back));
      });
    }
    function boost(k) {
      const turbo=k===AdPolicy.TURBO;
      showControls(turbo?'Турборежим':'Удвоить доход',()=>{
        body.append(icon('power','ui-'),el('p','amount',turbo?'Турбо на 2:30':'×2 на 2 минуты'),
          copy(turbo?'Шредер и лента работают быстрее, захват и привод подают больше за раз. Суммы и редкость не меняются.':
            'Получишь вдвое больше за переработку. На выдачу денег и редкость это не влияет.'),
          comment('Учитывается только время игры.'),
          btn('Смотреть рекламу','action',()=>{close();doIt.rewarded(k);},'watchReward'),
          btn('Продолжить без рекламы','secondary',()=>{close();doIt.skipReward(k);},'skipReward'));
      });
    }
    function corrupt(){
      showControls('Сохранение повреждено',()=>{
        body.append(copy('Не удалось прочитать обе копии. Пока старые данные на месте, новый прогресс не записывается.'),
          btn('Играть без сохранения','secondary',close),
          btn('Начать заново…','secondary',()=>showControls('Удалить старые данные?',()=>{
            body.append(copy('Новый прогресс заменит повреждённые копии. Вернуть их будет нельзя.'),
              btn('Отмена','action',back),btn('Заменить сохранение','secondary',()=>{if(doIt.repair())close();},'confirmRepair'));
          }),'repair'));
      });
    }
    function conflict(){
      if(!modal.hidden)close();
      showControls('Игра в другой вкладке',()=>{
        body.append(copy('В другой вкладке появился более свежий прогресс. Эта вкладка на паузе, чтобы его не затереть.'),
          btn('Загрузить прогресс','action',()=>location.reload(),'refreshSave'));
      });
    }
    return {close,back,settings:settingsPanel,book,rack,detail,shop,boost,offline,corrupt,conflict,
      catalogDetail:catalog?catalog.detail:null,
      get opened(){return !modal.hidden;}};
  }
  root.Panels=Object.freeze({create});
})(globalThis);
