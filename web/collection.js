// The tray, album and artwork are offline. Sources are catalogue references, never fetched.
((root) => {
  'use strict';

  const VERSION = 1;
  const SLOT = 13;  // Part of the economy v1 save format; see the two-model integration test.
  const sets = Object.freeze([
    {id:'tens', name:'Десятки России'},
    {id:'notes', name:'Бумажные редкости'},
    {id:'winter', name:'Зимние игры'},
    {id:'soviet', name:'Ранние Советы'},
    {id:'fauna', name:'Красная книга'},
    {id:'places', name:'Города на купюрах'},
    {id:'orbit', name:'В космос!'},
    {id:'towns', name:'Древние города'}
  ].map(Object.freeze));
  const catalogue = 'https://www.cbr.ru/cash_circulation/memorable_coins/coins_base/ShowCoins/?cat_num=';
  const nicknames = 'https://museum.cbr.ru/articles/prozvishcha-bumazhnykh-deneg-raznoobraznye-i-mnogolikie/';
  const goznak = 'https://www.museum.goznak.ru/content/news/74/';
  function item(id, set, wave, kind, kopecks, face, name, year, ref, story) {
    const catalog = /^\d{4}-\d{4}$/.test(ref) ? ref : null;
    return Object.freeze({id, set, wave, kind, kopecks, face, name, year, story,
      source:catalog ? catalogue + catalog : ref, catalog});
  }

  // Display order is independent of the interleaved discovery order. Never reuse an id.
  const entries = Object.freeze([
    item('chelyabinsk', 'tens', 2, 'coin', 1000, '10 ₽', 'Челябинск', 2025, '5714-0104',
      'В войну в Челябинск перевозили целые заводы. Его прозвали Танкоградом. В память о труде горожан на монете изобразили стелу «Город трудовой доблести».'),
    item('kostroma', 'tens', 4, 'coin', 1000, '10 ₽', 'Кострома', 2002, '5514-0007',
      'На одной десятке поместилась целая прогулка по Костроме. Слева беседка Островского, а вдали, у самой воды, Ипатьевский монастырь.'),
    item('belozersk', 'tens', 13, 'coin', 1000, '10 ₽', 'Белозерск', 2012, '5514-0079',
      'Город у Белого озера раньше так и звали: Белоозеро. Только в 1777 году он получил имя, которое читается на монете: Белозерск.'),
    item('yamal', 'tens', 26, 'coin', 1000, '10 ₽', 'Ямал', 2010, '5514-0074',
      'Костромских десяток отчеканили пять миллионов, а с гербом Ямало-Ненецкого округа всего сто тысяч. Номинал один, тираж отличается в 50 раз.'),

    item('half-note', 'notes', 8, 'paper', 50, '50 коп.', 'Бумажный полтинник', 1915,
      'https://museum.cbr.ru/branches/chelyabinsk/',
      'Полтинник не всегда звенел. В челябинском Музее Банка России среди тысяч экспонатов хранится бумажный разменный знак на полрубля.'),
    item('novgorod', 'notes', 43, 'paper', 500, '5 ₽', 'Великий Новгород', 1997,
      'https://www.cbr.ru/cash_circulation/banknotes/5rub/',
      'На обороте пятёрки стена Новгородского кремля. На лицевой стороне памятник «Тысячелетие России» и Софийский собор. Купюра 1997 года вошла в обращение 1 января 1998-го.'),
    item('kerenka', 'notes', 64, 'paper', 2000, '20 ₽', 'Керенка', 1917, nicknames,
      'Эти деньги и правда резали. «Керенки» по 20 и 40 рублей выдавали целыми листами. Из одного листа можно было вырезать сорок купюр.'),
    item('green-three', 'notes', 103, 'paper', 300, '3 ₽', 'Зелёненькая', 1872, nicknames,
      'Когда-то номинал «три» был в Европе в диковинку. Русские зелёные трёшки даже печатали на иностранных открытках и рекламных карточках.'),

    item('mountain', 'winter', 19, 'coin', 2500, '25 ₽', 'Горы Сочи', 2011, '5015-0001',
      'Два года на одной монете! Со стороны номинала стоит 2011, год выпуска. В тени горы на обороте прячется 2014, год зимних Игр в Сочи.'),
    item('curling', 'winter', 53, 'coin', 300, '3 ₽', 'Кёрлинг', 2014, '5111-0251',
      'На серебряном льду рядом с кёрлингисткой цветёт крошечная примула. Монету с датой «2014» выпустили ещё в марте 2013 года.'),
    item('relay', 'winter', 89, 'coin', 2500, '25 ₽', 'Эстафета огня', 2014, '5015-0008',
      'За цветным факелом на монете проходит целый маршрут эстафеты по карте России. Деньги с датой «2014» появились уже в ноябре 2013 года.'),
    item('snowboard', 'winter', 134, 'paper', 10000, '100 ₽', 'Сноубордист', 2014,
      'https://www.cbr.ru/cash_circulation/memorable_banknotes/100rub/?tab.current=y2014',
      'Эту сотню надо держать вертикально. На одной стороне сноубордист в прыжке, на другой стадион «Фишт». В обращение она попала в октябре 2013 года.'),

    item('smith', 'soviet', 34, 'coin', 50, '50 коп.', 'Молотобоец', 1925, goznak,
      'У кузнеца был неожиданный прототип. Медальер Антон Васютинский взял позу Геракла со своей медали 1888 года и заменил гидру наковальней.'),
    item('workers', 'soviet', 76, 'coin', 100, '1 ₽', 'Рабочий и крестьянин', 1924, goznak,
      'В 1924 году на монетах впервые появился герб СССР. Повернёшь рубль другой стороной и увидишь двоих: рабочего и крестьянина.'),
    item('slant', 'soviet', 118, 'paper', 100000, '1 000 ₽', 'Косая', 1923, nicknames,
      'Откуда взялось слово «косарь»? В 1920-х на краях тысячерублёвки цифры «1000» печатали наискосок. Так тысяча и стала «косой».'),
    item('sower', 'soviet', 151, 'coin', 1000, '1 червонец', 'Сеятель', 1923,
      'https://museum.cbr.ru/photostory/ot-zolota-do-kupyury-metamorfozy-chervontsa-/',
      'В 1923 году на золотом червонце крестьянин разбрасывал зерно. Ровно через век Банк России вновь выпустил золотую монету с сеятелем.'),

    item('tiger', 'fauna', 171, 'coin', 100, '1 ₽', 'Амурский тигр', 1993, '5109-0001',
      'На этом рубле тигр выглядывает из зарослей. Номер монеты в каталоге заканчивается на 0001. Всего таких серебряных рублей отчеканили 50 тысяч.'),
    item('owl', 'fauna', 291, 'coin', 100, '1 ₽', 'Рыбный филин', 1993, '5109-0003',
      'Почему вокруг птицы водоросли? Это рыбный филин с Дальнего Востока. Рубль с его портретом выпустили в один день с амурским тигром.'),
    item('markhor', 'fauna', 475, 'coin', 100, '1 ₽', 'Мархур', 1993, '5109-0002',
      'У мархура есть второе имя. На монете его прямо так и подписали: «Винторогий козёл». Зверь на скале уместился на кружке диаметром 33 миллиметра.'),
    item('bison', 'fauna', 723, 'coin', 100, '1 ₽', 'Зубр', 1997, '5109-0029',
      'К началу 1930-х зубры сохранились только в зоопарках. Позже для них создали питомники. В 1997 году зубр появился на 15 тысячах серебряных рублей.'),

    item('sevastopol', 'places', 195, 'paper', 20000, '200 ₽', 'Севастополь', 2017,
      'https://www.cbr.ru/cash_circulation/banknotes/200rub/',
      'Из воды у берега поднимается колонна Памятника затопленным кораблям. Переверни зелёную двухсотку и увидишь древний Херсонес.'),
    item('vladivostok', 'places', 331, 'paper', 200000, '2 000 ₽', 'Владивосток', 2017,
      'https://www.cbr.ru/cash_circulation/banknotes/2000rub/',
      'По Русскому мосту на синей купюре можно попасть на остров Русский. А если перевернуть банкноту, окажешься на космодроме Восточный.'),
    item('chimes', 'places', 655, 'paper', 10000, '100 ₽', 'Куранты', 2022,
      'https://www.cbr.ru/cash_circulation/banknotes/100rub/?tab.current=y2022',
      'По этой сотне Москву можно узнать по одним часам. На купюре крупно показали фрагмент Спасской башни, а на обороте поместили мемориал под Ржевом.'),
    item('ural', 'places', 871, 'paper', 500000, '5 000 ₽', 'Сказ об Урале', 2023,
      'https://www.cbr.ru/cash_circulation/banknotes/5000rub/?tab.current=y2023',
      'Снова Челябинск! На обороте красной пятитысячной стоит богатырь с памятника «Сказ об Урале». На лицевой стороне видна стела «Европа — Азия».'),

    item('portrait', 'orbit', 223, 'coin', 200, '2 ₽', 'Автограф Гагарина', 2001, '5010-0008',
      'На двух рублях можно разглядеть автограф Юрия Гагарина. Рядом с портретом стоит дата полёта: 12 апреля 1961 года. Саму монету выпустили 40 лет спустя.'),
    item('launch', 'orbit', 375, 'coin', 1000, '10 ₽', 'Первый старт', 2011, '5714-0010',
      'На десятке к 50-летию первого полёта человека в космос ракета только отрывается от Земли. У числа 50 есть пара: тираж составил 50 миллионов штук.'),
    item('vostok', 'orbit', 531, 'coin', 300, '3 ₽', 'Два «Востока»', 2022, '5111-0466',
      'На трёх рублях летят сразу два корабля. В августе 1962 года «Восток-3» успел облететь Землю 64 раза, а «Восток-4» за свой полёт сделал 48 витков.'),
    item('suit', 'orbit', 951, 'coin', 1000, '10 ₽', 'Гагарин в скафандре', 2001, '5514-0005',
      'У двух рублей с автографом есть пара! В тот же день вышла десятка с Гагариным в скафандре. Тиражи у обеих монет одинаковые: по 20 миллионов.'),

    item('derbent', 'towns', 255, 'coin', 1000, '10 ₽', 'Дербент', 2002, '5514-0006',
      'На этой десятке город-крепость стоит у самых гор. Справа от стен тянется виноградная ветвь. Дербент и Кострома вышли в один день летом 2002 года.'),
    item('russa', 'towns', 423, 'coin', 1000, '10 ₽', 'Старая Русса', 2002, '5514-0008',
      'Фонтан на монете бьёт из минерального источника. За ним стоит Воскресенский собор XVII века. Это третья десятка в альбоме с датой выпуска 27 июня 2002 года.'),
    item('torzhok', 'towns', 591, 'coin', 1000, '10 ₽', 'Торжок', 2006, '5514-0040',
      'Над набережной Торжка на монете парит городской герб. Серединку с панорамой и золотистое кольцо вокруг неё сделали из разных сплавов.'),
    item('ustyug', 'towns', 795, 'coin', 1000, '10 ₽', 'Великий Устюг', 2007, '5514-0049',
      'На дальнем берегу видны храмы Соборного дворища. А вот берёза слева растёт словно рядом с тобой. Так на маленькой монете появилась глубина.')
  ]);
  const schedule = Object.freeze(entries.slice().sort((a,b) => a.wave - b.wave));
  const byId = new Map(entries.map(e => [e.id, e]));

  // "found" includes the tray. Moving to the album never credits the wallet.
  function valid(save) {
    if (save?.version !== VERSION || !Array.isArray(save.found) || !Array.isArray(save.claimed) ||
        save.found.length > schedule.length || save.claimed.length > save.found.length) return false;
    for (let i = 0; i < save.found.length; ++i) if (save.found[i] !== schedule[i].id) return false;
    for (const id of save.claimed) if (!save.found.includes(id)) return false;
    return new Set(save.claimed).size === save.claimed.length;
  }

  // Called by the vault after validating both halves. Never accept a torn collection.
  function consistent(engine, save) {
    if (!valid(save) || !Number.isSafeInteger(engine?.baseWaves) || engine.baseWaves < 0 ||
        !Number.isSafeInteger(engine.wave) || engine.wave < 1 || !Array.isArray(engine.remaining)) return false;
    const current = engine.baseWaves + engine.wave;
    const last = current - (engine.remaining.includes(SLOT) ? 1 : 0);
    return save.found.length === schedule.filter(e =>
      (engine.version === 1 && e.id === 'chelyabinsk' ? 1 : e.wave) <= last).length;
  }

  function create(saved) {
    const initial = valid(saved) ? saved : {found:[], claimed:[]};
    const found = new Set(initial.found), claimed = new Set(initial.claimed);
    const peek = () => schedule[found.size] ?? null;

    function discover(event) {
      const entry = peek();
      const wave = event?.legacy === true && entry?.id === 'chelyabinsk' ? 1 : entry?.wave;
      if (!entry || event?.rare !== true || event.id !== wave + ':' + SLOT ||
          (event.lifetimeWave !== undefined && event.lifetimeWave !== wave)) return null;
      found.add(entry.id);
      return entry;
    }

    function claim(id) {
      if (!found.has(id) || claimed.has(id)) return null;
      claimed.add(id);
      return byId.get(id);
    }

    function save() {
      return {version:VERSION, found:[...found], claimed:[...claimed]};
    }

    function snapshot() {
      return {
        entries:entries.map(e => ({...e, claimed:claimed.has(e.id), pending:found.has(e.id) && !claimed.has(e.id)})),
        sets:sets.map(s => {
          const group = entries.filter(e => e.set === s.id);
          return {...s, total:group.length, claimed:group.filter(e => claimed.has(e.id)).length};
        }),
        pending:[...found].filter(id => !claimed.has(id)).map(id => byId.get(id)),
        claimed:claimed.size,
        total:entries.length
      };
    }

    return Object.freeze({peek, discover, claim, save, snapshot});
  }

  // Small, hand-drawn printing blocks. Pixel lettering avoids text rasterisation and
  // platform-specific substitutions (notably ₽) inside a 40 dp find.
  const INK = '#291d27', WHITE = '#fff9df', RED = '#eb5546';
  const CAP = {
    '0':[7,5,5,5,7], '1':[2,6,2,2,7], '2':[7,1,7,4,7], '3':[7,1,7,1,7], '4':[5,5,7,1,1],
    '5':[7,4,7,1,7], '6':[7,4,7,5,7], '7':[7,1,2,2,2], '8':[7,5,7,5,7], '9':[7,5,7,1,7],
    Ю:[5,5,7,5,5], А:[2,5,7,5,5], Б:[7,4,7,5,7], В:[6,5,6,5,6], Г:[7,4,4,4,4], Д:[3,5,5,7,5],
    Е:[7,4,6,4,7], Ж:[5,5,2,5,5], З:[6,1,2,1,6], И:[5,5,7,7,5], Й:[2,5,7,7,5],
    К:[5,5,6,5,5], Л:[3,5,5,5,5], М:[5,7,7,5,5], Н:[5,5,7,5,5], О:[2,5,5,5,2],
    П:[7,5,5,5,5], Р:[6,5,6,4,4], С:[3,4,4,4,3], Т:[7,2,2,2,2], У:[5,5,3,1,6],
    Ф:[2,7,7,7,2], Х:[5,5,2,5,5], Ч:[5,5,7,1,1], Ь:[4,4,6,5,6], Я:[3,5,3,5,5]
  };
  const FIGURE = {
    '0':[14,27,27,27,27,27,14], '1':[4,12,28,12,12,12,31], '2':[14,27,3,6,12,24,31],
    '3':[30,3,3,14,3,3,30], '5':[31,24,24,30,3,27,14], '₽':[30,27,27,30,24,30,24],
    'К':[27,27,30,28,30,27,27], 'Ч':[27,27,27,15,3,3,3], 'Р':[30,27,27,30,24,24,24]
  };
  const round = Math.round;
  function tools(c) {
    function box(x,y,w,h,color) {
      if (w <= 0 || h <= 0) return;
      c.fillStyle = color;
      c.fillRect(round(x),round(y),round(w),round(h));
    }
    function line(color, w, ...pts) {
      const half = Math.floor(w/2);
      for (let i = 2; i < pts.length; i += 2) {
        const x = pts[i-2], y = pts[i-1];
        const dx = pts[i]-x, dy = pts[i+1]-y;
        const n = Math.max(Math.abs(dx),Math.abs(dy),1);
        for (let j=0; j<=n; ++j) box(x + dx*j/n - half,y + dy*j/n - half,w,w,color);
      }
    }
    function disc(cx,cy,r,color) {
      for (let y=-r; y<=r; ++y) {
        const x = Math.floor(Math.sqrt((r+0.4)**2 - y*y));
        box(cx-x,cy+y,2*x+1,1,color);
      }
    }
    function poly(color, ...xy) {
      const ys = xy.filter((_,i) => i%2);
      const last = Math.max(...ys);
      for (let y=Math.min(...ys); y<last; ++y) {
        const cross = [];
        for (let i=0, j=xy.length-2; i<xy.length; j=i, i+=2) {
          const y1=xy[j+1], y2=xy[i+1];
          if ((y1 > y) !== (y2 > y)) cross.push(round(xy[j] + (y+0.5-y1)*(xy[i]-xy[j])/(y2-y1)));
        }
        cross.sort((a,b)=>a-b);
        for (let i=1;i<cross.length;i+=2) box(cross[i-1],y,cross[i]-cross[i-1],1,color);
      }
    }
    function star(cx,cy,r,color) {
      line(color,1,cx-r,cy,cx+r,cy); line(color,1,cx,cy-r,cx,cy+r);
      box(cx-1,cy-1,3,3,color);
    }
    function print(table, cols, label, cx, y, color, sx, sy) {
      const s = String(label);
      let x = cx - Math.floor(((cols+1)*s.length-1)*sx / 2);
      for (const ch of s) {
        const rows = table[ch];
        if (rows) for (let j=0;j<rows.length;++j) {
          for (let i=0;i<cols;++i) if (rows[j] & (1 << (cols-1-i)))
            box(x+i*sx,y+j*sy,sx,sy,color);
        }
        x += (cols+1)*sx;
      }
    }
    const small = (s,x,y,color,sx=1,sy=sx) => print(CAP,3,s,x,y,color,sx,sy);
    const big = (s,x,y,color,sx=2,sy=sx) => print(FIGURE,5,s,x,y,color,sx,sy);
    return {box,line,disc,poly,small,big,star};
  }

  const brass = ['#673522','#97501f','#cb772b','#edaa34','#ffd25d','#ffe99c','#fff9d7'];
  const steel = ['#44384d','#635777','#8d8598','#a8a3b2','#d3cfd1','#f9eee1','#fffff5'];
  const ice   = ['#29384f','#3b526f','#657c99','#8ea4bb','#b9cfdc','#e6fbff','#fffef8'];
  const coinNames = {
    chelyabinsk:'ЧЕЛЯБИНСК', kostroma:'КОСТРОМА', belozersk:'БЕЛОЗЕРСК', yamal:'ЯМАЛ',
    mountain:'СОЧИ', curling:'КЕРЛИНГ', relay:'СОЧИ', smith:'СССР', workers:'СССР', sower:'РСФСР',
    tiger:'ТИГР', owl:'ФИЛИН', markhor:'МАРХУР', bison:'ЗУБР',
    portrait:'ГАГАРИН', launch:'КОСМОС', vostok:'ВОСТОК', suit:'ГАГАРИН',
    derbent:'ДЕРБЕНТ', russa:'РУССА', torzhok:'ТОРЖОК', ustyug:'УСТЮГ'
  };

  // Raised rims, brushed metal, tiny flutes along the underside. 84 × 84 px.
  function coin(t,e) {
    const {box,disc,line,big,small,star} = t;
    const twin = e.catalog?.startsWith('5514-');
    const rim = twin || e.catalog?.startsWith('5714-') || e.id === 'sower' ? brass : e.set === 'winter' || e.id === 'vostok' ? ice : steel;
    const metal = twin ? steel : rim;
    disc(42,43,40,INK); disc(42,42,39,INK); disc(42,43,37,rim[0]);
    for (let dx=-33;dx<=33;dx+=3) {
      const y = Math.floor(Math.sqrt(37*37 - dx*dx)) + 43;
      box(42+dx,y-5,1,6,rim[2]);
      box(41+dx,y-5,1,6,rim[4]);
    }
    disc(42,39,39,INK); disc(42,39,36,rim[2]); disc(41,38,35,rim[5]);
    disc(42,39,34,rim[0]); disc(42,39,33,rim[4]);
    for (let i=0;i<60;++i) {
      const a = Math.PI * i/30;
      const x = 42 + 35*Math.cos(a), y = 39 + 35*Math.sin(a);
      box(x,y,1,1,i>26 ? rim[6] : rim[1]);
    }
    line(rim[6],1,11,23,14,18,20,12,26,8);
    line(rim[6],1,53,6,59,9,65,13,71,20);
    disc(42,39,25,rim[1]); disc(42,39,24,metal[5]);
    for (let y=-23;y<=23;++y) {
      const extent=Math.floor(Math.sqrt(23.5**2 - y*y));
      for (let x=-extent;x<=extent;++x) {
        const v=x+y*0.6;
        const shade=v< -10?4 : v< -3?5 : v<12?4 : v<15?5 : 3;
        box(42+x,39+y,1,1,metal[shade]);
      }
    }
    // Arc lettering etched into the outer ring, plus four tiny separator studs.
    const label = coinNames[e.id];
    for (let i=0;i<label.length;i++) {
      const rows = CAP[label[i]];
      for (let row=0;row<5;row++) for (let col=0;col<3;col++) {
        if (!(rows[row] & (4>>col))) continue;
        const angle=((i-(label.length-1)/2)*4.5 + col-1)/29;
        const r=31-row;
        box(42+Math.sin(angle)*r,39-Math.cos(angle)*r,1,1,rim[0]);
      }
    }
    for (const side of [-1,1]) {
      const x=42+side*29;
      star(x,39,3,rim[0]); star(x,38,2,rim[6]);
      for (const y of [27,50]) {
        disc(42+side*27,y,1,rim[1]); box(42+side*27,y-1,1,1,rim[6]);
      }
      for (let n=0;n<3;n++) {
        const u=42+side*(23-3*n), v=56+3*n;
        line(rim[1],1,u,v+2,u+3*side,v);
        line(rim[6],1,u,v+1,u+3*side,v-1);
      }
    }
    motif(t,e.id,metal);
    const value = e.id === 'sower' ? '1Ч' : e.kopecks === 50 ? '50К' : String(e.kopecks/100) + (e.year<1990 ? 'Р' : '₽');
    // Readable denomination on a contrasting unstruck band.
    const half = value.length === 3 ? 18 : 13;
    box(42-half,48,half*2+1,11,metal[4]); box(44-half,59,half*2-3,3,metal[4]);
    big(value,43,50,metal[2]); big(value,41,48,metal[6]); big(value,42,49,metal[0]);
    small(e.year,42,65,rim[6]); small(e.year,42,66,rim[0]);
  }

  // Relief miniatures follow their own compositions, not the layout of a scan.
  function motif(t,id,p) {
    const {box:b,line:l,disc:d,poly:f,star,small} = t;
    const [dark,low,mid,half,light,pale,sun] = p;
    function building(x,y,w,h) {
      b(x,y,w,h,dark); b(x+1,y+1,w-2,h-2,pale); b(x+w-4,y+1,3,h-2,half);
      for (let i=x+2;i<x+w-2;i+=4) b(i,y+3,2,Math.min(4,h-4),low);
    }
    function dome(x,y,w) {
      b(x-w,y,w*2+1,4,dark); b(x-w+1,y,w,3,sun);
      d(x,y-2,w,dark); d(x-1,y-3,w-2,light);
      l(dark,1,x,y-3-w,x,y-6-w); b(x-1,y-5-w,3,1,dark);
    }
    function roof(x,y,w,h) {
      f(dark,x-w,y,x,y-h,x+w+1,y);
      f(half,x-w+2,y-1,x,y-h+2,x,y-1);
      b(x-w,y,w*2+1,1,dark);
    }
    function river(y) {
      b(22,y,40,2,dark); b(24,y+2,36,1,pale);
      for (let i=0;i<3;i++) {
        b(24+i*12,y+3,9-i,1,mid); b(26+i*12,y+4,4+i,1,pale);
      }
    }
    function head(x,y) {
      d(x,y,4,dark); b(x-4,y-1,6,4,half); b(x-4,y-1,3,3,pale); b(x-4,y,1,1,dark);
      b(x-5,y+1,2,1,light); b(x-1,y-4,6,3,dark);
    }
    function leaf(x,y,flip) {
      l(low,1,x,y,x+flip*2,y-7,x+flip,y-13);
      for (const k of [2,6,10]) {
        l(mid,2,x+flip,y-k,x-2*flip,y-k-2);
        l(low,2,x+2*flip,y-k+1,x+4*flip,y-k-1);
      }
    }
    function orbit() {
      star(33,23,2,sun); star(25,36,2,sun); star(58,29,2,sun);
      f(mid,20,40,31,36,48,35,58,38,64,42,64,47,20,47);
      l(dark,1,20,40,31,36,48,35,58,38,64,42);
      l(sun,1,21,41,32,37,48,36,58,39,63,42);
      b(30,40,8,1,light); b(48,41,9,1,light);
    }
    switch (id) {
      case 'chelyabinsk': {
        // Granite slab and the two sloping plaques, framed by a factory skyline.
        for (const x of [26,32,50,55]) {
          const y = x === 55 || x === 32 ? 29 : 32;
          b(x,y,3,10,low); b(x-1,y-1,5,2,dark);
          b(x+1,y+2,1,5,light); l(mid,1,x+1,y-4,x-2,y-5,x-3,y-7);
        }
        f(dark,20,35,35,39,35,46,20,46); f(dark,48,39,63,35,63,46,48,46);
        l(pale,2,21,37,35,41,49,41,62,37);
        for (let i=22;i<63;i+=4) b(i,42,2,2,half);
        f(dark,35,45,37,18,47,18,50,45);
        f(sun,37,44,39,20,45,20,46,44);
        l(half,2,45,21,47,43); b(39,34,5,7,mid);
        b(40,35,3,2,dark); b(40,38,3,1,light);
        star(42,25,3,low); star(42,25,2,brass[3]);
        b(29,44,26,3,dark); b(33,44,18,1,sun);
        break;
      }
      case 'kostroma':
        building(41,33,19,10); dome(45,31,3); dome(52,28,4); dome(58,31,2);
        roof(31,32,10,9); b(30,23,3,3,dark);
        for (let i=23;i<=38;i+=5) { b(i,33,3,10,dark); b(i,33,1,9,sun); }
        b(21,41,20,3,low); b(22,41,18,1,sun); river(43);
        break;
      case 'belozersk':
        building(23,36,37,7); roof(28,35,6,6); roof(54,35,7,7);
        building(32,31,17,13); dome(34,30,2); dome(46,30,2); dome(40,27,4);
        b(39,37,4,6,dark);
        l(low,2,23,44,42,42,60,44);
        l(sun,1,24,45,42,43,59,45);
        break;
      case 'yamal':
        f(dark,25,23,59,23,59,36,56,42,42,48,28,42,25,36);
        f(low,27,25,57,25,57,36,54,41,42,46,30,41,27,36);
        l(pale,2,36,35,34,30,30,30); b(35,33,14,5,pale); b(39,37,9,2,light);
        l(sun,1,32,30,31,27,29,26); l(sun,1,34,30,35,27,37,26); b(32,26,1,2,sun);
        for (const x of [37,46]) {
          l(pale,2,x,38,x-1,42); l(light,1,x+1,38,x+3,41);
        }
        b(49,32,2,3,sun); star(51,29,3,sun);
        f(dark,35,23,34,18,39,21,42,17,45,21,50,18,49,23);
        b(37,22,10,1,sun);
        break;
      case 'mountain':
        f(mid,20,39,29,25,36,32,43,18,52,31,56,26,65,40,65,46,20,46);
        f(dark,20,40,36,32,43,19,44,27,54,39,64,42,64,47,20,47);
        f(sun,28,36,43,18,51,31,45,27,45,31,40,26,39,32,36,30);
        f(sun,21,37,29,25,34,32,29,30,28,33,26,32);
        l(sun,2,49,35,56,26,61,33);
        small('2014',42,39,pale); break;
      case 'curling':
        l(mid,1,24,43,60,43); l(sun,2,24,46,60,46);
        l(dark,4,30,42,43,36,50,36,58,41); l(pale,1,38,38,45,36,51,36);
        f(dark,35,34,43,25,48,26,54,35,45,38);
        f(half,37,34,43,27,46,27,46,34);
        l(dark,3,42,28,34,32,31,38); l(dark,2,53,22,47,43);
        l(dark,4,46,28,50,32,54,29); head(39,23);
        b(42,42,9,3,dark); b(42,42,8,1,light);
        b(26,39,11,5,dark); b(28,37,5,2,dark); b(27,40,8,2,light);
        l('#427455',2,24,46,23,40); star(24,38,3,'#ee9323'); d(24,38,1,'#ffed64');
        break;
      case 'relay':
        f(mid,22,31,26,26,33,28,39,25,45,28,48,24,59,26,62,32,57,34,51,41,45,36,40,40,34,38,32,43,24,37);
        l(pale,1,27,31,32,29,35,33,42,30,48,33,55,28);
        for (const x of [27,35,48,55]) d(x,x===27 || x===55 ? 30:33,1,sun);
        f(dark,35,32,49,26,44,37,41,46,38,46,39,36);
        f(sun,37,32,47,29,42,35,40,45,40,35);
        f(RED,36,31,34,26,39,28,43,18,44,26,48,23,46,29);
        f('#ffbf40',38,30,42,25,43,29);
        break;
      case 'smith':
        l(dark,4,42,46,44,35,50,32,55,45); l(mid,1,45,37,49,34,53,44);
        f(dark,39,28,45,25,52,34,45,37); f(half,42,28,45,27,49,33,46,35); head(40,24);
        l(dark,3,44,27,49,23,51,27); l(pale,1,44,27,48,23);
        l(dark,2,46,31,56,19); l(dark,5,52,18,58,23); l(pale,1,52,17,59,22);
        b(23,36,17,3,dark); f(dark,25,38,37,38,34,42,37,46,26,46,29,42);
        b(24,36,14,1,sun); star(29,31,3,low); star(33,27,2,sun);
        break;
      case 'workers':
        for (let i=0;i<7;i++) l(mid,1,30,38,21+i*2,33-i*2);
        d(30,38,7,mid); d(30,38,5,pale);
        for (const x of [39,50]) {
          l(dark,4,x-3,45,x,35,x+3,45);
          f(dark,x-4,29,x+4,29,x+5,38,x-5,38);
          b(x-3,29,4,7,x===39?half:pale);
          head(x,25+(x===39?-2:0));
        }
        l(dark,3,40,30,32,29,25,35); l(dark,3,42,30,49,31,55,32); b(49,32,2,3,dark);
        break;
      case 'sower':
        for (let i=0;i<6;i++) l(mid,1,31,44,21+i*4,33-Math.min(i,4)*2);
        d(31,44,7,mid); d(31,44,5,pale);
        l(dark,4,39,45,45,35,54,44); l(half,1,41,45,46,36,52,42);
        f(dark,41,27,47,26,50,36,40,37); b(43,27,3,7,pale);
        l(dark,3,42,28,35,34,28,32); l(dark,3,46,28,53,31,49,34);
        f(low,44,31,52,31,50,39,44,37); l(sun,1,45,32,51,32); head(44,22);
        for (let i=0;i<4;i++) d(22+i*2,32+i%2*3,1,dark);
        l(low,1,24,46,62,46); break;
      case 'tiger': case 'owl': case 'markhor': case 'bison':
        animals(t,id,p); break;
      case 'portrait': case 'suit': {
        orbit();
        const helmet = id === 'suit';
        if (helmet) {
          d(42,32,16,dark); d(42,32,14,pale); small('СССР',42,20,low);
          b(25,29,4,10,low); b(55,29,4,10,low);
        }
        const y = helmet ? 5:0;
        f(dark,24,47,27,42,35,40,36,31,36,21+y,51,21+y,51,36,49,40,61,44,62,47);
        f(half,33,21+y,49,21+y,49,32+y,43,39+y,37,38+y,34,34+y);
        f(pale,33,21+y,44,21+y,43,33+y,39,38+y,34,34+y);
        if (!helmet) {
          f(dark,31,24,34,19,43,17,50,20,53,29,48,33,46,24,42,22,37,25);
          l(mid,1,33,22,39,19,45,19);
          f(pale,31,43,35,40,40,46,47,40,52,42,50,46);
        } else {
          l(dark,2,30,28,37,25,48,25,53,29); b(49,32,4,7,low);
        }
        b(35,27+y,3,1,dark); b(41,27+y,5,1,dark); b(36,29+y,1,1,dark); b(42,29+y,2,1,dark);
        l(low,1,39,29+y,38,32+y,40,32+y);
        l(dark,1,37,34+y,40,35+y,44,34+y);
        break;
      }
      case 'launch':
        orbit(); d(29,29,6,mid); d(28,28,5,pale); l(half,2,23,30,34,26);
        f(dark,31,40,42,25,54,18,51,30,41,43,40,38);
        f(pale,36,36,44,26,52,21,49,29,41,37);
        l(mid,2,39,36,47,29); l(sun,2,29,45,35,39); l(dark,2,35,46,39,41);
        break;
      case 'vostok':
        orbit();
        for (const [x,y] of [[34,32],[50,24]]) {
          f(dark,x-9,y+3,x-4,y-4,x+4,y+3,x-2,y+9);
          l(pale,3,x-6,y+2,x-2,y+5); d(x,y,5,dark); d(x-1,y-1,3,light);
          d(x-2,y-2,1,sun); l(dark,1,x+2,y-2,x+7,y-5);
        }
        break;
      case 'derbent':
        f(mid,22,34,29,25,34,28,39,20,51,29,55,25,63,35);
        l(pale,1,24,33,29,26,34,29,39,21,49,29);
        building(23,35,31,11); building(25,29,9,16); building(44,29,9,16);
        for (let i=25;i<53;i+=4) b(i,i<34||i>43?27:33,2,3,dark);
        b(37,39,5,7,dark); d(39,39,2,dark); leaf(58,44,-1);
        for (const [x,y] of [[56,38],[60,38],[58,41],[58,44]]) d(x,y,1,low);
        break;
      case 'russa':
        building(41,32,19,13); dome(44,30,2); dome(50,26,4); dome(56,30,2);
        b(49,38,4,7,dark); b(23,43,20,4,low); b(22,42,21,2,dark);
        l(mid,3,32,41,32,23); l(sun,1,31,41,31,23);
        for (const side of [-1,1]) {
          l(low,2,32,35,32+side*5,29,32+side*9,31,32+side*10,36);
          l(sun,1,32,36,32+side*5,30,32+side*8,32,32+side*9,36);
          d(32+side*7,39,1,sun); d(32+side*3,26,1,low);
        }
        break;
      case 'torzhok':
        for (const [x,y] of [[21,37],[28,33],[37,35],[47,33],[55,36]]) {
          building(x,y,8,44-y); roof(x+4,y,6,5);
        }
        building(32,26,6,16); roof(35,26,5,6); b(34,28,2,3,dark); dome(49,29,3);
        river(43);
        break;
      case 'ustyug':
        building(34,32,24,11); dome(46,25,4); dome(39,30,3); dome(54,30,3);
        b(43,35,4,7,dark); river(43);
        l(dark,5,25,45,28,33,27,27); l(sun,3,24,45,27,33,26,27);
        l(dark,1,26,35,23,29); b(26,35,3,1,dark); b(24,40,2,1,dark);
        for (const [x,y] of [[31,24],[26,29],[33,28],[26,25],[30,21]]) d(x,y,3,low);
        for (const [x,y] of [[31,24],[25,28],[32,27],[29,20]]) d(x,y,2,half);
        break;
    }
  }

  function animals(t,id,p) {
    const {box:b,line:l,disc:d,poly:f} = t;
    const [dark,low,mid,half,light,pale,sun] = p;
    const owl=id==='owl', tiger=id==='tiger', horn=id==='markhor';
    for (const sign of [-1,1]) {
      // Ears / horns.
      const a = (x)=>42+sign*x;
      if (tiger) {
        d(a(11),26,5,dark); d(a(11),26,3,half); d(a(11),26,2,low);
      } else if (owl) {
        f(dark,a(3),26,a(15),21,a(11),33,a(5),31);
      } else if (horn) {
        l(dark,4,a(4),33,a(9),27,a(7),23,a(10),20,a(9),18);
        l(pale,1,a(4),31,a(9),27,a(7),23,a(10),20);
        for (let k=0;k<3;k++) b(a(9),21+k*3,2,1,half);
        f(dark,a(5),32,a(17),30,a(13),35,a(5),36);
      } else {
        l(dark,5,a(10),29,a(15),28,a(18),23);
        l(pale,3,a(10),28,a(15),27,a(18),23);
        l(low,2,a(10),32,a(16),34);
      }
    }
    if (owl) {
      d(42,34,13,low); b(34,39,17,8,dark);
      for(let i=0;i<4;i++) l(light,1,34+i*4,41,36+i*4,43,38+i*4,41);
      for(const x of [35,49]) {
        d(x,33,7,dark); d(x,33,6,pale); d(x,33,4,low); d(x,34,3,dark); d(x+1,32,1,sun);
      }
      f(dark,38,34,46,34,42,41); f(light,40,35,44,35,42,38);
      l(dark,2,28,26,42,32,56,26);
    } else if(tiger) {
      d(42,34,13,dark); d(42,35,12,light);
      f(dark,35,24,42,26,49,24,42,29);
      for(const sign of [-1,1]) {
        const a = x=>42+sign*x;
        for(let y=29;y<41;y+=5) f(dark,a(15),y-2,a(6),y,a(14),y+2);
        l(dark,2,a(9),30,a(4),33); b(a(6)-1,33,3,2,dark);
        d(a(3),40,4,pale); l(low,1,a(3),42,a(10),41); l(mid,1,a(4),43,a(9),44);
      }
      f(dark,38,37,46,37,42,41); l(dark,1,39,42,42,41,45,42);
    } else {
      if (horn) {
        f(dark,33,29,51,29,49,39,44,44,42,48,37,41);
        f(light,35,30,48,30,45,41,40,43,37,37);
        f(pale,35,30,42,31,40,42,38,37);
        l(low,2,36,33,39,35); b(45,34,2,1,dark);
        b(39,40,6,2,dark);
      } else {
        d(42,32,12,dark); b(35,31,15,11,low);
        for (let i=0;i<5;i++) d(34+i*4,24+(i-2)**2,4,dark);
        for (let i=0;i<4;i++) d(36+i*4,24+(i-2)**2,1,mid);
        b(37,37,11,8,dark); b(36,37,13,5,half); b(37,38,11,3,light);
        for (const x of [36,48]) { b(x-1,32,3,2,pale); b(x,32,1,1,dark); }
        for (const x of [38,45]) b(x,39,2,2,dark);
        l(mid,1,39,35,42,29,44,36); b(39,44,7,3,dark);
      }
    }
  }

  // Paper, pale wash, secondary ink, primary ink, accent. All vignettes are original pixel illustrations.
  const inks = {
    'half-note':['#fff2c6','#ffdd79','#bba778','#304a82','#ce8439'],
    novgorod:   ['#f6ffcd','#c9e69b','#79b785','#2b6748','#be854a'],
    kerenka:    ['#fff3bb','#f7cb72','#ce8751','#793736','#ab5341'],
    'green-three':['#fff5cf','#aad6a4','#73a275','#205345','#b57e46'],
    slant:      ['#ffedcd','#e6c7ad','#7999ae','#6a3b52','#cd5361'],
    snowboard:  ['#f1ffff','#a7ebfd','#60bded','#254580','#b34870'],
    sevastopol: ['#f9ffd5','#aae4ad','#4cbd88','#186050','#beb746'],
    vladivostok:['#eaf8ff','#9adcef','#498bab','#213f83','#659380'],
    chimes:     ['#fff2c2','#f7cf81','#e08646','#565430','#8c9e48'],
    ural:       ['#fff8d2','#ffd6a1','#f18c69','#8c3141','#287f68']
  };

  function paper(t,e) {
    const {box:b,poly:f,disc:d,line:l,big,small,star} = t;
    const [page,wash,tone,ink,accent] = inks[e.id];
    const old = e.year < 1950;
    // Slightly worn corners; the narrow strips on both edges stay in the silhouette.
    b(0,3,160,74,INK); b(3,0,154,80,INK);
    b(4,4,152,72,page); b(6,6,148,68,ink); b(8,8,144,64,wash);
    b(11,10,138,60,page);
    for (let i=0;i<16;i++) {
      const y=11+i*3;
      l(wash,1,12,y+4,23,y,39,y+4,50,y,69,y+4,82,y,101,y+4,115,y,144,y+4);
    }
    for (const y of [7,69]) {
      for (let x=8;x<150;x+=6) {
        b(x,y,4,4,tone); b(x+1,y+1,2,2,page);
      }
    }
    b(77,10,2,60,tone); b(80,10,1,60,accent);
    b(82,10,67,60,wash);
    if (old) {
      for (let i=0;i<15;i++) {
        l(tone,1,82+i*4,11,115,39,82+i*4,68);
      }
    }
    function medal(x,y,r) {
      for(let j=0;j<16;j++) {
        const a=Math.PI*j/8;
        d(x+Math.cos(a)*r,y+Math.sin(a)*r,3,ink);
        d(x+Math.cos(a)*r,y+Math.sin(a)*r,2,tone);
      }
      d(x,y,r,ink); d(x,y,r-2,page); d(x,y,r-4,wash);
    }
    function pillar(x,y,w,h) {
      b(x,y,w,h,ink); b(x+2,y+2,w-5,h-3,page); b(x+w-5,y+2,3,h-3,tone);
      b(x-2,y,w+4,2,ink); b(x-1,y+2,w+2,1,ink);
    }
    function onion(x,y,w) {
      b(x-w,y,w*2+1,8,ink); b(x-w+2,y+2,w-1,5,page);
      d(x,y-3,w,ink); d(x-1,y-4,w-2,accent);
      f(ink,x-w,y-5,x,y-w-7,x+w+1,y-5);
      b(x,y-w-11,1,6,ink); b(x-2,y-w-9,5,1,ink);
    }
    function ripples() {
      b(82,51,67,10,tone);
      for(let i=0;i<5;i++) {
        const x=84+(i*7)%18;
        b(x,52+i*2,16,1,page); b(x+32,52+i*2,13,1,ink);
      }
    }
    function eagle(cx,y) {
      for (const dir of [-1,1]) {
        const x=a=>cx+dir*a;
        f(ink,cx,y+8,x(10),y+7,x(17),y+2,x(21),y+15,x(13),y+13,x(16),y+18,cx,y+14);
        for (let i=0;i<3;i++) l(tone,1,x(11+i*2),y+9,x(15+i*2),y+13);
        l(ink,4,cx,y+9,x(4),y+2,x(9),y+3);
        d(x(5),y+2,2,ink); b(x(6),y+1,1,1,page);
        l(ink,2,cx,y+13,x(9),y+21,x(13),y+20);
      }
      d(cx,y+12,6,ink); d(cx,y+12,4,accent); star(cx,y+12,3,page);
      f(ink,cx,y+16,cx+7,y+23,cx-7,y+23);
    }
    const nominal = String(e.kopecks === 50 ? 50 : e.kopecks/100);
    const unit = e.kopecks === 50 ? 'КОПЕЕК' : e.kopecks === 300 ? 'РУБЛЯ' : 'РУБЛЕЙ';
    const size = nominal.length > 3 ? 2 : nominal.length > 2 ? 3 : 4;
    const fontY = nominal.length === 4 ? 3 : 4;
    const top = nominal.length === 4 ? 23 : 20;
    if (old) {
      medal(43,37,22); b(17,25,52,24,wash);
      b(12,11,14,5,page); b(61,11,14,5,page); b(12,63,14,5,page); b(61,63,14,5,page);
      for (const x of [19,68]) for (const y of [11,63]) small(nominal,x,y,ink);
    } else {
      d(42,37,23,tone); d(42,37,22,page); d(42,37,18,wash);
      small(nominal,21,11,accent);
      b(12,64,28,2,accent); b(43,64,30,2,ink);
    }
    if (e.id==='slant') {
      // Each block climbs the margin on the "slanted" thousand.
      for (const x of [21,94]) {
        for (let i=0;i<4;i++) {
          big(nominal[i],x+i*14+1,top+8-i*5,accent,2,3);
          big(nominal[i],x+i*14,top+7-i*5,ink,2,3);
        }
      }
    } else {
      big(nominal,45,top+2,tone,size,fontY);
      big(nominal,42,top-1,page,size,fontY);
      big(nominal,43,top,ink,size,fontY);
    }
    b(21,51,45,8,page); small(unit,43,52,ink);
    b(35,60,17,6,wash); small(e.year,43,60,ink);
    switch (e.id) {
      case 'half-note':
        medal(115,35,21); eagle(115,22);
        l(ink,2,88,33,93,47,108,56); l(ink,2,142,33,137,47,122,56);
        for(let i=0;i<4;i++) {
          b(86+i*3,38+i*4,5,2,accent); b(140-i*3,38+i*4,5,2,accent);
        }
        break;
      case 'kerenka':
        f(ink,90,36,114,12,142,36,114,59);
        f(page,93,36,114,15,139,36,114,56);
        f(tone,96,36,114,18,136,36,114,53);
        d(115,35,16,wash); eagle(115,23);
        for (const x of [90,141]) for (const y of [18,52]) { d(x,y,6,ink); small('20',x,y-2,page); }
        break;
      case 'green-three':
        medal(115,35,22);
        d(115,35,16,ink); d(115,35,14,tone);
        // A large ornamental 3, not a modern portrait on an early small note.
        for (const x of [89,141]) {
          l(ink,1,x,19,x-2,27,x+2,40,x,51);
          for(let y=22;y<=48;y+=6) { d(x-2,y,2,accent); d(x+2,y-2,2,ink); }
        }
        big('3',116,26,ink,3,3); big('3',114,24,page,3,3);
        break;
      case 'slant':
        b(86,52,59,6,page);
        for (const x of [90,140]) {
          l(ink,1,x,51,x+5,55,x,59,x-5,55,x,51);
          b(x-1,54,3,2,accent);
        }
        small('РСФСР',115,53,ink);
        break;
      case 'novgorod':
        b(85,34,59,24,ink); b(87,36,55,20,page);
        for (const [x,y,w] of [[92,32,4],[136,32,4],[106,32,6],[122,29,7]]) onion(x,y,w);
        for (let i=0;i<7;i++) b(89+i*8,40,3,9,tone);
        b(82,53,67,8,ink); b(85,54,60,2,tone);
        // Bell-shaped silhouette of the Millennium of Russia monument.
        f(ink,99,53,103,47,106,36,112,32,119,36,122,47,126,53);
        d(112,33,6,ink); d(111,31,4,tone); b(110,20,4,9,ink); b(108,22,8,2,ink);
        b(105,40,13,2,tone); b(103,46,18,2,page); b(99,51,26,2,tone);
        break;
      case 'snowboard':
        f(tone,82,45,94,24,102,32,120,17,148,45,148,60,82,60);
        f(page,82,48,94,24,104,35,95,31,94,36,90,34);
        f(page,103,32,120,17,135,32,121,26,122,29,117,26,112,30);
        l(page,3,84,58,103,48,136,49,147,45);
        l(ink,5,110,47,105,41,117,36,124,37,127,43);
        l(tone,2,109,46,106,41,116,36);
        f(ink,108,36,113,24,118,22,125,36);
        f(accent,111,34,115,25,118,25,122,33);
        l(ink,4,100,24,111,28,120,25,128,21,133,16);
        d(114,20,6,ink); b(109,18,9,3,page); b(111,19,6,2,tone);
        l(ink,4,98,47,102,50,132,43,136,39);
        l(accent,2,99,46,103,49,132,42,135,39);
        star(92,18,5,page); star(139,33,4,page);
        break;
      case 'sevastopol':
        d(130,24,9,page); ripples();
        f(ink,91,54,96,46,106,45,109,41,120,43,127,46,134,54);
        f(tone,94,53,98,48,108,47,111,43,122,46,127,51);
        pillar(108,26,10,19); b(105,43,16,3,ink);
        l(ink,4,103,17,106,22,113,24,120,21,124,16);
        b(112,16,3,8,ink); b(109,16,5,2,ink);
        l(ink,1,86,23,89,25,93,22);
        break;
      case 'vladivostok':
        d(130,27,11,page); ripples();
        for (const x of [96,130]) {
          for (const n of [-3,-2,-1,1,2,3]) l(tone,1,x,18,x+n*5,41);
          l(ink,4,x-4,52,x,15,x+5,52); l(page,1,x-3,50,x,20);
          b(x-6,50,15,3,ink);
        }
        b(82,40,67,5,ink); b(82,40,67,1,page); b(82,44,67,1,tone);
        break;
      case 'chimes':
        f(ink,88,58,89,36,104,19,111,13,121,13,142,35,143,58);
        b(92,36,47,24,tone); b(92,34,47,2,page);
        for (const x of [94,133]) {
          b(x,21,5,34,ink); b(x+1,26,2,20,page); b(x-1,29,7,2,page);
          f(ink,x-2,22,x+2,15,x+7,22);
        }
        d(116,36,17,ink); d(116,36,15,page); d(116,36,14,ink);
        for (let i=0;i<12;i++) d(116+12*Math.sin(i*Math.PI/6),36+12*Math.cos(i*Math.PI/6),1,page);
        l(page,2,108,32,116,36,121,28); d(116,36,2,tone);
        break;
      case 'ural':
        d(131,26,11,page);
        b(82,48,67,12,tone);
        l(ink,3,83,47,92,41,103,45,131,42,147,39);
        // A granite storyteller with a long beard, seen from the Chelyabinsk side.
        f(ink,91,56,96,35,106,31,109,22,118,20,122,29,133,35,141,56);
        f(tone,96,50,99,36,106,34,110,42,119,34,131,37,136,52);
        f(ink,105,32,109,23,124,26,118,40,112,45);
        f(page,108,25,116,24,118,30,113,39,110,34);
        b(110,27,3,1,ink); b(109,31,6,1,ink); b(107,20,15,5,ink);
        l(ink,5,101,44,130,53); l(ink,4,128,41,119,55);
        l(ink,3,126,38,137,45); l(page,2,126,37,137,44);
        b(90,54,52,5,ink); b(92,55,48,1,page); break;
    }
    b(82,60,67,9,ink); small(e.year,115,62,page);
    for (const x of [94,136]) {
      star(x,64,3,wash); b(x-7,64,3,1,tone); b(x+5,64,3,1,tone);
    }
    b(8,4,87,1,WHITE); b(5,8,1,46,WHITE); b(154,9,2,62,tone);
    b(13,74,133,2,tone); b(4,72,7,3,accent);
  }

  // At most one immutable stamp per exhibit: < 1.1 MiB for the whole catalogue.
  const stamps = new Map();
  function draw(ctx,entry,x,y,width,rotateOnBoard=false) {
    const e = byId.get(typeof entry === 'string' ? entry : entry?.id);
    if (!e || !ctx || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(width) || width<=0) return false;
    const note = e.kind==='paper';
    const photo = note ? root.BanknotePhotos?.exhibit(e.id) : null;
    if(photo) {
      const ratio=photo.naturalWidth/photo.naturalHeight;
      const w=width*Math.min(1,ratio),h=width*Math.min(1,1/ratio);
      ctx.save();
      try {
        ctx.translate(x,y);
        if(rotateOnBoard&&ratio<1) ctx.rotate(-Math.PI/2);
        ctx.imageSmoothingEnabled=true;
        ctx.imageSmoothingQuality='high';
        ctx.drawImage(photo,-w/2,-h/2,w,h);
      } finally {ctx.restore();}
      return true;
    }
    let stamp = stamps.get(e.id);
    if (!stamp) {
      const w = note ? 160 : 84, h = note ? 80 : 84;
      if (root.document?.createElement) {
        stamp = root.document.createElement('canvas');
        stamp.width = w;
        stamp.height = h;
      } else {
        const Surface = root.OffscreenCanvas || ctx.canvas.constructor;
        stamp = new Surface(w,h);
      }
      const c = stamp.getContext('2d');
      if (!c) return false;
      (note ? paper : coin)(tools(c),e);
      stamps.set(e.id,stamp);
    }
    const height = note ? width/2 : width;
    ctx.save();
    try {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(stamp,x-width/2,y-height/2,width,height);
    } finally {
      ctx.restore();
    }
    return true;
  }

  const api = Object.freeze({VERSION,sets,entries,create,valid,consistent,draw});
  root.Collection = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
