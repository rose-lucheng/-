/*!
 * 今天吃啥子 · 核心数据逻辑
 * 同时运行在浏览器（window.MenuCore）和云函数（module.exports）中。
 * 只做纯数据变换，不碰网络、存储和 DOM。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MenuCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MEALS = ['breakfast', 'lunch', 'dinner'];
  var MEAL_LABELS = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐' };
  var DEFAULT_CATEGORIES = ['素菜', '荤菜', '主食汤羹', '饮品'];
  var SPICE_OPTIONS = ['不辣', '微辣', '中辣', '重辣'];
  var FLAVOR_OPTIONS = ['清淡', '正常', '重口'];
  var DEFAULT_PASSCODE = '246810';
  var MAX_QTY = 9;
  var RECENT_OPS_LIMIT = 30;
  var MEMBER_COLORS = ['#A66B45', '#C47A4A', '#7C9A6D', '#D9A441', '#6F8FA6', '#9A6B8F', '#5E8C86', '#B5654F'];

  function clone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function makeId(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  function clampInt(value, min, max, fallback) {
    var n = parseInt(value, 10);
    if (isNaN(n)) n = fallback;
    return Math.max(min, Math.min(max, n));
  }

  function trimText(value, max) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
  }

  function isTime(value) {
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ''));
  }

  function isDate(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
  }

  function defaultMeals(settings) {
    var defaults = (settings && settings.mealDefaults) || {};
    var meals = {};
    MEALS.forEach(function (meal) {
      var d = defaults[meal] || {};
      meals[meal] = {
        mode: 'order',
        status: 'ordering',
        diners: clampInt(d.diners, 1, 20, 3),
        spice: SPICE_OPTIONS[0],
        flavor: FLAVOR_OPTIONS[1],
        eatTime: isTime(d.time) ? d.time : (meal === 'breakfast' ? '07:30' : meal === 'lunch' ? '12:00' : '18:30'),
        outNote: '',
        outCost: 0,
        updatedBy: null,
        updatedAt: null,
        confirmedBy: null,
        confirmedAt: null
      };
    });
    return meals;
  }

  function seedMembers() {
    return [
      { id: 'm_dad', name: '爸爸', color: MEMBER_COLORS[0], active: true, createdAt: null },
      { id: 'm_mom', name: '妈妈', color: MEMBER_COLORS[1], active: true, createdAt: null },
      { id: 'm_me', name: '我', color: MEMBER_COLORS[2], active: true, createdAt: null },
      { id: 'm_kid', name: '孩子', color: MEMBER_COLORS[3], active: true, createdAt: null }
    ];
  }

  function seedDishes() {
    var rows = [
      ['d_tomato_egg', '西红柿炒鸡蛋', '素菜', ['lunch', 'dinner'], 12, '🍅'],
      ['d_potato', '酸辣土豆丝', '素菜', ['lunch', 'dinner'], 10, '🥔'],
      ['d_broccoli', '清炒西兰花', '素菜', ['lunch', 'dinner'], 14, '🥦'],
      ['d_greens', '蒜蓉油麦菜', '素菜', ['lunch', 'dinner'], 12, '🥬'],
      ['d_cabbage', '手撕包菜', '素菜', ['lunch', 'dinner'], 10, '🥬'],
      ['d_three', '地三鲜', '素菜', ['lunch', 'dinner'], 16, '🍆'],
      ['d_mushroom', '香菇炒油菜', '素菜', ['lunch', 'dinner'], 14, '🍄'],
      ['d_tofu', '家常豆腐', '素菜', ['lunch', 'dinner'], 14, '🥘'],
      ['d_pork', '红烧肉', '荤菜', ['lunch', 'dinner'], 32, '🍖'],
      ['d_wings', '可乐鸡翅', '荤菜', ['lunch', 'dinner'], 28, '🍗'],
      ['d_ribs', '糖醋排骨', '荤菜', ['lunch', 'dinner'], 36, '🍖'],
      ['d_pepper_pork', '青椒肉丝', '荤菜', ['lunch', 'dinner'], 22, '🥩'],
      ['d_beef', '番茄牛腩', '荤菜', ['lunch', 'dinner'], 38, '🍲'],
      ['d_rice', '米饭', '主食汤羹', ['lunch', 'dinner'], 2, '🍚'],
      ['d_tomato_soup', '番茄蛋汤', '主食汤羹', ['lunch', 'dinner'], 10, '🍲'],
      ['d_seaweed_soup', '紫菜蛋花汤', '主食汤羹', ['lunch', 'dinner'], 8, '🥣'],
      ['d_noodles', '手擀面', '主食汤羹', ['lunch', 'dinner'], 12, '🍜'],
      ['d_congee', '小米粥', '主食汤羹', ['breakfast'], 4, '🥣'],
      ['d_fried_egg', '煎蛋', '荤菜', ['breakfast'], 3, '🍳'],
      ['d_bun', '包子', '主食汤羹', ['breakfast'], 2, '🥟'],
      ['d_soymilk', '豆浆', '饮品', ['breakfast'], 3, '🥛'],
      ['d_orange', '鲜榨橙汁', '饮品', ['lunch', 'dinner'], 8, '🍊'],
      ['d_lemon', '柠檬水', '饮品', ['lunch', 'dinner'], 6, '🍋']
    ];
    return rows.map(function (r, index) {
      return {
        id: r[0],
        name: r[1],
        category: r[2],
        meals: r[3].slice(),
        price: r[4],
        emoji: r[5],
        image: '',
        note: '',
        enabled: true,
        deleted: false,
        sort: index + 1,
        createdAt: null,
        updatedAt: null
      };
    });
  }

  function defaultState(today) {
    var settings = {
      familyName: '今天吃啥子',
      tagline: '吃好每一顿，开心每一天',
      passcode: DEFAULT_PASSCODE,
      categories: DEFAULT_CATEGORIES.slice(),
      mealDefaults: {
        breakfast: { time: '07:30', diners: 3 },
        lunch: { time: '12:00', diners: 3 },
        dinner: { time: '18:30', diners: 3 }
      }
    };
    return {
      version: 1,
      currentDate: today || '',
      rev: 0,
      settings: settings,
      members: seedMembers(),
      dishes: seedDishes(),
      meals: defaultMeals(settings),
      items: [],
      recentOps: [],
      updatedAt: null
    };
  }

  function ensureToday(state, today) {
    var changed = false;
    if (!state.currentDate) {
      state.currentDate = today;
      changed = true;
    }
    // 补齐缺失的餐次 / 设置，兼容旧数据
    if (!state.settings) {
      state.settings = defaultState(today).settings;
      changed = true;
    }
    if (!Array.isArray(state.settings.categories) || !state.settings.categories.length) {
      state.settings.categories = DEFAULT_CATEGORIES.slice();
      changed = true;
    }
    if (!state.settings.mealDefaults) {
      state.settings.mealDefaults = defaultState(today).settings.mealDefaults;
      changed = true;
    }
    if (!Array.isArray(state.members) || !state.members.length) {
      state.members = seedMembers();
      changed = true;
    }
    if (!Array.isArray(state.dishes) || !state.dishes.length) {
      state.dishes = seedDishes();
      changed = true;
    }
    state.dishes.forEach(function (dish) {
      if (dish.category && state.settings.categories.indexOf(dish.category) === -1) {
        state.settings.categories.push(dish.category);
        changed = true;
      }
    });
    if (!Array.isArray(state.items)) {
      state.items = [];
      changed = true;
    }
    if (!state.meals) {
      state.meals = defaultMeals(state.settings);
      changed = true;
    }
    MEALS.forEach(function (meal) {
      if (!state.meals[meal]) {
        state.meals[meal] = defaultMeals(state.settings)[meal];
        changed = true;
      }
    });

    if (state.currentDate === today) {
      return { state: state, archive: null, changed: changed };
    }

    var archive = {
      date: state.currentDate,
      meals: clone(state.meals),
      items: clone(state.items)
    };
    var next = clone(state);
    next.currentDate = today;
    next.meals = defaultMeals(next.settings);
    next.items = [];
    next.recentOps = [];
    return { state: next, archive: archive, changed: true };
  }

  function publicState(state) {
    var next = clone(state);
    var passcodeIsDefault = !!next.settings && String(next.settings.passcode || '') === DEFAULT_PASSCODE;
    if (next.settings) delete next.settings.passcode;
    if (next.settings) {
      next.settings.hasPasscode = true;
      next.settings.passcodeIsDefault = passcodeIsDefault;
    }
    delete next.recentOps;
    delete next.writeToken;
    var summaries = {};
    MEALS.forEach(function (meal) {
      summaries[meal] = summarizeMeal(next, meal);
    });
    next.summaries = summaries;
    return next;
  }

  function summarizeMeal(state, meal) {
    var items = (state.items || []).filter(function (item) { return item.meal === meal; });
    var total = 0;
    var qty = 0;
    items.forEach(function (item) {
      total += (Number(item.price) || 0) * (Number(item.qty) || 0);
      qty += Number(item.qty) || 0;
    });
    var m = (state.meals && state.meals[meal]) || {};
    if (m.mode === 'out') total = Number(m.outCost) || 0;
    return {
      count: items.length,
      qty: qty,
      total: round2(total)
    };
  }

  function historyEntry(state) {
    return {
      date: state.currentDate,
      meals: clone(state.meals),
      items: clone(state.items)
    };
  }

  function reopenMeal(state, meal, ctx) {
    var m = state.meals && state.meals[meal];
    if (!m) return;
    if (m.mode === 'order') {
      m.status = 'ordering';
      m.confirmedBy = null;
      m.confirmedAt = null;
    }
    m.updatedBy = ctx.memberId || null;
    m.updatedAt = ctx.now || null;
  }

  function addAlsoBy(item, ctx) {
    if (!ctx.memberId || item.addedBy === ctx.memberId) return;
    item.alsoBy = Array.isArray(item.alsoBy) ? item.alsoBy : [];
    var exists = item.alsoBy.some(function (x) { return x.id === ctx.memberId; });
    if (!exists) item.alsoBy.push({ id: ctx.memberId, name: ctx.memberName || '家人' });
  }

  function validMeal(meal) {
    return MEALS.indexOf(meal) !== -1;
  }

  function findDish(state, dishId) {
    return (state.dishes || []).filter(function (d) { return d.id === dishId; })[0];
  }

  function apply(state, action, payload, ctx) {
    ctx = ctx || {};
    payload = payload || {};
    var opId = payload.__opId;
    if (opId && Array.isArray(state.recentOps) && state.recentOps.indexOf(opId) !== -1) {
      return { state: state, extra: { duplicate: true }, unchanged: true };
    }

    var next = clone(state);
    var extra = {};

    function rememberOp() {
      if (!opId) return;
      next.recentOps = [opId].concat(next.recentOps || []).slice(0, RECENT_OPS_LIMIT);
    }

    switch (action) {
      case 'meal.update': {
        var meal = payload.meal;
        if (!validMeal(meal)) throw new Error('餐次不对');
        var patch = payload.patch || {};
        var m = next.meals[meal];
        if (patch.diners !== undefined) m.diners = clampInt(patch.diners, 1, 20, m.diners);
        if (patch.eatTime !== undefined) {
          if (!isTime(patch.eatTime)) throw new Error('吃饭时间格式不对');
          m.eatTime = patch.eatTime;
        }
        if (patch.spice !== undefined && SPICE_OPTIONS.indexOf(patch.spice) !== -1) m.spice = patch.spice;
        if (patch.flavor !== undefined && FLAVOR_OPTIONS.indexOf(patch.flavor) !== -1) m.flavor = patch.flavor;
        if (patch.mode !== undefined) {
          if (patch.mode !== 'order' && patch.mode !== 'out') throw new Error('就餐方式不对');
          m.mode = patch.mode;
          if (patch.mode === 'order') {
            m.status = 'ordering';
            m.confirmedBy = null;
            m.confirmedAt = null;
          }
        }
        if (patch.outNote !== undefined) m.outNote = trimText(patch.outNote, 80);
        if (patch.outCost !== undefined) m.outCost = Math.max(0, round2(patch.outCost));
        if (patch.status !== undefined) {
          if (patch.status !== 'ordering' && patch.status !== 'confirmed') throw new Error('状态不对');
          m.status = patch.status;
          if (patch.status === 'confirmed') {
            m.confirmedBy = ctx.memberId || null;
            m.confirmedAt = ctx.now || null;
          } else {
            m.confirmedBy = null;
            m.confirmedAt = null;
          }
        }
        m.updatedBy = ctx.memberId || m.updatedBy || null;
        m.updatedAt = ctx.now || null;
        break;
      }

      case 'item.add': {
        var addMeal = payload.meal;
        if (!validMeal(addMeal)) throw new Error('餐次不对');
        var dish = findDish(next, payload.dishId);
        if (!dish || dish.deleted || !dish.enabled) throw new Error('这道菜已经下架了');
        if (dish.meals.indexOf(addMeal) === -1) throw new Error('这道菜不在本餐供应');
        var existing = next.items.filter(function (i) { return i.meal === addMeal && i.dishId === dish.id; })[0];
        if (existing) {
          if (existing.qty >= MAX_QTY) throw new Error('最多 9 份啦');
          existing.qty += 1;
          addAlsoBy(existing, ctx);
        } else {
          next.items.push({
            id: makeId('it'),
            meal: addMeal,
            dishId: dish.id,
            name: dish.name,
            price: Number(dish.price) || 0,
            emoji: dish.emoji || '',
            category: dish.category || '',
            qty: 1,
            note: '',
            addedBy: ctx.memberId || null,
            addedByName: ctx.memberName || '',
            alsoBy: [],
            createdAt: ctx.now || new Date().toISOString()
          });
        }
        reopenMeal(next, addMeal, ctx);
        break;
      }

      case 'item.qty': {
        var item = next.items.filter(function (i) { return i.id === payload.itemId; })[0];
        if (!item) throw new Error('这道菜已经不在本餐了');
        if (payload.qty === 0) {
          next.items = next.items.filter(function (i) { return i.id !== item.id; });
        } else {
          item.qty = clampInt(payload.qty, 1, MAX_QTY, item.qty);
        }
        reopenMeal(next, item.meal, ctx);
        break;
      }

      case 'item.note': {
        var noteItem = next.items.filter(function (i) { return i.id === payload.itemId; })[0];
        if (!noteItem) throw new Error('这道菜已经不在本餐了');
        noteItem.note = trimText(payload.note, 80);
        reopenMeal(next, noteItem.meal, ctx);
        break;
      }

      case 'item.remove': {
        var removeItem = next.items.filter(function (i) { return i.id === payload.itemId; })[0];
        if (!removeItem) break;
        next.items = next.items.filter(function (i) { return i.id !== removeItem.id; });
        reopenMeal(next, removeItem.meal, ctx);
        break;
      }

      case 'meal.clear': {
        var clearMeal = payload.meal;
        if (!validMeal(clearMeal)) throw new Error('餐次不对');
        next.items = next.items.filter(function (i) { return i.meal !== clearMeal; });
        reopenMeal(next, clearMeal, ctx);
        break;
      }

      case 'meal.confirm': {
        if (!validMeal(payload.meal)) throw new Error('餐次不对');
        var cm = next.meals[payload.meal];
        if (cm.mode !== 'out' && next.items.filter(function (i) { return i.meal === payload.meal; }).length === 0) {
          throw new Error('还没选菜呢');
        }
        cm.status = 'confirmed';
        cm.confirmedBy = ctx.memberId || null;
        cm.confirmedAt = ctx.now || null;
        cm.updatedBy = ctx.memberId || null;
        cm.updatedAt = ctx.now || null;
        break;
      }

      case 'meal.unconfirm': {
        if (!validMeal(payload.meal)) throw new Error('餐次不对');
        var um = next.meals[payload.meal];
        um.status = 'ordering';
        um.confirmedBy = null;
        um.confirmedAt = null;
        um.updatedBy = ctx.memberId || null;
        um.updatedAt = ctx.now || null;
        break;
      }

      case 'dish.save': {
        var input = payload.dish || {};
        var name = trimText(input.name, 30);
        if (!name) throw new Error('菜名不能为空');
        var category = trimText(input.category, 12) || DEFAULT_CATEGORIES[0];
        var meals = Array.isArray(input.meals) ? input.meals.filter(validMeal) : [];
        if (!meals.length) throw new Error('至少选择一个餐次');
        var price = Math.max(0, round2(input.price));
        var target = input.id ? findDish(next, input.id) : null;
        if (!target) {
          target = {
            id: makeId('d'),
            name: name,
            category: category,
            meals: meals,
            price: price,
            emoji: trimText(input.emoji, 4) || '🍽️',
            image: typeof input.image === 'string' ? input.image : '',
            note: trimText(input.note, 80),
            enabled: input.enabled !== false,
            deleted: false,
            sort: (next.dishes.reduce(function (max, d) { return Math.max(max, d.sort || 0); }, 0) || 0) + 1,
            createdAt: ctx.now || new Date().toISOString(),
            updatedAt: ctx.now || new Date().toISOString()
          };
          next.dishes.push(target);
        } else {
          target.name = name;
          target.category = category;
          target.meals = meals;
          target.price = price;
          target.emoji = trimText(input.emoji, 4) || target.emoji || '🍽️';
          if (typeof input.image === 'string') target.image = input.image;
          target.note = trimText(input.note, 80);
          if (input.enabled !== undefined) target.enabled = !!input.enabled;
          target.deleted = false;
          target.updatedAt = ctx.now || new Date().toISOString();
        }
        if (next.settings.categories.indexOf(category) === -1) {
          next.settings.categories.push(category);
        }
        extra.dishId = target.id;
        break;
      }

      case 'dish.toggle': {
        var td = findDish(next, payload.dishId);
        if (!td) throw new Error('菜品不存在');
        td.enabled = payload.enabled !== false;
        if (td.enabled) td.deleted = false;
        td.updatedAt = ctx.now || new Date().toISOString();
        break;
      }

      case 'dish.delete': {
        var dd = findDish(next, payload.dishId);
        if (!dd) throw new Error('菜品不存在');
        dd.deleted = true;
        dd.enabled = false;
        dd.updatedAt = ctx.now || new Date().toISOString();
        next.items = next.items.filter(function (i) { return i.dishId !== dd.id; });
        break;
      }

      case 'member.save': {
        var mi = payload.member || {};
        var mname = trimText(mi.name, 12);
        if (!mname) throw new Error('名字不能为空');
        var color = /^#[0-9a-fA-F]{6}$/.test(mi.color || '') ? mi.color : MEMBER_COLORS[0];
        var mt = mi.id ? next.members.filter(function (x) { return x.id === mi.id; })[0] : null;
        if (!mt) {
          mt = {
            id: makeId('m'),
            name: mname,
            color: color,
            active: true,
            createdAt: ctx.now || new Date().toISOString()
          };
          next.members.push(mt);
        } else {
          var willActive = mi.active === undefined ? mt.active : !!mi.active;
          if (!willActive) {
            var otherActive = next.members.some(function (x) { return x.active && x.id !== mt.id; });
            if (!otherActive) throw new Error('至少要保留一位启用的家庭成员');
          }
          mt.name = mname;
          mt.color = color;
          if (mi.active !== undefined) mt.active = !!mi.active;
        }
        extra.memberId = mt.id;
        break;
      }

      case 'member.delete': {
        var dm = next.members.filter(function (x) { return x.id === payload.memberId; })[0];
        if (!dm) break;
        var activeOthers = next.members.filter(function (x) { return x.active && x.id !== dm.id; });
        if (!activeOthers.length) throw new Error('至少要保留一位家庭成员');
        dm.active = false;
        break;
      }

      case 'settings.update': {
        var p = payload.patch || {};
        if (p.familyName !== undefined) {
          var fn = trimText(p.familyName, 20);
          if (!fn) throw new Error('家庭名称不能为空');
          next.settings.familyName = fn;
        }
        if (p.tagline !== undefined) next.settings.tagline = trimText(p.tagline, 40);
        if (p.mealDefaults) {
          MEALS.forEach(function (meal) {
            var def = p.mealDefaults[meal];
            if (!def) return;
            var current = next.settings.mealDefaults[meal] || {};
            if (def.time !== undefined && isTime(def.time)) current.time = def.time;
            if (def.diners !== undefined) current.diners = clampInt(def.diners, 1, 20, current.diners || 3);
            next.settings.mealDefaults[meal] = current;
          });
        }
        break;
      }

      case 'code.change': {
        var oldCode = String(payload.oldCode || '');
        var newCode = String(payload.newCode || '');
        if (oldCode !== String(next.settings.passcode || '')) throw new Error('当前口令不对');
        if (!/^\d{4,8}$/.test(newCode)) throw new Error('新口令请用 4-8 位数字');
        next.settings.passcode = newCode;
        break;
      }

      case 'history.repeat': {
        var targetMeal = payload.targetMeal;
        if (!validMeal(targetMeal)) throw new Error('餐次不对');
        var sourceItems = Array.isArray(payload.sourceItems) ? payload.sourceItems : [];
        if (!sourceItems.length) throw new Error('这餐没有可复制的菜');
        var tm = next.meals[targetMeal];
        tm.mode = 'order';
        tm.status = 'ordering';
        sourceItems.forEach(function (src) {
          var dish = src.dishId ? findDish(next, src.dishId) : null;
          if (dish && (dish.deleted || !dish.enabled)) dish = null;
          var existing = next.items.filter(function (i) { return i.meal === targetMeal && i.dishId === (dish ? dish.id : src.dishId); })[0];
          if (existing) {
            existing.qty = Math.min(MAX_QTY, existing.qty + (Number(src.qty) || 1));
            addAlsoBy(existing, ctx);
            return;
          }
          next.items.push({
            id: makeId('it'),
            meal: targetMeal,
            dishId: dish ? dish.id : (src.dishId || null),
            name: dish ? dish.name : src.name,
            price: dish ? (Number(dish.price) || 0) : (Number(src.price) || 0),
            emoji: dish ? dish.emoji : src.emoji,
            category: dish ? dish.category : src.category,
            qty: clampInt(src.qty, 1, MAX_QTY, 1),
            note: trimText(src.note, 80),
            addedBy: ctx.memberId || null,
            addedByName: ctx.memberName || '',
            alsoBy: [],
            fromHistory: true,
            createdAt: ctx.now || new Date().toISOString()
          });
        });
        tm.updatedBy = ctx.memberId || null;
        tm.updatedAt = ctx.now || null;
        break;
      }

      default:
        throw new Error('不认识的操作：' + action);
    }

    rememberOp();
    next.updatedAt = ctx.now || new Date().toISOString();
    return { state: next, extra: extra };
  }

  return {
    MEALS: MEALS,
    MEAL_LABELS: MEAL_LABELS,
    DEFAULT_CATEGORIES: DEFAULT_CATEGORIES,
    SPICE_OPTIONS: SPICE_OPTIONS,
    FLAVOR_OPTIONS: FLAVOR_OPTIONS,
    MEMBER_COLORS: MEMBER_COLORS,
    DEFAULT_PASSCODE: DEFAULT_PASSCODE,
    MAX_QTY: MAX_QTY,
    defaultState: defaultState,
    ensureToday: ensureToday,
    publicState: publicState,
    summarizeMeal: summarizeMeal,
    historyEntry: historyEntry,
    apply: apply,
    clone: clone,
    makeId: makeId,
    round2: round2,
    isTime: isTime,
    isDate: isDate,
    trimText: trimText
  };
});
