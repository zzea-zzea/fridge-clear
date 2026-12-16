/* 냉털앱 — 화면 동작
   data.js 의 INGREDIENTS · RECIPES · SAMPLE_ITEMS · SAMPLE_CART 를 읽어
   localStorage 값(재료·장보기·선택 재료)을 그리고 바꾼다.

   저장 키 (항목마다 따로)
     naengteol_item:<id>  재료 1개 (JSON)
     naengteol_cart:<id>  장보기 1개 (JSON)
     naengteol_seeded     첫 실행 샘플을 채웠는지 ("1")
     naengteol_selected_ingredients  레시피 링크를 눌렀을 때 고른 재료 목록 (JSON)
     naengteol_order_request         장보기 요청 링크를 눌렀을 때 담긴 목록 (JSON)
   화면 상태(탭·필터·정렬)는 sessionStorage 에만 둔다. */
(function () {
  'use strict';

  /* ───────── 기본 상수 ───────── */
  var PLACE = { fridge: '냉장', freezer: '냉동', room: '실온' };
  var FILTERS = ['all', 'fridge', 'freezer', 'room', 'done'];
  var GROUPS = ['all', 'veg', 'meat', 'fresh', 'fruit', 'kimchi', 'seasoning', 'noodle'];
  var GROUP_LABEL = {
    all: '전체', veg: '채소·버섯', meat: '고기·해산물', fresh: '달걀·두부·유제품',
    fruit: '과일', kimchi: '김치·절임', seasoning: '조미료·양념', noodle: '면·곡류', etc: '기타'
  };
  var WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  var DB = {};
  var ALIAS = [];
  var RECIPE_BY_ID = {};
  var PICK_WAIT = 800;
  var REC_WAIT = 800;
  var SPLASH_MIN = 950;

  INGREDIENTS.forEach(function (e) {
    DB[e.key] = e;
    ALIAS.push({ t: e.key, e: e });
    (e.aliases || []).forEach(function (a) { ALIAS.push({ t: a, e: e }); });
  });
  ALIAS.sort(function (a, b) { return b.t.length - a.t.length; });
  RECIPES.forEach(function (r) { RECIPE_BY_ID[r.id] = r; });

  /* ───────── 작은 도구 ───────── */
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function fmtISO(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function parseISO(s) {
    var p = String(s || '').split('-');
    if (p.length < 3) return null;
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    return isNaN(d.getTime()) ? null : startOfDay(d);
  }
  function addDays(date, n) {
    var d = startOfDay(date);
    d.setDate(d.getDate() + n);
    return d;
  }
  function daysBetween(aISO, bISO) {
    var a = parseISO(aISO), b = parseISO(bISO);
    if (!a || !b) return 0;
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }
  function fmtMD(iso) {
    var d = parseISO(iso);
    if (!d) return '-';
    if (d.getFullYear() !== TODAY.getFullYear()) {
      return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate());
    }
    return (d.getMonth() + 1) + '.' + pad2(d.getDate());
  }
  function isoFromTs(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    return isNaN(d.getTime()) ? '' : fmtISO(d);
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
  function formatPriceInput() {
    var el = document.getElementById('addPrice');
    if (!el) return;
    var n = parsePrice(el.value);
    el.value = n ? n.toLocaleString('ko-KR') : '';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function newId(prefix) {
    return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  var TODAY = startOfDay(new Date());
  var TODAY_ISO = fmtISO(TODAY);

  /* ───────── 저장소 ───────── */
  var LS = {
    get: function (k, d) {
      try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; }
    },
    set: function (k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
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

  function loadItems() {
    var arr = [];
    LS.keys('naengteol_item:').forEach(function (k) {
      try {
        var o = JSON.parse(LS.get(k, ''));
        if (o && o.id && o.name) arr.push(o);
      } catch (e) {}
    });
    return arr;
  }
  function saveItem(it) { LS.set('naengteol_item:' + it.id, JSON.stringify(it)); }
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
  function saveCartItem(c) { LS.set('naengteol_cart:' + c.id, JSON.stringify(c)); }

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
  function keyOf(it) {
    if (!it) return null;
    if (it.dbKey && DB[it.dbKey]) return it.dbKey;
    var r = resolveIng(it.name);
    return r ? r.key : null;
  }
  function dbDays(ent, place) {
    if (!ent) return place === 'freezer' ? 30 : (place === 'room' ? 5 : 7);
    if (place === 'freezer') return (ent.freezable && ent.freezeDays) ? ent.freezeDays : 7;
    if (place === 'room') return ent.room || ent.fridge || 7;
    return ent.fridge || 7;
  }
  function groupOf(it) {
    var k = keyOf(it);
    var ent = k ? DB[k] : null;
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
  function itemDDay(it) { return daysBetween(TODAY_ISO, it.expiresAt); }
  function ddayInfo(d) {
    if (d < 0) return { cls: 'd-red', text: 'D+' + (-d) };
    if (d === 0) return { cls: 'd-red', text: 'D-DAY' };
    if (d === 1) return { cls: 'd-red', text: 'D-1' };
    if (d <= 3) return { cls: 'd-orange', text: 'D-' + d };
    return { cls: 'd-blue', text: 'D-' + d };
  }

  /* ───────── 그림(사진) ───────── */
  var SVG_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var SVG_PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg>';
  var SVG_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var SVG_PENCIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M13.5 7.5l3 3"/></svg>';
  var SVG_SNOW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9M12 6l-2-2M12 6l2-2M12 18l-2 2M12 18l2 2M5 9l.3 2.8M5 9l2.8-.3M19 15l-.3-2.8M19 15l-2.8.3M19 9l-.3 2.8M19 9l-2.8-.3M5 15l.3-2.8M5 15l2.8.3"/></svg>';

  /* 카테고리·요리별 사진 (images/ 폴더에 400×400 JPEG로 저장) */
  var ART = {
    tofu: 'images/ing-tofu.jpg',
    egg: 'images/ing-egg.jpg',
    green: 'images/ing-green.jpg',
    root: 'images/ing-root.jpg',
    veg: 'images/ing-veg.jpg',
    meat: 'images/ing-meat.jpg',
    sea: 'images/ing-sea.jpg',
    dairy: 'images/ing-dairy.jpg',
    fruit: 'images/ing-fruit.jpg',
    kimchi: 'images/ing-kimchi.jpg',
    sauce: 'images/ing-sauce.jpg',
    grain: 'images/ing-grain.jpg',
    etc: 'images/ing-etc.jpg'
  };

  var DISH = {
    stew: 'images/dish-stew.jpg',
    jjigae: 'images/dish-jjigae.jpg',
    pancake: 'images/dish-pancake.jpg',
    toast: 'images/dish-toast.jpg',
    rice: 'images/dish-rice.jpg',
    salad: 'images/dish-salad.jpg',
    soup: 'images/dish-soup.jpg',
    noodle: 'images/dish-noodle.jpg',
    eggroll: 'images/dish-eggroll.jpg',
    tteok: 'images/dish-tteok.jpg',
    galbi: 'images/dish-galbi.jpg',
    grill: 'images/dish-grill.jpg',
    stirfry: 'images/dish-stirfry.jpg'
  };

  function photoTag(src, cls) {
    return '<img class="' + cls + '" src="' + src + '" alt="" loading="lazy" decoding="async" draggable="false">';
  }

  /* ───────── 화면 상태 ───────── */
  var state = {
    tab: 'fridge',
    filter: 'all',
    group: 'all',
    sort: 'exp',
    selection: new Set(),
    recPage: 0,
    recLoading: false,
    recTimer: null,
    pickLoading: false,
    pickTimer: null,
    items: [],
    cart: []
  };
  var addState = { place: 'fridge', db: null, mode: 'add', editId: null };
  var stepsRecipeId = null;
  var toastTimer = null;
  var sheetTimers = {};

  function loadUiState() {
    var t = SS.get('naengteol_tab', 'fridge');
    state.tab = ['fridge', 'rec', 'shop'].indexOf(t) >= 0 ? t : 'fridge';
    var f = SS.get('naengteol_filter', 'all');
    state.filter = FILTERS.indexOf(f) >= 0 ? f : 'all';
    var g = SS.get('naengteol_group', 'all');
    state.group = GROUPS.indexOf(g) >= 0 ? g : 'all';
    var s = SS.get('naengteol_sort', 'exp');
    state.sort = s === 'bought' ? 'bought' : 'exp';
  }

  /* ───────── 로딩 화면 (스플래시) ───────── */
  function initSplash() {
    var el = document.getElementById('splash');
    if (!el) return;
    document.documentElement.classList.add('splashing');
    window.setTimeout(function () {
      el.classList.add('done');
      document.documentElement.classList.remove('splashing');
      window.setTimeout(function () {
        if (el && el.parentNode) el.parentNode.removeChild(el);
      }, 430);
    }, SPLASH_MIN);
  }

  /* ───────── 첫 실행 샘플 ───────── */
  function seedIfNeeded() {
    if (LS.get('naengteol_seeded', null) !== null) return;
    INITIAL_ITEMS.forEach(function (s, i) {
      var it = {
        id: s.id, name: s.name, dbKey: s.key, place: s.place,
        boughtAt: s.boughtAt, expiresAt: s.expiresAt,
        price: (s.price === undefined ? null : s.price),
        status: 'active', origin: 'user', createdAt: Date.now() + i
      };
      saveItem(it);
    });
    LS.set('naengteol_seeded', '1');
  }

  /* ───────── 토스트 ───────── */
  function toast(msg) {
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    var sheetOpen = Array.prototype.some.call(document.querySelectorAll('.scrim'), function (sc) { return !sc.hidden; });
    t.classList.toggle('top', sheetOpen);
    t.classList.toggle('up', !sheetOpen && !document.getElementById('pickBar').hidden);
    t.classList.toggle('shop-up', !sheetOpen && !document.getElementById('shopBar').hidden);
    void t.offsetWidth;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      t.classList.remove('show');
      setTimeout(function () { t.hidden = true; }, 230);
    }, 2400);
  }

  /* ───────── 바텀시트 열고 닫기 ───────── */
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
    sheetTimers[el.id] = setTimeout(function () { el.hidden = true; }, 200);
  }
  function closeOpenSheets() {
    Array.prototype.forEach.call(document.querySelectorAll('.scrim'), function (el) {
      if (!el.hidden) closeSheet(el);
    });
  }

  /* ───────── 냉장고 탭 ───────── */
  var EMPTY_FRIDGE = {
    all: { title: '냉장고가 비어 있어요', desc: '재료를 추가하면 임박 재료와 오늘의 추천을 챙겨 드려요.', add: true },
    fridge: { title: '냉장 보관 중인 재료가 없어요', desc: '재료를 추가하거나 다른 보관 위치를 확인해 보세요.', add: true },
    freezer: { title: '냉동 보관 중인 재료가 없어요', desc: '임박한 재료를 냉동 전환하면 여기에서 볼 수 있어요.', add: true },
    room: { title: '실온 보관 중인 재료가 없어요', desc: '양파·감자처럼 실온에 두는 재료를 추가하면 여기에 모여요.', add: true },
    done: { title: '아직 사용완료·폐기한 재료가 없어요', desc: '재료 카드에서 사용완료나 폐기를 누르면 여기에 기록으로 남아요.', add: false }
  };

  function renderSummary() {
    var active = state.items.filter(function (it) { return it.status === 'active'; });
    var soon = active.filter(function (it) { return itemDDay(it) <= 3; });
    var frozen = active.filter(function (it) { return it.place === 'freezer'; });
    document.getElementById('sumAll').textContent = active.length;
    document.getElementById('sumSoon').textContent = soon.length;
    document.getElementById('sumFrozen').textContent = frozen.length;
  }

  function renderFilters() {
    Array.prototype.forEach.call(document.querySelectorAll('#filters .chip'), function (b) {
      var on = b.getAttribute('data-filter') === state.filter;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    Array.prototype.forEach.call(document.querySelectorAll('#groupFilters .gchip'), function (b) {
      var on = b.getAttribute('data-group') === state.group;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var sortSel = document.getElementById('sortSel');
    if (sortSel) sortSel.value = state.sort;
  }

  function getFridgeList() {
    var items = state.items.slice();
    if (state.filter === 'done') {
      var done = items.filter(function (it) { return it.status === 'used' || it.status === 'wasted'; });
      if (state.group !== 'all') done = done.filter(function (it) { return groupOf(it) === state.group; });
      return done.sort(function (a, b) {
        return (Date.parse(b.resolvedAt || '') || 0) - (Date.parse(a.resolvedAt || '') || 0);
      });
    }
    var arr = items.filter(function (it) { return it.status === 'active'; });
    if (state.filter === 'fridge' || state.filter === 'freezer' || state.filter === 'room') {
      arr = arr.filter(function (it) { return it.place === state.filter; });
    }
    if (state.group !== 'all') {
      arr = arr.filter(function (it) { return groupOf(it) === state.group; });
    }
    if (state.sort === 'bought') {
      arr.sort(function (a, b) {
        return String(b.boughtAt || '').localeCompare(String(a.boughtAt || '')) || (a.createdAt || 0) - (b.createdAt || 0);
      });
    } else {
      arr.sort(function (a, b) {
        return itemDDay(a) - itemDDay(b) || String(a.name || '').localeCompare(String(b.name || ''), 'ko');
      });
    }
    return arr;
  }

  function itemCardHTML(it) {
    var ent = it.dbKey ? DB[it.dbKey] : resolveIng(it.name);
    var cat = ent ? ent.cat : 'etc';
    var dd = itemDDay(it);
    var resolved = it.status !== 'active';
    var checked = state.selection.has(it.id);
    var place = PLACE[it.place] || PLACE.fridge;
    var badge = resolved
      ? '<span class="dday ' + (it.status === 'used' ? 'd-used' : 'd-wasted') + '">' + (it.status === 'used' ? '사용완료' : '폐기') + '</span>'
      : '<span class="dday ' + ddayInfo(dd).cls + '">' + ddayInfo(dd).text + '</span>';
    var priceTxt = fmtPrice(it.price);
    var subHead = '구매 ' + fmtMD(it.boughtAt) + (priceTxt ? ' · ' + priceTxt : '');
    var sub = resolved
      ? subHead + ' · ' + (it.status === 'used' ? '사용완료' : '폐기') + ' ' + fmtMD(isoFromTs(it.resolvedAt))
      : subHead + ' · 기한 ' + fmtMD(it.expiresAt) + '까지';
    var ck = resolved
      ? '<span class="ck-space" aria-hidden="true"></span>'
      : '<label class="ck"><input type="checkbox" class="pick-cb" data-id="' + esc(it.id) + '"' + (checked ? ' checked' : '') + ' aria-label="' + esc(it.name) + ' 선택"><span class="ck-box">' + SVG_CHECK + '</span></label>';
    var freezeCtl = '';
    if (!resolved && it.place !== 'freezer' && dd <= 3) {
      if (ent && ent.freezable && ent.freezeDays > 0) {
        freezeCtl = '<button type="button" class="freeze-btn" data-act="freeze" data-id="' + esc(it.id) + '">' + SVG_SNOW + '냉동 전환</button>';
      } else {
        freezeCtl = '<span class="freeze-no" title="냉동하면 식감이 달라져요">' + SVG_SNOW + '냉동 비추천</span>';
      }
    }
    var editCtl = '<button type="button" class="edit-btn" data-act="edit" data-id="' + esc(it.id) + '" aria-label="' + esc(it.name) + ' 수정">' + SVG_PENCIL + '<span>수정</span></button>';
    var seg = '<div class="status-seg" role="group" aria-label="' + esc(it.name) + ' 상태">'
      + '<button type="button" class="seg' + (it.status === 'active' ? ' on' : '') + '" data-act="status" data-st="active" data-id="' + esc(it.id) + '" aria-pressed="' + (it.status === 'active') + '">남음</button>'
      + '<button type="button" class="seg' + (it.status === 'used' ? ' on' : '') + '" data-act="status" data-st="used" data-id="' + esc(it.id) + '" aria-pressed="' + (it.status === 'used') + '">사용완료</button>'
      + '<button type="button" class="seg' + (it.status === 'wasted' ? ' on' : '') + '" data-act="status" data-st="wasted" data-id="' + esc(it.id) + '" aria-pressed="' + (it.status === 'wasted') + '">폐기</button>'
      + '</div>';
    return '<article class="item-card' + (checked ? ' is-sel' : '') + (resolved ? ' is-done' : '') + '" data-id="' + esc(it.id) + '" data-status="' + esc(it.status) + '">'
      + '<div class="item-main">' + ck
      + '<div class="thumb c-' + cat + '" aria-hidden="true">' + photoTag(ART[cat] || ART.etc, 'thumb-img') + '</div>'
      + '<div class="item-info"><div class="item-name-row"><h3 class="item-name">' + esc(it.name) + '</h3><span class="place p-' + esc(it.place) + '">' + place + '</span></div>'
      + '<p class="item-sub">' + esc(sub) + '</p></div>'
      + badge + '</div>'
      + '<div class="item-foot">' + seg + freezeCtl + editCtl + '</div>'
      + '</article>';
  }

  function renderFridge() {
    var list = document.getElementById('fridgeList');
    var empty = document.getElementById('fridgeEmpty');
    var items = getFridgeList();
    var titles = { all: '전체 재료', fridge: '냉장 재료', freezer: '냉동 재료', room: '실온 재료', done: '사용완료 · 폐기 기록' };
    document.getElementById('listTitle').textContent = (titles[state.filter] || '재료') + ' ' + items.length + '개';
    document.getElementById('sortSel').disabled = state.filter === 'done';
    var hasSample = state.items.some(function (it) { return it.origin === 'sample'; });
    document.getElementById('clearSample').hidden = !hasSample;
    if (!items.length) {
      list.innerHTML = '';
      empty.hidden = false;
      var e = EMPTY_FRIDGE[state.filter] || EMPTY_FRIDGE.all;
      var et = e.title, ed = e.desc, eadd = e.add;
      if (state.group !== 'all') {
        et = (GROUP_LABEL[state.group] || '이 분류') + ' 재료가 없어요';
        ed = '다른 분류나 보관 위치를 골라 보거나, 재료를 추가해 보세요.';
        eadd = state.filter !== 'done';
      }
      document.getElementById('fridgeEmptyTitle').textContent = et;
      document.getElementById('fridgeEmptyDesc').textContent = ed;
      document.getElementById('fridgeEmptyAdd').hidden = !eadd;
    } else {
      empty.hidden = true;
      list.innerHTML = items.map(itemCardHTML).join('');
    }
  }

  function setGroup(g) {
    if (GROUPS.indexOf(g) < 0) g = 'all';
    state.group = g;
    SS.set('naengteol_group', g);
    renderFilters();
    renderFridge();
  }

  function setFilter(f) {
    if (FILTERS.indexOf(f) < 0) f = 'all';
    state.filter = f;
    SS.set('naengteol_filter', f);
    renderFilters();
    renderFridge();
  }

  /* ───────── 재료 상태 변경 · 냉동 전환 ───────── */
  function findItem(id) {
    for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id) return state.items[i];
    return null;
  }

  function setStatus(id, st) {
    if (['active', 'used', 'wasted'].indexOf(st) < 0) return;
    var it = findItem(id);
    if (!it || it.status === st) return;
    var nm = it.name;
    it.status = st;
    if (st === 'active') delete it.resolvedAt;
    else it.resolvedAt = new Date().toISOString();
    saveItem(it);
    state.selection.delete(id);
    renderAll();
    if (st === 'used') toast('‘' + nm + '’ 사용완료로 기록했어요');
    else if (st === 'wasted') toast('‘' + nm + '’ 폐기로 기록했어요 · 다음엔 임박할 때 미리 써요');
    else toast('‘' + nm + '’ 다시 남음으로 되돌렸어요');
  }

  function freezeItem(id) {
    var it = findItem(id);
    if (!it || it.status !== 'active') return;
    var ent = it.dbKey ? DB[it.dbKey] : resolveIng(it.name);
    if (!ent || !ent.freezable || !ent.freezeDays) {
      toast('이 재료는 냉동이 비추천이에요');
      return;
    }
    var nm = it.name;
    it.place = 'freezer';
    it.frozenAt = TODAY_ISO;
    it.expiresAt = fmtISO(addDays(TODAY, ent.freezeDays));
    saveItem(it);
    var exp = fmtMD(it.expiresAt);
    renderAll();
    toast('‘' + nm + '’ 냉동 전환 완료 · 기한이 ' + exp + '까지로 늘었어요');
  }

  /* ───────── 선택 바 · 장보기 바 ───────── */
  function renderBars() {
    var count = state.selection.size;
    var pickBar = document.getElementById('pickBar');
    pickBar.hidden = !(count > 0 && state.tab === 'fridge');
    document.getElementById('pickCount').textContent = count + '개 선택';
    document.getElementById('pickLink').textContent = '선택한 ' + count + '개로 레시피 만들기';
    var shopBar = document.getElementById('shopBar');
    shopBar.hidden = !(state.cart.length > 0 && state.tab === 'shop');
  }

  function saveSelectedIngredients() {
    var items = state.items.filter(function (it) {
      return state.selection.has(it.id) && it.status === 'active';
    });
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

  /* ───────── 오늘의 추천 ───────── */
  function rankRecipes(activeItems) {
    var owned = {}, soon = {};
    activeItems.forEach(function (it) {
      var k = keyOf(it);
      if (!k) return;
      owned[k] = true;
      if (itemDDay(it) <= 3) soon[k] = true;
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
    if (caption) {
      out += '<div class="sk-cap" role="status"><span class="spin" aria-hidden="true"></span>' + esc(caption) + '</div>';
    }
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
      if (it.status !== 'active') return;
      var k = keyOf(it);
      if (!k) return;
      var d = itemDDay(it);
      if (!(k in activeByKey) || d < activeByKey[k]) activeByKey[k] = d;
    });
    var pickSet = {};
    if (ctx.mode === 'pick') {
      (ctx.selectedKeys || []).forEach(function (k) { pickSet[k] = true; });
    }
    var haveLabel = ctx.mode === 'pick' ? '선택' : '보유';
    var ings = r.main.map(function (k) {
      var has = ctx.mode === 'pick' ? !!pickSet[k] : (k in activeByKey);
      var d = activeByKey[k];
      var dd = '';
      if (has && typeof d === 'number' && d <= 3) {
        dd = '<span class="ing-dday">' + esc(ddayInfo(d).text) + '</span>';
      }
      return '<li class="' + (has ? 'have' : 'need') + '">'
        + '<span class="ic" aria-hidden="true">' + (has ? SVG_CHECK : SVG_PLUS) + '</span>'
        + '<span class="ing-name">' + esc(k) + '</span>'
        + '<span class="ing-state">' + (has ? haveLabel : '부족') + '</span>'
        + dd + '</li>';
    }).join('');
    return '<article class="rec-card" data-rid="' + esc(r.id) + '">'
      + '<div class="rec-top">'
      + '<button type="button" class="dish dish-' + esc(r.art) + '" data-act="steps" data-rid="' + esc(r.id) + '" aria-label="' + esc(r.name) + ' 조리 순서 보기">' + photoTag(DISH[r.art] || DISH.stew, 'dish-img') + '</button>'
      + '<div class="rec-info">'
      + '<div class="rec-title-row"><h3>' + esc(r.name) + '</h3><button type="button" class="steps-link" data-act="steps" data-rid="' + esc(r.id) + '">조리 순서</button></div>'
      + '<div class="rec-tags"><span class="tag time">' + r.time + '분</span><span class="tag serves">' + r.serves + '인분</span></div>'
      + '<ul class="rec-ings">' + ings + '</ul>'
      + '</div></div>'
      + '<button type="button" class="cook-btn" data-act="cook" data-rid="' + esc(r.id) + '">요리 완료 · 재료 차감</button>'
      + '</article>';
  }

  function renderBanner(active) {
    var el = document.getElementById('immBanner');
    var title = document.getElementById('bannerTitle');
    var sub = document.getElementById('bannerSub');
    var soon = active.filter(function (it) { return itemDDay(it) <= 3; })
      .sort(function (a, b) { return itemDDay(a) - itemDDay(b); });
    if (soon.length) {
      el.classList.remove('calm');
      title.textContent = '임박한 재료가 있어요!';
      var parts = soon.slice(0, 4).map(function (it) {
        return it.name + ' (' + ddayInfo(itemDDay(it)).text + ')';
      });
      var txt = parts.join(', ');
      if (soon.length > 4) txt += ' 외 ' + (soon.length - 4) + '개';
      sub.textContent = txt;
      el.setAttribute('data-state', 'soon');
    } else if (active.length) {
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
    if (!sel) {
      sec.hidden = true;
      return;
    }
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
    var active = state.items.filter(function (it) { return it.status === 'active'; });
    renderBanner(active);
    renderPickSection();

    var refreshBtn = document.getElementById('refreshRec');
    var moreBtn = document.getElementById('moreRec');
    var listEl = document.getElementById('recList');
    var emptyEl = document.getElementById('recEmpty');
    var noteEl = document.getElementById('recNote');
    refreshBtn.disabled = state.recLoading || active.length === 0;

    if (!active.length) {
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

    var ranked = rankRecipes(active);
    if (!ranked.length) {
      listEl.innerHTML = '';
      listEl.hidden = true;
      emptyEl.hidden = false;
      document.getElementById('recEmptyTitle').textContent = '지금 재료로 만들 수 있는 레시피가 없어요';
      document.getElementById('recEmptyDesc').textContent = '재료를 조금 더 추가하거나, 보유 재료를 그대로 보내 추천을 요청해 보세요.';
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
      refreshBtn.disabled = true;
      noteEl.textContent = '불러오는 중…';
      return;
    }

    listEl.removeAttribute('aria-busy');
    moreBtn.disabled = false;
    var pageSize = 2;
    var start = (state.recPage * pageSize) % ranked.length;
    var picks = [];
    for (var i = 0; i < Math.min(pageSize, ranked.length); i++) {
      picks.push(ranked[(start + i) % ranked.length]);
    }
    listEl.innerHTML = picks.map(function (r) { return recipeCardHTML(r, { mode: 'rec' }); }).join('');
    noteEl.textContent = '보유 재료 ' + active.length + '개 기준';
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
    var active = state.items.filter(function (it) { return it.status === 'active'; });
    if (!active.length) { toast('재료를 먼저 추가해 주세요'); return; }
    state.recLoading = true;
    state.recPage = state.recPage + 1;
    renderRec();
    clearTimeout(state.recTimer);
    state.recTimer = setTimeout(function () {
      state.recLoading = false;
      renderRec();
    }, REC_WAIT);
  }

  /* ───────── 조리 순서 모달 · 요리 완료 ───────── */
  function openSteps(rid) {
    var r = RECIPE_BY_ID[rid];
    if (!r) return;
    stepsRecipeId = rid;
    var activeByKey = {};
    state.items.forEach(function (it) {
      if (it.status !== 'active') return;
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
      + '<div class="dish dish-' + esc(r.art) + '" aria-hidden="true">' + photoTag(DISH[r.art] || DISH.stew, 'dish-img') + '</div>'
      + '<div><h3>' + esc(r.name) + '</h3><div class="rec-tags"><span class="tag time">' + r.time + '분</span><span class="tag serves">' + r.serves + '인분</span></div></div>'
      + '</div>'
      + '<div class="steps-need">' + chips + '</div>'
      + '<ol class="steps-list">' + steps + '</ol>';
    openSheet('stepsScrim');
  }

  function cookRecipe(rid) {
    var r = RECIPE_BY_ID[rid];
    if (!r) return;
    var active = state.items.filter(function (it) { return it.status === 'active'; });
    var usedKeys = [];
    r.main.forEach(function (k) {
      var cands = active.filter(function (it) { return keyOf(it) === k; });
      if (!cands.length) return;
      cands.sort(function (a, b) { return itemDDay(a) - itemDDay(b); });
      var target = cands[0];
      target.status = 'used';
      target.resolvedAt = new Date().toISOString();
      saveItem(target);
      state.selection.delete(target.id);
      usedKeys.push(k);
    });
    if (!usedKeys.length) {
      toast('차감할 보유 재료가 없어요');
      return;
    }
    closeSheet('stepsScrim');
    renderAll();
    toast(usedKeys.join(' · ') + ' 사용완료로 차감했어요');
  }

  /* ───────── 장보기 탭 ───────── */
  function weekBounds() {
    var start = new Date(TODAY.getFullYear(), TODAY.getMonth(), TODAY.getDate());
    var dow = (start.getDay() + 6) % 7; // 월요일 = 0
    start.setDate(start.getDate() - dow);
    return { start: start.getTime(), end: start.getTime() + 7 * 86400000 };
  }
  function weeklyTally() {
    var b = weekBounds();
    var used = 0, wasted = 0;
    state.items.forEach(function (it) {
      if (it.status !== 'used' && it.status !== 'wasted') return;
      var t = Date.parse(it.resolvedAt || '');
      if (isNaN(t) || t < b.start || t >= b.end) return;
      if (it.status === 'used') used++; else wasted++;
    });
    var total = used + wasted;
    return { used: used, wasted: wasted, total: total, pct: total ? Math.round(used / total * 100) : null };
  }

  function cartRowHTML(c) {
    return '<div class="cart-row' + (c.checked ? ' done' : '') + '" data-cid="' + esc(c.id) + '">'
      + '<label class="ck"><input type="checkbox" class="cart-cb" data-id="' + esc(c.id) + '"' + (c.checked ? ' checked' : '') + ' aria-label="' + esc(c.name) + ' 장보기 완료"><span class="ck-box">' + SVG_CHECK + '</span></label>'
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
      note.textContent = '이번 주 기록이 없어요. 재료를 사용완료·폐기로 표시하면 털이율이 계산돼요.';
    } else {
      var usedPct = Math.round(tally.used / tally.total * 100);
      var wastePct = 100 - usedPct;
      pctEl.textContent = tally.pct + '%';
      pctEl.classList.remove('none');
      fillUsed.style.width = usedPct + '%';
      fillWaste.style.width = wastePct + '%';
      bar.setAttribute('aria-valuenow', String(tally.pct));
      bar.setAttribute('aria-valuetext', '사용완료 ' + tally.used + ', 폐기 ' + tally.wasted);
      subEl.textContent = '사용완료 ' + tally.used + ' · 폐기 ' + tally.wasted;
      note.textContent = tally.wasted === 0
        ? '이번 주 폐기 없이 알뜰하게 다 썼어요!'
        : '폐기 ' + tally.wasted + '건은 다음엔 임박할 때 미리 써 보세요.';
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

  /* ───────── 재료 추가 · 수정 시트 ───────── */
  function setAddModeUI() {
    var editing = addState.mode === 'edit';
    document.getElementById('addTitle').textContent = editing ? '재료 수정' : '재료 추가';
    document.getElementById('addSub').textContent = editing
      ? '이름·보관 위치·기한·구매 가격을 바꿀 수 있어요'
      : '재료명만 입력하면 보관 위치와 소비기한을 자동으로 채워요';
    document.getElementById('addSubmit').textContent = editing ? '저장하기' : '추가하기';
    var pa = document.getElementById('photoAuto');
    if (pa) pa.hidden = editing;
  }

  function openAddSheet() {
    var name = document.getElementById('addName');
    addState.mode = 'add';
    addState.editId = null;
    name.value = '';
    name.classList.remove('err');
    addState.place = 'fridge';
    addState.db = null;
    updateAddPlaceUI();
    document.getElementById('addBought').value = TODAY_ISO;
    document.getElementById('addExpiry').value = fmtISO(addDays(TODAY, 7));
    document.getElementById('addPrice').value = '';
    var hint = document.getElementById('addHint');
    hint.className = 'hint';
    hint.textContent = '재료명을 입력하면 재료에 맞는 기본 보관일이 자동으로 계산돼요.';
    document.getElementById('addAutoNote').textContent = '';
    setAddModeUI();
    updateAddDday();
    openSheet('addScrim');
    setTimeout(function () {
      try { name.focus({ preventScroll: true }); } catch (e) { try { name.focus(); } catch (e2) {} }
    }, 260);
  }

  function openEditSheet(id) {
    var it = findItem(id);
    if (!it) return;
    addState.mode = 'edit';
    addState.editId = id;
    addState.db = (it.dbKey && DB[it.dbKey]) ? DB[it.dbKey] : resolveIng(it.name);
    addState.place = PLACE[it.place] ? it.place : 'fridge';
    var name = document.getElementById('addName');
    name.value = it.name || '';
    name.classList.remove('err');
    updateAddPlaceUI();
    document.getElementById('addBought').value = it.boughtAt || TODAY_ISO;
    document.getElementById('addExpiry').value = it.expiresAt || fmtISO(addDays(TODAY, 7));
    var priceNum = Number(it.price);
    document.getElementById('addPrice').value = (it.price !== null && it.price !== undefined && it.price !== '' && isFinite(priceNum) && priceNum > 0)
      ? priceNum.toLocaleString('ko-KR') : '';
    refreshAddHint();
    updateAddDday();
    setAddModeUI();
    openSheet('addScrim');
  }

  function updateAddPlaceUI() {
    var box = document.getElementById('addPlace');
    Array.prototype.forEach.call(box.querySelectorAll('button'), function (b) {
      var on = b.getAttribute('data-place') === addState.place;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function updateAddDday() {
    var exp = document.getElementById('addExpiry').value;
    var el = document.getElementById('addDday');
    if (!exp) { el.hidden = true; return; }
    var d = daysBetween(TODAY_ISO, exp);
    var info = ddayInfo(d);
    el.hidden = false;
    el.className = 'dday-prev ' + info.cls;
    el.textContent = info.text + (d < 0 ? ' · 기한 지남' : '');
  }

  function recalcAddExpiry() {
    var bought = document.getElementById('addBought').value || TODAY_ISO;
    var bd = parseISO(bought) || TODAY;
    var days = dbDays(addState.db, addState.place);
    document.getElementById('addExpiry').value = fmtISO(addDays(bd, days));
    updateAddDday();
  }

  function refreshAddHint() {
    var raw = document.getElementById('addName').value;
    var db = addState.db;
    var hint = document.getElementById('addHint');
    var autoNote = document.getElementById('addAutoNote');
    if (db) {
      autoNote.textContent = '구매일과 보관 위치를 바꾸면 소비기한도 다시 계산돼요.';
      if (addState.place === 'freezer' && !db.freezable) {
        hint.className = 'hint warn';
        hint.textContent = '냉동 비추천 재료예요 · 그래도 냉동으로 넣으면 7일 기준으로 잡아요.';
      } else {
        var placeName = PLACE[db.place] || '냉장';
        var days = dbDays(db, db.place);
        var freezeTxt = db.freezable ? ('냉동 가능 · 냉동 시 ' + db.freezeDays + '일') : '냉동 비추천';
        hint.className = 'hint ok';
        hint.textContent = '기본 보관: ' + placeName + ' ' + days + '일 · ' + freezeTxt + ' → 자동으로 채웠어요.';
      }
    } else if (raw.trim()) {
      autoNote.textContent = '기본 정보가 없는 재료예요. 소비기한은 직접 고칠 수 있어요.';
      hint.className = 'hint';
      hint.textContent = '냉장 7일 기준으로 채웠어요.';
    } else {
      autoNote.textContent = '';
      hint.className = 'hint';
      hint.textContent = '재료명을 입력하면 재료에 맞는 기본 보관일이 자동으로 계산돼요.';
    }
  }

  function onAddNameInput() {
    var raw = document.getElementById('addName').value;
    document.getElementById('addName').classList.remove('err');
    var db = resolveIng(raw);
    addState.db = db;
    if (db) {
      addState.place = db.place;
    } else {
      addState.place = 'fridge';
    }
    updateAddPlaceUI();
    recalcAddExpiry();
    refreshAddHint();
  }

  function submitAdd() {
    var nameEl = document.getElementById('addName');
    var name = nameEl.value.trim();
    if (!name) {
      nameEl.classList.add('err');
      try { nameEl.focus(); } catch (e) {}
      toast('재료명을 입력해 주세요');
      return;
    }
    var db = addState.db;
    var bought = document.getElementById('addBought').value || TODAY_ISO;
    if (!parseISO(bought)) bought = TODAY_ISO;
    var exp = document.getElementById('addExpiry').value;
    if (!parseISO(exp)) {
      recalcAddExpiry();
      exp = document.getElementById('addExpiry').value;
    }
    var price = parsePrice(document.getElementById('addPrice').value);

    if (addState.mode === 'edit' && addState.editId) {
      var cur = findItem(addState.editId);
      if (!cur) return;
      cur.name = name;
      cur.dbKey = db ? db.key : null;
      cur.place = addState.place;
      cur.boughtAt = bought;
      cur.expiresAt = exp;
      cur.price = price;
      saveItem(cur);
      closeSheet('addScrim');
      renderAll();
      toast('‘' + name + '’ 수정했어요' + (price ? ' · ' + fmtPrice(price) : ''));
      return;
    }

    var it = {
      id: newId('it'), name: name, dbKey: db ? db.key : null, place: addState.place,
      boughtAt: bought, expiresAt: exp, price: price,
      status: 'active', origin: 'user', createdAt: Date.now()
    };
    saveItem(it);
    closeSheet('addScrim');
    state.filter = 'all'; SS.set('naengteol_filter', 'all');
    state.group = 'all'; SS.set('naengteol_group', 'all');
    state.sort = 'exp'; SS.set('naengteol_sort', 'exp');
    state.selection.delete(it.id);
    switchTab('fridge');
    renderAll();
    toast('‘' + name + '’ ' + (PLACE[it.place] || '냉장') + '에 추가했어요 · 기한 ' + fmtMD(exp) + '까지');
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
    }, 260);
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

  /* ───────── 샘플 비우기 ───────── */
  function clearSamples() {
    var removedItems = 0;
    state.items.forEach(function (it) {
      if (it.origin === 'sample') { LS.del('naengteol_item:' + it.id); removedItems++; }
    });
    state.cart.forEach(function (c) {
      if (c.origin === 'sample') LS.del('naengteol_cart:' + c.id);
    });
    state.selection.clear();
    renderAll();
    toast(removedItems ? '샘플 재료 ' + removedItems + '개를 비웠어요' : '비울 샘플이 없어요');
  }

  /* ───────── 탭 전환 ───────── */
  function switchTab(tab, skipStore) {
    if (['fridge', 'rec', 'shop'].indexOf(tab) < 0) tab = 'fridge';
    state.tab = tab;
    if (!skipStore) SS.set('naengteol_tab', tab);
    ['fridge', 'rec', 'shop'].forEach(function (t) {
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

  function updateToday() {
    var el = document.getElementById('todayLabel');
    if (el) el.textContent = (TODAY.getMonth() + 1) + '.' + TODAY.getDate() + ' ' + WEEK[TODAY.getDay()];
  }

  function renderAll() {
    state.items = loadItems();
    state.cart = loadCart();
    var activeIds = {};
    state.items.forEach(function (it) { if (it.status === 'active') activeIds[it.id] = true; });
    Array.from(state.selection).forEach(function (id) {
      if (!activeIds[id]) state.selection.delete(id);
    });
    renderSummary();
    renderFilters();
    renderFridge();
    renderRec();
    renderShop();
    renderBars();
    updateToday();
  }

  /* ───────── 이벤트 연결 ───────── */
  function bindEvents() {
    document.getElementById('tabbar').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.tab') : null;
      if (!b) return;
      switchTab(b.getAttribute('data-tab'));
    });

    document.getElementById('filters').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.chip') : null;
      if (!b) return;
      setFilter(b.getAttribute('data-filter'));
    });

    document.getElementById('groupFilters').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.gchip') : null;
      if (!b) return;
      setGroup(b.getAttribute('data-group'));
    });

    document.getElementById('sortSel').addEventListener('change', function (e) {
      state.sort = e.target.value === 'bought' ? 'bought' : 'exp';
      SS.set('naengteol_sort', state.sort);
      renderFridge();
    });

    document.getElementById('clearSample').addEventListener('click', clearSamples);
    document.getElementById('addBtn').addEventListener('click', openAddSheet);
    document.getElementById('fridgeEmptyAdd').addEventListener('click', openAddSheet);
    document.getElementById('recEmptyAdd').addEventListener('click', openAddSheet);
    document.getElementById('refreshRec').addEventListener('click', refreshRecs);
    document.getElementById('moreRec').addEventListener('click', refreshRecs);

    document.getElementById('immBanner').addEventListener('click', function () {
      state.filter = 'all'; SS.set('naengteol_filter', 'all');
      state.group = 'all'; SS.set('naengteol_group', 'all');
      state.sort = 'exp'; SS.set('naengteol_sort', 'exp');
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

    document.getElementById('pickReset').addEventListener('click', function () {
      state.selection.clear();
      renderFridge();
      renderBars();
    });

    document.getElementById('pickLink').addEventListener('click', function () {
      if (!state.selection.size) return;
      saveSelectedIngredients();
      startPickFlow();
    });

    document.getElementById('fridgeList').addEventListener('change', function (e) {
      var cb = e.target && e.target.closest ? e.target.closest('input.pick-cb') : null;
      if (!cb) return;
      var id = cb.getAttribute('data-id');
      if (cb.checked) state.selection.add(id); else state.selection.delete(id);
      var card = cb.closest('.item-card');
      if (card) card.classList.toggle('is-sel', cb.checked);
      renderBars();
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

    document.getElementById('addName').addEventListener('input', onAddNameInput);
    document.getElementById('addBought').addEventListener('change', function () {
      recalcAddExpiry();
      refreshAddHint();
    });
    document.getElementById('addExpiry').addEventListener('change', updateAddDday);
    document.getElementById('addPrice').addEventListener('change', formatPriceInput);
    document.getElementById('addPrice').addEventListener('blur', formatPriceInput);
    document.getElementById('addPlace').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-place]') : null;
      if (!b) return;
      addState.place = b.getAttribute('data-place');
      updateAddPlaceUI();
      recalcAddExpiry();
      refreshAddHint();
    });
    document.getElementById('addSubmit').addEventListener('click', submitAdd);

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
      if (act === 'freeze') freezeItem(t.getAttribute('data-id'));
      else if (act === 'edit') openEditSheet(t.getAttribute('data-id'));
      else if (act === 'status') setStatus(t.getAttribute('data-id'), t.getAttribute('data-st'));
      else if (act === 'steps') openSteps(t.getAttribute('data-rid'));
      else if (act === 'cook') cookRecipe(t.getAttribute('data-rid'));
      else if (act === 'cart-del') deleteCart(t.getAttribute('data-id'));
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
    buildDatalist();
    bindEvents();
    renderAll();
    switchTab(state.tab, true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
