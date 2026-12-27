/*
 * models.js：學習任務用的 3D 模型（月相、昆蟲、太陽位置）。
 * 全部用簡單的幾何形狀組成，不用下載模型檔，Quest 瀏覽器跑得動。
 * 關卡在「模型」欄填 月相、昆蟲 或 太陽位置 就會出現。
 *
 * 每個模型的 build(root, o) 會回傳：
 *   set(name)      切換到某個狀態（月亮位置、昆蟲部位、時間）
 *   reveal(on)     顯示或藏起答案（月相小卡、部位名稱、影子）
 *   onPick         學生點了哪個狀態（由 app.js 設定）
 *   tools          自由觀察時多出來的按鈕（學習區）；labels(on) 顯示名稱；view(v) 轉動後通知
 * o = { interactive, reveal, free, state, side, controls, button, info }
 */
(function () {
  'use strict';

  function mk(parent, attrs) {
    var e = document.createElement('a-entity');
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    parent.appendChild(e);
    return e;
  }
  function tween() { var s = document.querySelector('a-scene'); return s && s.systems && s.systems.tween; }
  function animate(ms, step, done) {
    var tw = tween();
    if (tw) tw.add(ms, step, done); else { step(1, 1); if (done) done(); }
  }
  // 兩點之間的一根圓柱（腳、觸角用）；A-Frame 的旋轉順序是 YXZ
  function seg(parent, a, b, r, color) {
    var v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(v[0], v[1], v[2]) || 0.001;
    var n = [v[0] / len, v[1] / len, v[2] / len];
    var rx = Math.acos(Math.max(-1, Math.min(1, n[1]))) * 180 / Math.PI, ry = Math.atan2(n[0], n[2]) * 180 / Math.PI;
    return mk(parent, {
      geometry: 'primitive: cylinder; radius: ' + r + '; height: ' + len.toFixed(3) + '; segmentsRadial: 6',
      position: ((a[0] + b[0]) / 2).toFixed(3) + ' ' + ((a[1] + b[1]) / 2).toFixed(3) + ' ' + ((a[2] + b[2]) / 2).toFixed(3),
      rotation: rx.toFixed(1) + ' ' + ry.toFixed(1) + ' 0',
      material: 'color: ' + color + '; roughness: 0.8; flatShading: true'
    });
  }

  // ---------- 畫在畫布上的貼圖 ----------
  function canvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function rand(seed) { return function () { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }; }
  function earthCanvas() {
    var c = canvas(512, 256), g = c.getContext('2d'), r = rand(7);
    g.fillStyle = '#1d5fa8'; g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#3f8f45';
    for (var i = 0; i < 26; i++) {
      var x = r() * 512, y = 50 + r() * 156, s = 12 + r() * 40;
      g.beginPath(); g.ellipse(x, y, s * 1.4, s, r() * 3, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = '#c8b277';
    for (var j = 0; j < 8; j++) { g.beginPath(); g.ellipse(r() * 512, 90 + r() * 80, 14, 9, 0, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#f4f7fb'; g.fillRect(0, 0, 512, 22); g.fillRect(0, 234, 512, 22);
    g.globalAlpha = 0.5; g.fillStyle = '#ffffff';
    for (var k = 0; k < 30; k++) { g.beginPath(); g.ellipse(r() * 512, 30 + r() * 196, 20 + r() * 30, 4 + r() * 5, 0, 0, Math.PI * 2); g.fill(); }
    return c;
  }
  function moonCanvas() {
    var c = canvas(256, 128), g = c.getContext('2d'), r = rand(3);
    g.fillStyle = '#c9c6bd'; g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#9a978f';
    for (var i = 0; i < 7; i++) { g.beginPath(); g.ellipse(r() * 256, 30 + r() * 68, 14 + r() * 18, 10 + r() * 12, 0, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = '#a9a69e'; g.lineWidth = 2;
    for (var j = 0; j < 30; j++) { g.beginPath(); g.arc(r() * 256, r() * 128, 2 + r() * 5, 0, Math.PI * 2); g.stroke(); }
    return c;
  }
  // 從地球看到的月亮：angle 是月亮離開「太陽方向」的角度，0 新月、90 上弦、180 滿月、270 下弦
  function drawPhase(g, cx, cy, R, angle) {
    var a = ((angle % 360) + 360) % 360, rad = a * Math.PI / 180, lit = '#f4f1e2', dark = '#30313a';
    g.fillStyle = dark; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
    if (a < 2 || a > 358) return;
    var waxing = a < 180, rx = Math.abs(Math.cos(rad)) * R;
    g.fillStyle = lit; g.beginPath();
    if (waxing) g.arc(cx, cy, R, -Math.PI / 2, Math.PI / 2); else g.arc(cx, cy, R, Math.PI / 2, Math.PI * 1.5);
    g.fill();
    var crescent = waxing ? a < 90 : a > 270;
    g.fillStyle = crescent ? dark : lit;
    g.beginPath(); g.ellipse(cx, cy, Math.max(0.5, rx), R, 0, 0, Math.PI * 2); g.fill();
  }

  // 畫布做的球（地球、月亮），會被太陽光照出亮面和暗面
  AFRAME.registerComponent('cv-sphere', {
    schema: { radius: { default: 0.1 }, kind: { default: 'moon' } },
    init: function () {
      var tex = new THREE.CanvasTexture(this.data.kind === 'earth' ? earthCanvas() : moonCanvas());
      tex.colorSpace = THREE.SRGBColorSpace;
      this.mesh = new THREE.Mesh(new THREE.SphereGeometry(this.data.radius, 32, 20), new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0 }));
      this.el.setObject3D('mesh', this.mesh);
    },
    remove: function () { this.el.removeObject3D('mesh'); this.mesh.geometry.dispose(); this.mesh.material.map.dispose(); this.mesh.material.dispose(); }
  });

  // 「從地球上看到的月亮」小卡
  AFRAME.registerComponent('phase-card', {
    schema: { angle: { default: 0 }, name: { default: '' }, show: { default: true } },
    init: function () {
      this.cv = canvas(512, 640); this.g = this.cv.getContext('2d');
      this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace;
      this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.0), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true }));
      this.el.setObject3D('mesh', this.mesh);
    },
    update: function () {
      var g = this.g, d = this.data;
      g.clearRect(0, 0, 512, 640);
      g.globalAlpha = 0.92; g.fillStyle = '#0d1530'; g.fillRect(0, 0, 512, 640); g.globalAlpha = 1;
      g.strokeStyle = '#6fd3ff'; g.lineWidth = 6; g.strokeRect(3, 3, 506, 634);
      g.fillStyle = '#ffffff'; g.font = 'bold 44px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('從地球上看月亮', 256, 60);
      if (d.show) {
        drawPhase(g, 256, 320, 170, d.angle);
        g.font = 'bold 56px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
        g.fillStyle = '#ffe9a8'; g.fillText(d.name, 256, 570);
      } else {
        g.font = '40px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
        g.fillStyle = '#9fb0d0'; g.fillText('想一想，會看到什麼樣子？', 256, 320);
      }
      this.tex.needsUpdate = true;
    },
    remove: function () { this.el.removeObject3D('mesh'); this.tex.dispose(); this.mesh.material.dispose(); this.mesh.geometry.dispose(); }
  });

  // 每一格畫面都執行（自動轉、播放一天）；模型被移掉就自己停
  function everyFrame(root, fn) {
    var tw = tween(), last = performance.now(), stop = null;
    if (!tw || !tw.everyFrame) return function () {};
    stop = tw.everyFrame(function () {
      if (!root.parentNode) { stop(); return; }
      var now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
      fn(dt);
    });
    return stop;
  }
  function label(parent, pos, text, w) {
    return mk(parent, { position: pos, 'ui-panel': { text: text, width: w || 0.2, height: 0.065, fontSize: 30, bold: true, bg: '#0d1530', color: '#ffe9a8', opacity: 0.8, radius: 0.02, padding: 0.01 } });
  }

  var M = {};

  // ---------- 月相：地球在中間，月亮繞著地球轉，太陽在右邊很遠的地方 ----------
  var MOON_STATES = ['新月', '眉月', '上弦月', '盈凸月', '滿月', '虧凸月', '下弦月', '殘月'];
  var MOON_SAY = {
    '新月': '新月：月亮跑到地球和太陽中間，亮的那面背對地球，幾乎看不到。',
    '眉月': '眉月：從地球只看到右邊細細的一彎。',
    '上弦月': '上弦月：右半邊亮，看起來像半個圓。',
    '盈凸月': '盈凸月：亮的部分超過一半，一天比一天圓。',
    '滿月': '滿月：月亮在地球背對太陽的那一邊，亮的那面整個朝向地球。',
    '虧凸月': '虧凸月：從右邊開始變暗，亮的部分慢慢變小。',
    '下弦月': '下弦月：左半邊亮，看起來像半個圓。',
    '殘月': '殘月：只剩左邊細細的一彎，快要回到新月了。'
  };
  function nearestPhase(a) { return MOON_STATES[Math.round((((a % 360) + 360) % 360) / 45) % 8]; }
  M.moon = {
    center: { pos: '0 1.15 -1.45', scale: 1 },
    side: { pos: '-1.45 1.2 -1.5', scale: 0.7 },   // 不旋轉：太陽光固定從右邊（+X）來
    free: { pos: '0 1.15 -1.45', scale: 1 },       // 自由觀察：繞地球中心轉，太陽跟著一起轉
    tilt: true, turnsSun: true, presets: true,
    states: MOON_STATES, say: MOON_SAY,
    build: function (root, o) {
      var R = 0.45, inst = { onPick: null }, angle = 0, auto = null, lastCard = -99;
      mk(root, { 'cv-sphere': 'radius: 0.13; kind: earth' });
      mk(root, { position: '0 0.24 0', 'ui-panel': { text: '地球', width: 0.22, height: 0.08, fontSize: 30, bg: '#0d1530', opacity: 0.7 } });
      mk(root, { geometry: 'primitive: torus; radius: ' + R + '; radiusTubular: 0.004; segmentsTubular: 72; segmentsRadial: 4', rotation: '90 0 0', material: 'shader: flat; color: #6a7aa8; transparent: true; opacity: 0.7' });
      var moon = mk(root, { 'cv-sphere': 'radius: 0.05; kind: moon', position: R + ' 0 0' });
      mk(root, { position: '0 -0.2 0.5', 'ui-panel': { text: '月亮繞地球轉的方向 ↺', width: 0.5, height: 0.07, fontSize: 26, bg: '#0d1530', opacity: 0.6 } });
      mk(root, { position: '0.62 0.12 0', 'ui-panel': { text: '往太陽 →', width: 0.22, height: 0.07, fontSize: 26, bg: '#3a2a00', color: '#ffe9a8', opacity: 0.7 } });
      var card = o.side ? mk(o.side, { 'phase-card': { angle: 0, name: '新月', show: !!o.reveal } }) : null;
      var names = [];
      MOON_STATES.forEach(function (name, i) {
        var t = i * 45 * Math.PI / 180, x = (Math.cos(t) * R).toFixed(3), z = (-Math.sin(t) * R).toFixed(3);
        var g = mk(root, { position: x + ' 0 ' + z });
        var ring = mk(g, { geometry: 'primitive: ring; radiusInner: 0.065; radiusOuter: 0.082; segmentsTheta: 24', material: 'shader: flat; color: #8fb6ff; transparent: true; opacity: 0.75; side: double' });
        if (o.interactive) {
          var hit = mk(g, { class: 'clickable', geometry: 'primitive: sphere; radius: 0.09; segmentsWidth: 8; segmentsHeight: 6', material: 'shader: flat; transparent: true; opacity: 0.01; depthWrite: false' });
          hit.addEventListener('mouseenter', function () { ring.setAttribute('material', 'color', '#ffe066'); });
          hit.addEventListener('mouseleave', function () { ring.setAttribute('material', 'color', '#8fb6ff'); });
          hit.addEventListener('click', function () { if (inst.onPick) inst.onPick(name); });
        } else ring.setAttribute('visible', false);
        var tx = (Math.cos(t) * (R + 0.16)).toFixed(3), tz = (-Math.sin(t) * (R + 0.16)).toFixed(3);
        var nl = label(root, tx + ' 0.07 ' + tz, name, 0.18); nl.setAttribute('visible', false); names.push(nl);
      });
      function place(a) {
        var t = a * Math.PI / 180;
        moon.object3D.position.set(Math.cos(t) * R, 0, -Math.sin(t) * R);
        if (card && Math.abs(a - lastCard) >= 2) { lastCard = a; card.setAttribute('phase-card', { angle: a % 360, name: nearestPhase(a) }); }
      }
      function stopAuto() { if (auto) { auto(); auto = null; } }
      inst.set = function (name) {
        var i = MOON_STATES.indexOf(name); if (i < 0) return;
        stopAuto();
        var from = angle, to = i * 45; if (to < from) to += 360;   // 只往前轉（逆時針），像真的月亮
        if (to - from > 270) from += 360;
        animate(Math.max(250, (to - from) * 6), function (e) { place(from + (to - from) * e); }, function () {
          angle = to % 360; lastCard = -99; place(angle);
          if (card) card.setAttribute('phase-card', { angle: angle, name: name });
        });
      };
      inst.reveal = function (on) { if (card) card.setAttribute('phase-card', 'show', on); };
      inst.labels = function (on) { names.forEach(function (n) { n.setAttribute('visible', on); }); };
      if (o.free) {
        var step = function (d) { var i = (Math.round(angle / 45) + d + 8) % 8; inst.set(MOON_STATES[i]); if (o.info) o.info(MOON_SAY[MOON_STATES[i]]); };
        var speeds = [1, 2, 4], sp = 0, big = false, days = 0;
        inst.tools = [
          { label: '◀ 月亮', onPress: function () { step(-1); } },
          { label: '月亮 ▶', onPress: function () { step(1); } },
          { label: '▶ 自動播放', on: '❚❚ 暫停', onPress: function (btn, set) {
            if (auto) { stopAuto(); set(false); angle = angle % 360; if (o.info) o.info(MOON_SAY[nearestPhase(angle)]); return; }
            set(true); if (o.info) o.info('月亮繞地球轉一圈大約 29.5 天（這裡加快了）。看右邊小卡的月亮怎麼變。');
            auto = everyFrame(root, function (dt) {
              angle += 18 * speeds[sp] * dt; place(angle);
              var d = Math.floor((angle % 360) / 360 * 29.5);
              if (d !== days && o.info) { days = d; o.info('第 ' + (d + 1) + ' 天左右：' + MOON_SAY[nearestPhase(angle)]); }
            });
          } },
          { label: '速度 1 倍', onPress: function (btn) { sp = (sp + 1) % speeds.length; btn.setAttribute('ui-panel', 'text', '速度 ' + speeds[sp] + ' 倍'); } },
          { row: 2, group: 'view', label: '從上面看', on: '從上面看', onPress: function (btn, set) { if (o.setView) o.setView({ tilt: 85 }); set(true); if (o.info) o.info('從上面看：月亮被照亮的一面一直朝著右邊的太陽。'); } },
          { row: 2, group: 'view', label: '從側面看', on: '從側面看', start: true, onPress: function (btn, set) { if (o.setView) o.setView({ tilt: 0 }); set(true); } },
          { row: 2, label: '從地球看', on: '從地球看', onPress: function (btn, set) {
            big = !big; set(big);
            if (card) { card.object3D.scale.setScalar(big ? 1.6 : 1); card.object3D.position.set(big ? -0.25 : 0, big ? 0.1 : 0, big ? 0.15 : 0); }
            if (o.info) o.info(big ? '右邊放大的是站在地球上抬頭看到的月亮。' : '');
          } }
        ];
      }
      var st = MOON_STATES.indexOf(o.state);
      angle = st < 0 ? 0 : st * 45; place(angle);
      if (card) card.setAttribute('phase-card', { angle: angle, name: MOON_STATES[st < 0 ? 0 : st] });
      return inst;
    }
  };

  // ---------- 昆蟲：放大的蜜蜂，點一點認識頭、胸、腹、腳、觸角、翅膀 ----------
  var BEE_SAY = {
    '頭': '頭：有一對觸角、一對大大的複眼，還有吃東西用的口器。',
    '胸': '胸：昆蟲的腳和翅膀都長在胸部。',
    '腹': '腹：身體最後面、一節一節的部分，兩側有小孔可以呼吸。',
    '腳': '腳：三對，一共六隻，全部長在胸部。',
    '觸角': '觸角：一對，長在頭上，可以聞味道、感覺四周。',
    '翅膀': '翅膀：蜜蜂有兩對翅膀，也長在胸部。'
  };
  M.insect = {
    center: { pos: '0 0 -2.35', scale: 1.35 },
    side: { pos: '-1.55 0.62 -1.55', scale: 0.62, rot: '0 40 0' },
    free: { pos: '0 0.85 -2.1', scale: 1.3, offset: '0.13 -0.73 0' },   // 繞身體中心轉
    tilt: true, grab: { scale: 0.15 },   // 學習區可以用手把的握把鍵拿起來
    states: ['頭', '胸', '腹', '腳', '觸角', '翅膀'], say: BEE_SAY,
    build: function (root, o) {
      var inst = { onPick: null }, parts = {}, labels = {}, labelEls = {}, picked = {}, showAll = false, apart = false;
      if (o.free) {   // 停在一片葉子上
        mk(root, { geometry: 'primitive: circle; radius: 0.9; segments: 20', rotation: '-90 0 0', scale: '1.4 0.8 1', position: '0 -0.01 0', material: 'color: #5d9c3c; roughness: 0.9; side: double; flatShading: true' });
      }
      var body = mk(root, { rotation: '0 -12 0' });   // 稍微轉一點，看得到兩邊的腳
      function part(name, labelPos) {
        var g = mk(body, {}); parts[name] = g; labels[name] = labelPos;
        if (o.interactive) {
          g.setAttribute('class', 'clickable');
          g.addEventListener('click', function (ev) { if (ev && ev.stopPropagation) ev.stopPropagation(); if (inst.onPick) inst.onPick(name); });
          g.addEventListener('mouseenter', function () { glow(name, '#3a3000'); });
          g.addEventListener('mouseleave', function () { glow(name, picked[name] ? '#5a4600' : '#000000'); });
        }
        return g;
      }
      function glow(name, c) {
        (parts[name].querySelectorAll ? parts[name].querySelectorAll('[geometry]') : []).forEach(function (e) { e.setAttribute('material', 'emissive', c); });
      }
      function showLabel(name, on) {
        if (!labelEls[name] && on) labelEls[name] = mk(parts[name], { position: labels[name].join(' '), 'ui-panel': { text: name, width: 0.26, height: 0.11, fontSize: 40, bold: true, bg: '#5a3f00', color: '#fff3c4', border: '#ffd36a' } });
        if (labelEls[name]) labelEls[name].setAttribute('visible', on);
      }
      var Y = 0.56;
      var head = part('頭', [-0.72, Y + 0.3, 0]);
      mk(head, { geometry: 'primitive: sphere; radius: 0.17; segmentsWidth: 14; segmentsHeight: 10', position: '-0.64 ' + Y + ' 0', scale: '0.9 1 1', material: 'color: #3b2a1a; roughness: 0.7' });
      [-1, 1].forEach(function (s) {
        mk(head, { geometry: 'primitive: sphere; radius: 0.08; segmentsWidth: 10; segmentsHeight: 8', position: '-0.69 ' + (Y + 0.05) + ' ' + (0.11 * s), scale: '0.7 1.3 0.6', material: 'color: #15130f; roughness: 0.3; metalness: 0.2' });
      });
      mk(head, { geometry: 'primitive: cone; radiusBottom: 0.03; radiusTop: 0.005; height: 0.1; segmentsRadial: 6', position: '-0.78 ' + (Y - 0.12) + ' 0', rotation: '0 0 150', material: 'color: #2a1d10' });
      var ant = part('觸角', [-0.95, Y + 0.48, 0]);
      [-1, 1].forEach(function (s) {
        var a0 = [-0.72, Y + 0.12, 0.05 * s], a1 = [-0.86, Y + 0.32, 0.12 * s], a2 = [-1.02, Y + 0.38, 0.2 * s];
        seg(ant, a0, a1, 0.012, '#2a1d10'); seg(ant, a1, a2, 0.01, '#2a1d10');
        mk(ant, { geometry: 'primitive: sphere; radius: 0.018; segmentsWidth: 6; segmentsHeight: 4', position: a2.join(' '), material: 'color: #2a1d10' });
      });
      var thorax = part('胸', [-0.28, Y + 0.38, 0]);
      mk(thorax, { geometry: 'primitive: sphere; radius: 0.21; segmentsWidth: 14; segmentsHeight: 10', position: '-0.28 ' + Y + ' 0', scale: '1.15 1 1', material: 'color: #8a5a2b; roughness: 1' });
      var abd = part('腹', [0.4, Y + 0.38, 0]);
      mk(abd, { geometry: 'primitive: sphere; radius: 1; segmentsWidth: 16; segmentsHeight: 10', position: '0.33 ' + (Y - 0.03) + ' 0', scale: '0.42 0.27 0.27', material: 'color: #f0b429; roughness: 0.8' });
      [0.18, 0.32, 0.46].forEach(function (x) {
        var dx = x - 0.33, rr = 0.272 * Math.sqrt(Math.max(0.05, 1 - (dx / 0.42) * (dx / 0.42)));
        mk(abd, { geometry: 'primitive: torus; radius: ' + rr.toFixed(3) + '; radiusTubular: 0.03; segmentsTubular: 20; segmentsRadial: 5', position: x + ' ' + (Y - 0.03) + ' 0', rotation: '0 90 0', material: 'color: #2a1d10; roughness: 0.9' });
      });
      mk(abd, { geometry: 'primitive: cone; radiusBottom: 0.035; radiusTop: 0.003; height: 0.1; segmentsRadial: 6', position: '0.78 ' + (Y - 0.03) + ' 0', rotation: '0 0 -90', material: 'color: #2a1d10' });
      var legs = part('腳', [-0.1, 0.15, 0.62]);
      [[-0.38, -0.16], [-0.28, 0], [-0.18, 0.18]].forEach(function (L) {
        [-1, 1].forEach(function (s) {
          var hip = [L[0], Y - 0.12, 0.1 * s], knee = [L[0] + L[1] * 0.6, Y + 0.02, 0.36 * s], foot = [L[0] + L[1], 0.01, 0.52 * s];
          seg(legs, hip, knee, 0.022, '#3b2a1a'); seg(legs, knee, foot, 0.017, '#3b2a1a');
        });
      });
      var wings = part('翅膀', [-0.05, Y + 0.62, 0]);
      [-1, 1].forEach(function (s) {
        mk(wings, { geometry: 'primitive: circle; radius: 0.3; segments: 16', position: '0.02 ' + (Y + 0.3) + ' ' + (0.2 * s), rotation: (s * 62) + ' ' + (s * 8) + ' 0', scale: '1.25 0.42 1', material: 'color: #dfefff; transparent: true; opacity: 0.45; side: double; roughness: 0.2' });
        mk(wings, { geometry: 'primitive: circle; radius: 0.2; segments: 14', position: '0.12 ' + (Y + 0.24) + ' ' + (0.17 * s), rotation: (s * 55) + ' ' + (s * -10) + ' 0', scale: '1.2 0.4 1', material: 'color: #dfefff; transparent: true; opacity: 0.4; side: double; roughness: 0.2' });
      });
      var reveal = !!o.reveal;
      inst.set = function (name) {
        if (!parts[name]) return;
        Object.keys(picked).forEach(function (n) { if (n !== name) { picked[n] = false; glow(n, '#000000'); if (!showAll) showLabel(n, false); } });
        picked[name] = true; glow(name, '#5a4600');
        if (reveal) showLabel(name, true);
      };
      inst.reveal = function (on) { reveal = on; };
      inst.labels = function (on) { showAll = on; Object.keys(parts).forEach(function (n) { showLabel(n, on || picked[n]); }); };
      if (o.free) {
        // 拆開：頭往前、腹往後，看清楚身體分三部分，腳和翅膀跟著胸部
        var moveOut = function (on) {
          var from = apart ? 1 : 0, to = on ? 1 : 0; apart = on;
          animate(500, function (e) {
            var k = from + (to - from) * e;
            head.object3D.position.x = -0.3 * k; ant.object3D.position.x = -0.3 * k; abd.object3D.position.x = 0.3 * k;
          });
        };
        inst.tools = [
          { label: '拆開身體', on: '合起來', onPress: function (btn, set) {
            moveOut(!apart); set(apart);
            if (o.info) o.info(apart ? '昆蟲的身體分成頭、胸、腹三部分。看看腳和翅膀都跟著哪一部分？' : '');
          } }
        ];
      }
      return inst;
    }
  };

  // ---------- 太陽位置：操場的桌上模型，北方在遠的那一邊（上方），和地圖一樣 ----------
  // 用臺北（北緯 25 度）的真實太陽位置，以「太陽時」計算：中午 12 點太陽在正南方最高。
  // 模型放在桌上，太陽再高也不用抬頭。
  var LAT = 25.04 * Math.PI / 180;
  var SEASONS = {
    '春分': { decl: 0, date: '3 月 20 日左右' },
    '夏至': { decl: 23.44, date: '6 月 21 日左右' },
    '秋分': { decl: 0, date: '9 月 23 日左右' },
    '冬至': { decl: -23.44, date: '12 月 22 日左右' }
  };
  var SEASON_NAMES = ['春分', '夏至', '秋分', '冬至'];
  var SUN_STATES = ['上午7點', '上午9點', '中午12點', '下午3點', '下午5點'];
  var SUN_HOUR = { '上午7點': 7, '上午9點': 9, '中午12點': 12, '下午3點': 15, '下午5點': 17 };
  var SUN_SAY = {
    '上午7點': '上午 7 點：太陽剛從東方升起，位置很低。影子很長，在竹竿的西邊。',
    '上午9點': '上午 9 點：太陽在東南方，比較高了。影子變短一點，在西北邊。',
    '中午12點': '中午 12 點：太陽在南方，是一天中最高的時候。影子最短，在竹竿的北邊。',
    '下午3點': '下午 3 點：太陽移到西南方，慢慢變低。影子在東北邊，又變長了。',
    '下午5點': '下午 5 點：太陽快從西方落下，位置很低。影子很長，在竹竿的東邊。'
  };
  var TABLE_R = 0.5, POLE = 0.12, DOME = 0.42;
  // 模型座標：北方是 -Z（遠的一邊）、南方 +Z（靠近學生）、東方 +X（右）、西方 -X（左）
  function sunDir(hour, declDeg) {
    var H = (hour - 12) * 15 * Math.PI / 180, d = (declDeg || 0) * Math.PI / 180;
    var east = -Math.cos(d) * Math.sin(H);
    var north = Math.sin(d) * Math.cos(LAT) - Math.cos(d) * Math.sin(LAT) * Math.cos(H);
    var up = Math.sin(d) * Math.sin(LAT) + Math.cos(d) * Math.cos(LAT) * Math.cos(H);
    return { x: east, y: up, z: -north, alt: Math.asin(Math.max(-1, Math.min(1, up))) };
  }
  function dayLength(declDeg) {   // 日出、日落是幾點（太陽時）
    var c = -Math.tan(LAT) * Math.tan(declDeg * Math.PI / 180), H0 = Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI / 15;
    return { rise: 12 - H0, set: 12 + H0 };
  }
  function dirWord(x, z) {   // x 東正、z 南正
    var a = (Math.atan2(x, -z) * 180 / Math.PI + 360) % 360;   // 0 北、90 東、180 南
    return ['北', '東北', '東', '東南', '南', '西南', '西', '西北'][Math.round(a / 45) % 8];
  }
  function clockText(h) {
    var hh = Math.floor(h + 1e-6), mm = Math.round((h - hh) * 60);
    if (mm === 60) { hh++; mm = 0; }
    var ap = hh < 12 ? '上午' : hh === 12 ? '中午' : '下午', h12 = hh > 12 ? hh - 12 : hh;
    return ap + ' ' + h12 + ' 點' + (mm ? ' ' + mm + ' 分' : '');
  }
  function seasonText(name) {
    var S = SEASONS[name], dl = dayLength(S.decl), rise = sunDir(dl.rise, S.decl), noon = sunDir(12, S.decl);
    return name + '（' + S.date + '）：太陽從' + dirWord(rise.x, rise.z) + '方升起、' + dirWord(-rise.x, rise.z) + '方落下，中午高 ' +
      Math.round(noon.alt * 180 / Math.PI) + ' 度，白天大約 ' + (dl.set - dl.rise).toFixed(1) + ' 小時。';
  }
  M.sun = {
    center: { pos: '0 0.9 -1.9', scale: 1 },
    side: { pos: '-1.45 0.95 -1.55', scale: 0.75 },
    free: { pos: '0 0.9 -1.9', scale: 1 },
    states: SUN_STATES, say: SUN_SAY, seasons: SEASON_NAMES,
    build: function (root, o) {
      var inst = { onPick: null }, hour = 7, play = null, showShadow = !!o.reveal, showPath = !!o.free, showAll = false, yaw = 0;
      var season = SEASONS[o.season] ? o.season : '春分';
      mk(root, { geometry: 'primitive: cylinder; radius: ' + (TABLE_R + 0.05) + '; height: 0.04; segmentsRadial: 40', position: '0 -0.02 0', material: 'color: #8a6a48; roughness: 0.8' });
      mk(root, { geometry: 'primitive: circle; radius: ' + TABLE_R + '; segments: 40', rotation: '-90 0 0', position: '0 0.001 0', material: 'src: url(images/tex/grass.jpg); repeat: 2 2; roughness: 1' });
      mk(root, { geometry: 'primitive: cylinder; radius: 0.04; height: 0.86; segmentsRadial: 10', position: '0 -0.47 0', material: 'color: #6b5238; roughness: 0.8' });
      [['北', 0, -0.42], ['南', 0, 0.42], ['東', 0.42, 0], ['西', -0.42, 0]].forEach(function (d) {
        mk(root, { position: d[1] + ' 0.004 ' + d[2], rotation: '-90 0 0', 'ui-panel': { text: d[0], width: 0.1, height: 0.1, fontSize: 70, bold: true, bg: d[0] === '北' ? '#c0392b' : '#ffffff', color: d[0] === '北' ? '#ffffff' : '#1f3b66', opacity: 0.9, radius: 0.05, padding: 0.005 } });
      });
      mk(root, { geometry: 'primitive: cylinder; radius: 0.006; height: ' + POLE + '; segmentsRadial: 8', position: '0 ' + POLE / 2 + ' 0', material: 'color: #c9b26a; roughness: 0.7' });
      // 太陽一天走的路線（小點）。四季路線：夏至紅、春分秋分黃、冬至藍
      var paths = {};
      [['夏至', '#ff8a65'], ['春分', '#ffd36a'], ['冬至', '#7fb0ff']].forEach(function (pc) {
        var g = mk(root, { visible: false }), S = SEASONS[pc[0]], dl = dayLength(S.decl);
        for (var h = Math.ceil(dl.rise * 2) / 2; h <= dl.set; h += 0.5) {
          var d = sunDir(h, S.decl);
          mk(g, { geometry: 'primitive: sphere; radius: ' + (h % 1 ? 0.004 : 0.007) + '; segmentsWidth: 6; segmentsHeight: 4', position: (d.x * DOME).toFixed(3) + ' ' + (d.y * DOME).toFixed(3) + ' ' + (d.z * DOME).toFixed(3), material: 'shader: flat; color: ' + pc[1] });
        }
        paths[pc[0]] = g;
      });
      paths['秋分'] = paths['春分'];
      function showPaths() {
        Object.keys(paths).forEach(function (k) { paths[k].setAttribute('visible', showPath && (showAll || k === season || paths[k] === paths[season])); });
      }
      var sun = mk(root, {});
      mk(sun, { geometry: 'primitive: sphere; radius: 0.03; segmentsWidth: 16; segmentsHeight: 10', material: 'shader: flat; color: #fff4b8' });
      mk(sun, { geometry: 'primitive: sphere; radius: 0.055; segmentsWidth: 12; segmentsHeight: 8', material: 'shader: flat; color: #ffd36a; transparent: true; opacity: 0.3; depthWrite: false' });
      var shadowYaw = mk(root, { position: '0 0.003 0' });
      var shadow = mk(shadowYaw, { geometry: 'primitive: plane; width: 0.012; height: 0.1', rotation: '-90 0 0', material: 'shader: flat; color: #16230f; transparent: true; opacity: 0.7' });
      var clock = mk(root, { position: '0.42 0.32 -0.1', 'ui-panel': { text: '', width: 0.36, height: 0.16, fontSize: 36, bold: true, bg: '#0d1530' } });
      function show(hr) {
        hour = hr;
        var d = sunDir(hr, SEASONS[season].decl), up = d.alt > 0.005;
        sun.setAttribute('visible', up);
        sun.object3D.position.set(d.x * DOME, Math.max(0, d.y) * DOME, d.z * DOME);
        var alt = Math.max(d.alt, 0.05), L = Math.min(TABLE_R - 0.04, POLE / Math.tan(alt)), hx = -d.x, hz = -d.z, hl = Math.hypot(hx, hz) || 1;
        hx /= hl; hz /= hl;
        shadowYaw.object3D.rotation.y = Math.atan2(-hx, -hz);
        shadow.object3D.scale.set(1, Math.max(0.02, L) / 0.1, 1);
        shadow.object3D.position.set(0, 0, -Math.max(0.02, L) / 2);
        shadow.setAttribute('visible', showShadow && up);
        clock.setAttribute('ui-panel', 'text', season + '\n' + clockText(hr));
        var sl = document.getElementById('sunlight'), sky = document.getElementById('sky'), c = Math.cos(yaw), s2 = Math.sin(yaw);
        if (sl) {
          sl.setAttribute('position', ((d.x * c + d.z * s2) * 5).toFixed(2) + ' ' + (Math.max(0.2, d.y) * 5).toFixed(2) + ' ' + ((-d.x * s2 + d.z * c) * 5).toFixed(2));
          sl.setAttribute('light', 'intensity', (up ? 0.25 + 0.8 * Math.sin(alt) : 0.15).toFixed(2));
        }
        if (sky) sky.setAttribute('color', !up ? '#46597a' : d.alt < 0.3 ? '#f2c49a' : d.alt < 0.6 ? '#a9cfe8' : '#86c0ea');
      }
      function describe(hr) {
        var d = sunDir(hr, SEASONS[season].decl), deg = Math.round(d.alt * 180 / Math.PI), head = season + '・' + clockText(hr) + '：';
        if (deg < 1) return head + '太陽還在地平線下，' + (hr < 12 ? '還沒升起。' : '已經落下了。');
        var len = deg > 75 ? '非常短，幾乎看不到' : deg > 50 ? '很短' : deg > 30 ? '中等長' : deg > 15 ? '長' : '很長';
        return head + '太陽在' + dirWord(d.x, d.z) + '方的天空，高 ' + deg + ' 度；影子在竹竿的' + dirWord(-d.x, -d.z) + '邊，' + len + '。';
      }
      function stopPlay() { if (play) { play(); play = null; } }
      inst.set = function (name) { if (SUN_HOUR[name]) { stopPlay(); show(SUN_HOUR[name]); } };
      inst.reveal = function (on) { showShadow = on; show(hour); };
      inst.view = function (v) { yaw = v.yaw * Math.PI / 180; show(hour); };
      inst.season = function (name) { if (SEASONS[name]) { season = name; showPaths(); show(hour); } };
      if (o.interactive && !o.free && o.controls && o.button) {   // 闖關：五個時間按鈕
        SUN_STATES.forEach(function (name, i) {
          o.button(o.controls, ((i - 2) * 0.42).toFixed(2) + ' 0.75 0', name.replace(/(\d+)點/, '\n$1 點'), { width: 0.38, height: 0.17, fontSize: 30 }, function () { if (inst.onPick) inst.onPick(name); });
        });
      }
      if (o.free) {
        var step = function (dh) { stopPlay(); var h2 = Math.max(5, Math.min(19, Math.round(hour) + dh)); show(h2); if (o.info) o.info(describe(h2)); };
        inst.tools = [
          { label: '◀ 1 小時', onPress: function () { step(-1); } },
          { label: '1 小時 ▶', onPress: function () { step(1); } },
          { label: '播放一天', on: '暫停', onPress: function (btn, set) {
            if (play) { stopPlay(); set(false); if (o.info) o.info(describe(hour)); return; }
            var dl = dayLength(SEASONS[season].decl);
            if (hour >= dl.set - 0.05 || hour < dl.rise) hour = dl.rise;
            set(true); if (o.info) o.info(season + '：從日出播到日落，看太陽和影子怎麼移動。');
            play = everyFrame(root, function (dt) {
              var h2 = hour + dt * 1.2;
              if (h2 >= dl.set) { h2 = dl.set; stopPlay(); set(false); if (o.info) o.info(describe(h2)); }
              show(h2);
            });
          } },
          { label: '影子', on: '影子', start: showShadow, onPress: function (btn, set) { showShadow = !showShadow; set(showShadow); show(hour); } },
          { label: '路線', on: '路線', start: showPath, onPress: function (btn, set) { showPath = !showPath; set(showPath); showPaths(); } }
        ];
        SEASON_NAMES.forEach(function (name) {
          inst.tools.push({ row: 2, group: 'season', label: name, on: name, start: name === season, onPress: function (btn, set) {
            stopPlay(); inst.season(name); set(true); if (o.info) o.info(seasonText(name));
          } });
        });
        inst.tools.push({ row: 2, label: '四季路線', on: '四季路線', onPress: function (btn, set) {
          showAll = !showAll; if (showAll) showPath = true; set(showAll); showPaths();
          if (o.info && showAll) o.info('紅色是夏至、黃色是春分和秋分、藍色是冬至。夏天太陽走得比較高、比較偏北，冬天比較低、比較偏南。');
        } });
        inst.describe = describe;
      }
      showPaths();
      show(o.state && SUN_HOUR[o.state] ? SUN_HOUR[o.state] : 7);
      return inst;
    }
  };

  window.VRModels = M;
})();
