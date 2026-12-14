/*!
 * 今天吃啥子 · 前端主程序
 */
(function (global) {
  'use strict';

  var core = global.MenuCore;
  var ui = global.MenuUI;
  var backend = global.MenuBackend;
  var MEALS = core.MEALS;
  var MEAL_LABELS = core.MEAL_LABELS;
  var VERSION = (global.MENU_CONFIG && global.MENU_CONFIG.version) || '1.0.0';

  var App = {
    state: null,
    mode: 'local',
    tab: 'order',
    meal: 'lunch',
    category: '全部',
    memberId: '',
    imageUrls: {},
    historyEntries: null,
    historyLoading: false,
    settingsMeal: 'all',
    settingsCategory: '全部',
    sheetKind: 'none',
    busy: false,
    needsSetup: false,
    actionSeq: 0,
    lastAppliedSeq: 0,
    pollTimer: null,
    countdownTimer: null,
    pendingImageFile: null,
    pendingRemoveImage: false,
    editingDishId: null,
    editingMemberId: null,
    returnToCart: false
  };

  /* ------------------------------ 基础工具 ------------------------------ */

  function newOpId() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    return 'op_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9);
  }

  function activeMembers() {
    return (App.state.members || []).filter(function (m) { return m.active; });
  }

  function memberById(id) {
    return (App.state.members || []).filter(function (m) { return m.id === id; })[0] || null;
  }

  function currentMember() {
    return memberById(App.memberId) || activeMembers()[0] || null;
  }

  function dishById(id) {
    return (App.state.dishes || []).filter(function (d) { return d.id === id; })[0] || null;
  }

  function itemsFor(meal) {
    return (App.state.items || []).filter(function (i) { return i.meal === meal; });
  }

  function summaryFor(meal) {
    if (App.state.summaries && App.state.summaries[meal]) return App.state.summaries[meal];
    return core.summarizeMeal(App.state, meal);
  }

  function ctx() {
    var m = currentMember();
    return {
      memberId: m ? m.id : null,
      memberName: m ? m.name : '',
      now: new Date().toISOString(),
      today: App.state ? App.state.currentDate : ui.todayStr()
    };
  }

  function defaultMealByClock() {
    var d = new Date();
    var current = d.getHours() * 60 + d.getMinutes();
    var order = MEALS.map(function (meal) {
      var t = App.state && App.state.meals && App.state.meals[meal] ? App.state.meals[meal].eatTime : '';
      var parts = /^(\d{2}):(\d{2})$/.test(t) ? t.split(':').map(Number) : null;
      var mins = parts ? parts[0] * 60 + parts[1] : (meal === 'breakfast' ? 450 : meal === 'lunch' ? 720 : 1110);
      return { meal: meal, mins: mins };
    }).sort(function (a, b) { return a.mins - b.mins; });
    // 允许比预计时间晚 30 分钟仍算“这一餐”，否则选下一餐
    for (var i = 0; i < order.length; i += 1) {
      if (order[i].mins >= current - 30) return order[i].meal;
    }
    return 'dinner';
  }

  function mealStatus(meal) {
    var m = App.state.meals[meal];
    if (!m) return { cls: 'ordering', label: '点单中' };
    if (m.mode === 'out') return { cls: 'out', label: '出去吃' };
    if (m.status === 'confirmed') return { cls: 'confirmed', label: '已确认' };
    return { cls: 'ordering', label: '点单中' };
  }

  function hueClass(text) {
    var hash = 0;
    String(text || '').split('').forEach(function (ch) { hash = (hash * 31 + ch.charCodeAt(0)) % 997; });
    return 'ph-' + (hash % 6);
  }

  function imageUrlFor(value) {
    if (!value) return '';
    if (/^(data:|blob:|https?:\/\/)/.test(value)) return value;
    return App.imageUrls[value] || '';
  }

  function dishMedia(dish, cls) {
    var url = imageUrlFor(dish.image);
    if (url) {
      return '<div class="dish-media ' + (cls || '') + '"><img src="' + ui.esc(url) + '" alt="' + ui.esc(dish.name) + '" loading="lazy"></div>';
    }
    return '<div class="dish-media placeholder ' + hueClass(dish.category + dish.name) + ' ' + (cls || '') + '">' +
      '<span class="food-emoji">' + ui.esc(dish.emoji || '🍽️') + '</span>' +
      '<span class="placeholder-dots" aria-hidden="true"></span>' +
    '</div>';
  }

  function itemMedia(item) {
    var dish = dishById(item.dishId);
    var url = dish ? imageUrlFor(dish.image) : '';
    if (url) {
      return '<div class="item-thumb"><img src="' + ui.esc(url) + '" alt="' + ui.esc(item.name) + '" loading="lazy"></div>';
    }
    return '<div class="item-thumb placeholder ' + hueClass((item.category || '') + item.name) + '"><span class="food-emoji">' + ui.esc(item.emoji || (dish && dish.emoji) || '🍽️') + '</span></div>';
  }

  function avatarFor(member, cls) {
    if (!member) return '';
    return '<span class="avatar ' + (cls || '') + '" style="--avatar-color:' + ui.esc(member.color || '#A66B45') + '">' + ui.esc(ui.initials(member.name)) + '</span>';
  }

  function memberName(id) {
    var m = memberById(id);
    return m ? m.name : '';
  }

  function itemByLines(item) {
    var names = [];
    if (item.addedByName) names.push(item.addedByName);
    (item.alsoBy || []).forEach(function (x) { if (x.name && names.indexOf(x.name) === -1) names.push(x.name); });
    return names;
  }

  function statusPill(meal) {
    var st = mealStatus(meal);
    return '<span class="status-pill ' + st.cls + '"><span class="dot"></span>' + st.label + '</span>';
  }

  function mealTabHTML(meal) {
    return '<button type="button" class="meal-tab ' + (App.meal === meal ? 'active' : '') + '" data-act="switch-meal" data-meal="' + meal + '">' +
      '<span>' + MEAL_LABELS[meal] + '</span>' +
      '<small>' + ui.esc(App.state.meals[meal].eatTime) + '</small>' +
    '</button>';
  }

  function categoryChips(categories, current, action) {
    return categories.map(function (cat) {
      return '<button type="button" class="chip ' + (current === cat ? 'active' : '') + '" data-act="' + action + '" data-category="' + ui.esc(cat) + '">' + ui.esc(cat) + '</button>';
    }).join('');
  }

  function heroArt() {
    return '<svg class="hero-svg" viewBox="0 0 230 170" fill="none" aria-hidden="true">' +
      '<circle cx="178" cy="38" r="27" fill="#F3D8AE" opacity=".85"/>' +
      '<path d="M36 29c9-7 18-6 24 1" stroke="#D8B48B" stroke-width="2.4" stroke-linecap="round" opacity=".8"/>' +
      '<path d="M27 48c6-5 12-5 17 0" stroke="#D8B48B" stroke-width="2.4" stroke-linecap="round" opacity=".55"/>' +
      '<path d="M176 28c8-8 18-8 26 0" stroke="#D8B48B" stroke-width="2.4" stroke-linecap="round" opacity=".65"/>' +
      '<ellipse cx="116" cy="148" rx="78" ry="11" fill="#E9D4BE" opacity=".8"/>' +
      '<g class="steam">' +
        '<path d="M94 66c-5-8 5-12 0-21" stroke="#C88B60" stroke-width="2.6" stroke-linecap="round" opacity=".55"/>' +
        '<path d="M116 64c-5-9 5-13 0-23" stroke="#C88B60" stroke-width="2.6" stroke-linecap="round" opacity=".7"/>' +
        '<path d="M138 66c-5-8 5-12 0-21" stroke="#C88B60" stroke-width="2.6" stroke-linecap="round" opacity=".45"/>' +
      '</g>' +
      '<path d="M53 94h128c0 34-27 56-64 56S53 128 53 94Z" fill="#FFFBF4" stroke="#A96B49" stroke-width="3"/>' +
      '<path d="M53 94h128" stroke="#A96B49" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M68 102c12-9 25-8 36 1s23 9 35 1 22-9 32-1" stroke="#E9B96E" stroke-width="4" stroke-linecap="round"/>' +
      '<path d="M83 112c10-6 18-6 27 0" stroke="#D98B5F" stroke-width="3.4" stroke-linecap="round"/>' +
      '<path d="M121 115c8-5 15-5 22 0" stroke="#7C9A6D" stroke-width="3.4" stroke-linecap="round"/>' +
      '<path d="M177 63 198 37" stroke="#9B6A48" stroke-width="3.2" stroke-linecap="round"/>' +
      '<path d="M185 66 207 41" stroke="#9B6A48" stroke-width="3.2" stroke-linecap="round"/>' +
      '<path d="M43 75c-9 4-12 13-8 22 9-1 15-7 16-16" fill="#A9B98D"/>' +
      '<path d="M40 84c-4 5-5 9-5 13" stroke="#6E8659" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M210 105c8 0 12 4 12 11-8 1-12-3-12-11Z" fill="#E8B677"/>' +
    '</svg>';
  }

  function localBanner() {
    if (App.mode !== 'local') return '';
    return '<div class="notice local-notice">' +
      '<span class="notice-badge">本地演示</span>' +
      '<span>数据只在本机，手机看不到。</span>' +
      '<button type="button" class="link-btn" data-act="local-info">怎么上线</button>' +
    '</div>';
  }

  function securityBanner() {
    if (App.mode !== 'cloud') return '';
    if (!App.state.settings.passcodeIsDefault) return '';
    return '<div class="notice warn-notice">' +
      '<span class="notice-badge">安全提醒</span>' +
      '<span>还在用初始口令，进入设置改一下更安心。</span>' +
      '<button type="button" class="link-btn" data-act="open-change-code">去修改</button>' +
    '</div>';
  }

  /* ------------------------------ 页面渲染 ------------------------------ */

  function renderHead() {
    var member = currentMember();
    var el = document.getElementById('app-head');
    if (!el) return;
    el.innerHTML =
      '<div class="app-head-inner">' +
        '<button type="button" class="brand" data-act="go-order">' +
          '<span class="brand-mark">' + ui.icon('bowl') + '</span>' +
          '<span class="brand-text"><strong>' + ui.esc(App.state.settings.familyName || '今天吃啥子') + '</strong><small>家庭点餐</small></span>' +
        '</button>' +
        '<div class="head-actions">' +
          '<button type="button" class="member-chip" data-act="pick-member" aria-label="切换家庭成员">' +
            (member ? avatarFor(member) : '') +
            '<span>' + ui.esc(member ? member.name : '选成员') + '</span>' +
            ui.icon('chevron') +
          '</button>' +
          '<button type="button" class="icon-btn" data-act="refresh" aria-label="刷新">' + ui.icon('refresh') + '</button>' +
        '</div>' +
      '</div>';
  }

  function navHTML() {
    var tabs = [
      ['order', '点餐', 'bowl'],
      ['menu', '菜单', 'menu'],
      ['history', '历史', 'clock'],
      ['settings', '设置', 'settings']
    ];
    return '<div class="nav-inner">' + tabs.map(function (t) {
      return '<button type="button" class="nav-item ' + (App.tab === t[0] ? 'active' : '') + '" data-act="switch-tab" data-tab="' + t[0] + '">' +
        ui.icon(t[2]) + '<span>' + t[1] + '</span>' +
      '</button>';
    }).join('') + '</div>';
  }

  function render(opts) {
    opts = opts || {};
    if (!App.state) return;
    var current = memberById(App.memberId);
    if (!current || !current.active) {
      var first = activeMembers()[0];
      App.memberId = first ? first.id : '';
      backend.setMemberId(App.memberId);
    }
    document.title = (App.state.settings.familyName || '今天吃啥子') + ' · 家庭点餐';
    document.body.classList.toggle('is-cloud', App.mode === 'cloud');
    document.body.classList.toggle('is-local', App.mode === 'local');
    renderHead();
    var nav = document.getElementById('nav');
    if (nav) nav.innerHTML = navHTML();
    var page = document.getElementById('page');
    if (!page) return;
    if (App.tab === 'order') page.innerHTML = orderHTML();
    else if (App.tab === 'menu') page.innerHTML = menuHTML();
    else if (App.tab === 'history') page.innerHTML = historyHTML();
    else page.innerHTML = settingsHTML();
    if (opts.scrollTop) global.scrollTo({ top: 0, behavior: 'smooth' });
    if (App.tab === 'history' && App.historyEntries === null && !App.historyLoading) {
      loadHistory();
    }
  }

  function renderPreserve() {
    var y = global.scrollY;
    render();
    global.scrollTo(0, y);
    if (ui.sheetOpen() && App.sheetKind === 'cart') refreshCartSheet();
    if (ui.sheetOpen() && App.sheetKind === 'member-picker') refreshMemberPickerSheet();
  }

  /* ------------------------------ 点餐页 ------------------------------ */

  function orderHTML() {
    var meal = App.meal;
    var m = App.state.meals[meal];
    var sum = summaryFor(meal);
    var dishes = (App.state.dishes || []).filter(function (d) {
      if (d.deleted || !d.enabled) return false;
      if (d.meals.indexOf(meal) === -1) return false;
      if (App.category !== '全部' && d.category !== App.category) return false;
      return true;
    }).sort(function (a, b) {
      var ca = App.state.settings.categories.indexOf(a.category);
      var cb = App.state.settings.categories.indexOf(b.category);
      if (ca !== cb) return ca - cb;
      return (a.sort || 0) - (b.sort || 0);
    });

    var categories = ['全部'].concat(App.state.settings.categories || []);
    var timeLeft = ui.timeLeftText(m.eatTime);
    var selectedCount = sum.count;
    var totalQty = sum.qty;

    var html = '';
    html += '<div class="order-top">';
    html += localBanner();
    html += securityBanner();
    html += '<section class="hero">' +
      '<div class="hero-copy">' +
        '<p class="hero-kicker">家庭厨房</p>' +
        '<h1>' + ui.esc(App.state.settings.familyName || '今天吃啥子') + '</h1>' +
        '<p class="hero-tag">' + ui.esc(App.state.settings.tagline || '吃好每一顿，开心每一天') + '</p>' +
        '<p class="hero-date">' + ui.esc(ui.dateFull(App.state.currentDate)) + '</p>' +
      '</div>' +
      '<div class="hero-art">' + heroArt() + '</div>' +
    '</section>';

    html += '<div class="meal-switch" role="tablist" aria-label="餐次">' +
      MEALS.map(mealTabHTML).join('') +
    '</div>';

    if (m.mode === 'order') {
      html += '<button type="button" class="out-teaser" data-act="set-mode-out">' +
        '<span class="out-teaser-icon">🥢</span>' +
        '<span class="out-teaser-text"><strong>今天不想做？</strong><small>出去吃点，休息一下</small></span>' +
        ui.icon('chevron') +
      '</button>';
    } else {
      html += outCardHTML(meal);
    }

    html += mealInfoHTML(meal);

    if (selectedCount && m.mode === 'order') {
      html += '<section class="selected-card">' +
        '<div class="selected-head">' +
          '<div><h2>本餐已选 <span class="pill-count">' + selectedCount + ' 道</span></h2><p>' + totalQty + ' 份 · ' + ui.money(sum.total) + '</p></div>' +
          '<button type="button" class="text-btn" data-act="open-cart">查看调整 ' + ui.icon('chevron') + '</button>' +
        '</div>' +
        '<div class="selected-scroll">' +
          itemsFor(meal).map(function (item) {
            return '<button type="button" class="selected-chip" data-act="open-cart">' +
              itemMedia(item) +
              '<span class="selected-chip-main"><strong>' + ui.esc(item.name) + '</strong><small>×' + item.qty + (item.note ? ' · ' + ui.esc(item.note) : '') + '</small></span>' +
            '</button>';
          }).join('') +
        '</div>' +
      '</section>';
    } else if (m.mode === 'order') {
      html += '<section class="empty-selected">' +
        '<span class="empty-selected-icon">🥢</span>' +
        '<div><strong>挑几道今天想吃的</strong><p>选好后点下面的“确认本餐”</p></div>' +
      '</section>';
    }

    if (m.mode === 'order') {
      html += '<section class="dish-section">' +
        '<div class="section-head">' +
          '<div><h2>今天想吃</h2><p>共 ' + dishes.length + ' 道可选</p></div>' +
          '<span class="mini-count" data-countdown="' + meal + '">' + (timeLeft.text || '') + '</span>' +
        '</div>' +
        '<div class="category-scroll">' + categoryChips(categories, App.category, 'set-category') + '</div>' +
        (dishes.length ? '<div class="dish-grid">' + dishes.map(dishCardHTML).join('') + '</div>' : emptyDishesHTML()) +
      '</section>';
      html += stickyCartHTML(meal);
    }
    html += '</div>';
    html += '<div class="page-bottom-space"></div>';
    return html;
  }

  function dishCardHTML(dish) {
    var item = itemsFor(App.meal).filter(function (i) { return i.dishId === dish.id; })[0];
    var selected = !!item;
    var names = item ? itemByLines(item) : [];
    return '<article class="dish-card ' + (selected ? 'selected' : '') + '">' +
      '<div class="dish-media-wrap">' + dishMedia(dish) +
        '<span class="dish-cat">' + ui.esc(dish.category) + '</span>' +
        (selected ? '<span class="selected-check">' + ui.icon('check') + '</span>' : '') +
      '</div>' +
      '<div class="dish-body">' +
        '<div class="dish-title-row"><h3>' + ui.esc(dish.name) + '</h3><span class="dish-price">' + ui.money(dish.price) + '</span></div>' +
        (dish.note ? '<p class="dish-note">' + ui.esc(dish.note) + '</p>' : '') +
        (item && item.note ? '<p class="dish-note user-note">备注：' + ui.esc(item.note) + '</p>' : '') +
        (names.length ? '<p class="dish-by">' + ui.esc(names.join('、')) + ' 点的</p>' : '') +
        '<div class="dish-actions">' +
          (selected ? stepperHTML(item) : '<button type="button" class="btn select-btn" data-act="item-add" data-meal="' + App.meal + '" data-dish="' + ui.esc(dish.id) + '">选择</button>') +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function stepperHTML(item) {
    return '<div class="inline-stepper">' +
      '<button type="button" class="step-btn" data-act="item-minus" data-item="' + ui.esc(item.id) + '" aria-label="减一份">' + ui.icon('minus') + '</button>' +
      '<span class="step-qty">' + item.qty + '</span>' +
      '<button type="button" class="step-btn" data-act="item-plus" data-item="' + ui.esc(item.id) + '" aria-label="加一份">' + ui.icon('plus') + '</button>' +
      '<button type="button" class="note-btn" data-act="item-note" data-item="' + ui.esc(item.id) + '" aria-label="写备注">' + ui.icon('note') + '</button>' +
    '</div>';
  }

  function emptyDishesHTML() {
    return '<div class="empty-block">' +
      '<div class="empty-emoji">🍳</div>' +
      '<h3>这个分类还没有菜</h3><p>去设置里添加一道，或者换个分类看看。</p>' +
      '<button type="button" class="btn ghost" data-act="switch-tab" data-tab="settings">去添加菜品</button>' +
    '</div>';
  }

  function outCardHTML(meal) {
    var m = App.state.meals[meal];
    return '<section class="out-card">' +
      '<div class="out-card-head">' +
        '<div class="out-icon">🥢</div>' +
        '<div><h2>这餐出去吃</h2><p>今天不做饭，换个地方尝尝</p></div>' +
        statusPill(meal) +
      '</div>' +
      '<div class="out-fields">' +
        '<label class="field"><span>去哪吃 / 想吃什么</span><input type="text" maxlength="80" value="' + ui.esc(m.outNote || '') + '" data-field="out-note" placeholder="例如：楼下小馆子"></label>' +
        '<label class="field"><span>大概花费</span><div class="input-prefix"><span>¥</span><input type="number" min="0" step="0.01" inputmode="decimal" value="' + (Number(m.outCost) || 0) + '" data-field="out-cost"></div></label>' +
      '</div>' +
      '<div class="out-actions">' +
        '<button type="button" class="btn ghost small" data-act="set-mode-order">改回在家吃</button>' +
        (m.status === 'confirmed'
          ? '<button type="button" class="btn soft small" data-act="unconfirm-meal" data-meal="' + meal + '">取消确认</button>'
          : '<button type="button" class="btn primary small" data-act="confirm-meal" data-meal="' + meal + '">确认这餐</button>') +
      '</div>' +
    '</section>';
  }

  function mealInfoHTML(meal) {
    var m = App.state.meals[meal];
    var timeLeft = ui.timeLeftText(m.eatTime);
    var isOut = m.mode === 'out';
    return '<section class="card meal-info">' +
      '<div class="meal-info-head">' +
        '<div><h2>' + MEAL_LABELS[meal] + ' · ' + (isOut ? '出去吃' : '在家吃') + '</h2><p class="countdown ' + (timeLeft.late ? 'late' : timeLeft.soon ? 'soon' : '') + '" data-countdown="' + meal + '">' + ui.esc(timeLeft.text) + '</p></div>' +
        statusPill(meal) +
      '</div>' +
      '<div class="meal-info-grid">' +
        '<div class="info-block">' +
          '<span class="info-label">' + ui.icon('users') + ' 就餐人数</span>' +
          '<div class="number-stepper">' +
            '<button type="button" class="step-btn" data-act="diners-minus" data-meal="' + meal + '" aria-label="减少人数">' + ui.icon('minus') + '</button>' +
            '<strong>' + m.diners + '</strong><span>人</span>' +
            '<button type="button" class="step-btn" data-act="diners-plus" data-meal="' + meal + '" aria-label="增加人数">' + ui.icon('plus') + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="info-block">' +
          '<span class="info-label">' + ui.icon('clock') + ' 预计吃饭</span>' +
          '<label class="time-field"><input type="time" value="' + ui.esc(m.eatTime) + '" data-field="eat-time" data-meal="' + meal + '"></label>' +
        '</div>' +
      '</div>' +
      (isOut ? '' :
        '<div class="taste-block">' +
          '<div class="taste-row"><span class="taste-label">辣度</span><div class="chip-row">' +
            core.SPICE_OPTIONS.map(function (x) {
              return '<button type="button" class="chip tiny ' + (m.spice === x ? 'active' : '') + '" data-act="set-spice" data-meal="' + meal + '" data-value="' + ui.esc(x) + '">' + ui.esc(x) + '</button>';
            }).join('') +
          '</div></div>' +
          '<div class="taste-row"><span class="taste-label">口味</span><div class="chip-row">' +
            core.FLAVOR_OPTIONS.map(function (x) {
              return '<button type="button" class="chip tiny ' + (m.flavor === x ? 'active' : '') + '" data-act="set-flavor" data-meal="' + meal + '" data-value="' + ui.esc(x) + '">' + ui.esc(x) + '</button>';
            }).join('') +
          '</div></div>' +
        '</div>') +
      (m.status === 'confirmed' ? '<p class="confirmed-hint">' + ui.icon('check') + ' 已确认，做饭的人能看到。继续加菜会自动回到“点单中”。</p>' : '') +
    '</section>';
  }

  function stickyCartHTML(meal) {
    var sum = summaryFor(meal);
    var m = App.state.meals[meal];
    var confirmed = m.status === 'confirmed';
    return '<div class="sticky-cart">' +
      '<button type="button" class="cart-summary" data-act="open-cart" aria-label="查看已选菜品">' +
        '<span class="cart-count">' + (sum.count ? sum.count + ' 道' : '还没选菜') + '</span>' +
        '<span class="cart-total">' + ui.money(sum.total) + '</span>' +
        '<span class="cart-sub">' + m.diners + ' 人 · ' + ui.esc(m.eatTime) + ' 开饭</span>' +
      '</button>' +
      '<button type="button" class="btn primary confirm-btn ' + (confirmed ? 'confirmed' : '') + '" data-act="' + (confirmed ? 'unconfirm-meal' : 'confirm-meal') + '" data-meal="' + meal + '" ' + (!sum.count && !confirmed ? 'disabled' : '') + '>' +
        (confirmed ? ui.icon('check') + ' 已确认' : '确认本餐') +
      '</button>' +
    '</div>';
  }

  /* ------------------------------ 今日菜单页 ------------------------------ */

  function menuHTML() {
    var totalItems = 0;
    var totalPrice = 0;
    MEALS.forEach(function (meal) {
      var sum = summaryFor(meal);
      totalItems += sum.count;
      totalPrice += sum.total;
    });
    var html = '<div class="page-inner">' +
      '<div class="page-title">' +
        '<div><p class="eyebrow">' + ui.esc(ui.dateRelative(App.state.currentDate)) + ' · ' + ui.esc(ui.weekday(App.state.currentDate)) + '</p><h1>今日菜单</h1></div>' +
        '<div class="title-stat"><strong>' + totalItems + '</strong><span>道菜</span><em>' + ui.money(totalPrice) + '</em></div>' +
      '</div>' +
      localBanner() + securityBanner();
    MEALS.forEach(function (meal) {
      html += menuMealCardHTML(meal);
    });
    html += '</div><div class="page-bottom-space"></div>';
    return html;
  }

  function menuMealCardHTML(meal) {
    var m = App.state.meals[meal];
    var sum = summaryFor(meal);
    var st = mealStatus(meal);
    var items = itemsFor(meal);
    var html = '<section class="card menu-meal ' + st.cls + '">' +
      '<div class="menu-meal-head">' +
        '<div class="menu-meal-title"><span class="meal-dot"></span><h2>' + MEAL_LABELS[meal] + '</h2>' + statusPill(meal) + '</div>' +
        '<div class="menu-meal-meta"><span>' + m.diners + ' 人</span><span>' + ui.esc(m.eatTime) + '</span>' + (m.mode === 'order' ? '<span>' + ui.esc(m.spice) + ' · ' + ui.esc(m.flavor) + '</span>' : '') + '</div>' +
      '</div>';

    if (m.mode === 'out') {
      html += '<div class="menu-out">' +
        '<span class="menu-out-icon">🥢</span>' +
        '<div><strong>出去吃</strong><p>' + (m.outNote ? ui.esc(m.outNote) : '今天不做饭，出去吃点') + '</p></div>' +
        '<span class="menu-out-cost">' + (Number(m.outCost) ? ui.money(m.outCost) : '') + '</span>' +
      '</div>';
    } else if (!items.length) {
      html += '<div class="menu-empty"><p>还没点菜</p><button type="button" class="text-btn" data-act="go-order" data-meal="' + meal + '">去点餐 ' + ui.icon('chevron') + '</button></div>';
    } else {
      html += '<div class="menu-items">' + items.map(function (item) {
        var names = itemByLines(item);
        return '<div class="menu-item">' +
          itemMedia(item) +
          '<div class="menu-item-main">' +
            '<div class="menu-item-name"><strong>' + ui.esc(item.name) + '</strong><span>×' + item.qty + '</span></div>' +
            (item.note ? '<p class="menu-item-note">' + ui.esc(item.note) + '</p>' : '') +
            (names.length ? '<p class="menu-item-by">' + ui.esc(names.join('、')) + ' 点的</p>' : '') +
          '</div>' +
          '<div class="menu-item-price">' + ui.money((Number(item.price) || 0) * item.qty) + '</div>' +
        '</div>';
      }).join('') + '</div>';
    }

    html += '<div class="menu-meal-foot">' +
      '<div class="menu-total"><span>合计</span><strong>' + ui.money(sum.total) + '</strong></div>' +
      '<div class="menu-meal-actions">' +
        (m.status === 'confirmed'
          ? '<button type="button" class="btn ghost small" data-act="unconfirm-meal" data-meal="' + meal + '">取消确认</button>'
          : (m.mode === 'order' && items.length ? '<button type="button" class="btn soft small" data-act="confirm-meal" data-meal="' + meal + '">确认本餐</button>' : '')) +
        '<button type="button" class="btn ghost small" data-act="go-order" data-meal="' + meal + '">' + (m.mode === 'out' ? '调整' : '调整菜单') + '</button>' +
      '</div>' +
    '</div>';

    if (m.status === 'confirmed' && m.mode === 'order') {
      html += '<p class="menu-confirmed-line">' + ui.icon('check') + ' 已确认' + (m.confirmedAt ? ' · ' + ui.esc(new Date(m.confirmedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })) : '') + '</p>';
    }
    html += '</section>';
    return html;
  }

  /* ------------------------------ 历史页 ------------------------------ */

  function historyHTML() {
    var html = '<div class="page-inner">' +
      '<div class="page-title"><div><p class="eyebrow">一周吃了什么，都记着</p><h1>点餐历史</h1></div></div>' +
      localBanner();
    if (App.historyLoading) {
      html += '<div class="skeleton-list"><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div></div>';
    } else if (!App.historyEntries || !App.historyEntries.length) {
      html += '<div class="empty-block big">' +
        '<div class="empty-emoji">📖</div><h3>还没有历史记录</h3><p>今天点完餐、确认之后，就会记在这里。</p>' +
        '<button type="button" class="btn primary" data-act="go-order">去点今天的菜</button>' +
      '</div>';
    } else {
      App.historyEntries.forEach(function (entry) {
        html += historyDayHTML(entry);
      });
    }
    html += '</div><div class="page-bottom-space"></div>';
    return html;
  }

  function historyDayHTML(entry) {
    var dayTotal = 0;
    var dayCount = 0;
    var mealsHTML = '';
    MEALS.forEach(function (meal) {
      var m = entry.meals && entry.meals[meal];
      var items = (entry.items || []).filter(function (i) { return i.meal === meal; });
      if (!m) return;
      var isOut = m.mode === 'out';
      if (!items.length && !isOut) return;
      var total = 0;
      items.forEach(function (i) { total += (Number(i.price) || 0) * i.qty; });
      if (isOut) total = Number(m.outCost) || 0;
      dayTotal += total;
      dayCount += items.length;
      mealsHTML += '<div class="history-meal">' +
        '<div class="history-meal-head">' +
          '<div><strong>' + MEAL_LABELS[meal] + '</strong><span>' + m.diners + ' 人 · ' + ui.esc(m.eatTime || '') + '</span></div>' +
          '<span class="history-total">' + ui.money(total) + '</span>' +
        '</div>' +
        (isOut
          ? '<p class="history-dish-line">出去吃' + (m.outNote ? ' · ' + ui.esc(m.outNote) : '') + '</p>'
          : '<p class="history-dish-line">' + items.map(function (i) { return ui.esc(i.name) + ' ×' + i.qty; }).join('、') + '</p>') +
        '<div class="history-meal-foot">' +
          '<span>' + (isOut ? '出去吃' : (m.spice || '') + ' · ' + (m.flavor || '')) + '</span>' +
          (items.length ? '<button type="button" class="text-btn" data-act="repeat-meal" data-date="' + ui.esc(entry.date) + '" data-meal="' + meal + '">再来一单 ' + ui.icon('copy') + '</button>' : '') +
        '</div>' +
      '</div>';
    });
    if (!mealsHTML) return '';
    return '<section class="history-day">' +
      '<div class="history-day-head">' +
        '<div><h2>' + ui.esc(ui.dateRelative(entry.date)) + '</h2><p>' + ui.esc(ui.dateShort(entry.date)) + ' · ' + ui.esc(ui.weekday(entry.date)) + '</p></div>' +
        '<div class="history-day-stat"><strong>' + dayCount + '</strong><span>道 · ' + ui.money(dayTotal) + '</span></div>' +
      '</div>' +
      mealsHTML +
    '</section>';
  }

  function loadHistory() {
    if (App.historyLoading) return;
    App.historyLoading = true;
    render();
    backend.handle('history.list', { limit: 60 }).then(function (res) {
      App.historyEntries = res.entries || [];
      if (res.state) App.state = res.state;
      App.historyLoading = false;
      if (App.tab === 'history') renderPreserve();
    }).catch(function (err) {
      App.historyLoading = false;
      App.historyEntries = [];
      handleError(err);
      if (App.tab === 'history') render();
    });
  }

  /* ------------------------------ 设置页 ------------------------------ */

  function settingsHTML() {
    var members = (App.state.members || []).slice().sort(function (a, b) {
      if (a.active !== b.active) return a.active ? -1 : 1;
      return 0;
    });
    var categories = ['全部'].concat(App.state.settings.categories || []);
    var dishList = (App.state.dishes || []).filter(function (d) {
      if (App.settingsMeal !== 'all' && d.meals.indexOf(App.settingsMeal) === -1) return false;
      if (App.settingsCategory !== '全部' && d.category !== App.settingsCategory) return false;
      return true;
    }).sort(function (a, b) {
      if (!!a.deleted !== !!b.deleted) return a.deleted ? 1 : -1;
      if (!!a.enabled !== !!b.enabled) return a.enabled ? -1 : 1;
      var ca = App.state.settings.categories.indexOf(a.category);
      var cb = App.state.settings.categories.indexOf(b.category);
      if (ca !== cb) return ca - cb;
      return (a.sort || 0) - (b.sort || 0);
    });

    var html = '<div class="page-inner">' +
      '<div class="page-title"><div><p class="eyebrow">把家里的菜单，改成你家的样子</p><h1>设置</h1></div></div>' +
      localBanner() +
      '<section class="card settings-card">' +
        '<div class="section-head"><div><h2>家庭资料</h2><p>会显示在首页和顶部</p></div></div>' +
        '<form data-form="family" class="stack-form">' +
          '<label class="field"><span>菜单标题（默认“今天吃啥子”）</span><input name="familyName" maxlength="20" value="' + ui.esc(App.state.settings.familyName) + '" required></label>' +
          '<label class="field"><span>一句话</span><input name="tagline" maxlength="40" value="' + ui.esc(App.state.settings.tagline || '') + '"></label>' +
          '<button type="submit" class="btn soft small align-self-start">保存资料</button>' +
        '</form>' +
        '<div class="current-member-row">' +
          '<div class="row-main">' + avatarFor(currentMember()) + '<div><strong>当前身份：' + ui.esc(currentMember() ? currentMember().name : '未选择') + '</strong><p>每道菜会记下是谁点的</p></div></div>' +
          '<button type="button" class="btn ghost small" data-act="pick-member">切换</button>' +
        '</div>' +
      '</section>' +

      '<section class="card settings-card">' +
        '<div class="section-head"><div><h2>家庭成员</h2><p>点单时选自己的名字</p></div><button type="button" class="btn soft small" data-act="add-member">' + ui.icon('plus') + ' 添加</button></div>' +
        '<div class="member-list">' +
          members.map(function (m) {
            return '<button type="button" class="member-row ' + (m.active ? '' : 'inactive') + '" data-act="edit-member" data-member="' + ui.esc(m.id) + '">' +
              avatarFor(m) +
              '<span class="member-row-main"><strong>' + ui.esc(m.name) + (m.id === App.memberId ? '<span class="member-badge">当前</span>' : '') + '</strong><small>' + (m.active ? '可以点单' : '已停用') + '</small></span>' +
              ui.icon('edit') +
            '</button>';
          }).join('') +
        '</div>' +
      '</section>' +

      '<section class="card settings-card">' +
        '<div class="section-head"><div><h2>菜品管理</h2><p>共 ' + (App.state.dishes || []).filter(function (d) { return !d.deleted; }).length + ' 道，点一下就能改</p></div><button type="button" class="btn primary small" data-act="add-dish">' + ui.icon('plus') + ' 添加菜品</button></div>' +
        '<div class="settings-filters">' +
          '<div class="mini-tabs">' +
            '<button type="button" class="mini-tab ' + (App.settingsMeal === 'all' ? 'active' : '') + '" data-act="settings-meal" data-meal="all">全部</button>' +
            MEALS.map(function (meal) {
              return '<button type="button" class="mini-tab ' + (App.settingsMeal === meal ? 'active' : '') + '" data-act="settings-meal" data-meal="' + meal + '">' + MEAL_LABELS[meal] + '</button>';
            }).join('') +
          '</div>' +
          '<div class="category-scroll small">' + categoryChips(categories, App.settingsCategory, 'settings-category') + '</div>' +
        '</div>' +
        '<div class="dish-manage-list">' +
          (dishList.length ? dishList.map(dishManageRowHTML).join('') : '<div class="empty-inline">这个筛选下还没有菜</div>') +
        '</div>' +
      '</section>' +

      '<section class="card settings-card">' +
        '<div class="section-head"><div><h2>默认餐次时间</h2><p>新的一天会按这个时间开始</p></div></div>' +
        '<form data-form="defaults" class="defaults-form">' +
          MEALS.map(function (meal) {
            var def = App.state.settings.mealDefaults[meal] || { time: '12:00', diners: 3 };
            return '<div class="default-row">' +
              '<div class="default-meal"><strong>' + MEAL_LABELS[meal] + '</strong><small>' + ui.esc(meal === 'breakfast' ? '早上' : meal === 'lunch' ? '中午' : '晚上') + '</small></div>' +
              '<label class="mini-field"><span>时间</span><input type="time" name="time_' + meal + '" value="' + ui.esc(def.time) + '"></label>' +
              '<label class="mini-field"><span>人数</span><input type="number" min="1" max="20" name="diners_' + meal + '" value="' + def.diners + '"></label>' +
            '</div>';
          }).join('') +
          '<button type="submit" class="btn soft small align-self-start">保存默认值</button>' +
        '</form>' +
      '</section>' +

      '<section class="card settings-card">' +
        '<div class="section-head"><div><h2>安全与数据</h2><p>' + (App.mode === 'cloud' ? '口令在服务端校验' : '本地演示不需要口令') + '</p></div></div>' +
        '<div class="settings-actions">' +
          (App.mode === 'cloud' ? '<button type="button" class="settings-action" data-act="open-change-code">' + ui.icon('lock') + '<span><strong>修改家庭口令</strong><small>4-8 位数字</small></span>' + ui.icon('chevron') + '</button>' : '') +
          '<button type="button" class="settings-action" data-act="export-data">' + ui.icon('download') + '<span><strong>导出备份</strong><small>下载一份 JSON，换手机也不怕</small></span>' + ui.icon('chevron') + '</button>' +
          (App.mode === 'local' ? '<button type="button" class="settings-action danger" data-act="reset-local">' + ui.icon('trash') + '<span><strong>清空本地演示数据</strong><small>恢复到最初的示例菜单</small></span>' + ui.icon('chevron') + '</button>' : '') +
          (App.mode === 'cloud' ? '<button type="button" class="settings-action" data-act="clear-device-code">' + ui.icon('logout') + '<span><strong>退出本机口令</strong><small>下次打开需要重新输入</small></span>' + ui.icon('chevron') + '</button>' : '') +
        '</div>' +
      '</section>' +

      '<section class="card settings-card about-card">' +
        '<div class="about-logo">' + ui.icon('bowl') + '</div>' +
        '<div><h3>今天吃啥子 <span>v' + ui.esc(VERSION) + '</span></h3><p>' + (App.mode === 'cloud' ? '云端同步 · 家人手机都能点' : '本地演示 · 数据只在这台设备') + '</p></div>' +
        '<p class="about-note">好好吃饭，是家里最小也最重要的事。</p>' +
      '</section>' +
      '</div><div class="page-bottom-space"></div>';
    return html;
  }

  function dishManageRowHTML(dish) {
    var status = dish.deleted ? '已删除' : dish.enabled ? '启用中' : '已停用';
    return '<div class="manage-row ' + (!dish.enabled || dish.deleted ? 'disabled' : '') + '">' +
      '<button type="button" class="manage-main" data-act="edit-dish" data-dish="' + ui.esc(dish.id) + '">' +
        (dish.image && imageUrlFor(dish.image)
          ? '<span class="manage-thumb"><img src="' + ui.esc(imageUrlFor(dish.image)) + '" alt=""></span>'
          : '<span class="manage-thumb placeholder ' + hueClass(dish.category + dish.name) + '"><span class="food-emoji">' + ui.esc(dish.emoji || '🍽️') + '</span></span>') +
        '<span class="manage-info"><strong>' + ui.esc(dish.name) + '</strong><small>' + ui.esc(dish.category) + ' · ' + ui.money(dish.price) + ' · ' + status + '</small></span>' +
        ui.icon('chevron') +
      '</button>' +
      '<button type="button" class="switch ' + (dish.enabled && !dish.deleted ? 'on' : '') + '" data-act="toggle-dish" data-dish="' + ui.esc(dish.id) + '" aria-label="启用或停用" aria-pressed="' + (dish.enabled && !dish.deleted ? 'true' : 'false') + '"><span></span></button>' +
    '</div>';
  }

  /* ------------------------------ 弹层 ------------------------------ */

  function openMemberPicker() {
    var members = activeMembers();
    App.sheetKind = 'member-picker';
    ui.openSheet({
      title: '今天是谁在点菜？',
      subtitle: '选一个名字，点的菜会记在你名下',
      body: memberPickerBody(members),
      footer: '<button type="button" class="btn ghost" data-act="add-member">' + ui.icon('plus') + ' 添加成员</button>' +
        '<button type="button" class="btn soft" data-act="close-sheet">先看看</button>',
      onClose: function () { App.sheetKind = 'none'; }
    });
  }

  function memberPickerBody(members) {
    if (!members.length) {
      return '<div class="empty-block"><div class="empty-emoji">👨‍👩‍👧</div><h3>还没有家庭成员</h3><p>先添加一个名字吧。</p><button type="button" class="btn primary" data-act="add-member">添加成员</button></div>';
    }
    return '<div class="member-picker-grid">' + members.map(function (m) {
      return '<button type="button" class="member-pick ' + (m.id === App.memberId ? 'active' : '') + '" data-act="select-member" data-member="' + ui.esc(m.id) + '">' +
        avatarFor(m) + '<strong>' + ui.esc(m.name) + '</strong>' +
        (m.id === App.memberId ? '<span class="picker-check">' + ui.icon('check') + '</span>' : '') +
      '</button>';
    }).join('') + '</div>';
  }

  function refreshMemberPickerSheet() {
    var body = document.querySelector('#sheet-root .sheet-body');
    if (body) body.innerHTML = memberPickerBody(activeMembers());
  }

  function openCart() {
    if (!App.state) return;
    App.sheetKind = 'cart';
    App.returnToCart = false;
    var meal = App.meal;
    var sum = summaryFor(meal);
    var m = App.state.meals[meal];
    ui.openSheet({
      title: MEAL_LABELS[meal] + '已选',
      subtitle: m.diners + ' 人 · ' + m.spice + ' · ' + m.flavor + ' · ' + m.eatTime + ' 开饭',
      body: cartBody(),
      footer: cartFooterHTML(),
      onClose: function () { App.sheetKind = 'none'; }
    });
  }

  function cartBody() {
    var meal = App.meal;
    var items = itemsFor(meal);
    if (!items.length) {
      return '<div class="empty-block"><div class="empty-emoji">🍽️</div><h3>本餐还没选菜</h3><p>回去挑几道想吃的吧。</p></div>';
    }
    return '<div class="cart-list">' + items.map(function (item) {
      var names = itemByLines(item);
      return '<div class="cart-row">' +
        itemMedia(item) +
        '<div class="cart-main">' +
          '<div class="cart-name"><strong>' + ui.esc(item.name) + '</strong><span>' + ui.money((Number(item.price) || 0) * item.qty) + '</span></div>' +
          (item.note ? '<p class="cart-note">' + ui.esc(item.note) + '</p>' : '') +
          (names.length ? '<p class="cart-by">' + ui.esc(names.join('、')) + ' 点的</p>' : '') +
          '<div class="cart-controls">' +
            '<div class="inline-stepper">' +
              '<button type="button" class="step-btn" data-act="item-minus" data-item="' + ui.esc(item.id) + '">' + ui.icon('minus') + '</button>' +
              '<span class="step-qty">' + item.qty + '</span>' +
              '<button type="button" class="step-btn" data-act="item-plus" data-item="' + ui.esc(item.id) + '">' + ui.icon('plus') + '</button>' +
            '</div>' +
            '<button type="button" class="text-btn small" data-act="item-note" data-item="' + ui.esc(item.id) + '">' + (item.note ? '改备注' : '写备注') + '</button>' +
            '<button type="button" class="icon-btn danger" data-act="item-remove" data-item="' + ui.esc(item.id) + '" aria-label="移除">' + ui.icon('trash') + '</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('') + '</div>';
  }

  function cartFooterHTML() {
    var meal = App.meal;
    var sum = summaryFor(meal);
    var m = App.state.meals[meal];
    return '<div class="cart-foot-inner">' +
      '<div class="cart-foot-total"><span>合计</span><strong>' + ui.money(sum.total) + '</strong><small>' + sum.count + ' 道 · ' + sum.qty + ' 份</small></div>' +
      '<div class="cart-foot-actions">' +
        '<button type="button" class="btn ghost small" data-act="clear-meal" data-meal="' + meal + '">清空</button>' +
        (m.status === 'confirmed'
          ? '<button type="button" class="btn soft" data-act="unconfirm-meal" data-meal="' + meal + '">取消确认</button>'
          : '<button type="button" class="btn primary" data-act="confirm-meal" data-meal="' + meal + '" ' + (!sum.count ? 'disabled' : '') + '>确认本餐</button>') +
      '</div>' +
    '</div>';
  }

  function refreshCartSheet() {
    var sheet = document.querySelector('#sheet-root .sheet');
    if (!sheet) return;
    var body = sheet.querySelector('.sheet-body');
    var foot = sheet.querySelector('.sheet-foot');
    if (body) body.innerHTML = cartBody();
    if (foot) foot.innerHTML = cartFooterHTML();
  }

  function openItemNote(itemId) {
    var item = (App.state.items || []).filter(function (i) { return i.id === itemId; })[0];
    if (!item) return;
    App.sheetKind = 'note';
    ui.openSheet({
      title: '给这道菜写个备注',
      subtitle: item.name,
      body: '<form data-form="item-note" data-item="' + ui.esc(item.id) + '">' +
        '<label class="field"><span>备注（最多 80 字）</span><textarea name="note" rows="3" maxlength="80" placeholder="例如：少盐、不要香菜、给孩子的那份不辣">' + ui.esc(item.note || '') + '</textarea></label>' +
        '<p class="form-hint">备注会跟着这道菜，做饭的人能看到。</p>' +
        '<div class="form-actions"><button type="submit" class="btn primary">保存备注</button><button type="button" class="btn ghost" data-act="close-sheet">取消</button></div>' +
      '</form>',
      onClose: function () { App.sheetKind = 'none'; }
    });
    setTimeout(function () {
      var ta = document.querySelector('#sheet-root textarea');
      if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
    }, 60);
  }

  function openDishEditor(dishId) {
    var dish = dishId ? dishById(dishId) : null;
    var isNew = !dish;
    App.editingDishId = dishId || null;
    App.pendingImageFile = null;
    App.pendingRemoveImage = false;
    if (!dish) {
      dish = {
        id: '',
        name: '',
        category: App.settingsCategory !== '全部' ? App.settingsCategory : (App.state.settings.categories[0] || '素菜'),
        meals: [App.settingsMeal !== 'all' ? App.settingsMeal : 'lunch'],
        price: 0,
        emoji: '🍽️',
        image: '',
        note: '',
        enabled: true
      };
    }
    var emojis = ['🍽️', '🍅', '🥔', '🥦', '🥬', '🍆', '🍄', '🥘', '🍖', '🍗', '🥩', '🍲', '🍚', '🥣', '🍜', '🍳', '🥟', '🥛', '🍊', '🍋', '🍤', '🌶️', '🥕', '🍠'];
    var imageUrl = imageUrlFor(dish.image);
    App.sheetKind = 'dish';
    ui.openSheet({
      title: isNew ? '添加一道菜' : '编辑菜品',
      subtitle: isNew ? '填好后就会出现在菜单里' : '改完记得保存',
      wide: true,
      body: '<form data-form="dish" data-dish="' + ui.esc(dish.id || '') + '" class="dish-form">' +
        '<div class="image-editor">' +
          '<div class="image-preview" id="dish-image-preview">' +
            (imageUrl
              ? '<img src="' + ui.esc(imageUrl) + '" alt="">'
              : '<div class="image-placeholder ' + hueClass(dish.category + dish.name) + '"><span class="food-emoji">' + ui.esc(dish.emoji || '🍽️') + '</span><small>还没有图片</small></div>') +
          '</div>' +
          '<div class="image-actions">' +
            '<label class="btn soft small file-btn">' + ui.icon('camera') + ' 选择图片<input type="file" accept="image/*" id="dish-image-input" hidden></label>' +
            '<button type="button" class="btn ghost small" data-act="remove-dish-image">移除图片</button>' +
            '<p class="form-hint">会自动压缩，手机拍的也能传。</p>' +
          '</div>' +
        '</div>' +
        '<div class="form-grid">' +
          '<label class="field span-2"><span>菜名</span><input name="name" maxlength="30" value="' + ui.esc(dish.name) + '" placeholder="例如：西红柿炒鸡蛋" required></label>' +
          '<label class="field"><span>分类</span><input name="category" list="category-options" maxlength="12" value="' + ui.esc(dish.category) + '" placeholder="素菜"><datalist id="category-options">' + (App.state.settings.categories || []).map(function (c) { return '<option value="' + ui.esc(c) + '">'; }).join('') + '</datalist></label>' +
          '<label class="field"><span>价格（元）</span><input name="price" type="number" min="0" step="0.01" inputmode="decimal" value="' + (Number(dish.price) || 0) + '"></label>' +
          '<label class="field span-2"><span>小图标</span><select name="emoji">' + emojis.map(function (e) { return '<option value="' + e + '" ' + (e === dish.emoji ? 'selected' : '') + '>' + e + '</option>'; }).join('') + '</select></label>' +
          '<div class="field span-2"><span>供应餐次</span><div class="check-row">' +
            MEALS.map(function (meal) {
              return '<label class="check-chip"><input type="checkbox" name="meals" value="' + meal + '" ' + (dish.meals.indexOf(meal) !== -1 ? 'checked' : '') + '><span>' + MEAL_LABELS[meal] + '</span></label>';
            }).join('') +
          '</div></div>' +
          '<label class="field span-2"><span>一句话介绍 / 做法备注（可选）</span><textarea name="note" rows="2" maxlength="80" placeholder="例如：孩子爱吃，少放盐">' + ui.esc(dish.note || '') + '</textarea></label>' +
          '<label class="toggle-field span-2"><input type="checkbox" name="enabled" ' + (dish.enabled !== false ? 'checked' : '') + '><span class="switch-visual"></span><span>在菜单里启用这道菜</span></label>' +
        '</div>' +
        '<p class="form-error" data-form-error></p>' +
        '<div class="form-actions sticky-form-actions">' +
          (isNew ? '' : '<button type="button" class="btn ghost danger" data-act="delete-dish" data-dish="' + ui.esc(dish.id) + '">删除</button>') +
          '<button type="button" class="btn ghost" data-act="close-sheet">取消</button>' +
          '<button type="submit" class="btn primary" data-submit-dish>保存菜品</button>' +
        '</div>' +
      '</form>',
      onClose: function () {
        App.sheetKind = 'none';
        App.pendingImageFile = null;
        App.pendingRemoveImage = false;
      },
      onMount: function (root) {
        var input = root.querySelector('#dish-image-input');
        if (!input) return;
        input.addEventListener('change', function () {
          var file = input.files && input.files[0];
          if (!file) return;
          if (!/^image\//.test(file.type)) { ui.toast('请选择图片文件', 'error'); return; }
          if (file.size > 15 * 1024 * 1024) { ui.toast('原图超过 15MB，请换一张', 'error'); return; }
          App.pendingImageFile = file;
          App.pendingRemoveImage = false;
          var preview = root.querySelector('#dish-image-preview');
          if (preview) {
            var url = URL.createObjectURL(file);
            preview.innerHTML = '<img src="' + url + '" alt="预览">';
          }
          var err = root.querySelector('[data-form-error]');
          if (err) err.textContent = '';
        });
      }
    });
  }

  function openMemberEditor(memberId) {
    var member = memberId ? memberById(memberId) : null;
    var isNew = !member;
    App.editingMemberId = memberId || null;
    if (!member) {
      member = { id: '', name: '', color: core.MEMBER_COLORS[(App.state.members || []).length % core.MEMBER_COLORS.length], active: true };
    }
    App.sheetKind = 'member';
    ui.openSheet({
      title: isNew ? '添加家庭成员' : '编辑成员',
      subtitle: '名字会显示在点的菜旁边',
      body: '<form data-form="member" data-member="' + ui.esc(member.id || '') + '">' +
        '<label class="field"><span>名字</span><input name="name" maxlength="12" value="' + ui.esc(member.name) + '" placeholder="例如：爸爸" required></label>' +
        '<div class="field"><span>头像颜色</span><div class="color-row">' +
          core.MEMBER_COLORS.map(function (c) {
            return '<label class="color-dot" style="--dot:' + c + '"><input type="radio" name="color" value="' + c + '" ' + (c === member.color ? 'checked' : '') + '><span></span></label>';
          }).join('') +
        '</div></div>' +
        (!isNew ? '<label class="toggle-field"><input type="checkbox" name="active" ' + (member.active ? 'checked' : '') + '><span class="switch-visual"></span><span>启用这个成员</span></label>' : '') +
        '<p class="form-error" data-form-error></p>' +
        '<div class="form-actions">' +
          (!isNew ? '<button type="button" class="btn ghost danger" data-act="delete-member" data-member="' + ui.esc(member.id) + '">删除</button>' : '') +
          '<button type="button" class="btn ghost" data-act="close-sheet">取消</button>' +
          '<button type="submit" class="btn primary">保存</button>' +
        '</div>' +
      '</form>',
      onClose: function () { App.sheetKind = 'none'; }
    });
  }

  function openChangeCode() {
    App.sheetKind = 'code';
    ui.openSheet({
      title: '修改家庭口令',
      subtitle: '4-8 位数字，家人都要重新输入',
      body: '<form data-form="code">' +
        '<label class="field"><span>当前口令</span><input name="oldCode" type="password" inputmode="numeric" maxlength="8" autocomplete="current-password" required></label>' +
        '<label class="field"><span>新口令</span><input name="newCode" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password" required></label>' +
        '<label class="field"><span>再输一次</span><input name="confirmCode" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password" required></label>' +
        '<p class="form-error" data-form-error></p>' +
        '<div class="form-actions"><button type="button" class="btn ghost" data-act="close-sheet">取消</button><button type="submit" class="btn primary">保存新口令</button></div>' +
      '</form>',
      onClose: function () { App.sheetKind = 'none'; }
    });
  }

  function openRepeatSheet(date, sourceMeal) {
    var entry = (App.historyEntries || []).filter(function (e) { return e.date === date; })[0];
    var sourceItems = entry ? (entry.items || []).filter(function (i) { return i.meal === sourceMeal; }) : [];
    App.sheetKind = 'repeat';
    ui.openSheet({
      title: '再来一单',
      subtitle: ui.dateRelative(date) + '的' + MEAL_LABELS[sourceMeal],
      body: '<div class="repeat-source">' +
        sourceItems.map(function (i) { return '<span class="repeat-dish">' + ui.esc(i.name) + ' ×' + i.qty + '</span>'; }).join('') +
      '</div>' +
      '<p class="form-hint">会追加到今天的目标餐次，不会覆盖已经选的菜。</p>' +
      '<div class="repeat-targets">' +
        MEALS.map(function (meal) {
          return '<button type="button" class="repeat-target ' + (meal === sourceMeal ? 'active' : '') + '" data-act="do-repeat" data-date="' + ui.esc(date) + '" data-source="' + sourceMeal + '" data-target="' + meal + '">' +
            '<strong>' + MEAL_LABELS[meal] + '</strong><small>' + ui.esc(App.state.meals[meal].eatTime) + '</small>' +
          '</button>';
        }).join('') +
      '</div>',
      footer: '<button type="button" class="btn ghost" data-act="close-sheet">取消</button>',
      onClose: function () { App.sheetKind = 'none'; }
    });
  }

  function openLocalInfo() {
    var isCloud = App.mode === 'cloud';
    var body;
    if (isCloud) {
      body = '<div class="info-stack">' +
        '<p>现在是云端模式，但连接还没成功。按顺序检查：</p>' +
        '<ol class="info-list"><li>云函数 <code>menuApi</code> 是否部署成功</li><li><code>web/js/config.js</code> 里的环境 ID 和 Publishable Key 是否正确</li><li>云函数权限是否允许客户端调用</li><li>线上域名是否加入「HTTP 网关 → 跨域设置」</li></ol>' +
        '<p>详细步骤在项目根目录的 <code>部署指南.md</code> 里。</p>' +
      '</div>';
    } else {
      body = '<div class="info-stack">' +
        '<p>现在数据只存在这台电脑的浏览器里，刷新不会丢，但手机打不开。</p>' +
        '<p>要远程点单，需要把项目部署到腾讯云开发 CloudBase：</p>' +
        '<ol class="info-list"><li>注册腾讯云并实名，创建免费云开发环境</li><li>生成 Publishable Key，填进 <code>web/js/config.js</code></li><li>部署云函数 <code>menuApi</code> 和静态网站</li></ol>' +
        '<p>项目里已经放好了 <code>部署指南.md</code>，跟着做即可。</p>' +
      '</div>';
    }
    ui.openSheet({
      title: isCloud ? '云端连接检查' : '现在还是本地演示',
      subtitle: isCloud ? '连不上时按这几步排查' : '上线后家人手机才能一起点',
      body: body,
      footer: '<button type="button" class="btn primary" data-act="close-sheet">知道了</button>'
    });
  }

  function openForgotSheet() {
    App.sheetKind = 'forgot';
    ui.openSheet({
      title: '忘记家庭口令',
      subtitle: '口令存在云开发数据库里',
      body: '<div class="info-stack">' +
        '<p>用电脑打开腾讯云开发控制台：</p>' +
        '<ol class="info-list"><li>进入你的云开发环境</li><li>打开「数据库」→ 集合 <code>app</code></li><li>找到文档 <code>main</code>，查看或修改 <code>settings.passcode</code></li></ol>' +
        '<p>改完后回到这里，用新口令进入即可。</p>' +
        '<p class="muted">初始口令是 <strong>246810</strong>，如果你还没改过，可以先试试它。</p>' +
      '</div>',
      footer: '<button type="button" class="btn ghost" data-act="clear-device-code">清除本机口令</button><button type="button" class="btn primary" data-act="close-sheet">知道了</button>',
      onClose: function () { App.sheetKind = 'none'; }
    });
  }

  function openImagePreview(url) {
    App.sheetKind = 'image';
    ui.openSheet({
      title: '菜品图片',
      body: '<div class="image-preview-large"><img src="' + ui.esc(url) + '" alt="菜品图片"></div>',
      footer: '<button type="button" class="btn primary" data-act="close-sheet">看完了</button>',
      onClose: function () { App.sheetKind = 'none'; }
    });
  }

  /* ------------------------------ 口令页 ------------------------------ */

  function showGate(opts) {
    opts = opts || {};
    var root = document.getElementById('gate-root');
    if (!root) return;
    document.body.classList.add('gate-open');
    root.innerHTML =
      '<div class="gate">' +
        '<div class="gate-glow"></div>' +
        '<div class="gate-card">' +
          '<div class="gate-mark">' + ui.icon('bowl') + '</div>' +
          '<p class="gate-eyebrow">家庭厨房 · 私房菜单</p>' +
          '<h1>今天吃啥子</h1>' +
          '<p class="gate-sub">输入家庭口令，看看今天吃什么</p>' +
          '<form id="gate-form" autocomplete="on">' +
            '<label class="gate-label" for="gate-code">家庭口令</label>' +
            '<input id="gate-code" name="code" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" placeholder="4-8 位数字" autocomplete="current-password" required>' +
            (opts.needsSetup || App.needsSetup ? '<p class="gate-hint">第一次使用，初始口令是 <strong>246810</strong>，进入后请到设置里修改。</p>' : '') +
            '<p class="gate-error" id="gate-error">' + ui.esc(opts.error || '') + '</p>' +
            '<label class="gate-remember"><input type="checkbox" id="gate-remember" checked> 本机记住口令</label>' +
            '<button type="submit" class="btn primary gate-btn">进入厨房</button>' +
          '</form>' +
          '<button type="button" class="link-btn gate-forgot" data-act="forgot-code">忘记口令？</button>' +
          '<p class="gate-foot">家人的小食堂，今天也要好好吃饭</p>' +
        '</div>' +
      '</div>';
    setTimeout(function () {
      var input = document.getElementById('gate-code');
      if (input) input.focus();
    }, 120);
  }

  function hideGate() {
    var root = document.getElementById('gate-root');
    if (root) root.innerHTML = '';
    document.body.classList.remove('gate-open');
  }

  function gateSubmit(form) {
    var input = form.querySelector('#gate-code');
    var remember = form.querySelector('#gate-remember');
    var errorEl = form.querySelector('#gate-error');
    var code = input ? input.value.trim() : '';
    if (!/^\d{4,8}$/.test(code)) {
      if (errorEl) errorEl.textContent = '请输入 4-8 位数字口令';
      return;
    }
    var btn = form.querySelector('button[type="submit"]');
    if (btn) { btn.disabled = true; btn.textContent = '正在开门…'; }
    backend.setCode(remember && remember.checked ? code : '');
    backend.handle('getState').then(function (res) {
      App.state = res.state;
      App.needsSetup = !!res.needsSetup;
      return resolveImages().then(function () {
        hideGate();
        afterLogin();
      });
    }).catch(function (err) {
      if (btn) { btn.disabled = false; btn.textContent = '进入厨房'; }
      if (err.code === 'AUTH') {
        if (errorEl) errorEl.textContent = '口令不对，再想想？';
        if (input) { input.value = ''; input.focus(); }
      } else {
        if (errorEl) errorEl.textContent = err.message || '连不上服务，检查一下网络';
      }
    });
  }

  /* ------------------------------ 启动与刷新 ------------------------------ */

  function handleFatal(err) {
    ui.setLoading(false);
    hideGate();
    var page = document.getElementById('page');
    var head = document.getElementById('app-head');
    var nav = document.getElementById('nav');
    if (head) head.innerHTML = '';
    if (nav) nav.innerHTML = '';
    if (page) {
      page.innerHTML = '<div class="page-inner"><div class="fatal-card">' +
        '<div class="fatal-icon">🫕</div>' +
        '<h1>厨房还没开火</h1>' +
        '<p>' + ui.esc(err && err.message ? err.message : '连接服务失败') + '</p>' +
        '<div class="fatal-actions"><button type="button" class="btn primary" data-act="reload">再试一次</button><button type="button" class="btn ghost" data-act="local-info">部署说明</button></div>' +
        '<details class="fatal-details"><summary>技术细节</summary><pre>' + ui.esc(err && err.stack ? err.stack : String(err || '')) + '</pre></details>' +
      '</div></div>';
    }
  }

  async function resolveImages() {
    if (!App.state) return;
    try {
      App.imageUrls = await backend.resolveImageUrls(App.state.dishes || []);
    } catch (err) {
      console.warn('图片链接解析失败', err);
    }
  }

  function chooseMember() {
    var members = activeMembers();
    var stored = backend.getMemberId();
    var found = members.filter(function (m) { return m.id === stored; })[0];
    if (found) {
      App.memberId = found.id;
      return false;
    }
    if (members.length) {
      App.memberId = members[0].id;
      backend.setMemberId(App.memberId);
    }
    return members.length > 1;
  }

  function chooseMeal() {
    var params = new URLSearchParams(global.location.search);
    var wanted = params.get('meal');
    App.meal = MEALS.indexOf(wanted) !== -1 ? wanted : defaultMealByClock();
    var tab = params.get('tab');
    if (['order', 'menu', 'history', 'settings'].indexOf(tab) !== -1) App.tab = tab;
  }

  function afterLogin() {
    var shouldPick = chooseMember();
    chooseMeal();
    App.historyEntries = null;
    resolveImages().then(function () {
      render();
      startPolling();
      if (shouldPick) {
        setTimeout(function () { openMemberPicker(); }, 450);
      }
    });
  }

  function refreshCountdowns() {
    if (!App.state) return;
    var nodes = document.querySelectorAll('[data-countdown]');
    Array.prototype.forEach.call(nodes, function (el) {
      var meal = el.getAttribute('data-countdown');
      var m = App.state.meals[meal];
      if (!m) return;
      var info = ui.timeLeftText(m.eatTime);
      if (el.textContent !== info.text) el.textContent = info.text;
      el.classList.toggle('late', info.late);
      el.classList.toggle('soon', info.soon);
    });
  }

  function startPolling() {
    if (App.pollTimer) clearInterval(App.pollTimer);
    App.pollTimer = setInterval(function () {
      if (document.visibilityState === 'visible' && !ui.sheetOpen() && !App.busy) refreshSilent(false);
    }, 40000);
    if (App.countdownTimer) clearInterval(App.countdownTimer);
    App.countdownTimer = setInterval(function () {
      if (document.visibilityState === 'visible') refreshCountdowns();
    }, 30000);
  }

  async function refreshSilent(showToast) {
    if (!App.state) return;
    var active = document.activeElement;
    if (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return;
    try {
      var res = await backend.handle('getState');
      var changed = !App.state || res.state.rev !== App.state.rev;
      if (changed) {
        App.state = res.state;
        await resolveImages();
        if (App.tab === 'history') {
          App.historyEntries = null;
          loadHistory();
        } else {
          renderPreserve();
        }
      }
      if (showToast) ui.toast(changed ? '已经更新' : '已经是最新的', 'ok');
    } catch (err) {
      if (err.code === 'AUTH') {
        handleError(err);
        return;
      }
      if (showToast) handleError(err);
    }
  }

  async function boot() {
    ui.setLoading(true, '正在摆碗筷…');
    try {
      App.mode = await backend.init();
      if (App.mode === 'local') {
        App.needsSetup = false;
        var initRes = await backend.handle('init');
        App.needsSetup = !!initRes.needsSetup;
        var res = await backend.handle('getState');
        App.state = res.state;
        await resolveImages();
        ui.setLoading(false);
        afterLogin();
        return;
      }

      var info = await backend.handle('init');
      App.needsSetup = !!info.needsSetup;
      var stored = backend.getCode();
      if (!stored) {
        ui.setLoading(false);
        showGate({ needsSetup: App.needsSetup });
        return;
      }
      try {
        var stateRes = await backend.handle('getState');
        App.state = stateRes.state;
        App.needsSetup = !!stateRes.needsSetup;
        await resolveImages();
        ui.setLoading(false);
        hideGate();
        afterLogin();
      } catch (err) {
        if (err.code === 'AUTH') {
          backend.clearCode();
          ui.setLoading(false);
          showGate({ error: '口令好像变了，请重新输入', needsSetup: App.needsSetup });
        } else {
          handleFatal(err);
        }
      }
    } catch (err) {
      handleFatal(err);
    }
  }

  /* ------------------------------ 动作 ------------------------------ */

  function handleError(err) {
    if (!err) return;
    if (err.code === 'AUTH') {
      backend.clearCode();
      ui.closeSheet();
      showGate({ error: '口令好像变了，请重新输入', needsSetup: App.needsSetup });
      return;
    }
    console.error(err);
    ui.toast(err.message || '操作没成功，再试一次', 'error');
  }

  function invalidateHistory() {
    App.historyEntries = null;
  }

  async function quickAction(action, payload, opts) {
    opts = opts || {};
    var seq = ++App.actionSeq;
    var before = App.state;
    var opId = opts.opId || newOpId();
    var fullPayload = Object.assign({}, payload, { __opId: opId });
    if (opts.optimistic !== false) {
      try {
        var applied = core.apply(core.clone(App.state), action, fullPayload, ctx());
        App.state = core.publicState(applied.state);
        renderPreserve();
      } catch (err) {
        ui.toast(err.message, 'error');
        return null;
      }
    }
    try {
      var res = await backend.handle(action, fullPayload);
      if (seq >= App.lastAppliedSeq) {
        App.lastAppliedSeq = seq;
        if (res.state) App.state = res.state;
        invalidateHistory();
        renderPreserve();
      }
      if (opts.toast) ui.toast(typeof opts.toast === 'function' ? opts.toast(res) : opts.toast, 'ok');
      return res;
    } catch (err) {
      if (seq >= App.lastAppliedSeq) {
        App.lastAppliedSeq = seq;
        App.state = before;
        renderPreserve();
      }
      handleError(err);
      return null;
    }
  }

  async function saveDish(form) {
    if (App.busy) return;
    var errorEl = form.querySelector('[data-form-error]');
    if (errorEl) errorEl.textContent = '';
    var fd = new FormData(form);
    var meals = Array.prototype.slice.call(form.querySelectorAll('input[name="meals"]:checked')).map(function (x) { return x.value; });
    if (!meals.length) {
      if (errorEl) errorEl.textContent = '至少选择一个餐次';
      return;
    }
    var existingId = form.getAttribute('data-dish') || '';
    var existing = existingId ? dishById(existingId) : null;
    var dish = {
      id: existingId || undefined,
      name: String(fd.get('name') || '').trim(),
      category: String(fd.get('category') || '').trim(),
      price: Number(fd.get('price')) || 0,
      emoji: String(fd.get('emoji') || '🍽️'),
      meals: meals,
      note: String(fd.get('note') || '').trim(),
      enabled: !!form.querySelector('input[name="enabled"]').checked,
      image: App.pendingRemoveImage ? '' : (existing ? existing.image : '')
    };
    if (!dish.name) {
      if (errorEl) errorEl.textContent = '先给菜起个名字';
      return;
    }
    var submit = form.querySelector('[data-submit-dish]');
    if (submit) { submit.disabled = true; submit.textContent = '正在保存…'; }
    App.busy = true;
    try {
      var res = await backend.handle('dish.save', { dish: dish, __opId: newOpId() });
      var dishId = (res.extra && res.extra.dishId) || existingId;
      App.state = res.state;
      if (dishId) {
        form.setAttribute('data-dish', dishId);
        App.editingDishId = dishId;
      }
      if (App.pendingImageFile && dishId) {
        if (submit) submit.textContent = '正在传图片…';
        var up = await backend.uploadImage(dishId, App.pendingImageFile);
        if (up.state) App.state = up.state;
      }
      await resolveImages();
      invalidateHistory();
      ui.closeSheet();
      render();
      ui.toast('菜品已保存', 'ok');
    } catch (err) {
      if (errorEl) errorEl.textContent = err.message || '保存失败';
    } finally {
      App.busy = false;
      if (submit) { submit.disabled = false; submit.textContent = '保存菜品'; }
    }
  }

  async function saveMember(form) {
    if (App.busy) return;
    var errorEl = form.querySelector('[data-form-error]');
    if (errorEl) errorEl.textContent = '';
    var fd = new FormData(form);
    var memberId = form.getAttribute('data-member') || '';
    var activeInput = form.querySelector('input[name="active"]');
    var member = {
      id: memberId || undefined,
      name: String(fd.get('name') || '').trim(),
      color: String(fd.get('color') || core.MEMBER_COLORS[0]),
      active: activeInput ? !!activeInput.checked : true
    };
    if (!member.name) {
      if (errorEl) errorEl.textContent = '先填一个名字';
      return;
    }
    App.busy = true;
    try {
      var res = await backend.handle('member.save', { member: member, __opId: newOpId() });
      App.state = res.state;
      if (App.memberId && !(activeMembers().filter(function (m) { return m.id === App.memberId; })[0])) {
        App.memberId = '';
        backend.setMemberId('');
        chooseMember();
      }
      ui.closeSheet();
      renderPreserve();
      ui.toast('成员已保存', 'ok');
    } catch (err) {
      if (errorEl) errorEl.textContent = err.message || '保存失败';
    } finally {
      App.busy = false;
    }
  }

  async function saveFamily(form) {
    if (App.busy) return;
    var fd = new FormData(form);
    App.busy = true;
    try {
      var res = await backend.handle('settings.update', {
        patch: { familyName: fd.get('familyName'), tagline: fd.get('tagline') },
        __opId: newOpId()
      });
      App.state = res.state;
      renderPreserve();
      ui.toast('家庭资料已更新', 'ok');
    } catch (err) {
      handleError(err);
    } finally {
      App.busy = false;
    }
  }

  async function saveDefaults(form) {
    if (App.busy) return;
    var patch = { mealDefaults: {} };
    MEALS.forEach(function (meal) {
      patch.mealDefaults[meal] = {
        time: form.querySelector('[name="time_' + meal + '"]').value,
        diners: Number(form.querySelector('[name="diners_' + meal + '"]').value) || 3
      };
    });
    App.busy = true;
    try {
      var res = await backend.handle('settings.update', { patch: patch, __opId: newOpId() });
      App.state = res.state;
      renderPreserve();
      ui.toast('默认时间已保存', 'ok');
    } catch (err) {
      handleError(err);
    } finally {
      App.busy = false;
    }
  }

  async function saveCode(form) {
    if (App.busy) return;
    var errorEl = form.querySelector('[data-form-error]');
    if (errorEl) errorEl.textContent = '';
    var fd = new FormData(form);
    var oldCode = String(fd.get('oldCode') || '');
    var newCode = String(fd.get('newCode') || '');
    var confirm = String(fd.get('confirmCode') || '');
    if (!/^\d{4,8}$/.test(newCode)) {
      if (errorEl) errorEl.textContent = '新口令请用 4-8 位数字';
      return;
    }
    if (newCode !== confirm) {
      if (errorEl) errorEl.textContent = '两次输入的新口令不一样';
      return;
    }
    App.busy = true;
    try {
      var res = await backend.handle('code.change', { oldCode: oldCode, newCode: newCode, __opId: newOpId() });
      App.state = res.state;
      backend.setCode(newCode);
      ui.closeSheet();
      renderPreserve();
      ui.toast('口令已更新，记住新口令哦', 'ok');
    } catch (err) {
      if (errorEl) errorEl.textContent = err.message || '修改失败';
    } finally {
      App.busy = false;
    }
  }

  async function doDeleteDish(dishId) {
    var dish = dishById(dishId);
    ui.confirmSheet({
      title: '删除这道菜？',
      message: '“' + (dish ? dish.name : '这道菜') + '”会从菜单里移除，历史记录不受影响。',
      confirmText: '删除',
      onConfirm: async function () {
        var res = await backend.handle('dish.delete', { dishId: dishId, __opId: newOpId() });
        App.state = res.state;
        ui.closeSheet();
        invalidateHistory();
        renderPreserve();
        ui.toast('已删除', 'ok');
      }
    });
  }

  async function doDeleteMember(memberId) {
    var member = memberById(memberId);
    ui.confirmSheet({
      title: '删除这个成员？',
      message: '“' + (member ? member.name : '该成员') + '”会变成停用，历史记录里的名字不会消失。',
      confirmText: '停用',
      onConfirm: async function () {
        var res = await backend.handle('member.delete', { memberId: memberId, __opId: newOpId() });
        App.state = res.state;
        if (App.memberId === memberId) {
          App.memberId = '';
          backend.setMemberId('');
          chooseMember();
        }
        ui.closeSheet();
        renderPreserve();
        ui.toast('已停用', 'ok');
      }
    });
  }

  async function doRepeat(date, sourceMeal, targetMeal) {
    if (App.busy) return;
    App.busy = true;
    try {
      var res = await backend.handle('history.repeat', {
        date: date,
        sourceMeal: sourceMeal,
        targetMeal: targetMeal,
        __opId: newOpId()
      });
      App.state = res.state;
      invalidateHistory();
      ui.closeSheet();
      App.tab = 'order';
      App.meal = targetMeal;
      render({ scrollTop: true });
      ui.toast('已经加到今天的' + MEAL_LABELS[targetMeal] + '啦', 'ok');
    } catch (err) {
      handleError(err);
    } finally {
      App.busy = false;
    }
  }

  async function doExport() {
    try {
      var res = await backend.handle('export');
      var text = JSON.stringify(res, null, 2);
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = '今天吃啥子-备份-' + ui.todayStr() + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      ui.toast('备份已下载', 'ok');
    } catch (err) {
      handleError(err);
    }
  }

  function clearDeviceCode() {
    backend.clearCode();
    ui.closeSheet();
    location.reload();
  }

  /* ------------------------------ 事件 ------------------------------ */

  function findAction(target) {
    while (target && target !== document) {
      if (target.getAttribute && target.getAttribute('data-stop')) return null;
      if (target.getAttribute && target.getAttribute('data-act')) return target;
      target = target.parentNode;
    }
    return null;
  }

  document.addEventListener('click', function (event) {
    var el = findAction(event.target);
    if (!el) return;
    var act = el.getAttribute('data-act');
    if (!act) return;

    if (act === 'close-sheet') {
      event.preventDefault();
      ui.closeSheet();
      return;
    }

    switch (act) {
      case 'reload':
        location.reload();
        break;
      case 'switch-tab':
        App.tab = el.getAttribute('data-tab');
        ui.closeSheet();
        if (App.tab === 'history') loadHistory();
        render({ scrollTop: true });
        break;
      case 'switch-meal':
        App.meal = el.getAttribute('data-meal');
        App.category = '全部';
        render();
        break;
      case 'set-category':
        App.category = el.getAttribute('data-category');
        renderPreserve();
        break;
      case 'go-order':
        App.tab = 'order';
        if (el.getAttribute('data-meal')) App.meal = el.getAttribute('data-meal');
        ui.closeSheet();
        render({ scrollTop: true });
        break;
      case 'pick-member':
        openMemberPicker();
        break;
      case 'select-member': {
        var mid = el.getAttribute('data-member');
        var member = memberById(mid);
        if (!member) break;
        App.memberId = mid;
        backend.setMemberId(mid);
        ui.closeSheet();
        renderPreserve();
        ui.toast('现在是 ' + member.name + ' 在点菜', 'ok');
        break;
      }
      case 'add-member':
        ui.closeSheet();
        setTimeout(function () { openMemberEditor(null); }, 120);
        break;
      case 'edit-member':
        openMemberEditor(el.getAttribute('data-member'));
        break;
      case 'delete-member':
        doDeleteMember(el.getAttribute('data-member'));
        break;
      case 'refresh':
        refreshSilent(true);
        break;
      case 'set-mode-out':
        ui.confirmSheet({
          title: '这餐出去吃？',
          message: '会把本餐标记为“出去吃”，已经选的菜会保留，改回在家吃还能看到。',
          confirmText: '出去吃',
          onConfirm: function () {
            return quickAction('meal.update', { meal: App.meal, patch: { mode: 'out' } }, { toast: '好，这餐出去吃' });
          }
        });
        break;
      case 'set-mode-order':
        quickAction('meal.update', { meal: App.meal, patch: { mode: 'order' } }, { toast: '改回在家吃啦' });
        break;
      case 'diners-minus':
      case 'diners-plus': {
        var dm = el.getAttribute('data-meal');
        var cur = App.state.meals[dm].diners;
        var next = act === 'diners-plus' ? Math.min(20, cur + 1) : Math.max(1, cur - 1);
        if (next !== cur) quickAction('meal.update', { meal: dm, patch: { diners: next } });
        break;
      }
      case 'set-spice':
        quickAction('meal.update', { meal: el.getAttribute('data-meal'), patch: { spice: el.getAttribute('data-value') } });
        break;
      case 'set-flavor':
        quickAction('meal.update', { meal: el.getAttribute('data-meal'), patch: { flavor: el.getAttribute('data-value') } });
        break;
      case 'item-add':
        quickAction('item.add', { meal: el.getAttribute('data-meal'), dishId: el.getAttribute('data-dish') });
        break;
      case 'item-plus':
      case 'item-minus': {
        var iid = el.getAttribute('data-item');
        var item = (App.state.items || []).filter(function (i) { return i.id === iid; })[0];
        if (!item) break;
        var q = act === 'item-plus' ? item.qty + 1 : item.qty - 1;
        if (q > core.MAX_QTY) { ui.toast('最多 9 份啦', 'warn'); break; }
        quickAction('item.qty', { itemId: iid, qty: q });
        break;
      }
      case 'item-note':
        openItemNote(el.getAttribute('data-item'));
        break;
      case 'item-remove':
        quickAction('item.remove', { itemId: el.getAttribute('data-item') }, { toast: '已移除' });
        break;
      case 'open-cart':
        openCart();
        break;
      case 'clear-meal': {
        var cm = el.getAttribute('data-meal');
        ui.confirmSheet({
          title: '清空本餐？',
          message: '这餐已经选的菜会全部移除。',
          confirmText: '清空',
          onConfirm: function () {
            return quickAction('meal.clear', { meal: cm }, { toast: '本餐已清空' });
          }
        });
        break;
      }
      case 'confirm-meal':
        quickAction('meal.confirm', { meal: el.getAttribute('data-meal') }, { toast: '已确认，做饭的人能看到啦' }).then(function (res) {
          if (res && ui.sheetOpen()) ui.closeSheet();
        });
        break;
      case 'unconfirm-meal':
        quickAction('meal.unconfirm', { meal: el.getAttribute('data-meal') }, { toast: '已取消确认，可以继续调整' }).then(function (res) {
          if (res && ui.sheetOpen()) ui.closeSheet();
        });
        break;
      case 'settings-meal':
        App.settingsMeal = el.getAttribute('data-meal');
        renderPreserve();
        break;
      case 'settings-category':
        App.settingsCategory = el.getAttribute('data-category');
        renderPreserve();
        break;
      case 'add-dish':
        openDishEditor(null);
        break;
      case 'edit-dish':
        openDishEditor(el.getAttribute('data-dish'));
        break;
      case 'toggle-dish': {
        var td = dishById(el.getAttribute('data-dish'));
        if (td) quickAction('dish.toggle', { dishId: td.id, enabled: !(td.enabled && !td.deleted) }, { toast: '已更新' });
        break;
      }
      case 'delete-dish':
        doDeleteDish(el.getAttribute('data-dish'));
        break;
      case 'remove-dish-image': {
        App.pendingRemoveImage = true;
        App.pendingImageFile = null;
        var preview = document.getElementById('dish-image-preview');
        if (preview) {
          var sel = document.querySelector('#sheet-root select[name="emoji"]');
          var emoji = sel ? sel.value : '🍽️';
          preview.innerHTML = '<div class="image-placeholder"><span class="food-emoji">' + ui.esc(emoji) + '</span><small>保存后移除图片</small></div>';
        }
        break;
      }
      case 'open-change-code':
        openChangeCode();
        break;
      case 'export-data':
        doExport();
        break;
      case 'reset-local':
        ui.confirmSheet({
          title: '清空本地演示数据？',
          message: '本机所有菜品、成员和记录都会恢复成初始示例。',
          confirmText: '清空',
          onConfirm: function () {
            backend.resetLocal();
            location.reload();
          }
        });
        break;
      case 'clear-device-code':
        clearDeviceCode();
        break;
      case 'repeat-meal':
        openRepeatSheet(el.getAttribute('data-date'), el.getAttribute('data-meal'));
        break;
      case 'do-repeat':
        doRepeat(el.getAttribute('data-date'), el.getAttribute('data-source'), el.getAttribute('data-target'));
        break;
      case 'forgot-code':
        openForgotSheet();
        break;
      case 'local-info':
        openLocalInfo();
        break;
      case 'preview-image':
        openImagePreview(el.getAttribute('data-src'));
        break;
      default:
        break;
    }
  });

  document.addEventListener('change', function (event) {
    var el = event.target;
    if (!el || !el.getAttribute) return;
    var field = el.getAttribute('data-field');
    if (!field) return;
    if (field === 'eat-time') {
      var meal = el.getAttribute('data-meal');
      if (!core.isTime(el.value)) { ui.toast('时间格式不对', 'error'); return; }
      quickAction('meal.update', { meal: meal, patch: { eatTime: el.value } });
      return;
    }
    if (field === 'out-note') {
      quickAction('meal.update', { meal: App.meal, patch: { outNote: el.value } });
      return;
    }
    if (field === 'out-cost') {
      quickAction('meal.update', { meal: App.meal, patch: { outCost: el.value } });
      return;
    }
  });

  document.addEventListener('submit', function (event) {
    var form = event.target;
    if (!form || !form.getAttribute) return;
    if (form.id === 'gate-form') {
      event.preventDefault();
      gateSubmit(form);
      return;
    }
    var kind = form.getAttribute('data-form');
    if (!kind) return;
    event.preventDefault();
    if (kind === 'dish') saveDish(form);
    else if (kind === 'member') saveMember(form);
    else if (kind === 'family') saveFamily(form);
    else if (kind === 'defaults') saveDefaults(form);
    else if (kind === 'code') saveCode(form);
    else if (kind === 'item-note') {
      var itemId = form.getAttribute('data-item');
      var note = String(new FormData(form).get('note') || '');
      quickAction('item.note', { itemId: itemId, note: note }, { toast: '备注已保存' }).then(function () {
        ui.closeSheet();
      });
    }
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && ui.sheetOpen()) {
      ui.closeSheet();
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && App.state && !ui.sheetOpen()) {
      refreshSilent(false);
    }
  });

  window.addEventListener('online', function () {
    if (App.state) ui.toast('网络回来了', 'ok');
  });

  document.addEventListener('DOMContentLoaded', boot);

  global.MenuApp = App;
})(window);
