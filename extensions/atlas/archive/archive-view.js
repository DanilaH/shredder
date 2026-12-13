/* Native-looking archive screens; presentation only, no network or storage. */
((root)=>{
'use strict';
const N=12, fmt=new Intl.NumberFormat('ru-RU');
const shown=n=>fmt.format(n);
const clean=x=>String(x??'').toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ').trim();
function create({archive,show,back,body,receive,take,inspect}){
  const make=(tag,cls,txt,id)=>{
    const x=body.ownerDocument.createElement(tag);
    if(cls)x.className=cls;if(txt!=null)x.textContent=String(txt);if(id)x.id=id;
    return x;
  };
  const button=(label,fn,id,cls='secondary')=>{
    const b=make('button',cls,label,id);b.type='button';
    if(fn)b.addEventListener('click',fn);else b.disabled=true;
    return b;
  };
  const line=txt=>make('p','av-note',txt), subtitle=txt=>make('p','av-sub',txt);
  const panel=(id)=>make('section','av',null,id);
  const face=r=>Number.isFinite(r.denominationRub)?shown(r.denominationRub)+' ₽':r.face||'';
  const stamp=(txt)=>make('b','av-stamp',txt);
  function rows(list,label,action){
    const group=make('ul','av-records');
    for(const id of list){
      const r=archive.record(id);if(!r)continue;
      const li=make('li'), key=button(null,action?()=>action(id):null,'archive-record-'+id,'av-record');
      key.append(make('b',null,r.name),make('small',null,[r.kind==='paper'?'Банкнота':'Монета', face(r),
        r.inscribedYear||r.year,label?.(id)].filter(Boolean).join(' · ')));
      if(action)li.append(key);else{
        const flat=make('span','av-record');flat.replaceChildren(...key.childNodes);li.append(flat);
      }
      group.append(li);
    }
    return group;
  }
  function pager(page,length,run){
    if(length<=1)return make('div');
    const nav=make('div','av-pager',null,'archive-pages');
    const previous=button('‹',page>0?()=>run(page-1):null,'archive-prev');
    const next=button('›',page<length-1?()=>run(page+1):null,'archive-next');
    previous.setAttribute('aria-label','Предыдущая страница');next.setAttribute('aria-label','Следующая страница');
    nav.append(previous,make('span',null,shown(page+1)+' / '+shown(length)),next);
    return nav;
  }
  const label=id=>archive.status(id)==='owned'?'В альбоме':archive.status(id)==='pending'?'В архивной стопке':'Ещё не получена';
  function shelf(id){
    let next=null;
    function render(){
      const shelf=archive.shelf(id),s=archive.summary(),prog=archive.progress(id),w=panel('archive-shelf');
      const header=make('h3',null,shelf.title,'archive-shelf-title');
      w.append(header,subtitle('Серия: '+shown(prog.claimed)+' из '+shown(prog.total)),line('Архивные карточки не заменяют физические находки и не стоят рублей.'));
      const allow=archive.quote(id);
      if(allow){
        const adjacent=make('select','av-select',null,'archive-extra');
        adjacent.setAttribute('aria-label','Откуда взять недостающие карточки');
        const own=make('option',null,'Только эта глава');own.value='';adjacent.append(own);
        if(allow.ids.length<allow.cap)
          for(const g of archive.shelves)if(g.id!==shelf.id&&archive.progress(g.id).found<g.cards.length){
            const opt=make('option',null,g.title);opt.value=g.id;adjacent.append(opt);
          }
        adjacent.value=next||'';
        const preview=make('div','av-preview',null,'archive-preview');
        function refresh(){
          const q=archive.quote(id,next), summary=archive.summary();preview.replaceChildren();
          if(!q)return;
          const cap=make('p','av-sub',shown(q.ids.length)+' за 1 талон','archive-offer-size');
          const guest=q.chapters.slice(1).map(x=>archive.shelf(x.id).title);
          preview.append(cap);
          if(guest.length)preview.append(line('Добавим из главы «'+guest[0]+'».'));
          preview.append(rows(q.ids,null),button('Получить подборку',q.affordable?()=>{
            const ok=receive(q);
            if(ok)show('Подборка',render,true);
            else preview.append(line('Подборка не изменилась. Вернись в архив и попробуй ещё раз.'));
          }:null,'archive-receive','action'));
          if(!q.affordable)preview.append(line('Следующий талон после партии №'+shown(summary.nextStampWave)+'.'));
        }
        if(adjacent.options.length>1){w.append(subtitle('Если осталось меньше '+allow.cap),adjacent);
          adjacent.addEventListener('change',()=>{next=adjacent.value||null;refresh();});}
        w.append(preview);refresh();
      }else w.append(stamp('Все карточки этой главы уже поступили.'));
      if(s.pending)w.append(button('Разобрать стопку · '+shown(s.pending),inbox,'archive-shelf-inbox','action'));
      w.append(subtitle('Все карточки главы'),rows(shelf.cards,label,inspect),button('Назад',back,'archive-shelf-back'));
      body.append(w);
    }
    show('Подборка',render);
  }
  function inbox(){
    let page=0;
    function draw(){
      const w=panel('archive-inbox'), main=make('div'), s=archive.summary();
      w.append(make('h3',null,'Архивная стопка'),line('Это карточки. Коллекционные монеты и купюры остаются в лотке у шредера.'));
      if(s.pending){
        const options=archive.pending(3000);
        w.append(button('Убрать в альбом все · '+shown(options.length),()=>{
          if(take(options))show('Архивная стопка',draw,true);
          else w.append(line('Не удалось сохранить выдачу.'));
        },'archive-take-all','action'));
        const len=Math.ceil(options.length/N);page=Math.min(page,len-1);
        w.append(rows(options.slice(page*N,(page+1)*N),label,inspect),
          pager(page,len,n=>{page=n;show('Архивная стопка',draw,true);}));
      }else w.append(stamp('Стопка разобрана.'));
      w.append(main,button('Назад',back,'archive-inbox-back'));body.append(w);
    }
    show('Архивная стопка',draw);
  }
  function open(){
    let search='',mode='',page=0;
    function draw(){
      const w=panel('archive'),s=archive.summary();
      const numbers=make('div','av-stats',null,'archive-stats');
      numbers.append(stamp('В архиве '+shown(s.claimed)+' из '+shown(s.total)),stamp('Талоны · '+shown(s.stamps)));
      const starting=s.completed===s.anchorWave&&s.stamps===0&&s.spent===0;
      w.append(numbers,line('За две новые полностью убранные партии положен талон. Им можно получить подборку из '+s.cap+' карточек. Ни рубли, ни реклама не нужны.'));
      if(s.total===s.found)w.append(stamp('Все подборки уже поступили.'));
      else if(s.stamps===0)w.append(line('Следующий талон после партии №'+shown(s.nextStampWave)+' за всё время.'));
      if(s.pending)w.append(button('Разобрать стопку · '+shown(s.pending),inbox,'archive-open-inbox','action'));
      const tools=make('div','av-tools'),query=make('input','av-search',null,'archive-search');
      query.type='search';query.placeholder='Название серии';query.value=search;query.setAttribute('aria-label','Найти главу по названию серии');query.autocomplete='off';
      const filter=make('select','av-select',null,'archive-filter');
      filter.setAttribute('aria-label','Показать серии');
      for(const [value,label] of [['','Все серии'],['left','Незакрытые'],['started','Начатые'],['complete','Собранные']]){
        const o=make('option',null,label);o.value=value;filter.append(o);
      }filter.value=mode;
      tools.append(query,filter);w.append(tools);
      const count=make('p','av-sub',null,'archive-result-count'),items=make('div','av-list',null,'archive-shelves'),nav=make('div');
      count.setAttribute('role','status');w.append(count,items,nav);
      function drawRows(change){
        if(change)page=0;
        const result=archive.shelves.filter(shelf=>{
          if(search&&!clean(shelf.title).includes(clean(search)))return false;
          const p=archive.progress(shelf.id);
          return !mode||mode==='left'&&p.claimed<p.total||mode==='started'&&p.found>0&&p.claimed<p.total||mode==='complete'&&p.claimed===p.total;
        });
        const pages=Math.max(1,Math.ceil(result.length/N));page=Math.min(page,pages-1);
        count.textContent=shown(result.length)+' глав';
        items.replaceChildren();
        for(const part of result.slice(page*N,(page+1)*N)){
          const p=archive.progress(part.id),key=button(null,()=>shelf(part.id),'archive-shelf-'+part.id,'av-book');
          key.append(make('b',null,part.title),make('small',null,shown(p.claimed)+' / '+shown(p.total)+(p.found>p.claimed?' · в стопке '+shown(p.found-p.claimed):'')));
          items.append(key);
        }
        if(!result.length)items.append(line('Таких глав нет.'));
        nav.replaceChildren(pager(page,pages,i=>{page=i;drawRows(false);count.tabIndex=-1;count.focus({preventScroll:true});body.scrollTop=0;}));
      }
      query.addEventListener('input',()=>{search=query.value;drawRows(true);});
      filter.addEventListener('change',()=>{mode=filter.value;drawRows(true);});
      w.append(button('Назад',back,'archive-back'));body.append(w);drawRows(false);
    }
    show('Архив',draw);
  }
  return Object.freeze({open,inbox});
}
root.ArchiveView=Object.freeze({create});
})(globalThis);
