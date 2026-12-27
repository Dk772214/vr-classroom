/*
 * models.js：學習任務用的 3D 模型（月相、日地月、昆蟲、太陽位置、電路實驗台）。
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
  // 讓一群形狀都可以被光線點到。A-Frame 的光線只檢查有 clickable 的那個實體「自己」的形狀，
  // 不會往下找子實體，所以要把 clickable 加在每個有形狀的子實體上（事件會往上傳給這一群）
  function hitAll(group, on) {
    var list = group.querySelectorAll ? group.querySelectorAll('[geometry]') : [];
    Array.prototype.forEach.call(list, function (e) { if (on) e.classList.add('clickable'); else e.classList.remove('clickable'); });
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

  // ---------- 月相：地球在中間，月亮繞著地球轉，太陽是模型右邊的一盞燈（陽光從右邊照過來） ----------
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
  // 月相小卡的大小：平常小一點放在模型左邊，按「從地球看」放大並往中間靠
  // 小卡在正前方偏左 26 度、1.3 公尺遠：右邊是模型，左邊是說明面板（從 35 度開始），三個都不重疊
  var CARD_S = 0.5, CARD_PLACE = { pos: '-0.57 1.3 -1.17', rot: '0 26 0' };
  function cardBig(card, big) {   // 放大時移到正前方、模型前面
    if (!card) return;
    card.object3D.scale.setScalar(big ? 0.95 : CARD_S);
    card.object3D.position.set(big ? 0.46 : 0, big ? 0.05 : 0, big ? 0.36 : 0);
    card.object3D.rotation.y = big ? -26 * Math.PI / 180 : 0;
  }
  // 模型旁邊的太陽燈：一顆發光的球，加上幾道平行的陽光照向地球（x 是太陽的位置，往 -x 照）
  function sunLamp(root, x, reach) {
    var g = mk(root, { position: x + ' 0 0' });
    mk(g, { geometry: 'primitive: sphere; radius: 0.1; segmentsWidth: 24; segmentsHeight: 16', material: 'shader: flat; color: #fff1b0' });
    mk(g, { geometry: 'primitive: sphere; radius: 0.16; segmentsWidth: 16; segmentsHeight: 10', material: 'shader: flat; color: #ffc94a; transparent: true; opacity: 0.25; depthWrite: false' });
    mk(g, { position: '0 0.21 0', 'ui-panel': { text: '太陽', width: 0.18, height: 0.08, fontSize: 32, bold: true, bg: '#3a2a00', color: '#ffe9a8', opacity: 0.85 } });
    var len = x + reach - 0.14;
    [[-0.17, -0.36], [-0.17, 0], [-0.17, 0.36], [0.17, -0.36], [0.17, 0], [0.17, 0.36]].forEach(function (yz) {
      seg(g, [-0.14, yz[0], yz[1]], [-0.14 - len, yz[0], yz[1]], 0.003, '#ffd36a').setAttribute('material', 'shader: flat; color: #ffd36a; transparent: true; opacity: 0.55');
      mk(g, { geometry: 'primitive: cone; radiusBottom: 0.014; radiusTop: 0; height: 0.035; segmentsRadial: 6', position: (-0.3) + ' ' + yz[0] + ' ' + yz[1], rotation: '0 0 90', material: 'shader: flat; color: #ffd36a' });
    });
    mk(g, { position: '-0.36 0.26 0.36', 'ui-panel': { text: '陽光', width: 0.14, height: 0.06, fontSize: 26, bg: '#3a2a00', color: '#ffe9a8', opacity: 0.75 } });
    return g;
  }
  function nearestPhase(a) { return MOON_STATES[Math.round((((a % 360) + 360) % 360) / 45) % 8]; }
  M.moon = {
    center: { pos: '0.2 1.15 -1.65', scale: 1 },
    side: { pos: '-1.45 1.2 -1.5', scale: 0.7 },   // 不旋轉：太陽光固定從右邊（+X）來
    free: { pos: '0.2 1.15 -1.65', scale: 1 },       // 自由觀察：繞地球中心轉，太陽跟著一起轉
    card: CARD_PLACE,  // 「從地球看」小卡：模型和左邊說明面板中間，不會擋到
    tilt: true, turnsSun: true, presets: true, compact: true, ownSun: true,   // 太陽做成模型旁邊的燈，不放在很遠的地方
    states: MOON_STATES, views: ['從上面看'], say: MOON_SAY,
    build: function (root, o) {
      var R = 0.45, inst = { onPick: null }, angle = 0, auto = null, lastCard = -99;
      mk(root, { 'cv-sphere': 'radius: 0.13; kind: earth' });
      mk(root, { position: '0 0.24 0', 'ui-panel': { text: '地球', width: 0.22, height: 0.08, fontSize: 30, bg: '#0d1530', opacity: 0.7 } });
      mk(root, { geometry: 'primitive: torus; radius: ' + R + '; radiusTubular: 0.004; segmentsTubular: 72; segmentsRadial: 4', rotation: '90 0 0', material: 'shader: flat; color: #6a7aa8; transparent: true; opacity: 0.7' });
      var moon = mk(root, { 'cv-sphere': 'radius: 0.05; kind: moon', position: R + ' 0 0' });
      mk(root, { position: '0 -0.2 0.5', 'ui-panel': { text: '月亮繞地球轉的方向 ↺', width: 0.5, height: 0.07, fontSize: 26, bg: '#0d1530', opacity: 0.6 } });
      sunLamp(root, 0.78, R + 0.08);
      // 觀察者：站在地球上、面向月亮的一個小人，虛線是他看月亮的視線（看到的樣子就是左邊的小卡）
      var obs = mk(root, {}), seeOn = true;
      var man = mk(obs, { position: '0.128 0 0', rotation: '0 0 -90' });   // 小人的頭朝外（朝月亮）
      mk(man, { geometry: 'primitive: cylinder; radius: 0.009; height: 0.042; segmentsRadial: 8', position: '0 0.021 0', material: 'shader: flat; color: #ff8a3d' });
      mk(man, { geometry: 'primitive: sphere; radius: 0.013; segmentsWidth: 10; segmentsHeight: 8', position: '0 0.054 0', material: 'shader: flat; color: #ffd0a8' });
      [-1, 1].forEach(function (sd) { seg(man, [0, 0.034, 0], [0.018 * sd, 0.012, 0], 0.004, '#ff8a3d').setAttribute('material', 'shader: flat; color: #ff8a3d'); });
      for (var dx = 0.2; dx < R - 0.07; dx += 0.034) {
        mk(obs, { geometry: 'primitive: cylinder; radius: 0.0035; height: 0.018; segmentsRadial: 5', position: (dx + 0.009).toFixed(3) + ' 0 0', rotation: '0 0 90', material: 'shader: flat; color: #ffb46b' });
      }
      var obsLabel = mk(root, { 'ui-panel': { text: '觀察者', width: 0.16, height: 0.065, fontSize: 28, bold: true, bg: '#4a2400', color: '#ffd9b8', opacity: 0.85, radius: 0.02, padding: 0.01 } });
      var card = o.side ? mk(o.side, { 'phase-card': { angle: 0, name: '新月', show: !!o.reveal } }) : null;
      if (card) card.object3D.scale.setScalar(CARD_S);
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
        obs.object3D.rotation.y = t;
        obsLabel.object3D.position.set(Math.cos(t) * 0.17, 0.11, -Math.sin(t) * 0.17);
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
          { main: true, label: '◀ 月亮', onPress: function () { step(-1); } },
          { main: true, label: '▶ 自動播放', on: '❚❚ 暫停', onPress: function (btn, set) {
            if (auto) { stopAuto(); set(false); angle = angle % 360; if (o.info) o.info(MOON_SAY[nearestPhase(angle)]); return; }
            set(true); if (o.info) o.info('月亮繞地球轉一圈大約 29.5 天（這裡加快了）。看左邊小卡的月亮怎麼變。');
            auto = everyFrame(root, function (dt) {
              angle += 18 * speeds[sp] * dt; place(angle);
              var d = Math.floor((angle % 360) / 360 * 29.5);
              if (d !== days && o.info) { days = d; o.info('第 ' + (d + 1) + ' 天左右：' + MOON_SAY[nearestPhase(angle)]); }
            });
          } },
          { main: true, label: '月亮 ▶', onPress: function () { step(1); } },
          { label: '速度 1 倍', onPress: function (btn) { sp = (sp + 1) % speeds.length; btn.setAttribute('ui-panel', 'text', '速度 ' + speeds[sp] + ' 倍'); } },
          { row: 2, group: 'view', label: '從上面看', on: '從上面看', start: o.state === '從上面看', onPress: function (btn, set) { if (o.setView) o.setView({ tilt: 85 }); set(true); if (o.info) o.info('從上面看：月亮被照亮的一面一直朝著太陽。'); } },
          { row: 2, group: 'view', label: '從側面看', on: '從側面看', start: o.state !== '從上面看', onPress: function (btn, set) { if (o.setView) o.setView({ tilt: 0 }); set(true); } },
          { row: 2, label: '從地球看', on: '從地球看', onPress: function (btn, set) {
            big = !big; set(big);
            cardBig(card, big);
            if (o.info) o.info(big ? '前面放大的小卡，是地球上的觀察者順著虛線抬頭看到的月亮。再按一次就縮回左邊。' : '');
          } },
          { label: '觀察者', on: '觀察者', start: true, onPress: function (btn, set) {
            seeOn = !seeOn; set(seeOn); obs.setAttribute('visible', seeOn); obsLabel.setAttribute('visible', seeOn);
            if (o.info && seeOn) o.info('橘色小人站在地球上面向月亮的地方，虛線是他看月亮的視線。他看到的樣子就是左邊的小卡。');
          } }
        ];
      }
      var st = MOON_STATES.indexOf(o.state);
      angle = st < 0 ? 0 : st * 45; place(angle);
      if (o.free && o.state === '從上面看' && o.setView) o.setView({ tilt: 85 });
      if (card) card.setAttribute('phase-card', { angle: angle, name: MOON_STATES[st < 0 ? 0 : st] });
      return inst;
    }
  };

  // 被太陽照亮一半的球（日地月模型用）：亮面一定朝向太陽那顆球，跟場景的燈光無關
  AFRAME.registerComponent('sunlit-sphere', {
    schema: { radius: { default: 0.05 }, kind: { default: 'moon' }, night: { default: 0.1 } },
    init: function () {
      var tex = new THREE.CanvasTexture(this.data.kind === 'earth' ? earthCanvas() : moonCanvas());
      this.mat = new THREE.ShaderMaterial({
        uniforms: { map: { value: tex }, sun: { value: new THREE.Vector3() }, night: { value: this.data.night } },
        vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vW;\n' +
          'void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: 'uniform sampler2D map; uniform vec3 sun; uniform float night; varying vec2 vUv; varying vec3 vN; varying vec3 vW;\n' +
          'void main() { float d = dot(normalize(vN), normalize(sun - vW)); float k = mix(night, 1.0, smoothstep(-0.04, 0.08, d)); gl_FragColor = vec4(texture2D(map, vUv).rgb * k, 1.0); }'
      });
      this.mesh = new THREE.Mesh(new THREE.SphereGeometry(this.data.radius, 32, 20), this.mat);
      this.el.setObject3D('mesh', this.mesh);
    },
    tick: function () { if (this.sunObj) this.sunObj.getWorldPosition(this.mat.uniforms.sun.value); },
    remove: function () { this.el.removeObject3D('mesh'); this.mesh.geometry.dispose(); this.mat.uniforms.map.value.dispose(); this.mat.dispose(); }
  });

  // ---------- 日地月：太陽在中間，地球繞太陽公轉、自己自轉，月亮繞地球公轉 ----------
  // 時間比例是真的：地球自轉 1 天、月亮繞地球 27.3 天（月相 29.5 天）、地球繞太陽 365 天。大小和距離沒有照比例。
  var YEAR = 365.25, SIDEREAL = 27.32, SYNODIC = 29.53;
  M.orrery = {
    free: { pos: '0.2 1.1 -1.8', scale: 1 },
    center: { pos: '0.2 1.1 -1.8', scale: 1 },
    card: CARD_PLACE,
    side: { pos: '-1.45 1.2 -1.5', scale: 0.6 },
    tilt: true, presets: true, compact: true, ownSun: true,
    states: MOON_STATES, say: MOON_SAY,
    build: function (root, o) {
      var inst = { onPick: null }, RE = 0.55, RM = 0.17, t = 0, play = null, beamOn = true, big = false, lastCard = -99, lastDay = -1;
      var speeds = [1, 3, 7], sp = 0;
      var sun = mk(root, { geometry: 'primitive: sphere; radius: 0.11; segmentsWidth: 24; segmentsHeight: 16', material: 'shader: flat; color: #fff1b0' });
      mk(root, { geometry: 'primitive: sphere; radius: 0.17; segmentsWidth: 16; segmentsHeight: 10', material: 'shader: flat; color: #ffc94a; transparent: true; opacity: 0.25; depthWrite: false' });
      label(root, '0 0.2 0', '太陽', 0.16);
      mk(root, { geometry: 'primitive: torus; radius: ' + RE + '; radiusTubular: 0.003; segmentsTubular: 96; segmentsRadial: 4', rotation: '90 0 0', material: 'shader: flat; color: #6a7aa8; transparent: true; opacity: 0.6' });
      mk(root, { position: '0 -0.12 ' + (RE + 0.25), 'ui-panel': { text: '地球繞太陽轉一圈：一年', width: 0.5, height: 0.065, fontSize: 24, bg: '#0d1530', opacity: 0.6 } });
      // 陽光：從太陽照向地球的一道光
      var beam = mk(root, {});
      mk(beam, { geometry: 'primitive: plane; width: ' + (RE - 0.2).toFixed(2) + '; height: 0.12', position: ((RE + 0.12) / 2 - 0.02).toFixed(3) + ' 0 0', rotation: '-90 0 0', material: 'shader: flat; color: #ffd36a; transparent: true; opacity: 0.16; side: double; depthWrite: false' });
      [0.3, 0.45].forEach(function (x) {
        mk(beam, { geometry: 'primitive: cone; radiusBottom: 0.025; radiusTop: 0; height: 0.06; segmentsRadial: 8', position: x + ' 0 0', rotation: '0 0 -90', material: 'shader: flat; color: #ffd36a; transparent: true; opacity: 0.6' });
      });
      var beamLabel = label(root, '0 0.07 0', '陽光', 0.13);
      // 地球（自轉軸斜 23.5 度）和繞著它的月亮
      var eg = mk(root, {});
      var tiltEl = mk(eg, { rotation: '0 0 23.5' });
      var spin = mk(tiltEl, {});
      var earth = mk(spin, { 'sunlit-sphere': 'radius: 0.07; kind: earth; night: 0.12' });
      // 臺灣（北緯 25 度）上的小紅點，轉到亮的一面就是白天
      var tw = mk(spin, { position: (0.072 * Math.cos(25 * Math.PI / 180)).toFixed(4) + ' ' + (0.072 * Math.sin(25 * Math.PI / 180)).toFixed(4) + ' 0' });
      mk(tw, { geometry: 'primitive: sphere; radius: 0.009; segmentsWidth: 8; segmentsHeight: 6', material: 'shader: flat; color: #ff4d4d' });
      var twLabel = label(tw, '0.05 0.03 0', '臺灣', 0.11); twLabel.setAttribute('visible', false);
      mk(tiltEl, { geometry: 'primitive: cylinder; radius: 0.002; height: 0.2; segmentsRadial: 6', material: 'shader: flat; color: #cfd8ff' });
      label(eg, '0 0.13 0', '地球', 0.14);
      mk(eg, { geometry: 'primitive: torus; radius: ' + RM + '; radiusTubular: 0.002; segmentsTubular: 64; segmentsRadial: 4', rotation: '90 0 0', material: 'shader: flat; color: #9aa6c8; transparent: true; opacity: 0.6' });
      var mg = mk(eg, {});
      var moonSpin = mk(mg, {});
      var moon = mk(moonSpin, { 'sunlit-sphere': 'radius: 0.03; kind: moon; night: 0.08' });
      // 月亮永遠用同一面（綠點那面）對著地球
      mk(moonSpin, { geometry: 'primitive: sphere; radius: 0.006; segmentsWidth: 6; segmentsHeight: 4', position: '-0.03 0 0', material: 'shader: flat; color: #57e389' });
      label(mg, '0 0.07 0', '月亮', 0.14);
      [earth, moon].forEach(function (e) {
        var c = e.components && e.components['sunlit-sphere'];
        if (c) c.sunObj = sun.object3D; else e.addEventListener('componentinitialized', function () { if (e.components['sunlit-sphere']) e.components['sunlit-sphere'].sunObj = sun.object3D; });
      });
      var card = o.side ? mk(o.side, { 'phase-card': { angle: 0, name: '新月', show: true } }) : null;
      if (card) card.object3D.scale.setScalar(CARD_S);
      var E0 = -Math.PI / 2;   // 一開始地球在靠近學生的那一邊
      var st = MOON_STATES.indexOf(o.state), M0 = E0 + Math.PI + (st < 0 ? 0 : st * 45) * Math.PI / 180;
      function phaseAt(tt) {
        var e = E0 + 2 * Math.PI * tt / YEAR, m = M0 + 2 * Math.PI * tt / SIDEREAL;
        return ((((m - e - Math.PI) * 180 / Math.PI) % 360) + 360) % 360;
      }
      function show(tt) {
        t = tt;
        var e = E0 + 2 * Math.PI * t / YEAR, m = M0 + 2 * Math.PI * t / SIDEREAL;
        eg.object3D.position.set(Math.cos(e) * RE, 0, -Math.sin(e) * RE);
        beam.object3D.rotation.y = e;
        beamLabel.object3D.position.set(Math.cos(e) * 0.4, 0.07, -Math.sin(e) * 0.4);
        mg.object3D.position.set(Math.cos(m) * RM, 0, -Math.sin(m) * RM);
        moonSpin.object3D.rotation.y = m;   // 自轉一圈的時間和繞地球一圈一樣
        spin.object3D.rotation.y = 2 * Math.PI * t;   // 一天自轉一圈
        var a = phaseAt(t);
        if (card && Math.abs(a - lastCard) >= 2) { lastCard = a; card.setAttribute('phase-card', { angle: a, name: nearestPhase(a) }); }
      }
      function describe() {
        var a = phaseAt(t), day = Math.floor(a / 360 * SYNODIC);
        return '月相第 ' + (day + 1) + ' 天左右：' + MOON_SAY[nearestPhase(a)];
      }
      function stopPlay() { if (play) { play(); play = null; } }
      inst.set = function (name) {
        var i = MOON_STATES.indexOf(name); if (i < 0) return;
        stopPlay();
        var want = i * 45, d = ((want - phaseAt(t)) % 360 + 360) % 360, from = t, to = t + d / 360 * SYNODIC;
        animate(Math.max(250, d * 5), function (k) { show(from + (to - from) * k); });
      };
      inst.reveal = function () {};
      inst.labels = function (on) { twLabel.setAttribute('visible', on); };
      if (o.free) {
        var step = function (dd) { stopPlay(); var from = t, to = Math.max(0, t + dd); animate(400, function (k) { show(from + (to - from) * k); }, function () { if (o.info) o.info(describe()); }); };
        inst.tools = [
          { main: true, label: '◀ 一週', onPress: function () { step(-SYNODIC / 4); } },
          { main: true, label: '▶ 播放', on: '❚❚ 暫停', onPress: function (btn, set) {
            if (play) { stopPlay(); set(false); if (o.info) o.info(describe()); return; }
            set(true); if (o.info) o.info('一秒大約是 ' + speeds[sp] + ' 天。地球一天自轉一圈，月亮大約一個月繞地球一圈，地球一年繞太陽一圈。');
            play = everyFrame(root, function (dt) {
              show(t + dt * speeds[sp]);
              var day = Math.floor(phaseAt(t) / 360 * SYNODIC);
              if (day !== lastDay && o.info) { lastDay = day; if (day % 3 === 0) o.info(describe()); }
            });
          } },
          { main: true, label: '一週 ▶', onPress: function () { step(SYNODIC / 4); } },
          { label: '速度 1 天/秒', onPress: function (btn) { sp = (sp + 1) % speeds.length; btn.setAttribute('ui-panel', 'text', '速度 ' + speeds[sp] + ' 天/秒'); } },
          { label: '陽光', on: '陽光', start: true, onPress: function (btn, set) { beamOn = !beamOn; beam.setAttribute('visible', beamOn); beamLabel.setAttribute('visible', beamOn); set(beamOn); } },
          { row: 2, group: 'view', label: '從上面看', on: '從上面看', onPress: function (btn, set) { if (o.setView) o.setView({ tilt: 85 }); set(true); if (o.info) o.info('從上面看：月亮和地球都是朝太陽的那一半亮、另一半暗。'); } },
          { row: 2, group: 'view', label: '斜斜的看', on: '斜斜的看', start: true, onPress: function (btn, set) { if (o.setView) o.setView({ tilt: 35 }); set(true); } },
          { row: 2, label: '從地球看', on: '從地球看', onPress: function (btn, set) {
            big = !big; set(big);
            cardBig(card, big);
            if (o.info) o.info(big ? '前面放大的小卡，是站在地球上抬頭看到的月亮。再按一次就縮回左邊。' : '');
          } }
        ];
        if (o.setView) o.setView({ tilt: 35 });
      }
      show(0);
      if (card) card.setAttribute('phase-card', { angle: phaseAt(0), name: nearestPhase(phaseAt(0)) });
      return inst;
    }
  };

  // ---------- 昆蟲：放大的蜜蜂和螞蟻（工蟻），點一點認識頭、胸、腹、腳、觸角、翅膀 ----------
  var BEE_SAY = {
    '頭': '頭：有一對觸角、一對大大的複眼，還有吃東西用的口器。',
    '胸': '胸：昆蟲的腳和翅膀都長在胸部。',
    '腹': '腹：身體最後面、一節一節的部分，兩側有小孔可以呼吸。',
    '腳': '腳：三對，一共六隻，全部長在胸部。',
    '觸角': '觸角：一對，長在頭上，可以聞味道、感覺四周。',
    '翅膀': '翅膀：蜜蜂有兩對翅膀，也長在胸部。'
  };
  var ANT_SAY = {
    '頭': '螞蟻的頭：有一對觸角、一對小小的複眼，前面還有一對大顎，可以咬東西、搬東西。',
    '胸': '螞蟻的胸：六隻腳都長在胸部。工蟻沒有翅膀，所以胸上看不到翅膀。',
    '腹': '螞蟻的腹：前面有細細的「腰」，後面是圓圓的一大段。',
    '腳': '螞蟻的腳：三對，一共六隻，都長在胸部，又細又長，跑得很快。',
    '觸角': '螞蟻的觸角：一對，中間彎一個角，像手肘一樣，可以聞味道、和同伴溝通。'
  };
  var INSECT_VIEWS = ['蜜蜂', '螞蟻', '比一比'];
  var COMPARE_SAY = '比一比：蜜蜂和螞蟻的身體都分成頭、胸、腹，都有六隻腳、一對觸角，所以都是昆蟲。蜜蜂有兩對翅膀，工蟻沒有翅膀。';
  var ANT_INFO = '這是螞蟻（工蟻）。牠沒有翅膀，但身體一樣分成頭、胸、腹，也有六隻腳和一對觸角，所以也是昆蟲。';
  M.insect = {
    center: { pos: '0 0 -2.35', scale: 1.35 },
    side: { pos: '-1.55 0.62 -1.55', scale: 0.62, rot: '0 40 0' },
    free: { pos: '0 0.85 -2.1', scale: 1.3, offset: '0.13 -0.73 0' },   // 繞身體中心轉
    tilt: true, grab: { scale: 0.15 },   // 學習區可以拿起來（握把鍵、按住扳機或「拿到手上」按鈕）
    states: ['頭', '胸', '腹', '腳', '觸角', '翅膀'], views: INSECT_VIEWS, say: BEE_SAY,
    build: function (root, o) {
      var inst = { onPick: null }, bugs = {}, showAll = false, apart = false, kind = 'bee', picked = null;
      if (o.free) {   // 停在一片葉子上
        mk(root, { geometry: 'primitive: circle; radius: 0.9; segments: 20', rotation: '-90 0 0', scale: '1.4 0.8 1', position: '0 -0.01 0', material: 'color: #5d9c3c; roughness: 0.9; side: double; flatShading: true' });
      }
      // 做一隻昆蟲：parts 是可以點的部位，labels 是名稱牌的位置
      function makeBug(name, say) {
        var b = { g: mk(root, {}), parts: {}, labels: {}, labelEls: {}, say: say, name: name };
        b.body = mk(b.g, { rotation: '0 -12 0' });   // 稍微轉一點，看得到兩邊的腳
        b.part = function (pn, labelPos) {
          var g = mk(b.body, {}); b.parts[pn] = g; b.labels[pn] = labelPos;
          if (o.interactive) {
            g.addEventListener('click', function (ev) { if (ev && ev.stopPropagation) ev.stopPropagation(); if (inst.onPick) inst.onPick(pn, say[pn]); });
            g.addEventListener('mouseenter', function () { glow(b, pn, '#3a3000'); });
            g.addEventListener('mouseleave', function () { glow(b, pn, picked === pn ? '#5a4600' : '#000000'); });
          }
          return g;
        };
        bugs[name] = b;
        return b;
      }
      function glow(b, pn, c) {
        if (!b.parts[pn]) return;
        (b.parts[pn].querySelectorAll ? b.parts[pn].querySelectorAll('[geometry]') : []).forEach(function (e) { e.setAttribute('material', 'emissive', c); });
      }
      function showLabel(b, pn, on) {
        if (!b.labelEls[pn] && on) b.labelEls[pn] = mk(b.parts[pn], { position: b.labels[pn].join(' '), 'ui-panel': { text: pn, width: 0.26, height: 0.11, fontSize: 40, bold: true, bg: '#5a3f00', color: '#fff3c4', border: '#ffd36a' } });
        if (b.labelEls[pn]) b.labelEls[pn].setAttribute('visible', on);
      }
      var Y = 0.56;

      // 蜜蜂
      var bee = makeBug('bee', BEE_SAY);
      var head = bee.part('頭', [-0.72, Y + 0.3, 0]);
      mk(head, { geometry: 'primitive: sphere; radius: 0.17; segmentsWidth: 14; segmentsHeight: 10', position: '-0.64 ' + Y + ' 0', scale: '0.9 1 1', material: 'color: #3b2a1a; roughness: 0.7' });
      [-1, 1].forEach(function (s) {
        mk(head, { geometry: 'primitive: sphere; radius: 0.08; segmentsWidth: 10; segmentsHeight: 8', position: '-0.69 ' + (Y + 0.05) + ' ' + (0.11 * s), scale: '0.7 1.3 0.6', material: 'color: #15130f; roughness: 0.3; metalness: 0.2' });
      });
      mk(head, { geometry: 'primitive: cone; radiusBottom: 0.03; radiusTop: 0.005; height: 0.1; segmentsRadial: 6', position: '-0.78 ' + (Y - 0.12) + ' 0', rotation: '0 0 150', material: 'color: #2a1d10' });
      var ant = bee.part('觸角', [-0.95, Y + 0.48, 0]);
      [-1, 1].forEach(function (s) {
        var a0 = [-0.72, Y + 0.12, 0.05 * s], a1 = [-0.86, Y + 0.32, 0.12 * s], a2 = [-1.02, Y + 0.38, 0.2 * s];
        seg(ant, a0, a1, 0.012, '#2a1d10'); seg(ant, a1, a2, 0.01, '#2a1d10');
        mk(ant, { geometry: 'primitive: sphere; radius: 0.018; segmentsWidth: 6; segmentsHeight: 4', position: a2.join(' '), material: 'color: #2a1d10' });
      });
      var thorax = bee.part('胸', [-0.28, Y + 0.38, 0]);
      mk(thorax, { geometry: 'primitive: sphere; radius: 0.21; segmentsWidth: 14; segmentsHeight: 10', position: '-0.28 ' + Y + ' 0', scale: '1.15 1 1', material: 'color: #8a5a2b; roughness: 1' });
      var abd = bee.part('腹', [0.4, Y + 0.38, 0]);
      mk(abd, { geometry: 'primitive: sphere; radius: 1; segmentsWidth: 16; segmentsHeight: 10', position: '0.33 ' + (Y - 0.03) + ' 0', scale: '0.42 0.27 0.27', material: 'color: #f0b429; roughness: 0.8' });
      [0.18, 0.32, 0.46].forEach(function (x) {
        var dx = x - 0.33, rr = 0.272 * Math.sqrt(Math.max(0.05, 1 - (dx / 0.42) * (dx / 0.42)));
        mk(abd, { geometry: 'primitive: torus; radius: ' + rr.toFixed(3) + '; radiusTubular: 0.03; segmentsTubular: 20; segmentsRadial: 5', position: x + ' ' + (Y - 0.03) + ' 0', rotation: '0 90 0', material: 'color: #2a1d10; roughness: 0.9' });
      });
      mk(abd, { geometry: 'primitive: cone; radiusBottom: 0.035; radiusTop: 0.003; height: 0.1; segmentsRadial: 6', position: '0.78 ' + (Y - 0.03) + ' 0', rotation: '0 0 -90', material: 'color: #2a1d10' });
      var legs = bee.part('腳', [-0.1, 0.15, 0.62]);
      [[-0.38, -0.16], [-0.28, 0], [-0.18, 0.18]].forEach(function (L) {
        [-1, 1].forEach(function (s) {
          var hip = [L[0], Y - 0.12, 0.1 * s], knee = [L[0] + L[1] * 0.6, Y + 0.02, 0.36 * s], foot = [L[0] + L[1], 0.01, 0.52 * s];
          seg(legs, hip, knee, 0.022, '#3b2a1a'); seg(legs, knee, foot, 0.017, '#3b2a1a');
        });
      });
      var wings = bee.part('翅膀', [-0.05, Y + 0.62, 0]);
      [-1, 1].forEach(function (s) {
        mk(wings, { geometry: 'primitive: circle; radius: 0.3; segments: 16', position: '0.02 ' + (Y + 0.3) + ' ' + (0.2 * s), rotation: (s * 62) + ' ' + (s * 8) + ' 0', scale: '1.25 0.42 1', material: 'color: #dfefff; transparent: true; opacity: 0.45; side: double; roughness: 0.2' });
        mk(wings, { geometry: 'primitive: circle; radius: 0.2; segments: 14', position: '0.12 ' + (Y + 0.24) + ' ' + (0.17 * s), rotation: (s * 55) + ' ' + (s * -10) + ' 0', scale: '1.2 0.4 1', material: 'color: #dfefff; transparent: true; opacity: 0.4; side: double; roughness: 0.2' });
      });
      bee.move = function (k) { head.object3D.position.x = -0.3 * k; ant.object3D.position.x = -0.3 * k; abd.object3D.position.x = 0.3 * k; };

      // 螞蟻（工蟻）：只在學習區出現。大大的頭、細長的胸、細腰、圓圓的腹，沒有翅膀
      if (o.free) {
        var ANT_C = '#3a1d12', ANT_D = '#22110a', AY = 0.4;
        var mt = makeBug('ant', ANT_SAY);
        var ah = mt.part('頭', [-0.66, AY + 0.3, 0]);
        mk(ah, { geometry: 'primitive: sphere; radius: 0.15; segmentsWidth: 14; segmentsHeight: 10', position: '-0.62 ' + AY + ' 0', scale: '1 0.9 0.95', material: 'color: ' + ANT_C + '; roughness: 0.45; metalness: 0.1' });
        [-1, 1].forEach(function (s) {
          mk(ah, { geometry: 'primitive: sphere; radius: 0.04; segmentsWidth: 8; segmentsHeight: 6', position: '-0.68 ' + (AY + 0.04) + ' ' + (0.12 * s), material: 'color: #0d0705; roughness: 0.2; metalness: 0.3' });
          // 大顎：一對往前彎的小鉗子
          seg(ah, [-0.74, AY - 0.06, 0.05 * s], [-0.86, AY - 0.08, 0.06 * s], 0.016, ANT_D);
          seg(ah, [-0.86, AY - 0.08, 0.06 * s], [-0.9, AY - 0.08, 0.01 * s], 0.013, ANT_D);
        });
        var aa = mt.part('觸角', [-0.95, AY + 0.42, 0]);
        [-1, 1].forEach(function (s) {
          // 螞蟻的觸角像手肘一樣彎一個角
          var b0 = [-0.7, AY + 0.1, 0.05 * s], b1 = [-0.76, AY + 0.34, 0.14 * s], b2 = [-0.98, AY + 0.3, 0.24 * s];
          seg(aa, b0, b1, 0.011, ANT_D); seg(aa, b1, b2, 0.01, ANT_D);
          mk(aa, { geometry: 'primitive: sphere; radius: 0.016; segmentsWidth: 6; segmentsHeight: 4', position: b2.join(' '), material: 'color: ' + ANT_D });
        });
        var at = mt.part('胸', [-0.26, AY + 0.3, 0]);
        mk(at, { geometry: 'primitive: sphere; radius: 1; segmentsWidth: 14; segmentsHeight: 10', position: '-0.3 ' + (AY + 0.02) + ' 0', scale: '0.2 0.1 0.09', material: 'color: ' + ANT_C + '; roughness: 0.5' });
        mk(at, { geometry: 'primitive: sphere; radius: 1; segmentsWidth: 12; segmentsHeight: 8', position: '-0.14 ' + (AY + 0.04) + ' 0', scale: '0.1 0.08 0.075', material: 'color: ' + ANT_C + '; roughness: 0.5' });
        var ab = mt.part('腹', [0.3, AY + 0.36, 0]);
        // 細腰（一個小小的節）和圓圓的一大段
        mk(ab, { geometry: 'primitive: sphere; radius: 0.045; segmentsWidth: 10; segmentsHeight: 8', position: '-0.01 ' + (AY + 0.06) + ' 0', scale: '0.8 1.2 0.8', material: 'color: ' + ANT_C + '; roughness: 0.5' });
        mk(ab, { geometry: 'primitive: sphere; radius: 1; segmentsWidth: 16; segmentsHeight: 10', position: '0.26 ' + (AY + 0.06) + ' 0', scale: '0.24 0.19 0.18', material: 'color: ' + ANT_D + '; roughness: 0.35; metalness: 0.15' });
        [0.16, 0.27, 0.37].forEach(function (x) {
          var dx = x - 0.26, rr = 0.185 * Math.sqrt(Math.max(0.05, 1 - (dx / 0.24) * (dx / 0.24)));
          mk(ab, { geometry: 'primitive: torus; radius: ' + rr.toFixed(3) + '; radiusTubular: 0.008; segmentsTubular: 20; segmentsRadial: 4', position: x + ' ' + (AY + 0.06) + ' 0', rotation: '0 90 0', material: 'color: #5a3322; roughness: 0.6' });
        });
        var al = mt.part('腳', [-0.2, 0.12, 0.7]);
        [[-0.36, -0.28], [-0.26, 0.02], [-0.16, 0.32]].forEach(function (L) {
          [-1, 1].forEach(function (s) {
            var hip = [L[0], AY - 0.06, 0.06 * s], knee = [L[0] + L[1] * 0.45, AY + 0.14, 0.38 * s], foot = [L[0] + L[1], 0.01, 0.62 * s];
            seg(al, hip, knee, 0.014, ANT_C); seg(al, knee, foot, 0.011, ANT_C);
          });
        });
        mt.move = function (k) { ah.object3D.position.x = -0.3 * k; aa.object3D.position.x = -0.3 * k; ab.object3D.position.x = 0.3 * k; };
        // 比一比的時候，頭上的名牌
        bee.tag = mk(bee.g, { position: '-0.1 1.35 0', visible: false, 'ui-panel': { text: '蜜蜂：有翅膀', width: 0.9, height: 0.2, fontSize: 64, bold: true, bg: '#3a2a00', color: '#ffe9a8', border: '#ffd36a' } });
        mt.tag = mk(mt.g, { position: '-0.1 1.35 0', visible: false, 'ui-panel': { text: '螞蟻：沒有翅膀', width: 0.9, height: 0.2, fontSize: 64, bold: true, bg: '#2a1410', color: '#ffd9c8', border: '#ff9f80' } });
      }

      function arrange(k) {   // 換成蜜蜂、螞蟻或兩隻一起
        kind = k;
        var both = k === 'both';
        Object.keys(bugs).forEach(function (n) {
          var b = bugs[n], on = both || n === k;
          b.g.setAttribute('visible', on);
          b.g.object3D.position.set(both ? (n === 'bee' ? -0.68 : 0.7) : 0, 0, both ? 0.05 : 0);
          b.g.object3D.scale.setScalar(both ? 0.55 : 1);
          if (b.tag) b.tag.setAttribute('visible', both);
          Object.keys(b.parts).forEach(function (pn) { hitAll(b.parts[pn], on && o.interactive); });
        });
      }
      function forEachBug(fn) { Object.keys(bugs).forEach(function (n) { fn(bugs[n]); }); }
      if (o.interactive) forEachBug(function (b) { Object.keys(b.parts).forEach(function (pn) { hitAll(b.parts[pn], true); }); });
      var reveal = !!o.reveal;
      inst.set = function (pn) {
        picked = pn;
        forEachBug(function (b) {
          Object.keys(b.parts).forEach(function (n) { if (n !== pn) { glow(b, n, '#000000'); if (!showAll) showLabel(b, n, false); } });
          if (b.parts[pn]) { glow(b, pn, '#5a4600'); if (reveal) showLabel(b, pn, true); }
        });
      };
      inst.reveal = function (on) { reveal = on; };
      inst.labels = function (on) { showAll = on; forEachBug(function (b) { Object.keys(b.parts).forEach(function (n) { showLabel(b, n, on || picked === n); }); }); };
      if (o.free) {
        // 拆開：頭往前、腹往後，看清楚身體分三部分，腳和翅膀跟著胸部
        var moveOut = function (on) {
          var from = apart ? 1 : 0, to = on ? 1 : 0; apart = on;
          animate(500, function (e) { var k = from + (to - from) * e; forEachBug(function (b) { b.move(k); }); });
        };
        var pick = function (k, text) { return function (btn, set) { arrange(k); set(true); if (o.info) o.info(text); }; };
        var start = o.state === '螞蟻' ? 'ant' : o.state === '比一比' ? 'both' : 'bee';
        inst.tools = [
          { row: 2, group: 'bug', label: '蜜蜂', on: '蜜蜂', start: start === 'bee', onPress: pick('bee', '這是蜜蜂。牠有兩對翅膀，長在胸部。') },
          { row: 2, group: 'bug', label: '螞蟻', on: '螞蟻', start: start === 'ant', onPress: pick('ant', ANT_INFO) },
          { row: 2, group: 'bug', label: '比一比', on: '比一比', start: start === 'both', onPress: pick('both', COMPARE_SAY) },
          { label: '拆開身體', on: '合起來', onPress: function (btn, set) {
            moveOut(!apart); set(apart);
            if (o.info) o.info(apart ? '昆蟲的身體分成頭、胸、腹三部分。看看腳' + (kind === 'ant' ? '' : '和翅膀') + '都跟著哪一部分？' : '');
          } }
        ];
        arrange(start);
        if (o.info && start !== 'bee') o.info(start === 'ant' ? ANT_INFO : COMPARE_SAY);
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
    compact: true,   // 學習區：平常只留幾個按鈕，其他收在「更多」裡
    states: SUN_STATES, views: SEASON_NAMES, say: SUN_SAY, seasons: SEASON_NAMES,
    build: function (root, o) {
      var inst = { onPick: null }, hour = 7, play = null, showShadow = !!o.reveal, showPath = !!o.free, showAll = false, yaw = 0;
      var season = SEASONS[o.season] ? o.season : SEASONS[o.state] ? o.state : '春分';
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
          { main: true, label: '◀ 1 小時', onPress: function () { step(-1); } },
          { main: true, label: '播放一天', on: '暫停', onPress: function (btn, set) {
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
          { main: true, label: '1 小時 ▶', onPress: function () { step(1); } },
          { main: true, label: '季節：' + season, onPress: function (btn) {   // 一直按會依序換春分、夏至、秋分、冬至
            stopPlay(); inst.season(SEASON_NAMES[(SEASON_NAMES.indexOf(season) + 1) % 4]);
            btn.setAttribute('ui-panel', 'text', '季節：' + season); if (o.info) o.info(seasonText(season));
          } },
          { label: '影子', on: '影子', start: showShadow, onPress: function (btn, set) { showShadow = !showShadow; set(showShadow); show(hour); } },
          { label: '路線', on: '路線', start: showPath, onPress: function (btn, set) { showPath = !showPath; set(showPath); showPaths(); } }
        ];
        inst.tools.push({ label: '四季路線', on: '四季路線', onPress: function (btn, set) {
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

  // ---------- 電路實驗台：自由拼裝電池、燈泡、開關、導線，看串聯和並聯 ----------
  // 板子上有 4×3 個接點，零件放在相鄰兩個接點之間。用節點電壓法算每個燈泡的亮度。
  var CIRCUIT_STATES = ['空白', '串聯', '並聯', '電池串聯', '電池並聯'];
  var CIRCUIT_SAY = {
    '空白': '板子清空了。把電池、燈泡、開關用導線接成一圈試試看。',
    '串聯': '燈泡串聯：兩個燈泡接在同一條路上。',
    '並聯': '燈泡並聯：兩個燈泡各有一條路。',
    '電池串聯': '電池串聯：兩個電池頭尾相接。',
    '電池並聯': '電池並聯：兩個電池正極接正極、負極接負極。'
  };
  var GX = [-0.45, -0.15, 0.15, 0.45], GY = [0.25, 0, -0.25], E_BAT = 1.5, R_BAT = 0.05, R_BULB = 1, G_WIRE = 1000;
  var V_REF = E_BAT * R_BULB / (R_BULB + R_BAT);   // 一個電池接一個燈泡時燈泡的電壓（正常亮度）
  var KIND_LABEL = { battery: '電池', bulb: '燈泡', sw: '開關', wire: '導線' };
  function circuitSlots() {
    var list = [];
    for (var r = 0; r < 3; r++) for (var c = 0; c < 3; c++) list.push({ id: 'h' + r + c, a: r * 4 + c, b: r * 4 + c + 1, x: (GX[c] + GX[c + 1]) / 2, y: GY[r], v: false, len: 0.3 });
    for (var r2 = 0; r2 < 2; r2++) for (var c2 = 0; c2 < 4; c2++) list.push({ id: 'v' + r2 + c2, a: r2 * 4 + c2, b: (r2 + 1) * 4 + c2, x: GX[c2], y: (GY[r2] + GY[r2 + 1]) / 2, v: true, len: 0.25 });
    return list;
  }
  var CIRCUIT_PRESETS = {
    '空白': {},
    '串聯': { h00: 'battery', h01: 'sw', h02: 'bulb', v03: 'wire', h12: 'bulb', h11: 'wire', h10: 'wire', v00: 'wire' },
    '並聯': { h00: 'battery', h01: 'sw', h02: 'wire', v02: 'bulb', v03: 'bulb', h10: 'wire', h11: 'wire', h12: 'wire', v00: 'wire' },
    '電池串聯': { h00: 'battery', h01: 'battery', h02: 'sw', v03: 'bulb', h12: 'wire', h11: 'wire', h10: 'wire', v00: 'wire' },
    '電池並聯': { h00: 'battery', h10: 'battery', v00: 'wire', v01: 'wire', h01: 'sw', v02: 'bulb', v10: 'wire', h20: 'wire', h21: 'wire', v12: 'wire' }
  };
  // 解電路：電池用「電流源＋內電阻」表示，每個接點加一點點漏電讓方程式一定解得出來
  function solveCircuit(slots, parts) {
    var n = 12, G = [], I = [], i, j;
    for (i = 0; i < n; i++) { G.push(new Array(n).fill(0)); G[i][i] = 1e-9; I.push(0); }
    function cond(a, b, g) { G[a][a] += g; G[b][b] += g; G[a][b] -= g; G[b][a] -= g; }
    slots.forEach(function (s) {
      var p = parts[s.id]; if (!p) return;
      if (p.kind === 'wire' || (p.kind === 'sw' && p.closed)) cond(s.a, s.b, G_WIRE);
      else if (p.kind === 'bulb') cond(s.a, s.b, 1 / R_BULB);
      else if (p.kind === 'battery') {
        var pos = p.flip ? s.a : s.b, neg = p.flip ? s.b : s.a;
        cond(pos, neg, 1 / R_BAT); I[pos] += E_BAT / R_BAT; I[neg] -= E_BAT / R_BAT;
      }
    });
    for (i = 0; i < n; i++) {   // 高斯消去法
      var mx = i; for (j = i + 1; j < n; j++) if (Math.abs(G[j][i]) > Math.abs(G[mx][i])) mx = j;
      var t = G[i]; G[i] = G[mx]; G[mx] = t; var u = I[i]; I[i] = I[mx]; I[mx] = u;
      for (j = i + 1; j < n; j++) {
        var f = G[j][i] / G[i][i]; if (!f) continue;
        for (var k = i; k < n; k++) G[j][k] -= f * G[i][k];
        I[j] -= f * I[i];
      }
    }
    var V = new Array(n).fill(0);
    for (i = n - 1; i >= 0; i--) { var sum = I[i]; for (j = i + 1; j < n; j++) sum -= G[i][j] * V[j]; V[i] = sum / G[i][i]; }
    var out = {};
    slots.forEach(function (s) {
      var p = parts[s.id]; if (!p) return;
      var cur = 0, volt = V[s.a] - V[s.b];   // cur > 0：電流從 a 流到 b
      if (p.kind === 'wire' || (p.kind === 'sw' && p.closed)) cur = volt * G_WIRE;
      else if (p.kind === 'bulb') cur = volt / R_BULB;
      else if (p.kind === 'battery') {
        var pos = p.flip ? s.a : s.b, neg = p.flip ? s.b : s.a, inside = (E_BAT - (V[pos] - V[neg])) / R_BAT;   // 電池裡面：負極流到正極
        cur = p.flip ? -inside : inside;
      }
      out[s.id] = { cur: cur, volt: Math.abs(volt) };
    });
    return out;
  }
  M.circuit = {
    free: { pos: '0 1.25 -1.55', scale: 1 },
    center: { pos: '0 1.25 -1.55', scale: 1 },
    side: { pos: '-1.45 1.25 -1.55', scale: 0.6, rot: '0 35 0' },
    states: CIRCUIT_STATES, say: CIRCUIT_SAY,
    build: function (root, o) {
      var inst = { onPick: null }, slots = circuitSlots(), parts = {}, flow = !!o.free, labelsOn = false, lastResult = {};
      var board = mk(root, { rotation: '-12 0 0' });
      mk(board, { geometry: 'primitive: plane; width: 1.18; height: 0.78', position: '0 0 -0.012', material: 'color: #e9e2cf; roughness: 0.9; src: url(images/tex/wood-floor.jpg); repeat: 1 1' });
      mk(board, { geometry: 'primitive: plane; width: 1.1; height: 0.7', position: '0 0 -0.008', material: 'color: #2f4f3a; roughness: 0.9' });
      var nodes = [];
      for (var r = 0; r < 3; r++) for (var c = 0; c < 4; c++) {
        nodes.push(mk(board, { geometry: 'primitive: cylinder; radius: 0.018; height: 0.012; segmentsRadial: 12', rotation: '90 0 0', position: GX[c] + ' ' + GY[r] + ' 0', material: 'color: #d8b34a; metalness: 0.6; roughness: 0.4' }));
      }
      // 空格的提示線（淡淡的）
      slots.forEach(function (s) {
        s.hint = mk(board, { geometry: 'primitive: plane; width: ' + (s.v ? 0.006 : s.len - 0.06) + '; height: ' + (s.v ? s.len - 0.06 : 0.006), position: s.x + ' ' + s.y + ' -0.004', material: 'shader: flat; color: #6f9a7c; transparent: true; opacity: 0.5' });
      });
      var warn = mk(board, { position: '0 0.43 0.01', visible: false, 'ui-panel': { text: '⚠ 短路！', width: 0.5, height: 0.08, fontSize: 40, bold: true, bg: '#b3261e' } });

      // ---- 零件的樣子（都畫在長度 L 的水平方向，直的再轉 -90 度） ----
      function lead(g, L, inner) {
        [-1, 1].forEach(function (sd) {
          var len = L / 2 - inner;
          mk(g, { geometry: 'primitive: box; width: ' + len.toFixed(3) + '; height: 0.01; depth: 0.01', position: (sd * (inner + len / 2)).toFixed(3) + ' 0 0.012', material: 'color: #c87533; metalness: 0.5; roughness: 0.4' });
        });
      }
      function drawPart(g, kind, L, p) {
        if (kind === 'wire') {
          mk(g, { geometry: 'primitive: box; width: ' + (L - 0.02).toFixed(3) + '; height: 0.012; depth: 0.012', position: '0 0 0.012', material: 'color: #c87533; metalness: 0.5; roughness: 0.4' });
        } else if (kind === 'battery') {
          lead(g, L, 0.08);
          mk(g, { geometry: 'primitive: cylinder; radius: 0.034; height: 0.14; segmentsRadial: 16', rotation: '0 0 90', position: '0 0 0.035', material: 'color: #2d6cdf; roughness: 0.5' });
          mk(g, { geometry: 'primitive: cylinder; radius: 0.035; height: 0.03; segmentsRadial: 16', rotation: '0 0 90', position: '0.055 0 0.035', material: 'color: #c0392b; roughness: 0.5' });
          mk(g, { geometry: 'primitive: cylinder; radius: 0.012; height: 0.012; segmentsRadial: 10', rotation: '0 0 90', position: '0.076 0 0.035', material: 'color: #c9ccd3; metalness: 0.7' });
          mk(g, { position: '0.055 0 0.072', 'ui-panel': { text: '+', width: 0.04, height: 0.04, fontSize: 34, bold: true, bg: '#c0392b', opacity: 0, padding: 0 } });
          mk(g, { position: '-0.05 0 0.072', 'ui-panel': { text: '−', width: 0.04, height: 0.04, fontSize: 34, bold: true, bg: '#2d6cdf', opacity: 0, padding: 0 } });
        } else if (kind === 'bulb') {
          lead(g, L, 0.035);
          mk(g, { geometry: 'primitive: cylinder; radius: 0.022; height: 0.03; segmentsRadial: 12', rotation: '90 0 0', position: '0 0 0.02', material: 'color: #9aa1ab; metalness: 0.6' });
          p.glass = mk(g, { geometry: 'primitive: sphere; radius: 0.042; segmentsWidth: 16; segmentsHeight: 12', position: '0 0 0.06', material: 'shader: flat; color: #6b7080; transparent: true; opacity: 0.9' });
          p.halo = mk(g, { geometry: 'primitive: circle; radius: 0.1; segments: 20', position: '0 0 0.058', visible: false, material: 'shader: flat; color: #ffe27a; transparent: true; opacity: 0.4; depthWrite: false' });
          // 更亮的時候外面再多一圈光，還有往外射的光芒
          p.halo2 = mk(g, { geometry: 'primitive: ring; radiusInner: 0.1; radiusOuter: 0.16; segmentsTheta: 24', position: '0 0 0.057', visible: false, material: 'shader: flat; color: #fff3b0; transparent: true; opacity: 0.3; depthWrite: false' });
          p.rays = mk(g, { position: '0 0 0.059', visible: false });
          for (var ri = 0; ri < 8; ri++) mk(p.rays, { geometry: 'primitive: plane; width: 0.008; height: 0.07', position: (Math.cos(ri * Math.PI / 4) * 0.13).toFixed(3) + ' ' + (Math.sin(ri * Math.PI / 4) * 0.13).toFixed(3) + ' 0', rotation: '0 0 ' + (ri * 45 - 90), material: 'shader: flat; color: #fff7cc; transparent: true; opacity: 0.8; depthWrite: false' });
        } else if (kind === 'sw') {
          lead(g, L, 0.055);
          mk(g, { geometry: 'primitive: box; width: 0.13; height: 0.05; depth: 0.012', position: '0 0 0.008', material: 'color: #3a3f4a' });
          [-0.05, 0.05].forEach(function (x) { mk(g, { geometry: 'primitive: cylinder; radius: 0.01; height: 0.025; segmentsRadial: 8', rotation: '90 0 0', position: x + ' 0 0.024', material: 'color: #d8b34a; metalness: 0.6' }); });
          p.leverPivot = mk(g, { position: '-0.05 0 0.036' });
          mk(p.leverPivot, { geometry: 'primitive: box; width: 0.11; height: 0.012; depth: 0.012', position: '0.055 0 0', material: 'color: #c9ccd3; metalness: 0.6; roughness: 0.3' });
          mk(p.leverPivot, { geometry: 'primitive: box; width: 0.02; height: 0.03; depth: 0.02', position: '0.1 0 0.01', material: 'color: #d33' });
        }
      }
      function setLever(p) { if (p.leverPivot) p.leverPivot.setAttribute('rotation', '0 ' + (p.closed ? 0 : -35) + ' 0'); }

      // ---- 托盤（右邊）：拖出新的零件 ----
      // 三種放法：1. 按住扳機拖到兩個接點中間  2. 按住握把鍵拖  3. 點一下托盤的零件（變黃），再點板子上的位置
      var trayKinds = ['battery', 'bulb', 'sw', 'wire', 'del'], trayBg = {}, sel = null;
      var tray = mk(board, { position: '0.78 0 0' });
      mk(tray, { geometry: 'primitive: plane; width: 0.34; height: 0.8', position: '0 0 -0.012', material: 'color: #3a3a46; roughness: 0.9' });
      mk(tray, { position: '0 0.365 0.01', 'ui-panel': { text: '零件', width: 0.3, height: 0.05, fontSize: 28, bold: true, bg: '#3a3a46', opacity: 0 } });
      trayKinds.forEach(function (kind, k) {
        var y = 0.265 - k * 0.135;
        var g = mk(tray, { position: '0 ' + y.toFixed(3) + ' 0' });
        // 前面這塊半透明的板子就是光線點的地方（clickable 要放在有形狀的實體上）
        trayBg[kind] = mk(g, { geometry: 'primitive: plane; width: 0.31; height: 0.122', position: '0 0 0.075', class: o.interactive ? 'clickable' : '', material: 'shader: flat; color: #4a4a58; transparent: true; opacity: 0.12; depthWrite: false' });
        mk(g, { geometry: 'primitive: plane; width: 0.31; height: 0.122', position: '0 0 0.001', material: 'shader: flat; color: #4a4a58' });
        if (kind === 'del') {
          [45, -45].forEach(function (a) { mk(g, { geometry: 'primitive: box; width: 0.07; height: 0.012; depth: 0.01', position: '-0.07 0.012 0.012', rotation: '0 0 ' + a, material: 'shader: flat; color: #ff6b6b' }); });
          mk(g, { position: '0.035 0.012 0.02', 'ui-panel': { text: '拿掉', width: 0.13, height: 0.05, fontSize: 30, bold: true, bg: '#4a4a58', color: '#ffd0d0', opacity: 0, padding: 0 } });
        } else {
          var icon = mk(g, { position: '0 0.014 0', scale: '0.72 0.72 0.72' }); drawPart(icon, kind, 0.26, { closed: true });
          mk(g, { position: '0 -0.045 0.02', 'ui-panel': { text: KIND_LABEL[kind], width: 0.14, height: 0.036, fontSize: 26, bg: '#4a4a58', opacity: 0, padding: 0 } });
        }
        if (o.interactive) {
          g.__cdrag = { kind: kind, from: null };
          g.addEventListener('mousedown', function (evt) { startDrag(evt, { kind: kind, from: null }); });
        }
      });
      function choose(kind) {   // 點托盤：選這個零件（再點一次取消）
        sel = sel === kind ? null : kind;
        Object.keys(trayBg).forEach(function (k) { trayBg[k].setAttribute('material', { color: k === sel ? '#ffcf4a' : '#4a4a58', opacity: k === sel ? 0.45 : 0.12 }); });
        if (!sel) update('取消選擇。也可以直接按住扳機把零件拖到板子上。');
        else if (sel === 'del') update('選了「拿掉」：點板子上的零件就會拿掉。再點一次「拿掉」取消。');
        else update('選了' + KIND_LABEL[sel] + '：點板子上兩個接點中間，就會放上去。可以連續放，再點一次托盤取消。');
      }
      // 每個空位一塊看不見的板子，點了就把選好的零件放上去
      if (o.interactive) slots.forEach(function (sl) {
        var hitEl = mk(board, { class: 'clickable', geometry: 'primitive: plane; width: ' + (sl.v ? 0.12 : sl.len - 0.04) + '; height: ' + (sl.v ? sl.len - 0.04 : 0.12), position: sl.x + ' ' + sl.y + ' 0.004', material: 'shader: flat; transparent: true; opacity: 0.01; depthWrite: false' });
        hitEl.addEventListener('mouseenter', function () { if (sel && sel !== 'del' && !parts[sl.id]) sl.hint.setAttribute('material', 'color', '#ffe066'); });
        hitEl.addEventListener('mouseleave', function () { sl.hint.setAttribute('material', 'color', '#6f9a7c'); });
        hitEl.addEventListener('click', function () {
          if (drag || parts[sl.id]) return;
          if (!sel || sel === 'del') { update('先點右邊托盤的零件（會變黃），再點這裡；或按住扳機把零件拖過來。'); return; }
          place(sl.id, sel); update('');
        });
      });

      // ---- 放零件、拿掉零件 ----
      function place(slotId, kind, extra) {
        var s = slots.filter(function (x) { return x.id === slotId; })[0]; if (!s) return;
        remove(slotId);
        var p = { kind: kind, flip: !!(extra && extra.flip), closed: extra && extra.closed !== undefined ? extra.closed : true };
        p.el = mk(board, { position: s.x + ' ' + s.y + ' 0', rotation: '0 0 ' + (s.v ? -90 : 0) });
        p.body = mk(p.el, { rotation: '0 0 ' + (p.flip ? 180 : 0) });
        // 看不見的盒子：光線點的地方（比零件大一點，比較好點）
        mk(p.el, { geometry: 'primitive: box; width: ' + (s.len - 0.04) + '; height: 0.1; depth: 0.12', position: '0 0 0.05', class: o.interactive ? 'clickable' : '', material: 'shader: flat; transparent: true; opacity: 0.01; depthWrite: false' });
        drawPart(p.body, kind, s.len, p); setLever(p);
        p.label = mk(p.el, { position: '0 ' + (s.v ? '0' : '0.07') + ' 0.09', rotation: '0 0 ' + (s.v ? 90 : 0), visible: labelsOn, 'ui-panel': { text: KIND_LABEL[kind], width: 0.12, height: 0.045, fontSize: 28, bg: '#0d1530', opacity: 0.8, padding: 0.005 } });
        s.hint.setAttribute('visible', false);
        if (o.interactive) {
          p.el.__cdrag = { kind: kind, from: slotId };
          p.el.addEventListener('mousedown', function (evt) { startDrag(evt, { kind: kind, from: slotId }); });
        }
        parts[slotId] = p;
      }
      function remove(slotId) {
        var p = parts[slotId]; if (!p) return;
        if (p.el.parentNode) p.el.parentNode.removeChild(p.el);
        delete parts[slotId];
        slots.forEach(function (s) { if (s.id === slotId) s.hint.setAttribute('visible', true); });
      }
      function load(name) {
        Object.keys(parts).forEach(remove);
        var pre = CIRCUIT_PRESETS[name] || {};
        Object.keys(pre).forEach(function (id) { place(id, pre[id]); });
        update(CIRCUIT_SAY[name] || '');
      }

      // ---- 拖曳：指著零件按住扳機，移到兩個接點之間放開 ----
      var drag = null, cam = document.getElementById('camera');
      var plane = THREE.Plane ? new THREE.Plane() : null, nrm = THREE.Vector3 ? new THREE.Vector3() : null, pt = THREE.Vector3 ? new THREE.Vector3() : null, hit = THREE.Vector3 ? new THREE.Vector3() : null, q = THREE.Quaternion ? new THREE.Quaternion() : null;
      function startDrag(evt, info, upEvent) {
        if (drag) return;
        var cursorEl = evt.detail && evt.detail.cursorEl;
        if (info.kind === 'del') { if (cursorEl && !upEvent) choose('del'); return; }
        if (!cursorEl || !cursorEl.components || !cursorEl.components.raycaster) return;
        var ghost = mk(board, { position: '0 0 0.08', scale: '1.1 1.1 1.1' });
        var gp = { closed: true };
        var from = info.from && parts[info.from];
        if (from) { gp.flip = from.flip; gp.closed = from.closed; from.el.setAttribute('visible', false); }
        drawPart(mk(ghost, { rotation: '0 0 ' + (gp.flip ? 180 : 0) }), info.kind, 0.28, gp);
        if (cam) cam.setAttribute('look-controls', 'enabled', false);
        drag = { info: info, ghost: ghost, cursorEl: cursorEl, t0: performance.now(), moved: 0, gp: gp, start: null };
        drag.stop = everyFrame(root, follow);
        // 放開：滑鼠或扳機放開（有些手把只送 triggerup），用握把鍵拿的就等握把鍵放開
        drag.ups = upEvent ? [upEvent, 'buttonup'] : ['mouseup', 'triggerup'];
        drag.ups.forEach(function (n) { cursorEl.addEventListener(n, drop); });
      }
      // 握把鍵也可以拿零件：光線指著零件，按住握把鍵拖過去
      if (o.interactive) ['hand-right', 'hand-left'].forEach(function (id) {
        var hand = document.getElementById(id);
        if (!hand || !hand.addEventListener) return;
        var onGrip = function (ev) {
          if (!root.parentNode) { hand.removeEventListener('gripdown', onGrip); hand.removeEventListener('buttondown', onBtn); return; }
          var rc = hand.components && hand.components.raycaster, info = null;
          (rc && rc.intersectedEls || []).some(function (e) { for (var x = e; x && x !== board; x = x.parentNode) { if (x.__cdrag) { info = x.__cdrag; return true; } } return false; });
          if (info && info.kind !== 'del') startDrag({ detail: { cursorEl: hand } }, { kind: info.kind, from: info.from }, ev && ev.type === 'buttondown' ? 'buttonup' : 'gripup');
        };
        var onBtn = function (ev) { if (ev.detail && ev.detail.id === 1) onGrip({ type: 'buttondown' }); };
        hand.addEventListener('gripdown', onGrip); hand.addEventListener('buttondown', onBtn);
      });
      function follow() {
        if (!drag || !plane) return;
        var rc = drag.cursorEl.components.raycaster;
        rc.updateOriginDirection();
        board.object3D.getWorldQuaternion(q);
        nrm.set(0, 0, 1).applyQuaternion(q);
        pt.set(0, 0, 0.06); board.object3D.localToWorld(pt);
        plane.setFromNormalAndCoplanarPoint(nrm, pt);
        if (rc.raycaster.ray.intersectPlane(plane, hit)) {
          board.object3D.worldToLocal(hit);
          if (!drag.start) drag.start = { x: hit.x, y: hit.y };
          drag.moved = Math.max(drag.moved, Math.hypot(hit.x - drag.start.x, hit.y - drag.start.y));
          drag.ghost.object3D.position.set(hit.x, hit.y, 0.08);
          var s = nearest(hit.x, hit.y);
          drag.ghost.object3D.rotation.z = s && s.v ? -Math.PI / 2 : 0;
          drag.at = { x: hit.x, y: hit.y };
        }
      }
      function nearest(x, y) {
        var best = null, bd = 0.11;
        slots.forEach(function (s) { var d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; best = s; } });
        return best;
      }
      function drop(ev) {
        if (!drag) return;
        if (ev && ev.type === 'buttonup' && !(ev.detail && ev.detail.id === 1)) return;   // 只有握把鍵放開才算
        var d = drag; drag = null; d.stop();
        d.ups.forEach(function (n) { d.cursorEl.removeEventListener(n, drop); });
        if (cam) cam.setAttribute('look-controls', 'enabled', true);
        if (d.ghost.parentNode) d.ghost.parentNode.removeChild(d.ghost);
        var from = d.info.from, fp = from && parts[from];
        // 點一下托盤：選零件
        if (!fp && d.moved < 0.03) { choose(d.info.kind); return; }
        // 只是點一下：開關切換、電池換方向；選了「拿掉」就拿掉
        if (fp && d.moved < 0.03 && performance.now() - d.t0 < 450) {
          fp.el.setAttribute('visible', true);
          if (sel === 'del') { remove(from); update(KIND_LABEL[fp.kind] + '拿掉了。'); }
          else if (fp.kind === 'sw') { fp.closed = !fp.closed; setLever(fp); update(fp.closed ? '開關按下去：這條路接通了。' : '開關打開：這條路斷開了。'); }
          else if (fp.kind === 'battery') { var keep = { flip: !fp.flip }; place(from, 'battery', keep); update('電池換方向了：正極（紅色那頭）換到另一邊。'); }
          else update(KIND_LABEL[fp.kind] + '：把它拖到板子外面就會拿掉。');
          return;
        }
        var at = d.at, s = at ? nearest(at.x, at.y) : null;
        if (!s || (at && (Math.abs(at.x) > 0.6 || Math.abs(at.y) > 0.4))) {   // 拖到板子外面：拿掉
          if (fp) { remove(from); update(KIND_LABEL[fp.kind] + '拿掉了。'); } else update('');
          return;
        }
        if (parts[s.id] && s.id !== from) {   // 那裡已經有零件
          if (fp) fp.el.setAttribute('visible', true);
          update('那個位置已經有零件了，先把它拖到板子外面拿掉。');
          return;
        }
        if (fp) remove(from);
        place(s.id, d.info.kind, { flip: d.gp.flip, closed: d.gp.closed });
        update('');
      }

      // ---- 算電路、更新燈泡和電流 ----
      var dots = [];
      function update(prefix) {
        var res = solveCircuit(slots, parts), short = false, bulbs = [], bats = [];
        lastResult = res;
        Object.keys(parts).forEach(function (id) {
          var p = parts[id], r = res[id];
          if (p.kind === 'battery') bats.push(r);
          if (p.kind === 'bulb') bulbs.push({ p: p, r: r });
        });
        // 短路：有電池的電流很大，而且大部分沒有經過燈泡（很多顆電池串聯時，電流大但都經過燈泡，不算短路）
        var maxBulbI = Math.max.apply(null, [0].concat(bulbs.map(function (b) { return Math.abs(b.r.cur); })));
        short = bats.some(function (r) { return Math.abs(r.cur) > 8 && Math.abs(r.cur) > 3 * maxBulbI; });
        warn.setAttribute('visible', short);
        Object.keys(parts).forEach(function (id) {
          var p = parts[id];
          if (p.kind === 'battery' && p.body) p.body.querySelectorAll && p.body.querySelectorAll('[geometry]').forEach(function (e, i) { if (i === 2) e.setAttribute('material', 'color', short ? '#ff3b30' : '#2d6cdf'); });
        });
        var lit = 0, words = [];
        bulbs.forEach(function (b) {
          var br = short ? 0 : Math.pow(b.r.volt / V_REF, 2);
          b.br = br;
          var on = br > 0.03;
          if (on) lit++;
          // L 是燈泡電壓和正常時的比（1 顆電池＝1、2 顆串聯≈1.9、3 顆≈2.7、4 顆≈3.5），亮度一路跟著變，不會卡住
          var L = Math.sqrt(br), k = Math.min(1, br), w = Math.max(0, Math.min(1, (L - 1) / 2.5));
          var col = on ? 'rgb(' + Math.round(150 + 105 * k) + ',' + Math.round((140 + 100 * k) * (1 - w) + 250 * w) + ',' + Math.round((80 + 60 * k) * (1 - w) + 235 * w) + ')' : '#6b7080';
          b.p.glass.setAttribute('material', 'color', col);
          b.p.halo.setAttribute('visible', on);
          b.p.halo2.setAttribute('visible', on && L > 1.3);
          b.p.rays.setAttribute('visible', on && L > 2.2);
          if (on) {
            var sc = 0.5 + 0.6 * Math.min(L, 5);
            b.p.halo.object3D.scale.set(sc, sc, sc);
            b.p.halo.setAttribute('material', 'opacity', Math.min(0.9, 0.2 + 0.25 * L).toFixed(2));
            var s2 = 0.8 + 0.35 * Math.min(L, 5); b.p.halo2.object3D.scale.set(s2, s2, s2);
            b.p.halo2.setAttribute('material', 'opacity', Math.min(0.6, 0.1 + 0.12 * L).toFixed(2));
            var s3 = 0.7 + 0.25 * Math.min(L, 5); b.p.rays.object3D.scale.set(s3, s3, s3);
          }
          words.push(!on ? '不亮' : br < 0.5 ? '有點暗' : br < 1.6 ? '正常亮' : br < 5 ? '很亮' : br < 10 ? '非常亮' : '亮得刺眼');
        });
        // 說明
        var msg = '';
        if (short) msg = '⚠ 短路！導線直接把電池的正極和負極接在一起，電流沒有經過燈泡。真的電池這樣接會發燙、很危險，請把那條導線拿掉。';
        else if (!bulbs.length) msg = bats.length ? '放一個燈泡，用導線把電池和燈泡接成一圈。' : '點右邊托盤的零件，再點板子上兩個接點中間（也可以按住扳機拖過去），接成一圈試試看。';
        else if (!lit) {
          var back = bats.some(function (r) { return r.cur < -0.05; });
          msg = back ? '有電池方向相反，電被抵消了。點一下電池可以換方向。' : '燈泡沒有亮：檢查有沒有接成一圈、開關有沒有按下去、電池的方向對不對。';
        } else {
          msg = '亮了 ' + lit + ' 個燈泡（' + words.join('、') + '）。';
          var on = bulbs.filter(function (b) { return b.br > 0.03; });
          if (on.length >= 2) {
            // 拿掉一個燈泡，看其他燈泡會不會熄滅：會熄滅＝串聯，還會亮＝並聯
            var ids = Object.keys(parts).filter(function (id) { return parts[id].kind === 'bulb' && on.some(function (b) { return b.p === parts[id]; }); });
            var allOut = true, allStay = true;
            ids.forEach(function (rm) {
              var copy = {}; Object.keys(parts).forEach(function (id) { if (id !== rm) copy[id] = parts[id]; });
              var r2 = solveCircuit(slots, copy);
              ids.forEach(function (id) {
                if (id === rm) return;
                var stillOn = Math.pow(r2[id].volt / V_REF, 2) > 0.03;
                if (stillOn) allOut = false; else allStay = false;
              });
            });
            if (allOut) msg += '這是燈泡串聯：電流只有一條路，依序經過每個燈泡，所以比較暗；拿掉一個，其他也會熄滅。';
            else if (allStay) msg += '這是燈泡並聯：每個燈泡各有一條路，亮度和只接一個差不多；拿掉一個，其他還會亮。';
            else msg += '有串聯也有並聯，比比看哪個燈泡比較亮。';
          }
          var active = bats.filter(function (r) { return Math.abs(r.cur) > 0.05; }).length;
          var maxBulbV = Math.max.apply(null, on.map(function (b) { return b.r.volt; }));
          if (active >= 2) {
            msg += maxBulbV > 1.7 ? '電池串聯：電壓加起來，串聯的電池越多，燈泡越亮。' : '電池並聯：燈泡亮度和一個電池差不多，但電池可以用比較久。';
          }
          if (on.some(function (b) { return b.br > 6; })) msg += '提醒：真的小燈泡接太多顆電池會太亮、發燙，可能燒壞，做實驗時電池的顆數請照老師說的。';
          if (bats.some(function (r) { return r.cur < -0.05; })) msg += '有一個電池方向相反，點一下可以換方向。';
        }
        if (o.info) o.info((prefix ? prefix + '\n' : '') + msg);
        // 電流的小黃點
        dots.forEach(function (d) { if (d.el.parentNode) d.el.parentNode.removeChild(d.el); });
        dots = [];
        if (!short && flow) {
          slots.forEach(function (s) {
            var r = res[s.id]; if (!r || Math.abs(r.cur) < 0.05) return;
            for (var k = 0; k < 2; k++) {
              var e = mk(board, { geometry: 'primitive: sphere; radius: 0.011; segmentsWidth: 6; segmentsHeight: 4', material: 'shader: flat; color: #ffe066' });
              dots.push({ el: e, s: s, t: k / 2, dir: r.cur > 0 ? 1 : -1, speed: Math.min(3, 0.25 + 0.35 * Math.abs(r.cur)) });
            }
          });
        }
      }
      var nodeXY = []; for (var nr = 0; nr < 3; nr++) for (var nc = 0; nc < 4; nc++) nodeXY.push([GX[nc], GY[nr]]);
      everyFrame(root, function (dt) {
        dots.forEach(function (d) {
          d.t = (d.t + d.speed * dt) % 1;
          var a = nodeXY[d.s.a], b = nodeXY[d.s.b], t = d.dir > 0 ? d.t : 1 - d.t;
          d.el.object3D.position.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0.03);
        });
      });

      inst.set = function (name) { if (CIRCUIT_PRESETS[name]) load(name); };
      inst.reveal = function () {};
      inst.labels = function (on) { labelsOn = on; Object.keys(parts).forEach(function (id) { parts[id].label.setAttribute('visible', on); }); };
      inst.result = function () { return lastResult; };
      inst.parts = parts;
      if (o.free) {
        inst.tools = [
          { row: 2, label: '清空', onPress: function () { load('空白'); } },
          { row: 2, label: '燈泡串聯', onPress: function () { load('串聯'); } },
          { row: 2, label: '燈泡並聯', onPress: function () { load('並聯'); } },
          { row: 2, label: '電池串聯', onPress: function () { load('電池串聯'); } },
          { row: 2, label: '電池並聯', onPress: function () { load('電池並聯'); } },
          { label: '電流', on: '電流', start: flow, onPress: function (btn, set) { flow = !flow; set(flow); update(flow ? '黃色小點是電流：從電池的正極出發，經過燈泡，回到負極。' : ''); } }
        ];
      }
      load(CIRCUIT_PRESETS[o.state] ? o.state : '空白');
      return inst;
    }
  };

  window.VRModels = M;
})();
