/*!
 * 今天吃啥子 · 云函数 API
 * 所有数据读写都走这里，数据库/存储不直接暴露给前端。
 */
'use strict';

const crypto = require('crypto');
const cloudbase = require('@cloudbase/node-sdk');
const core = require('./core');

const app = cloudbase.init({ env: cloudbase.DYNAMIC_CURRENT_ENV });
const db = app.database();

const APP_COLLECTION = 'app';
const HISTORY_COLLECTION = 'history';
const APP_DOC_ID = 'main';
const MAX_HISTORY = 60;
const IMAGE_MAX_BYTES = 2 * 1024 * 1024;
const IMAGE_URL_MAX_AGE = 7 * 24 * 60 * 60;

let collectionsReady = false;

function nowIso() {
  return new Date().toISOString();
}

function todayStr() {
  // 家庭使用按北京时间算“今天”
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeDoc(res) {
  if (!res) return null;
  const data = res.data;
  if (Array.isArray(data)) return data[0] || null;
  if (data && typeof data === 'object') return data;
  return null;
}

function normalizeList(res) {
  if (!res) return [];
  if (Array.isArray(res.data)) return res.data;
  return [];
}

function stripId(doc) {
  const data = Object.assign({}, doc);
  delete data._id;
  return data;
}

async function ensureCollections() {
  if (collectionsReady) return;
  const names = [APP_COLLECTION, HISTORY_COLLECTION];
  for (const name of names) {
    if (typeof db.createCollection !== 'function') break;
    try {
      await db.createCollection(name);
    } catch (err) {
      // 已存在是正常情况
    }
  }
  collectionsReady = true;
}

async function getRaw() {
  await ensureCollections();
  const res = await db.collection(APP_COLLECTION).doc(APP_DOC_ID).get();
  return normalizeDoc(res);
}

async function persist(state) {
  const data = stripId(state);
  data.updatedAt = data.updatedAt || nowIso();
  await db.collection(APP_COLLECTION).doc(APP_DOC_ID).set(data);
  return data;
}

async function seedState() {
  const state = core.defaultState(todayStr());
  state.rev = 0;
  state.createdAt = nowIso();
  await persist(state);
  return getRaw();
}

async function loadState() {
  let doc = await getRaw();
  if (!doc) {
    await seedState();
    doc = await getRaw();
  }
  if (!doc) throw new Error('初始化数据失败，请检查云开发环境');
  return doc;
}

function verifyCode(state, code) {
  if (!state) throw new Error('数据还没准备好');
  const expected = String((state.settings && state.settings.passcode) || '');
  const input = String(code || '');
  if (!expected || input !== expected) {
    const err = new Error('家庭口令不对');
    err.code = 'AUTH';
    throw err;
  }
}

function publicState(state) {
  const pub = core.publicState(state);
  pub.serverNow = nowIso();
  pub.serverDate = todayStr();
  return pub;
}

async function archiveDay(archive) {
  if (!archive || !archive.date) return;
  const items = archive.items || [];
  const hasOut = core.MEALS.some((meal) => {
    const m = archive.meals && archive.meals[meal];
    return m && (m.mode === 'out' || m.status === 'confirmed');
  });
  if (!items.length && !hasOut) return;
  await db.collection(HISTORY_COLLECTION).doc(archive.date).set({
    date: archive.date,
    meals: archive.meals || {},
    items: items,
    archivedAt: nowIso()
  });
}

async function maybeRollover(state) {
  const result = core.ensureToday(state, todayStr());
  if (result.archive) await archiveDay(result.archive);
  if (result.changed) {
    result.state.rev = (Number(result.state.rev) || 0) + 1;
    await persist(result.state);
  }
  return result.state;
}

function makeCtx(event, state) {
  const memberId = event.memberId || null;
  const member = (state.members || []).filter((m) => m.id === memberId && m.active)[0];
  return {
    memberId: member ? member.id : null,
    memberName: member ? member.name : '',
    now: nowIso(),
    today: todayStr()
  };
}

async function mutate(event, action, payload) {
  const code = event.code;
  let lastError = null;

  for (let attempt = 0; attempt < 6; attempt += 1) {
    let state = await getRaw();
    if (!state) {
      await seedState();
      state = await getRaw();
    }
    verifyCode(state, code);

    const rolled = core.ensureToday(state, todayStr());
    if (rolled.archive) await archiveDay(rolled.archive);

    const ctx = makeCtx(event, rolled.state);
    const applied = core.apply(rolled.state, action, payload || {}, ctx);
    const next = applied.state;
    const token = crypto.randomBytes(10).toString('hex');
    next.rev = (Number(state.rev) || 0) + 1;
    next.writeToken = token;
    next.updatedAt = nowIso();

    await persist(next);
    const check = await getRaw();
    if (check && check.writeToken === token) {
      return {
        ok: true,
        state: publicState(check),
        extra: applied.extra || {},
        serverNow: nowIso()
      };
    }

    lastError = new Error('保存时遇到并发修改');
    await sleep(40 + Math.floor(Math.random() * 120));
  }

  throw lastError || new Error('保存失败，请再试一次');
}

function safeFileName(id) {
  return String(id || 'dish').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'dish';
}

async function tempUrls(fileIds) {
  const ids = Array.from(new Set((fileIds || []).filter((id) => /^cloud:\/\//.test(String(id || ''))))).slice(0, 50);
  if (!ids.length) return {};
  const result = await app.getTempFileURL({
    fileList: ids.map((fileID) => ({ fileID, maxAge: IMAGE_URL_MAX_AGE }))
  });
  const map = {};
  const list = (result && result.fileList) || [];
  list.forEach((item) => {
    if (item && item.fileID && item.tempFileURL) map[item.fileID] = item.tempFileURL;
  });
  return map;
}

async function attachImageToDish(event, dishId, fileID, oldImage) {
  const urls = await tempUrls([fileID]);
  if (!urls[fileID]) throw new Error('图片不存在或没有访问权限');

  let lastError = null;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const current = await loadState();
    verifyCode(current, event.code);
    const target = (current.dishes || []).filter((d) => d.id === dishId)[0];
    if (!target) throw new Error('菜品不存在');
    target.image = fileID;
    target.updatedAt = nowIso();
    const token = crypto.randomBytes(10).toString('hex');
    current.rev = (Number(current.rev) || 0) + 1;
    current.writeToken = token;
    current.updatedAt = nowIso();
    await persist(current);
    const check = await getRaw();
    if (check && check.writeToken === token) {
      if (oldImage && oldImage !== fileID && /^cloud:\/\//.test(oldImage)) {
        try {
          await app.deleteFile({ fileList: [oldImage] });
        } catch (err) {
          // 旧图删除失败不影响使用
        }
      }
      return {
        ok: true,
        image: fileID,
        url: urls[fileID] || '',
        state: publicState(check)
      };
    }
    lastError = new Error('保存图片时遇到并发修改');
    await sleep(50);
  }
  throw lastError || new Error('图片保存失败');
}

async function attachUploadedImage(event) {
  const state = await loadState();
  verifyCode(state, event.code);
  const dishId = String(event.dishId || '');
  const dish = (state.dishes || []).filter((d) => d.id === dishId)[0];
  if (!dish) throw new Error('菜品不存在');
  const fileID = String(event.fileID || '');
  if (!/^cloud:\/\/.+\/dishes\/[^/]+\.(jpg|jpeg|png|webp)$/i.test(fileID)) {
    throw new Error('图片路径不对，请重新上传');
  }
  return await attachImageToDish(event, dishId, fileID, dish.image);
}

async function uploadDishImage(event, payload) {
  // 旧版 base64 上传通道，保留兼容；网页端现在走直传 + image.attach。
  const state = await loadState();
  verifyCode(state, event.code);

  const dishId = String(payload.dishId || '');
  const dish = (state.dishes || []).filter((d) => d.id === dishId)[0];
  if (!dish) throw new Error('菜品不存在');

  const dataUrl = String(payload.dataUrl || '');
  const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!match) throw new Error('图片格式不支持');
  const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
  if (!buffer.length) throw new Error('图片是空的');
  if (buffer.length > IMAGE_MAX_BYTES) throw new Error('图片太大了，请换一张小一点的');

  const ext = match[1] === 'png' ? 'png' : match[1] === 'webp' ? 'webp' : 'jpg';
  const cloudPath = 'dishes/' + safeFileName(dishId) + '-' + Date.now() + '.' + ext;
  const uploaded = await app.uploadFile({ cloudPath, fileContent: buffer });
  if (!uploaded || !uploaded.fileID) throw new Error('图片上传失败');
  return await attachImageToDish(event, dishId, uploaded.fileID, dish.image);
}

async function historyList(event) {
  let state = await loadState();
  verifyCode(state, event.code);
  state = await maybeRollover(state);
  const limit = Math.max(1, Math.min(60, parseInt(event.limit, 10) || MAX_HISTORY));

  const res = await db.collection(HISTORY_COLLECTION)
    .orderBy('date', 'desc')
    .limit(limit)
    .get();
  const archived = normalizeList(res);

  const entries = [];
  const todayEntry = core.historyEntry(state);
  const todayHasData = todayEntry.items.length > 0 || core.MEALS.some((meal) => {
    const m = todayEntry.meals[meal];
    return m && (m.mode === 'out' || m.status === 'confirmed');
  });
  if (todayHasData) entries.push(todayEntry);
  archived.forEach((doc) => {
    if (!doc || !doc.date || doc.date === todayEntry.date) return;
    entries.push({
      date: doc.date,
      meals: doc.meals || {},
      items: doc.items || []
    });
  });

  return {
    ok: true,
    entries,
    state: publicState(state),
    serverNow: nowIso()
  };
}

async function repeatHistory(event) {
  const state = await loadState();
  verifyCode(state, event.code);
  const targetMeal = event.targetMeal;
  const date = String(event.date || '');
  let sourceItems = [];

  if (date === todayStr()) {
    sourceItems = (state.items || []).filter((item) => item.meal === event.sourceMeal);
  } else {
    const res = await db.collection(HISTORY_COLLECTION).doc(date).get();
    const doc = normalizeDoc(res);
    if (!doc) throw new Error('找不到这一天的记录');
    sourceItems = (doc.items || []).filter((item) => item.meal === event.sourceMeal);
  }
  if (!sourceItems.length) throw new Error('这餐没有可复制的菜');

  return mutate(event, 'history.repeat', {
    targetMeal,
    sourceItems: sourceItems,
    __opId: event.__opId
  });
}

async function exportData(event) {
  let state = await loadState();
  verifyCode(state, event.code);
  state = await maybeRollover(state);
  const res = await db.collection(HISTORY_COLLECTION).orderBy('date', 'desc').limit(200).get();
  return {
    ok: true,
    exportedAt: nowIso(),
    state: publicState(state),
    history: normalizeList(res),
    app: '今天吃啥子'
  };
}

exports.main = async (event) => {
  event = event || {};
  const action = String(event.action || 'getState');
  try {
    if (action === 'health') {
      return { ok: true, app: '今天吃啥子', version: 1, time: nowIso() };
    }

    if (action === 'init') {
      await ensureCollections();
      const state = await getRaw();
      return {
        ok: true,
        needsSetup: !state,
        familyName: (state && state.settings && state.settings.familyName) || '今天吃啥子',
        serverNow: nowIso()
      };
    }

    if (action === 'getState' || action === 'bootstrap') {
      let raw = await getRaw();
      const created = !raw;
      if (!raw) {
        await seedState();
        raw = await getRaw();
      }
      verifyCode(raw, event.code);
      const state = await maybeRollover(raw);
      return {
        ok: true,
        state: publicState(state),
        needsSetup: created,
        serverNow: nowIso(),
        serverDate: todayStr()
      };
    }

    if (action === 'images.urls') {
      const state = await loadState();
      verifyCode(state, event.code);
      const urls = await tempUrls(event.fileIds || []);
      return { ok: true, urls };
    }

    if (action === 'image.attach') {
      return await attachUploadedImage(event);
    }

    if (action === 'image.upload') {
      return await uploadDishImage(event, event);
    }

    if (action === 'history.list') {
      return await historyList(event);
    }

    if (action === 'history.repeat') {
      return await repeatHistory(event);
    }

    if (action === 'export') {
      return await exportData(event);
    }

    if (action === 'meal.update') {
      return await mutate(event, 'meal.update', { meal: event.meal, patch: event.patch, __opId: event.__opId });
    }
    if (action === 'item.add') {
      return await mutate(event, 'item.add', { meal: event.meal, dishId: event.dishId, __opId: event.__opId });
    }
    if (action === 'item.qty') {
      return await mutate(event, 'item.qty', { itemId: event.itemId, qty: event.qty, __opId: event.__opId });
    }
    if (action === 'item.note') {
      return await mutate(event, 'item.note', { itemId: event.itemId, note: event.note, __opId: event.__opId });
    }
    if (action === 'item.remove') {
      return await mutate(event, 'item.remove', { itemId: event.itemId, __opId: event.__opId });
    }
    if (action === 'meal.clear') {
      return await mutate(event, 'meal.clear', { meal: event.meal, __opId: event.__opId });
    }
    if (action === 'meal.confirm') {
      return await mutate(event, 'meal.confirm', { meal: event.meal, __opId: event.__opId });
    }
    if (action === 'meal.unconfirm') {
      return await mutate(event, 'meal.unconfirm', { meal: event.meal, __opId: event.__opId });
    }
    if (action === 'dish.save') {
      return await mutate(event, 'dish.save', { dish: event.dish, __opId: event.__opId });
    }
    if (action === 'dish.toggle') {
      return await mutate(event, 'dish.toggle', { dishId: event.dishId, enabled: event.enabled, __opId: event.__opId });
    }
    if (action === 'dish.delete') {
      return await mutate(event, 'dish.delete', { dishId: event.dishId, __opId: event.__opId });
    }
    if (action === 'member.save') {
      return await mutate(event, 'member.save', { member: event.member, __opId: event.__opId });
    }
    if (action === 'member.delete') {
      return await mutate(event, 'member.delete', { memberId: event.memberId, __opId: event.__opId });
    }
    if (action === 'settings.update') {
      return await mutate(event, 'settings.update', { patch: event.patch, __opId: event.__opId });
    }
    if (action === 'code.change') {
      return await mutate(event, 'code.change', { oldCode: event.oldCode, newCode: event.newCode, __opId: event.__opId });
    }

    return { ok: false, error: '不认识的操作：' + action, code: 'UNKNOWN_ACTION' };
  } catch (err) {
    if (!err || err.code !== 'AUTH') {
      console.error('[menuApi]', action, err && err.stack ? err.stack : err);
    }
    return {
      ok: false,
      error: (err && err.message) || '服务开小差了，请稍后再试',
      code: (err && err.code) || 'ERROR'
    };
  }
};
