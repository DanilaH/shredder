/* Searchable offline reference. Does not own the drop schedule, audio or saves. */
((root)=>{
'use strict';
const LIMIT=12;
const groups=[['all','Все'],['paper','Банкноты'],['two','200 ₽'],['towns','Города'],['regions','Регионы'],['winter','Сочи 2014']];
const scopes=[['','Показать все'],['game','В игре'],['base','Основные 32'],['pending','В лотке'],['owned','В альбоме'],['reference','Справка']];
const archiveScopes=[['archive','Архивные карточки'],['archive-owned','Собранные архивные'],['archive-pending','Архивная стопка']];
const featured=['cbr-note-100-2014','cbr-5119-0006','cbr-note-200-2017','cbr-note-100-2015',
  'cbr-5514-0007','cbr-5514-0074','cbr-note-100-2018'];
const formatNum=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:3});
const fmt=n=>formatNum.format(n);
const clean=s=>String(s??'').toLowerCase().replace(/ё/g,'е').replace(/[^а-яa-z0-9]+/g,' ').trim();
const rowsOf=v=>Array.isArray(v)?v:Array.isArray(v?.entries)?v.entries:[];
const face=e=>e.denominationRub!=null?fmt(e.denominationRub)+' ₽':e.face||'';
const yearOf=e=>e.inscribedYear||e.year;
const type=e=>e.kind==='paper'?'Банкнота':e.bimetal?'Биметалл':'Монета';
const ids=arr=>new Set(Array.from(arr||[],v=>typeof v==='string'?v:v.id));
const compare=(a,b)=>a.localeCompare(b,'ru');
function compile(index,legacy={},notes=[]) {
  const records=[],byId=new Map(),series=new Set(),years=new Set(),faces=new Set();
  const base=new Map(rowsOf(legacy).map(e=>[e.id,e]));
  const setNames=new Map((legacy.sets||[]).map(s=>[s.id,s.name]));
  function add(d) {
    if(!d?.id||byId.has(d.id))return;
    const e={...d};
    const mapped=base.get(e.existingId);
    if(mapped&&byId.has(mapped.id))return;
    if(mapped) {
      e.legacyId=mapped.id;e.wave=mapped.wave;e.story=mapped.story;e.alias=mapped.name;
      e.baseSet=setNames.get(mapped.set)||'';
    }
    const faceKey=e.denominationRub!=null?String(e.denominationRub):e.face;
    const winter=Number(e.seriesId)===13||e.id==='cbr-note-100-2014'||mapped?.set==='winter';
    const yearsSeen=[e.year,e.inscribedYear,e.issueYear,Number(e.issueDate?.slice(0,4))].filter(Boolean).map(String);
    if(e.seriesName)series.add(e.seriesName);
    for(const y of yearsSeen)years.add(y);if(faceKey)faces.add(faceKey);
    const tags=['all'];
    if(e.kind==='paper')tags.push('paper');
    if(e.denominationRub===200)tags.push('two');
    if(e.bimetal&&e.denominationRub===10&&Number(e.seriesId)===88)tags.push('towns');
    if(e.bimetal&&e.denominationRub===10&&Number(e.seriesId)===105)tags.push('regions');
    if(winter)tags.push('winter');
    const search=clean([e.name,e.alias,e.baseSet,e.seriesName,e.material,e.catalog,e.longName,
      e.kind==='paper'?'банкнота купюра бумага':'монета',e.bimetal?'биметалл желтое кольцо':'',
      winter?'Сочи 2014 Олимпиада':'',e.issueClass==='investment'?'инвестиционная':'',
      e.issueClass==='commemorative'?'памятная':'',e.face].join(' '));
    const r={e,id:e.id,tags,search,years:yearsSeen,face:faceKey};
    records.push(r);byId.set(e.id,r);if(mapped)byId.set(mapped.id,r);
  }
  rowsOf(index).forEach(add);rowsOf(notes).forEach(add);
  for(const v of base.values())if(!byId.has(v.id)){
    add({...v,existingId:v.id,seriesName:setNames.get(v.set),denominationRub:v.kopecks>=100&&v.face.includes('₽')?v.kopecks/100:null});
  }
  const seriesList=[...series].sort(compare),yearList=[...years].sort((a,b)=>+b-+a);
  const faceList=[...faces].sort((a,b)=>(Number(a)||1e9)-(Number(b)||1e9)||compare(a,b));
  function state(snapshot={},original={},archive=null) {
    const active=ids(snapshot.activeIds),held=ids(snapshot.found),owned=ids(snapshot.claimed);
    const old=new Map(rowsOf(original).map(e=>[e.id,e]));
    const result=new Map(),stats={active:0,owned:0,pending:0,reference:0,total:records.length};
    const archiveSet=ids(archive?.activeIds),archiveFound=ids(archive?.found),archiveOwned=ids(archive?.claimed);
    if(archive){stats.archives=0;stats.archivedOwned=0;}
    const order=new Map((snapshot.activeIds||[]).map((id,i)=>[id,i]));
    const preview=byId.get(snapshot.nextId);
    for(const r of records) {
      const e=r.e,o=old.get(e.legacyId),base=!!e.legacyId;
      const claimed=base?!!o?.claimed:owned.has(e.id),pending=!claimed&&(base?!!o?.pending:held.has(e.id));
      const game=base||active.has(e.id)||claimed||pending||preview===r;
      const wave=base?e.wave:preview===r?snapshot.nextWave:null;
      const archived=!game&&archiveSet.has(r.id);
      const status=archived?(archiveOwned.has(r.id)?'archive-owned':archiveFound.has(r.id)?'archive-pending':'archive'):
        claimed?'owned':pending?'pending':game?'game':'reference';
      const tag=archived?(status==='archive-owned'?'В архиве':status==='archive-pending'?'В стопке':'Архивная карточка'):
        claimed?'В альбоме':pending?'В лотке':!game?'Справка':wave?'Партия '+fmt(wave):'В игре';
      const rank=featured.indexOf(r.id);
      const sortKey=pending?-2:rank>=0?rank:preview===r?10:base?30+e.wave:game?31+(order.get(e.id)??100)*2:100000;
      if(game)stats.active++;else if(archived){stats.archives++;if(status==='archive-owned')stats.archivedOwned++;}else stats.reference++;
      if(claimed)stats.owned++;if(pending)stats.pending++;
      result.set(r.id,{status,tag,game,base,wave,sortKey,archived});
    }
    const ordered=records.slice().sort((a,b)=>result.get(a.id).sortKey-result.get(b.id).sortKey);
    return {stats,ordered,result,preview};
  }
  function select(st,criteria={}) {
    const {scope='',group='all',year='',denom='',series='',query='',page=0}=criteria;
    const words=clean(query);
    const denominated=words.match(/(?:^| )(\d+) (рубль|рубля|рублей|руб|р|коп|копейка|копейки|копеек)(?= |$)/);
    const amount=denominated&&(denominated[2].startsWith('коп')?denominated[1]+' коп.':denominated[1]);
    const terms=words.split(' ').filter(s=>s&&!/^(рубль|рубля|рублей|руб|р|коп|копейка|копейки|копеек|год|года|г)$/.test(s)).slice(0,12);
    let total=0,owned=0,pending=0,active=0,reference=0,archives=0;
    const hits=[];
    for(const r of st.ordered){
      const v=st.result.get(r.id);
      if(scope==='game'?!v.game:scope==='base'?!v.base:scope==='archive'?!v.archived:scope&&scope!==v.status)continue;
      if(amount&&amount!==r.face||!r.tags.includes(group)||year&&!r.years.includes(String(year))||denom&&r.face!==String(denom)||series&&r.e.seriesName!==series)continue;
      if(!terms.every(t=>{
        if(/^\d+$/.test(t)){
          if(t===denominated?.[1]||t===r.face||r.years.includes(t)||t==='2014'&&r.tags.includes('winter'))return true;
          if(r.e.catalog&&r.e.catalog.split('-').includes(t))return true;
          return !/^\d{1,5}$/.test(t)&&r.search.includes(t);
        }
        if(/^банкнот|^купюр/.test(t))return r.e.kind==='paper';
        if(/^монет/.test(t))return r.e.kind==='coin';
        return r.search.includes(t);
      }))continue;
      total++;if(v.game)active++;else if(v.archived)archives++;else reference++;
      if(v.status==='owned')owned++;if(v.status==='pending')pending++;
      hits.push(r);
    }
    const pages=Math.max(1,Math.ceil(total/LIMIT)),p=Math.min(Math.max(0,Math.floor(Number(page)||0)),pages-1);
    return {total,active,owned,pending,reference,archives,page:p,pages,items:hits.slice(p*LIMIT,(p+1)*LIMIT)};
  }
  return {records,byId,seriesList,yearList,faceList,state,select};
}
function safeSource(e){
  if(!e.source||!['cbr-index','cbr-detail'].includes(e.sourceCheck))return false;
  try{const u=new URL(e.source);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&
    ['www.cbr.ru','cbr.ru'].includes(u.hostname)&&u.pathname.startsWith('/cash_circulation/');}catch{return false;}
}
function note(e) {
  if(e.id==='cbr-5119-0006'&&e.inscribedYear===2014&&e.issueDate==='2013-06-03'&&e.metalWeightG===3000)
    return 'На монете стоит 2014 год, а выпустили её ещё в июне 2013-го. В ней три килограмма чистого серебра.';
  if(e.story)return e.story;
  if(e.kind==='paper'&&e.longName)return e.longName;
  if(e.bimetal&&e.denominationRub===10)return 'Присмотрись к краю десятки: кольцо и середина сделаны из разных материалов.';
  return '';
}
function mintage(e) {
  if(!Number.isFinite(e.mintage)||e.mintage<=0)return '';
  if(e.mintageBasis==='upper-bound')return 'до '+fmt(e.mintage);
  if(e.mintageBasis==='declared')return fmt(e.mintage);
  return '';
}
function create({index=root.CatalogIndex,notes=[],show,body,back,close,sourceLink,allowSources=false,
  snapshot=()=>({}),legacy=()=>root.Collection||{},archive=null,archiveChapter,claim,claimLegacy,art}={}) {
  if(!show||!body||!back)throw new Error('CatalogView requires the host sheet');
  let cache=null;
  const data=()=>cache||(cache=compile(index,legacy(),notes));
  const current=()=>data().state(snapshot(),legacy(),archive?.());
  const doc=body.ownerDocument;
  function el(tag,cls,text,id){
    const x=doc.createElement(tag);if(cls)x.className=cls;if(text!=null)x.textContent=String(text);if(id)x.id=id;return x;
  }
  function button(text,handler,id,cls='cv-key') {
    const b=el('button',cls,text,id);b.type='button';if(handler)b.addEventListener('click',handler);else b.disabled=true;return b;
  }
  function visual(e,large=false,archived=false) {
    const slot=el('span','cv-art'+(large?' cv-hero':''));slot.setAttribute('aria-hidden','true');
    if(archived){
      const paper=el('span','cv-archive-paper');
      paper.append(el('span',null,'АРХИВ'),el('b',null,face(e)));
      slot.append(paper);return slot;
    }
    function marker(){
      const panel=el('span','cv-stamp'+(e.kind==='paper'?' cv-note':e.bimetal?' cv-ring':''));
      panel.append(el('b',null,face(e)));slot.replaceChildren(panel);
    }
    const local=root.CatalogImages?.lookup?.(e.id);
    const original=e.legacyId&&root.BanknotePhotos?.exhibit(e.legacyId);
    const uri=local?.src||original?.currentSrc||original?.getAttribute?.('src');
    if(uri&&/^data:image\/(png|jpeg|webp);base64,/.test(uri)){
      const img=el('img','cv-face');img.alt='';img.decoding='async';img.loading=large?'eager':'lazy';img.draggable=false;
      img.addEventListener('error',marker,{once:true});img.setAttribute('src',uri);root.ShredTexture?.apply(img,local?e.id:e.legacyId);slot.append(img);
    } else {
      const node=typeof art==='function'?art(e,large):null;
      if(node?.nodeType)slot.append(node);
      else if(e.legacyId&&root.Collection?.draw) {
        const canvas=el('canvas');canvas.width=large?420:160;canvas.height=e.kind==='paper'?canvas.width*.58:canvas.width;
        if(root.Collection.draw(canvas.getContext('2d'),e.legacyId,canvas.width/2,canvas.height/2,canvas.width*.92))slot.append(canvas);
        else marker();
      } else marker();
    }
    return slot;
  }
  function statusText(r,s) {
    if(s.status==='reference')return 'Справка. Этот выпуск пока не выдаётся в игре.';
    if(s.status==='archive-owned')return 'Архивная карточка уже в коллекции.';
    if(s.status==='archive-pending')return 'Архивная карточка ждёт в стопке.';
    if(s.status==='archive')return 'Карточка поступает в тематической подборке через Альбом → Архив.';
    if(s.status==='pending')return 'Находка ждёт в лотке.';
    if(s.status==='owned')return 'Уже в альбоме.';
    if(s.wave)return 'Откроется в партии №'+fmt(s.wave)+' за всё время игры.';
    return 'Можно найти в игре.';
  }
  function detail(id,replace=false,opts={}){
    const row=data().byId.get(id);if(!row)return false;
    const e=row.e;
    if(root.ExhibitView)return root.ExhibitView.open({body,show,back,replace,
      origin:opts.origin||'catalog',fromId:opts.fromId,id:'catalog-detail',returnId:'catalog-back',
      justClaimed:opts.justClaimed===true,read:()=>{
        const state=current().result.get(row.id),local=root.CatalogImages?.lookup(e.id);
        const original=e.legacyId&&root.BanknotePhotos?.exhibit(e.legacyId);
        const u=local?.src||original?.currentSrc||original?.getAttribute?.('src');
        const ext=local?e.id:e.legacyId;
        const media=u&&!state.archived?[{src:u,width:local?.width||original?.naturalWidth,
          height:local?.height||original?.naturalHeight,textureId:ext}]:[];
        const chapter=state.archived?archiveChapter?.(e.id):null;
        const own=state.base?legacy().sets?.find(x=>x.name===e.baseSet):null;
        const hold=state.status==='pending',known=state.status!=='reference'&&(!state.archived||e.sourceCheck==='cbr-detail');
        const detailNote=root.ExhibitNotes?.lookup(e.id);
        const facts=[
          ['Серия',e.seriesName],
          [e.inscribedYear?(e.kind==='paper'?'На банкноте':'На монете'):
            e.kind==='paper'&&/модификац/i.test(e.longName||'')?'Модификация':'Год',e.inscribedYear||e.year],
          ['Выпуск',e.issueDate?.split('-').reverse().join('.')],
          ['Материал',e.materialVerified!==false?e.material:null],['Тираж',mintage(e)],['Качество',e.quality],
          ['Диаметр',e.diameterMm?fmt(e.diameterMm)+' мм':null],['Масса',e.totalWeightG?fmt(e.totalWeightG)+' г':null],
          ['Чистый металл',e.metalWeightG?fmt(e.metalWeightG)+' г':null],['Каталог',e.catalog]
        ];
        const kind=e.kind==='paper'?'банкнота':'монета';
        const typeLabel=e.issueClass==='investment'?'Инвестиционная монета':e.issueClass==='commemorative'?
          'Памятная '+kind:e.circulationClass==='ordinary'?'Банкнота в обращении':type(e);
        facts.unshift(['Вид',typeLabel]);
        const ref=e.source||'',credit=local?.credit||root.BanknotePhotos?.sources?.exhibit?.[e.legacyId]?.credit;
        const source=!ref?'':/^https:\/\/(www\.)?museum\.goznak\.ru\//i.test(ref)?'Музей Гознака':
          /^https:\/\/museum\.cbr\.ru\//i.test(ref)?'Музей Банка России':/^https:\/\/(www\.)?cbr\.ru\//i.test(ref)?'Банк России':'';
        return {key:e.id,name:e.name,kind:e.kind,face:face(e),year:yearOf(e),shots:media,archived:state.archived,
          reference:state.status==='reference',owned:state.status==='owned',pending:hold,
          status:statusText(row,state),next:state.status==='game'&&state.wave,
          fact:known?(detailNote?.fact||e.story||(!state.archived&&e.bimetal?note(e):'')):'',
          addendum:known&&detailNote?.addendum,
          draw:state.game&&media.length===0?()=>visual(e,true,false):null,
          progress:chapter?chapter.title+' · '+fmt(chapter.claimed)+' из '+fmt(chapter.total):
            own?'Серия «'+own.name+'» · '+fmt(own.claimed)+' из '+fmt(own.total):state.archived?e.seriesName:'',
          facts,credit:credit&&media.length?'Изображение: '+credit:'',
          source:source?(!state.archived&&allowSources&&typeof sourceLink==='function'&&safeSource(e)?
            ()=>sourceLink('Источник: '+source,ref):'Источник: '+source+(e.sourceCheck==='cbr-index'?' · реестр выпусков':'')):''
        };
      },onClaim:()=>{
        const state=current().result.get(row.id),act=state.base?claimLegacy:claim;
        if(state.status!=='pending'||typeof act!=='function'||act(state.base?e.legacyId:e.id)!==true)return false;
        detail(e.id,true,{...opts,justClaimed:true});return true;
      }});
    show(e.kind==='paper'?'Банкнота':'Монета',()=>{
      const state=current().result.get(row.id),panel=el('section','cv cv-detail',null,'catalog-detail');
      panel.dataset.key=e.id;
      const top=el('div','cv-top');top.append(button('‹ Назад',back,'catalog-back'),el('span','cv-tag cv-'+state.status,state.tag));
      panel.append(top,el('h3','cv-title',e.name),el('p','cv-denom',face(e)+' · '+yearOf(e)),visual(e,true,state.archived));
      const caption=el('p','cv-status',statusText(row,state),'catalog-status');caption.setAttribute('role','status');panel.append(caption);
      const act=state.base?claimLegacy:claim;
      if(state.status==='pending'&&typeof act==='function'){
        const take=button('Забрать из лотка',()=>{
          if(take.disabled)return;take.disabled=true;
          const key=state.base?e.legacyId:e.id;
          if(current().result.get(row.id).status==='pending'&&act(key)===true)detail(e.id,true);
          else {caption.textContent='Лоток изменился. Вернись в каталог.';}
        },'catalog-claim','action');panel.append(take);
      }
      if(state.archived)panel.append(el('p','cv-source','Карточка выпуска. Фотография не приложена.'));
      const story=note(e);if(story)panel.append(el('p','cv-story',story));
      const specs=el('dl','cv-spec');
      const add=(label,value)=>{if(value!=null&&String(value).trim())specs.append(el('dt',null,label),el('dd',null,value));};
      const kind=e.kind==='paper'?'Банкнота':'Монета';
      if(e.issueClass==='investment')add('Вид','Инвестиционная монета');
      else if(e.issueClass==='commemorative')add('Вид',e.kind==='paper'?'Памятная банкнота':'Памятная монета');
      else if(e.circulationClass==='ordinary')add('Вид','Банкнота в обращении');
      else add('Вид',kind);
      add('Серия',e.seriesName);
      if(e.inscribedYear)add(e.kind==='paper'?'На банкноте':'На монете',e.inscribedYear);
      else if(e.kind==='paper')add(/модификац/i.test(e.longName||'')?'Модификация':'Год',e.year);
      else add('Год',e.year);
      if(e.issueDate)add('Выпуск',e.issueDate.split('-').reverse().join('.'));
      if(e.materialVerified!==false)add('Материал',e.material);
      add('Тираж',mintage(e));add('Качество',e.quality);
      if(e.diameterMm)add('Диаметр',fmt(e.diameterMm)+' мм');
      if(e.totalWeightG)add('Масса',fmt(e.totalWeightG)+' г');
      if(e.metalWeightG)add('Чистый металл',fmt(e.metalWeightG)+' г');
      add('Каталог',e.catalog);
      panel.append(specs);
      const ref=e.source||'';
      const source=/^https:\/\/(www\.)?museum\.goznak\.ru\//i.test(ref)?'Музей Гознака':
        /^https:\/\/museum\.cbr\.ru\//i.test(ref)?'Музей Банка России':/^https:\/\/(www\.)?cbr\.ru\//i.test(ref)?'Банк России':'';
      if(source) {
        if(!state.archived&&allowSources&&typeof sourceLink==='function'&&safeSource(e))panel.append(sourceLink('Источник: '+source,ref));
        else panel.append(el('p','cv-source','Источник: '+source+(e.sourceCheck==='cbr-index'?' · реестр выпусков':'')));
      }
      const credit=root.CatalogImages?.lookup?.(e.id)?.credit||root.BanknotePhotos?.sources?.exhibit?.[e.legacyId]?.credit;
      if(credit)panel.append(el('p','cv-source','Изображение: '+credit));
      panel.append(button('Назад',back,'catalog-detail-back','secondary'));
      if(close)panel.append(button('К полю',close,'catalog-close','action'));
      body.append(panel);
    },replace);
    return true;
  }
  function open(initial={}) {
    const filters={query:'',group:'all',scope:'',year:'',denom:'',series:'',page:0};
    for(const k of Object.keys(filters))if(Object.prototype.hasOwnProperty.call(initial,k))filters[k]=initial[k];
    let expanded=false;
    function sheet(){
      const model=data(),st=current(),stats=st.stats;
      const panel=el('section','cv',null,'catalog');
      const summary=el('div','cv-stats');
      summary.append(el('span',null,'Находки '+fmt(stats.owned)+' из '+fmt(stats.active)));
      if(archive)summary.append(el('span',null,'Архив: '+fmt(stats.archivedOwned)+' из '+fmt(stats.archives)));
      if(!archive||stats.reference)summary.append(el('span',null,'Справка: '+fmt(stats.reference)));
      const search=el('div','cv-search'),query=el('input','cv-query',null,'catalog-search');
      query.type='search';query.placeholder='Название, год, номинал';query.autocomplete='off';query.maxLength=90;
      query.setAttribute('aria-label','Поиск по названию, серии, году или номиналу');query.value=filters.query;
      const filterBox=el('div','cv-filters',null,'catalog-filters');
      const key=button('Фильтры',()=>{expanded=!expanded;display();},'catalog-toggle');
      key.setAttribute('aria-controls',filterBox.id);search.append(query,key);
      const lookup={},quick=el('div','cv-quick'),selects=[];
      const controls=el('div','cv-controls'),list=el('div','cv-list',null,'catalog-list');
      const output=el('div','cv-summary',null,'catalog-count');output.setAttribute('role','status');
      const pages=el('div','cv-pages',null,'catalog-pages');
      function display(){
        key.setAttribute('aria-expanded',String(expanded));
        const n=['scope','year','series','denom'].filter(k=>filters[k]).length;
        key.textContent=n?'Фильтры · '+n:'Фильтры';filterBox.hidden=!expanded;
      }
      function refresh(resetPage=true){
        if(resetPage)filters.page=0;
        const page=model.select(st,filters);filters.page=page.page;
        for(const [k,b] of Object.entries(lookup))b.setAttribute('aria-pressed',String(filters.group===k));
        for(const s of selects)s.value=filters[s.name]||'';
        if(query.value!==filters.query)query.value=filters.query;
        display();
        output.textContent=fmt(page.total)+(archive?' · На поле '+fmt(page.active)+' · Архив '+fmt(page.archives):
          ' · В игре '+fmt(page.active))+(page.reference||!archive?' · Справочно '+fmt(page.reference):'');
        list.replaceChildren();
        if(!page.total)list.append(el('p','cv-empty','Совпадений нет. Попробуй другой год или номинал.'));
        for(const r of page.items){
          const e=r.e,v=st.result.get(r.id),b=button(null,()=>detail(r.id,false,{origin:'catalog',fromId:'catalog-show-'+e.id}),'catalog-show-'+e.id,'cv-card');
          b.dataset.key=e.id;b.dataset.status=v.status;
          const main=el('span','cv-labels');
          main.append(el('b','cv-name',e.name),el('span','cv-meta',type(e)+' · '+face(e)+' · '+yearOf(e)),
            el('span','cv-tag cv-'+v.status,v.tag));
          b.append(visual(e,false,v.archived),main);list.append(b);
        }
        const move=(n)=>{filters.page+=n;refresh(false);body.scrollTop=0;output.focus({preventScroll:true});};
        output.tabIndex=-1;
        pages.replaceChildren(button('‹',page.page>0?()=>move(-1):null,'catalog-prev'),
          el('span','cv-page',fmt(page.page+1)+' / '+fmt(page.pages)),
          button('›',page.page+1<page.pages?()=>move(1):null,'catalog-next'));
        pages.firstChild.setAttribute('aria-label','Предыдущая страница');pages.lastChild.setAttribute('aria-label','Следующая страница');
        pages.hidden=page.pages<=1;
        const active=Object.entries(filters).some(([k,v])=>v&&(k!=='group'||v!=='all'));
        reset.hidden=!active;
      }
      const reset=button('Сбросить',()=>{Object.assign(filters,{query:'',group:'all',scope:'',year:'',denom:'',series:'',page:0});expanded=false;refresh();body.scrollTop=0;},'catalog-reset','cv-link');
      for(const [k,text] of groups){
        const b=button(text,()=>{filters.group=filters.group===k?'all':k;refresh();},'catalog-group-'+k,'cv-choice');
        lookup[k]=b;quick.append(b);
      }
      const select=(k,label,pairs)=>{
        const x=el('select','cv-select',null,'catalog-'+k);x.name=k;x.setAttribute('aria-label',label);
        for(const [id,name] of pairs){const o=el('option',null,name);o.value=id;x.append(o);}
        x.addEventListener('change',()=>{filters[k]=x.value;refresh();});selects.push(x);filterBox.append(x);
      };
      select('scope','Где искать',archive?[...scopes,...archiveScopes]:scopes);
      select('year','Год',[['','Любой год'],...model.yearList.map(y=>[y,y])]);
      select('denom','Номинал',[['','Номинал'],...model.faceList.map(f=>[f,Number(f)?fmt(Number(f))+' ₽':f])]);
      select('series','Серия',[['','Все серии'],...model.seriesList.map(v=>[v,v])]);
      query.addEventListener('input',()=>{filters.query=query.value;refresh();});
      query.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();query.blur();}});
      const head=el('div','cv-line');head.append(output,reset);
      controls.append(summary,search,filterBox,quick,head);
      panel.append(controls,list,pages,button('Назад',back,'catalog-to-book','secondary'));
      body.append(panel);refresh(false);
    }
    show('Каталог',sheet);
  }
  return Object.freeze({open,detail,counts:()=>current().stats});
}
const api=Object.freeze({compile,create,note,mintage,safeSource,LIMIT});
root.CatalogView=api;if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);
