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
  var TABS = ['fridge', 'rec', 'shop', 'settings'];
  var STATUS_USED = 'used';
  var STATUS_DISCARDED = 'discarded';
  var BACKUP_KEY = 'naengteol_backup_v1';
  var IMPORT_BACKUP_KEY = 'naengteol_backup_import';
  var MIGRATION_FLAG = 'naengteol_migrated_v2';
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
  function isFoodOf(it) { return it && (it.isFood === false || (it.origin === 'photo-ai' && it.isFood !== true)) ? false : true; }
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
    if (d <= (Number(prefs && prefs.soon) || 7)) return { status: 'soon', diff: d };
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
    var ent=entOf(it), ingredient=ent ? ent.key : '', name=String(it.name || '');
    if (/떡\s*갈비/.test(name)) return 'images/ing-tteokgalbi.jpg';
    if (/백\s*조기|보구치/.test(name)) return 'images/ing-white-croaker.jpg';
    if (/참\s*조기|^조기(?=\s|[0-9]|$)/.test(name)) return 'images/ing-croaker.jpg';
    if (/쇠고기|소고기|한우|우육/.test(name+' '+ingredient) && !/소시지|육포|분말|다시다|라면|과자|캔|카레|스프|수프|국밥/.test(name))
      return 'images/ing-beef.jpg';
    var exact={'두부':'tofu','계란':'egg','달걀':'egg','대파':'green','양파':'root','토마토':'veg','우유':'dairy','배추김치':'kimchi'};
    return Object.hasOwn(exact,ingredient) ? ART[exact[ingredient]] : 'images/ingredient-placeholder.svg';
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
  var useStateId = null, useAction = STATUS_USED;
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
    if (typeof o.isFood !== 'boolean' && o.origin !== 'photo-ai') it.isFood = guessIsFood(o.name, ent);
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
    clearTimeout(sheetTimers[id]);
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
    document.getElementById('summaryUnknown').textContent = '전체 보유 ' + c.own + '건 · 소비기한 미등록 ' + (c.own - c.over - c.soon - c.fresh) + '건';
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
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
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
    var info=expiryState(it), checked=state.selection.has(it.id);
    var bought=parseISO(it.boughtAt) ? '구매 '+fmtMD(it.boughtAt) : '';
    var actual=info.status === 'none' ? '기한 미등록' : info.status === 'invalid' ? '기한 확인 필요' : '기한 '+fmtMD(it.expiresAt);
    var dateBits=[bought,actual].filter(Boolean);
    if (info.status==='none' && prefs.showEst!==false && parseISO(it.estimatedExpiresAt)) dateBits.push('예상 ~'+fmtMD(it.estimatedExpiresAt));
    var category=isFoodOf(it) ? (GROUP_LABEL[categoryOf(it)] || '기타') : (it.origin==='photo-ai' && it.isFood===null ? '분류 미확인' : '비식재료');
    return '<article class="card'+(checked?' is-sel':'')+'" data-id="'+esc(it.id)+'" data-state="'+info.status+'">'
      + '<div class="swipe-bg" aria-hidden="true"><span class="swipe-used">사용 기록 →</span><span class="swipe-waste">← 폐기</span></div>'
      + '<div class="swipe-face inventory-card">'
      + '<div class="thumb" aria-hidden="true">'+photoTag(artOf(it),'thumb-img')+'</div>'
      + '<label class="ck"><input type="checkbox" class="pick-cb" data-id="'+esc(it.id)+'"'+(checked?' checked':'')+' aria-label="'+esc(it.name)+' 선택"><span class="ck-box">'+SVG_CHECK+'</span></label>'
      + '<h3 class="card-name" title="'+esc(it.name)+'">'+esc(it.name)+'</h3>'
      + '<button class="card-more" type="button" data-act="menu" data-id="'+esc(it.id)+'" aria-label="'+esc(it.name)+' 관리 메뉴" aria-haspopup="dialog">'+SVG_DOTS+'</button>'
      + '<p class="card-meta">'+esc(fmtQty(itemQty(it),itemUnit(it)))+'</p>'
      + '<div class="card-tags"><span class="tag tag-place" data-place="'+esc(it.place)+'">'+(PLACE[it.place] || PLACE.fridge)+'</span>'
      + '<span class="tag tag-cat">'+esc(category)+'</span></div>'
      + '<span class="tag tag-state '+expiryClass(it)+'">'+expiryLabel(it)+'</span>'
      + '<p class="card-dates">'+esc(dateBits.join(' · '))+'</p>'
      + (it.memo ? '<p class="card-memo">'+esc(it.memo)+'</p>' : '')
      + '</div></article>';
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
    document.getElementById('listCount').textContent = items.length + '개 조회';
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
      if (!(Number(it.qty) > 0)) {
        var last = Array.isArray(it.stockEvents) ? it.stockEvents.pop() : null;
        syncQty(it, last && Number(last.qty)>0 ? Number(last.qty) : 1);
      }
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
    var group=document.getElementById('menuPlaces');
    group.innerHTML=['fridge','freezer','room'].map(function(p){
      return '<button type="button" class="menu-place-option" data-act="menu-place-direct" data-to="'+p+'" aria-pressed="'+(it.place===p)+'">'+PLACE[p]+'</button>';
    }).join('');
    openSheet('menuScrim');
    var current=group.querySelector('[aria-pressed="true"]');
    if(current) current.focus({preventScroll:true});
  }

  /* ───────── 사용·폐기 수량 ───────── */
  function openUseSheet(id, kind) {
    var it = findItem(id);
    if (!it || it.status !== 'active') return;
    useStateId = id;
    useAction = kind === STATUS_DISCARDED ? STATUS_DISCARDED : STATUS_USED;
    var waste = useAction === STATUS_DISCARDED;
    document.getElementById('useTitle').textContent = waste ? '폐기 수량' : '사용 수량';
    document.getElementById('useSub').textContent = waste ? '폐기한 만큼만 입력해 주세요.' : '사용한 만큼 입력하거나 전량을 선택해 주세요.';
    var qty = itemQty(it);
    document.getElementById('useName').textContent = it.name + ' · 현재 ' + qty + itemUnit(it);
    var inp = document.getElementById('useQty');
    inp.value = Math.min(1,qty); inp.max = qty; inp.min = '0.01'; inp.step = '0.01';
    inp.setAttribute('aria-label', waste ? '폐기할 수량' : '사용한 수량');
    document.getElementById('useUnit').textContent = itemUnit(it);
    updateUseHint();
    openSheet('useScrim');
  }
  function useAmount() {
    var it = findItem(useStateId);
    var raw = Number(document.getElementById('useQty').value);
    var value = Math.round(raw * 100) / 100;
    return it && isFinite(value) && Math.abs(raw - value) < 0.000001 && value >= 0.01 && value <= itemQty(it) ? value : NaN;
  }
  function updateUseHint() {
    var it = findItem(useStateId);
    if (!it) return;
    var qty = itemQty(it);
    var use = useAmount();
    var left = Math.round((qty - use) * 100) / 100;
    var hint = document.getElementById('useHint');
    var submit = document.getElementById('useSubmit');
    var waste = useAction === STATUS_DISCARDED;
    hint.textContent = !isFinite(use) ? '보유량 이내로 소수 둘째 자리까지 입력해 주세요.' :
      (left <= 0 ? (waste ? '전부 폐기로 기록돼요.' : '사용 완료로 기록돼요.') :
      (waste ? '폐기 후 ' : '사용 후 ') + left + itemUnit(it) + '가 남아요.');
    if (!waste && urgencyOf(it) === 'over') hint.textContent += ' 소비기한이 지난 재료예요. 섭취를 권장하지 않아요.';
    hint.className = 'hint' + (!isFinite(use) || urgencyOf(it) === 'over' ? ' warn' : '');
    submit.textContent = waste ? '폐기 확인' : (left === 0 ? '전부 사용 기록' : '일부 사용 기록');
    submit.disabled = !isFinite(use);
    document.getElementById('useMinus').disabled = !isFinite(use) || use <= 0.01;
    document.getElementById('usePlus').disabled = use >= qty;
    document.getElementById('useAll').disabled = use === qty;
  }
  function submitUse() {
    var it = findItem(useStateId);
    if (!it || it.status !== 'active') return;
    var qty = itemQty(it);
    var use = useAmount();
    if (!(use > 0) || use > qty) { toast('보유 수량보다 많이 사용할 수 없어요'); return; }
    var waste = useAction === STATUS_DISCARDED;
    if (waste && !confirm('‘' + it.name + '’ ' + use + itemUnit(it) + '를 폐기로 기록할까요?')) return;
    var left = Math.round((qty - use) * 100) / 100;
    recordStock(it, waste ? STATUS_DISCARDED : STATUS_USED, use, left);
    closeSheet('useScrim'); renderAll();
    toast(left > 0 ? '처리했어요 · ' + left + itemUnit(it) + ' 남았어요' : (waste ? '폐기로 기록했어요' : '사용 완료로 기록했어요'));

  }

  function recordStock(it, kind, amount, left) {
    var events = Array.isArray(it.stockEvents) ? it.stockEvents : [];
    events.push({ id:newId('stock'), kind:kind, qty:amount, unit:itemUnit(it), at:Date.now(),
      loss:kind === STATUS_DISCARDED && Number(it.price)>0 && Number(it.initialQty)>0 ? Math.round(Number(it.price)*amount/Number(it.initialQty)) : null });
    it.stockEvents = events.slice(-60);
    syncQty(it,left); it.updatedAt=Date.now();
    if (left <= 0) { it.status=kind; it.resolvedAt=new Date().toISOString(); state.selection.delete(it.id); }
    saveItem(it);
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
      if (!isFoodOf(it) || it.status === 'deleted') return;
      var newEvents = Array.isArray(it.stockEvents) ? it.stockEvents : [];
      newEvents.forEach(function (ev) {
        if (ev.at < b.start || ev.at >= b.end || ev.kind !== STATUS_DISCARDED) return;
        if (ev.loss !== null && Number.isFinite(ev.loss)) { loss += ev.loss; lossPriced++; } else lossUnpriced++;
      });
      if (isResolved(it)) {
        var t = Date.parse(it.resolvedAt || '');
        if (!isNaN(t) && t >= b.start && t < b.end) {
          if (it.status === STATUS_USED) used++;
          else {
            discarded++;
            if (!newEvents.some(function (ev) { return ev.kind === STATUS_DISCARDED && Math.abs(ev.at-t) < 5000; })) {
              if (Number(it.price) > 0) { loss += Number(it.price); lossPriced++; } else lossUnpriced++;
            }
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
    if (photo) checkPhotoApi();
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
    addState.qtyTouched = addState.unitTouched = addState.placeTouched = true;
    addState.catTouched = it.origin !== 'photo-ai';
    addState.manualExpiry = true;
    document.getElementById('addName').value = it.name || '';
    document.getElementById('addQty').value = String(itemQty(it));
    document.getElementById('addUnit').value = itemUnit(it);
    document.getElementById('addBought').value = (it.origin === 'photo-ai' ? it.boughtAt || '' : it.boughtAt || TODAY_ISO);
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
    var editingPhoto = addState.mode === 'edit' && findItem(addState.editId)?.origin === 'photo-ai';
    var bought = document.getElementById('addBought').value;
    if (!parseISO(bought)) bought = editingPhoto ? '' : TODAY_ISO;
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
      cur.isFood = editingPhoto && cur.isFood === null && !addState.catTouched ? null : !isNonFood;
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

  /* Photo batches stay in memory until confirmed. No AI response means no draft. */
  var photo = { files: [], token: '', ready: false, busy: false, version: 0, checked: false };
  var photoLabels = {
    name:'제품명', brand:'브랜드', ingredient:'일반 식재료명', quantity:'수량', unit:'단위', package_size:'개별 중량·용량', pack_count:'포장 수량',
    expires:'실제 소비기한', manufactured:'제조일자', category:'카테고리', suggested_place:'보관 위치 (AI 추천)', price:'구매 가격 (원)', purchased:'구매일', food_type:'식재료 여부'
  };
  function photoEl(id) { return document.getElementById(id); }
  function photoEndpoint() {
    var declared = document.querySelector('meta[name="analysis-api"]').content.trim();
    if (!declared && (!/^https?:$/.test(location.protocol) || /(^|\.)github\.io$/.test(location.hostname))) return null;
    var endpoint;
    try { endpoint = new URL(declared || '/api/analyze', location.href); } catch (e) { return null; }
    if (endpoint.protocol !== 'https:' && !(endpoint.origin === location.origin && /^(localhost|127\.0\.0\.1)$/.test(endpoint.hostname))) return null;
    return endpoint.href;
  }
  function photoControls() {
    ['photoFile','photoCamera','photoExtra'].forEach(function (id) { photoEl(id).disabled = !photo.ready || photo.busy; });
    photoEl('photoExtraLabel').hidden = !photo.files.length;
    photoEl('photoSubmit').disabled = photo.busy || !photoEl('photoResults').querySelector('.photo-item');
  }
  function resetPhotoFiles() {
    photo.version++; photo.files = []; photo.busy = false;
    if (photo.controller) photo.controller.abort();
    photoEl('photoResults').replaceChildren();
    photoEl('photoCount').textContent = '';
    ['photoFile','photoCamera','photoExtra'].forEach(function (id) { photoEl(id).value = ''; });
    photoControls();
  }
  function photoHeaders(base) { return Object.assign({}, base, photo.token ? { Authorization: 'Bearer ' + photo.token } : {}); }
  async function checkPhotoApi(retry) {
    var url = photoEndpoint();
    if (!url) { photo.ready = false; photoEl('photoCount').textContent = '아직 이 배포에 사진 분석 서버가 연결되지 않았어요. 직접 등록은 사용할 수 있어요.'; photoControls(); return; }
    if (!retry && photo.ready) { photoEl('photoCount').textContent = photo.files.length ? photoEl('photoCount').textContent : '사진을 선택해 주세요.'; return; }
    if (photo.checking) return;
    photo.checking = true;
    try {
      var response = await fetch(url, { headers:photoHeaders(), cache:'no-store', redirect:'error', signal:AbortSignal.timeout(6000) });
      var result = await response.json();
      photoEl('photoAuth').hidden = !result.requiresToken;
      photo.ready = response.ok && result.configured === true && result.authorized !== false;
      photoEl('photoCount').textContent = photo.ready ? '사진을 선택해 주세요.' : result.requiresToken && result.configured ? '분석 서버에 연결하려면 접근 토큰이 필요해요.' : '서버에 AI 모델 키가 설정되면 사진을 분석할 수 있어요.';
    } catch (e) {
      photo.ready = false; photoEl('photoCount').textContent = '사진 분석 서버에 연결할 수 없어요.';
    } finally { photoControls(); photo.checking = false; }
  }
  function readPhoto(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('사진 파일을 읽을 수 없어요.')); };
      reader.readAsDataURL(file);
    });
  }
  async function analyzePhotoFiles(files, extra) {
    if (!photo.ready || photo.busy) return;
    var candidate = extra ? photo.files.concat(files) : files;
    if (candidate.length > 6 || candidate.reduce(function (n,f) { return n + f.size; },0) > 10*1024*1024 ||
        candidate.some(function (f) { return f.size > 4*1024*1024 || !/^image\/(jpeg|png|webp)$/.test(f.type); })) {
      photoEl('photoCount').textContent = 'JPEG·PNG·WebP 사진만 선택해 주세요. 최대 6장, 장당 4MB, 전체 10MB예요.'; return;
    }
    if (photoEl('photoResults').querySelector('.photo-item') &&
        !confirm('새로 분석하면 편집한 인식 결과를 바꿔요. 계속할까요?')) return;
    var run = ++photo.version;
    photo.controller = new AbortController(); photo.busy = true; photoControls();
    photoEl('photoCount').textContent = candidate.length + '장 분석 중…';
    var timer = setTimeout(function () { if (run === photo.version) photo.controller.abort(); }, 48000);
    try {
      var images = await Promise.all(candidate.map(readPhoto));
      if (run !== photo.version) return;
      var response = await fetch(photoEndpoint(), {method:'POST', headers:photoHeaders({'Content-Type':'application/json'}), cache:'no-store', redirect:'error', body:JSON.stringify({images:images}), signal:photo.controller.signal});
      var result = await response.json();
      if (run !== photo.version) return;
      if (!response.ok || !Array.isArray(result.products)) throw new Error(result.error || '사진 분석에 실패했어요.');
      if (result.products.length) {
        photo.files = candidate;
        renderPhotoResults(result.products.slice(0,30));
        photoEl('photoCount').textContent = result.products.length + '개 제품을 찾았어요. 표시된 정보를 확인해 주세요.';
      } else {
        photo.files = photo.files.length ? photo.files : candidate;
        photoEl('photoCount').textContent = '읽을 수 있는 제품이 없어요. 포장 정면이나 소비기한을 더 가까이 찍어 주세요.';
      }
    } catch (err) {
      if (run === photo.version) photoEl('photoCount').textContent = err.name === 'AbortError' ? '분석 시간이 초과됐어요. 사진 수를 줄여 다시 시도해 주세요.' : (err.message || '사진 분석에 실패했어요.');
    } finally { clearTimeout(timer); if (run === photo.version) { photo.busy = false; photoControls(); } }
  }
  function renderPhotoResults(rows) {
    photoEl('photoResults').innerHTML = rows.map(function (r, i) {
      var review = Array.isArray(r.review) ? r.review : [];
      return '<fieldset class="photo-item"><legend>제품 ' + (i+1) + '</legend><label class="photo-select"><input type="checkbox" checked data-photo-select> 등록 대상</label>' +
        (review.length ? '<p class="hint warn">확인 필요: ' + esc(review.join(' · ')) + '</p>' : '') +
        '<div class="photo-fields">' + Object.keys(photoLabels).map(function (k) {
          var value = r[k] == null ? '' : String(r[k]);
          var options = k === 'suggested_place' ? ['냉장','냉동','실온'] : k === 'food_type' ? ['식재료','비식재료'] : null;
          var type = ['expires','manufactured','purchased'].includes(k) ? 'date' : ['quantity','pack_count','price'].includes(k) ? 'number' : 'text';
          var attr = ' class="input" data-photo-field="' + k + '"';
          var control = options ? '<select' + attr + '><option value="">확인 필요</option>' +
              options.map(function (option) { return '<option' + (value === option ? ' selected' : '') + '>' + option + '</option>'; }).join('') + '</select>' :
            '<input' + attr + ' type="' + type + '" step="' + (k === 'quantity' ? 'any' : '1') + '" min="0" maxlength="180" value="' + esc(value) + '">';
          return '<label>' + photoLabels[k] + control + '</label>';
        }).join('') + '</div></fieldset>';
    }).join('');
  }
  function photoItem(values) {
    var name = values.name, quantity = Number(values.quantity), place = Object.keys(PLACE).find(function (p) { return PLACE[p] === values.suggested_place; });
    if (!name || name.length > 180 || !(quantity >= 0.01 && quantity <= 100000) || Math.abs(Math.round(quantity*100)-quantity*100)>1e-7 || !values.unit || !place) throw Error('제품명·수량·단위·보관 위치를 확인해 주세요.');
    var bought = values.purchased || '', expires = values.expires || '', manufactured = values.manufactured || '';
    if ([bought,expires,manufactured].some(function (v) { return v && !parseISO(v); })) throw Error('날짜를 확인해 주세요.');
    if (expires && ((bought && expires < bought) || (manufactured && expires < manufactured))) throw Error('소비기한이 제조일 또는 구매일보다 빠른 제품이 있어요.');
    var pack = values.pack_count ? Number(values.pack_count) : null;
    if (pack !== null && (!Number.isSafeInteger(pack) || pack < 1)) throw Error('포장 수량에는 양의 정수를 넣어 주세요.');
    var price = values.price ? Number(values.price) : null;
    if (price !== null && (!Number.isSafeInteger(price) || price < 0 || price > 100000000)) throw Error('구매 가격을 확인해 주세요.');
    var db = resolveIng(values.ingredient || name);
    var cat = Object.keys(GROUP_LABEL).find(function (k) { return CATS.includes(k) && (k === values.category || GROUP_LABEL[k] === values.category); });
    var isFood = values.food_type ? values.food_type === '식재료' : null;
    return {id:newId('it'), name:name, dbKey:db ? db.key : null, ingredientName:db ? db.key : (values.ingredient || null),
      brand:values.brand || '', generalIngredient:values.ingredient || '', packageSize:values.package_size || '', packCount:pack,
      manufacturedAt:manufactured, photoCategory:values.category || '', foodType:values.food_type || '',
      category:isFood === false ? 'nonfood' : (cat || (db ? groupOf({dbKey:db.key}) : 'etc')), isFood:isFood, place:place, boughtAt:bought, expiresAt:expires,
      estimatedExpiresAt:bought && isFood === true ? estExpiryOf(name, db, place, bought) : '', price:price,
      initialQty:quantity, qty:quantity, remainingQty:quantity, unit:values.unit.slice(0,20), status:'active', memo:'', origin:'photo-ai', createdAt:Date.now(), updatedAt:Date.now()};
  }
  function submitPhotoBatch() {
    if (photo.busy) return;
    var selected = Array.from(photoEl('photoResults').querySelectorAll('.photo-item')).filter(function (el) { return el.querySelector('[data-photo-select]').checked; });
    if (!selected.length) { toast('등록할 제품을 선택해 주세요.'); return; }
    var items;
    try { items = selected.map(function (el) {
      var values = {};
      el.querySelectorAll('[data-photo-field]').forEach(function (f) { values[f.dataset.photoField] = f.value.trim(); });
      return photoItem(values);
    }); } catch (e) { toast(e.message); return; }
    function like(a,b) { return a.name.toLocaleLowerCase('ko-KR') === b.name.toLocaleLowerCase('ko-KR') && a.expiresAt === b.expiresAt && a.place === b.place; }
    if (items.some(function (it,i) { return state.items.some(function (r) { return r.status === 'active' && like(r,it); }) || items.slice(0,i).some(function (r) { return like(r,it); }); }) &&
        !confirm('중복일 수 있는 제품이 있어요. 별도 구매 재고로 등록할까요?')) return;
    var saved = [];
    for (var i=0; i<items.length; i++) {
      var it = items[i];
      if (!LS.set('naengteol_item:' + it.id, JSON.stringify(it))) {
        saved.forEach(function (id) { LS.del('naengteol_item:' + id); });
        renderAll(); toast('저장 공간을 확인해 주세요. 이번 등록을 취소했어요.'); return;
      }
      saved.push(it.id);
    }
    closeSheet('addScrim'); resetAddForm(); state.place='all'; state.exp='own'; state.group='all'; state.q='';
    persist(); switchTab('fridge'); renderAll(); toast(items.length + '개 제품을 냉장고에 등록했어요.');
  }

  /* Separate Settings tab. Account and vendor settings do not pretend to be connected. */
  var settingsPage = '', installEvent = null, prefs = {};
  var settingsGroups = [
    ['계정 및 보안',['프로필 및 계정 정보','로그인 및 보안']],
    ['연동 및 자동화',['외부 서비스 연동','자동 동기화 설정','동기화 실행 내역','알림 설정']],
    ['재고 및 식비 관리',['냉장고 이용 통계','구매 및 식비 통계','사용·폐기 내역','재고 변경 및 복구 이력']],
    ['사용자 환경 설정',['소비기한 관리','카테고리 관리','수량 및 단위 관리','화면 및 테마']],
    ['앱 및 데이터 관리',['데이터 동기화 상태','데이터 백업 및 복원','데이터 가져오기 및 내보내기','앱 설치 및 업데이트','앱 정보']],
    ['기타',['개인정보 처리방침','서비스 이용약관','로그아웃','계정 및 데이터 삭제']]
  ];
  var vendors = ['쿠팡','쿠팡 로켓프레시','이마트','이마트 트레이더스','SSG.COM'];
  function applyPrefs() {
    try { prefs = JSON.parse(LS.get('naengteol_prefs', '{}')) || {}; } catch (e) { prefs = {}; }
    if (!prefs || typeof prefs !== 'object') prefs = {};
    document.documentElement.dataset.theme = ['light','dark'].includes(prefs.theme) ? prefs.theme : 'system';
  }
  function setPref(key,value) {
    var next = Object.assign({},prefs); next[key] = value;
    if (!LS.set('naengteol_prefs',JSON.stringify(next))) { toast('설정을 저장하지 못했어요.'); return; }
    applyPrefs(); renderAll(); renderSettings();
  }
  function settingButton(title, value, key) {
    return '<button class="setting-row" type="button" ' + (key || 'data-setting') + '="' + esc(value) + '">' + esc(title) + '<span aria-hidden="true">›</span></button>';
  }
  function settingsDetail(p) {
    if (p === '프로필 및 계정 정보') return '<p>서버 계정 없이 이 브라우저에 저장 중이에요. 아래 이름은 이 브라우저에서만 표시돼요.</p><label for="prefsName">표시 이름</label><input class="input" id="prefsName" maxlength="40" value="' + esc(prefs.name || '') + '"><button class="btn btn-soft" type="button" data-setting-action="save-name">저장</button>';
    if (p === '외부 서비스 연동') return '<p>구매처 계정은 연결되어 있지 않아요.</p><div class="setting-group">' + vendors.map(function (v) { return settingButton(v + ' · 연동 미지원',v); }).join('') + '</div>';
    if (vendors.includes(p)) return '<p>자동 연동 미지원 · 연결 계정 없음</p><p>마지막·다음 동기화, 가져온 내역: 해당 없음</p><p>구매 목록을 직접 추가할 수 있어요.</p>' + settingButton('장보기 열기','shop','data-setting-action');
    if (p === '냉장고 이용 통계' || p === '구매 및 식비 통계') return '<p>이 기기에 저장된 실제 재고와 구매 기록을 집계해요.</p>' + settingButton('통계 열기','stats','data-setting-action');
    if (p === '사용·폐기 내역') {
      var events = state.items.flatMap(function (it) { return (it.stockEvents || []).map(function (ev) { return {item:it,event:ev}; }); })
        .sort(function (a,b) { return b.event.at-a.event.at; }).slice(0,80);
      return settingButton('전체 처리 내역 및 복구','history','data-setting-action') +
        '<ul class="setting-history">' + (events.map(function (r) { var ev=r.event, it=r.item; return '<li>' + esc(it.name + ' · ' +
        (ev.kind === STATUS_DISCARDED ? '폐기' : '사용') + ' ' + ev.qty + ev.unit + ' · ' + fmtMD(isoFromTs(ev.at)) +
        (ev.loss == null ? '' : ' · 손실 ' + fmtPrice(ev.loss))) + ' <button type="button" class="btn btn-soft" data-restore-stock="' + esc(ev.id) + '" data-stock-id="' + esc(it.id) + '">되돌리기</button></li>'; }).join('') || '<li>아직 새 처리 기록이 없어요.</li>') + '</ul>';
    }
    if (p === '재고 변경 및 복구 이력') return (state.items.flatMap(function (it) {
      var entries = Array.isArray(it.placeHistory) ? it.placeHistory.slice(-5).reverse().map(function (change) {
        return '<li>' + esc(it.name + ' · ' + (PLACE[change.from] || '?') + ' → ' + (PLACE[change.to] || '?') + ' · ' + fmtMD(isoFromTs(change.at))) + '</li>';
      }) : [];
      if (it.status === 'deleted') entries.unshift('<li>' + esc(it.name) + ' · 삭제 <button type="button" class="btn btn-soft" data-restore-item="' + esc(it.id) + '">복구</button></li>');
      return entries;
    }).join('') || '<li>아직 기록이 없어요.</li>').replace(/^/,'<ul class="setting-history">') + '</ul>';
    if (p === '소비기한 관리') return '<label for="prefsSoon">임박 기준 (일)</label><input class="input" id="prefsSoon" type="number" min="1" max="30" step="1" value="' + (Number(prefs.soon) || 7) + '"><label class="setting-check"><input id="prefsShowEst" type="checkbox"' + (prefs.showEst === false ? '' : ' checked') + '> 예상 보관기한 표시</label><button type="button" class="btn btn-soft" data-setting-action="save-expiry">저장</button>' + settingButton('미등록·날짜 확인 필요만 보기','unknown','data-setting-action');
    if (p === '카테고리 관리') return '<p>기본 분류: ' + esc(CATS.map(function (k) { return GROUP_LABEL[k]; }).join(' · ')) + '</p><p>사용자 지정 분류 편집은 아직 지원하지 않아요.</p>';
    if (p === '수량 및 단위 관리') return '<p>기본 단위: ' + esc(UNIT_WORDS.join(', ')) + '</p><p>호환 중량·용량 단위는 재고 계산 시 변환돼요. 사용자 지정 단위는 품목 입력에서 적을 수 있어요.</p>';
    if (p === '화면 및 테마') return ['system','light','dark'].map(function (t,i) { return '<button type="button" class="setting-row" aria-pressed="' + ((prefs.theme || 'system') === t) + '" data-set-theme="' + t + '">' + ['시스템 설정 따르기','라이트','다크'][i] + '</button>'; }).join('');
    if (p === '데이터 백업 및 복원' || p === '데이터 가져오기 및 내보내기') return '<p>JSON 백업을 내보내거나 기존 백업을 불러올 수 있어요. 앱 데이터만 포함돼요.</p>' + settingButton('JSON 내보내기','export','data-setting-action') + settingButton('가져오기 화면 열기','stats','data-setting-action');
    if (p === '앱 설치 및 업데이트') return '<p>웹 앱 v2 · 실행 중: ' + (matchMedia('(display-mode: standalone)').matches || navigator.standalone ? '설치된 앱' : '브라우저') + '</p>' + (installEvent ? settingButton('앱 설치','install','data-setting-action') : '<p>지원 브라우저에서 메뉴의 앱 설치 또는 홈 화면에 추가를 선택해 주세요.</p>');
    if (p === '앱 정보') return '<p>냉털앱 v2</p><p><a href="https://github.com/zzea-zzea/fridge-clear">GitHub 저장소</a></p><p><a href="images/CREDITS.md">이미지 출처 및 라이선스</a></p>';
    if (p === '자동 동기화 설정') return '<p>구매처 연동 및 백엔드 스케줄러가 아직 연결되지 않았어요.</p><p>예정 기본값: 매일 00:00 · Asia/Seoul · 최근 7일</p>';
    if (p === '동기화 실행 내역') return '<p>연동이 없어 실제 실행 기록이 없어요.</p>';
    if (p === '알림 설정') return '<p>백그라운드 알림은 아직 지원하지 않아요. 임박 재고는 냉장고 대시보드에서 확인할 수 있어요.</p>';
    if (p === '데이터 동기화 상태') return '<p>현재 재고는 이 브라우저에만 저장돼요. 기기 간 동기화는 연결되지 않았어요.</p>';
    if (p === '개인정보 처리방침') return '<p>현재 재고는 이 브라우저에 저장됩니다. 설정된 분석 서버가 있을 때 사용자가 선택한 사진만 해당 서버와 모델 제공자로 전송됩니다.</p>';
    if (p === '계정 및 데이터 삭제') return '<p>서버 계정은 없어요. 로컬 재고를 보존하려면 JSON을 먼저 내보내세요.</p>' + settingButton('JSON 내보내기','export','data-setting-action') + settingButton('이 기기의 냉털앱 데이터 초기화','wipe','data-setting-action');
    if (p === '서비스 이용약관') return '<p>별도 가입 약관이 없는 개인 재고 앱이에요. AI가 읽은 날짜는 제품 표기를 확인해 주세요.</p>';
    return '<p>계정 인증을 연결하지 않았어요. 로그인·로그아웃 또는 기기 관리는 사용할 수 없어요.</p>';
  }
  function renderSettings() {
    var title = document.getElementById('settingsTitle');
    title.textContent = settingsPage || '설정';
    title.classList.toggle('sr-only', !settingsPage);
    title.classList.toggle('setting-detail-title', !!settingsPage);
    document.getElementById('settingsBody').innerHTML = settingsPage ?
      '<button type="button" class="btn btn-ghost settings-back" data-setting="' + esc(vendors.includes(settingsPage) ? '외부 서비스 연동' : '') + '">← ' + (vendors.includes(settingsPage) ? '외부 서비스 연동' : '설정') + '</button><section class="setting-detail">' + settingsDetail(settingsPage) + '</section>' :
      '<div class="setting-profile"><b>' + esc(prefs.name || '내 냉털앱') + '</b><span>이 브라우저에 저장</span></div>' +
      settingsGroups.map(function (g, i) { return '<section aria-labelledby="setting-g-' + i + '"><h2 class="setting-group-title" id="setting-g-' + i + '">' + g[0] + '</h2><div class="setting-group">' + g[1].map(function (k) { return settingButton(k,k); }).join('') + '</div></section>'; }).join('');
  }
  function bindSettings() {
    window.addEventListener('beforeinstallprompt',function (e) { e.preventDefault(); installEvent = e; if (state.tab === 'settings') renderSettings(); });
    document.getElementById('settingsBody').addEventListener('click', function (event) {
      var b = event.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-setting')) { settingsPage = b.dataset.setting; renderSettings(); document.getElementById('settingsTitle').tabIndex = -1; document.getElementById('settingsTitle').focus(); return; }
      if (b.dataset.setTheme) { setPref('theme',b.dataset.setTheme); return; }
      if (b.dataset.restoreStock) {
        var item = findItem(b.dataset.stockId), ev = item && (item.stockEvents || []).find(function (x) { return x.id === b.dataset.restoreStock; });
        if (!ev || !confirm('이 처리 수량을 재고에 되돌릴까요?')) return;
        item.stockEvents = item.stockEvents.filter(function (x) { return x.id !== ev.id; });
        syncQty(item,(Number(item.qty) || 0) + Number(ev.qty)); item.status='active'; item.updatedAt=Date.now(); delete item.resolvedAt;
        saveItem(item); renderAll(); renderSettings(); toast('처리 수량을 복구했어요.'); return;
      }
      if (b.dataset.restoreItem) { setStatus(b.dataset.restoreItem,'active'); renderSettings(); return; }
      switch (b.dataset.settingAction) {
        case 'stats': openStats(); break;
        case 'history': openHistory(); break;
        case 'export': exportData(); break;
        case 'shop': switchTab('shop'); break;
        case 'unknown': state.place='all'; state.group='all'; state.q=''; state.exp='none'; persist(); switchTab('fridge'); renderAll(); break;
        case 'save-name': setPref('name',document.getElementById('prefsName').value.trim().slice(0,40)); toast('표시 이름을 저장했어요.'); break;
        case 'save-expiry': {
          var n = Number(document.getElementById('prefsSoon').value);
          if (!Number.isInteger(n) || n < 1 || n > 30) { toast('1~30 사이의 일수를 넣어 주세요.'); break; }
          var show = document.getElementById('prefsShowEst').checked;
          setPref('soon',n); setPref('showEst',show); toast('소비기한 설정을 저장했어요.'); break;
        }
        case 'install': if (installEvent) { installEvent.prompt(); installEvent = null; renderSettings(); } break;
        case 'wipe': if (confirm('이 브라우저에서 냉털앱 재고·장보기·백업을 모두 삭제할까요? 이 작업은 되돌릴 수 없어요.')) {
          LS.keys('naengteol_').forEach(function (k) { LS.del(k); }); LS.set('naengteol_seeded','1'); applyPrefs(); renderAll(); renderSettings(); toast('이 기기의 냉털앱 데이터를 초기화했어요.');
        } break;
      }
    });
  }
  function swiperDecision(dx,dy,width) {
    var cutoff=Math.min(110,Math.max(65,width*0.24));
    return Math.abs(dx)>=cutoff && Math.abs(dx)>Math.abs(dy)*1.45 ? (dx>0 ? 'used' : 'discarded') : '';
  }
  function bindFridgeSwipe() {
    var list=document.getElementById('fridgeList'), drag=null, blockedClick=0;
    function reset() {
      if (!drag) return null;
      var d=drag; drag=null;
      d.card.classList.remove('is-swiping');
      d.card.removeAttribute('data-swipe');
      d.face.style.removeProperty('--drag-x');
      try { if (d.face.hasPointerCapture(d.id)) d.face.releasePointerCapture(d.id); } catch(e) {}
      return d;
    }
    list.addEventListener('pointerdown',function(e) {
      if (!e.isPrimary || e.button!==0 || state.bulk || drag || e.target.closest('button,input,label,a,select,textarea')) return;
      var face=e.target.closest('.swipe-face');
      if (!face) return;
      drag={id:e.pointerId,face:face,card:face.closest('.card'),x:e.clientX,y:e.clientY,horizontal:false};
    });
    list.addEventListener('pointermove',function(e){
      if (!drag || drag.id!==e.pointerId) return;
      var dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if (!drag.horizontal) {
        if (Math.abs(dy)>10 && Math.abs(dy)>=Math.abs(dx)) { reset(); return; }
        if (Math.abs(dx)<10 || Math.abs(dx)<=Math.abs(dy)*1.35) return;
        drag.horizontal=true;
        drag.card.classList.add('is-swiping');
        try { drag.face.setPointerCapture(e.pointerId); } catch(err) {}
      }
      drag.card.dataset.swipe=dx>=0?'used':'discarded';
      drag.face.style.setProperty('--drag-x',Math.max(-132,Math.min(132,dx))+'px');
    });
    function finish(e,cancel) {
      if (!drag || drag.id!==e.pointerId) return;
      var d=reset();
      if (!d.horizontal || cancel) return;
      blockedClick=performance.now()+300;
      var action=swiperDecision(e.clientX-d.x,e.clientY-d.y,d.card.clientWidth);
      if (action==='used') openUseSheet(d.card.dataset.id,STATUS_USED);
      if (action==='discarded') openUseSheet(d.card.dataset.id,STATUS_DISCARDED);
    }
    list.addEventListener('pointerup',function(e){finish(e,false);});
    list.addEventListener('pointercancel',function(e){finish(e,true);});
    list.addEventListener('lostpointercapture',function(e){if(drag && e.target===drag.face) finish(e,true);});
    list.addEventListener('pointerleave',function(e){if(drag && !drag.horizontal) finish(e,true);});
    list.addEventListener('click',function(e){
      if(performance.now()<blockedClick && e.detail!==0) {e.preventDefault();e.stopImmediatePropagation();}
    },true);
  }
  function changeRowPlace(id,to,undo) {
    var it = findItem(id);
    if (!it || !PLACE[to] || it.place === to) return;
    var ent = entOf(it);
    if (!undo && ((to === 'freezer' && (expiryState(it).status === 'expired' || (ent && !ent.freezable))) ||
        (to === 'room' && (!ent || ent.place !== 'room'))) &&
        !confirm('이 재료는 해당 보관 위치가 권장되지 않을 수 있어요. 소비기한은 그대로 두고 위치를 바꿀까요?')) return;
    var from = it.place; it.place = to; it.placeChangedAt = TODAY_ISO; it.updatedAt = Date.now();
    if (to === 'freezer') { it.frozenAt = TODAY_ISO; it.estimatedFreezeExpiresAt = estExpiryOf(it.name,ent,'freezer',TODAY_ISO); }
    it.placeHistory = (Array.isArray(it.placeHistory) ? it.placeHistory : []).concat([{from:from,to:to,at:it.updatedAt}]).slice(-30);
    saveItem(it); renderAll();
    toast('보관 위치를 ' + PLACE[to] + '으로 바꿨어요 · 소비기한 유지');
    if (!undo) {
      var button = document.createElement('button'); button.type = 'button'; button.className = 'toast-undo'; button.textContent = '실행 취소';
      button.addEventListener('click',function () { var current = findItem(id); if (current && current.place === to) changeRowPlace(id,from,true); },{once:true});
      document.getElementById('toast').appendChild(button);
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
    document.getElementById('tabbar').dataset.current = tab;
    if (!skipStore) SS.set('naengteol_tab', tab);
    TABS.forEach(function (t) {
      var v = document.getElementById('view-' + t);
      if (v) v.hidden = (t !== tab);
      var b = document.querySelector('.tab[data-tab="' + t + '"]');
      if (b) {
        b.classList.toggle('on', t === tab);
        if (t === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      }
    });
    renderBars();
    if (tab === 'rec') renderRec();
    if (tab === 'shop') renderShop();
    if (tab === 'settings') renderSettings();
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
    ['photoFile','photoCamera','photoExtra'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', function () {
        var files = Array.from(this.files || []); this.value = ''; if (files.length) analyzePhotoFiles(files, id === 'photoExtra');
      });
    });
    document.getElementById('photoConnect').addEventListener('click', function () {
      var input = document.getElementById('photoToken'); photo.token = input.value.trim(); input.value = ''; checkPhotoApi(true);
    });
    document.getElementById('photoSubmit').addEventListener('click', submitPhotoBatch);
    bindSettings();
    /* 일부 사용 · 보관 위치 */
    function adjustUseQty(direction) {
      var it = findItem(useStateId);
      if (!it) return;
      var inp = document.getElementById('useQty'), qty = itemQty(it), value = useAmount();
      var fraction = useAction !== STATUS_DISCARDED && (qty <= 1 || (isFinite(value) && value < 1));
      var step = fraction ? (qty < 0.1 ? 0.01 : 0.1) : 1;
      var next = isFinite(value) ? value + direction * step : Math.min(step,qty);
      inp.value = String(Math.max(0.01, Math.min(qty, Math.round(next * 100) / 100)));
      updateUseHint();
    }
    document.getElementById('useMinus').addEventListener('click', function () { adjustUseQty(-1); });
    document.getElementById('usePlus').addEventListener('click', function () { adjustUseQty(1); });
    document.getElementById('useQty').addEventListener('input', updateUseHint);
    document.getElementById('useAll').addEventListener('click', function () { var it=findItem(useStateId); if (it) document.getElementById('useQty').value=String(itemQty(it)); updateUseHint(); });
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
      else if (act === 'menu-delete') {
        var selected = findItem(state.menuId);
        if (selected && confirm('‘' + selected.name + '’을 목록에서 삭제할까요? 설정의 복구 이력에서 되돌릴 수 있어요.')) {
          selected.status = 'deleted'; selected.deletedAt = Date.now(); saveItem(selected); closeSheet('menuScrim'); renderAll(); toast('삭제했어요. 설정에서 복구할 수 있어요.');
        }
      }
      else if (act === 'menu-place-direct') {
        closeSheet('menuScrim'); changeRowPlace(state.menuId,t.dataset.to,false);
      }
      else if (act === 'menu-waste') { closeSheet('menuScrim'); openUseSheet(state.menuId,STATUS_DISCARDED); }
      else if (act === 'menu-used') { closeSheet('menuScrim'); openUseSheet(state.menuId,STATUS_USED); }
      else if (act === 'restore') setStatus(t.getAttribute('data-id'), 'active');
    });

    /* 외부 브라우저에서는 prompt: 링크 대신 안내 */
    document.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('a[href^="prompt:"]') : null;
      if (!a || !EXTERNAL_WEB) return;
      e.preventDefault();
      toast('이 기능은 피클 앱 안에서만 동작해요');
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

  function nudgeQuantity(value,delta,min,max,step) {
    var current=value==='' ? (isFinite(min) ? min : 0) : Number(value);
    var result=(isFinite(current)?current:0)+delta*step;
    return Math.max(min,Math.min(max,Math.round(result*100)/100));
  }
  function setupQtySteppers() {
    var selector='#addQty,#cartQty,#ceQty,#prefsSoon,.cook-q,.reg-q,[data-photo-field="quantity"],[data-photo-field="pack_count"]';
    function mount(field) {
      if (field.closest('.qty-stepper')) return;
      var wrap=document.createElement('span'); wrap.className='qty-stepper';
      var label=(field.getAttribute('aria-label') || (field.labels && field.labels[0] && field.labels[0].textContent) || '수량').trim();
      field.parentNode.insertBefore(wrap,field);
      function button(delta) {
        var b=document.createElement('button'); b.type='button'; b.className='qty-nudge';
        b.textContent=delta<0?'−':'+';
        b.setAttribute('aria-label',label+(delta<0?' 줄이기':' 늘리기'));
        if(field.id) b.setAttribute('aria-controls',field.id);
        b.addEventListener('click',function(e){
          e.preventDefault();
          if(field.disabled) return;
          var step=Number(field.step)||1, min=field.min==='' ? 0 : Number(field.min), max=field.max==='' ? Infinity : Number(field.max);
          if(field.id==='addQty'||field.id==='cartQty'||field.id==='ceQty') min=0.01;
          if(field.dataset.photoField==='quantity') min=0.01;
          if(field.dataset.photoField==='pack_count') min=1;
          var value=nudgeQuantity(field.value,delta,min,max,step);
          field.value=String(value);
          field.dispatchEvent(new Event('input',{bubbles:true}));
          field.dispatchEvent(new Event('change',{bubbles:true}));
        });
        return b;
      }
      wrap.append(button(-1),field,button(1));
    }
    function scan(root) {
      if (!(root instanceof Element)) return;
      if (root.matches(selector)) mount(root);
      root.querySelectorAll(selector).forEach(mount);
    }
    scan(document.body);
    var changes=new MutationObserver(function(records){
      records.forEach(function(r){r.addedNodes.forEach(scan);});
    });
    changes.observe(document.body,{subtree:true,childList:true});
  }

  /* ───────── 시작 ───────── */
  function init() {
    applyPrefs();
    if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("./sw.js").catch(function () {});
    initSplash();
    loadUiState();
    seedIfNeeded();
    migrateData();
    migrateUnits();
    buildDatalist();
    buildCategorySelect();
    bindEvents();
    bindFridgeSwipe();
    setupQtySteppers();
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
