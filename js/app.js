/*
 * app.js：遊戲流程（首頁 → 任務開場 → 各關 → 結局）。
 * 新增關卡不用改這個檔，只要改試算表或 missions.json。
 */
(function () {
  'use strict';
  var Core = window.VRCore;
  var CFG = window.VR_CONFIG || {};
  // 版本號：每次更新都改，首頁和檢查頁會顯示，看得出頭盔有沒有載到最新版
  var BUILD = '第 22 版（12/29）' + (window.VRPixel && window.VRPixel.on ? '・點陣試看版' : '');
  var COLORS = {
    btn: '#2d5fd1', hover: '#4f8cff', card: '#26325a', good: '#1f9d63', bad: '#c0392b',
    picked: '#8e5bd6', accent: '#e0a526', dim: '#3a4363'
  };
  var THEMES = {
    space: { sky: '#03040c', floor: '#141a2e', ring: '#3d7bff', stars: true },
    lab: { sky: '#1d2b3a', floor: '#2f3d4d', ring: '#3fd0c9', stars: false },
    nature: { sky: '#86c0ea', floor: '#3f6b3a', ring: '#f2d16b', stars: false },
    outer: { sky: '#010208', floor: '#000000', ring: '#6fd3ff', stars: true },
    meadow: { sky: '#a8d8f0', floor: '#3f6b3a', ring: '#f2d16b', stars: false }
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
  var cleanups = [];   // 換畫面時要收掉的事（例如手把的監聽）
  function clear() {
    cleanups.splice(0).forEach(function (f) { try { f(); } catch (e) { /* 沒關係 */ } });
    while (ui.firstChild) ui.removeChild(ui.firstChild);
  }

  // 拿起模型：三種方法都可以
  //  1. 按住手把側邊的握把鍵（中指那顆），不用先指著模型
  //  2. 光線指著模型，按住扳機不放（大約半秒）
  //  3. 按「拿到手上」按鈕（沒有手把時會拿到眼前）
  // 拿著可以轉手腕看，放開（或再按一次按鈕）就飛回原位
  function makeGrabbable(pivot, root, handScale, say) {
    var tw = scene.systems.tween, held = null, via = null, home = null, last = null, timer = null, quietUntil = 0;
    var api = { onChange: null };
    function tracked(hand) {
      var tc = hand && hand.components && hand.components['tracked-controls'];
      return !!(tc && tc.controller);
    }
    function pointing(hand) {
      var rc = hand.components && hand.components.raycaster;
      return !!rc && (rc.intersectedEls || []).some(function (e) { return root.contains(e); });
    }
    function buzz(hand) {
      try { hand.components['tracked-controls'].controller.gamepad.hapticActuators[0].pulse(0.4, 40); } catch (e) { /* 沒有震動也沒關係 */ }
    }
    function grab(hand, how) {
      if (held || !pivot.parentNode) return;
      var target = hand, p1 = new THREE.Vector3(0, -0.03, -0.32), scale = handScale;
      if (!tracked(hand)) {   // 沒有手把（例如用電腦看）：拿到眼前
        target = document.getElementById('camera'); p1 = new THREE.Vector3(0, -0.12, -0.6); scale = handScale * 1.6;
        if (!target) return;
      }
      var o = pivot.object3D;
      home = { parent: o.parent, pos: o.position.clone(), quat: o.quaternion.clone(), scale: o.scale.x };
      target.object3D.attach(o);
      held = target; via = how; buzz(hand);
      var p0 = o.position.clone(), q0 = o.quaternion.clone(), s0 = o.scale.x, q1 = new THREE.Quaternion();
      tw.add(300, function (e) { if (held !== target) return; o.position.lerpVectors(p0, p1, e); o.quaternion.slerpQuaternions(q0, q1, e); o.scale.setScalar(s0 + (scale - s0) * e); });
      if (api.onChange) api.onChange(true);
      if (!say) return;
      if (target !== hand) say('模型拿到你面前了。再按一次「放回去」就會放回原位。');
      else say('拿起來了！轉動手腕，從各個角度看。' + (how === 'grip' ? '放開握把鍵' : how === 'trigger' ? '放開扳機' : '再按一次「放回去」') + '就會放回原位。');
    }
    function release() {
      if (!held || !home) return;
      var o = pivot.object3D, h = home; held = null; via = null;
      h.parent.attach(o);
      var p0 = o.position.clone(), q0 = o.quaternion.clone(), s0 = o.scale.x;
      tw.add(400, function (e) { if (held) return; o.position.lerpVectors(p0, h.pos, e); o.quaternion.slerpQuaternions(q0, h.quat, e); o.scale.setScalar(s0 + (h.scale - s0) * e); });
      if (api.onChange) api.onChange(false);
    }
    ['hand-right', 'hand-left'].forEach(function (id) {
      var hand = document.getElementById(id);
      if (!hand) return;
      var gripDown = function () { last = hand; grab(hand, 'grip'); };
      var gripUp = function () { if (held === hand && via === 'grip') release(); };
      // 有些手把只送 buttondown（第 1 顆是握把鍵），一起聽
      var btnDown = function (ev) { if (ev.detail && ev.detail.id === 1) gripDown(); };
      var btnUp = function (ev) { if (ev.detail && ev.detail.id === 1) gripUp(); };
      var trigDown = function () {
        last = hand; clearTimeout(timer);
        if (!held && pointing(hand)) timer = setTimeout(function () { if (pointing(hand) || !held) grab(hand, 'trigger'); }, 450);
      };
      var trigUp = function () {
        clearTimeout(timer);
        if (held === hand && via === 'trigger') { release(); quietUntil = performance.now() + 400; }
      };
      var evs = { gripdown: gripDown, gripup: gripUp, buttondown: btnDown, buttonup: btnUp, triggerdown: trigDown, triggerup: trigUp };
      Object.keys(evs).forEach(function (n) { hand.addEventListener(n, evs[n]); });
      cleanups.push(function () { Object.keys(evs).forEach(function (n) { hand.removeEventListener(n, evs[n]); }); });
    });
    cleanups.push(function () { clearTimeout(timer); held = null; });
    api.grab = function (how) { grab(last || document.getElementById('hand-right'), how || 'button'); };
    api.release = release;
    api.held = function () { return !!held; };
    // 按住扳機拿起來、放開的那一下不要算成點部位
    api.quiet = function () { return !!held && via === 'trigger' || performance.now() < quietUntil; };
    return api;
  }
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

  // ---------- 首頁：傳送門大廳 ----------
  // 分成「學習區」和「闖關區」，每道傳送門通往一個任務；任務多了就分組翻頁
  var ZONES = {
    learn: { label: '學習區', color: '#3fd0c9', dark: '#0f4f4c', note: '慢慢學，答錯沒關係，會直接給提示' },
    challenge: { label: '闖關區', color: '#ff9a3c', dark: '#6a3510', note: '解謎闖關，看你多快破關' }
  };
  var THEME_PREVIEW = { space: 'images/tex/window-space.jpg', lab: 'images/tex/lab-wall.jpg', nature: 'images/tex/grass.jpg', outer: 'images/tex/window-space.jpg', meadow: 'images/tex/grass.jpg' };
  // 點陣版的傳送門用程式畫的像素圖當預覽
  var PX = !!(window.VRPixel && window.VRPixel.on);
  var PX_PREVIEW = { space: '#px-window', lab: '#px-labwall', nature: '#px-grass', outer: '#px-window', meadow: '#px-grass' };
  function srcOf(img) { return img.charAt(0) === '#' ? img : 'url(' + img + ')'; }
  function seg(smooth, blocky) { return PX ? blocky : smooth; }
  function portalImage(m) {
    if (m.portal) return m.portal;
    if (PX && !m.stages.some(function (st) { return st.pano; })) return PX_PREVIEW[m.theme] || PX_PREVIEW.space;
    for (var i = 0; i < m.stages.length; i++) if (m.stages[i].pano) return m.stages[i].pano;
    return THEME_PREVIEW[m.theme] || THEME_PREVIEW.space;
  }
  var PER_PAGE = 5, PORTAL_GAP = 26, PORTAL_R = 2.6;   // 最多 5 道門，左右各約 52 度內，不用轉身

  function showHome(page) {
    page = page || 0;
    clear(); applyTheme('space'); World.resetMission(); World.setStage('#6fd3ff', CFG.title || 'VR 解謎教室');
    World.hub(); World.setMap('傳送門大廳');
    var inZone = function (z) { return state.missions.filter(function (m) { return m.mode === z; }); };
    if (!state.zone) {
      try { state.zone = localStorage.getItem('vr-zone') || ''; } catch (e) { state.zone = ''; }
      if (!ZONES[state.zone]) state.zone = inZone('learn').length ? 'learn' : 'challenge';
    }
    var zone = ZONES[state.zone], list = inZone(state.zone);

    panel(ui, '0 2.42 -2.5', { text: CFG.title || 'VR 解謎教室', width: 2.2, height: 0.24, fontSize: 72, bold: true, bg: '#0d1530' });
    ['learn', 'challenge'].forEach(function (z, i) {
      var on = z === state.zone, n = inZone(z).length;
      button(ui, (i ? 0.5 : -0.5) + ' 2.16 -2.45', ZONES[z].label + '（' + n + '）',
        { width: 0.9, height: 0.17, fontSize: 40, bg: on ? ZONES[z].dark : COLORS.dim, border: on ? ZONES[z].color : '' },
        function () {
          state.zone = z;
          try { localStorage.setItem('vr-zone', z); } catch (e) { /* 存不了也沒關係 */ }
          showHome(0);
        });
    });
    var errCount = state.problems.filter(function (p) { return p.level === 'error'; }).length;
    var sub = zone.note + '。選一道門，按門下的名字走進去';
    var pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
    if (page >= pages) page = pages - 1;
    if (pages > 1) sub += '（第 ' + (page + 1) + ' / ' + pages + ' 組）';
    if (errCount) sub = '有 ' + errCount + ' 個關卡資料要修正，請在電腦開啟檢查頁';
    panel(ui, '0 1.98 -2.4', { text: sub, width: 2.2, height: 0.12, fontSize: 30, bg: '#0d1530', opacity: 0.6 });
    panel(ui, '0 0.32 -2.0', { text: BUILD, width: BUILD.length > 14 ? 1.0 : 0.6, height: 0.07, fontSize: 26, bg: '#0d1530', color: '#9fb0d0', opacity: 0.5 });

    var shown = list.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE);
    if (!state.missions.length) {
      panel(ui, '0 1.3 -2.3', { text: '還沒有可以玩的任務。\n請在電腦打開本頁網址加上 ?check=1，看看資料哪裡要修正。', width: 2.2, height: 0.5, fontSize: 38 });
    } else if (!shown.length) {
      panel(ui, '0 1.3 -2.3', { text: zone.label + '還沒有任務，按上面切換到另一區看看。', width: 2.0, height: 0.3, fontSize: 38 });
    }
    var portals = [];
    shown.forEach(function (m, i) {
      var deg = (i - (shown.length - 1) / 2) * PORTAL_GAP, a = deg * Math.PI / 180;
      var g = el(ui, { position: (Math.sin(a) * PORTAL_R).toFixed(3) + ' 0 ' + (-Math.cos(a) * PORTAL_R).toFixed(3), rotation: '0 ' + (-deg) + ' 0' });
      var gate = el(g, { position: '0 1.25 0' });
      el(gate, { geometry: 'primitive: ring; radiusInner: 0.5; radiusOuter: 0.62; segmentsTheta: ' + seg(48, 8), rotation: '0 0 ' + seg(0, 22.5), position: '0 0 -0.02', material: 'shader: flat; transparent: true; opacity: 0.55; color: ' + zone.color });
      el(gate, { geometry: 'primitive: circle; radius: 0.5; segments: ' + seg(40, 8), rotation: '0 0 ' + seg(0, 22.5), material: 'shader: flat; src: ' + srcOf(portalImage(m)) });
      var swirl = el(gate, { geometry: 'primitive: circle; radius: 0.5; segments: ' + seg(40, 8), position: '0 0 0.01', spin: { speed: 0.6 },
        material: 'shader: flat; transparent: true; opacity: 0.55; depthWrite: false; src: url(images/tex/portal-swirl.png); color: ' + zone.color });
      el(gate, { geometry: 'primitive: torus; radius: 0.53; radiusTubular: ' + seg(0.045, 0.06) + '; segmentsTubular: ' + seg(48, 8) + '; segmentsRadial: ' + seg(8, 4), position: '0 0 0.02', rotation: '0 0 ' + seg(0, 22.5),
        material: PX ? 'color: #c9d1dc; roughness: 0.9; flatShading: true; src: #px-metal' : 'color: #c9d1dc; metalness: 0.5; roughness: 0.4; src: url(images/tex/metal.jpg)' });
      el(g, { geometry: 'primitive: cylinder; radius: 0.62; height: 0.06; segmentsRadial: ' + seg(32, 8), position: '0 0.03 0',
        material: PX ? 'color: #5a6478; roughness: 0.9; flatShading: true; src: #px-metal' : 'color: #3a4252; metalness: 0.4; roughness: 0.5; src: url(images/tex/metal.jpg)' });
      var meta = [m.subject, m.grade].filter(Boolean).join('・');
      var label = button(g, '0 0.47 0.05', m.title + '\n' + (meta ? meta + '・' : '') + (m.draw ? m.stages.filter(function (st) { return !st.pool; }).length + m.draw : m.stages.length) + (m.mode === 'learn' ? ' 頁' : ' 關'),
        { width: 0.98, height: 0.26, fontSize: 34, bold: false, bg: zone.dark, border: zone.color },
        function () { enterPortal(m, gate, swirl, portals); });
      portals.push(label);
    });

    // 下方一排：翻頁、畫面置中、組別
    var row = [];
    if (pages > 1) row.push({ label: page > 0 ? '上一組' : '', on: page > 0 ? function () { showHome(page - 1); } : null });
    row.push({ label: '畫面置中', on: recenter });
    if (CFG.reportUrl) {
      row.push({ label: '組別：' + (state.group ? '第 ' + state.group + ' 組' : '未設定'), bg: '#7a5a12', on: function () {
        state.group = state.group >= (CFG.groups || 8) ? 0 : (state.group || 0) + 1;
        try { localStorage.setItem('vr-group', String(state.group)); } catch (e) { /* 存不了也沒關係 */ }
        showHome(page);
      } });
    }
    if (pages > 1) row.push({ label: page < pages - 1 ? '下一組' : '', on: page < pages - 1 ? function () { showHome(page + 1); } : null });
    row.forEach(function (b, i) {
      var x = ((i - (row.length - 1) / 2) * 0.56).toFixed(2) + ' 0.22 -2.1';
      if (b.on) button(ui, x, b.label, { width: 0.5, height: 0.15, bg: b.bg || COLORS.dim, fontSize: 32 }, b.on);
    });
  }

  // 走進傳送門：門變亮、旋渦轉快，再淡出淡入到任務（不移動身體，比較不會暈）
  function enterPortal(m, gate, swirl, portals) {
    portals.forEach(function (p) { disable(p); });
    beep('good');
    swirl.setAttribute('spin', 'speed', 5);
    swirl.setAttribute('material', 'opacity', 0.9);
    var tw = scene.systems.tween;
    tw.add(450, function (e) { var s = 1 + 0.15 * e; gate.object3D.scale.set(s, s, s); }, function () {
      World.travel(false, function () { startMission(m); }, null);
    });
  }

  // ---------- 任務 ----------
  var run;
  function startMission(m) {
    if (m.base) m = m.base;   // 「再玩一次」：回到完整的題庫重新抽
    var bank = m.stages.filter(function (st) { return st.pool; }).length;
    if (bank) m = Object.assign({}, m, { stages: Core.drawStages(m), base: m });   // 題庫：每次隨機抽題
    run = { mission: m, index: 0, start: performance.now(), hints: 0, wrong: 0 };
    clear(); applyTheme(m.theme); World.setPano(m.stages[0].pano, m.theme); World.resetMission(); World.setStage(m.stages[0].light, m.title);
    report('開始');
    panel(ui, '0 2.1 -2.2', { text: m.title, width: 2.4, height: 0.26, fontSize: 64, bold: true, bg: '#0d1530' });
    panel(ui, '0 1.9 -2.2', { text: ZONES[m.mode].label + '・' + ZONES[m.mode].note, width: 1.6, height: 0.11, fontSize: 30, bg: ZONES[m.mode].dark, border: ZONES[m.mode].color });
    var intro = m.intro || '準備好了就開始吧！';
    if (bank) intro += '\n（這次從 ' + bank + ' 題的題庫裡隨機抽 ' + m.draw + ' 題，每次玩都不一樣）';
    panel(ui, '0 1.45 -2.2', { text: intro, width: 2.4, height: 0.7, fontSize: 42, align: 'left', valign: 'middle' });
    button(ui, '0 0.88 -2.0', '開始任務', { width: 0.7, height: 0.2, bg: COLORS.good, fontSize: 48 }, function () { goStage(0, true); });
    sideButtons([{ label: '回大廳', onPress: function () { showHome(); } }]);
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
    var move = !!s.module && (first || !prev || prev.module !== s.module) && !s.pano && !(prev && prev.pano);
    clear();
    World.travel(move, function () {
      World.setStage(s.light, moduleLabel(s, i));
      World.setPano(s.pano, m.theme);
    }, function () {
      if (run !== token) return;
      run.index = i; showStage();
    });
  }

  // ---------- 學習區：自由觀察的頁面（沒有題目，可以轉、放大、看名稱、調時間） ----------
  function showLearnPage() {
    var m = run.mission, i = run.index, s = m.stages[i], last = i === m.stages.length - 1;
    clear();
    panel(ui, '0 2.42 -2.2', { text: '觀察 ' + (i + 1) + ' / ' + m.stages.length, width: 0.8, height: 0.12, fontSize: 28, bg: '#0d1530', opacity: 0.8 });
    World.setMap('學習：' + m.title + '\n第 ' + (i + 1) + ' / ' + m.stages.length + ' 頁');
    panel(ui, '0 2.2 -2.2', { text: s.title, width: 2.4, height: 0.18, fontSize: 40, bold: true, bg: ZONES.learn.dark, border: ZONES.learn.color });
    var info = panel(ui, '0 1.95 -2.2', { text: '', width: 2.4, height: 0.24, fontSize: 32, opacity: 0 });
    function say(t) { info.setAttribute('ui-panel', { text: t || '', bg: '#2f5d8a', opacity: t ? 0.9 : 0 }); }

    // 左邊：觀察重點和翻頁
    var left = el(ui, { position: '-1.45 0 -1.2', rotation: '0 50 0' });   // 和右邊的觀察工具左右對稱
    panel(left, '0 1.5 0', { text: [s.story, s.prompt].filter(Boolean).join('\n\n') || '自由觀察看看。', width: 1.0, height: 0.86, fontSize: 34, align: 'left', valign: 'top' });
    if (i > 0) button(left, '-0.26 0.92 0', '上一頁', { width: 0.46, height: 0.16, bg: COLORS.dim, fontSize: 34 }, function () { goStage(i - 1); });
    button(left, '0.26 0.92 0', last ? '觀察完成' : '下一頁', { width: 0.46, height: 0.16, bg: COLORS.good, fontSize: 34 }, function () { if (last) showEnding(); else goStage(i + 1); });
    button(left, '-0.26 0.72 0', '畫面置中', { width: 0.46, height: 0.15, bg: COLORS.dim, fontSize: 30 }, recenter);
    button(left, '0.26 0.72 0', '回大廳', { width: 0.46, height: 0.15, bg: COLORS.dim, fontSize: 30 }, function () { showHome(); });
    if (s.model) button(left, '0 0.54 0', '模型回到一開始', { width: 0.98, height: 0.14, bg: COLORS.dim, fontSize: 28 }, function () { goStage(i); });

    var mdef = s.model && window.VRModels && window.VRModels[s.model];
    if (!mdef) return;
    var place = mdef.free || mdef.center, sc = place.scale || 1;
    var pivot = el(ui, { position: place.pos });
    var turn = el(pivot, {});
    var root = el(turn, { position: place.offset || '0 0 0', scale: sc + ' ' + sc + ' ' + sc });
    var sp = mdef.card || { pos: '1.55 1.45 -1.45', rot: '0 -45 0' };   // 月相小卡放在模型左邊，投影到大螢幕也看得到
    var side = el(ui, { position: sp.pos, rotation: sp.rot });
    var view = { yaw: 0, tilt: 0, zoom: 1 }, inst = null, lastSun = null;
    function apply() {
      var o3 = turn.object3D;
      o3.rotation.set(view.tilt * Math.PI / 180, view.yaw * Math.PI / 180, 0);
      o3.scale.set(view.zoom, view.zoom, view.zoom);
      if (mdef.turnsSun && lastSun !== view.yaw) { lastSun = view.yaw; World.turnSun(view.yaw); }
      if (inst && inst.view) inst.view(view);
    }
    function setView(v) {   // 模型的「從上面看」這類按鈕用
      var from = { yaw: view.yaw, tilt: view.tilt, zoom: view.zoom }, to = Object.assign({}, from, v);
      scene.systems.tween.add(500, function (e) {
        view.yaw = from.yaw + (to.yaw - from.yaw) * e; view.tilt = from.tilt + (to.tilt - from.tilt) * e; view.zoom = from.zoom + (to.zoom - from.zoom) * e; apply();
      });
    }
    inst = mdef.build(root, { interactive: true, reveal: true, free: true, state: s.modelState, side: side, info: say, button: button, setView: setView });
    var grabber = mdef.grab ? makeGrabbable(pivot, root, mdef.grab.scale, say) : null;
    inst.onPick = function (name, text) {
      if (grabber && grabber.quiet()) return;
      inst.set(name); say(text || mdef.say[name] || name);
    };
    if (mdef.turnsSun) World.turnSun(0);
    if (mdef.ownSun && World.farSun) { World.farSun(false); cleanups.push(function () { World.farSun(true); }); }

    // 搖桿：右手左右轉、上下改角度，左手上下放大縮小（按鈕也可以）
    var stick = { rx: 0, ry: 0, ly: 0 };
    ['hand-right', 'hand-left'].forEach(function (id) {
      var hand = document.getElementById(id);
      if (!hand) return;
      var mv = function (ev) {
        var d = ev.detail || {}, x = Math.abs(d.x) > 0.15 ? d.x : 0, y = Math.abs(d.y) > 0.15 ? d.y : 0;
        if (id === 'hand-right') { stick.rx = x; stick.ry = y; } else { stick.ly = y; if (!stick.rx && x) stick.rx = x; }
      };
      hand.addEventListener('thumbstickmoved', mv);
      cleanups.push(function () { hand.removeEventListener('thumbstickmoved', mv); });
    });
    var lastT = performance.now();
    var stopStick = scene.systems.tween.everyFrame(function () {
      var now = performance.now(), dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
      if (!stick.rx && !stick.ry && !stick.ly) return;
      view.yaw -= stick.rx * 90 * dt;
      if (mdef.tilt) view.tilt = Math.max(-30, Math.min(90, view.tilt - stick.ry * 60 * dt));
      view.zoom = Math.max(0.5, Math.min(2.5, view.zoom * (1 - stick.ly * 0.9 * dt)));
      apply();
    });
    cleanups.push(stopStick);

    // 按鈕都放在右邊的直立面板，中間只留模型：上面是這個模型專用的，下面是轉動、放大、名稱
    var tp = el(ui, { position: '1.45 0 -1.2', rotation: '0 -50 0' });
    panel(tp, '0 1.86 0', { text: '觀察工具', width: 0.74, height: 0.11, fontSize: 30, bold: true, bg: ZONES.learn.dark, border: ZONES.learn.color });
    var groups = {}, slot = 0, ty = 1.7;
    function putTools(list, bucket) {   // 兩欄排下去；一組按完換下一行開始
      if (!list.length) return;
      if (slot % 2) { slot++; }
      list.forEach(function (b) {
        var x = slot % 2 ? 0.19 : -0.19, y = ty - Math.floor(slot / 2) * 0.155, on = !!b.start;
        slot++;
        var mark = function (e, state) { setText(e, state && b.on ? b.on : b.label); paint(e, state ? ZONES.learn.dark : COLORS.card); };
        var e = button(tp, x.toFixed(2) + ' ' + y.toFixed(3) + ' 0', on && b.on ? b.on : b.label, { width: 0.35, height: 0.13, fontSize: 28, bg: on ? ZONES.learn.dark : COLORS.card }, function () {
          b.onPress(e, function (state) {
            if (b.group && state) (groups[b.group] || []).forEach(function (g) { if (g.e !== e) g.mark(g.e, false); });
            mark(e, state);
          });
        });
        if (b.group) (groups[b.group] = groups[b.group] || []).push({ e: e, mark: mark });
        if (b.ref) b.ref(e, function (state) { mark(e, state); });
        if (bucket) { bucket.push(e); e.setAttribute('visible', false); disable(e, true); }
      });
      slot += slot % 2; ty -= 0.04;   // 每一組中間空一點
    }
    var tools = (inst.tools || []).slice();
    if (grabber) tools.push({ label: '拿到手上', on: '放回去', ref: function (e, mark) { grabber.onChange = mark; }, onPress: function () {
      if (grabber.held()) grabber.release(); else grabber.grab('button');
    } });
    var viewTools = [
      { label: '↺ 轉左', onPress: function () { view.yaw += 30; apply(); } },
      { label: '轉右 ↻', onPress: function () { view.yaw -= 30; apply(); } }
    ];
    if (mdef.tilt && !mdef.presets) viewTools.push({ label: '往下看', on: '平視', onPress: function (b, set) { view.tilt = view.tilt ? 0 : 50; set(!!view.tilt); apply(); } });
    viewTools.push({ label: '放大', onPress: function () { view.zoom = Math.min(2.5, +(view.zoom + 0.25).toFixed(2)); apply(); } });
    viewTools.push({ label: '縮小', onPress: function () { view.zoom = Math.max(0.5, +(view.zoom - 0.25).toFixed(2)); apply(); } });
    if (inst.labels) viewTools.push({ label: '顯示名稱', on: '藏起名稱', onPress: function (b, set) { view.labels = !view.labels; inst.labels(view.labels); set(view.labels); } });
    var r2 = function (b) { return b.row === 2; }, r1 = function (b) { return b.row !== 2; };
    if (mdef.compact) {
      // 平常只留幾個主要按鈕，其他（含轉動、放大）收在「更多」裡，用搖桿也能轉
      var mains = tools.filter(function (b) { return b.main; }), menu = [], open = false;
      var rest = tools.filter(function (b) { return !b.main; });
      mains.push({ label: '☰ 更多', on: '收起 ▲', onPress: function (btn, set) {
        open = !open; set(open);
        menu.forEach(function (e) { e.setAttribute('visible', open); disable(e, !open); });
      } });
      putTools(mains);
      putTools(rest.filter(r1), menu); putTools(rest.filter(r2), menu); putTools(viewTools, menu);
      return;
    }
    putTools(tools.filter(r2)); putTools(tools.filter(r1)); putTools(viewTools);
  }

  function showStage() {
    var m = run.mission, s = m.stages[run.index], learn = m.mode === 'learn';
    if (learn && (s.type === 'explore' || s.type === 'story')) { showLearnPage(); return; }
    run.stageWrong = 0; run.stageHints = 0; run.stageStart = performance.now();
    clear();
    panel(ui, '0 2.42 -2.2', { text: progressText(m, run.index, '　'), width: 2.4, height: 0.12, fontSize: 28, bg: '#0d1530', opacity: 0.8 });
    World.setMap(mapTitle() + progressText(m, run.index, '\n'));
    panel(ui, '0 2.2 -2.2', {
      text: '第 ' + (run.index + 1) + ' / ' + m.stages.length + ' 關　' + s.title,
      width: 2.4, height: 0.18, fontSize: 40, bold: true, bg: COLORS.accent, color: '#1a1300'
    });
    // 有 3D 模型的觀察、故事、找位置題：模型放正中間，文字往上縮
    var mdef = s.model && window.VRModels && window.VRModels[s.model];
    var centerModel = !!mdef && (s.type === 'explore' || s.type === 'story' || s.type === 'spot');
    var body = [s.story, s.prompt].filter(Boolean).join('\n\n');
    if (centerModel) panel(ui, '0 1.9 -2.2', { text: body, width: 2.4, height: 0.38, fontSize: 36, align: 'left' });
    else panel(ui, '0 1.78 -2.2', { text: body, width: 2.4, height: 0.64, fontSize: 40, align: 'left' });

    if (s.image && s.type !== 'spot' && !mdef) {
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

    var feedback = centerModel ? panel(ui, '0 1.55 -2.2', { text: '', width: 2.4, height: 0.2, fontSize: 32, opacity: 0 })
      : panel(ui, '0 1.32 -2.2', { text: '', width: 2.4, height: learn ? 0.24 : 0.17, fontSize: 32, opacity: 0 });
    var area = el(ui, { position: centerModel ? '0 -0.4 -1.6' : '0 0 -2.0' });

    var ctx = {
      area: area,
      say: function (text, color) {
        feedback.setAttribute('ui-panel', { text: text, bg: color || COLORS.dim, opacity: text ? 0.9 : 0 });
      },
      wrong: function (text) {
        run.wrong++; run.stageWrong++;
        var msg = text || s.failMessage || '還不對喔，再想想看。';
        if (learn) {   // 學習模式：不響警報，直接附上提示
          beep('click');
          if (s.hint) { msg += '\n提示：' + s.hint; if (run.stageWrong === 1) { run.hints++; run.stageHints++; } }
          ctx.say(msg, '#2f5d8a');
          return;
        }
        beep('bad'); World.alarm(); ctx.say(msg, COLORS.bad);
      },
      solved: function () { solved(s, ctx); },
      centerModel: centerModel
    };
    if (mdef) {
      var place = (centerModel || mdef.scene) ? mdef.center : mdef.side, sc = place.scale;
      var mroot = el(ui, { position: place.pos, scale: sc + ' ' + sc + ' ' + sc, rotation: place.rot || '0 0 0' });
      var side = centerModel && mdef.card ? el(ui, { position: mdef.card.pos, rotation: mdef.card.rot }) : null;
      if (mdef.ownSun && World.farSun) { World.farSun(false); cleanups.push(function () { World.farSun(true); }); }
      ctx.model = mdef.build(mroot, {
        interactive: centerModel, reveal: s.type === 'explore' || s.type === 'story',
        state: s.modelState, side: side, controls: area, button: button
      });
      ctx.modelDef = mdef;
      if (s.type === 'story') {   // 故事頁：可以自由點點看
        ctx.model.onPick = function (name) { ctx.model.set(name); ctx.say(mdef.say[name] || name, '#2f5d8a'); };
      }
    }

    var extra = [];
    if (s.hint) extra.push({ label: '看提示', bg: '#7a5a12', onPress: function () { run.hints++; run.stageHints++; ctx.say('提示：' + s.hint, '#7a5a12'); } });
    extra.push({ label: '離開任務', onPress: function () { showHome(); } });
    sideButtons(extra);

    (PUZZLES[s.type] || PUZZLES.story)(s, ctx);
  }

  function solved(s, ctx) {
    var m = run.mission, i = run.index, last = i === m.stages.length - 1, token = run;
    var next = function () { if (last) showEnding(); else goStage(i + 1); };
    var clueWhere = '';
    if (s.clue) clueWhere = World.addClue(s.clue, s.cluePos);
    if (s.type === 'story' && !s.clue) { report('過關', { stage: i + 1, stageTitle: s.title }); next(); return; }
    beep('good'); World.celebrate();
    report('過關', { stage: i + 1, stageTitle: s.title, stageWrong: run.stageWrong, stageHints: run.stageHints, stageSeconds: Math.round((performance.now() - run.stageStart) / 1000) });
    World.setMap(mapTitle() + progressText(m, i + 1, '\n'));
    if (ctx.model) ctx.model.onPick = null;
    ctx.area.querySelectorAll('.clickable').forEach(function (b) { if (b.components['ui-button']) disable(b); else b.classList.remove('clickable'); });
    // 停一下讓學生看到綠色，再換成答對畫面
    setTimeout(function () {
      if (run !== token || !ctx.area.parentNode) return; // 已經離開這關
      ui.removeChild(ctx.area);
      ctx.say('');
      var text = (s.type === 'story' ? '' : '✔ 答對了！') + (s.success ? '\n' + s.success : '');
      if (clueWhere) text += '\n一塊密碼碎片出現在你的' + clueWhere + '，轉頭找找看！';
      if (ctx.centerModel) {
        panel(ui, '0 1.55 -2.2', { text: text.trim(), width: 2.4, height: 0.3, fontSize: 34, bg: COLORS.good });
      } else panel(ui, '0 1.0 -2.0', { text: text.trim(), width: 2.2, height: 0.46, fontSize: 40, bg: COLORS.good });
      button(ui, ctx.centerModel ? '0 0.4 -1.6' : '0 0.62 -1.95', last ? '完成任務' : (m.theme === 'space' ? '前往下一艙' : '下一關'), { width: 0.66, height: 0.18, bg: COLORS.btn, fontSize: 44 }, next);
    }, 700);
  }

  function showEnding() {
    var m = run.mission;
    clear(); beep('win'); World.celebrate();
    World.setMap(mapTitle() + progressText(m, m.stages.length, '\n'));
    panel(ui, '0 2.1 -2.2', { text: m.mode === 'learn' ? '觀察完成！' : '任務完成！', width: 2.4, height: 0.28, fontSize: 72, bold: true, bg: COLORS.good });
    panel(ui, '0 1.55 -2.2', { text: m.ending || '你完成了「' + m.title + '」！', width: 2.4, height: 0.72, fontSize: 42, align: 'left' });
    panel(ui, '0 1.07 -2.15', {
      text: m.mode === 'learn' ? '想再看清楚一點，隨時可以回來再看一次。' : '用時 ' + fmtTime(performance.now() - run.start) + '　看提示 ' + run.hints + ' 次　答錯 ' + run.wrong + ' 次',
      width: 2.2, height: 0.14, fontSize: 34, bg: COLORS.dim
    });
    report('完成', { seconds: Math.round((performance.now() - run.start) / 1000) });
    if (m.reflect && m.reflect.length) showReflect(m);
    button(ui, '-0.4 0.78 -2.0', m.mode === 'learn' ? '再看一次' : '再玩一次', { width: 0.6, height: 0.18 }, function () { startMission(m); });
    button(ui, '0.4 0.78 -2.0', '回大廳', { width: 0.6, height: 0.18, bg: COLORS.dim }, function () { showHome(); });
    sideButtons();
  }

  // ---------- 反思題（左邊）：題目讓學生想，回到教室討論；按一個感受會回報 ----------
  function showReflect(m) {
    var box = el(ui, { position: '-1.62 0 -1.55', rotation: '0 38 0' });
    var qs = m.reflect.map(function (q, i) { return (i + 1) + '. ' + q; }).join('\n');
    panel(box, '0 1.72 0', { text: '想一想，回到教室跟大家分享：\n' + qs, width: 1.15, height: 0.7, fontSize: 34, align: 'left', bg: '#3b2d5e' });
    var label = panel(box, '0 1.27 0', { text: '這次任務你覺得：', width: 1.15, height: 0.1, fontSize: 30, opacity: 0.6 });
    ['很簡單', '剛剛好', '有點難'].forEach(function (t, i) {
      button(box, ((i - 1) * 0.38).toFixed(2) + ' 1.11 0', t, { width: 0.34, height: 0.14, fontSize: 32, bg: COLORS.card }, function (b) {
        box.querySelectorAll('.clickable').forEach(function (x) { disable(x); });
        paint(b, COLORS.good);
        setText(label, '謝謝你的回饋！');
        report('反思', { rating: t });
      });
    });
  }

  // ---------- 進度回報：送到老師的試算表（只送組別，不送姓名） ----------
  function report(event, extra) {
    if (!CFG.reportUrl || !run) return;
    var m = run.mission;
    var data = Object.assign({
      group: state.group ? '第 ' + state.group + ' 組' : '未設定',
      mission: m.title, event: event,
      stage: run.index + 1, stageTitle: (m.stages[run.index] || {}).title || '',
      totalStages: m.stages.length, wrong: run.wrong, hints: run.hints
    }, extra || {});
    try {
      fetch(CFG.reportUrl, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(data) })
        .catch(function () { /* 網路不通就算了，不影響遊戲 */ });
    } catch (e) { /* 同上 */ }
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
      // 選項每次打亂位置（i 還是原本的第幾個，判斷答案用）
      var orderIdx = Core.shuffled(s.options.map(function (t, k) { return k; }));
      orderIdx.forEach(function (i, slotK) {
        var text = s.options[i];
        button(ctx.area, pos[slotK], text, { width: w, height: 0.2, bg: COLORS.card, fontSize: 38 }, function (b) {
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

    // 配對：先點左邊，再點右邊
    match: function (s, ctx) {
      var rights = Core.shuffled(s.pairs.map(function (p) { return p.right; }));
      var picked = -1, done = 0, lefts = [];
      var h = 0.15, top = 1.22;
      s.pairs.forEach(function (p, i) {
        lefts.push(button(ctx.area, '-0.45 ' + (top - i * (h + 0.04)).toFixed(3) + ' 0', p.left, { width: 0.6, height: h, bg: COLORS.card, fontSize: 36, bold: false }, function (b) {
          if (picked >= 0) paint(lefts[picked], COLORS.card);
          picked = i; paint(b, COLORS.picked);
        }));
      });
      rights.forEach(function (r, i) {
        button(ctx.area, '0.45 ' + (top - i * (h + 0.04)).toFixed(3) + ' 0', r, { width: 0.6, height: h, bg: COLORS.card, fontSize: 36, bold: false }, function (b) {
          if (picked < 0) { ctx.say('先點左邊的一張，再點右邊配對。', COLORS.dim); return; }
          if (Core.check.match(s, picked, r)) {
            paint(lefts[picked], COLORS.good); disable(lefts[picked]);
            paint(b, COLORS.good); disable(b);
            picked = -1; done++;
            if (done === s.pairs.length) ctx.solved(); else ctx.say('配對成功！還有 ' + (s.pairs.length - done) + ' 組。');
          } else {
            paint(lefts[picked], COLORS.card); picked = -1;
            ctx.wrong(s.failMessage || '這兩個不是一對，再想想看。');
          }
        });
      });
      ctx.say('先點左邊的一張，再點右邊和它配對的一張。');
    },

    // 填空：依序選出每個空格的字詞
    fill: function (s, ctx) {
      var count = 0, n = 0;
      function sentence() {
        n = 0;
        return s.prompt.replace(Core.BLANK, function () { var w = n < count ? '【' + s.answers[n] + '】' : '＿＿'; n++; return w; });
      }
      var line = panel(ctx.area, '0 1.15 0', { text: sentence(), width: 2.0, height: 0.2, fontSize: 44, bg: '#0b0f1e', border: COLORS.accent });
      var words = Core.shuffled(s.words), per = words.length > 4 ? 4 : words.length;
      var pos = grid(words.length, per, 0.4, 0.15, 0.9);
      words.forEach(function (w, i) {
        button(ctx.area, pos[i], w, { width: 0.4, height: 0.15, bg: COLORS.card, fontSize: 38 }, function () {
          var r = Core.check.fillStep(s, count, w);
          if (r === 'wrong') { ctx.wrong(s.failMessage || '「' + w + '」放在這裡不對，再想想看。'); return; }
          count++; setText(line, sentence());
          if (r === 'done') ctx.solved(); else ctx.say('很好！再填下一格。');
        });
      });
      ctx.say('依照順序，點選每一格要填的字詞。');
    },

    // 找位置：在圖上點出答案的位置
    // 觀察：點模型的每個部分（或切換狀態），全部看過就過關
    explore: function (s, ctx) {
      var M = ctx.model, def = ctx.modelDef, seen = {}, done = false;
      if (!M) { ctx.say('這一關的模型沒有載入，請按「離開任務」。', COLORS.bad); return; }
      ctx.say('要看的有：' + s.targets.join('、'));
      M.onPick = function (name) {
        if (done) return;
        M.set(name); seen[name] = true;
        var left = s.targets.filter(function (n) { return !seen[n]; });
        ctx.say((def.say[name] || name) + (left.length ? '\n還沒看：' + left.join('、') : '\n全部看完了！'), '#2f5d8a');
        if (!left.length) { done = true; setTimeout(function () { if (ctx.area.parentNode) ctx.solved(); }, 2500); }
      };
    },

    spot: function (s, ctx) {
      if (ctx.model) {   // 用模型的找位置：點對的位置、部位或時間
        var M = ctx.model, ok = false;
        M.onPick = function (name) {
          if (ok) return;
          if (name === s.targetState) { ok = true; M.reveal(true); M.set(name); ctx.solved(); return; }
          if (s.model !== 'insect') M.set(name);
          ctx.wrong();
        };
        return;
      }
      var w = 1.5, h = 0.8, done = false;
      var img = el(ctx.area, {
        position: '0 0.95 0', class: 'clickable',
        geometry: 'primitive: plane; width: ' + w + '; height: ' + h,
        material: 'shader: flat; src: url(' + s.image + ')'
      });
      img.addEventListener('materialtextureloaded', function (ev) {
        var im = ev.detail.texture && ev.detail.texture.image;
        if (im && im.width) {
          var nh = Math.min(0.85, w * im.height / im.width);
          w = nh * im.width / im.height; h = nh;
          img.setAttribute('geometry', { width: w, height: h });
        }
      });
      var mark = null;
      img.addEventListener('click', function (evt) {
        if (done) return;
        var hit = evt.detail && evt.detail.intersection;
        if (!hit || !hit.uv) return;
        var x = hit.uv.x * 100, y = (1 - hit.uv.y) * 100;
        var lx = (hit.uv.x - 0.5) * w, ly = (hit.uv.y - 0.5) * h + 0.95;
        if (mark) ctx.area.removeChild(mark);
        var ok = Core.check.spot(s, x, y);
        mark = el(ctx.area, {
          position: lx.toFixed(3) + ' ' + ly.toFixed(3) + ' 0.01',
          geometry: 'primitive: ring; radiusInner: 0.025; radiusOuter: 0.04',
          material: 'shader: flat; color: ' + (ok ? '#39ff88' : '#ff3b3b')
        });
        beep('click');
        if (ok) { done = true; ctx.solved(); } else ctx.wrong();
      });
      ctx.say('用光線指著圖片上的位置，按扳機點一下。');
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
    var esc = function (t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
    var html = '<h1>關卡資料檢查</h1><p>程式版本：' + esc(BUILD) + '　資料來源：' + esc(state.source) + '</p>';
    var errs = state.problems.filter(function (p) { return p.level === 'error'; });
    var warns = state.problems.filter(function (p) { return p.level === 'warn'; });
    html += errs.length ? '<h2 class="bad">要修正（' + errs.length + '）</h2><ul>' + errs.map(function (p) { return '<li>' + esc(p.text) + '</li>'; }).join('') + '</ul>'
      : '<h2 class="good">沒有錯誤</h2>';
    if (warns.length) html += '<h2>提醒（' + warns.length + '）</h2><ul>' + warns.map(function (p) { return '<li>' + esc(p.text) + '</li>'; }).join('') + '</ul>';
    html += '<h2>可以玩的任務（' + state.missions.length + '）</h2>';
    state.missions.forEach(function (m) {
      html += '<h3>' + esc(m.title) + '</h3><ol>' + m.stages.map(function (s) {
        return '<li>【' + Core.TYPE_LABEL[s.type] + '】' + (s.pool ? '〔題庫〕' : '') + esc(s.title) + '</li>';
      }).join('') + '</ol>' + (m.draw ? '<p>題庫 ' + m.stages.filter(function (s) { return s.pool; }).length + ' 題，每次抽 ' + m.draw + ' 題。</p>' : '');
    });
    // 題庫審題清單：每一題的題目、選項、答案，老師看過再決定留哪些
    var banks = state.missions.filter(function (m) { return m.draw; });
    if (banks.length) {
      html += '<h2>題庫審題清單</h2><p>闖關時每次從題庫隨機抽題，選項的位置也會打亂。標「草稿」的是幫忙出的題目，請老師看過；不要的題目把「題庫」欄改成「否」或刪掉那一列，要改字就直接改。</p>';
      banks.forEach(function (m) {
        var pool = m.stages.filter(function (s) { return s.pool; });
        html += '<h3>' + esc(m.title) + '（題庫 ' + pool.length + ' 題，每次抽 ' + m.draw + ' 題）</h3><ol>';
        pool.forEach(function (s) {
          var ans = s.type === 'choice' ? s.options[s.answerIndex] : '';
          html += '<li style="margin-bottom:8px">' + (s.draft ? '<span style="background:#fde68a;padding:0 4px;border-radius:4px">草稿</span> ' : '') + esc(s.prompt || s.title) +
            (s.model ? '　<i>（左邊有模型' + (s.modelState ? '：' + esc(s.modelState) : '') + '）</i>' : '') +
            (s.type === 'choice' ? '<br>選項：' + s.options.map(function (o) { return o === ans ? '<b style="color:#15803d">✔ ' + esc(o) + '</b>' : esc(o); }).join('　') : '') +
            (s.hint ? '<br>提示：' + esc(s.hint) : '') + '</li>';
        });
        html += '</ol>';
      });
    }
    html += '<h2>查圖片上的位置</h2><p>找位置題要填目標的位置。點下面的圖片，就會顯示可以填進「答案」欄的數字。</p>';
    var imgs = [];
    state.missions.forEach(function (m) { m.stages.forEach(function (s) { if (s.image && imgs.indexOf(s.image) < 0) imgs.push(s.image); }); });
    imgs.forEach(function (src, i) {
      html += '<div style="margin:12px 0"><div>' + esc(src) + '：<b id="pos' + i + '">點圖片看位置</b></div><img data-i="' + i + '" class="pick" src="' + esc(src) + '" style="max-width:100%;max-height:60vh;cursor:crosshair;border:1px solid #ccc"></div>';
    });
    html += '<p><a href="./">← 回到 VR 畫面</a>（在電腦上也能用滑鼠玩，按住拖曳可以轉頭）</p>';
    box.innerHTML = html;
    box.querySelectorAll('img.pick').forEach(function (im) {
      im.addEventListener('click', function (e) {
        var r = im.getBoundingClientRect();
        var x = Math.round((e.clientX - r.left) / r.width * 100), y = Math.round((e.clientY - r.top) / r.height * 100);
        document.getElementById('pos' + im.dataset.i).textContent = x + ',' + y;
      });
    });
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
    try { state.group = parseInt(localStorage.getItem('vr-group'), 10) || 0; } catch (e) { state.group = 0; }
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
    // 戴頭盔一段時間後，提醒休息（研究建議每次 10 到 15 分鐘）
    var restTimer = null;
    scene.addEventListener('enter-vr', function () {
      setTimeout(recenter, 600);
      var min = CFG.restReminderMinutes;
      if (min > 0 && !restTimer) {
        restTimer = setTimeout(function () {
          var note = el(document.getElementById('camera'), { position: '0 -0.28 -1.2', 'ui-panel': {
            text: '已經戴了 ' + min + ' 分鐘，完成這一關就摘下頭盔休息一下。', width: 1.1, height: 0.16, fontSize: 32, bg: '#e0a526', color: '#1a1300' } });
          setTimeout(function () { if (note.parentNode) note.parentNode.removeChild(note); }, 20000);
        }, min * 60000);
      }
    });
    scene.addEventListener('exit-vr', function () { clearTimeout(restTimer); restTimer = null; });
  }

  document.addEventListener('DOMContentLoaded', function () {
    loadData();
    var s = document.querySelector('a-scene');
    if (s.hasLoaded) boot(); else s.addEventListener('loaded', boot);
  });
})();
