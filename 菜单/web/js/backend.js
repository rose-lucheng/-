/*!
 * 今天吃啥子 · 数据层
 * 云端模式走 CloudBase 云函数；没配置云环境时自动使用 localStorage 演示模式。
 */
(function (global) {
  'use strict';

  var core = global.MenuCore;
  var config = global.MENU_CONFIG || {};
  var LOCAL_KEY = 'menu.local.v1';
  var CODE_KEY = 'menu.familyCode';
  var IMAGE_CACHE_KEY = 'menu.imageCache.v1';
  var MEMBER_KEY = 'menu.currentMemberId';

  var mode = 'local';
  var cloudApp = null;
  var lastState = null;
  var localMemory = null;

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function now() {
    return new Date().toISOString();
  }

  function todayStr() {
    var d = new Date();
    var local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
  }

  function safeParse(text, fallback) {
    try {
      return JSON.parse(text);
    } catch (err) {
      return fallback;
    }
  }

  function readJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (err) {
      return fallback;
    }
  }

  function writeJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function getCode() {
    try {
      return localStorage.getItem(CODE_KEY) || '';
    } catch (err) {
      return '';
    }
  }

  function setCode(code) {
    try {
      if (code) localStorage.setItem(CODE_KEY, String(code));
      else localStorage.removeItem(CODE_KEY);
    } catch (err) {
      // 隐私模式下可能写不进去，本次会话仍可继续用
    }
  }

  function getMemberId() {
    try {
      return localStorage.getItem(MEMBER_KEY) || '';
    } catch (err) {
      return '';
    }
  }

  function setMemberId(id) {
    try {
      if (id) localStorage.setItem(MEMBER_KEY, String(id));
      else localStorage.removeItem(MEMBER_KEY);
    } catch (err) {
      // 忽略
    }
  }

  function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function publicState(state) {
    var pub = core.publicState(state);
    pub.serverNow = now();
    pub.serverDate = todayStr();
    return pub;
  }

  /* ------------------------------ 图片压缩 ------------------------------ */

  function loadImage(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('图片读取失败，请换一张试试')); };
      img.src = url;
    });
  }

  function canvasToJpeg(img, maxDim, quality) {
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    var ratio = Math.min(1, maxDim / Math.max(w, h));
    var width = Math.max(1, Math.round(w * ratio));
    var height = Math.max(1, Math.round(h * ratio));
    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', quality);
  }

  function dataUrlToBlob(dataUrl) {
    var parts = String(dataUrl || '').split(',');
    if (parts.length !== 2) throw new Error('图片数据不完整');
    var mime = (/data:([^;]+);base64/.exec(parts[0]) || [])[1] || 'image/jpeg';
    var binary = atob(parts[1]);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  async function compressImage(file) {
    if (!file) throw new Error('没有选择图片');
    if (!/^image\//.test(file.type || '')) throw new Error('请选择图片文件');
    if (file.size > 15 * 1024 * 1024) throw new Error('原图超过 15MB，请换一张');
    var objectUrl = URL.createObjectURL(file);
    try {
      var img = await loadImage(objectUrl);
      var maxDim = 1000;
      var quality = 0.82;
      var dataUrl = canvasToJpeg(img, maxDim, quality);
      var guard = 0;
      while (dataUrl.length > 1800000 && guard < 4) {
        guard += 1;
        maxDim = Math.round(maxDim * 0.8);
        quality = Math.max(0.55, quality - 0.08);
        dataUrl = canvasToJpeg(img, maxDim, quality);
      }
      return dataUrl;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  /* ------------------------------ 本地模式 ------------------------------ */

  function loadLocal() {
    if (localMemory) return localMemory;
    var data = readJson(LOCAL_KEY, null);
    if (!data || !data.state) {
      data = {
        state: core.defaultState(todayStr()),
        history: {},
        createdAt: now()
      };
      data.state.rev = 1;
      localMemory = data;
      saveLocal();
      return data;
    }
    if (!data.history) data.history = {};
    localMemory = data;
    return data;
  }

  function saveLocal() {
    if (!localMemory) return;
    try {
      writeJson(LOCAL_KEY, localMemory);
    } catch (err) {
      throw new Error('本地存储满了，请在设置里导出备份后清理一些图片');
    }
  }

  function localArchive(archive) {
    if (!archive || !archive.date) return;
    var items = archive.items || [];
    var hasOut = core.MEALS.some(function (meal) {
      var m = archive.meals && archive.meals[meal];
      return m && (m.mode === 'out' || m.status === 'confirmed');
    });
    if (!items.length && !hasOut) return;
    localMemory.history[archive.date] = {
      date: archive.date,
      meals: archive.meals,
      items: items,
      archivedAt: now()
    };
  }

  function localEnsureToday() {
    var data = loadLocal();
    var result = core.ensureToday(data.state, todayStr());
    if (result.archive) localArchive(result.archive);
    if (result.changed) {
      data.state.rev = (Number(data.state.rev) || 0) + 1;
      saveLocal();
    }
    return result.state;
  }

  function localCtx(state, payload) {
    var memberId = (payload && payload.memberId) || getMemberId() || null;
    var member = (state.members || []).filter(function (m) { return m.id === memberId; })[0];
    return {
      memberId: member ? member.id : null,
      memberName: member ? member.name : '',
      now: now(),
      today: todayStr()
    };
  }

  async function localHandle(action, payload) {
    payload = payload || {};
    await wait(35);
    var data = loadLocal();
    if (action === 'init') {
      return { ok: true, needsSetup: false, familyName: data.state.settings.familyName, local: true };
    }
    var state = localEnsureToday();

    if (action === 'getState' || action === 'bootstrap') {
      return { ok: true, state: publicState(state), needsSetup: false, local: true };
    }

    if (action === 'history.list') {
      var todayEntry = core.historyEntry(state);
      var entries = [];
      var todayHasData = todayEntry.items.length > 0 || core.MEALS.some(function (meal) {
        var m = todayEntry.meals[meal];
        return m && (m.mode === 'out' || m.status === 'confirmed');
      });
      if (todayHasData) entries.push(todayEntry);
      Object.keys(data.history).sort().reverse().forEach(function (date) {
        if (date === todayEntry.date) return;
        var h = data.history[date];
        if (h && h.date) entries.push({ date: h.date, meals: h.meals || {}, items: h.items || [] });
      });
      return { ok: true, entries: entries.slice(0, 60), state: publicState(state), local: true };
    }

    if (action === 'history.repeat') {
      var sourceItems = [];
      if (payload.date === state.currentDate) {
        sourceItems = (state.items || []).filter(function (i) { return i.meal === payload.sourceMeal; });
      } else {
        var hd = data.history[payload.date];
        sourceItems = hd ? (hd.items || []).filter(function (i) { return i.meal === payload.sourceMeal; }) : [];
      }
      if (!sourceItems.length) throw new Error('这餐没有可复制的菜');
      var rpt = core.apply(state, 'history.repeat', {
        targetMeal: payload.targetMeal,
        sourceItems: sourceItems,
        __opId: payload.__opId
      }, localCtx(state, payload));
      rpt.state.rev = (Number(rpt.state.rev) || 0) + 1;
      data.state = rpt.state;
      saveLocal();
      return { ok: true, state: publicState(rpt.state), extra: rpt.extra, local: true };
    }

    if (action === 'image.upload') {
      var target = (state.dishes || []).filter(function (d) { return d.id === payload.dishId; })[0];
      if (!target) throw new Error('菜品不存在');
      target.image = payload.dataUrl;
      target.updatedAt = now();
      state.rev = (Number(state.rev) || 0) + 1;
      data.state = state;
      saveLocal();
      return { ok: true, image: payload.dataUrl, url: payload.dataUrl, state: publicState(state), local: true };
    }

    if (action === 'images.urls') {
      return { ok: true, urls: {}, local: true };
    }

    if (action === 'export') {
      return {
        ok: true,
        exportedAt: now(),
        state: publicState(state),
        history: Object.keys(data.history).map(function (k) { return data.history[k]; }),
        app: '今天吃啥子'
      };
    }

    var result = core.apply(state, action, payload, localCtx(state, payload));
    result.state.rev = (Number(result.state.rev) || 0) + 1;
    data.state = result.state;
    saveLocal();
    return { ok: true, state: publicState(result.state), extra: result.extra, local: true };
  }

  /* ------------------------------ 云端模式 ------------------------------ */

  function initCloud() {
    if (!config.envId || !config.accessKey) return false;
    if (!global.cloudbase) throw new Error('CloudBase SDK 没有加载成功');
    cloudApp = global.cloudbase.init({
      env: config.envId,
      accessKey: config.accessKey,
      region: config.region || 'ap-shanghai'
    });
    mode = 'cloud';
    return true;
  }

  async function callCloud(action, payload) {
    if (!cloudApp) throw new Error('云环境还没配置好');
    var data = Object.assign({ action: action, code: getCode(), memberId: getMemberId() }, payload || {});
    var res = await cloudApp.callFunction({
      name: config.functionName || 'menuApi',
      data: data
    });
    var result = res && res.result;
    if (typeof result === 'string') result = safeParse(result, null);
    if (!result) throw new Error('云函数没有返回数据');
    if (!result.ok) {
      var err = new Error(result.error || '操作失败');
      err.code = result.code || 'ERROR';
      throw err;
    }
    if (result.state) lastState = result.state;
    return result;
  }

  function readImageCache() {
    var cache = readJson(IMAGE_CACHE_KEY, {}) || {};
    var current = Math.floor(Date.now() / 1000);
    Object.keys(cache).forEach(function (key) {
      if (!cache[key] || !cache[key].url || (cache[key].exp || 0) < current + 3600) delete cache[key];
    });
    return cache;
  }

  function writeImageCache(cache) {
    try {
      writeJson(IMAGE_CACHE_KEY, cache);
    } catch (err) {
      // 缓存写不进去不影响主流程
    }
  }

  async function resolveCloudImages(dishes) {
    var cache = readImageCache();
    var missing = [];
    (dishes || []).forEach(function (dish) {
      var id = dish && dish.image;
      if (!id || !/^cloud:\/\//.test(id)) return;
      if (!cache[id]) missing.push(id);
    });
    if (missing.length) {
      try {
        for (var start = 0; start < missing.length; start += 50) {
          var chunk = missing.slice(start, start + 50);
          var res = await callCloud('images.urls', { fileIds: chunk });
          var urls = res.urls || {};
          Object.keys(urls).forEach(function (fileID) {
            cache[fileID] = { url: urls[fileID], exp: Math.floor(Date.now() / 1000) + 6 * 24 * 3600 };
          });
        }
        writeImageCache(cache);
      } catch (err) {
        console.warn('图片链接获取失败', err);
      }
    }
    var map = {};
    (dishes || []).forEach(function (dish) {
      var id = dish && dish.image;
      if (!id) return;
      if (/^data:/.test(id)) map[id] = id;
      else if (cache[id] && cache[id].url) map[id] = cache[id].url;
    });
    return map;
  }

  async function cloudHandle(action, payload) {
    return callCloud(action, payload);
  }

  var Backend = {
    init: async function () {
      if (config.envId && config.accessKey) {
        initCloud();
      } else {
        mode = 'local';
      }
      return mode;
    },
    getMode: function () { return mode; },
    getCode: getCode,
    setCode: setCode,
    getMemberId: getMemberId,
    setMemberId: setMemberId,
    handle: function (action, payload) {
      if (mode === 'cloud') return cloudHandle(action, payload);
      return localHandle(action, payload);
    },
    uploadImage: async function (dishId, file) {
      var dataUrl = await compressImage(file);
      if (mode === 'cloud') {
        if (!cloudApp || typeof cloudApp.uploadFile !== 'function') {
          throw new Error('云存储还没准备好');
        }
        var blob = dataUrlToBlob(dataUrl);
        var safeId = String(dishId || 'dish').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'dish';
        var cloudPath = 'dishes/' + safeId + '-' + Date.now() + '.jpg';
        var fileName = cloudPath.split('/').pop();
        var uploadRes = await cloudApp.uploadFile({
          cloudPath: cloudPath,
          filePath: new File([blob], fileName, { type: 'image/jpeg' })
        });
        var fileID = uploadRes && (uploadRes.fileID || (uploadRes.data && uploadRes.data.fileID));
        if (!fileID) throw new Error('图片上传没有返回 fileID，请检查云存储权限');
        return await callCloud('image.attach', { dishId: dishId, fileID: fileID });
      }
      return await localHandle('image.upload', { dishId: dishId, dataUrl: dataUrl });
    },
    resolveImageUrls: async function (dishes) {
      if (mode === 'cloud') return resolveCloudImages(dishes);
      return {};
    },
    resetLocal: function () {
      try {
        localStorage.removeItem(LOCAL_KEY);
      } catch (err) {
        // 忽略隐私模式写入失败
      }
      localMemory = null;
    },
    clearCode: function () { setCode(''); },
    lastState: function () { return lastState; }
  };

  global.MenuBackend = Backend;
})(window);
