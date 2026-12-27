/*
 * models.js：學習任務用的 3D 模型（月相、昆蟲、太陽位置）。
 * 全部用簡單的幾何形狀組成，不用下載模型檔，Quest 瀏覽器跑得動。
 * 關卡在「模型」欄填 月相、昆蟲 或 太陽位置 就會出現。
 *
 * 每個模型的 build(root, o) 會回傳：
 *   set(name)      切換到某個狀態（月亮位置、昆蟲部位、時間）
 *   reveal(on)     顯示或藏起答案（月相小卡、部位名稱、影子）
 *   onPick         學生點了哪個狀態（由 app.js 設定）
 * o = { interactive, reveal, state, side, controls, button, say }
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
  M.moon = {
    center: { pos: '0 1.15 -1.45', scale: 1 },
    side: { pos: '-1.45 1.2 -1.5', scale: 0.7 },   // 不旋轉：太陽光固定從右邊（+X）來
    states: MOON_STATES, say: MOON_SAY,
    build: function (root, o) {
      var R = 0.45, inst = { onPick: null }, angle = 0;
      mk(root, { 'cv-sphere': 'radius: 0.13; kind: earth' });
      mk(root, { position: '0 0.24 0', 'ui-panel': { text: '地球', width: 0.22, height: 0.08, fontSize: 30, bg: '#0d1530', opacity: 0.7 } });
      mk(root, { geometry: 'primitive: torus; radius: ' + R + '; radiusTubular: 0.004; segmentsTubular: 72; segmentsRadial: 4', rotation: '90 0 0', material: 'shader: flat; color: #6a7aa8; transparent: true; opacity: 0.7' });
      var moon = mk(root, { 'cv-sphere': 'radius: 0.05; kind: moon', position: R + ' 0 0' });
      // 箭頭：月亮繞地球的方向（從上面看是逆時針）
      mk(root, { position: '0 -0.2 0.5', 'ui-panel': { text: '月亮繞地球轉的方向 ↺', width: 0.5, height: 0.07, fontSize: 26, bg: '#0d1530', opacity: 0.6 } });
      var card = o.side ? mk(o.side, { 'phase-card': { angle: 0, name: '新月', show: !!o.reveal } }) : null;
      var markers = [];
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
        markers.push(g);
      });
      function place(a) {
        var t = a * Math.PI / 180;
        moon.object3D.position.set(Math.cos(t) * R, 0, -Math.sin(t) * R);
      }
      inst.set = function (name) {
        var i = MOON_STATES.indexOf(name); if (i < 0) return;
        var from = angle, to = i * 45; if (to < from) to += 360;   // 只往前轉（逆時針），像真的月亮
        if (to - from > 270) from += 360;
        animate(Math.max(250, (to - from) * 6), function (e) { place(from + (to - from) * e); }, function () {
          angle = to % 360; place(angle);
          if (card) card.setAttribute('phase-card', { angle: angle, name: name });
        });
      };
      inst.reveal = function (on) { if (card) card.setAttribute('phase-card', 'show', on); };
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
    states: ['頭', '胸', '腹', '腳', '觸角', '翅膀'], say: BEE_SAY,
    build: function (root, o) {
      var inst = { onPick: null }, parts = {}, labels = {};
      var body = mk(root, { rotation: '0 -12 0' });   // 稍微轉一點，看得到兩邊的腳
      function part(name, labelPos) {
        var g = mk(body, {}); parts[name] = g;
        if (o.interactive) {
          g.setAttribute('class', 'clickable');
          g.addEventListener('click', function (ev) { if (ev && ev.stopPropagation) ev.stopPropagation(); if (inst.onPick) inst.onPick(name); });
          g.addEventListener('mouseenter', function () { glow(name, '#3a3000'); });
          g.addEventListener('mouseleave', function () { glow(name, picked[name] ? '#5a4600' : '#000000'); });
        }
        labels[name] = labelPos;
        return g;
      }
      var picked = {};
      function glow(name, c) {
        (parts[name].querySelectorAll ? parts[name].querySelectorAll('[geometry]') : []).forEach(function (e) { e.setAttribute('material', 'emissive', c); });
      }
      var Y = 0.56;
      var head = part('頭', [-0.72, Y + 0.3, 0]);
      mk(head, { geometry: 'primitive: sphere; radius: 0.17; segmentsWidth: 14; segmentsHeight: 10', position: '-0.64 ' + Y + ' 0', scale: '0.9 1 1', material: 'color: #3b2a1a; roughness: 0.7' });
      [-1, 1].forEach(function (s) {
        mk(head, { geometry: 'primitive: sphere; radius: 0.08; segmentsWidth: 10; segmentsHeight: 8', position: '-0.69 ' + (Y + 0.05) + ' ' + (0.11 * s), scale: '0.7 1.3 0.6', material: 'color: #15130f; roughness: 0.3; metalness: 0.2' });
      });
      mk(head, { geometry: 'primitive: cone; radiusBottom: 0.03; radiusTop: 0.005; height: 0.1; segmentsRadial: 6', position: '-0.78 ' + (Y - 0.12) + ' 0', rotation: '0 0 150', material: 'color: #2a1d10' });
      var ant = part('觸角', [-0.95, Y + 0.45, 0]);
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
      var labelEls = {};
      inst.set = function (name) {
        if (!parts[name]) return;
        picked[name] = true; glow(name, '#5a4600');
        if (reveal && !labelEls[name]) {
          labelEls[name] = mk(body, { position: labels[name].join(' '), 'ui-panel': { text: name, width: 0.26, height: 0.11, fontSize: 40, bold: true, bg: '#5a3f00', color: '#fff3c4', border: '#ffd36a' } });
        }
      };
      var reveal = !!o.reveal;
      inst.reveal = function (on) { reveal = on; };
      return inst;
    }
  };

  // ---------- 太陽位置：站在操場面向北方（北方在前面，和地圖一樣），看太陽一天怎麼移動、竹竿的影子怎麼變 ----------
  // 簡化：上午 6 點從正東升起、下午 6 點從正西落下，中午在正南方。
  // 中午最高設在 50 度，學生不用把頭抬太高（臺北實際約 41 到 88 度，看季節）。
  var SUN_STATES = ['上午7點', '上午9點', '中午12點', '下午3點', '下午5點'];
  var SUN_HOUR = { '上午7點': 7, '上午9點': 9, '中午12點': 12, '下午3點': 15, '下午5點': 17 };
  var SUN_SAY = {
    '上午7點': '上午 7 點：太陽剛從東方升起，位置很低。影子很長，在竹竿的西邊。',
    '上午9點': '上午 9 點：太陽在東南方，比較高了。影子變短一點，在西北邊。',
    '中午12點': '中午 12 點：太陽在南方，是一天中最高的時候。影子最短，在竹竿的北邊。',
    '下午3點': '下午 3 點：太陽移到西南方，慢慢變低。影子在東北邊，又變長了。',
    '下午5點': '下午 5 點：太陽快從西方落下，位置很低。影子很長，在竹竿的東邊。'
  };
  var MAX_ALT = 50, POLE_H = 1.2;
  function sunDir(hour) {   // 模型內部座標：南方是 -Z、東是 -X、西是 +X（整組再轉 180 度，讓學生面向北方）
    var p = (hour - 12) / 6 * Math.PI / 2, alt = MAX_ALT * Math.cos(p) * Math.PI / 180;
    return { x: Math.sin(p) * Math.cos(alt), y: Math.sin(alt), z: -Math.cos(p) * Math.cos(alt), alt: alt };
  }
  M.sun = {
    scene: true, center: { pos: '0 0 -2.4', scale: 1 },
    states: SUN_STATES, say: SUN_SAY,
    build: function (root, o) {
      var inst = { onPick: null };
      // 學生面向北方（和地圖一樣，北方在前面、上面）：東在右、西在左，太陽在背後的南方天空
      var w = mk(root, { rotation: '0 180 0' });
      mk(w, { geometry: 'primitive: cylinder; radius: 0.03; height: ' + POLE_H + '; segmentsRadial: 10', position: '0 ' + POLE_H / 2 + ' 0', material: 'color: #c9b26a; roughness: 0.7' });
      mk(w, { geometry: 'primitive: cylinder; radius: 0.12; height: 0.04; segmentsRadial: 16', position: '0 0.02 0', material: 'color: #8a8478; roughness: 1' });
      // 地上的方位字，還有遠方的方位牌
      [['南', 0, -1.0], ['北', 0, 1.0], ['東', -1.0, 0], ['西', 1.0, 0]].forEach(function (d) {
        mk(w, { position: d[1] + ' 0.012 ' + d[2], rotation: '-90 180 0', 'ui-panel': { text: d[0], width: 0.3, height: 0.3, fontSize: 120, bold: true, bg: '#ffffff', color: '#1f3b66', opacity: 0.75, radius: 0.15 } });
      });
      [['南方（中午太陽在這邊）', 0, -14, 0], ['北方', 0, 14, 180], ['東方（太陽升起）', -14, 0, 90], ['西方（太陽落下）', 14, 0, -90]].forEach(function (d) {
        mk(w, { position: d[1] + ' 1.6 ' + d[2], rotation: '0 ' + d[3] + ' 0', 'ui-panel': { text: d[0], width: 2.6, height: 0.5, fontSize: 70, bold: true, bg: '#1f3b66', opacity: 0.75 } });
      });
      var sun = mk(w, { position: '0 10 -10' });
      mk(sun, { geometry: 'primitive: sphere; radius: 0.8; segmentsWidth: 20; segmentsHeight: 14', material: 'shader: flat; color: #fff4b8' });
      mk(sun, { geometry: 'primitive: sphere; radius: 1.5; segmentsWidth: 16; segmentsHeight: 10', material: 'shader: flat; color: #ffd36a; transparent: true; opacity: 0.25; depthWrite: false' });
      var shadowYaw = mk(w, { position: '0 0.006 0' });
      var shadow = mk(shadowYaw, { geometry: 'primitive: plane; width: 0.07; height: 1', rotation: '-90 0 0', material: 'shader: flat; color: #16230f; transparent: true; opacity: 0.6' });
      var clock = mk(root, { position: '1.0 1.15 0.2', rotation: '0 -15 0', 'ui-panel': { text: '', width: 0.62, height: 0.17, fontSize: 44, bold: true, bg: '#0d1530' } });
      var reveal = !!o.reveal, current = o.state && SUN_HOUR[o.state] ? o.state : '上午7點';
      function show(name) {
        var d = sunDir(SUN_HOUR[name]), D = 16;
        sun.setAttribute('position', (d.x * D).toFixed(2) + ' ' + (d.y * D).toFixed(2) + ' ' + (d.z * D).toFixed(2));
        var L = Math.min(4.5, POLE_H / Math.tan(d.alt)), hx = -d.x, hz = -d.z, hl = Math.hypot(hx, hz) || 1;
        hx /= hl; hz /= hl;
        shadowYaw.setAttribute('rotation', '0 ' + (Math.atan2(-hx, -hz) * 180 / Math.PI).toFixed(1) + ' 0');
        shadow.setAttribute('geometry', 'height', L.toFixed(2));
        shadow.setAttribute('position', '0 0 ' + (-L / 2).toFixed(2));
        shadow.setAttribute('visible', reveal);
        clock.setAttribute('ui-panel', 'text', name.replace(/(\d+)點/, ' $1 點'));
        var sl = document.getElementById('sunlight'), sky = document.getElementById('sky');
        if (sl) { sl.setAttribute('position', (-d.x * 5).toFixed(2) + ' ' + (d.y * 5).toFixed(2) + ' ' + (-d.z * 5).toFixed(2)); sl.setAttribute('light', 'intensity', (0.25 + 0.8 * Math.sin(d.alt)).toFixed(2)); }
        if (sky) sky.setAttribute('color', d.alt < 0.3 ? '#f2c49a' : d.alt < 0.6 ? '#a9cfe8' : '#86c0ea');
        current = name;
      }
      if (o.interactive && o.controls && o.button) {
        SUN_STATES.forEach(function (name, i) {
          o.button(o.controls, ((i - 2) * 0.42).toFixed(2) + ' 0.75 0', name.replace(/(\d+)點/, '\n$1 點'), { width: 0.38, height: 0.17, fontSize: 30 }, function () { if (inst.onPick) inst.onPick(name); });
        });
      }
      inst.set = function (name) { if (SUN_HOUR[name]) show(name); };
      inst.reveal = function (on) { reveal = on; show(current); };
      show(current);
      return inst;
    }
  };

  window.VRModels = M;
})();
