/*
 * app.js：遊戲流程（首頁 → 任務開場 → 各關 → 結局）。
 * 新增關卡不用改這個檔，只要改試算表或 missions.json。
 */
(function () {
  'use strict';
  var Core = window.VRCore;
  var CFG = window.VR_CONFIG || {};
  var COLORS = {
    btn: '#2d5fd1', hover: '#4f8cff', card: '#26325a', good: '#1f9d63', bad: '#c0392b',
    picked: '#8e5bd6', accent: '#e0a526', dim: '#3a4363'
  };
  var THEMES = {
    space: { sky: '#03040c', floor: '#141a2e', ring: '#3d7bff', stars: true },
    lab: { sky: '#1d2b3a', floor: '#2f3d4d', ring: '#3fd0c9', stars: false },
    nature: { sky: '#6fa8dc', floor: '#3f6b3a', ring: '#f2d16b', stars: false }
  };

  var scene, ui, World = window.VRWorld, state = { missions: [], problems: [], source: '' };

  // ---------- 小工具 ----------
  function el(parent, attrs) {
    var e = document.createElement('a-entity');
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    parent.appendChild(e);
    return e;
  }
  function panel(parent, pos, opts) {
    return el(parent, { position: pos, 'ui-panel': opts });
  }
  function button(parent, pos, label, opts, onPress) {
    var o = Object.assign({ text: label, width: 0.5, height: 0.17, bg: COLORS.btn, fontSize: 40, bold: true }, opts || {});
    var e = el(parent, { position: pos, 'ui-panel': o, 'ui-button': { hover: COLORS.hover } });
    if (onPress) e.addEventListener('press', function () { beep('click'); onPress(e); });
    return e;
  }
  function paint(e, color) {
    e.setAttribute('ui-panel', 'bg', color);
    var b = e.components['ui-button'];
    if (b) b.base = color;
  }
  function setText(e, text) { e.setAttribute('ui-panel', 'text', text); }
  function disable(e, yes) { e.setAttribute('ui-button', 'disabled', yes !== false); }
  function clear() { while (ui.firstChild) ui.removeChild(ui.firstChild); }
  function fmtTime(ms) {
    var s = Math.round(ms / 1000);
    return Math.floor(s / 60) + ' 分 ' + (s % 60) + ' 秒';
  }

  // ---------- 音效（不用音檔） ----------
  var audio;
  function beep(kind) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      var notes = { click: [660], good: [523, 659, 784], bad: [220, 196], win: [523, 659, 784, 1047] }[kind] || [440];
      notes.forEach(function (f, i) {
        var o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.11;
        o.frequency.value = f; o.type = kind === 'bad' ? 'square' : 'sine';
        g.gain.setValueAtTime(kind === 'click' ? 0.05 : 0.12, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + 0.2);
      });
    } catch (err) { /* 沒有聲音也沒關係 */ }
  }

  // ---------- 場景 ----------
  function applyTheme(name) {
    var t = THEMES[name] || THEMES.space;
    document.getElementById('sky').setAttribute('color', t.sky);
    document.getElementById('stars').setAttribute('visible', t.stars);
    World.theme(name);
  }

  // 讓畫面回到使用者正前方、配合坐著或站著的高度
  function recenter() {
    var cam = document.getElementById('camera').object3D;
    var p = new THREE.Vector3(), q = new THREE.Quaternion();
    cam.getWorldPosition(p); cam.getWorldQuaternion(q);
    var e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
    var world = document.getElementById('world').object3D;
    world.position.set(p.x, p.y - 1.6, p.z);
    world.rotation.set(0, e.y, 0);
  }

  // 右側固定按鈕
  function sideButtons(extra) {
    var side = el(ui, { position: '1.5 0 -1.75', rotation: '0 -32 0' });
    (extra || []).forEach(function (b, i) {
      button(side, '0 ' + (1.35 - i * 0.22) + ' 0', b.label, { width: 0.46, bg: b.bg || COLORS.dim, fontSize: 36 }, b.onPress);
    });
    var n = (extra || []).length;
    button(side, '0 ' + (1.35 - n * 0.22) + ' 0', '畫面置中', { width: 0.46, bg: COLORS.dim, fontSize: 36 }, recenter);
    return side;
  }

  // ---------- 首頁 ----------
  function showHome(page) {
    page = page || 0;
    clear(); applyTheme('space'); World.resetMission(); World.setStage('#3d7bff', CFG.title || 'VR 解謎教室');
    panel(ui, '0 2.1 -2.2', { text: CFG.title || 'VR 解謎教室', width: 2.4, height: 0.3, fontSize: 80, bold: true, bg: '#0d1530' });
    var errCount = state.problems.filter(function (p) { return p.level === 'error'; }).length;
    var sub = '選一個任務開始';
    if (errCount) sub += '（有 ' + errCount + ' 個關卡資料要修正，請在電腦開啟檢查頁）';
    panel(ui, '0 1.86 -2.2', { text: sub, width: 2.4, height: 0.14, fontSize: 34, bg: '#0d1530', opacity: 0.6 });

    var per = 6, list = state.missions.slice(page * per, page * per + per);
    if (!state.missions.length) {
      panel(ui, '0 1.35 -2.2', { text: '還沒有可以玩的任務。\n請在電腦打開本頁網址加上 ?check=1，看看資料哪裡要修正。', width: 2.2, height: 0.6, fontSize: 40 });
    }
    list.forEach(function (m, i) {
      var col = i % 2, row = Math.floor(i / 2);
      var meta = [m.subject, m.grade, m.unit].filter(Boolean).join('・');
      button(ui, (col ? 0.6 : -0.6) + ' ' + (1.58 - row * 0.36) + ' -2.1',
        m.title + (meta ? '\n' + meta : ''),
        { width: 1.12, height: 0.3, bg: COLORS.card, fontSize: 38, bold: false },
        function () { startMission(m); });
    });
    var pages = Math.ceil(state.missions.length / per);
    if (pages > 1) {
      if (page > 0) button(ui, '-0.6 0.5 -2.1', '上一頁', { width: 0.4 }, function () { showHome(page - 1); });
      panel(ui, '0 0.5 -2.1', { text: (page + 1) + ' / ' + pages, width: 0.4, height: 0.14, fontSize: 32, opacity: 0.4 });
      if (page < pages - 1) button(ui, '0.6 0.5 -2.1', '下一頁', { width: 0.4 }, function () { showHome(page + 1); });
    }
    sideButtons();
  }

  // ---------- 任務 ----------
  var run;
  function startMission(m) {
    run = { mission: m, index: 0, start: performance.now(), hints: 0, wrong: 0 };
    clear(); applyTheme(m.theme); World.resetMission(); World.setStage(m.stages[0].light, m.title);
    panel(ui, '0 2.1 -2.2', { text: m.title, width: 2.4, height: 0.26, fontSize: 64, bold: true, bg: '#0d1530' });
    panel(ui, '0 1.52 -2.2', { text: m.intro || '準備好了就開始吧！', width: 2.4, height: 0.82, fontSize: 42, align: 'left', valign: 'middle' });
    button(ui, '0 0.88 -2.0', '開始任務', { width: 0.7, height: 0.2, bg: COLORS.good, fontSize: 48 }, function () { goStage(0, true); });
    sideButtons([{ label: '回首頁', onPress: function () { showHome(); } }]);
  }

  function mapTitle() { return (run && run.mission.theme === 'space' ? '修復進度' : '任務進度') + '\n'; }

  function moduleLabel(s, i) { return s.module || ('第 ' + (i + 1) + ' 關'); }

  function progressText(m, idx, sep) {
    return m.stages.map(function (s, i) {
      return (i < idx ? '● ' : i === idx ? '◎ ' : '○ ') + moduleLabel(s, i);
    }).join(sep);
  }

  // 換到第 i 關：不同艙就開門、往前飄；同一艙只淡出淡入
  function goStage(i, first) {
    var m = run.mission, s = m.stages[i], prev = m.stages[i - 1], token = run;
    var move = !!s.module && (first || !prev || prev.module !== s.module);
    clear();
    World.travel(move, function () {
      World.setStage(s.light, moduleLabel(s, i));
    }, function () {
      if (run !== token) return;
      run.index = i; showStage();
    });
  }

  function showStage() {
    var m = run.mission, s = m.stages[run.index];
    clear();
    panel(ui, '0 2.42 -2.2', { text: progressText(m, run.index, '　'), width: 2.4, height: 0.12, fontSize: 28, bg: '#0d1530', opacity: 0.8 });
    World.setMap(mapTitle() + progressText(m, run.index, '\n'));
    panel(ui, '0 2.2 -2.2', {
      text: '第 ' + (run.index + 1) + ' / ' + m.stages.length + ' 關　' + s.title,
      width: 2.4, height: 0.18, fontSize: 40, bold: true, bg: COLORS.accent, color: '#1a1300'
    });
    var body = [s.story, s.prompt].filter(Boolean).join('\n\n');
    panel(ui, '0 1.78 -2.2', { text: body, width: 2.4, height: 0.64, fontSize: 40, align: 'left' });

    if (s.image) {
      var img = el(ui, {
        position: '-1.65 1.5 -1.8', rotation: '0 32 0',
        geometry: 'primitive: plane; width: 1.1; height: 0.8',
        material: 'shader: flat; transparent: true; src: url(' + s.image + ')'
      });
      img.addEventListener('materialtextureloaded', function (ev) {
        var im = ev.detail.texture && ev.detail.texture.image;
        if (im && im.width) img.setAttribute('geometry', 'height', 1.1 * im.height / im.width);
      });
    }

    var feedback = panel(ui, '0 1.34 -2.2', { text: '', width: 2.4, height: 0.17, fontSize: 32, opacity: 0 });
    var area = el(ui, { position: '0 0 -2.0' });

    var ctx = {
      area: area,
      say: function (text, color) {
        feedback.setAttribute('ui-panel', { text: text, bg: color || COLORS.dim, opacity: text ? 0.9 : 0 });
      },
      wrong: function (text) { run.wrong++; beep('bad'); World.alarm(); ctx.say(text || s.failMessage || '還不對喔，再想想看。', COLORS.bad); },
      solved: function () { solved(s, ctx); }
    };

    var extra = [];
    if (s.hint) extra.push({ label: '看提示', bg: '#7a5a12', onPress: function () { run.hints++; ctx.say('提示：' + s.hint, '#7a5a12'); } });
    extra.push({ label: '離開任務', onPress: function () { showHome(); } });
    sideButtons(extra);

    (PUZZLES[s.type] || PUZZLES.story)(s, ctx);
  }

  function solved(s, ctx) {
    var m = run.mission, i = run.index, last = i === m.stages.length - 1, token = run;
    var next = function () { if (last) showEnding(); else goStage(i + 1); };
    var clueWhere = '';
    if (s.clue) clueWhere = World.addClue(s.clue, s.cluePos);
    if (s.type === 'story' && !s.clue) { next(); return; }
    beep('good'); World.celebrate();
    World.setMap(mapTitle() + progressText(m, i + 1, '\n'));
    ctx.area.querySelectorAll('.clickable').forEach(function (b) { if (b.components['ui-button']) disable(b); else b.classList.remove('clickable'); });
    // 停一下讓學生看到綠色，再換成答對畫面
    setTimeout(function () {
      if (run !== token || !ctx.area.parentNode) return; // 已經離開這關
      ui.removeChild(ctx.area);
      ctx.say('');
      var text = (s.type === 'story' ? '' : '✔ 答對了！') + (s.success ? '\n' + s.success : '');
      if (clueWhere) text += '\n一塊密碼碎片出現在你的' + clueWhere + '，轉頭找找看！';
      panel(ui, '0 1.0 -2.0', { text: text.trim(), width: 2.2, height: 0.46, fontSize: 40, bg: COLORS.good });
      button(ui, '0 0.62 -1.95', last ? '完成任務' : '前往下一艙', { width: 0.66, height: 0.18, bg: COLORS.btn, fontSize: 44 }, next);
    }, 700);
  }

  function showEnding() {
    var m = run.mission;
    clear(); beep('win'); World.celebrate();
    World.setMap(mapTitle() + progressText(m, m.stages.length, '\n'));
    panel(ui, '0 2.1 -2.2', { text: '任務完成！', width: 2.4, height: 0.28, fontSize: 72, bold: true, bg: COLORS.good });
    panel(ui, '0 1.55 -2.2', { text: m.ending || '你完成了「' + m.title + '」！', width: 2.4, height: 0.72, fontSize: 42, align: 'left' });
    panel(ui, '0 1.07 -2.15', {
      text: '用時 ' + fmtTime(performance.now() - run.start) + '　看提示 ' + run.hints + ' 次　答錯 ' + run.wrong + ' 次',
      width: 2.2, height: 0.14, fontSize: 34, bg: COLORS.dim
    });
    button(ui, '-0.4 0.78 -2.0', '再玩一次', { width: 0.6, height: 0.18 }, function () { startMission(m); });
    button(ui, '0.4 0.78 -2.0', '回首頁', { width: 0.6, height: 0.18, bg: COLORS.dim }, function () { showHome(); });
    sideButtons();
  }

  // ---------- 各種題型 ----------
  // 把 n 張卡片排成幾列，回傳每張的位置
  function grid(n, perRow, w, h, top) {
    var out = [];
    for (var i = 0; i < n; i++) {
      var row = Math.floor(i / perRow), inRow = Math.min(perRow, n - row * perRow), col = i - row * perRow;
      var x = (col - (inRow - 1) / 2) * (w + 0.06), y = top - row * (h + 0.06);
      out.push(x.toFixed(3) + ' ' + y.toFixed(3) + ' 0');
    }
    return out;
  }

  var PUZZLES = {
    story: function (s, ctx) {
      button(ctx.area, '0 1.0 0', '繼續', { width: 0.6, height: 0.2, bg: COLORS.good, fontSize: 48 }, ctx.solved);
    },

    choice: function (s, ctx) {
      var per = s.options.length === 4 ? 2 : 3, w = per === 2 ? 1.0 : 0.72;
      var pos = grid(s.options.length, per, w, 0.2, 1.15), done = false;
      s.options.forEach(function (text, i) {
        button(ctx.area, pos[i], text, { width: w, height: 0.2, bg: COLORS.card, fontSize: 38 }, function (b) {
          if (done) return;
          if (Core.check.choice(s, i)) { done = true; paint(b, COLORS.good); ctx.solved(); }
          else { paint(b, COLORS.bad); disable(b); ctx.wrong(); }
        });
      });
    },

    order: function (s, ctx) {
      var items = Core.shuffled(s.items), count = 0, cards = [];
      var per = items.length > 4 ? 4 : items.length, w = 0.52;
      var pos = grid(items.length, per, w, 0.2, 1.15);
      ctx.say('依照順序一個一個點，已排好 0 / ' + items.length);
      items.forEach(function (text, i) {
        var b = button(ctx.area, pos[i], text, { width: w, height: 0.2, bg: COLORS.card, fontSize: 36 }, function () {
          var r = Core.check.orderStep(s, count, text);
          if (r === 'wrong') {
            count = 0;
            ctx.wrong((s.failMessage || '順序不對') + '，從頭再排一次。');
            cards.forEach(function (c, k) { paint(c, COLORS.card); setText(c, items[k]); disable(c, false); });
            return;
          }
          count++;
          paint(b, COLORS.good); setText(b, count + '. ' + text); disable(b);
          if (r === 'done') ctx.solved();
          else ctx.say('很好！已排好 ' + count + ' / ' + items.length);
        });
        cards.push(b);
      });
    },

    classify: function (s, ctx) {
      var assigned = [], cards = [];
      var per = s.items.length > 4 ? 4 : s.items.length, w = 0.52;
      var pos = grid(s.items.length, per, w, 0.22, 1.15);
      ctx.say('點卡片可以換類別：' + s.groups.join('、') + '。都分好再按「檢查」。');
      function label(i) { return s.items[i].text + '\n→ ' + (assigned[i] || '？'); }
      s.items.forEach(function (it, i) {
        cards.push(button(ctx.area, pos[i], label(i), { width: w, height: 0.22, bg: COLORS.card, fontSize: 34, bold: false }, function (b) {
          var k = s.groups.indexOf(assigned[i]);
          assigned[i] = s.groups[(k + 1) % s.groups.length];
          setText(b, label(i)); paint(b, COLORS.picked);
        }));
      });
      button(ctx.area, '0 0.6 0.05', '檢查', { width: 0.5, height: 0.17, bg: COLORS.good }, function () {
        var r = Core.check.classify(s, assigned);
        if (r.unassigned) { ctx.say('還有 ' + r.unassigned + ' 張卡片沒有分類。', COLORS.dim); return; }
        if (!r.wrong.length) { cards.forEach(function (c) { paint(c, COLORS.good); disable(c); }); ctx.solved(); return; }
        r.wrong.forEach(function (i) { paint(cards[i], COLORS.bad); });
        ctx.wrong((s.failMessage || '紅色的卡片分錯了') + '（' + r.wrong.length + ' 張），改好再檢查。');
      });
    },

    switches: function (s, ctx) {
      var on = s.switches.map(function () { return false; });
      var n = s.switches.length, per = n > 3 ? 3 : n, w = 0.46;
      var pos = grid(n, per, w, 0.22, 1.15).map(function (p) {
        var a = p.split(' '); return (parseFloat(a[0]) - 0.35).toFixed(3) + ' ' + a[1] + ' 0';
      });
      // 燈泡
      var bulb = el(ctx.area, { position: '0.95 1.05 0', geometry: 'primitive: sphere; radius: 0.12', material: 'color: #555; emissive: #000' });
      el(ctx.area, { position: '0.95 0.89 0', geometry: 'primitive: cylinder; radius: 0.06; height: 0.08', material: 'color: #999; metalness: 0.6' });
      function label(i) { return s.switches[i] + '\n' + (on[i] ? '開（接通）' : '關（斷開）'); }
      s.switches.forEach(function (name, i) {
        button(ctx.area, pos[i], label(i), { width: w, height: 0.22, bg: COLORS.card, fontSize: 34, bold: false }, function (b) {
          on[i] = !on[i]; setText(b, label(i)); paint(b, on[i] ? COLORS.picked : COLORS.card);
        });
      });
      button(ctx.area, '-0.35 0.6 0.05', '通電試試看', { width: 0.6, height: 0.17, bg: COLORS.good }, function () {
        if (Core.check.switches(s, on)) {
          bulb.setAttribute('material', 'color: #ffe066; emissive: #ffcc00; emissiveIntensity: 1');
          el(ctx.area, { position: '0.95 1.05 0.2', light: 'type: point; color: #ffdd66; intensity: 2; distance: 3' });
          ctx.solved();
        } else {
          ctx.wrong(s.failMessage || '燈泡沒有照預期亮起來，想想電流會怎麼走。');
        }
      });
    },

    // 動手接電路：抓起零件放進電路上的位置
    wire: function (s, ctx) {
      var area = ctx.area, cam = document.getElementById('camera');
      var L = -0.6, R = 0.6, T = 1.2, B = 0.76, MID = (T + B) / 2;
      panel(area, '0 ' + MID + ' -0.04', { text: '', width: 1.7, height: 0.6, bg: '#101830', opacity: 0.95 });
      [['1.2', '0.015', '0', T], ['1.2', '0.015', '0', B], ['0.015', '0.44', L, MID], ['0.015', '0.44', R, MID]].forEach(function (w) {
        el(area, { geometry: 'primitive: box; width: ' + w[0] + '; height: ' + w[1] + '; depth: 0.01', position: w[2] + ' ' + w[3] + ' -0.02', material: 'shader: flat; color: #c8a24a' });
      });
      var bulb = el(area, { geometry: 'primitive: sphere; radius: 0.07', position: R + ' ' + MID + ' 0', material: 'shader: flat; color: #555b70' });
      panel(area, (R + 0.16) + ' ' + (MID - 0.1) + ' 0', { text: '燈泡', width: 0.16, height: 0.07, fontSize: 24, bg: '#101830' });

      var slots = [];
      if (s.hasBattery) slots.push({ key: 'battery', x: L, y: MID, label: '放電池' });
      else panel(area, L + ' ' + MID + ' 0', { text: '電池', width: 0.24, height: 0.1, fontSize: 30, bg: '#7a5a12' });
      var gx = { 1: [[0, T]], 2: [[0, T], [0, B]], 3: [[-0.25, T], [0.25, T], [0, B]] }[s.gaps];
      gx.forEach(function (g) { slots.push({ key: 'gap', x: g[0], y: g[1], label: '缺口' }); });
      slots.forEach(function (sl) {
        sl.el = panel(area, sl.x + ' ' + sl.y + ' 0', { text: sl.label, width: 0.26, height: 0.11, fontSize: 26, bg: '#0b0f1e', border: COLORS.accent, color: '#ffe9a8' });
        sl.piece = -1;
      });

      var pieces = Core.shuffled(s.pieces), done = false, drag = null;
      var gap = 0.28, x0 = -(pieces.length - 1) * gap / 2;
      pieces.forEach(function (p, i) {
        p.home = new THREE.Vector3(x0 + i * gap, 0.56, 0.03);
        p.slot = -1;
        p.el = el(area, { position: p.home.x + ' ' + p.home.y + ' ' + p.home.z, 'ui-panel': { text: p.text, width: 0.25, height: 0.1, fontSize: 30, bg: COLORS.card } });
        p.el.classList.add('clickable');
        p.el.addEventListener('mouseenter', function () { if (!drag) p.el.object3D.scale.set(1.08, 1.08, 1.08); });
        p.el.addEventListener('mouseleave', function () { if (!drag || drag.i !== i) p.el.object3D.scale.set(1, 1, 1); });
        p.el.addEventListener('mousedown', function (evt) {
          if (done || drag) return;
          var cursorEl = evt.detail && evt.detail.cursorEl;
          if (!cursorEl || !cursorEl.components.raycaster) return;
          beep('click');
          if (p.slot >= 0) { slots[p.slot].piece = -1; p.slot = -1; }
          p.el.object3D.scale.set(1.15, 1.15, 1.15);
          cam.setAttribute('look-controls', 'enabled', false); // 電腦上拖曳時先不轉頭
          drag = { i: i, cursorEl: cursorEl };
          drag.stop = World.tw.everyFrame(follow);
          cursorEl.addEventListener('mouseup', drop, { once: true });
        });
      });

      var plane = new THREE.Plane(), n = new THREE.Vector3(), pt = new THREE.Vector3(), hit = new THREE.Vector3(), q = new THREE.Quaternion();
      function follow() {
        if (!drag || !area.parentNode) { if (drag) { drag.stop(); drag = null; cam.setAttribute('look-controls', 'enabled', true); } return; }
        var rc = drag.cursorEl.components.raycaster;
        rc.updateOriginDirection();
        area.object3D.getWorldQuaternion(q);
        n.set(0, 0, 1).applyQuaternion(q);
        pt.set(0, 0, 0.06); area.object3D.localToWorld(pt);
        plane.setFromNormalAndCoplanarPoint(n, pt);
        if (rc.raycaster.ray.intersectPlane(plane, hit)) {
          area.object3D.worldToLocal(hit);
          pieces[drag.i].el.object3D.position.set(hit.x, hit.y, 0.06);
        }
      }
      function home(p) { p.slot = -1; p.el.object3D.position.copy(p.home); }
      function drop() {
        if (!drag) return;
        var p = pieces[drag.i], pos = p.el.object3D.position, best = -1, bestD = 0.17;
        drag.stop(); drag = null;
        cam.setAttribute('look-controls', 'enabled', true);
        p.el.object3D.scale.set(1, 1, 1);
        slots.forEach(function (sl, k) {
          var d = Math.hypot(sl.x - pos.x, sl.y - pos.y);
          if (d < bestD) { bestD = d; best = k; }
        });
        if (best < 0) { home(p); return; }
        var sl = slots[best];
        if (sl.piece >= 0) home(pieces[sl.piece]);
        sl.piece = pieces.indexOf(p); p.slot = best;
        p.el.object3D.position.set(sl.x, sl.y, 0.03);
        if (slots.every(function (x) { return x.piece >= 0; })) {
          var filled = { gaps: [] };
          slots.forEach(function (x) {
            var kind = pieces[x.piece].kind;
            if (x.key === 'battery') filled.battery = kind; else filled.gaps.push(kind);
          });
          if (Core.check.wire(s, filled)) {
            done = true;
            bulb.setAttribute('material', 'color', '#ffe066');
            ctx.solved();
          } else {
            ctx.wrong();
          }
        } else {
          ctx.say('還有 ' + slots.filter(function (x) { return x.piece < 0; }).length + ' 個位置是空的。', COLORS.dim);
        }
      }
      ctx.say('指著零件按住扳機抓起來，移到發光的位置再放開（電腦上用滑鼠拖曳）。');
    },

    code: function (s, ctx) {
      var input = '', len = s.code.length;
      function show() {
        var t = '';
        for (var i = 0; i < len; i++) t += (input[i] || '＿') + ' ';
        setText(display, t.trim());
      }
      var display = panel(ctx.area, '0 1.22 0', { text: '', width: 0.9, height: 0.16, fontSize: 60, bold: true, bg: '#0b0f1e', border: COLORS.accent });
      var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '←', '0', '確定'];
      keys.forEach(function (k, i) {
        var x = ((i % 3) - 1) * 0.26, y = 1.03 - Math.floor(i / 3) * 0.17;
        button(ctx.area, x.toFixed(2) + ' ' + y.toFixed(2) + ' 0', k,
          { width: 0.23, height: 0.14, fontSize: k === '確定' ? 34 : 48, bg: k === '確定' ? COLORS.good : COLORS.card },
          function () {
            if (k === '←') input = input.slice(0, -1);
            else if (k === '確定') {
              if (input.length < len) { ctx.say('密碼是 ' + len + ' 位數。', COLORS.dim); return; }
              if (Core.check.code(s, input)) { ctx.solved(); return; }
              input = ''; ctx.wrong(s.failMessage || '密碼錯誤，再試一次。');
            } else if (input.length < len) input += k;
            show();
          });
      });
      show();
    }
  };

  // ---------- 電腦上的檢查頁 ----------
  function showCheckPage() {
    var box = document.getElementById('check');
    box.style.display = 'block';
    var esc = function (t) { return String(t).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); };
    var html = '<h1>關卡資料檢查</h1><p>資料來源：' + esc(state.source) + '</p>';
    var errs = state.problems.filter(function (p) { return p.level === 'error'; });
    var warns = state.problems.filter(function (p) { return p.level === 'warn'; });
    html += errs.length ? '<h2 class="bad">要修正（' + errs.length + '）</h2><ul>' + errs.map(function (p) { return '<li>' + esc(p.text) + '</li>'; }).join('') + '</ul>'
      : '<h2 class="good">沒有錯誤</h2>';
    if (warns.length) html += '<h2>提醒（' + warns.length + '）</h2><ul>' + warns.map(function (p) { return '<li>' + esc(p.text) + '</li>'; }).join('') + '</ul>';
    html += '<h2>可以玩的任務（' + state.missions.length + '）</h2>';
    state.missions.forEach(function (m) {
      html += '<h3>' + esc(m.title) + '</h3><ol>' + m.stages.map(function (s) {
        return '<li>【' + Core.TYPE_LABEL[s.type] + '】' + esc(s.title) + '</li>';
      }).join('') + '</ol>';
    });
    html += '<p><a href="./">← 回到 VR 畫面</a>（在電腦上也能用滑鼠玩，按住拖曳可以轉頭）</p>';
    box.innerHTML = html;
  }

  // ---------- 讀取資料 ----------
  function load(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }).then(function (t) { return Core.parseSource(t, url); });
  }

  // 讀關卡資料不必等 VR 場景，這樣電腦上的檢查頁就算沒有 3D 也能用
  var dataReady;
  function loadData() {
    var params = new URLSearchParams(location.search);
    var src = params.get('src') || CFG.missionSource || 'missions.json';
    dataReady = load(src).catch(function (err) {
      state.problems.push({ level: 'error', text: '讀不到「' + src + '」（' + err.message + '），先改用內建的 missions.json。' });
      src = 'missions.json';
      return load(src);
    }).then(function (data) {
      state.source = src;
      var r = Core.normalizeData(data);
      state.missions = r.missions;
      state.problems = state.problems.concat(r.problems);
    }).catch(function (err) {
      state.problems.push({ level: 'error', text: '關卡資料讀取失敗：' + err.message });
    }).then(function () {
      if (params.get('check')) showCheckPage();
    });
  }

  function boot() {
    scene = document.querySelector('a-scene');
    ui = document.getElementById('ui');
    World.build(scene, { comfort: CFG.comfort });
    // 在 VR 裡也看得到程式錯誤（網頁左上角的紅框戴著頭盔時看不到）
    var errPanel = null;
    function showError() {
      var list = (window.__vrErrors || []).slice(-3);
      if (!list.length) return;
      var text = '程式錯誤，請拍照給老師或 Claude：\n' + list.join('\n');
      if (!errPanel) errPanel = el(document.getElementById('camera'), { position: '0 0.32 -1.2', 'ui-panel': { text: text, width: 1.1, height: 0.3, fontSize: 30, bg: '#b3261e', align: 'left' } });
      else errPanel.setAttribute('ui-panel', 'text', text);
    }
    window.addEventListener('error', function () { setTimeout(showError, 0); });
    showError();
    panel(ui, '0 1.6 -2.2', { text: '載入任務中…', width: 1.6, height: 0.3, fontSize: 48 });
    dataReady.then(function () { showHome(); });
    scene.addEventListener('enter-vr', function () { setTimeout(recenter, 600); });
  }

  document.addEventListener('DOMContentLoaded', function () {
    loadData();
    var s = document.querySelector('a-scene');
    if (s.hasLoaded) boot(); else s.addEventListener('loaded', boot);
  });
})();
