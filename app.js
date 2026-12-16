/* 냉털앱 — 화면 동작
   data.js 의 INGREDIENTS · RECIPES · INITIAL_ITEMS 를 읽어
   localStorage 값(재료·장보기·선택 재료)을 그리고 바꾼다.

   저장 키 (항목마다 따로 — 기존 값 그대로 유지)
     naengteol_item:<id>  재료 1개 (JSON)
     naengteol_cart:<id>  장보기 1개 (JSON)
     naengteol_seeded     첫 실행 기본 재료를 채웠는지 ("1")
     naengteol_selected_ingredients  레시피 링크를 눌렀을 때 고른 재료 (JSON)
     naengteol_order_request         장보기 요청 링크를 눌렀을 때 담긴 목록 (JSON)
     naengteol_backup_v1             구조 변경 전 원본 백업 (1회)
     naengteol_migrated_v2           구조 변경을 마쳤다는 표시 (중복 실행 방지)
     naengteol_photo_draft           채팅에서 인식한 사진 등록 초안 (있으면 확인 화면에 채움)
   화면 상태(탭·보관 위치·소비기한·분류·정렬)는 sessionStorage 에만 둔다.

   날짜는 모두 한국 시간(Asia/Seoul)의 날짜 단위(YYYY-MM-DD)로만 계산한다. */
(function () {
  'use strict';

  /* ───────── 기본 상수 ───────── */
  var PLACE = { fridge: '냉장', freezer: '냉동', room: '실온' };
  var PLACES = ['all', 'fridge', 'freezer', 'room'];
  var EXP_LABEL = { own: '전체', over: '경과', soon: '임박', fresh: '여유', none: '기한 미등록' };
  var GROUPS = ['all', 'veg', 'meat', 'fresh', 'fruit', 'kimchi', 'seasoning', 'noodle', 'etc'];
  var CATS = ['veg', 'meat', 'fresh', 'fruit', 'kimchi', 'seasoning', 'noodle', 'etc'];
  var GROUP_LABEL = {
    all: '전체', veg: '채소·버섯', meat: '고기·해산물', fresh: '달걀·두부·유제품',
    fruit: '과일', kimchi: '김치·절임', seasoning: '조미료·양념', noodle: '면·곡류', etc: '기타',
    nonfood: '비식재료'
  };
  var SORTS = ['exp', 'recent', 'name', 'price'];
  var TABS = ['fridge', 'rec', 'shop'];
  var STATUS_USED = 'used';
  var STATUS_DISCARDED = 'discarded';
  var BACKUP_KEY = 'naengteol_backup_v1';
  var MIGRATION_FLAG = 'naengteol_migrated_v2';
  var PHOTO_DRAFT_KEY = 'naengteol_photo_draft';

  /* 이름만 보고 명백한 비식재료를 골라낸다 (dbKey 가 없는 기존 데이터용) */
  var NONFOOD_RE = /(약|정$|캡슐|시럽|판피린|드링크|숙취|해소|비타민|영양제|연고|밴드|마스크|세제|휴지|물티슈|생활용품|건전지|화장품|치약|칫솔)/;

  /* 재료명에 함께 적힌 수량·단위를 나눌 때 쓰는 단위 (긴 것부터) */
  var UNIT_WORDS = ['개입', '봉지', '스푼', '인분', '마리', '송이', '포기', '조각', '박스', '세트', '묶음',
    'kg', 'mL', 'ml', '컵', '알', '판', '줄', '단', '첩', '회', '필', '롤', 'L', 'g',
    '모', '대', '구', '개', '팩', '봉', '병', '통', '캔', '장', '쪽', '줌', '근', '매', '입', '호'];
  UNIT_WORDS.sort(function (a, b) { return b.length - a.length; });
  var SPLIT_RE = new RegExp('^(.+?)\\s*(\\d+(?:\\.\\d+)?)\\s*(' + UNIT_WORDS.join('|') + ')$');

  var DB = {};
  var ALIAS = [];
  var RECIPE_BY_ID = {};
  var PICK_WAIT = 700;
  var REC_WAIT = 700;
  var SPLASH_MIN = 900;

  INGREDIENTS.forEach(function (e) {
    DB[e.key] = e;
    ALIAS.push({ t: e.key, e: e });
    (e.aliases || []).forEach(function (a) { ALIAS.push({ t: a, e: e }); });
  });
  ALIAS.sort(function (a, b) { return b.t.length - a.t.length; });
  RECIPES.forEach(function (r) { RECIPE_BY_ID[r.id] = r; });

  /* ───────── 작은 도구 ───────── */
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtISO(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function parseISO(s) {
    var p = String(s == null ? '' : s).split('-');
    if (p.length !== 3) return null;
    var y = +p[0], m = +p[1], d = +p[2];
    if (!isFinite(y) || !isFinite(m) || !isFinite(d)) return null;
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    var dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    return dt;
  }
  function addDays(date, n) {
    var d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    d.setUTCDate(d.getUTCDate() + n);
    return d;
  }
  function dayNum(iso) {
    var p = parseISO(iso);
    return p ? Date.UTC(p.getUTCFullYear(), p.getUTCMonth(), p.getUTCDate()) / 86400000 : null;
  }
  function daysBetween(aISO, bISO) {
    var a = dayNum(aISO), b = dayNum(bISO);
    if (a === null || b === null) return null;
    return Math.round(b - a);
  }
  function fmtMD(iso) {
    var d = parseISO(iso);
    if (!d) return '-';
    var y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, day = d.getUTCDate();
    if (y !== TODAY_YEAR) return y + '.' + pad2(m) + '.' + pad2(day);
    return m + '.' + pad2(day);
  }
  function isoFromTs(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    try {
      var s = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
      }).format(d);
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    } catch (e) {}
    var k = new Date(d.getTime() + 9 * 3600000);
    return k.getUTCFullYear() + '-' + pad2(k.getUTCMonth() + 1) + '-' + pad2(k.getUTCDate());
  }
  function parsePrice(v) {
    var digits = String(v == null ? '' : v).replace(/[^0-9]/g, '');
    if (!digits) return null;
    var n = parseInt(digits, 10);
    if (!isFinite(n) || n <= 0) return null;
    return n;
  }
  function fmtPrice(p) {
    if (p === null || p === undefined || p === '') return '';
    var n = Number(p);
    if (!isFinite(n) || n <= 0) return '';
    return n.toLocaleString('ko-KR') + '원';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function newId(prefix) {
    return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }
  function clampNum(v, min, max) {
    var n = Number(v);
    if (!isFinite(n)) n = min;
    n = Math.round(n * 100) / 100;
    if (n < min) n = min;
    if (n > max) n = max;
    return n;
  }
  function sanitizeUnit(u, fallback) {
    var s = String(u == null ? '' : u).replace(/\s+/g, '');
    s = s.replace(/[^0-9A-Za-z가-힣%./×]/g, '');
    if (!s) s = '';
    s = s.slice(0, 6);
    return s || fallback || '개';
  }

  /* ───────── 한국 시간 기준 오늘 ───────── */
  function kstToday() {
    var now = new Date();
    try {
      var s = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
      }).format(now);
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    } catch (e) {}
    var k = new Date(now.getTime() + 9 * 3600000);
    return k.getUTCFullYear() + '-' + pad2(k.getUTCMonth() + 1) + '-' + pad2(k.getUTCDate());
  }
  var TODAY_ISO = kstToday();
  var TODAY_YEAR = +TODAY_ISO.slice(0, 4);

  /* ───────── 저장소 ───────── */
  var LS = {
    get: function (k, d) {
      try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; }
    },
    set: function (k, v) {
      try { localStorage.setItem(k, v); return true; } catch (e) { return false; }
    },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} },
    keys: function (prefix) {
      var out = [];
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (k && k.indexOf(prefix) === 0) out.push(k);
        }
      } catch (e) {}
      return out;
    }
  };
  var SS = {
    get: function (k, d) { try { var v = sessionStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
    set: function (k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
  };

  var parseErrors = 0;
  var saveFailed = false;

  function loadItems() {
    var arr = [];
    parseErrors = 0;
    LS.keys('naengteol_item:').forEach(function (k) {
      try {
        var o = JSON.parse(LS.get(k, ''));
        if (o && o.id && o.name) arr.push(o); else parseErrors++;
      } catch (e) { parseErrors++; }
    });
    return arr;
  }
  function saveItem(it) { if (!LS.set('naengteol_item:' + it.id, JSON.stringify(it))) saveFailed = true; }
  function loadCart() {
    var arr = [];
    LS.keys('naengteol_cart:').forEach(function (k) {
      try {
        var o = JSON.parse(LS.get(k, ''));
        if (o && o.id && o.name) arr.push(o);
      } catch (e) {}
    });
    return arr;
  }
  function saveCartItem(c) { if (!LS.set('naengteol_cart:' + c.id, JSON.stringify(c))) saveFailed = true; }

  /* ───────── 재료 이름 → 기본 데이터 ───────── */
  function resolveIng(text) {
    var s = String(text || '').replace(/\s+/g, ' ').trim();
    if (!s) return null;
    var compact = s.replace(/\s+/g, '');
    if (DB[s]) return DB[s];
    var i;
    for (i = 0; i < ALIAS.length; i++) {
      var t = ALIAS[i].t;
      if (t === s || t.replace(/\s+/g, '') === compact) return ALIAS[i].e;
    }
    for (i = 0; i < ALIAS.length; i++) {
      var t2 = ALIAS[i].t;
      if (t2.length >= 2 && compact.indexOf(t2) === 0) return ALIAS[i].e;
    }
    for (i = 0; i < ALIAS.length; i++) {
      var t3 = ALIAS[i].t;
      if (t3.length >= 2 && compact.indexOf(t3) >= 0) return ALIAS[i].e;
    }
    return null;
  }
  function entOf(it) {
    if (!it) return null;
    if (it.dbKey && DB[it.dbKey]) return DB[it.dbKey];
    if (it.ingredientName && DB[it.ingredientName]) return DB[it.ingredientName];
    return resolveIng(it.name);
  }
  function keyOf(it) {
    var ent = entOf(it);
    return ent ? ent.key : null;
  }
  function ingNameOf(it) {
    var ent = entOf(it);
    if (it.ingredientName) return it.ingredientName;
    return ent ? ent.key : (it.dbKey || '');
  }
  function guessIsFood(name, ent) {
    if (ent) return true;
    return !NONFOOD_RE.test(String(name || ''));
  }
  function isFoodOf(it) { return it && it.isFood === false ? false : true; }
  function isDiscarded(it) { return !!it && (it.status === STATUS_DISCARDED || it.status === 'wasted'); }
  function isResolved(it) { return !!it && (it.status === STATUS_USED || isDiscarded(it)); }
  function dbDays(ent, place) {
    if (!ent) return place === 'freezer' ? 30 : (place === 'room' ? 5 : 7);
    if (place === 'freezer') return (ent.freezable && ent.freezeDays) ? ent.freezeDays : 7;
    if (place === 'room') return ent.room || ent.fridge || 7;
    return ent.fridge || 7;
  }
  function groupOf(it) {
    var ent = entOf(it);
    var cat = ent ? ent.cat : 'etc';
    if (cat === 'sauce') return 'seasoning';
    if (cat === 'grain') return 'noodle';
    if (cat === 'green' || cat === 'root' || cat === 'veg') return 'veg';
    if (cat === 'meat' || cat === 'sea') return 'meat';
    if (cat === 'egg' || cat === 'tofu' || cat === 'dairy') return 'fresh';
    if (cat === 'fruit') return 'fruit';
    if (cat === 'kimchi') return 'kimchi';
    return 'etc';
  }
  function categoryOf(it) {
    if (it && CATS.indexOf(it.category) >= 0) return it.category;
    return groupOf(it);
  }
  function itemQty(it) {
    var n = Number(it && it.qty);
    if (!(isFinite(n) && n > 0)) n = Number(it && it.remainingQty);
    return (isFinite(n) && n > 0) ? Math.round(n * 100) / 100 : 1;
  }
  function itemUnit(it) { return (it && it.unit) ? String(it.unit) : '개'; }
  function hasExpiry(it) { return !!parseISO(it.expiresAt); }
  function itemDDay(it) { return daysBetween(TODAY_ISO, it.expiresAt); }

  /* 소비기한 표기 — D-Day 없이 일수 말로만 */
  function expiryInfo(it) {
    if (!hasExpiry(it)) return { st: 'none', text: '미등록' };
    var d = itemDDay(it);
    if (d === null) return { st: 'none', text: '미등록' };
    if (d < 0) return { st: 'over', text: (-d) + '일 경과' };
    if (d === 0) return { st: 'today', text: '오늘까지' };
    if (d <= 7) return { st: 'soon', text: d + '일 남음' };
    return { st: 'fresh', text: d + '일 남음' };
  }
  function daysLabel(d) {
    if (d === null || d === undefined) return '미등록';
    if (d < 0) return (-d) + '일 경과';
    if (d === 0) return '오늘까지';
    return d + '일 남음';
  }
  function itemState(it) {
    var st = expiryInfo(it).st;
    return st === 'today' ? 'soon' : st;
  }
  function estExpiryOf(name, ent, place, boughtAtISO) {
    var base = parseISO(boughtAtISO) || parseISO(TODAY_ISO);
    var days = dbDays(ent || resolveIng(name), place);
    return fmtISO(addDays(base, days));
  }
  function syncQty(it, n) {
    var v = Math.max(0, Math.round(Number(n) * 100) / 100);
    it.qty = v;
    it.remainingQty = v;
    return v;
  }

  /* ───────── 그림(사진) ───────── */
  var SVG_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var SVG_PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg>';
  var SVG_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>';
  var SVG_DOTS = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><circle cx="12" cy="5.4" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="18.6" r="1.7" fill="currentColor"/></svg>';

  var ART = {
    tofu: 'images/ing-tofu.jpg', egg: 'images/ing-egg.jpg', green: 'images/ing-green.jpg',
    root: 'images/ing-root.jpg', veg: 'images/ing-veg.jpg', meat: 'images/ing-meat.jpg',
    sea: 'images/ing-sea.jpg', dairy: 'images/ing-dairy.jpg', fruit: 'images/ing-fruit.jpg',
    kimchi: 'images/ing-kimchi.jpg', sauce: 'images/ing-sauce.jpg', grain: 'images/ing-grain.jpg',
    etc: 'images/ing-etc.jpg'
  };
  var DISH = {
    stew: 'images/dish-stew.jpg', jjigae: 'images/dish-jjigae.jpg', pancake: 'images/dish-pancake.jpg',
    toast: 'images/dish-toast.jpg', rice: 'images/dish-rice.jpg', salad: 'images/dish-salad.jpg',
    soup: 'images/dish-soup.jpg', noodle: 'images/dish-noodle.jpg', eggroll: 'images/dish-eggroll.jpg',
    tteok: 'images/dish-tteok.jpg', galbi: 'images/dish-galbi.jpg', grill: 'images/dish-grill.jpg',
    stirfry: 'images/dish-stirfry.jpg'
  };
  function photoTag(src, cls) {
    return '<img class="' + cls + '" src="' + src + '" alt="" loading="lazy" decoding="async" draggable="false">';
  }
  function artOf(it) {
    var ent = entOf(it);
    return ART[(ent && ent.cat) || 'etc'] || ART.etc;
  }

  /* ───────── 화면 상태 ───────── */
  var state = {
    tab: 'fridge',
    place: 'all',
    exp: 'own',
    group: 'all',
    sort: 'exp',
    q: '',
    bulk: false,
    selection: new Set(),
    menuId: null,
    recPage: 0,
    recLoading: false,
    recTimer: null,
    pickLoading: false,
    pickTimer: null,
    hist: 'all',
    items: [],
    cart: []
  };
  var addState = {
    mode: 'add', editId: null, mode2: 'manual',
    place: 'fridge', db: null, cat: '',
    qtyTouched: false, unitTouched: false, placeTouched: false, catTouched: false,
    photoUrls: []
  };
  var useStateId = null;
  var placeState = { id: null, place: 'fridge' };
  var stepsRecipeId = null;
  var toastTimer = null;
  var sheetTimers = {};

  function loadUiState() {
    var t = SS.get('naengteol_tab', 'fridge');
    state.tab = TABS.indexOf(t) >= 0 ? t : 'fridge';
    var p = SS.get('naengteol_place', 'all');
    state.place = PLACES.indexOf(p) >= 0 ? p : 'all';
    var e = SS.get('naengteol_exp', 'own');
    state.exp = ['own', 'over', 'soon', 'fresh', 'none'].indexOf(e) >= 0 ? e : 'own';
    var g = SS.get('naengteol_group', 'all');
    state.group = GROUPS.indexOf(g) >= 0 ? g : 'all';
    var s = SS.get('naengteol_sort', 'exp');
    if (s === 'bought') s = 'recent';
    state.sort = SORTS.indexOf(s) >= 0 ? s : 'exp';
  }

  /* ───────── 로딩 화면 ───────── */
  function initSplash() {
    var el = document.getElementById('splash');
    if (!el) return;
    document.documentElement.classList.add('splashing');
    window.setTimeout(function () {
      el.classList.add('done');
      document.documentElement.classList.remove('splashing');
      window.setTimeout(function () {
        if (el && el.parentNode) el.parentNode.removeChild(el);
      }, 420);
    }, SPLASH_MIN);
  }

  /* ───────── 첫 실행 기본 재료 ───────── */
  function seedIfNeeded() {
    if (LS.get('naengteol_seeded', null) !== null) return;
    INITIAL_ITEMS.forEach(function (s, i) {
      var ent = s.key && DB[s.key] ? DB[s.key] : resolveIng(s.name);
      var qty = 1;
      var it = {
        id: s.id, name: s.name, dbKey: s.key,
        ingredientName: ent ? ent.key : null,
        category: ent ? groupOf({ dbKey: s.key }) : 'etc',
        isFood: guessIsFood(s.name, ent),
        place: s.place, boughtAt: s.boughtAt, expiresAt: s.expiresAt || '',
        estimatedExpiresAt: estExpiryOf(s.name, ent, s.place, s.boughtAt),
        price: (s.price === undefined ? null : s.price),
        initialQty: qty, qty: qty, remainingQty: qty, unit: '개',
        status: 'active', memo: '', origin: 'user',
        createdAt: Date.now() + i, updatedAt: Date.now() + i
      };
      saveItem(it);
    });
    LS.set('naengteol_seeded', '1');
  }

  /* ───────── 1회성 구조 변경 (백업 → 항목 보강 → 표시) ───────── */
  function migrateItem(o) {
    var ent = entOf(o);
    var qty = Number(o.qty);
    if (!(isFinite(qty) && qty > 0)) qty = 1;
    var it = {};
    for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) it[k] = o[k];
    it.ingredientName = o.ingredientName || (ent ? ent.key : (o.dbKey || null));
    it.category = CATS.indexOf(o.category) >= 0 ? o.category : groupOf(o);
    if (typeof o.isFood !== 'boolean') it.isFood = guessIsFood(o.name, ent);
    it.initialQty = Number(o.initialQty) > 0 ? Number(o.initialQty) : qty;
    it.qty = qty;
    it.remainingQty = qty;
    it.unit = o.unit ? String(o.unit) : '개';
    if (typeof it.memo !== 'string') it.memo = '';
    if (!it.estimatedExpiresAt) it.estimatedExpiresAt = estExpiryOf(o.name, ent, o.place || 'fridge', o.boughtAt);
    it.updatedAt = o.updatedAt || o.createdAt || Date.now();
    /* 기존 values (expiresAt · boughtAt · price · status) 는 그대로 둔다 */
    return it;
  }

  function migrateData() {
    if (LS.get(MIGRATION_FLAG, '') === '1') return;
    if (LS.get(BACKUP_KEY, null) === null) {
      var raw = {};
      LS.keys('naengteol_item:').forEach(function (k) { raw[k] = LS.get(k, ''); });
      LS.keys('naengteol_cart:').forEach(function (k) { raw[k] = LS.get(k, ''); });
      ['naengteol_seeded', 'naengteol_selected_ingredients', 'naengteol_order_request'].forEach(function (k) {
        var v = LS.get(k, null);
        if (v !== null) raw[k] = v;
      });
      var ok = LS.set(BACKUP_KEY, JSON.stringify({ version: 1, createdAt: new Date().toISOString(), values: raw }));
      if (!ok) { saveFailed = true; return; }
    }
    var allOk = true;
    LS.keys('naengteol_item:').forEach(function (k) {
      var o;
      try { o = JSON.parse(LS.get(k, '')); } catch (e) { return; }
      if (!o || !o.id || !o.name) return;
      if (!LS.set(k, JSON.stringify(migrateItem(o)))) allOk = false;
    });
    if (allOk) LS.set(MIGRATION_FLAG, '1');
    else saveFailed = true;
  }

  /* ───────── 토스트 ───────── */
  function toast(msg) {
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    var sheetOpen = Array.prototype.some.call(document.querySelectorAll('.scrim'), function (sc) {
      return !sc.hidden && sc.classList.contains('show');
    });
    var bulkOn = !document.getElementById('bulkBar').hidden;
    var shopOn = !document.getElementById('shopBar').hidden;
    t.classList.toggle('top', sheetOpen);
    t.classList.toggle('up', !sheetOpen && bulkOn);
    t.classList.toggle('shop-up', !sheetOpen && !bulkOn && shopOn);
    void t.offsetWidth;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      t.classList.remove('show');
      setTimeout(function () { t.hidden = true; }, 220);
    }, 2400);
  }

  /* ───────── 바텀시트 ───────── */
  function openSheet(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.hidden = false;
    void el.offsetWidth;
    el.classList.add('show');
  }
  function closeSheet(el) {
    if (typeof el === 'string') el = document.getElementById(el);
    if (!el || el.hidden) return;
    el.classList.remove('show');
    clearTimeout(sheetTimers[el.id]);
    sheetTimers[el.id] = setTimeout(function () { el.hidden = true; }, 190);
  }
  function closeOpenSheets() {
    Array.prototype.forEach.call(document.querySelectorAll('.scrim'), function (el) {
      if (!el.hidden) closeSheet(el);
    });
  }

  /* ───────── 냉장고 · 요약 ───────── */
  var EMPTY_COPY = {
    all: { title: '냉장고가 비어 있어요', desc: '재료를 추가하면 임박 재료와 오늘의 추천을 챙겨 드려요.' },
    filter: { title: '조건에 맞는 재료가 없어요', desc: '필터를 바꾸거나 초기화하면 다시 볼 수 있어요.' },
    search: { title: '검색 결과가 없어요', desc: '다른 이름으로 찾아보거나 검색어를 지워 보세요.' }
  };

  function activeItems() {
    return state.items.filter(function (it) { return it.status === 'active'; });
  }

  function renderSummary() {
    var arr = activeItems();
    var c = { own: arr.length, over: 0, soon: 0, fresh: 0 };
    arr.forEach(function (it) {
      var st = itemState(it);
      if (st !== 'none') c[st]++;
    });
    document.getElementById('sumOwnNum').textContent = c.own;
    document.getElementById('sumOverNum').textContent = c.over;
    document.getElementById('sumSoonNum').textContent = c.soon;
    document.getElementById('sumFreshNum').textContent = c.fresh;
    Array.prototype.forEach.call(document.querySelectorAll('#summary .sum-card'), function (b) {
      var on = b.getAttribute('data-exp') === state.exp;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function renderPlaceTabs() {
    Array.prototype.forEach.call(document.querySelectorAll('#placeTabs .place-tab'), function (b) {
      var on = b.getAttribute('data-place') === state.place;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  function renderToolbar() {
    var sortSel = document.getElementById('sortSel');
    if (sortSel) sortSel.value = state.sort;
    var n = 0;
    if (state.group !== 'all') n++;
    if (state.exp !== 'own') n++;
    var badge = document.getElementById('filterBadge');
    badge.textContent = n;
    badge.hidden = n === 0;
    document.getElementById('filterBtn').setAttribute('aria-label', n ? '필터 ' + n + '개 적용됨' : '필터');
    var bulkBtn = document.getElementById('bulkBtn');
    bulkBtn.setAttribute('aria-pressed', state.bulk ? 'true' : 'false');
    document.getElementById('searchClear').hidden = !state.q;
    var si = document.getElementById('searchInput');
    if (si.value !== state.q) si.value = state.q;
  }

  function renderActiveFilters() {
    var el = document.getElementById('activeFilters');
    var out = [];
    if (state.exp !== 'own') out.push('<button class="fchip" type="button" data-clear="exp"><span>' + esc(EXP_LABEL[state.exp]) + '</span>' + SVG_X + '</button>');
    if (state.group !== 'all') out.push('<button class="fchip" type="button" data-clear="group"><span>' + esc(GROUP_LABEL[state.group]) + '</span>' + SVG_X + '</button>');
    if (!out.length) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    out.push('<button class="fchip reset" type="button" data-clear="all"><span>초기화</span></button>');
    el.innerHTML = out.join('');
    el.hidden = false;
  }

  function matchSearch(it) {
    var q = state.q.trim().toLowerCase();
    if (!q) return true;
    var ing = ingNameOf(it).toLowerCase();
    return String(it.name || '').toLowerCase().indexOf(q) >= 0 || ing.indexOf(q) >= 0;
  }

  function getFridgeList() {
    var arr = activeItems();
    if (state.place !== 'all') arr = arr.filter(function (it) { return it.place === state.place; });
    if (state.exp !== 'own') arr = arr.filter(function (it) { return itemState(it) === state.exp; });
    if (state.group !== 'all') arr = arr.filter(function (it) { return categoryOf(it) === state.group; });
    if (state.q.trim()) arr = arr.filter(matchSearch);

    arr.sort(function (a, b) {
      if (state.sort === 'recent') {
        return (b.createdAt || 0) - (a.createdAt || 0) ||
          String(b.boughtAt || '').localeCompare(String(a.boughtAt || '')) ||
          String(a.name || '').localeCompare(String(b.name || ''), 'ko');
      }
      if (state.sort === 'name') {
        return String(a.name || '').localeCompare(String(b.name || ''), 'ko') || (a.createdAt || 0) - (b.createdAt || 0);
      }
      if (state.sort === 'price') {
        var pa = Number(a.price), pb = Number(b.price);
        var va = (isFinite(pa) && pa > 0) ? pa : null;
        var vb = (isFinite(pb) && pb > 0) ? pb : null;
        if (va === null && vb === null) return String(a.name || '').localeCompare(String(b.name || ''), 'ko');
        if (va === null) return 1;
        if (vb === null) return -1;
        return va - vb || String(a.name || '').localeCompare(String(b.name || ''), 'ko');
      }
      var ea = hasExpiry(a), eb = hasExpiry(b);
      if (!ea && !eb) return String(a.name || '').localeCompare(String(b.name || ''), 'ko');
      if (!ea) return 1;
      if (!eb) return -1;
      return itemDDay(a) - itemDDay(b) || String(a.name || '').localeCompare(String(b.name || ''), 'ko');
    });
    return arr;
  }

  function cardHTML(it) {
    var info = expiryInfo(it);
    var checked = state.selection.has(it.id);
    var ing = ingNameOf(it);
    var metaBits = [];
    if (ing && ing !== it.name && String(it.name).indexOf(ing) < 0) metaBits.push(ing);
    metaBits.push(itemQty(it) + itemUnit(it));
    var dateBits = ['구매 ' + fmtMD(it.boughtAt || '')];
    if (hasExpiry(it)) dateBits.push('기한 ' + fmtMD(it.expiresAt));
    else {
      dateBits.push('기한 미등록');
      if (parseISO(it.estimatedExpiresAt)) dateBits.push('예상 ~' + fmtMD(it.estimatedExpiresAt));
    }
    return '<article class="card' + (checked ? ' is-sel' : '') + '" data-id="' + esc(it.id) + '" data-state="' + info.st + '">'
      + '<div class="card-main">'
      + '<label class="ck"><input type="checkbox" class="pick-cb" data-id="' + esc(it.id) + '"' + (checked ? ' checked' : '') + ' aria-label="' + esc(it.name) + ' 선택"><span class="ck-box">' + SVG_CHECK + '</span></label>'
      + '<div class="thumb" aria-hidden="true">' + photoTag(artOf(it), 'thumb-img') + '</div>'
      + '<div class="card-body">'
      + '<div class="card-top"><h3 class="card-name">' + esc(it.name) + '</h3>'
      + '<button class="card-more" type="button" data-act="menu" data-id="' + esc(it.id) + '" aria-label="' + esc(it.name) + ' 관리 메뉴" aria-haspopup="dialog">' + SVG_DOTS + '</button></div>'
      + '<p class="card-meta">' + esc(metaBits.join(' · ')) + '</p>'
      + '<div class="card-tags">'
      + '<span class="tag tag-place" data-place="' + esc(it.place) + '">' + (PLACE[it.place] || PLACE.fridge) + '</span>'
      + '<span class="tag tag-cat">' + esc(GROUP_LABEL[categoryOf(it)] || '기타') + '</span>'
      + (isFoodOf(it) ? '' : '<span class="tag tag-nonfood">비식재료</span>')
      + '<span class="tag tag-state st-' + info.st + '">' + info.text + '</span>'
      + '</div>'
      + '<p class="card-dates">' + esc(dateBits.join(' · ')) + '</p>'
      + (it.memo ? '<p class="card-memo">' + esc(it.memo) + '</p>' : '')
      + '</div></div></article>';
  }

  function renderFridge() {
    var listEl = document.getElementById('fridgeList');
    var emptyEl = document.getElementById('fridgeEmpty');
    var items = getFridgeList();
    document.getElementById('listCount').textContent = items.length + '개';

    if (items.length) {
      emptyEl.hidden = true;
      listEl.innerHTML = items.map(cardHTML).join('');
      return;
    }
    listEl.innerHTML = '';
    emptyEl.hidden = false;
    var filtered = state.place !== 'all' || state.exp !== 'own' || state.group !== 'all' || !!state.q.trim();
    var copy = EMPTY_COPY.all;
    if (state.q.trim()) copy = EMPTY_COPY.search;
    else if (filtered) copy = EMPTY_COPY.filter;
    if (!activeItems().length && !filtered) copy = EMPTY_COPY.all;
    document.getElementById('fridgeEmptyTitle').textContent = copy.title;
    document.getElementById('fridgeEmptyDesc').textContent = copy.desc;
    document.getElementById('fridgeEmptyAdd').hidden = filtered;
    document.getElementById('fridgeEmptyReset').hidden = !filtered;
  }

  function renderHistoryCount() {
    var n = state.items.filter(isResolved).length;
    document.getElementById('historyCount').textContent = n;
  }

  function renderErr() {
    var el = document.getElementById('errBanner');
    var txt = document.getElementById('errBannerText');
    if (parseErrors > 0) {
      txt.textContent = '저장된 재료 ' + parseErrors + '건을 읽지 못했어요. 앱을 다시 열어 확인해 주세요.';
      el.hidden = false;
    } else if (saveFailed) {
      txt.textContent = '변경 내용을 기기에 저장하지 못했어요. 저장 공간을 확인해 주세요.';
      el.hidden = false;
    } else {
      el.hidden = true;
    }
  }

  /* ───────── 필터 · 정렬 바꾸기 ───────── */
  function persist() {
    SS.set('naengteol_place', state.place);
    SS.set('naengteol_exp', state.exp);
    SS.set('naengteol_group', state.group);
    SS.set('naengteol_sort', state.sort);
  }
  function setPlace(p) {
    if (PLACES.indexOf(p) < 0) p = 'all';
    state.place = p;
    persist();
    renderPlaceTabs();
    renderFridge();
  }
  function setExp(e) {
    if (['own', 'over', 'soon', 'fresh', 'none'].indexOf(e) < 0) e = 'own';
    state.exp = e;
    persist();
    renderSummary();
    renderToolbar();
    renderActiveFilters();
    renderFridge();
  }
  function toggleExp(e) {
    if (e === 'own') setExp('own');
    else setExp(state.exp === e ? 'own' : e);
  }
  function setGroup(g) {
    if (GROUPS.indexOf(g) < 0) g = 'all';
    state.group = g;
    persist();
    renderToolbar();
    renderActiveFilters();
    renderFridge();
  }
  function setSort(s) {
    if (SORTS.indexOf(s) < 0) s = 'exp';
    state.sort = s;
    persist();
    renderFridge();
  }
  function setSearch(q) {
    state.q = String(q || '');
    renderToolbar();
    renderFridge();
  }
  function resetFilters() {
    state.place = 'all';
    state.exp = 'own';
    state.group = 'all';
    state.sort = 'exp';
    state.q = '';
    persist();
    renderPlaceTabs();
    renderSummary();
    renderToolbar();
    renderActiveFilters();
    renderFridge();
  }

  /* ───────── 재료 상태 · 수량 ───────── */
  function findItem(id) {
    for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id) return state.items[i];
    return null;
  }

  function setStatus(id, st) {
    if (['active', STATUS_USED, STATUS_DISCARDED].indexOf(st) < 0) return;
    var it = findItem(id);
    if (!it || it.status === st) return;
    var nm = it.name;
    it.status = st;
    it.updatedAt = Date.now();
    if (st === 'active') {
      delete it.resolvedAt;
      if (!(Number(it.qty) > 0)) syncQty(it, 1);
      if (!it.unit) it.unit = '개';
    } else {
      it.resolvedAt = new Date().toISOString();
    }
    saveItem(it);
    state.selection.delete(id);
    renderAll();
    if (st === STATUS_USED) toast('‘' + nm + '’ 사용 완료로 기록했어요');
    else if (st === STATUS_DISCARDED) toast('‘' + nm + '’ 폐기로 기록했어요 · 내역에서 복구할 수 있어요');
    else toast('‘' + nm + '’ 다시 보유 재료로 되돌렸어요');
  }

  /* ───────── 재료 관리 메뉴 ───────── */
  function openMenu(id) {
    var it = findItem(id);
    if (!it) return;
    state.menuId = id;
    document.getElementById('menuThumb').innerHTML = photoTag(artOf(it), 'menu-img');
    document.getElementById('menuName').textContent = it.name;
    document.getElementById('menuMeta').textContent = (PLACE[it.place] || '냉장') + ' · ' + itemQty(it) + itemUnit(it) + (isFoodOf(it) ? '' : ' · 비식재료');
    document.getElementById('menuPartialTail').textContent = '현재 ' + itemQty(it) + itemUnit(it);
    document.getElementById('menuPlaceTail').textContent = PLACE[it.place] || '냉장';
    openSheet('menuScrim');
  }

  /* ───────── 일부 사용 ───────── */
  function openUseSheet(id) {
    var it = findItem(id);
    if (!it) return;
    useStateId = id;
    var qty = itemQty(it);
    document.getElementById('useName').textContent = it.name + ' · 현재 ' + qty + itemUnit(it);
    var inp = document.getElementById('useQty');
    inp.value = 1;
    inp.max = qty;
    document.getElementById('useUnit').textContent = itemUnit(it);
    updateUseHint();
    openSheet('useScrim');
  }
  function useAmount() {
    var it = findItem(useStateId);
    var qty = it ? itemQty(it) : 1;
    return clampNum(document.getElementById('useQty').value, 1, qty);
  }
  function updateUseHint() {
    var it = findItem(useStateId);
    if (!it) return;
    var qty = itemQty(it);
    var use = useAmount();
    var left = Math.round((qty - use) * 100) / 100;
    var hint = document.getElementById('useHint');
    var submit = document.getElementById('useSubmit');
    if (left <= 0) {
      hint.textContent = '전부 사용해서 사용 완료로 기록돼요.';
      hint.className = 'hint warn';
      submit.textContent = '사용 완료로 기록';
    } else {
      hint.textContent = '사용 후 ' + left + itemUnit(it) + '가 남아요.';
      hint.className = 'hint';
      submit.textContent = '사용 처리';
    }
    document.getElementById('useMinus').disabled = use <= 1;
    document.getElementById('usePlus').disabled = use >= qty;
  }
  function submitUse() {
    var it = findItem(useStateId);
    if (!it) return;
    var qty = itemQty(it);
    var use = useAmount();
    if (!(use > 0) || use > qty) { toast('보유 수량보다 많이 사용할 수 없어요'); return; }
    var left = Math.round((qty - use) * 100) / 100;
    var nm = it.name, unit = itemUnit(it);
    it.unit = sanitizeUnit(unit);
    syncQty(it, left);
    it.updatedAt = Date.now();
    if (left <= 0) {
      it.status = STATUS_USED;
      it.resolvedAt = new Date().toISOString();
      state.selection.delete(it.id);
    }
    saveItem(it);
    closeSheet('useScrim');
    renderAll();
    toast(left <= 0
      ? '‘' + nm + '’ 사용 완료로 기록했어요'
      : '‘' + nm + '’ ' + use + unit + ' 사용 · ' + left + unit + ' 남았어요');
  }

  /* ───────── 보관 위치 변경 (기한은 그대로) ───────── */
  function openPlaceSheet(id) {
    var it = findItem(id);
    if (!it) return;
    placeState.id = id;
    placeState.place = PLACE[it.place] ? it.place : 'fridge';
    document.getElementById('placeSub').textContent = it.name + ' · ' + itemQty(it) + itemUnit(it);
    updatePlaceUI();
    openSheet('placeScrim');
  }
  function updatePlaceUI() {
    Array.prototype.forEach.call(document.querySelectorAll('#placePick .place-opt'), function (b) {
      var on = b.getAttribute('data-place') === placeState.place;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var it = findItem(placeState.id);
    var ent = it ? entOf(it) : null;
    var hint = document.getElementById('placeHint');
    var expTxt = it && hasExpiry(it) ? fmtMD(it.expiresAt) : '미등록';
    var est = it ? fmtMD(estExpiryOf(it.name, ent, placeState.place, it.boughtAt)) : '-';
    hint.className = 'hint';
    if (placeState.place === 'freezer' && ent && !ent.freezable) {
      hint.textContent = '냉동이 비추천인 재료예요. 소비기한은 그대로 두고 보관 위치만 바꿔요.';
      hint.className = 'hint warn';
    } else {
      hint.textContent = '소비기한은 바꾸지 않아요 (기한 ' + expTxt + ') · 예상 보관기한 ~' + est;
    }
  }
  function submitPlace() {
    var it = findItem(placeState.id);
    if (!it) return;
    var was = it.place;
    it.place = placeState.place;
    it.placeChangedAt = TODAY_ISO;
    it.updatedAt = Date.now();
    /* 소비기한(expiresAt)은 절대 바꾸지 않는다 */
    saveItem(it);
    closeSheet('placeScrim');
    renderAll();
    var nm = it.name;
    toast('‘' + nm + '’ ' + (PLACE[it.place] || '냉장') + '으로 ' + (was === it.place ? '저장했어요' : '옮겼어요') + ' · 기한은 그대로예요');
  }

  /* ───────── 일괄 관리 ───────── */
  function setBulk(on) {
    state.bulk = !!on;
    if (!state.bulk) state.selection.clear();
    renderFridge();
    renderBars();
  }
  function selectedItems() {
    return state.items.filter(function (it) {
      return it.status === 'active' && state.selection.has(it.id);
    });
  }
  function selectedFoodItems() {
    return selectedItems().filter(isFoodOf);
  }
  function bulkStatus(st) {
    var arr = selectedItems();
    if (!arr.length) { toast('재료를 먼저 선택해 주세요'); return; }
    arr.forEach(function (it) {
      it.status = st;
      it.resolvedAt = new Date().toISOString();
      it.updatedAt = Date.now();
      saveItem(it);
    });
    var n = arr.length;
    state.selection.clear();
    renderAll();
    toast(n + '개를 ' + (st === STATUS_USED ? '사용 완료' : '폐기') + '로 기록했어요');
  }

  /* ───────── 바 (일괄 · 장보기) ───────── */
  function renderBars() {
    var showBulk = state.bulk && state.tab === 'fridge';
    var bulkBar = document.getElementById('bulkBar');
    bulkBar.hidden = !showBulk;
    document.body.classList.toggle('bulk-on', showBulk);
    var n = state.selection.size;
    document.getElementById('bulkCount').textContent = n + '개 선택';
    ['bulkUsed', 'bulkWasted'].forEach(function (id) {
      document.getElementById(id).disabled = n === 0;
    });
    var recipe = document.getElementById('bulkRecipe');
    recipe.classList.toggle('is-off', n === 0);
    recipe.setAttribute('aria-disabled', n === 0 ? 'true' : 'false');
    document.getElementById('shopBar').hidden = !(state.cart.length > 0 && state.tab === 'shop');
  }

  function saveSelectedIngredients() {
    var items = selectedFoodItems();
    var payload = {
      names: items.map(function (it) { return it.name; }),
      keys: items.map(function (it) { return keyOf(it); }).filter(Boolean),
      items: items.map(function (it) {
        return { id: it.id, name: it.name, key: keyOf(it), place: it.place, expiresAt: it.expiresAt };
      }),
      savedAt: new Date().toISOString()
    };
    LS.set('naengteol_selected_ingredients', JSON.stringify(payload));
    return payload;
  }

  function savedSelection() {
    var raw = LS.get('naengteol_selected_ingredients', '');
    if (!raw) return null;
    var o = null;
    try { o = JSON.parse(raw); } catch (e) { return null; }
    if (!o) return null;
    if (Array.isArray(o)) {
      var arrKeys = o.map(function (n) {
        var r = resolveIng(String(n));
        return r ? r.key : String(n);
      }).filter(Boolean);
      if (!arrKeys.length) return null;
      return { names: o.map(String), keys: arrKeys };
    }
    if (typeof o !== 'object') return null;
    var names = Array.isArray(o.names) ? o.names.map(String) : (Array.isArray(o.items) ? o.items.map(function (x) { return String((x && x.name) || ''); }).filter(Boolean) : []);
    var keys = Array.isArray(o.keys) ? o.keys.map(String).filter(Boolean) : [];
    if (!keys.length) {
      var src = (Array.isArray(o.items) && o.items.length) ? o.items : names;
      keys = src.map(function (x) {
        if (x && typeof x === 'object') {
          if (x.key && DB[x.key]) return x.key;
          var r = resolveIng(x.name || x.key || '');
          return r ? r.key : '';
        }
        var r2 = resolveIng(String(x));
        return r2 ? r2.key : '';
      }).filter(Boolean);
    }
    if (!names.length && !keys.length) return null;
    if (!names.length) names = keys.slice();
    return { names: names, keys: keys };
  }

  /* ───────── 오늘의 추천 (식재료만) ───────── */
  function rankRecipes(items) {
    var owned = {}, soon = {};
    items.filter(isFoodOf).forEach(function (it) {
      var k = keyOf(it);
      if (!k) return;
      owned[k] = true;
      var d = itemDDay(it);
      if (d !== null && d <= 3) soon[k] = true;
    });
    var out = [];
    RECIPES.forEach(function (r) {
      var matched = r.main.filter(function (k) { return owned[k]; });
      if (!matched.length) return;
      var missing = r.main.length - matched.length;
      var imm = matched.filter(function (k) { return soon[k]; }).length;
      var score = matched.length * 10 + imm * 6 + (missing === 0 ? 8 : 0) - missing * 2;
      out.push({ r: r, score: score, matched: matched.length, missing: missing });
    });
    out.sort(function (a, b) {
      return b.score - a.score || b.matched - a.matched || a.missing - b.missing || a.r.name.localeCompare(b.r.name, 'ko');
    });
    return out.map(function (x) { return x.r; });
  }
  function pickRecipesFor(keys) {
    var set = {};
    (keys || []).forEach(function (k) {
      var r = DB[k] ? k : null;
      if (!r) { var rr = resolveIng(String(k)); r = rr ? rr.key : null; }
      if (r) set[r] = true;
    });
    var out = [];
    RECIPES.forEach(function (r) {
      var m = r.main.filter(function (k) { return set[k]; }).length;
      if (!m) return;
      out.push({ r: r, m: m, missing: r.main.length - m });
    });
    out.sort(function (a, b) { return b.m - a.m || a.missing - b.missing || a.r.name.localeCompare(b.r.name, 'ko'); });
    return out.map(function (x) { return x.r; });
  }
  function skeletonHTML(n, caption) {
    var out = '';
    if (caption) out += '<div class="sk-cap" role="status"><span class="spin" aria-hidden="true"></span>' + esc(caption) + '</div>';
    for (var i = 0; i < n; i++) {
      out += '<div class="sk-card" aria-hidden="true">'
        + '<div class="sk-top"><div class="sk sk-art"></div><div class="sk-lines">'
        + '<div class="sk sk-title"></div>'
        + '<div class="sk-tags"><span class="sk sk-tag"></span><span class="sk sk-tag"></span></div>'
        + '<div class="sk sk-row"></div><div class="sk sk-row"></div><div class="sk sk-row short"></div>'
        + '</div></div><div class="sk sk-btn"></div></div>';
    }
    return out;
  }
  function recipeCardHTML(r, ctx) {
    ctx = ctx || {};
    var activeByKey = {};
    state.items.forEach(function (it) {
      if (it.status !== 'active' || !isFoodOf(it)) return;
      var k = keyOf(it);
      if (!k) return;
      var d = itemDDay(it);
      if (d === null) return;
      if (!(k in activeByKey) || d < activeByKey[k]) activeByKey[k] = d;
    });
    var pickSet = {};
    if (ctx.mode === 'pick') (ctx.selectedKeys || []).forEach(function (k) { pickSet[k] = true; });
    var haveLabel = ctx.mode === 'pick' ? '선택' : '보유';
    var ings = r.main.map(function (k) {
      var has = ctx.mode === 'pick' ? !!pickSet[k] : (k in activeByKey);
      var d = activeByKey[k];
      var dd = '';
      if (has && typeof d === 'number' && d <= 7) {
        var dcls = d < 0 ? 'st-over' : (d === 0 ? 'st-today' : 'st-soon');
        dd = '<span class="ing-dday ' + dcls + '">' + esc(daysLabel(d)) + '</span>';
      }
      return '<li class="' + (has ? 'have' : 'need') + '">'
        + '<span class="ic" aria-hidden="true">' + (has ? SVG_CHECK : SVG_PLUS) + '</span>'
        + '<span class="ing-name">' + esc(k) + '</span>'
        + '<span class="ing-state">' + (has ? haveLabel : '부족') + '</span>'
        + dd + '</li>';
    }).join('');
    return '<article class="rec-card" data-rid="' + esc(r.id) + '">'
      + '<div class="rec-top">'
      + '<button type="button" class="dish" data-act="steps" data-rid="' + esc(r.id) + '" aria-label="' + esc(r.name) + ' 조리 순서 보기">' + photoTag(DISH[r.art] || DISH.stew, 'dish-img') + '</button>'
      + '<div class="rec-info">'
      + '<div class="rec-title-row"><h3>' + esc(r.name) + '</h3><button type="button" class="steps-link" data-act="steps" data-rid="' + esc(r.id) + '">조리 순서</button></div>'
      + '<div class="rec-tags"><span class="tag tag-info">' + r.time + '분</span><span class="tag tag-info">' + r.serves + '인분</span></div>'
      + '<ul class="rec-ings">' + ings + '</ul>'
      + '</div></div>'
      + '<button type="button" class="cook-btn" data-act="cook" data-rid="' + esc(r.id) + '">요리 완료 · 재료 차감</button>'
      + '</article>';
  }

  function renderBanner(items) {
    var el = document.getElementById('immBanner');
    var title = document.getElementById('bannerTitle');
    var sub = document.getElementById('bannerSub');
    var food = items.filter(isFoodOf);
    var soon = food.filter(function (it) { return itemState(it) === 'soon'; })
      .sort(function (a, b) { return itemDDay(a) - itemDDay(b); });
    var over = food.filter(function (it) { return itemState(it) === 'over'; })
      .sort(function (a, b) { return itemDDay(a) - itemDDay(b); });
    if (soon.length) {
      el.classList.remove('calm');
      title.textContent = '임박한 재료가 있어요!';
      var parts = soon.slice(0, 2).map(function (it) { return it.name + ' (' + expiryInfo(it).text + ')'; });
      var txt = parts.join(', ');
      if (soon.length > 2) txt += ' 외 ' + (soon.length - 2) + '개';
      if (over.length) txt += ' · 지난 재료 ' + over.length + '개';
      sub.textContent = txt;
      el.setAttribute('data-state', 'soon');
    } else if (over.length) {
      el.classList.remove('calm');
      title.textContent = '기한이 지난 재료가 있어요';
      var oparts = over.slice(0, 2).map(function (it) { return it.name + ' (' + expiryInfo(it).text + ')'; });
      var otxt = oparts.join(', ');
      if (over.length > 2) otxt += ' 외 ' + (over.length - 2) + '개';
      sub.textContent = otxt + ' · 먼저 확인해 보세요';
      el.setAttribute('data-state', 'over');
    } else if (food.length) {
      el.classList.add('calm');
      title.textContent = '임박한 재료가 없어요';
      sub.textContent = '지금 재료로 만들 수 있는 추천이에요';
      el.setAttribute('data-state', 'calm');
    } else {
      el.classList.add('calm');
      title.textContent = '임박한 재료가 없어요';
      sub.textContent = '냉장고가 비어 있어요 · 재료를 추가해 보세요';
      el.setAttribute('data-state', 'empty');
    }
  }

  function renderPickSection() {
    var sec = document.getElementById('pickSection');
    var sel = savedSelection();
    if (!sel) { sec.hidden = true; return; }
    sec.hidden = false;
    var chips = document.getElementById('pickChips');
    var labels = (sel.names && sel.names.length) ? sel.names : sel.keys;
    chips.innerHTML = labels.map(function (n) { return '<span class="pick-chip">' + esc(n) + '</span>'; }).join('');
    var listEl = document.getElementById('pickList');
    var emptyEl = document.getElementById('pickEmpty');
    if (state.pickLoading) {
      listEl.hidden = false;
      emptyEl.hidden = true;
      listEl.setAttribute('aria-busy', 'true');
      listEl.innerHTML = skeletonHTML(2, '선택한 재료로 요리를 찾는 중…');
      return;
    }
    listEl.removeAttribute('aria-busy');
    var picked = pickRecipesFor(sel.keys);
    if (!picked.length) {
      listEl.innerHTML = '';
      listEl.hidden = true;
      emptyEl.hidden = false;
      return;
    }
    listEl.hidden = false;
    emptyEl.hidden = true;
    listEl.innerHTML = picked.slice(0, 4).map(function (r) {
      return recipeCardHTML(r, { mode: 'pick', selectedKeys: sel.keys });
    }).join('');
  }

  function renderRec() {
    var items = activeItems();
    renderBanner(items);
    renderPickSection();
    var refreshBtn = document.getElementById('refreshRec');
    var moreBtn = document.getElementById('moreRec');
    var listEl = document.getElementById('recList');
    var emptyEl = document.getElementById('recEmpty');
    var noteEl = document.getElementById('recNote');
    var food = items.filter(isFoodOf);
    refreshBtn.disabled = state.recLoading || !food.length;

    if (!items.length) {
      listEl.innerHTML = '';
      listEl.hidden = true;
      emptyEl.hidden = false;
      document.getElementById('recEmptyTitle').textContent = '냉장고가 비어 있어요';
      document.getElementById('recEmptyDesc').textContent = '재료를 추가하면 지금 만들 수 있는 요리를 추천해 드려요.';
      document.getElementById('recEmptyAdd').hidden = false;
      document.getElementById('recAskLink').hidden = true;
      moreBtn.hidden = true;
      noteEl.textContent = '';
      return;
    }
    var ranked = rankRecipes(items);
    if (!ranked.length) {
      listEl.innerHTML = '';
      listEl.hidden = true;
      emptyEl.hidden = false;
      document.getElementById('recEmptyTitle').textContent = '지금 재료로 만들 수 있는 레시피가 없어요';
      document.getElementById('recEmptyDesc').textContent = '식재료를 조금 더 추가하거나, 보유 재료를 그대로 보내 추천을 요청해 보세요.';
      document.getElementById('recEmptyAdd').hidden = true;
      document.getElementById('recAskLink').hidden = false;
      moreBtn.hidden = true;
      noteEl.textContent = '';
      return;
    }
    emptyEl.hidden = true;
    listEl.hidden = false;
    if (state.recLoading) {
      listEl.setAttribute('aria-busy', 'true');
      listEl.innerHTML = skeletonHTML(2, '새로운 요리를 고르는 중…');
      moreBtn.hidden = false;
      moreBtn.disabled = true;
      noteEl.textContent = '불러오는 중…';
      return;
    }
    listEl.removeAttribute('aria-busy');
    moreBtn.disabled = false;
    var pageSize = 2;
    var start = (state.recPage * pageSize) % ranked.length;
    var picks = [];
    for (var i = 0; i < Math.min(pageSize, ranked.length); i++) picks.push(ranked[(start + i) % ranked.length]);
    listEl.innerHTML = picks.map(function (r) { return recipeCardHTML(r, { mode: 'rec' }); }).join('');
    noteEl.textContent = '식재료 ' + food.length + '개 기준';
    moreBtn.hidden = ranked.length <= pageSize;
  }

  function startPickFlow() {
    switchTab('rec');
    state.pickLoading = true;
    renderRec();
    clearTimeout(state.pickTimer);
    state.pickTimer = setTimeout(function () {
      state.pickLoading = false;
      renderRec();
    }, PICK_WAIT);
  }
  function refreshRecs() {
    if (state.recLoading) return;
    if (!activeItems().filter(isFoodOf).length) { toast('식재료를 먼저 추가해 주세요'); return; }
    state.recLoading = true;
    state.recPage = state.recPage + 1;
    renderRec();
    clearTimeout(state.recTimer);
    state.recTimer = setTimeout(function () {
      state.recLoading = false;
      renderRec();
    }, REC_WAIT);
  }

  /* ───────── 조리 순서 · 요리 완료 ───────── */
  function openSteps(rid) {
    var r = RECIPE_BY_ID[rid];
    if (!r) return;
    stepsRecipeId = rid;
    var activeByKey = {};
    state.items.forEach(function (it) {
      if (it.status !== 'active' || !isFoodOf(it)) return;
      var k = keyOf(it);
      if (!k) return;
      if (!activeByKey[k] || itemDDay(it) < itemDDay(activeByKey[k])) activeByKey[k] = it;
    });
    var chips = r.main.map(function (k) {
      var has = !!activeByKey[k];
      return '<span class="need-chip' + (has ? ' have' : '') + '">' + (has ? SVG_CHECK : '') + esc(k) + (has ? '' : ' · 부족') + '</span>';
    }).join('');
    if (r.bonus && r.bonus.length) {
      chips += r.bonus.map(function (k) { return '<span class="need-chip">+ ' + esc(k) + '</span>'; }).join('');
    }
    var steps = r.steps.map(function (s, i) {
      return '<li><span class="num">' + (i + 1) + '</span><span>' + esc(s) + '</span></li>';
    }).join('');
    document.getElementById('stepsBody').innerHTML =
      '<div class="steps-hero">'
      + '<div class="dish" aria-hidden="true">' + photoTag(DISH[r.art] || DISH.stew, 'dish-img') + '</div>'
      + '<div><h3>' + esc(r.name) + '</h3><div class="rec-tags"><span class="tag tag-info">' + r.time + '분</span><span class="tag tag-info">' + r.serves + '인분</span></div></div>'
      + '</div>'
      + '<div class="steps-need">' + chips + '</div>'
      + '<ol class="steps-list">' + steps + '</ol>';
    openSheet('stepsScrim');
  }
  function cookRecipe(rid) {
    var r = RECIPE_BY_ID[rid];
    if (!r) return;
    var usedKeys = [];
    r.main.forEach(function (k) {
      var cands = activeItems().filter(function (it) { return isFoodOf(it) && keyOf(it) === k; });
      if (!cands.length) return;
      cands.sort(function (a, b) { return itemDDay(a) - itemDDay(b); });
      var target = cands[0];
      target.status = STATUS_USED;
      target.resolvedAt = new Date().toISOString();
      target.updatedAt = Date.now();
      saveItem(target);
      state.selection.delete(target.id);
      usedKeys.push(k);
    });
    if (!usedKeys.length) { toast('차감할 보유 재료가 없어요'); return; }
    closeSheet('stepsScrim');
    renderAll();
    toast(usedKeys.join(' · ') + ' 사용 완료로 차감했어요');
  }

  /* ───────── 사용 완료 · 폐기 내역 ───────── */
  function renderHistory() {
    var arr = state.items.filter(function (it) {
      if (!isResolved(it)) return false;
      if (state.hist === 'all') return true;
      if (state.hist === STATUS_USED) return it.status === STATUS_USED;
      return isDiscarded(it);
    });
    arr.sort(function (a, b) { return (Date.parse(b.resolvedAt || '') || 0) - (Date.parse(a.resolvedAt || '') || 0); });
    Array.prototype.forEach.call(document.querySelectorAll('#histTabs .seg-tab'), function (b) {
      var on = b.getAttribute('data-hist') === state.hist;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var listEl = document.getElementById('histList');
    var emptyEl = document.getElementById('histEmpty');
    if (!arr.length) {
      listEl.innerHTML = '';
      emptyEl.hidden = false;
      document.getElementById('histEmptyTitle').textContent = state.hist === STATUS_USED ? '사용 완료한 재료가 없어요' : (state.hist === STATUS_DISCARDED ? '폐기한 재료가 없어요' : '아직 내역이 없어요');
      return;
    }
    emptyEl.hidden = true;
    listEl.innerHTML = arr.map(function (it) {
      var used = it.status === STATUS_USED;
      var when = isoFromTs(it.resolvedAt);
      return '<div class="hist-row" data-id="' + esc(it.id) + '">'
        + '<span class="tag-hist ' + (used ? 'used' : 'wasted') + '">' + (used ? '사용완료' : '폐기') + '</span>'
        + '<div class="hist-body"><b class="hist-name">' + esc(it.name) + '</b>'
        + '<span class="hist-sub">' + (PLACE[it.place] || '냉장') + ' · ' + itemQty(it) + itemUnit(it) + ' · ' + (when ? fmtMD(when) : '-') + '</span></div>'
        + '<button class="hist-restore" type="button" data-act="restore" data-id="' + esc(it.id) + '">복구</button>'
        + '</div>';
    }).join('');
  }
  function openHistory() {
    renderHistory();
    openSheet('histScrim');
  }

  /* ───────── 장보기 ───────── */
  function weekBounds() {
    var t = parseISO(TODAY_ISO);
    var dow = (new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate())).getUTCDay() + 6) % 7;
    /* 한국 시간 기준 이번 주 월요일 00:00 */
    var start = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() - dow) - 9 * 3600000;
    return { start: start, end: start + 7 * 86400000 };
  }
  function weeklyTally() {
    var b = weekBounds();
    var used = 0, wasted = 0;
    state.items.forEach(function (it) {
      if (!isResolved(it)) return;
      var t = Date.parse(it.resolvedAt || '');
      if (isNaN(t) || t < b.start || t >= b.end) return;
      if (it.status === STATUS_USED) used++; else wasted++;
    });
    var total = used + wasted;
    return { used: used, wasted: wasted, total: total, pct: total ? Math.round(used / total * 100) : null };
  }
  function cartRowHTML(c) {
    return '<div class="cart-row' + (c.checked ? ' done' : '') + '" data-cid="' + esc(c.id) + '">'
      + '<label class="ck cart-ck"><input type="checkbox" class="cart-cb" data-id="' + esc(c.id) + '"' + (c.checked ? ' checked' : '') + ' aria-label="' + esc(c.name) + ' 장보기 완료"><span class="ck-box">' + SVG_CHECK + '</span></label>'
      + '<div class="cart-info"><span class="cart-name">' + esc(c.name) + '</span>' + (c.qty ? '<span class="cart-qty">' + esc(c.qty) + '</span>' : '') + '</div>'
      + '<button type="button" class="cart-del" data-act="cart-del" data-id="' + esc(c.id) + '" aria-label="' + esc(c.name) + ' 삭제">' + SVG_X + '</button>'
      + '</div>';
  }
  function renderShop() {
    var tally = weeklyTally();
    var pctEl = document.getElementById('ratePct');
    var subEl = document.getElementById('rateSub');
    var fillUsed = document.getElementById('rateFillUsed');
    var fillWaste = document.getElementById('rateFillWaste');
    var bar = document.getElementById('rateBar');
    var note = document.getElementById('rateNote');
    if (tally.total === 0) {
      pctEl.textContent = '-';
      pctEl.classList.add('none');
      fillUsed.style.width = '0%';
      fillWaste.style.width = '0%';
      bar.setAttribute('aria-valuenow', '0');
      bar.setAttribute('aria-valuetext', '기록 없음');
      subEl.textContent = '사용완료 0 · 폐기 0';
      note.textContent = '이번 주 기록이 없어요. 재료를 사용 완료·폐기로 표시하면 털이율이 계산돼요.';
    } else {
      var usedPct = Math.round(tally.used / tally.total * 100);
      pctEl.textContent = tally.pct + '%';
      pctEl.classList.remove('none');
      fillUsed.style.width = usedPct + '%';
      fillWaste.style.width = (100 - usedPct) + '%';
      bar.setAttribute('aria-valuenow', String(tally.pct));
      bar.setAttribute('aria-valuetext', '사용완료 ' + tally.used + ', 폐기 ' + tally.wasted);
      subEl.textContent = '사용완료 ' + tally.used + ' · 폐기 ' + tally.wasted;
      note.textContent = tally.wasted === 0 ? '이번 주 폐기 없이 알뜰하게 다 썼어요!' : '폐기 ' + tally.wasted + '건은 다음엔 임박할 때 미리 써 보세요.';
    }
    var listEl = document.getElementById('cartList');
    var emptyEl = document.getElementById('cartEmpty');
    var cart = state.cart.slice().sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
    if (!cart.length) {
      listEl.innerHTML = '';
      listEl.hidden = true;
      emptyEl.hidden = false;
    } else {
      emptyEl.hidden = true;
      listEl.hidden = false;
      listEl.innerHTML = cart.map(cartRowHTML).join('');
    }
  }
  function deleteCart(id) {
    var c = null;
    for (var i = 0; i < state.cart.length; i++) if (state.cart[i].id === id) c = state.cart[i];
    LS.del('naengteol_cart:' + id);
    renderAll();
    toast(c ? '‘' + c.name + '’ 장보기 목록에서 뺐어요' : '장보기 목록에서 뺐어요');
  }
  function onCartChange(e) {
    var cb = e.target && e.target.closest ? e.target.closest('input.cart-cb') : null;
    if (!cb) return;
    var id = cb.getAttribute('data-id');
    var c = null;
    for (var i = 0; i < state.cart.length; i++) if (state.cart[i].id === id) c = state.cart[i];
    if (!c) return;
    c.checked = !!cb.checked;
    saveCartItem(c);
    var row = cb.closest('.cart-row');
    if (row) row.classList.toggle('done', c.checked);
  }

  /* ───────── 필터 시트 ───────── */
  function expOptsHTML() {
    return '<button class="opt-btn' + (state.exp === 'none' ? ' on' : '') + '" type="button" data-exp="none" aria-pressed="' + (state.exp === 'none' ? 'true' : 'false') + '">기한 미등록만 보기</button>';
  }
  function buildFilterOptions() {
    var cats = document.getElementById('catOpts');
    cats.innerHTML = GROUPS.map(function (g) {
      return '<button class="opt-btn" type="button" data-group="' + g + '" aria-pressed="' + (state.group === g ? 'true' : 'false') + '">' + esc(GROUP_LABEL[g]) + '</button>';
    }).join('');
    document.getElementById('expOpts').innerHTML = expOptsHTML();
  }
  function syncFilterOptions() {
    Array.prototype.forEach.call(document.querySelectorAll('#catOpts .opt-btn'), function (b) {
      var on = b.getAttribute('data-group') === state.group;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var exps = document.getElementById('expOpts');
    if (exps) exps.innerHTML = expOptsHTML();
  }

  /* ───────── 재료명에서 수량·단위 나누기 ───────── */
  function splitName(text) {
    var s = String(text || '').replace(/\s+/g, ' ').trim();
    if (!s) return null;
    var m = s.match(SPLIT_RE);
    if (!m) return null;
    var nm = m[1].replace(/[\s,]+$/, '').trim();
    var qty = Number(m[2]);
    var unit = m[3];
    if (!nm || !(qty > 0)) return null;
    return { name: nm, qty: Math.round(qty * 100) / 100, unit: unit };
  }

  /* ───────── 재료 추가 · 수정 시트 ───────── */
  function buildCategorySelect() {
    var sel = document.getElementById('addCat');
    var html = CATS.map(function (c) {
      return '<option value="' + c + '">' + esc(GROUP_LABEL[c]) + '</option>';
    }).join('');
    html += '<option value="nonfood">비식재료 (레시피 추천 제외)</option>';
    sel.innerHTML = html;
  }
  function setAddModeUI() {
    var editing = addState.mode === 'edit';
    document.getElementById('addTitle').textContent = editing ? '재료 수정' : '재료 추가';
    document.getElementById('addSub').textContent = editing
      ? '이름·수량·보관 위치·기한·가격을 바꿀 수 있어요'
      : '직접 입력하거나 사진으로 등록해요';
    document.getElementById('addSubmit').textContent = editing ? '저장하기' : '추가하기';
    document.getElementById('addModeTabs').hidden = editing;
    if (editing) setAddMode2('manual');
    var photo = addState.mode2 === 'photo' && !editing;
    document.getElementById('panelManual').hidden = photo;
    document.getElementById('panelPhoto').hidden = !photo;
    document.getElementById('addSubmit').hidden = photo;
    document.getElementById('photoSubmit').hidden = !photo;
  }
  function setAddMode2(m) {
    addState.mode2 = m === 'photo' ? 'photo' : 'manual';
    Array.prototype.forEach.call(document.querySelectorAll('#addModeTabs .mode-tab'), function (b) {
      var on = b.getAttribute('data-mode') === addState.mode2;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var photo = addState.mode2 === 'photo' && addState.mode !== 'edit';
    document.getElementById('panelManual').hidden = photo;
    document.getElementById('panelPhoto').hidden = !photo;
    document.getElementById('addSubmit').hidden = photo;
    document.getElementById('photoSubmit').hidden = !photo;
    if (photo) loadPhotoDraft();
  }

  function updateAddPlaceUI() {
    Array.prototype.forEach.call(document.querySelectorAll('#addPlace button'), function (b) {
      var on = b.getAttribute('data-place') === addState.place;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function addCatValue() {
    return document.getElementById('addCat').value || addState.cat || 'etc';
  }
  function updateAddCat() {
    var sel = document.getElementById('addCat');
    sel.value = addState.cat || 'etc';
    var hint = document.getElementById('catHint');
    var name = document.getElementById('addName').value.trim();
    if (addState.cat === 'nonfood') {
      hint.className = 'hint warn';
      hint.textContent = '비식재료로 등록하면 레시피 추천에서 빠져요.';
    } else if (addState.catTouched) {
      hint.className = 'hint';
      hint.textContent = '직접 고른 카테고리로 저장해요.';
    } else if (name) {
      hint.className = 'hint ok';
      hint.textContent = '재료명에 맞춰 자동으로 골라 두었어요 · 바꿀 수 있어요.';
    } else {
      hint.className = 'hint';
      hint.textContent = '재료명을 입력하면 카테고리를 자동으로 골라요.';
    }
  }
  function updateEstRow() {
    var name = document.getElementById('addName').value.trim();
    var bought = document.getElementById('addBought').value || TODAY_ISO;
    var row = document.getElementById('estRow');
    if (!name) { row.hidden = true; return; }
    var ent = addState.db || resolveIng(name);
    var est = estExpiryOf(name, ent, addState.place, bought);
    row.hidden = false;
    document.getElementById('estChip').textContent = '예상 보관기한 ~' + fmtMD(est) + (ent ? ' · ' + (PLACE[addState.place] || '냉장') + ' ' + dbDays(ent, addState.place) + '일' : '');
  }
  function updateDateWarn() {
    var b = document.getElementById('addBought').value;
    var e = document.getElementById('addExpiry').value;
    var warn = document.getElementById('dateWarn');
    if (parseISO(b) && parseISO(e) && dayNum(e) < dayNum(b)) {
      warn.hidden = false;
      warn.textContent = '구매일(' + fmtMD(b) + ')이 소비기한(' + fmtMD(e) + ')보다 늦어요. 그래도 저장할 수 있어요.';
    } else {
      warn.hidden = true;
    }
  }
  function updateAddDday() {
    var exp = document.getElementById('addExpiry').value;
    var el = document.getElementById('addDday');
    el.hidden = false;
    if (!exp) {
      el.className = 'dday-prev st-none';
      el.textContent = '소비기한 미등록';
      return;
    }
    var d = daysBetween(TODAY_ISO, exp);
    var info = { st: 'none', text: '미등록' };
    if (d !== null) {
      if (d < 0) info = { st: 'over', text: (-d) + '일 경과' };
      else if (d === 0) info = { st: 'today', text: '오늘까지' };
      else if (d <= 7) info = { st: 'soon', text: d + '일 남음' };
      else info = { st: 'fresh', text: d + '일 남음' };
    }
    el.className = 'dday-prev st-' + info.st;
    el.textContent = info.text;
  }
  function refreshAddHint() {
    var raw = document.getElementById('addName').value;
    var db = addState.db;
    var hint = document.getElementById('addHint');
    if (db) {
      var placeName = PLACE[db.place] || '냉장';
      var days = dbDays(db, db.place);
      var freezeTxt = db.freezable ? ('냉동 가능 · 냉동 시 ' + db.freezeDays + '일') : '냉동 비추천';
      hint.className = 'hint ok';
      hint.textContent = '기본 보관: ' + placeName + ' ' + days + '일 · ' + freezeTxt + ' → 예상 기한을 계산했어요.';
    } else if (raw.trim()) {
      hint.className = isFoodOf({ isFood: guessIsFood(raw, null) }) ? 'hint' : 'hint warn';
      hint.textContent = isFoodOf({ isFood: guessIsFood(raw, null) })
        ? '기본 정보가 없는 재료예요. 소비기한은 직접 넣거나 비워 두세요.'
        : '비식재료로 보여요 · 레시피 추천에서 빠지고 기한은 직접 넣어요.';
    } else {
      hint.className = 'hint';
      hint.textContent = '이름에 수량과 단위를 함께 적으면 자동으로 나눠 담아요.';
    }
  }
  function onAddNameInput(ev) {
    /* 한글 조합 중에는 입력값을 건드리지 않는다 */
    if (ev && (ev.isComposing || ev.keyCode === 229)) return;
    var el = document.getElementById('addName');
    var raw = el.value;
    el.classList.remove('err');
    var parsed = splitName(raw);
    var shown = raw;
    var splitHint = document.getElementById('addSplitHint');
    if (parsed && (!addState.qtyTouched || !addState.unitTouched)) {
      if (!addState.qtyTouched) document.getElementById('addQty').value = String(parsed.qty);
      if (!addState.unitTouched) document.getElementById('addUnit').value = parsed.unit;
      /* 재료명·수량·단위를 각각 독립 필드로 — 이름 칸에는 재료명만 남긴다 */
      el.value = parsed.name;
      shown = parsed.name;
      splitHint.hidden = false;
      splitHint.textContent = '‘' + parsed.name + '’ ' + parsed.qty + parsed.unit + '로 나눠 담았어요 · 수량·단위는 직접 고칠 수 있어요.';
    } else {
      splitHint.hidden = true;
    }
    var db = resolveIng(shown);
    addState.db = db;
    if (db && !addState.placeTouched) {
      addState.place = db.place;
      updateAddPlaceUI();
    }
    if (!addState.catTouched) {
      addState.cat = db ? groupOf({ dbKey: db.key }) : (guessIsFood(shown, null) ? 'etc' : 'nonfood');
      updateAddCat();
    }
    refreshAddHint();
    updateEstRow();
    updateAddDday();
    updateDateWarn();
  }

  function resetAddForm() {
    addState.mode = 'add';
    addState.editId = null;
    addState.mode2 = 'manual';
    addState.place = 'fridge';
    addState.db = null;
    addState.cat = 'etc';
    addState.qtyTouched = addState.unitTouched = addState.placeTouched = addState.catTouched = false;
    var name = document.getElementById('addName');
    name.value = '';
    name.classList.remove('err');
    document.getElementById('addQty').value = '1';
    document.getElementById('addUnit').value = '개';
    document.getElementById('addBought').value = TODAY_ISO;
    document.getElementById('addExpiry').value = '';
    document.getElementById('addPrice').value = '';
    document.getElementById('addMemo').value = '';
    document.getElementById('addSplitHint').hidden = true;
    document.getElementById('addDday').hidden = true;
    document.getElementById('estRow').hidden = true;
    document.getElementById('dateWarn').hidden = true;
    document.getElementById('panelMore').hidden = true;
    document.getElementById('moreToggle').setAttribute('aria-expanded', 'false');
    document.getElementById('rvName').value = '';
    document.getElementById('rvQty').value = '';
    document.getElementById('rvUnit').value = '';
    document.getElementById('rvExpiry').value = '';
    document.getElementById('rvPrice').value = '';
    document.getElementById('rvHint').className = 'hint';
    document.getElementById('rvHint').textContent = '사진에서 읽지 못한 값은 비워 두세요. 비워 두면 미등록으로 저장돼요.';
    resetPhotoFiles();
    updateAddPlaceUI();
    updateAddCat();
    updateAddDday();
    setAddModeUI();
  }

  function openAddSheet() {
    resetAddForm();
    openSheet('addScrim');
    setTimeout(function () {
      try { document.getElementById('addName').focus({ preventScroll: true }); } catch (e) { try { document.getElementById('addName').focus(); } catch (e2) {} }
    }, 240);
  }
  function openEditSheet(id) {
    var it = findItem(id);
    if (!it) return;
    resetAddForm();
    addState.mode = 'edit';
    addState.editId = id;
    addState.mode2 = 'manual';
    addState.db = entOf(it);
    addState.place = PLACE[it.place] ? it.place : 'fridge';
    addState.cat = isFoodOf(it) ? categoryOf(it) : 'nonfood';
    addState.qtyTouched = true;
    addState.unitTouched = true;
    addState.placeTouched = true;
    addState.catTouched = true;
    var name = document.getElementById('addName');
    name.value = it.name || '';
    name.classList.remove('err');
    document.getElementById('addQty').value = String(itemQty(it));
    document.getElementById('addUnit').value = itemUnit(it);
    document.getElementById('addBought').value = it.boughtAt || TODAY_ISO;
    document.getElementById('addExpiry').value = hasExpiry(it) ? it.expiresAt : '';
    var priceNum = Number(it.price);
    document.getElementById('addPrice').value = (it.price !== null && it.price !== undefined && it.price !== '' && isFinite(priceNum) && priceNum > 0)
      ? priceNum.toLocaleString('ko-KR') : '';
    document.getElementById('addMemo').value = it.memo || '';
    document.getElementById('panelMore').hidden = false;
    document.getElementById('moreToggle').setAttribute('aria-expanded', 'true');
    updateAddPlaceUI();
    updateAddCat();
    refreshAddHint();
    updateEstRow();
    updateAddDday();
    updateDateWarn();
    setAddModeUI();
    openSheet('addScrim');
  }

  function readQtyInput() {
    var raw = document.getElementById('addQty').value;
    var n = Number(raw);
    if (!(isFinite(n) && n > 0)) n = 1;
    return Math.round(n * 100) / 100;
  }

  function submitAdd() {
    var nameEl = document.getElementById('addName');
    var rawName = nameEl.value.trim();
    if (!rawName) {
      nameEl.classList.add('err');
      try { nameEl.focus(); } catch (e) {}
      toast('재료명을 입력해 주세요');
      return;
    }
    var parsed = splitName(rawName);
    var name = parsed ? parsed.name : rawName;
    var db = addState.db || resolveIng(name);
    var bought = document.getElementById('addBought').value || TODAY_ISO;
    if (!parseISO(bought)) bought = TODAY_ISO;
    var expEl = document.getElementById('addExpiry');
    var exp = expEl.value && parseISO(expEl.value) ? expEl.value : '';
    var price = parsePrice(document.getElementById('addPrice').value);
    var qty = parsed && !addState.qtyTouched && document.getElementById('addQty').value === String(parsed.qty) ? parsed.qty : readQtyInput();
    var unit = sanitizeUnit(
      parsed && !addState.unitTouched && document.getElementById('addUnit').value === parsed.unit ? parsed.unit : document.getElementById('addUnit').value
    );
    var catVal = addCatValue();
    var isNonFood = catVal === 'nonfood';
    var category = isNonFood ? 'etc' : (CATS.indexOf(catVal) >= 0 ? catVal : 'etc');
    var isFood = !isNonFood;
    var memo = document.getElementById('addMemo').value.trim().slice(0, 60);
    var est = estExpiryOf(name, db, addState.place, bought);

    if (addState.mode === 'edit' && addState.editId) {
      var cur = findItem(addState.editId);
      if (!cur) return;
      cur.name = name;
      cur.dbKey = db ? db.key : null;
      cur.ingredientName = db ? db.key : (cur.ingredientName || null);
      cur.category = category;
      cur.isFood = isFood;
      cur.place = addState.place;
      cur.boughtAt = bought;
      cur.expiresAt = exp;
      cur.estimatedExpiresAt = est;
      cur.price = price;
      cur.unit = unit;
      syncQty(cur, qty);
      cur.memo = memo;
      cur.updatedAt = Date.now();
      saveItem(cur);
      closeSheet('addScrim');
      renderAll();
      toast('‘' + name + '’ 수정했어요' + (price ? ' · ' + fmtPrice(price) : ''));
      return;
    }

    var it = {
      id: newId('it'), name: name, dbKey: db ? db.key : null,
      ingredientName: db ? db.key : null,
      category: category, isFood: isFood,
      place: addState.place, boughtAt: bought, expiresAt: exp,
      estimatedExpiresAt: est, price: price,
      initialQty: qty, qty: qty, remainingQty: qty, unit: unit,
      status: 'active', memo: memo, origin: 'user',
      createdAt: Date.now(), updatedAt: Date.now()
    };
    saveItem(it);
    closeSheet('addScrim');
    state.place = 'all';
    state.exp = 'own';
    state.group = 'all';
    state.q = '';
    persist();
    state.selection.delete(it.id);
    switchTab('fridge');
    renderAll();
    toast('‘' + name + '’ ' + (PLACE[it.place] || '냉장') + '에 추가했어요 · ' + (exp ? '기한 ' + fmtMD(exp) : '기한 미등록'));
  }

  /* ───────── 사진 등록 ───────── */
  function resetPhotoFiles() {
    addState.photoUrls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} });
    addState.photoUrls = [];
    document.getElementById('photoStrip').innerHTML = '';
    document.getElementById('photoStrip').hidden = true;
    document.getElementById('photoCount').textContent = '';
    var f = document.getElementById('photoFile');
    try { f.value = ''; } catch (e) {}
  }
  function onPhotoPick(e) {
    var files = Array.prototype.slice.call(e.target.files || []);
    resetPhotoFiles();
    if (!files.length) return;
    var strip = document.getElementById('photoStrip');
    files.slice(0, 6).forEach(function (f) {
      var url = null;
      try { url = URL.createObjectURL(f); } catch (err) {}
      if (!url) return;
      addState.photoUrls.push(url);
      var d = document.createElement('div');
      d.className = 'photo-thumb';
      var img = document.createElement('img');
      img.src = url; img.alt = ''; img.decoding = 'async';
      d.appendChild(img);
      strip.appendChild(d);
    });
    strip.hidden = addState.photoUrls.length === 0;
    document.getElementById('photoCount').textContent = addState.photoUrls.length + '장 선택됨 · 채팅으로 보내면 인식돼요';
  }
  function loadPhotoDraft() {
    var raw = LS.get(PHOTO_DRAFT_KEY, '');
    if (!raw) return;
    var o = null;
    try { o = JSON.parse(raw); } catch (e) { return; }
    if (Array.isArray(o)) o = o[0];
    if (!o || typeof o !== 'object') return;
    if (o.name) document.getElementById('rvName').value = String(o.name);
    if (o.qty) document.getElementById('rvQty').value = String(o.qty);
    if (o.unit) document.getElementById('rvUnit').value = String(o.unit);
    if (o.expiresAt && parseISO(o.expiresAt)) document.getElementById('rvExpiry').value = String(o.expiresAt);
    if (o.price) document.getElementById('rvPrice').value = String(o.price);
    var hint = document.getElementById('rvHint');
    hint.className = 'hint ok';
    hint.textContent = '채팅에서 인식한 내용을 불러왔어요. 읽지 못한 값은 비어 있으니 확인해 주세요.';
  }
  function submitPhoto() {
    var nameEl = document.getElementById('rvName');
    var rawName = nameEl.value.trim();
    if (!rawName) {
      nameEl.classList.add('err');
      try { nameEl.focus(); } catch (e) {}
      toast('제품명을 확인해 주세요');
      return;
    }
    nameEl.classList.remove('err');
    var parsed = splitName(rawName);
    var name = parsed ? parsed.name : rawName;
    var qtyRaw = document.getElementById('rvQty').value;
    var unitRaw = document.getElementById('rvUnit').value;
    var qty = (parsed && !qtyRaw) ? parsed.qty : clampNum(qtyRaw || 1, 0.01, 100000);
    var unit = sanitizeUnit(unitRaw || (parsed ? parsed.unit : ''), '개');
    var expRaw = document.getElementById('rvExpiry').value;
    var exp = expRaw && parseISO(expRaw) ? expRaw : '';
    var price = parsePrice(document.getElementById('rvPrice').value);
    var db = resolveIng(name);
    var place = db ? db.place : 'fridge';
    var isFood = guessIsFood(name, db);
    var it = {
      id: newId('it'), name: name, dbKey: db ? db.key : null,
      ingredientName: db ? db.key : null,
      category: isFood ? groupOf({ dbKey: db ? db.key : null }) : 'etc',
      isFood: isFood,
      place: place, boughtAt: TODAY_ISO, expiresAt: exp,
      estimatedExpiresAt: estExpiryOf(name, db, place, TODAY_ISO),
      price: price, initialQty: qty, qty: qty, remainingQty: qty, unit: unit,
      status: 'active', memo: '', origin: 'user',
      createdAt: Date.now(), updatedAt: Date.now()
    };
    saveItem(it);
    LS.del(PHOTO_DRAFT_KEY);
    closeSheet('addScrim');
    resetAddForm();
    state.place = 'all';
    state.exp = 'own';
    state.group = 'all';
    state.q = '';
    persist();
    switchTab('fridge');
    renderAll();
    toast('‘' + name + '’ ' + (PLACE[place] || '냉장') + '에 추가했어요 · ' + (exp ? '기한 ' + fmtMD(exp) : '기한 미등록'));
  }
  function photoToManual() {
    var vals = {
      name: document.getElementById('rvName').value.trim(),
      qty: document.getElementById('rvQty').value,
      unit: document.getElementById('rvUnit').value,
      expiry: document.getElementById('rvExpiry').value,
      price: document.getElementById('rvPrice').value
    };
    setAddMode2('manual');
    var parsed = splitName(vals.name);
    document.getElementById('addName').value = parsed ? parsed.name : vals.name;
    document.getElementById('addQty').value = vals.qty || (parsed ? String(parsed.qty) : '1');
    document.getElementById('addUnit').value = vals.unit || (parsed ? parsed.unit : '개');
    document.getElementById('addExpiry').value = vals.expiry && parseISO(vals.expiry) ? vals.expiry : '';
    if (vals.price) document.getElementById('addPrice').value = vals.price;
    addState.qtyTouched = !!vals.qty;
    addState.unitTouched = !!vals.unit;
    onAddNameInput();
  }

  /* ───────── 살 것 추가 시트 ───────── */
  function openCartSheet() {
    document.getElementById('cartName').value = '';
    document.getElementById('cartQty').value = '';
    document.getElementById('cartName').classList.remove('err');
    document.getElementById('cartErr').hidden = true;
    openSheet('cartScrim');
    setTimeout(function () {
      try { document.getElementById('cartName').focus({ preventScroll: true }); } catch (e) {}
    }, 240);
  }
  function submitCart() {
    var nameEl = document.getElementById('cartName');
    var name = nameEl.value.trim();
    if (!name) {
      nameEl.classList.add('err');
      document.getElementById('cartErr').hidden = false;
      try { nameEl.focus(); } catch (e) {}
      return;
    }
    var qty = document.getElementById('cartQty').value.trim();
    var c = { id: newId('ct'), name: name, qty: qty, checked: false, origin: 'user', createdAt: Date.now() };
    saveCartItem(c);
    closeSheet('cartScrim');
    renderAll();
    toast('‘' + name + '’ 장보기 목록에 추가했어요');
  }
  function saveOrderRequest() {
    var items = state.cart.filter(function (c) { return !c.checked; })
      .map(function (c) { return { name: c.name, qty: c.qty || '' }; });
    LS.set('naengteol_order_request', JSON.stringify({ items: items, savedAt: new Date().toISOString() }));
  }

  /* ───────── 탭 전환 ───────── */
  function switchTab(tab, skipStore) {
    if (TABS.indexOf(tab) < 0) tab = 'fridge';
    state.tab = tab;
    if (!skipStore) SS.set('naengteol_tab', tab);
    TABS.forEach(function (t) {
      var v = document.getElementById('view-' + t);
      if (v) v.hidden = (t !== tab);
      var b = document.querySelector('.tab[data-tab="' + t + '"]');
      if (b) {
        b.classList.toggle('on', t === tab);
        b.setAttribute('aria-selected', t === tab ? 'true' : 'false');
      }
    });
    renderBars();
    if (tab === 'rec') renderRec();
    if (tab === 'shop') renderShop();
    try { window.scrollTo(0, 0); } catch (e) {}
  }

  function renderAll() {
    state.items = loadItems();
    state.cart = loadCart();
    var activeIds = {};
    state.items.forEach(function (it) { if (it.status === 'active') activeIds[it.id] = true; });
    Array.from(state.selection).forEach(function (id) {
      if (!activeIds[id]) state.selection.delete(id);
    });
    renderErr();
    renderSummary();
    renderPlaceTabs();
    renderToolbar();
    renderActiveFilters();
    renderFridge();
    renderHistoryCount();
    renderRec();
    renderShop();
    renderBars();
    if (!document.getElementById('histScrim').hidden) renderHistory();
  }

  /* ───────── 이벤트 연결 ───────── */
  function bindEvents() {
    document.getElementById('tabbar').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.tab') : null;
      if (b) switchTab(b.getAttribute('data-tab'));
    });

    document.getElementById('placeTabs').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.place-tab') : null;
      if (b) setPlace(b.getAttribute('data-place'));
    });

    document.getElementById('summary').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.sum-card') : null;
      if (b) toggleExp(b.getAttribute('data-exp'));
    });

    document.getElementById('sortSel').addEventListener('change', function (e) { setSort(e.target.value); });

    var search = document.getElementById('searchInput');
    search.addEventListener('input', function () { setSearch(search.value); });
    document.getElementById('searchClear').addEventListener('click', function () {
      setSearch('');
      try { search.focus(); } catch (e) {}
    });

    document.getElementById('activeFilters').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-clear]') : null;
      if (!b) return;
      var k = b.getAttribute('data-clear');
      if (k === 'exp') setExp('own');
      else if (k === 'group') setGroup('all');
      else resetFilters();
    });

    document.getElementById('filterBtn').addEventListener('click', function () {
      buildFilterOptions();
      syncFilterOptions();
      openSheet('filterScrim');
    });
    document.getElementById('catOpts').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.opt-btn') : null;
      if (!b) return;
      setGroup(b.getAttribute('data-group'));
      syncFilterOptions();
    });
    document.getElementById('expOpts').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.opt-btn') : null;
      if (!b) return;
      setExp(state.exp === 'none' ? 'own' : 'none');
      syncFilterOptions();
    });
    document.getElementById('filterReset').addEventListener('click', function () {
      resetFilters();
      syncFilterOptions();
    });

    document.getElementById('bulkBtn').addEventListener('click', function () { setBulk(!state.bulk); });
    document.getElementById('bulkAll').addEventListener('click', function () {
      getFridgeList().forEach(function (it) { state.selection.add(it.id); });
      renderFridge();
      renderBars();
    });
    document.getElementById('bulkClear').addEventListener('click', function () {
      state.selection.clear();
      renderFridge();
      renderBars();
    });
    document.getElementById('bulkUsed').addEventListener('click', function () { bulkStatus(STATUS_USED); });
    document.getElementById('bulkWasted').addEventListener('click', function () { bulkStatus(STATUS_DISCARDED); });
    document.getElementById('bulkRecipe').addEventListener('click', function (e) {
      if (!selectedFoodItems().length) {
        e.preventDefault();
        toast(state.selection.size ? '선택한 재료 중 식재료가 없어요' : '재료를 먼저 선택해 주세요');
        return;
      }
      saveSelectedIngredients();
      setBulk(false);
      startPickFlow();
    });

    document.getElementById('fridgeList').addEventListener('change', function (e) {
      var cb = e.target && e.target.closest ? e.target.closest('input.pick-cb') : null;
      if (!cb) return;
      var id = cb.getAttribute('data-id');
      if (cb.checked) state.selection.add(id); else state.selection.delete(id);
      var card = cb.closest('.card');
      if (card) card.classList.toggle('is-sel', cb.checked);
      renderBars();
    });

    document.getElementById('historyBtn').addEventListener('click', openHistory);
    document.getElementById('histTabs').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.seg-tab') : null;
      if (!b) return;
      state.hist = b.getAttribute('data-hist');
      renderHistory();
    });
    document.getElementById('histList').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-act="restore"]') : null;
      if (!b) return;
      setStatus(b.getAttribute('data-id'), 'active');
      renderHistory();
    });

    Array.prototype.forEach.call(document.querySelectorAll('.scrim'), function (scrim) {
      scrim.addEventListener('click', function (e) {
        var closer = e.target.closest ? e.target.closest('[data-close]') : null;
        if (closer) { closeSheet(scrim); return; }
        if (e.target === scrim) closeSheet(scrim);
      });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeOpenSheets();
    });

    document.getElementById('addBtn').addEventListener('click', openAddSheet);
    document.getElementById('fridgeEmptyAdd').addEventListener('click', openAddSheet);
    document.getElementById('fridgeEmptyReset').addEventListener('click', resetFilters);
    document.getElementById('recEmptyAdd').addEventListener('click', openAddSheet);

    document.getElementById('addModeTabs').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.mode-tab') : null;
      if (b) setAddMode2(b.getAttribute('data-mode'));
    });
    document.getElementById('moreToggle').addEventListener('click', function () {
      var panel = document.getElementById('panelMore');
      var open = panel.hidden;
      panel.hidden = !open;
      this.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    var nameEl = document.getElementById('addName');
    nameEl.addEventListener('input', onAddNameInput);
    document.getElementById('addQty').addEventListener('input', function () { addState.qtyTouched = true; });
    document.getElementById('addUnit').addEventListener('input', function () { addState.unitTouched = true; });
    document.getElementById('addBought').addEventListener('change', function () {
      updateEstRow();
      updateDateWarn();
    });
    document.getElementById('addExpiry').addEventListener('change', function () {
      updateAddDday();
      updateDateWarn();
    });
    document.getElementById('estFill').addEventListener('click', function () {
      var name = document.getElementById('addName').value.trim();
      if (!name) return;
      var ent = addState.db || resolveIng(name);
      var bought = document.getElementById('addBought').value || TODAY_ISO;
      document.getElementById('addExpiry').value = estExpiryOf(name, ent, addState.place, bought);
      updateAddDday();
      updateDateWarn();
    });
    ['addPrice'].forEach(function (id) {
      var el = document.getElementById(id);
      var fmt = function () {
        var n = parsePrice(el.value);
        el.value = n ? n.toLocaleString('ko-KR') : '';
      };
      el.addEventListener('change', fmt);
      el.addEventListener('blur', fmt);
    });
    document.getElementById('addPlace').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-place]') : null;
      if (!b) return;
      addState.place = b.getAttribute('data-place');
      addState.placeTouched = true;
      updateAddPlaceUI();
      updateEstRow();
      updateAddDday();
    });
    document.getElementById('addCat').addEventListener('change', function () {
      addState.cat = this.value;
      addState.catTouched = true;
      updateAddCat();
    });
    document.getElementById('addSubmit').addEventListener('click', submitAdd);

    document.getElementById('photoFile').addEventListener('change', onPhotoPick);
    document.getElementById('photoSubmit').addEventListener('click', submitPhoto);
    document.getElementById('photoToManual').addEventListener('click', photoToManual);

    document.getElementById('useMinus').addEventListener('click', function () {
      var inp = document.getElementById('useQty');
      inp.value = String(Math.max(1, Math.round(Number(inp.value) - 1)));
      updateUseHint();
    });
    document.getElementById('usePlus').addEventListener('click', function () {
      var it = findItem(useStateId);
      var qty = it ? itemQty(it) : 1;
      var inp = document.getElementById('useQty');
      inp.value = String(Math.min(qty, Math.round(Number(inp.value) + 1)));
      updateUseHint();
    });
    document.getElementById('useQty').addEventListener('input', updateUseHint);
    document.getElementById('useQty').addEventListener('blur', function () {
      this.value = String(useAmount());
      updateUseHint();
    });
    document.getElementById('useSubmit').addEventListener('click', submitUse);

    document.getElementById('placePick').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.place-opt') : null;
      if (!b) return;
      placeState.place = b.getAttribute('data-place');
      updatePlaceUI();
    });
    document.getElementById('placeSubmit').addEventListener('click', submitPlace);

    document.getElementById('immBanner').addEventListener('click', function () {
      var food = activeItems().filter(isFoodOf);
      var hasSoon = food.some(function (it) { return itemState(it) === 'soon'; });
      state.place = 'all';
      state.group = 'all';
      state.exp = hasSoon ? 'soon' : 'over';
      state.q = '';
      persist();
      switchTab('fridge');
      renderAll();
    });
    document.getElementById('pickClear').addEventListener('click', function () {
      LS.del('naengteol_selected_ingredients');
      state.pickLoading = false;
      clearTimeout(state.pickTimer);
      renderRec();
      toast('선택한 재료 레시피를 지웠어요');
    });
    document.getElementById('refreshRec').addEventListener('click', refreshRecs);
    document.getElementById('moreRec').addEventListener('click', refreshRecs);

    document.getElementById('addCartBtn').addEventListener('click', openCartSheet);
    document.getElementById('cartEmptyAdd').addEventListener('click', openCartSheet);
    document.getElementById('cartSubmit').addEventListener('click', submitCart);
    document.getElementById('cartList').addEventListener('change', onCartChange);
    document.getElementById('shopLink').addEventListener('click', saveOrderRequest);

    document.getElementById('stepsCook').addEventListener('click', function () {
      if (stepsRecipeId) cookRecipe(stepsRecipeId);
    });

    document.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!t) return;
      var act = t.getAttribute('data-act');
      if (act === 'menu') openMenu(t.getAttribute('data-id'));
      else if (act === 'menu-edit') { closeSheet('menuScrim'); openEditSheet(state.menuId); }
      else if (act === 'menu-partial') { closeSheet('menuScrim'); openUseSheet(state.menuId); }
      else if (act === 'menu-used') { closeSheet('menuScrim'); setStatus(state.menuId, STATUS_USED); }
      else if (act === 'menu-place') { closeSheet('menuScrim'); openPlaceSheet(state.menuId); }
      else if (act === 'menu-waste') { closeSheet('menuScrim'); setStatus(state.menuId, STATUS_DISCARDED); }
      else if (act === 'restore') setStatus(t.getAttribute('data-id'), 'active');
      else if (act === 'steps') openSteps(t.getAttribute('data-rid'));
      else if (act === 'cook') cookRecipe(t.getAttribute('data-rid'));
      else if (act === 'cart-del') deleteCart(t.getAttribute('data-id'));
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      var now = kstToday();
      if (now !== TODAY_ISO) {
        TODAY_ISO = now;
        TODAY_YEAR = +now.slice(0, 4);
        renderAll();
      }
    });
  }

  function buildDatalist() {
    var dl = document.getElementById('ingList');
    if (!dl) return;
    dl.innerHTML = INGREDIENTS.map(function (e) { return '<option value="' + esc(e.key) + '"></option>'; }).join('');
  }

  /* ───────── 시작 ───────── */
  function init() {
    initSplash();
    loadUiState();
    seedIfNeeded();
    migrateData();
    buildDatalist();
    buildCategorySelect();
    bindEvents();
    buildFilterOptions();
    renderAll();
    switchTab(state.tab, true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
