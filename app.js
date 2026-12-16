/* 냉털앱 — 화면 동작 (3차: 추천·상세·요리 완료·장보기·통계)
   data.js 의 INGREDIENTS · RECIPES · SAMPLE_ITEMS 를 읽어
   localStorage 값(재료·장보기·선택 재료)을 그리고 바꾼다.

   저장 키
     naengteol_item:<id>  재료 1개 (JSON)
     naengteol_cart:<id>  장보기 1개 (JSON)
     naengteol_seeded     첫 실행 예시를 채웠는지 ("1")
     naengteol_selected_ingredients  레시피 링크를 눌렀을 때 고른 재료 (JSON)
     naengteol_order_request         장보기 요청 링크를 눌렀을 때 담긴 목록 (JSON)
     naengteol_backup_v1             구조 변경 전 원본 백업 (1회)
     naengteol_migrated_v2           구조 변경을 마쳤다는 표시
     naengteol_photo_draft           채팅에서 인식한 사진 등록 초안
   화면 상태(탭·필터)는 sessionStorage 에만 둔다.
   날짜는 모두 한국 시간(Asia/Seoul)의 날짜 단위(YYYY-MM-DD). */
(function () {
  'use strict';

  /* ───────── 기본 상수 ───────── */
  var PLACE = { fridge: '냉장', freezer: '냉동', room: '실온' };
  var PLACES = ['all', 'fridge', 'freezer', 'room'];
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
  var IMPORT_BACKUP_KEY = 'naengteol_backup_import';
  var MIGRATION_FLAG = 'naengteol_migrated_v2';
  var PHOTO_DRAFT_KEY = 'naengteol_photo_draft';
  var REC_PAGE = 10;

  var NONFOOD_RE = /(약|정$|캡슐|시럽|판피린|드링크|숙취|해소|비타민|영양제|연고|밴드|마스크|세제|휴지|물티슈|생활용품|건전지|화장품|치약|칫솔)/;

  var UNIT_WORDS = ['개입', '봉지', '스푼', '인분', '마리', '송이', '포기', '조각', '박스', '세트', '묶음',
    'kg', 'mL', 'ml', '컵', '알', '판', '줄', '단', '첩', '회', '필', '롤', 'L', 'g',
    '모', '대', '구', '개', '팩', '봉', '병', '통', '캔', '장', '쪽', '줌', '근', '매', '입', '호',
    '큰술', '작은술', '꼬집'];
  UNIT_WORDS.sort(function (a, b) { return b.length - a.length; });
  var SPLIT_RE = new RegExp('^(.+?)\\s*(\\d+(?:\\.\\d+)?)\\s*(' + UNIT_WORDS.join('|') + ')$');

  var DB = {};
  var ALIAS = [];
  var RECIPE_BY_ID = {};
  var RECIPE_DISHES = [];
  var SPLASH_MIN = 900;

  INGREDIENTS.forEach(function (e) {
    DB[e.key] = e;
    ALIAS.push({ t: e.key, e: e });
    (e.aliases || []).forEach(function (a) { ALIAS.push({ t: a, e: e }); });
  });
  ALIAS.sort(function (a, b) { return b.t.length - a.t.length; });
  RECIPES.forEach(function (r) {
    RECIPE_BY_ID[r.id] = r;
    if (RECIPE_DISHES.indexOf(r.dish) < 0) RECIPE_DISHES.push(r.dish);
  });

  /* ───────── 작은 도구 ───────── */
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtISO(d) { return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()); }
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
  /* 유효하지 않거나 없는 날짜는 null — 0(오늘)으로 속이지 않는다 */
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
    return kstDateOf(d);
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
  function round1(n) { return Math.round(Number(n) * 10) / 10; }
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
    s = s.replace(/[^0-9A-Za-z가-힣%./×]/g, '').slice(0, 6);
    return s || fallback || '개';
  }
  function hashStr(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0) / 4294967296;
  }

  /* ───────── 한국 시간 ───────── */
  function kstDateOf(d) {
    try {
      var s = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
      }).format(d);
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    } catch (e) {}
    var k = new Date(d.getTime() + 9 * 3600000);
    return k.getUTCFullYear() + '-' + pad2(k.getUTCMonth() + 1) + '-' + pad2(k.getUTCDate());
  }
  function kstToday() { return kstDateOf(new Date()); }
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

  /* ───────── 재료 이름 해석 ───────── */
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
    var q = it && it.qty;
    if (q !== null && q !== undefined && q !== '' && isFinite(Number(q)) && Number(q) >= 0) {
      return Math.round(Number(q) * 100) / 100;
    }
    var r = Number(it && it.remainingQty);
    return (isFinite(r) && r >= 0) ? Math.round(r * 100) / 100 : 1;
  }
  function itemUnit(it) { return (it && it.unit) ? String(it.unit) : '개'; }
  function itemDDay(it) { return daysBetween(TODAY_ISO, it.expiresAt); }

  /* ───────── 소비기한 공통 상태 ─────────
     expired(지남) · today(당일) · soon(1~7일) · ok(8일 이상) · none(미등록) · invalid(잘못된 날짜) */
  function expiryState(it) {
    if (!it || it.expiresAt === null || it.expiresAt === undefined || it.expiresAt === '') {
      return { status: 'none', diff: null };
    }
    if (!parseISO(it.expiresAt)) return { status: 'invalid', diff: null };
    var d = itemDDay(it);
    if (d === null) return { status: 'invalid', diff: null };
    if (d < 0) return { status: 'expired', diff: d };
    if (d === 0) return { status: 'today', diff: 0 };
    if (d <= 7) return { status: 'soon', diff: d };
    return { status: 'ok', diff: d };
  }
  function expiryLabel(it) {
    var s = expiryState(it);
    if (s.status === 'none') return '미등록';
    if (s.status === 'invalid') return '날짜 확인';
    if (s.status === 'expired') return (-s.diff) + '일 경과';
    if (s.status === 'today') return '오늘까지';
    return s.diff + '일 남음';
  }
  function expiryClass(it) {
    var s = expiryState(it).status;
    if (s === 'expired') return 'st-over';
    if (s === 'today') return 'st-today';
    if (s === 'soon') return 'st-soon';
    if (s === 'ok') return 'st-fresh';
    return 'st-none';
  }
  /* 대시보드·필터용 묶음: over · soon · fresh · none */
  function urgencyOf(it) {
    var s = expiryState(it).status;
    if (s === 'expired') return 'over';
    if (s === 'today' || s === 'soon') return 'soon';
    if (s === 'ok') return 'fresh';
    return 'none';
  }
  /* 레시피에 쓸 수 있는 재고인가 — 경과·비식재료 제외 */
  function usableForRecipe(it) {
    return !!it && it.status === 'active' && isFoodOf(it) && expiryState(it).status !== 'expired';
  }
  function estExpiryOf(name, ent, place, boughtAtISO) {
    var base = parseISO(boughtAtISO) || parseISO(TODAY_ISO);
    return fmtISO(addDays(base, dbDays(ent || resolveIng(name), place)));
  }
  function syncQty(it, n) {
    var v = Math.max(0, Math.round(Number(n) * 100) / 100);
    it.qty = v;
    it.remainingQty = v;
    return v;
  }

  /* ───────── 단위 환산 (같은 단위 계열만 수량 비교) ───────── */
  var UNIT_FACTOR = {
    g: { g: 1, kg: 1000 }, kg: { g: 1, kg: 1000 },
    mL: { mL: 1, L: 1000 }, L: { mL: 1, L: 1000 }, ml: { mL: 1, L: 1000 }
  };
  var COUNT_UNITS = ['개', '모', '대', '구', '장', '쪽', '마리', '알', '봉', '팩', '병', '통', '캔', '판', '줄', '입', '매', '송이', '포기', '조각', '묶음', '줌', '근', '컵', '인분', '회', '필', '롤', '단', '첩', '호'];
  function isCountUnit(u) { return COUNT_UNITS.indexOf(u) >= 0; }
  function unitFactor(from, to) {
    if (!from || !to) return null;
    if (from === to) return 1;
    var f = UNIT_FACTOR[from];
    if (f && f[to]) return f[to];
    if (from === 'ml') return to === 'mL' ? 1 : (to === 'L' ? 0.001 : null);
    if (from === 'mL') return to === 'ml' ? 1 : (to === 'L' ? 0.001 : null);
    /* 개는 기본 낱개 단위 — 개/모/대/장처럼 낱개로 세는 단위와 1:1로 본다 */
    if ((from === '개' || to === '개') && isCountUnit(from) && isCountUnit(to)) return 1;
    return null;
  }
  function fmtQty(q, unit) {
    var n = Math.round(Number(q) * 10) / 10;
    return n + (unit || '');
  }

  /* ───────── 그림 ───────── */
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
    place: 'all', exp: 'own', group: 'all', sort: 'exp', q: '',
    bulk: false, selection: new Set(), menuId: null,
    recFilter: 'all', recLimit: REC_PAGE, recSeed: 0, recPrev: '', recForceRotate: false,
    recLoading: false, recTimer: null, recPage: 0,
    pickLoading: false, pickTimer: null,
    hist: 'all',
    shopFilter: 'all', shopBulk: false, shopSel: new Set(),
    cartEditId: null,
    recipeId: null, recipeServings: 2,
    cook: { id: null, servings: 2, rows: [], busy: false },
    regIds: [],
    statsPeriod: 'week',
    items: [], cart: []
  };
  var addState = {
    mode: 'add', editId: null, mode2: 'manual',
    place: 'fridge', db: null, cat: '',
    qtyTouched: false, unitTouched: false, placeTouched: false, catTouched: false,
    manualExpiry: false, photoUrls: []
  };
  var useStateId = null;
  var placeState = { id: null, place: 'fridge' };
  var toastTimer = null;
  var sheetTimers = {};
  var EXTERNAL_WEB = !!window.__forceExternalWeb ||
    location.protocol === 'file:' ||
    /(^|\.)github\.io$/.test(location.hostname);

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
    var rf = SS.get('naengteol_rec_filter', 'all');
    state.recFilter = ['all', 'ready', 'missing'].indexOf(rf) >= 0 ? rf : 'all';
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

  /* ───────── 첫 실행 예시 (개인 데이터 아님) ───────── */
  function seedIfNeeded() {
    if (LS.get('naengteol_seeded', null) !== null) return;
    (window.SAMPLE_ITEMS || []).forEach(function (s, i) {
      var ent = s.key && DB[s.key] ? DB[s.key] : resolveIng(s.name);
      var bought = fmtISO(addDays(parseISO(TODAY_ISO), -(s.boughtAgo || 0)));
      var exp = fmtISO(addDays(parseISO(TODAY_ISO), (s.expiresIn || 0)));
      var it = {
        id: s.id, name: s.name, dbKey: s.key,
        ingredientName: ent ? ent.key : null,
        category: ent ? groupOf({ dbKey: s.key }) : 'etc',
        isFood: guessIsFood(s.name, ent),
        place: s.place, boughtAt: bought, expiresAt: exp,
        estimatedExpiresAt: estExpiryOf(s.name, ent, s.place, bought),
        price: null, initialQty: 1, qty: 1, remainingQty: 1, unit: '개',
        status: 'active', memo: '', origin: 'sample',
        createdAt: Date.now() + i, updatedAt: Date.now() + i
      };
      saveItem(it);
    });
    LS.set('naengteol_seeded', '1');
  }

  /* ───────── 구조 변경 (백업 → 항목 보강 → 표시) ───────── */
  function migrateItem(o) {
    var ent = entOf(o);
    var parsedName = splitName(o.name);
    var qty = Number(o.qty);
    if (!(isFinite(qty) && qty > 0)) qty = (parsedName && parsedName.qty > 0) ? parsedName.qty : 1;
    var it = {};
    for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) it[k] = o[k];
    it.ingredientName = o.ingredientName || (ent ? ent.key : (o.dbKey || null));
    it.category = CATS.indexOf(o.category) >= 0 ? o.category : groupOf(o);
    if (typeof o.isFood !== 'boolean') it.isFood = guessIsFood(o.name, ent);
    it.initialQty = Number(o.initialQty) > 0 ? Number(o.initialQty) : qty;
    it.qty = qty;
    it.remainingQty = qty;
    it.unit = o.unit ? String(o.unit) : (parsedName ? parsedName.unit : '개');
    if (typeof it.memo !== 'string') it.memo = '';
    if (!it.estimatedExpiresAt) it.estimatedExpiresAt = estExpiryOf(o.name, ent, o.place || 'fridge', o.boughtAt);
    it.updatedAt = o.updatedAt || o.createdAt || Date.now();
    return it;
  }
  function migrateCartItem(o) {
    var it = {};
    for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) it[k] = o[k];
    var qty = Number(o.qty);
    var unit = o.unit ? String(o.unit) : '';
    if (!(isFinite(qty) && qty > 0)) {
      var m = String(o.qty == null ? '' : o.qty).match(/^\s*(\d+(?:\.\d+)?)\s*(.*)$/);
      if (m) { qty = Number(m[1]); unit = unit || m[2] || '개'; }
      else { qty = 1; unit = unit || '개'; }
      it.qtyText = String(o.qty == null ? '' : o.qty);
    }
    it.qty = qty > 0 ? qty : 1;
    it.unit = sanitizeUnit(unit, '개');
    if (it.estPrice === undefined) it.estPrice = null;
    if (it.actPrice === undefined) it.actPrice = null;
    it.ingredientKey = o.ingredientKey || (resolveIng(o.name) ? resolveIng(o.name).key : null);
    it.status = o.status || (o.checked ? 'done' : 'planned');
    it.checked = it.status !== 'planned';
    it.source = o.source || '직접 추가';
    if (it.registeredItemId === undefined) it.registeredItemId = null;
    it.updatedAt = o.updatedAt || o.createdAt || Date.now();
    return it;
  }
  /* 1·2차에서 이미 구조 변경된 항목의 단위를 이름에서 한 번 더 보정 (수량은 그대로) */
  var UNIT_FLAG = 'naengteol_migrated_v3';
  function migrateUnits() {
    if (LS.get(UNIT_FLAG, '') === '1') return;
    LS.keys('naengteol_item:').forEach(function (k) {
      var o;
      try { o = JSON.parse(LS.get(k, '')); } catch (e) { return; }
      if (!o || !o.name) return;
      if (o.unit && o.unit !== '개') return;
      var p = splitName(o.name);
      if (!p || p.unit === '개') return;
      /* 수량은 건드리지 않으므로 낱개로 세는 단위만 보정한다 (g·mL 로 바꾸면 1g 처럼 어긋남) */
      if (COUNT_UNITS.indexOf(p.unit) < 0) return;
      o.unit = p.unit;
      o.updatedAt = o.updatedAt || Date.now();
      LS.set(k, JSON.stringify(o));
    });
    LS.set(UNIT_FLAG, '1');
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
      var m = migrateItem(o);
      if (!LS.set(k, JSON.stringify(m))) allOk = false;
    });
    LS.keys('naengteol_cart:').forEach(function (k) {
      var o;
      try { o = JSON.parse(LS.get(k, '')); } catch (e) { return; }
      if (!o || !o.id || !o.name) return;
      if (!LS.set(k, JSON.stringify(migrateCartItem(o)))) allOk = false;
    });
    if (allOk) LS.set(MIGRATION_FLAG, '1');
    else saveFailed = true;
  }

  /* ───────── 토스트 · 시트 ───────── */
  function toast(msg) {
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    var sheetOpen = Array.prototype.some.call(document.querySelectorAll('.scrim'), function (sc) {
      return !sc.hidden && sc.classList.contains('show');
    });
    var bulkOn = !document.getElementById('bulkBar').hidden || !document.getElementById('cartBulkBar').hidden;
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

  /* ───────── 냉장고 ───────── */
  function activeItems() {
    return state.items.filter(function (it) { return it.status === 'active'; });
  }
  function renderSummary() {
    var arr = activeItems();
    var c = { own: arr.length, over: 0, soon: 0, fresh: 0 };
    arr.forEach(function (it) {
      var u = urgencyOf(it);
      if (u !== 'none') c[u]++;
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
    document.getElementById('bulkBtn').setAttribute('aria-pressed', state.bulk ? 'true' : 'false');
    document.getElementById('searchClear').hidden = !state.q;
    var si = document.getElementById('searchInput');
    if (si.value !== state.q) si.value = state.q;
  }
  function renderActiveFilters() {
    var el = document.getElementById('activeFilters');
    var out = [];
    if (state.exp !== 'own') out.push('<button class="fchip" type="button" data-clear="exp"><span>' + esc({ over: '경과', soon: '임박', fresh: '여유', none: '기한 미등록', own: '전체' }[state.exp]) + '</span>' + SVG_X + '</button>');
    if (state.group !== 'all') out.push('<button class="fchip" type="button" data-clear="group"><span>' + esc(GROUP_LABEL[state.group]) + '</span>' + SVG_X + '</button>');
    if (!out.length) { el.hidden = true; el.innerHTML = ''; return; }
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
    if (state.exp !== 'own') arr = arr.filter(function (it) { return urgencyOf(it) === state.exp; });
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
      var ea = parseISO(a.expiresAt), eb = parseISO(b.expiresAt);
      if (!ea && !eb) return String(a.name || '').localeCompare(String(b.name || ''), 'ko');
      if (!ea) return 1;
      if (!eb) return -1;
      return itemDDay(a) - itemDDay(b) || String(a.name || '').localeCompare(String(b.name || ''), 'ko');
    });
    return arr;
  }
  function cardHTML(it) {
    var info = expiryState(it);
    var checked = state.selection.has(it.id);
    var ing = ingNameOf(it);
    var metaBits = [];
    if (ing && ing !== it.name && String(it.name).indexOf(ing) < 0) metaBits.push(ing);
    metaBits.push(itemQty(it) + itemUnit(it));
    var dateBits = ['구매 ' + fmtMD(it.boughtAt || '')];
    if (info.status === 'none' || info.status === 'invalid') {
      dateBits.push('기한 ' + (info.status === 'invalid' ? '날짜 확인' : '미등록'));
      if (parseISO(it.estimatedExpiresAt)) dateBits.push('예상 ~' + fmtMD(it.estimatedExpiresAt));
    } else {
      dateBits.push('기한 ' + fmtMD(it.expiresAt));
    }
    return '<article class="card' + (checked ? ' is-sel' : '') + '" data-id="' + esc(it.id) + '" data-state="' + info.status + '">'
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
      + '<span class="tag tag-state ' + expiryClass(it) + '">' + expiryLabel(it) + '</span>'
      + '</div>'
      + '<p class="card-dates">' + esc(dateBits.join(' · ')) + '</p>'
      + (it.memo ? '<p class="card-memo">' + esc(it.memo) + '</p>' : '')
      + '</div></div></article>';
  }
  var EMPTY_COPY = {
    all: { title: '냉장고가 비어 있어요', desc: '재료를 추가하면 임박 재료와 오늘의 추천을 챙겨 드려요.' },
    filter: { title: '조건에 맞는 재료가 없어요', desc: '필터를 바꾸거나 초기화하면 다시 볼 수 있어요.' },
    search: { title: '검색 결과가 없어요', desc: '다른 이름으로 찾아보거나 검색어를 지워 보세요.' }
  };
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
    document.getElementById('historyCount').textContent = state.items.filter(isResolved).length;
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

  /* ───────── 필터 · 정렬 ───────── */
  function persist() {
    SS.set('naengteol_place', state.place);
    SS.set('naengteol_exp', state.exp);
    SS.set('naengteol_group', state.group);
    SS.set('naengteol_sort', state.sort);
    SS.set('naengteol_rec_filter', state.recFilter);
  }
  function setPlace(p) {
    state.place = PLACES.indexOf(p) >= 0 ? p : 'all';
    persist(); renderPlaceTabs(); renderFridge();
  }
  function setExp(e) {
    state.exp = ['own', 'over', 'soon', 'fresh', 'none'].indexOf(e) >= 0 ? e : 'own';
    persist(); renderSummary(); renderToolbar(); renderActiveFilters(); renderFridge();
  }
  function toggleExp(e) { setExp(e === 'own' ? 'own' : (state.exp === e ? 'own' : e)); }
  function setGroup(g) {
    state.group = GROUPS.indexOf(g) >= 0 ? g : 'all';
    persist(); renderToolbar(); renderActiveFilters(); renderFridge();
  }
  function setSort(s) {
    state.sort = SORTS.indexOf(s) >= 0 ? s : 'exp';
    persist(); renderFridge();
  }
  function setSearch(q) {
    state.q = String(q || '');
    renderToolbar(); renderFridge();
  }
  function resetFilters() {
    state.place = 'all'; state.exp = 'own'; state.group = 'all'; state.sort = 'exp'; state.q = '';
    persist(); renderPlaceTabs(); renderSummary(); renderToolbar(); renderActiveFilters(); renderFridge();
  }

  /* ───────── 재료 상태 ───────── */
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
    inp.value = 1; inp.max = qty;
    document.getElementById('useUnit').textContent = itemUnit(it);
    updateUseHint();
    openSheet('useScrim');
  }
  function useAmount() {
    var it = findItem(useStateId);
    return clampNum(document.getElementById('useQty').value, 1, it ? itemQty(it) : 1);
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
    toast(left <= 0 ? '‘' + nm + '’ 사용 완료로 기록했어요' : '‘' + nm + '’ ' + use + unit + ' 사용 · ' + left + unit + ' 남았어요');
  }

  /* ───────── 보관 위치 변경 (소비기한은 그대로) ───────── */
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
    var st = it ? expiryState(it).status : 'none';
    var expTxt = it && parseISO(it.expiresAt) ? fmtMD(it.expiresAt) : '미등록';
    var est = it ? fmtMD(estExpiryOf(it.name, ent, placeState.place, it.boughtAt)) : '-';
    hint.className = 'hint';
    if (st === 'expired') {
      hint.className = 'hint warn';
      hint.textContent = '소비기한이 지난 재료라 냉동 전환을 추천하지 않아요. 기한(' + expTxt + ')은 그대로 유지돼요.';
    } else if (placeState.place === 'freezer' && ent && !ent.freezable) {
      hint.className = 'hint warn';
      hint.textContent = '냉동이 비추천인 재료예요. 소비기한은 그대로 두고 보관 위치만 바꿔요.';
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
    /* 소비기한(expiresAt)은 절대 바꾸지 않고, 냉동 전환 정보만 따로 기록 */
    if (placeState.place === 'freezer' && was !== 'freezer') {
      it.frozenAt = TODAY_ISO;
      it.estimatedFreezeExpiresAt = estExpiryOf(it.name, entOf(it), 'freezer', TODAY_ISO);
    }
    saveItem(it);
    closeSheet('placeScrim');
    renderAll();
    toast('‘' + it.name + '’ ' + (PLACE[it.place] || '냉장') + '으로 ' + (was === it.place ? '저장했어요' : '옮겼어요') + ' · 기한은 그대로예요');
  }

  /* ───────── 일괄 관리 ───────── */
  function setBulk(on) {
    state.bulk = !!on;
    if (!state.bulk) state.selection.clear();
    renderFridge(); renderBars();
  }
  function selectedItems() {
    return state.items.filter(function (it) { return it.status === 'active' && state.selection.has(it.id); });
  }
  function selectedFoodItems() { return selectedItems().filter(usableForRecipe); }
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
  function renderBars() {
    var showBulk = state.bulk && state.tab === 'fridge';
    document.getElementById('bulkBar').hidden = !showBulk;
    document.body.classList.toggle('bulk-on', showBulk);
    var n = state.selection.size;
    document.getElementById('bulkCount').textContent = n + '개 선택';
    ['bulkUsed', 'bulkWasted'].forEach(function (id) { document.getElementById(id).disabled = n === 0; });
    var recipe = document.getElementById('bulkRecipe');
    recipe.classList.toggle('is-off', n === 0);
    recipe.setAttribute('aria-disabled', n === 0 ? 'true' : 'false');

    var showCartBulk = state.shopBulk && state.tab === 'shop';
    document.getElementById('cartBulkBar').hidden = !showCartBulk;
    document.body.classList.toggle('cart-bulk-on', showCartBulk);
    document.getElementById('cartBulkCount').textContent = state.shopSel.size + '개 선택';
    document.getElementById('cartBulkRegister').disabled = state.shopSel.size === 0;
    document.getElementById('shopBar').hidden = !(state.cart.length > 0 && state.tab === 'shop' && !showCartBulk);
  }

  function saveSelectedIngredients() {
    var items = selectedFoodItems();
    var payload = {
      names: items.map(function (it) { return it.name; }),
      keys: items.map(function (it) { return keyOf(it); }).filter(Boolean),
      items: items.map(function (it) { return { id: it.id, name: it.name, key: keyOf(it), place: it.place, expiresAt: it.expiresAt }; }),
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
      var arrKeys = o.map(function (n) { var r = resolveIng(String(n)); return r ? r.key : String(n); }).filter(Boolean);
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

  /* ═════════ 레시피 · 추천 ═════════ */
  function stockIndex() {
    var idx = {};
    state.items.forEach(function (it) {
      if (!usableForRecipe(it)) return;
      var k = keyOf(it);
      if (!k) return;
      (idx[k] = idx[k] || []).push(it);
    });
    return idx;
  }
  function planFor(r, servings, idx) {
    servings = servings || r.servings;
    var scale = servings / r.servings;
    function row(x, essential) {
      var need = round1(x.qty * scale);
      var lots = (idx[x.key] || []).slice();
      lots.sort(function (a, b) {
        var sa = expiryState(a), sb = expiryState(b);
        var oa = sa.diff === null ? 9e9 : sa.diff;
        var ob = sb.diff === null ? 9e9 : sb.diff;
        return oa - ob;
      });
      var comparable = false, sum = 0;
      lots.forEach(function (l) {
        var f = unitFactor(itemUnit(l), x.unit);
        if (f !== null) { comparable = true; sum += itemQty(l) * f; }
      });
      var satisfied = lots.length > 0 && (comparable ? sum + 1e-9 >= need : true);
      return {
        key: x.key, essential: essential, need: need, unit: x.unit, lots: lots,
        comparable: comparable, owned: round1(sum), satisfied: satisfied
      };
    }
    var rows = r.essential.map(function (x) { return row(x, true); })
      .concat(r.optional.map(function (x) { return row(x, false); }));
    var ess = rows.filter(function (x) { return x.essential; });
    var opt = rows.filter(function (x) { return !x.essential; });
    var totalW = ess.length + opt.length * 0.5;
    var satW = ess.filter(function (x) { return x.satisfied; }).length + opt.filter(function (x) { return x.satisfied; }).length * 0.5;
    var pct = totalW ? Math.round((satW / totalW) * 100) : 0;
    var missing = ess.filter(function (x) { return !x.satisfied; }).length;
    var expiring = rows.filter(function (x) {
      return x.lots.some(function (l) { var s = expiryState(l).status; return s === 'today' || s === 'soon'; });
    }).length;
    var noExpiry = rows.some(function (x) {
      return x.lots.some(function (l) { var s = expiryState(l).status; return s === 'none' || s === 'invalid'; });
    });
    var ownedEssential = ess.filter(function (x) { return x.lots.length > 0; }).length;
    return {
      r: r, servings: servings, scale: scale, rows: rows, ess: ess, opt: opt,
      pct: pct, missing: missing, ready: missing === 0, expiring: expiring,
      noExpiry: noExpiry, ownedEssential: ownedEssential,
      cookable: ess.every(function (x) { return x.satisfied; })
    };
  }
  function recVMs() {
    var idx = stockIndex();
    return RECIPES.map(function (r) { return planFor(r, r.servings, idx); });
  }
  function cmpRec(a, b) {
    if (b.expiring !== a.expiring) return b.expiring - a.expiring;
    if (b.pct !== a.pct) return b.pct - a.pct;
    if (a.missing !== b.missing) return a.missing - b.missing;
    if (b.cookable !== a.cookable) return (b.cookable ? 1 : 0) - (a.cookable ? 1 : 0);
    if (a.r.time !== b.r.time) return a.r.time - b.r.time;
    return hashStr(a.r.id + ':' + state.recSeed) - hashStr(b.r.id + ':' + state.recSeed);
  }
  function recCardHTML(vm) {
    var r = vm.r;
    var badge = vm.ready
      ? '<span class="badge is-ready">바로 조리 가능</span>'
      : '<span class="badge is-missing">재료 부족</span>';
    var exp = vm.expiring ? '<span class="badge is-expiring">임박 재료</span>' : '';
    return '<button type="button" class="rec-card" data-act="recipe" data-rid="' + esc(r.id) + '" aria-label="' + esc(r.name) + ' 상세 보기">'
      + '<span class="rec-thumb">' + photoTag(DISH[r.art] || DISH.stew, 'dish-img') + '</span>'
      + '<span class="rec-body">'
      + '<span class="rec-badges">' + badge + exp + '</span>'
      + '<span class="rec-name">' + esc(r.name) + '</span>'
      + '<span class="rec-meta">' + r.time + '분 · ' + r.servings + '인분</span>'
      + '<span class="rec-gauge" aria-hidden="true"><i style="width:' + vm.pct + '%"></i></span>'
      + '<span class="rec-foot">충족률 ' + vm.pct + '% · 부족 ' + vm.missing + '개</span>'
      + '</span></button>';
  }
  function renderNotices() {
    var food = activeItems().filter(isFoodOf);
    var over = food.filter(function (it) { return expiryState(it).status === 'expired'; }).length;
    var soon = food.filter(function (it) { var s = expiryState(it).status; return s === 'today' || s === 'soon'; }).length;
    document.getElementById('noticeExpiredNum').textContent = over;
    document.getElementById('noticeSoonNum').textContent = soon;
    document.getElementById('noticeExpired').hidden = over === 0;
    document.getElementById('noticeSoon').hidden = soon === 0;
    document.getElementById('expiryNotices').hidden = (over + soon) === 0;
  }
  function filterRecs(vms) {
    if (state.recFilter === 'ready') return vms.filter(function (v) { return v.ready; });
    if (state.recFilter === 'missing') return vms.filter(function (v) { return !v.ready; });
    return vms;
  }
  function renderRec() {
    renderNotices();
    Array.prototype.forEach.call(document.querySelectorAll('#recFilters .rf'), function (x) {
      var on = x.getAttribute('data-filter') === state.recFilter;
      x.classList.toggle('on', on);
      x.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    renderPickSection();
    var listEl = document.getElementById('recList');
    var emptyEl = document.getElementById('recEmpty');
    var moreBtn = document.getElementById('moreRec');
    var note = document.getElementById('recNote');
    var food = activeItems().filter(usableForRecipe);

    if (!food.length) {
      listEl.innerHTML = ''; listEl.hidden = true; emptyEl.hidden = false;
      document.getElementById('recEmptyTitle').textContent = '추천할 식재료가 없어요';
      document.getElementById('recEmptyDesc').textContent = '재료를 추가하면 지금 만들 수 있는 요리를 추천해 드려요.';
      document.getElementById('recEmptyAdd').hidden = false;
      document.getElementById('recAskLink').hidden = true;
      moreBtn.hidden = true;
      note.textContent = '';
      return;
    }
    var vms = recVMs().filter(function (v) { return v.ownedEssential > 0; });
    vms.sort(cmpRec);
    if (state.recForceRotate && !state.recLoading) {
      state.recForceRotate = false;
      var firstSet = vms.slice(0, REC_PAGE).map(function (v) { return v.r.id; }).sort().join('|');
      var prevSet = state.recPrev.split('|').sort().join('|');
      if (vms.length > REC_PAGE && firstSet === prevSet) {
        vms = vms.slice(REC_PAGE).concat(vms.slice(0, REC_PAGE));
      }
    }
    var filtered = filterRecs(vms);
    if (!filtered.length) {
      listEl.innerHTML = ''; listEl.hidden = true; emptyEl.hidden = false;
      document.getElementById('recEmptyTitle').textContent = state.recFilter === 'ready' ? '바로 조리 가능한 요리가 없어요' : '재료가 부족한 요리가 없어요';
      document.getElementById('recEmptyDesc').textContent = '필터를 바꾸거나 재료를 추가해 보세요.';
      document.getElementById('recEmptyAdd').hidden = false;
      document.getElementById('recAskLink').hidden = true;
      moreBtn.hidden = true;
      note.textContent = '추천 ' + filtered.length + '개';
      return;
    }
    emptyEl.hidden = true;
    listEl.hidden = false;
    if (state.recLoading) {
      listEl.setAttribute('aria-busy', 'true');
      listEl.innerHTML = skeletonGrid(4, '새로운 요리를 고르는 중…');
      moreBtn.hidden = true;
      note.textContent = '불러오는 중…';
      return;
    }
    listEl.removeAttribute('aria-busy');
    var shown = filtered.slice(0, state.recLimit);
    listEl.innerHTML = shown.map(recCardHTML).join('');
    state.recPrev = shown.slice(0, REC_PAGE).map(function (v) { return v.r.id; }).join('|');
    note.textContent = '추천 ' + filtered.length + '개 · 식재료 ' + food.length + '개 기준';
    moreBtn.hidden = filtered.length <= state.recLimit;
    moreBtn.textContent = '더 보기 (' + Math.max(0, filtered.length - state.recLimit) + ')';
    moreBtn.disabled = false;
    var addIcon = document.createElement('span');
    addIcon.innerHTML = ' <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
    moreBtn.appendChild(addIcon);
  }
  function skeletonGrid(n, caption) {
    var out = '<div class="sk-cap" role="status"><span class="spin" aria-hidden="true"></span>' + esc(caption) + '</div>';
    for (var i = 0; i < n; i++) {
      out += '<div class="sk-card rec-sk" aria-hidden="true"><div class="sk sk-art"></div><div class="sk sk-title"></div><div class="sk sk-row"></div><div class="sk sk-row short"></div></div>';
    }
    return out;
  }
  function renderPickSection() {
    var sec = document.getElementById('pickSection');
    var sel = savedSelection();
    if (!sel) { sec.hidden = true; return; }
    sec.hidden = false;
    document.getElementById('pickChips').innerHTML = (sel.names.length ? sel.names : sel.keys).map(function (n) { return '<span class="pick-chip">' + esc(n) + '</span>'; }).join('');
    var listEl = document.getElementById('pickList');
    var emptyEl = document.getElementById('pickEmpty');
    var vms = pickRecipesFor(sel.keys);
    if (!vms.length) {
      listEl.innerHTML = ''; listEl.hidden = true; emptyEl.hidden = false;
      return;
    }
    listEl.hidden = false; emptyEl.hidden = true;
    listEl.innerHTML = vms.slice(0, 6).map(recCardHTML).join('');
  }
  function pickRecipesFor(keys) {
    var set = {};
    (keys || []).forEach(function (k) {
      var dbk = DB[k] ? k : (resolveIng(String(k)) ? resolveIng(String(k)).key : null);
      if (dbk) set[dbk] = true;
    });
    var idx = stockIndex();
    return RECIPES.filter(function (r) {
      return r.essential.some(function (x) { return set[x.key]; });
    }).map(function (r) {
      var vm = planFor(r, r.servings, idx);
      vm.picked = r.essential.filter(function (x) { return set[x.key]; }).length;
      return vm;
    }).sort(function (a, b) {
      return b.picked - a.picked || b.pct - a.pct || a.r.name.localeCompare(b.r.name, 'ko');
    });
  }
  function refreshRecs() {
    if (state.recLoading) return;
    if (!activeItems().filter(usableForRecipe).length) { toast('식재료를 먼저 추가해 주세요'); return; }
    state.recSeed++;
    state.recLimit = REC_PAGE;
    state.recForceRotate = true;
    state.recLoading = true;
    renderRec();
    clearTimeout(state.recTimer);
    state.recTimer = setTimeout(function () {
      state.recLoading = false;
      renderRec();
    }, 600);
  }
  function moreRecs() {
    state.recLimit += REC_PAGE;
    renderRec();
  }

  /* ───────── 레시피 상세 ───────── */
  function recipePlanFor(id, servings) {
    var r = RECIPE_BY_ID[id];
    if (!r) return null;
    return planFor(r, servings || r.servings, stockIndex());
  }
  function openRecipe(id, servings) {
    var r = RECIPE_BY_ID[id];
    if (!r) return;
    state.recipeId = id;
    state.recipeServings = servings || r.servings;
    renderRecipe();
    openSheet('recipeScrim');
  }
  function servingsControlHTML(vm) {
    return '<div class="serv-row">'
      + '<span class="serv-label">인분</span>'
      + '<button class="step-btn sm" type="button" data-act="serv-dec" aria-label="인분 줄이기"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 12h12"/></svg></button>'
      + '<b class="serv-num">' + vm.servings + '인분</b>'
      + '<button class="step-btn sm" type="button" data-act="serv-inc" aria-label="인분 늘리기"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg></button>'
      + '</div>';
  }
  function ingRowHTML(row) {
    var badge, own;
    var lotsText = row.lots.slice(0, 2).map(function (l) { return fmtQty(itemQty(l), itemUnit(l)); }).join(' · ');
    if (!row.lots.length) { badge = '<span class="ing-badge is-none">재고 없음</span>'; own = '보유 없음'; }
    else if (row.satisfied) { badge = '<span class="ing-badge is-ok">충분</span>'; own = '보유 ' + (row.comparable ? fmtQty(row.owned, row.unit) : lotsText); }
    else if (!row.comparable) { badge = '<span class="ing-badge is-short">단위 확인</span>'; own = '보유 ' + lotsText + ' · 사용량 확인'; }
    else { badge = '<span class="ing-badge is-short">부족</span>'; own = '보유 ' + fmtQty(row.owned, row.unit) + ' · ' + fmtQty(Math.max(0, row.need - row.owned), row.unit) + ' 더 필요'; }
    var lotNote = row.lots.some(function (l) { var s = expiryState(l).status; return s === 'none' || s === 'invalid'; })
      ? '<span class="ing-warn">기한 미등록</span>' : '';
    return '<li class="ing-row' + (row.satisfied ? ' is-ok' : (row.lots.length ? ' is-short' : ' is-none')) + '">'
      + '<span class="ing-main"><b>' + esc(row.key) + '</b>' + (row.essential ? '' : '<em>선택</em>') + lotNote + '</span>'
      + '<span class="ing-nums">' + fmtQty(row.need, row.unit) + ' 필요 · ' + esc(own) + '</span>'
      + badge + '</li>';
  }
  function renderRecipe() {
    var vm = recipePlanFor(state.recipeId, state.recipeServings);
    if (!vm) return;
    var r = vm.r;
    document.getElementById('recipeName').textContent = r.name;
    document.getElementById('recipeSub').textContent = r.dish + ' · ' + r.time + '분 · 기준 ' + r.servings + '인분';
    var expiredLots = 0;
    state.items.forEach(function (it) {
      if (!isFoodOf(it) || it.status !== 'active') return;
      if (expiryState(it).status !== 'expired') return;
      if (r.essential.concat(r.optional).some(function (x) { return x.key === keyOf(it); })) expiredLots++;
    });
    var html = '<div class="recipe-hero">' + photoTag(DISH[r.art] || DISH.stew, 'dish-img') + '</div>'
      + '<div class="recipe-tags"><span class="tag tag-info">' + r.time + '분</span><span class="tag tag-info">' + r.servings + '인분 기준</span><span class="tag tag-cat">' + esc(r.dish) + '</span></div>'
      + servingsControlHTML(vm)
      + '<div class="plan-bar"><span class="plan-gauge"><i style="width:' + vm.pct + '%"></i></span><b>' + vm.pct + '%</b></div>'
      + '<p class="hint plan-hint">충족률은 필수 재료 100%, 선택 재료 50% 가중으로 계산해요. 부족한 필수 재료 ' + vm.missing + '개</p>';
    if (vm.noExpiry) html += '<div class="warn-banner">소비기한이 미등록된 재료가 있어요. 사용 전에 상태를 확인해 주세요.</div>';
    if (expiredLots) html += '<div class="warn-banner">기한이 지난 재료 ' + expiredLots + '개는 추천·재료 매칭에서 제외했어요.</div>';
    html += '<h3 class="f-label">필수 재료</h3><ul class="ing-list">' + vm.ess.map(ingRowHTML).join('') + '</ul>';
    if (vm.opt.length) html += '<h3 class="f-label">선택 재료</h3><ul class="ing-list">' + vm.opt.map(ingRowHTML).join('') + '</ul>';
    html += '<h3 class="f-label">조리 순서</h3><ol class="steps-list">' + r.steps.map(function (s, i) {
      return '<li><span class="num">' + (i + 1) + '</span><span>' + esc(s) + '</span></li>';
    }).join('') + '</ol>';
    document.getElementById('recipeBody').innerHTML = html;
    document.getElementById('recipeCart').textContent = vm.missing ? '부족 재료 ' + vm.missing + '개 장보기' : '장보기 목록 보기';
    document.getElementById('recipeCart').disabled = false;
  }

  /* ───────── 요리 완료 · 사용량 확인 ───────── */
  function openCook() {
    var vm = recipePlanFor(state.recipeId, state.recipeServings);
    if (!vm) return;
    var idxLots = {};
    state.items.forEach(function (it) {
      if (!usableForRecipe(it)) return;
      idxLots[it.id] = it;
    });
    var subs = state.items.filter(usableForRecipe).slice();
    state.cook = {
      id: vm.r.id, servings: vm.servings, busy: false, rows: vm.rows.map(function (row) {
        var lots = row.lots.slice();
        var first = lots.length ? lots[0] : null;
        var f = first ? unitFactor(itemUnit(first), row.unit) : null;
        var qty = 0;
        if (first) {
          qty = f !== null ? Math.min(row.need, round1(itemQty(first) * f)) : 0;
          qty = round1(qty);
        }
        return {
          key: row.key, essential: row.essential, need: row.need, unit: row.unit,
          lots: lots, selectedId: first ? first.id : '', qty: qty, comparable: f !== null,
          include: first ? true : false, usedAnyway: false
        };
      }), subs: subs
    };
    document.getElementById('cookSub').textContent = vm.r.name + ' · ' + vm.servings + '인분 · 사용한 재료만 차감해요';
    renderCook();
    openSheet('cookScrim');
  }
  function cookRowHTML(row, i) {
    var opts = [];
    row.lots.forEach(function (l) {
      opts.push('<option value="' + esc(l.id) + '"' + (row.selectedId === l.id ? ' selected' : '') + '>[재고] ' + esc(l.name) + ' · ' + fmtQty(itemQty(l), itemUnit(l)) + ' · ' + expiryLabel(l) + '</option>');
    });
    if (state.cook.subs.length) {
      opts.push('<option value="" disabled>── 대체 재료 ──</option>');
      state.cook.subs.forEach(function (s) {
        if (row.lots.some(function (l) { return l.id === s.id; })) return;
        opts.push('<option value="' + esc(s.id) + '"' + (row.selectedId === s.id ? ' selected' : '') + '>[대체] ' + esc(s.name) + ' · ' + fmtQty(itemQty(s), itemUnit(s)) + ' · ' + expiryLabel(s) + '</option>');
      });
    }
    var noStock = row.lots.length === 0;
    return '<div class="cook-row' + (noStock ? ' is-missing' : '') + '" data-idx="' + i + '">'
      + '<div class="cook-top">'
      + '<label class="ck-inline"><input type="checkbox" class="cook-inc"' + (row.include ? ' checked' : '') + ' aria-label="' + esc(row.key) + ' 사용"><span class="ck-box">' + SVG_CHECK + '</span></label>'
      + '<b class="cook-name">' + esc(row.key) + '</b>'
      + (row.essential ? '<span class="cook-need">필수</span>' : '<span class="cook-need is-opt">선택</span>')
      + '<span class="cook-need-qty">' + fmtQty(row.need, row.unit) + '</span>'
      + '</div>'
      + '<div class="cook-body">'
      + (noStock
        ? '<span class="cook-nostock">재고 없음</span><label class="cook-anyway"><input type="checkbox" class="cook-anyway-cb"' + (row.usedAnyway ? ' checked' : '') + '> 실제로 사용함</label>'
        : '<select class="cook-sel" aria-label="' + esc(row.key) + ' 사용할 재고">' + opts.join('') + '</select>'
          + '<div class="cook-qty"><input type="number" class="cook-q" min="0" step="0.1" value="' + row.qty + '"><span class="cook-unit">' + esc(row.unit) + '</span></div>')
      + '</div>'
      + (noStock ? '' : '<p class="cook-note">' + cookRowNote(row) + '</p>')
      + '</div>';
  }
  function cookRowNote(row) {
    if (!row.comparable) return '단위가 달라 수량은 그대로 두고 사용 여부만 기록해요.';
    var lot = null;
    for (var i = 0; i < state.cook.subs.length; i++) if (state.cook.subs[i].id === row.selectedId) lot = state.cook.subs[i];
    if (!lot) return '';
    var f = unitFactor(itemUnit(lot), row.unit);
    var max = f !== null ? round1(itemQty(lot) * f) : itemQty(lot);
    return '재고 ' + fmtQty(itemQty(lot), itemUnit(lot)) + ' · 최대 ' + fmtQty(max, row.unit) + '까지 차감';
  }
  function updateCookHint() {
    var deduct = state.cook.rows.filter(function (r) { return r.include && r.selectedId && r.comparable && r.qty > 0; }).length;
    var missing = state.cook.rows.filter(function (r) { return r.essential && !r.lots.length; }).length;
    document.getElementById('cookHint').textContent = deduct
      ? '선택한 ' + deduct + '개 재료의 수량만 차감해요.' + (missing ? ' 재고 없는 필수 재료 ' + missing + '개는 차감하지 않아요.' : '')
      : '차감할 재고가 없어요. 완료만 기록할 수 있어요.';
    document.getElementById('cookSubmit').disabled = state.cook.busy;
  }
  function renderCook() {
    document.getElementById('cookRows').innerHTML = state.cook.rows.map(cookRowHTML).join('');
    updateCookHint();
  }
  function submitCook() {
    if (state.cook.busy) return;
    if (document.getElementById('cookScrim').hidden) return;
    state.cook.busy = true;
    document.getElementById('cookSubmit').disabled = true;
    var use = {};
    state.cook.rows.forEach(function (row) {
      if (!row.include || !row.selectedId) return;
      if (!row.comparable || !(row.qty > 0)) return;
      var lot = null;
      for (var i = 0; i < state.cook.subs.length; i++) if (state.cook.subs[i].id === row.selectedId) lot = state.cook.subs[i];
      if (!lot) return;
      var f = unitFactor(itemUnit(lot), row.unit) || 1;
      var inLotUnit = row.qty / f;
      use[lot.id] = (use[lot.id] || 0) + inLotUnit;
    });
    var changed = 0;
    Object.keys(use).forEach(function (id) {
      var it = findItem(id);
      if (!it || it.status !== 'active') return;
      var take = Math.min(use[id], itemQty(it));
      if (take <= 0) return;
      syncQty(it, itemQty(it) - take);
      it.updatedAt = Date.now();
      if (itemQty(it) <= 0) {
        it.status = STATUS_USED;
        it.resolvedAt = new Date().toISOString();
        state.selection.delete(it.id);
      }
      saveItem(it);
      changed++;
    });
    var nm = RECIPE_BY_ID[state.cook.id] ? RECIPE_BY_ID[state.cook.id].name : '요리';
    closeSheet('cookScrim');
    closeSheet('recipeScrim');
    state.cook.busy = false;
    renderAll();
    toast(changed ? '‘' + nm + '’ 완료 · 재료 ' + changed + '개 차감했어요' : '‘' + nm + '’ 완료로 기록했어요');
  }
  function addMissingToCart() {
    var vm = recipePlanFor(state.recipeId, state.recipeServings);
    if (!vm) return;
    var missing = vm.ess.filter(function (row) { return !row.satisfied; });
    if (!missing.length) { toast('부족한 필수 재료가 없어요'); return; }
    var added = 0, merged = 0;
    missing.forEach(function (row) {
      var need = round1(row.need - (row.comparable ? row.owned : 0));
      if (!(need > 0)) need = row.need;
      var res = addCartItem({ name: row.key, key: row.key, qty: need, unit: row.unit, source: '레시피 · ' + vm.r.name });
      if (res.created) added++; else if (res.merged) merged++;
    });
    closeSheet('recipeScrim');
    switchTab('shop');
    renderAll();
    toast('부족 재료 ' + (added + merged) + '개를 장보기에 담았어요' + (merged ? ' · 기존 목록과 수량을 합쳤어요' : ''));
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
  function openHistory() { renderHistory(); openSheet('histScrim'); }

  /* ═════════ 장보기 ═════════ */
  function findCart(id) {
    for (var i = 0; i < state.cart.length; i++) if (state.cart[i].id === id) return state.cart[i];
    return null;
  }
  function cartQty(c) { return Number(c.qty) > 0 ? Math.round(Number(c.qty) * 10) / 10 : 1; }
  function cartUnit(c) { return c.unit || '개'; }
  function cartStatus(c) { return c.status === 'registered' ? 'registered' : (c.status === 'done' || c.checked ? 'done' : 'planned'); }
  function addCartItem(o) {
    var key = o.key || (resolveIng(o.name) ? resolveIng(o.name).key : null);
    var unit = sanitizeUnit(o.unit, '개');
    var exist = state.cart.find(function (c) {
      if (cartStatus(c) !== 'planned') return false;
      var ck = c.ingredientKey || (resolveIng(c.name) ? resolveIng(c.name).key : null);
      return unit === cartUnit(c) && ((key && ck && key === ck) || (!key && c.name === o.name));
    });
    if (exist) {
      exist.qty = round1(cartQty(exist) + Number(o.qty || 1));
      exist.updatedAt = Date.now();
      if (o.source && exist.source === '직접 추가') exist.source = o.source;
      saveCartItem(exist);
      return { merged: true, item: exist };
    }
    var c = {
      id: newId('ct'), name: o.name, ingredientKey: key,
      qty: round1(Number(o.qty || 1)), unit: unit,
      estPrice: o.estPrice || null, actPrice: o.actPrice || null,
      checked: false, status: 'planned', source: o.source || '직접 추가',
      registeredItemId: null, origin: 'user', createdAt: Date.now(), updatedAt: Date.now()
    };
    saveCartItem(c);
    return { created: true, item: c };
  }
  function renderShop() {
    var all = state.cart.slice().sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
    var planned = all.filter(function (c) { return cartStatus(c) === 'planned'; });
    var done = all.filter(function (c) { return cartStatus(c) !== 'planned'; });
    document.getElementById('shopAllNum').textContent = all.length;
    document.getElementById('shopPlannedNum').textContent = planned.length;
    document.getElementById('shopDoneNum').textContent = done.length;
    Array.prototype.forEach.call(document.querySelectorAll('#shopSum .sum-card'), function (b) {
      var on = b.getAttribute('data-shop') === state.shopFilter;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var list = state.shopFilter === 'planned' ? planned : (state.shopFilter === 'done' ? done : all);
    document.getElementById('cartCount').textContent = list.length + '개';

    var est = 0, estN = 0, act = 0, actN = 0;
    all.forEach(function (c) { if (Number(c.estPrice) > 0) { est += Number(c.estPrice); estN++; } });
    done.forEach(function (c) { if (Number(c.actPrice) > 0) { act += Number(c.actPrice); actN++; } });
    document.getElementById('cartEstTotal').textContent = fmtPrice(est) || '0원';
    document.getElementById('cartActTotal').textContent = fmtPrice(act) || '0원';
    var notes = [];
    var noEst = all.length - estN;
    var noAct = done.length - actN;
    if (noEst > 0) notes.push('예상 가격 미입력 ' + noEst + '건');
    if (noAct > 0) notes.push('실제 가격 미입력 ' + noAct + '건');
    document.getElementById('cartPriceNote').textContent = notes.length ? notes.join(' · ') + '은 합계에서 제외했어요.' : '';

    var listEl = document.getElementById('cartList');
    var emptyEl = document.getElementById('cartEmpty');
    document.getElementById('cartBulkBtn').setAttribute('aria-pressed', state.shopBulk ? 'true' : 'false');
    if (!list.length) {
      listEl.innerHTML = '';
      listEl.hidden = true;
      emptyEl.hidden = false;
      var t = state.shopFilter === 'planned' ? '구매 예정인 품목이 없어요' : (state.shopFilter === 'done' ? '구매 완료한 품목이 없어요' : '장보기 목록이 비어 있어요');
      document.getElementById('cartEmptyTitle').textContent = t;
      document.getElementById('cartEmptyDesc').textContent = '필요한 재료를 적어 두면 한 번에 주문을 요청할 수 있어요.';
      return;
    }
    emptyEl.hidden = true;
    listEl.hidden = false;
    listEl.innerHTML = list.map(cartRowHTML).join('');
  }
  function cartRowHTML(c) {
    var st = cartStatus(c);
    var stateTag = st === 'registered' ? '<span class="cart-state is-registered">등록 완료</span>'
      : (st === 'done' ? '<span class="cart-state is-done">구매 완료</span>' : '<span class="cart-state is-planned">구매 예정</span>');
    var priceBits = [];
    if (Number(c.estPrice) > 0) priceBits.push('예상 ' + fmtPrice(c.estPrice));
    if (Number(c.actPrice) > 0) priceBits.push('실제 ' + fmtPrice(c.actPrice));
    var meta = fmtQty(cartQty(c), cartUnit(c)) + (priceBits.length ? ' · ' + priceBits.join(' · ') : '');
    var canPick = state.shopBulk && st === 'done';
    return '<div class="cart-row' + (st === 'done' ? ' is-done' : '') + (st === 'registered' ? ' is-reg' : '') + '" data-cid="' + esc(c.id) + '">'
      + '<label class="ck cart-ck"><input type="checkbox" class="cart-cb" data-id="' + esc(c.id) + '"' + (st !== 'planned' ? ' checked' : '') + (st === 'registered' ? ' disabled' : '') + ' aria-label="' + esc(c.name) + ' 구매 완료"><span class="ck-box">' + SVG_CHECK + '</span></label>'
      + '<div class="cart-main">'
      + '<div class="cart-line"><span class="cart-name">' + esc(c.name) + '</span>' + stateTag + '</div>'
      + '<span class="cart-meta">' + esc(meta) + '</span>'
      + '<span class="cart-src">' + esc(c.source || '직접 추가') + '</span>'
      + '<div class="cart-acts">'
      + '<button type="button" class="cart-act" data-act="cart-edit" data-id="' + esc(c.id) + '">수정</button>'
      + '<button type="button" class="cart-act" data-act="cart-del" data-id="' + esc(c.id) + '">삭제</button>'
      + (st === 'done' ? '<button type="button" class="cart-act is-primary" data-act="cart-reg" data-id="' + esc(c.id) + '">냉장고 등록</button>' : '')
      + '</div>'
      + '</div>'
      + (canPick ? '<label class="cart-pick"><input type="checkbox" class="cart-pick-cb" data-id="' + esc(c.id) + '"' + (state.shopSel.has(c.id) ? ' checked' : '') + ' aria-label="' + esc(c.name) + ' 선택"><span class="ck-box">' + SVG_CHECK + '</span></label>' : '')
      + '</div>';
  }
  function setShopFilter(f) {
    state.shopFilter = ['all', 'planned', 'done'].indexOf(f) >= 0 ? f : 'all';
    renderShop();
  }
  function deleteCart(id) {
    var c = findCart(id);
    LS.del('naengteol_cart:' + id);
    state.shopSel.delete(id);
    renderAll();
    toast(c ? '‘' + c.name + '’ 장보기 목록에서 뺐어요' : '장보기 목록에서 뺐어요');
  }
  function onCartChange(e) {
    var cb = e.target && e.target.closest ? e.target.closest('input.cart-cb') : null;
    if (!cb) return;
    var c = findCart(cb.getAttribute('data-id'));
    if (!c || cartStatus(c) === 'registered') return;
    c.status = cb.checked ? 'done' : 'planned';
    c.checked = cb.checked;
    c.updatedAt = Date.now();
    saveCartItem(c);
    renderAll();
  }
  function openCartSheet() {
    document.getElementById('cartName').value = '';
    document.getElementById('cartQty').value = '1';
    document.getElementById('cartUnit').value = '개';
    document.getElementById('cartEst').value = '';
    document.getElementById('cartName').classList.remove('err');
    document.getElementById('cartErr').hidden = true;
    openSheet('cartScrim');
    setTimeout(function () { try { document.getElementById('cartName').focus({ preventScroll: true }); } catch (e) {} }, 240);
  }
  function submitCart() {
    var nameEl = document.getElementById('cartName');
    var name = nameEl.value.trim();
    if (!name) {
      nameEl.classList.add('err');
      document.getElementById('cartErr').hidden = false;
      return;
    }
    var qty = clampNum(document.getElementById('cartQty').value || 1, 0.1, 100000);
    var unit = sanitizeUnit(document.getElementById('cartUnit').value, '개');
    var est = parsePrice(document.getElementById('cartEst').value);
    var res = addCartItem({ name: name, qty: qty, unit: unit, estPrice: est, source: '직접 추가' });
    closeSheet('cartScrim');
    renderAll();
    toast(res.merged ? '‘' + name + '’ 기존 목록에 수량을 합쳤어요' : '‘' + name + '’ 장보기 목록에 추가했어요');
  }
  function openCartEdit(id) {
    var c = findCart(id);
    if (!c) return;
    state.cartEditId = id;
    document.getElementById('ceName').value = c.name;
    document.getElementById('ceQty').value = String(cartQty(c));
    document.getElementById('ceUnit').value = cartUnit(c);
    document.getElementById('ceEst').value = Number(c.estPrice) > 0 ? Number(c.estPrice).toLocaleString('ko-KR') : '';
    document.getElementById('ceAct').value = Number(c.actPrice) > 0 ? Number(c.actPrice).toLocaleString('ko-KR') : '';
    document.getElementById('ceSource').value = c.source || '직접 추가';
    document.getElementById('ceErr').hidden = true;
    document.getElementById('ceName').classList.remove('err');
    openSheet('cartEditScrim');
  }
  function submitCartEdit() {
    var c = findCart(state.cartEditId);
    if (!c) return;
    var name = document.getElementById('ceName').value.trim();
    if (!name) { document.getElementById('ceErr').hidden = false; document.getElementById('ceName').classList.add('err'); return; }
    c.name = name;
    c.qty = clampNum(document.getElementById('ceQty').value || 1, 0.1, 100000);
    c.unit = sanitizeUnit(document.getElementById('ceUnit').value, '개');
    c.estPrice = parsePrice(document.getElementById('ceEst').value);
    c.actPrice = parsePrice(document.getElementById('ceAct').value);
    c.source = document.getElementById('ceSource').value.trim() || '직접 추가';
    c.ingredientKey = resolveIng(name) ? resolveIng(name).key : null;
    c.updatedAt = Date.now();
    saveCartItem(c);
    closeSheet('cartEditScrim');
    renderAll();
    toast('‘' + name + '’ 수정했어요');
  }
  function saveOrderRequest() {
    var items = state.cart.filter(function (c) { return cartStatus(c) === 'planned'; })
      .map(function (c) { return { name: c.name, qty: fmtQty(cartQty(c), cartUnit(c)) }; });
    LS.set('naengteol_order_request', JSON.stringify({ items: items, savedAt: new Date().toISOString() }));
  }

  /* ───────── 장보기 → 냉장고 등록 ───────── */
  function autoPlaceFor(c) {
    var ent = resolveIng(c.name);
    return ent ? ent.place : 'fridge';
  }
  function openRegister(ids) {
    var rows = [];
    ids.forEach(function (id) {
      var c = findCart(id);
      if (!c || cartStatus(c) !== 'done') return;
      var ent = resolveIng(c.name);
      rows.push({
        cartId: c.id, name: c.name, qty: cartQty(c), unit: cartUnit(c),
        place: autoPlaceFor(c), expiresAt: '',
        price: Number(c.actPrice) > 0 ? Number(c.actPrice) : (Number(c.estPrice) > 0 ? Number(c.estPrice) : null)
      });
    });
    if (!rows.length) { toast('구매 완료한 항목만 등록할 수 있어요'); return; }
    state.regIds = rows.map(function (r) { return r.cartId; });
    renderRegister(rows);
    document.getElementById('regTitle').textContent = rows.length > 1 ? '구매 항목 ' + rows.length + '개 등록' : '냉장고에 등록';
    document.getElementById('regSub').textContent = rows.length > 1 ? '수량·보관 위치·소비기한을 확인해 주세요' : rows[0].name + ' · 구매한 수량과 보관 정보를 확인해 주세요';
    openSheet('regScrim');
  }
  function renderRegister(rows) {
    document.getElementById('regBody').innerHTML = rows.map(function (r, i) {
      return '<div class="reg-row" data-idx="' + i + '">'
        + '<div class="reg-name"><b>' + esc(r.name) + '</b><span>' + fmtQty(r.qty, r.unit) + ' 구매</span></div>'
        + '<div class="reg-grid">'
        + '<label>수량<input class="input num-input reg-q" type="number" min="0.1" step="0.1" value="' + r.qty + '"></label>'
        + '<label>단위<input class="input reg-u" type="text" maxlength="6" value="' + esc(r.unit) + '"></label>'
        + '<label>보관 위치<select class="input reg-place"><option value="fridge"' + (r.place === 'fridge' ? ' selected' : '') + '>냉장</option><option value="freezer"' + (r.place === 'freezer' ? ' selected' : '') + '>냉동</option><option value="room"' + (r.place === 'room' ? ' selected' : '') + '>실온</option></select></label>'
        + '<label>소비기한<input class="input date-input reg-exp" type="date" value="' + (r.expiresAt || '') + '"></label>'
        + '<label class="reg-price-cell">실제 가격<input class="input reg-price" type="text" inputmode="numeric" value="' + (r.price ? Number(r.price).toLocaleString('ko-KR') : '') + '" placeholder="미입력"></label>'
        + '</div></div>';
    }).join('');
  }
  function submitRegister() {
    var rows = Array.prototype.slice.call(document.querySelectorAll('#regBody .reg-row'));
    if (!rows.length) return;
    var made = 0, skipped = 0;
    rows.forEach(function (rowEl) {
      var idx = Number(rowEl.getAttribute('data-idx'));
      var cartId = state.regIds[idx];
      var c = findCart(cartId);
      if (!c) return;
      if (cartStatus(c) === 'registered') { skipped++; return; }
      var name = c.name;
      var qty = clampNum(rowEl.querySelector('.reg-q').value || 1, 0.01, 100000);
      var unit = sanitizeUnit(rowEl.querySelector('.reg-u').value, '개');
      var place = rowEl.querySelector('.reg-place').value;
      var expEl = rowEl.querySelector('.reg-exp');
      var exp = expEl.value && parseISO(expEl.value) ? expEl.value : '';
      var price = parsePrice(rowEl.querySelector('.reg-price').value);
      var ent = resolveIng(name);
      var isFood = guessIsFood(name, ent);
      var it = {
        id: newId('it'), name: name, dbKey: ent ? ent.key : null,
        ingredientName: ent ? ent.key : null,
        category: isFood ? groupOf({ dbKey: ent ? ent.key : null }) : 'etc',
        isFood: isFood, place: place, boughtAt: TODAY_ISO, expiresAt: exp,
        estimatedExpiresAt: estExpiryOf(name, ent, place, TODAY_ISO),
        price: price, initialQty: qty, qty: qty, remainingQty: qty, unit: unit,
        status: 'active', memo: '', origin: 'user',
        createdAt: Date.now(), updatedAt: Date.now()
      };
      saveItem(it);
      c.status = 'registered';
      c.checked = true;
      c.registeredItemId = it.id;
      c.actPrice = price;
      c.updatedAt = Date.now();
      saveCartItem(c);
      made++;
    });
    state.shopSel.clear();
    state.shopBulk = false;
    closeSheet('regScrim');
    renderAll();
    toast(made ? made + '개를 냉장고에 등록했어요' : '이미 등록된 항목이에요');
  }

  /* ───────── 통계 ───────── */
  function periodBounds(period) {
    var t = parseISO(TODAY_ISO);
    var y = t.getUTCFullYear(), m = t.getUTCMonth(), d = t.getUTCDate();
    var dow = new Date(Date.UTC(y, m, d)).getUTCDay();
    if (period === 'week') {
      var mon = (dow + 6) % 7;
      var start = Date.UTC(y, m, d - mon) - 9 * 3600000;
      return { start: start, end: start + 7 * 86400000, label: '이번 주 (월~일)', startISO: fmtISO(new Date(Date.UTC(y, m, d - mon))), endISO: fmtISO(new Date(Date.UTC(y, m, d - mon + 6))) };
    }
    var s = Date.UTC(y, m, 1) - 9 * 3600000;
    var e = Date.UTC(y, m + 1, 1) - 9 * 3600000;
    return { start: s, end: e, label: '이번 달', startISO: fmtISO(new Date(Date.UTC(y, m, 1))), endISO: fmtISO(new Date(Date.UTC(y, m + 1, 0))) };
  }
  function statsData(period) {
    var b = periodBounds(period);
    var used = 0, discarded = 0, loss = 0, lossPriced = 0, lossUnpriced = 0;
    var purchase = 0, purchasePriced = 0, purchaseUnpriced = 0;
    state.items.forEach(function (it) {
      if (!isFoodOf(it)) return;
      if (isResolved(it)) {
        var t = Date.parse(it.resolvedAt || '');
        if (!isNaN(t) && t >= b.start && t < b.end) {
          if (it.status === STATUS_USED) used++;
          else {
            discarded++;
            if (Number(it.price) > 0) { loss += Number(it.price); lossPriced++; }
            else lossUnpriced++;
          }
        }
      }
      if (it.boughtAt) {
        var bd = dayNum(it.boughtAt);
        if (bd !== null && it.boughtAt >= b.startISO && it.boughtAt <= b.endISO) {
          if (Number(it.price) > 0) { purchase += Number(it.price); purchasePriced++; }
          else purchaseUnpriced++;
        }
      }
    });
    var processed = used + discarded;
    return {
      period: period, label: b.label, startISO: b.startISO, endISO: b.endISO,
      owned: activeItems().length, used: used, discarded: discarded,
      utilization: processed ? Math.round(used / processed * 100) : null,
      wasteRate: processed ? Math.round(discarded / processed * 100) : null,
      purchase: purchase, purchasePriced: purchasePriced, purchaseUnpriced: purchaseUnpriced,
      loss: loss, lossPriced: lossPriced, lossUnpriced: lossUnpriced,
      processed: processed
    };
  }
  function renderStats() {
    var s = statsData(state.statsPeriod);
    Array.prototype.forEach.call(document.querySelectorAll('#statsTabs .seg-tab'), function (b) {
      var on = b.getAttribute('data-period') === state.statsPeriod;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var util = s.utilization === null ? '<b class="stat-none">집계 데이터 없음</b>' : '<b>' + s.utilization + '%</b>';
    var waste = s.wasteRate === null ? '<b class="stat-none">집계 데이터 없음</b>' : '<b>' + s.wasteRate + '%</b>';
    document.getElementById('statsBody').innerHTML =
      '<div class="stat-hero"><span>' + s.label + ' 식재료 활용률</span>' + util + '<small>사용 완료 ' + s.used + ' · 폐기 ' + s.discarded + '</small></div>'
      + '<div class="stat-grid">'
      + '<div><span>보유 재료</span><b>' + s.owned + '개</b></div>'
      + '<div><span>사용 완료</span><b>' + s.used + '개</b></div>'
      + '<div><span>폐기</span><b>' + s.discarded + '개</b></div>'
      + '<div><span>식재료 폐기율</span>' + waste + '</div>'
      + '<div><span>식재료 구매 금액</span><b>' + (fmtPrice(s.purchase) || '0원') + '</b></div>'
      + '<div><span>폐기 손실 금액</span><b>' + (fmtPrice(s.loss) || '0원') + '</b></div>'
      + '</div>'
      + '<p class="stat-note">집계 기준: ' + s.startISO + ' ~ ' + s.endISO + ' (한국 시간) · 식재료만 집계하고 비식재료는 제외해요.</p>'
      + '<p class="stat-note">활용률 = 사용 완료 ÷ (사용 완료 + 폐기), 폐기율 = 폐기 ÷ (사용 완료 + 폐기)' + (s.processed ? '' : ' · 처리 기록이 없어 집계 데이터 없음으로 표시') + '</p>'
      + (s.purchaseUnpriced ? '<p class="stat-note">구매 금액에서 가격 미입력 ' + s.purchaseUnpriced + '건은 제외했어요.</p>' : '')
      + (s.lossUnpriced ? '<p class="stat-note">폐기 손실 금액에서 가격 미입력 ' + s.lossUnpriced + '건은 임의로 계산하지 않았어요.</p>' : '');
  }
  function openStats() {
    renderStats();
    openSheet('statsScrim');
  }

  /* ───────── JSON 내보내기 · 가져오기 ───────── */
  function exportData() {
    var values = {};
    LS.keys('naengteol_').forEach(function (k) { values[k] = LS.get(k, ''); });
    var payload = { app: '냉털앱', version: 2, exportedAt: new Date().toISOString(), values: values };
    var blob;
    try { blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }); } catch (e) { toast('내보내지 못했어요'); return; }
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'naengteol-' + TODAY_ISO + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} a.remove(); }, 800);
    toast('JSON 파일로 내보냈어요');
  }
  function importData(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var raw = String(reader.result || '');
      var payload = null;
      try { payload = JSON.parse(raw); } catch (e) { document.getElementById('importHint').textContent = 'JSON을 읽지 못했어요. 파일 형식을 확인해 주세요.'; return; }
      var values = payload && payload.values && typeof payload.values === 'object' ? payload.values : payload;
      if (!values || typeof values !== 'object') { document.getElementById('importHint').textContent = '가져올 값이 없어요.'; return; }
      var keys = Object.keys(values).filter(function (k) { return k.indexOf('naengteol_') === 0; });
      if (!keys.length) { document.getElementById('importHint').textContent = '냉털앱 데이터가 아닌 것 같아요.'; return; }
      var now = {};
      LS.keys('naengteol_').forEach(function (k) { now[k] = LS.get(k, ''); });
      LS.set(IMPORT_BACKUP_KEY, JSON.stringify({ createdAt: new Date().toISOString(), values: now }));
      var n = 0;
      keys.forEach(function (k) {
        var v = values[k];
        if (typeof v !== 'string') v = JSON.stringify(v);
        if (k.indexOf('naengteol_item:') === 0) {
          try { v = JSON.stringify(migrateItem(JSON.parse(v))); } catch (e) {}
        } else if (k.indexOf('naengteol_cart:') === 0) {
          try { v = JSON.stringify(migrateCartItem(JSON.parse(v))); } catch (e) {}
        }
        if (LS.set(k, v)) n++;
      });
      renderAll();
      document.getElementById('importHint').textContent = n + '개 값을 가져왔어요. 기존 값은 ' + IMPORT_BACKUP_KEY + ' 에 백업했어요.';
      toast(n + '개 값을 가져왔어요');
    };
    reader.onerror = function () { document.getElementById('importHint').textContent = '파일을 읽지 못했어요.'; };
    reader.readAsText(file);
  }

  /* ───────── 재료 추가 · 수정 ───────── */
  function buildCategorySelect() {
    var sel = document.getElementById('addCat');
    sel.innerHTML = CATS.map(function (c) { return '<option value="' + c + '">' + esc(GROUP_LABEL[c]) + '</option>'; }).join('')
      + '<option value="nonfood">비식재료 (레시피 추천 제외)</option>';
  }
  function setAddModeUI() {
    var editing = addState.mode === 'edit';
    document.getElementById('addTitle').textContent = editing ? '재료 수정' : '재료 추가';
    document.getElementById('addSub').textContent = editing ? '이름·수량·보관 위치·기한·가격을 바꿀 수 있어요' : '직접 입력하거나 사진으로 등록해요';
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
  function addCatValue() { return document.getElementById('addCat').value || addState.cat || 'etc'; }
  function updateAddCat() {
    document.getElementById('addCat').value = addState.cat || 'etc';
    var hint = document.getElementById('catHint');
    if (addState.cat === 'nonfood') { hint.className = 'hint warn'; hint.textContent = '비식재료로 등록하면 레시피 추천에서 빠져요.'; }
    else if (addState.catTouched) { hint.className = 'hint'; hint.textContent = '직접 고른 카테고리로 저장해요.'; }
    else if (document.getElementById('addName').value.trim()) { hint.className = 'hint ok'; hint.textContent = '재료명에 맞춰 자동으로 골라 두었어요 · 바꿀 수 있어요.'; }
    else { hint.className = 'hint'; hint.textContent = '재료명을 입력하면 카테고리를 자동으로 골라요.'; }
  }
  function updateEstRow() {
    var name = document.getElementById('addName').value.trim();
    var bought = document.getElementById('addBought').value || TODAY_ISO;
    var row = document.getElementById('estRow');
    if (!name) { row.hidden = true; return; }
    var ent = addState.db || resolveIng(name);
    row.hidden = false;
    document.getElementById('estChip').textContent = '예상 보관기한 ~' + fmtMD(estExpiryOf(name, ent, addState.place, bought))
      + (ent ? ' · ' + (PLACE[addState.place] || '냉장') + ' ' + dbDays(ent, addState.place) + '일' : '');
  }
  function updateDateWarn() {
    var b = document.getElementById('addBought').value;
    var e = document.getElementById('addExpiry').value;
    var warn = document.getElementById('dateWarn');
    if (parseISO(b) && parseISO(e) && dayNum(e) < dayNum(b)) {
      warn.hidden = false;
      warn.textContent = '구매일(' + fmtMD(b) + ')이 소비기한(' + fmtMD(e) + ')보다 늦어요. 그래도 저장할 수 있어요.';
    } else warn.hidden = true;
  }
  function updateAddDday() {
    var exp = document.getElementById('addExpiry').value;
    var el = document.getElementById('addDday');
    el.hidden = false;
    if (!exp) { el.className = 'dday-prev st-none'; el.textContent = '소비기한 미등록'; return; }
    var info = expiryState({ expiresAt: exp });
    el.className = 'dday-prev ' + expiryClass({ expiresAt: exp });
    el.textContent = expiryLabel({ expiresAt: exp });
  }
  /* 재료명·구매일·보관 위치가 바뀌어도 사용자가 직접 넣은 소비기한은 건드리지 않는다 */
  function recalcAddExpiry() {
    if (addState.manualExpiry) return;
    /* 예상 기한만 갱신하고 실제 소비기한 칸은 비워 둔다 */
    updateEstRow();
    updateAddDday();
    updateDateWarn();
  }
  function refreshAddHint() {
    var raw = document.getElementById('addName').value;
    var db = addState.db;
    var hint = document.getElementById('addHint');
    if (db) {
      hint.className = 'hint ok';
      hint.textContent = '기본 보관: ' + (PLACE[db.place] || '냉장') + ' ' + dbDays(db, db.place) + '일 · ' + (db.freezable ? '냉동 가능' : '냉동 비추천') + ' → 예상 기한을 계산했어요.';
    } else if (raw.trim()) {
      var food = guessIsFood(raw, null);
      hint.className = food ? 'hint' : 'hint warn';
      hint.textContent = food ? '기본 정보가 없는 재료예요. 소비기한은 직접 넣거나 비워 두세요.' : '비식재료로 보여요 · 레시피 추천에서 빠지고 기한은 직접 넣어요.';
    } else {
      hint.className = 'hint';
      hint.textContent = '이름에 수량과 단위를 함께 적으면 자동으로 나눠 담아요.';
    }
  }
  function onAddNameInput(ev) {
    if (ev && (ev.isComposing || ev.keyCode === 229)) return;
    var el = document.getElementById('addName');
    el.classList.remove('err');
    var raw = el.value;
    var parsed = splitName(raw);
    var shown = raw;
    var splitHint = document.getElementById('addSplitHint');
    if (parsed && (!addState.qtyTouched || !addState.unitTouched)) {
      if (!addState.qtyTouched) document.getElementById('addQty').value = String(parsed.qty);
      if (!addState.unitTouched) document.getElementById('addUnit').value = parsed.unit;
      el.value = parsed.name;
      shown = parsed.name;
      splitHint.hidden = false;
      splitHint.textContent = '‘' + parsed.name + '’ ' + parsed.qty + parsed.unit + '로 나눠 담았어요 · 수량·단위는 직접 고칠 수 있어요.';
    } else splitHint.hidden = true;
    var db = resolveIng(shown);
    addState.db = db;
    if (db && !addState.placeTouched) { addState.place = db.place; updateAddPlaceUI(); }
    if (!addState.catTouched) {
      addState.cat = db ? groupOf({ dbKey: db.key }) : (guessIsFood(shown, null) ? 'etc' : 'nonfood');
      updateAddCat();
    }
    refreshAddHint();
    recalcAddExpiry();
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
    addState.manualExpiry = false;
    var name = document.getElementById('addName');
    name.value = ''; name.classList.remove('err');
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
    ['rvName', 'rvQty', 'rvUnit', 'rvExpiry', 'rvPrice'].forEach(function (id) { document.getElementById(id).value = ''; });
    document.getElementById('rvHint').className = 'hint';
    document.getElementById('rvHint').textContent = '사진에서 읽지 못한 값은 비워 두세요. 비워 두면 미등록으로 저장돼요.';
    document.getElementById('photoExternal').hidden = !EXTERNAL_WEB;
    resetPhotoFiles();
    updateAddPlaceUI();
    updateAddCat();
    updateAddDday();
    setAddModeUI();
  }
  function openAddSheet() {
    resetAddForm();
    openSheet('addScrim');
    setTimeout(function () { try { document.getElementById('addName').focus({ preventScroll: true }); } catch (e) {} }, 240);
  }
  function openEditSheet(id) {
    var it = findItem(id);
    if (!it) return;
    resetAddForm();
    addState.mode = 'edit';
    addState.editId = id;
    addState.db = entOf(it);
    addState.place = PLACE[it.place] ? it.place : 'fridge';
    addState.cat = isFoodOf(it) ? categoryOf(it) : 'nonfood';
    addState.qtyTouched = addState.unitTouched = addState.placeTouched = addState.catTouched = true;
    addState.manualExpiry = true;
    document.getElementById('addName').value = it.name || '';
    document.getElementById('addQty').value = String(itemQty(it));
    document.getElementById('addUnit').value = itemUnit(it);
    document.getElementById('addBought').value = it.boughtAt || TODAY_ISO;
    document.getElementById('addExpiry').value = parseISO(it.expiresAt) ? it.expiresAt : '';
    var priceNum = Number(it.price);
    document.getElementById('addPrice').value = (Number(it.price) > 0) ? priceNum.toLocaleString('ko-KR') : '';
    document.getElementById('addMemo').value = it.memo || '';
    document.getElementById('panelMore').hidden = false;
    document.getElementById('moreToggle').setAttribute('aria-expanded', 'true');
    updateAddPlaceUI(); updateAddCat(); refreshAddHint(); updateEstRow(); updateAddDday(); updateDateWarn();
    setAddModeUI();
    openSheet('addScrim');
  }
  function readQtyInput() {
    var n = Number(document.getElementById('addQty').value);
    return (isFinite(n) && n > 0) ? Math.round(n * 100) / 100 : 1;
  }
  function submitAdd() {
    var nameEl = document.getElementById('addName');
    var rawName = nameEl.value.trim();
    if (!rawName) { nameEl.classList.add('err'); toast('재료명을 입력해 주세요'); return; }
    var parsed = splitName(rawName);
    var name = parsed ? parsed.name : rawName;
    var db = addState.db || resolveIng(name);
    var bought = document.getElementById('addBought').value || TODAY_ISO;
    if (!parseISO(bought)) bought = TODAY_ISO;
    var expEl = document.getElementById('addExpiry');
    var exp = expEl.value && parseISO(expEl.value) ? expEl.value : '';
    var price = parsePrice(document.getElementById('addPrice').value);
    var qty = parsed && !addState.qtyTouched && document.getElementById('addQty').value === String(parsed.qty) ? parsed.qty : readQtyInput();
    var unit = sanitizeUnit(parsed && !addState.unitTouched && document.getElementById('addUnit').value === parsed.unit ? parsed.unit : document.getElementById('addUnit').value);
    var catVal = addCatValue();
    var isNonFood = catVal === 'nonfood';
    var category = isNonFood ? 'etc' : (CATS.indexOf(catVal) >= 0 ? catVal : 'etc');
    var memo = document.getElementById('addMemo').value.trim().slice(0, 60);
    var est = estExpiryOf(name, db, addState.place, bought);
    if (addState.mode === 'edit' && addState.editId) {
      var cur = findItem(addState.editId);
      if (!cur) return;
      cur.name = name;
      cur.dbKey = db ? db.key : null;
      cur.ingredientName = db ? db.key : (cur.ingredientName || null);
      cur.category = category;
      cur.isFood = !isNonFood;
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
      toast('‘' + name + '’ 수정했어요');
      return;
    }
    var it = {
      id: newId('it'), name: name, dbKey: db ? db.key : null, ingredientName: db ? db.key : null,
      category: category, isFood: !isNonFood, place: addState.place,
      boughtAt: bought, expiresAt: exp, estimatedExpiresAt: est, price: price,
      initialQty: qty, qty: qty, remainingQty: qty, unit: unit,
      status: 'active', memo: memo, origin: 'user', createdAt: Date.now(), updatedAt: Date.now()
    };
    saveItem(it);
    closeSheet('addScrim');
    state.place = 'all'; state.exp = 'own'; state.group = 'all'; state.q = '';
    persist(); state.selection.delete(it.id);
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
    try { document.getElementById('photoFile').value = ''; } catch (e) {}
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
    if (!rawName) { nameEl.classList.add('err'); toast('제품명을 확인해 주세요'); return; }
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
      id: newId('it'), name: name, dbKey: db ? db.key : null, ingredientName: db ? db.key : null,
      category: isFood ? groupOf({ dbKey: db ? db.key : null }) : 'etc', isFood: isFood,
      place: place, boughtAt: TODAY_ISO, expiresAt: exp,
      estimatedExpiresAt: estExpiryOf(name, db, place, TODAY_ISO),
      price: price, initialQty: qty, qty: qty, remainingQty: qty, unit: unit,
      status: 'active', memo: '', origin: 'user', createdAt: Date.now(), updatedAt: Date.now()
    };
    saveItem(it);
    LS.del(PHOTO_DRAFT_KEY);
    closeSheet('addScrim');
    resetAddForm();
    state.place = 'all'; state.exp = 'own'; state.group = 'all'; state.q = '';
    persist(); switchTab('fridge'); renderAll();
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
    addState.manualExpiry = !!document.getElementById('addExpiry').value;
    if (vals.price) document.getElementById('addPrice').value = vals.price;
    addState.qtyTouched = !!vals.qty;
    addState.unitTouched = !!vals.unit;
    onAddNameInput();
  }
  function showExternalNotice() {
    setAddMode2('photo');
    var el = document.getElementById('photoExternal');
    if (el) {
      el.hidden = false;
      el.classList.add('is-flash');
      setTimeout(function () { el.classList.remove('is-flash'); }, 900);
    }
  }

  /* ───────── 필터 시트 ───────── */
  function expOptsHTML() {
    return '<button class="opt-btn' + (state.exp === 'none' ? ' on' : '') + '" type="button" data-exp="none" aria-pressed="' + (state.exp === 'none' ? 'true' : 'false') + '">기한 미등록만 보기</button>';
  }
  function buildFilterOptions() {
    document.getElementById('catOpts').innerHTML = GROUPS.map(function (g) {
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
    document.getElementById('expOpts').innerHTML = expOptsHTML();
  }

  /* ───────── 재료명 분리 ───────── */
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

  /* ───────── 전체 렌더 ───────── */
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
    Array.from(state.selection).forEach(function (id) { if (!activeIds[id]) state.selection.delete(id); });
    Array.from(state.shopSel).forEach(function (id) { if (!findCart(id)) state.shopSel.delete(id); });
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
    if (!document.getElementById('statsScrim').hidden) renderStats();
    if (!document.getElementById('recipeScrim').hidden) renderRecipe();
  }

  /* ───────── 이벤트 ───────── */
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
    document.getElementById('searchClear').addEventListener('click', function () { setSearch(''); try { search.focus(); } catch (e) {} });
    document.getElementById('activeFilters').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-clear]') : null;
      if (!b) return;
      var k = b.getAttribute('data-clear');
      if (k === 'exp') setExp('own');
      else if (k === 'group') setGroup('all');
      else resetFilters();
    });
    document.getElementById('filterBtn').addEventListener('click', function () { buildFilterOptions(); syncFilterOptions(); openSheet('filterScrim'); });
    document.getElementById('catOpts').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.opt-btn') : null;
      if (!b) return;
      setGroup(b.getAttribute('data-group')); syncFilterOptions();
    });
    document.getElementById('expOpts').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.opt-btn') : null;
      if (!b) return;
      setExp(state.exp === 'none' ? 'own' : 'none'); syncFilterOptions();
    });
    document.getElementById('filterReset').addEventListener('click', function () { resetFilters(); syncFilterOptions(); });

    document.getElementById('bulkBtn').addEventListener('click', function () { setBulk(!state.bulk); });
    document.getElementById('bulkAll').addEventListener('click', function () {
      getFridgeList().forEach(function (it) { state.selection.add(it.id); });
      renderFridge(); renderBars();
    });
    document.getElementById('bulkClear').addEventListener('click', function () { state.selection.clear(); renderFridge(); renderBars(); });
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
    document.getElementById('statsBtn').addEventListener('click', openStats);
    document.getElementById('histTabs').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.seg-tab') : null;
      if (!b) return;
      state.hist = b.getAttribute('data-hist'); renderHistory();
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
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeOpenSheets(); });

    /* 추가 모달 */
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
      updateEstRow(); recalcAddExpiry(); updateDateWarn();
    });
    document.getElementById('addExpiry').addEventListener('change', function () {
      addState.manualExpiry = !!this.value;
      updateAddDday(); updateDateWarn();
    });
    document.getElementById('estFill').addEventListener('click', function () {
      var name = document.getElementById('addName').value.trim();
      if (!name) return;
      var ent = addState.db || resolveIng(name);
      var bought = document.getElementById('addBought').value || TODAY_ISO;
      document.getElementById('addExpiry').value = estExpiryOf(name, ent, addState.place, bought);
      addState.manualExpiry = true;
      updateAddDday(); updateDateWarn();
    });
    ['addPrice'].forEach(function (id) {
      var el = document.getElementById(id);
      var fmt = function () { var n = parsePrice(el.value); el.value = n ? n.toLocaleString('ko-KR') : ''; };
      el.addEventListener('change', fmt); el.addEventListener('blur', fmt);
    });
    document.getElementById('addPlace').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-place]') : null;
      if (!b) return;
      addState.place = b.getAttribute('data-place');
      addState.placeTouched = true;
      updateAddPlaceUI(); recalcAddExpiry(); updateEstRow(); updateAddDday();
    });
    document.getElementById('addCat').addEventListener('change', function () {
      addState.cat = this.value; addState.catTouched = true; updateAddCat();
    });
    document.getElementById('addSubmit').addEventListener('click', submitAdd);
    document.getElementById('photoFile').addEventListener('change', onPhotoPick);
    document.getElementById('photoSubmit').addEventListener('click', submitPhoto);
    document.getElementById('photoToManual').addEventListener('click', photoToManual);
    var extBtn = document.getElementById('photoExternalManual');
    if (extBtn) extBtn.addEventListener('click', function () { setAddMode2('manual'); });

    /* 일부 사용 · 보관 위치 */
    document.getElementById('useMinus').addEventListener('click', function () {
      var inp = document.getElementById('useQty'); inp.value = String(Math.max(1, Math.round(Number(inp.value) - 1))); updateUseHint();
    });
    document.getElementById('usePlus').addEventListener('click', function () {
      var it = findItem(useStateId); var qty = it ? itemQty(it) : 1;
      var inp = document.getElementById('useQty'); inp.value = String(Math.min(qty, Math.round(Number(inp.value) + 1))); updateUseHint();
    });
    document.getElementById('useQty').addEventListener('input', updateUseHint);
    document.getElementById('useQty').addEventListener('blur', function () { this.value = String(useAmount()); updateUseHint(); });
    document.getElementById('useSubmit').addEventListener('click', submitUse);
    document.getElementById('placePick').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.place-opt') : null;
      if (!b) return;
      placeState.place = b.getAttribute('data-place'); updatePlaceUI();
    });
    document.getElementById('placeSubmit').addEventListener('click', submitPlace);

    /* 레시피 */
    document.getElementById('noticeExpired').addEventListener('click', function () {
      state.place = 'all'; state.group = 'all'; state.q = ''; state.exp = 'over'; persist();
      switchTab('fridge'); renderAll();
    });
    document.getElementById('noticeSoon').addEventListener('click', function () {
      state.place = 'all'; state.group = 'all'; state.q = ''; state.exp = 'soon'; persist();
      switchTab('fridge'); renderAll();
    });
    document.getElementById('refreshRec').addEventListener('click', refreshRecs);
    document.getElementById('moreRec').addEventListener('click', moreRecs);
    document.getElementById('recFilters').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.rf') : null;
      if (!b) return;
      state.recFilter = b.getAttribute('data-filter');
      state.recLimit = REC_PAGE;
      persist();
      Array.prototype.forEach.call(document.querySelectorAll('#recFilters .rf'), function (x) {
        var on = x === b;
        x.classList.toggle('on', on);
        x.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      renderRec();
    });
    document.getElementById('recList').addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-act="recipe"]') : null;
      if (t) openRecipe(t.getAttribute('data-rid'));
    });
    document.getElementById('pickList').addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-act="recipe"]') : null;
      if (t) openRecipe(t.getAttribute('data-rid'));
    });
    document.getElementById('recipeScrim').addEventListener('click', function (e) {
      var dec = e.target.closest ? e.target.closest('[data-act="serv-dec"]') : null;
      var inc = e.target.closest ? e.target.closest('[data-act="serv-inc"]') : null;
      if (dec || inc) {
        var r = RECIPE_BY_ID[state.recipeId];
        if (!r) return;
        state.recipeServings = Math.max(1, Math.min(10, state.recipeServings + (inc ? 1 : -1)));
        renderRecipe();
      }
    });
    document.getElementById('recipeCook').addEventListener('click', openCook);
    document.getElementById('recipeCart').addEventListener('click', addMissingToCart);
    document.getElementById('cookRows').addEventListener('change', function (e) {
      var rowEl = e.target.closest ? e.target.closest('.cook-row') : null;
      if (!rowEl) return;
      var i = Number(rowEl.getAttribute('data-idx'));
      var row = state.cook.rows[i];
      if (!row) return;
      if (e.target.classList.contains('cook-inc')) row.include = e.target.checked;
      else if (e.target.classList.contains('cook-anyway-cb')) row.usedAnyway = e.target.checked;
      else if (e.target.classList.contains('cook-sel')) {
        row.selectedId = e.target.value;
        var lot = null;
        for (var k = 0; k < state.cook.subs.length; k++) if (state.cook.subs[k].id === row.selectedId) lot = state.cook.subs[k];
        if (lot) {
          var f = unitFactor(itemUnit(lot), row.unit);
          row.comparable = f !== null;
          row.qty = f !== null ? round1(Math.min(row.need, itemQty(lot) * f)) : 0;
        }
        renderCook();
        return;
      }
      renderCook();
    });
    document.getElementById('cookRows').addEventListener('input', function (e) {
      if (!e.target.classList.contains('cook-q')) return;
      var rowEl = e.target.closest('.cook-row');
      var i = Number(rowEl.getAttribute('data-idx'));
      var row = state.cook.rows[i];
      if (!row) return;
      row.qty = Math.max(0, Number(e.target.value) || 0);
      updateCookHint();
    });
    document.getElementById('cookSubmit').addEventListener('click', submitCook);

    /* 장보기 */
    document.getElementById('addCartBtn').addEventListener('click', openCartSheet);
    document.getElementById('cartEmptyAdd').addEventListener('click', openCartSheet);
    document.getElementById('cartSubmit').addEventListener('click', submitCart);
    document.getElementById('cartList').addEventListener('change', function (e) {
      if (e.target.classList.contains('cart-cb')) { onCartChange(e); return; }
      if (e.target.classList.contains('cart-pick-cb')) {
        var id = e.target.getAttribute('data-id');
        if (e.target.checked) state.shopSel.add(id); else state.shopSel.delete(id);
        renderBars();
      }
    });
    document.getElementById('cartList').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!b) return;
      var id = b.getAttribute('data-id');
      var act = b.getAttribute('data-act');
      if (act === 'cart-edit') openCartEdit(id);
      else if (act === 'cart-del') deleteCart(id);
      else if (act === 'cart-reg') openRegister([id]);
    });
    document.getElementById('shopSum').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.sum-card') : null;
      if (b) setShopFilter(b.getAttribute('data-shop'));
    });
    document.getElementById('cartBulkBtn').addEventListener('click', function () {
      state.shopBulk = !state.shopBulk;
      if (!state.shopBulk) state.shopSel.clear();
      renderShop(); renderBars();
    });
    document.getElementById('cartBulkClear').addEventListener('click', function () { state.shopSel.clear(); renderShop(); renderBars(); });
    document.getElementById('cartBulkRegister').addEventListener('click', function () {
      var ids = Array.from(state.shopSel);
      if (!ids.length) { toast('등록할 항목을 선택해 주세요'); return; }
      openRegister(ids);
    });
    document.getElementById('ceSubmit').addEventListener('click', submitCartEdit);
    document.getElementById('ceDelete').addEventListener('click', function () {
      var id = state.cartEditId;
      closeSheet('cartEditScrim');
      if (id) deleteCart(id);
    });
    document.getElementById('regSubmit').addEventListener('click', submitRegister);
    document.getElementById('shopLink').addEventListener('click', saveOrderRequest);

    /* 통계 · 데이터 관리 */
    document.getElementById('statsTabs').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.seg-tab') : null;
      if (!b) return;
      state.statsPeriod = b.getAttribute('data-period');
      renderStats();
    });
    document.getElementById('exportBtn').addEventListener('click', exportData);
    document.getElementById('importBtn').addEventListener('click', function () { document.getElementById('importFile').click(); });
    document.getElementById('importFile').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (f) importData(f);
    });

    /* 선택 재료 레시피 */
    document.getElementById('pickClear').addEventListener('click', function () {
      LS.del('naengteol_selected_ingredients');
      state.pickLoading = false;
      renderRec();
      toast('선택한 재료 레시피를 지웠어요');
    });
    document.getElementById('pickAskLink').addEventListener('click', function (e) {
      if (EXTERNAL_WEB) { e.preventDefault(); toast('피클 앱 안에서만 동작해요'); }
    });

    /* 일반 data-act */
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
    });

    /* 외부 브라우저에서는 prompt: 링크 대신 안내 */
    document.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('a[href^="prompt:"]') : null;
      if (!a || !EXTERNAL_WEB) return;
      e.preventDefault();
      if (a.id === 'photoAutoLink') {
        showExternalNotice();
        toast('피클 앱 안에서만 사진 자동 인식이 동작해요');
      } else {
        toast('이 기능은 피클 앱 안에서만 동작해요');
      }
    }, true);

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      var now = kstToday();
      if (now !== TODAY_ISO) { TODAY_ISO = now; TODAY_YEAR = +now.slice(0, 4); renderAll(); }
    });
  }

  function startPickFlow() {
    switchTab('rec');
    renderRec();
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
    migrateUnits();
    buildDatalist();
    buildCategorySelect();
    bindEvents();
    buildFilterOptions();
    document.body.classList.toggle('external-web', EXTERNAL_WEB);
    renderAll();
    switchTab(state.tab, true);
    /* QA·디버그용 (화면에는 영향 없음) */
    window.__naengteol = { expiryState: expiryState, daysBetween: daysBetween, recipeCount: RECIPES.length };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
