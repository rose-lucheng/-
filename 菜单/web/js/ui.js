/*!
 * 今天吃啥子 · UI 小工具
 */
(function (global) {
  'use strict';

  var ICONS = {
    bowl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11h16a8 8 0 0 1-16 0Z"/><path d="M7 20h10"/><path d="M9 7c0-1.2 1-1.5 1-2.5M13 7c0-1.2 1-1.5 1-2.5M17 7c0-1.2 1-1.5 1-2.5"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3.5" width="16" height="17" rx="3"/><path d="M8 8.5h8M8 12h8M8 15.5h5"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 1.8"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9a2.5 2.5 0 0 0-3.5-3.5L4.5 16.5 4 20Z"/><path d="m13.5 7 3.5 3.5"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l.8 13h9.4l.8-13M10 11v5M14 11v5"/></svg>',
    camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8.5h3l1.5-2h7l1.5 2h3v10H4Z"/><circle cx="12" cy="13.5" r="3.2"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 6.3"/><path d="M20 5v6h-6"/></svg>',
    users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3"/><path d="M3.5 19c.6-3.3 2.7-5 5.5-5s4.9 1.7 5.5 5"/><path d="M16 5.5a3 3 0 0 1 0 5.8M17.5 14.5c2 .5 3.1 2 3.5 4.5"/></svg>',
    wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.5h14a2 2 0 0 1 2 2v9H4a1.5 1.5 0 0 1-1.5-1.5v-13A1.5 1.5 0 0 1 4 1.5h12"/><path d="M15.5 12h4.5v3h-4.5a1.5 1.5 0 0 1 0-3Z"/></svg>',
    note: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h14v16H5z"/><path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 6-6 6 6 6"/></svg>',
    sparkle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z"/><path d="m19 16 .7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16Z"/></svg>',
    logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10 4H5v16h5M14 8l4 4-4 4M9 12h9"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M4 19h16"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="10" width="15" height="10" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m4 10 8-6 8 6v10H4Z"/><path d="M9.5 20v-5h5v5"/></svg>'
  };

  function icon(name, cls) {
    return '<span class="icon ' + (cls || '') + '" aria-hidden="true">' + (ICONS[name] || '') + '</span>';
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function money(value) {
    var n = Number(value) || 0;
    var s = n.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
    return '¥' + s;
  }

  function parseDate(dateStr) {
    var parts = String(dateStr || '').split('-').map(Number);
    if (parts.length !== 3) return new Date();
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function weekday(dateStr) {
    return ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][parseDate(dateStr).getDay()];
  }

  function dateFull(dateStr) {
    var d = parseDate(dateStr);
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 · ' + weekday(dateStr);
  }

  function dateShort(dateStr) {
    var d = parseDate(dateStr);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }

  function dateRelative(dateStr) {
    var today = todayStr();
    if (dateStr === today) return '今天';
    var t = parseDate(today).getTime();
    var d = parseDate(dateStr).getTime();
    if (t - d === 86400000) return '昨天';
    if (t - d === 172800000) return '前天';
    return dateShort(dateStr);
  }

  function minutesUntil(timeStr) {
    if (!/^\d{2}:\d{2}$/.test(timeStr || '')) return null;
    var now = new Date();
    var parts = timeStr.split(':').map(Number);
    var target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), parts[0], parts[1], 0, 0);
    return Math.round((target.getTime() - now.getTime()) / 60000);
  }

  function timeLeftText(timeStr) {
    var diff = minutesUntil(timeStr);
    if (diff === null) return { text: '', late: false, soon: false };
    if (diff < 0) {
      var late = Math.abs(diff);
      return { text: '已过预计时间 ' + (late >= 60 ? Math.floor(late / 60) + ' 小时 ' + (late % 60) + ' 分' : late + ' 分钟'), late: true, soon: false };
    }
    if (diff <= 15) return { text: '快开饭啦，还有 ' + diff + ' 分钟', late: false, soon: true };
    if (diff < 60) return { text: '距开饭还有 ' + diff + ' 分钟', late: false, soon: false };
    var h = Math.floor(diff / 60);
    var m = diff % 60;
    return { text: '距开饭还有 ' + h + ' 小时' + (m ? ' ' + m + ' 分' : ''), late: false, soon: false };
  }

  function initials(name) {
    var s = String(name || '?').trim();
    return s.slice(0, 1) || '?';
  }

  function avatar(member, cls) {
    if (!member) return '';
    return '<span class="avatar ' + (cls || '') + '" style="--avatar-color:' + esc(member.color || '#A66B45') + '">' + esc(initials(member.name)) + '</span>';
  }

  function toast(message, type) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.className = 'toast show ' + (type || '');
    clearTimeout(el._timer);
    el._timer = setTimeout(function () {
      el.className = 'toast ' + (type || '');
    }, 2400);
  }

  var sheetState = { open: false, onClose: null };

  function sheetOpen() {
    return sheetState.open;
  }

  function closeSheet() {
    var root = document.getElementById('sheet-root');
    if (!root) return;
    root.innerHTML = '';
    root.classList.remove('open');
    document.body.classList.remove('sheet-open');
    sheetState.open = false;
    var cb = sheetState.onClose;
    sheetState.onClose = null;
    if (cb) cb();
  }

  function openSheet(opts) {
    opts = opts || {};
    var root = document.getElementById('sheet-root');
    if (!root) return;
    var toastEl = document.getElementById('toast');
    if (toastEl) toastEl.className = 'toast';
    var overlayClass = opts.wide ? 'sheet-wrap wide' : 'sheet-wrap';
    root.innerHTML =
      '<div class="' + overlayClass + '" data-act="close-sheet">' +
        '<div class="sheet" role="dialog" aria-modal="true" aria-label="' + esc(opts.title || '') + '" data-stop="1">' +
          '<div class="sheet-grab"></div>' +
          '<header class="sheet-head">' +
            '<div class="sheet-heading">' +
              (opts.eyebrow ? '<p class="eyebrow">' + esc(opts.eyebrow) + '</p>' : '') +
              '<h2>' + esc(opts.title || '') + '</h2>' +
              (opts.subtitle ? '<p class="sheet-sub">' + esc(opts.subtitle) + '</p>' : '') +
            '</div>' +
            '<button type="button" class="icon-btn sheet-close" data-act="close-sheet" aria-label="关闭">' + icon('x') + '</button>' +
          '</header>' +
          '<div class="sheet-body">' + (opts.body || '') + '</div>' +
          (opts.footer ? '<footer class="sheet-foot">' + opts.footer + '</footer>' : '') +
        '</div>' +
      '</div>';
    root.classList.add('open');
    document.body.classList.add('sheet-open');
    sheetState.open = true;
    sheetState.onClose = opts.onClose || null;
    if (typeof opts.onMount === 'function') {
      requestAnimationFrame(function () { opts.onMount(root); });
    }
  }

  function confirmSheet(opts) {
    opts = opts || {};
    openSheet({
      title: opts.title || '确认一下',
      subtitle: opts.subtitle || '',
      body: '<p class="confirm-text">' + esc(opts.message || '确定要这么做吗？') + '</p>',
      footer:
        '<button type="button" class="btn ghost" data-act="close-sheet">再想想</button>' +
        '<button type="button" class="btn primary" id="confirm-sheet-ok">' + esc(opts.confirmText || '确定') + '</button>',
      onMount: function (root) {
        var ok = root.querySelector('#confirm-sheet-ok');
        if (ok) {
          ok.addEventListener('click', async function () {
            ok.disabled = true;
            try {
              if (opts.onConfirm) await opts.onConfirm();
              closeSheet();
            } catch (err) {
              toast(err && err.message ? err.message : '操作没成功，再试一次', 'error');
            } finally {
              ok.disabled = false;
            }
          });
        }
      }
    });
  }

  function setLoading(on, text) {
    var el = document.getElementById('loading');
    if (!el) return;
    el.classList.toggle('show', !!on);
    var label = el.querySelector('.loading-text');
    if (label && text) label.textContent = text;
  }

  function debounce(fn, wait) {
    var timer = null;
    return function () {
      var args = arguments;
      var self = this;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(self, args); }, wait);
    };
  }

  var UI = {
    icon: icon,
    esc: esc,
    money: money,
    parseDate: parseDate,
    todayStr: todayStr,
    weekday: weekday,
    dateFull: dateFull,
    dateShort: dateShort,
    dateRelative: dateRelative,
    timeLeftText: timeLeftText,
    minutesUntil: minutesUntil,
    initials: initials,
    avatar: avatar,
    toast: toast,
    openSheet: openSheet,
    closeSheet: closeSheet,
    sheetOpen: sheetOpen,
    confirmSheet: confirmSheet,
    setLoading: setLoading,
    debounce: debounce
  };

  global.MenuUI = UI;
})(window);
