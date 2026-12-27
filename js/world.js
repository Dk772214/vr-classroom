/*
 * world.js：VR 場景本身（艙房、燈、齒輪、艙門、走廊、密碼碎片、淡出淡入、手腕地圖）。
 * app.js 透過 window.VRWorld 呼叫這裡。新增關卡不用改這個檔。
 */
(function () {
  'use strict';

  // ---------- 動畫計時：在 VR 裡 window.requestAnimationFrame 會停，所以用場景的 tick ----------
  AFRAME.registerSystem('tween', {
    init: function () { this.list = []; this.spinners = []; this.frames = []; },
    // 每一格畫面都執行 fn，回傳停止用的函式
    everyFrame: function (fn) {
      var f = { fn: fn }, frames = this.frames;
      frames.push(f);
      return function () { var i = frames.indexOf(f); if (i >= 0) frames.splice(i, 1); };
    },
    add: function (ms, step, done) {
      var t = { start: -1, ms: ms, step: step, done: done };
      this.list.push(t);
      return t;
    },
    cancelAll: function () { this.list = []; },
    tick: function (time, dt) {
      // 先把這一格要跑的動畫拿出來；動畫結束時新加的動畫會放進新的 this.list，不會被蓋掉
      var running = this.list, keep = [], finished = [];
      this.list = [];
      running.forEach(function (t) {
        try {
          if (t.start < 0) t.start = time;
          var k = Math.min(1, (time - t.start) / t.ms);
          var e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; // 慢進慢出
          t.step(e, k);
          if (k < 1) keep.push(t); else finished.push(t);
        } catch (err) {
          window.dispatchEvent(new ErrorEvent('error', { message: String(err && err.message || err) }));
        }
      });
      this.list = keep.concat(this.list);
      finished.forEach(function (t) {
        if (!t.done) return;
        try { t.done(); } catch (err) {
          window.dispatchEvent(new ErrorEvent('error', { message: String(err && err.message || err) }));
        }
      });
      var s = (dt || 16) / 1000;
      this.frames.slice().forEach(function (f) { f.fn(); });
      this.spinners.forEach(function (sp) { if (sp.on) sp.obj.rotation.z += sp.speed * s; });
    }
  });

  var THEME = {
    space: { wall: '#1b2440', trim: '#2c3a66', floor: '#141a2e', walls: true },
    lab: { wall: '#dfe6ee', trim: '#9fb3c8', floor: '#2f3d4d', walls: true },
    nature: { wall: '#3f6b3a', trim: '#2e5029', floor: '#3f6b3a', walls: false }
  };
  var LAMP_COUNT = 10, ROOM_R = 3.2, ROOM_H = 3.2;
  // 密碼碎片的位置都在左右約 70 度、上下約 45 度以內，不用整個轉身或彎腰
  var CLUE_SPOT = {
    left: { pos: '-2.55 1.75 -1.45', rot: '0 60 0', where: '左邊' },
    right: { pos: '2.55 1.75 -1.45', rot: '0 -60 0', where: '右邊' },
    up: { pos: '-1.25 2.85 -1.75', rot: '35 25 0', where: '左上方' },
    floor: { pos: '1.3 0.55 -1.35', rot: '-40 -30 0', where: '右下方' },
    back: { pos: '-2.85 1.6 -0.7', rot: '0 75 0', where: '左後方' }
  };

  function mk(parent, attrs) {
    var e = document.createElement('a-entity');
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    parent.appendChild(e);
    return e;
  }

  var W = {
    scene: null, env: null, clues: null, lamps: [], spinner: null, doors: [],
    ambient: null, accentColor: '#4f8cff', comfort: false,

    build: function (scene, opts) {
      this.scene = scene;
      this.comfort = !!(opts && opts.comfort);
      this.tw = scene.systems.tween;
      this.env = document.getElementById('env');
      this.clues = document.getElementById('clues');
      this.ambient = document.getElementById('ambient');
      var env = this.env;

      // 艙房：前面留一個門口
      this.floor = mk(env, { geometry: 'primitive: circle; radius: 8', rotation: '-90 0 0', material: 'color: #141a2e' });
      this.ring = mk(env, { geometry: 'primitive: ring; radiusInner: 1.1; radiusOuter: 1.16', rotation: '-90 0 0', position: '0 0.01 0', material: 'shader: flat; color: #3d7bff' });
      this.wall = mk(env, {
        geometry: 'primitive: cylinder; radius: ' + ROOM_R + '; height: ' + ROOM_H + '; openEnded: true; thetaStart: 195; thetaLength: 330; segmentsRadial: 48',
        position: '0 ' + ROOM_H / 2 + ' 0', material: 'side: back; color: #1b2440; roughness: 0.9'
      });
      this.ceiling = mk(env, { geometry: 'primitive: circle; radius: ' + ROOM_R, rotation: '90 0 0', position: '0 ' + ROOM_H + ' 0', material: 'color: #161d36' });
      this.trimTop = mk(env, { geometry: 'primitive: torus; radius: ' + (ROOM_R - 0.05) + '; radiusTubular: 0.03; segmentsTubular: 64', rotation: '90 0 0', position: '0 2.45 0', material: 'color: #2c3a66' });

      // 牆上的燈
      for (var i = 0; i < LAMP_COUNT; i++) {
        var a = (i / LAMP_COUNT) * Math.PI * 2 + 0.3;
        var x = Math.sin(a) * (ROOM_R - 0.08), z = Math.cos(a) * (ROOM_R - 0.08);
        if (z < -2.8 && Math.abs(x) < 1.2) continue; // 門口不放燈
        this.lamps.push(mk(env, {
          geometry: 'primitive: sphere; radius: 0.07; segmentsWidth: 12; segmentsHeight: 8',
          position: x.toFixed(2) + ' 2.6 ' + z.toFixed(2),
          material: 'shader: flat; color: #333a52'
        }));
      }

      // 會轉的機器（右邊牆上的齒輪）
      var gear = mk(env, { position: '2.95 1.25 -1.0', rotation: '0 -70 0' });
      mk(gear, { geometry: 'primitive: cylinder; radius: 0.42; height: 0.04', rotation: '90 0 0', material: 'color: #232c4a' });
      var rotor = mk(gear, { position: '0 0 0.05' });
      mk(rotor, { geometry: 'primitive: torus; radius: 0.3; radiusTubular: 0.04', material: 'color: #8a93b0; metalness: 0.6; roughness: 0.4' });
      for (var k = 0; k < 4; k++) {
        mk(rotor, { geometry: 'primitive: box; width: 0.58; height: 0.05; depth: 0.03', rotation: '0 0 ' + (k * 45), material: 'color: #8a93b0; metalness: 0.6' });
      }
      this.gearLight = mk(gear, { geometry: 'primitive: circle; radius: 0.06', position: '0 0 0.08', material: 'shader: flat; color: #5a2020' });
      var self = this;
      rotor.addEventListener('loaded', function () { self.spinner = { obj: rotor.object3D, on: false, speed: 2.2 }; self.tw.spinners.push(self.spinner); });

      // 艙門（兩片）
      [-1, 1].forEach(function (side) {
        self.doors.push(mk(env, {
          geometry: 'primitive: box; width: 0.92; height: 2.3; depth: 0.08',
          position: (side * 0.46) + ' 1.15 -3.05',
          material: 'color: #39466f; metalness: 0.3; roughness: 0.6'
        }));
      });
      this.doorSign = mk(env, { position: '0 2.5 -3.0', 'ui-panel': { text: '', width: 1.2, height: 0.16, fontSize: 30, bg: '#0d1530' } });

      // 門外的走廊
      for (var r = 0; r < 4; r++) {
        mk(env, {
          geometry: 'primitive: torus; radius: 1.25; radiusTubular: 0.05; segmentsTubular: 40',
          position: '0 1.2 ' + (-3.9 - r * 1.4), material: 'shader: flat; color: #3d7bff'
        });
      }
      mk(env, { geometry: 'primitive: plane; width: 1.6; height: 6', rotation: '-90 0 0', position: '0 0.02 -6.2', material: 'color: #232c4a' });

      // 淡出淡入用的黑幕，貼在眼前
      this.fade = mk(document.getElementById('camera'), {
        geometry: 'primitive: plane; width: 2; height: 2', position: '0 0 -0.12',
        material: 'shader: flat; color: #000; transparent: true; opacity: 0; depthTest: false', visible: false
      });
      this.fade.addEventListener('loaded', function () { self.fade.object3D.renderOrder = 9999; });

      // 手腕地圖（左手）
      var left = document.getElementById('hand-left');
      this.wrist = mk(left, {
        position: '0 0.06 0.08', rotation: '-70 0 0',
        'ui-panel': { text: '', width: 0.2, height: 0.14, fontSize: 30, bg: '#0d1530', align: 'left', padding: 0.012, radius: 0.012 }
      });
    },

    theme: function (name) {
      var t = THEME[name] || THEME.space;
      this.wall.setAttribute('material', 'color', t.wall);
      this.ceiling.setAttribute('material', 'color', name === 'lab' ? '#c6d0dc' : '#161d36');
      this.trimTop.setAttribute('material', 'color', t.trim);
      this.floor.setAttribute('material', 'color', t.floor);
      [this.wall, this.ceiling, this.trimTop, this.doorSign].concat(this.doors).forEach(function (e) { e.setAttribute('visible', t.walls); });
    },

    // 換成這一關的燈光顏色；燈先暗下來
    setStage: function (color, label) {
      this.accentColor = color;
      this.ring.setAttribute('material', 'color', color);
      this.doorSign.setAttribute('ui-panel', 'text', label || '');
      this.lamps.forEach(function (l) { l.setAttribute('material', 'color', '#333a52'); });
      if (this.ambient) this.ambient.setAttribute('light', { color: '#ffffff', intensity: 0.45 });
    },

    // 答對：燈一盞盞亮、機器開始轉
    celebrate: function () {
      var self = this, c = this.accentColor;
      this.lamps.forEach(function (l, i) {
        setTimeout(function () { l.setAttribute('material', 'color', c); }, 90 * i);
      });
      if (this.ambient) {
        this.tw.add(900, function (e) { self.ambient.setAttribute('light', 'intensity', 0.45 + 0.4 * e); });
      }
      if (this.spinner) this.spinner.on = true;
      this.gearLight.setAttribute('material', 'color', '#39ff88');
    },

    // 答錯：紅色警報閃三下
    alarm: function () {
      var self = this, amb = this.ambient;
      var before = this.lamps.map(function (l) { return l.getAttribute('material').color; });
      var flashes = 0;
      (function flash() {
        if (flashes >= 3) {
          self.lamps.forEach(function (l, i) { l.setAttribute('material', 'color', before[i]); });
          if (amb) amb.setAttribute('light', 'color', '#ffffff');
          return;
        }
        self.lamps.forEach(function (l) { l.setAttribute('material', 'color', '#ff2a2a'); });
        if (amb) amb.setAttribute('light', 'color', '#ff6a6a');
        setTimeout(function () {
          self.lamps.forEach(function (l, i) { l.setAttribute('material', 'color', before[i]); });
          if (amb) amb.setAttribute('light', 'color', '#ffffff');
          flashes++;
          setTimeout(flash, 160);
        }, 220);
      })();
    },

    resetMission: function () {
      while (this.clues.firstChild) this.clues.removeChild(this.clues.firstChild);
      if (this.spinner) this.spinner.on = false;
      this.gearLight.setAttribute('material', 'color', '#5a2020');
    },

    // 密碼碎片出現在四周，回傳位置的說法（背後、頭頂…）
    addClue: function (text, posKey) {
      var spot = CLUE_SPOT[posKey] || CLUE_SPOT.back;
      var e = mk(this.clues, {
        position: spot.pos, rotation: spot.rot,
        'ui-panel': { text: '密碼碎片\n' + text, width: 1.1, height: 0.42, fontSize: 40, bg: '#0b0f1e', border: '#e0a526', color: '#ffe9a8' }
      });
      e.object3D.scale.set(0.01, 0.01, 0.01);
      this.tw.add(600, function (k) { var s = Math.max(0.01, k); e.object3D.scale.set(s, s, s); });
      return spot.where;
    },

    setFade: function (v) {
      this.fade.setAttribute('visible', v > 0.001);
      this.fade.setAttribute('material', 'opacity', v);
    },

    // 前往下一艙：開門 → 慢慢往前飄 → 淡出 → 換場景 → 淡入
    // move=false 時只淡出淡入（同一艙裡，或舒適模式）
    travel: function (move, beforeFadeIn, done) {
      var self = this, tw = this.tw;
      var env = this.env.object3D;
      function fadeIn() {
        env.position.z = 0;
        self.doors.forEach(function (d, i) { d.object3D.position.x = (i ? 1 : -1) * 0.46; });
        if (beforeFadeIn) beforeFadeIn();
        tw.add(500, function (e) { self.setFade(1 - e); }, function () { self.setFade(0); if (done) done(); });
      }
      if (!move || this.comfort) {
        tw.add(350, function (e) { self.setFade(e); }, fadeIn);
        return;
      }
      tw.add(800, function (e) {
        self.doors.forEach(function (d, i) { d.object3D.position.x = (i ? 1 : -1) * (0.46 + 0.95 * e); });
      }, function () {
        tw.add(2000, function (e, k) {
          env.position.z = 2.2 * k; // 等速、很慢地往前，比較不會暈
          self.setFade(Math.max(0, (k - 0.55) / 0.45));
        }, fadeIn);
      });
    },

    // 360 照片：有照片就把艙房藏起來，換成照片
    setPano: function (src, themeName) {
      var pano = document.getElementById('pano'), on = !!src;
      if (on && this.panoSrc !== src) pano.setAttribute('src', src);
      this.panoSrc = src || '';
      pano.setAttribute('visible', on);
      document.getElementById('sky').setAttribute('visible', !on);
      document.getElementById('stars').setAttribute('visible', !on && (themeName || 'space') === 'space');
      var t = THEME[themeName] || THEME.space;
      [this.wall, this.ceiling, this.trimTop, this.doorSign].concat(this.doors).forEach(function (e) { e.setAttribute('visible', !on && t.walls); });
      this.floor.setAttribute('visible', !on);
      this.lamps.forEach(function (l) { l.setAttribute('visible', !on); });
      if (this.gearLight) this.gearLight.parentNode.setAttribute('visible', !on);
    },

    setMap: function (text) { if (this.wrist) this.wrist.setAttribute('ui-panel', 'text', text); }
  };

  window.VRWorld = W;
})();
