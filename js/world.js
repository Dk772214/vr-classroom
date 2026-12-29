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

  // 材質都在 images/tex/，來源和授權寫在 README 的「素材來源」
  var TEX = 'images/tex/';
  // 點陣風格試看版（網址加 ?style=pixel）：太空站改用程式畫的像素貼圖和方塊造型
  var PX = !!(window.VRPixel && window.VRPixel.on);
  function PXM(id, rep, extra) { return window.VRPixel.mat(id, rep, extra); }
  function S(smooth, blocky) { return PX ? blocky : smooth; }
  // 金屬：點陣版用像素金屬，color 照樣可以染色
  function metal(rep, extra) { return PX ? PXM('px-metal', rep, extra) : tex('metal', rep, extra); }
  function tex(name, rep, extra) {
    var m = { src: 'url(' + TEX + name + '.jpg)', repeat: rep, color: '#ffffff', roughness: 0.85, metalness: 0 };
    if (extra) Object.keys(extra).forEach(function (k) { m[k] = extra[k]; });
    return m;
  }
  function withNormal(m, name, scale) {
    m.normalMap = 'url(' + TEX + name + '.jpg)'; m.normalTextureRepeat = m.repeat; m.normalScale = (scale || 1) + ' ' + (scale || 1);
    return m;
  }
  var THEME = {
    space: PX ? {
      walls: true, props: 'space',
      wall: function () { return PXM('px-wall', '10 2', { side: 'back' }); },
      ceiling: function () { return PXM('px-ceil', '4 4'); },
      floor: function () { return PXM('px-floor', '8 8'); }
    } : {
      walls: true, props: 'space',
      wall: function () { return withNormal(tex('station-wall', '9 2', { side: 'back' }), 'station-wall-n'); },
      ceiling: function () { return tex('station-wall', '3 3'); },
      floor: function () { return withNormal(tex('station-floor', '8 8', { roughness: 0.6, metalness: 0.2 }), 'station-floor-n'); }
    },
    lab: PX ? {
      walls: true, props: 'lab',
      wall: function () { return PXM('px-labwall', '10 2', { side: 'back' }); },
      ceiling: function () { return PXM('px-labceil', '4 4'); },
      floor: function () { return PXM('px-wood', '8 8'); }
    } : {
      walls: true, props: 'lab',
      wall: function () { return withNormal(tex('lab-wall', '12 3', { side: 'back' }), 'lab-wall-n', 0.6); },
      ceiling: function () { return tex('lab-wall', '4 4'); },
      floor: function () { return withNormal(tex('wood-floor', '6 6', { roughness: 0.7 }), 'wood-floor-n'); }
    },
    nature: PX ? {
      walls: false, props: 'nature',
      floor: function () { return PXM('px-grass', '12 12'); }
    } : {
      walls: false, props: '',
      floor: function () { return tex('grass', '10 10', { roughness: 1 }); }
    },
    // 外太空：沒有地板，只有星空和遠方的太陽；環境光很暗，月亮的暗面才看得出來
    outer: {
      walls: false, props: 'outer', noFloor: true,
      light: { ambient: 0.06, hemi: 0, sun: '1 0 0', sunI: 1.9 },
      floor: function () { return tex('station-floor', '8 8'); }
    },
    // 草叢：縮小成螞蟻大小，四周是巨大的草
    meadow: PX ? {
      walls: false, props: 'meadow',
      floor: function () { return PXM('px-grass', '8 8', { color: '#d8f0b8' }); }
    } : {
      walls: false, props: 'meadow',
      floor: function () { return tex('grass', '6 6', { roughness: 1, color: '#c8e6a8' }); }
    }
  };
  var DEFAULT_LIGHT = { ambient: 0.45, hemi: 0.35, sun: '1 3 2', sunI: 0.7 };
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
    ambient: null, accentColor: '#4f8cff', comfort: false, baseAmbient: 0.45,

    build: function (scene, opts) {
      this.scene = scene;
      this.comfort = !!(opts && opts.comfort);
      this.tw = scene.systems.tween;
      this.env = document.getElementById('env');
      if (PX) window.VRPixel.ensure();
      this.clues = document.getElementById('clues');
      this.ambient = document.getElementById('ambient');
      var env = this.env, self = this;

      // 艙房：前面留一個門口。牆、地板、天花板都用真實材質
      this.floor = mk(env, { geometry: 'primitive: circle; radius: 8; segments: ' + S(48, 16), rotation: '-90 0 0', material: THEME.space.floor() });
      this.ring = mk(env, { geometry: 'primitive: ring; radiusInner: 1.1; radiusOuter: 1.16', rotation: '-90 0 0', position: '0 0.01 0', material: 'shader: flat; color: #3d7bff' });
      this.wall = mk(env, {
        geometry: 'primitive: cylinder; radius: ' + ROOM_R + '; height: ' + ROOM_H + '; openEnded: true; thetaStart: 195; thetaLength: 330; segmentsRadial: ' + S(48, 15),
        position: '0 ' + ROOM_H / 2 + ' 0', material: THEME.space.wall()
      });
      this.ceiling = mk(env, { geometry: 'primitive: circle; radius: ' + ROOM_R + '; segments: ' + S(48, 16), rotation: '90 0 0', position: '0 ' + ROOM_H + ' 0', material: THEME.space.ceiling() });
      var METAL = metal('1 1', PX ? null : { roughness: 0.45, metalness: 0.5 });
      var HUB_METAL = tex('metal', '1 1', { roughness: 0.45, metalness: 0.5 });
      this.trimTop = mk(env, { geometry: 'primitive: torus; radius: ' + (ROOM_R - 0.05) + '; radiusTubular: ' + S(0.03, 0.04) + '; segmentsTubular: ' + S(64, 16) + '; segmentsRadial: ' + S(36, 4) + '', rotation: '90 0 0', position: '0 2.45 0', material: METAL });
      // 牆腳的燈條，顏色跟著每一關變
      this.led = mk(env, { geometry: 'primitive: torus; radius: ' + (ROOM_R - 0.04) + '; radiusTubular: ' + S(0.015, 0.025) + '; segmentsTubular: ' + S(64, 16) + '; segmentsRadial: 4', rotation: '90 0 0', position: '0 0.12 0', material: 'shader: flat; color: #3d7bff' });
      // 天花板的平板燈
      this.ceilLights = mk(env, {});
      [[0, -1.2], [-1.2, 0.6], [1.2, 0.6]].forEach(function (p) {
        mk(self.ceilLights, { geometry: 'primitive: plane; width: 0.9; height: 0.5', rotation: '90 0 0', position: p[0] + ' ' + (ROOM_H - 0.02) + ' ' + p[1], material: 'shader: flat; color: #f3f6ff' });
      });

      // 太空站的擺設：骨架、扶手、設備櫃、舷窗
      var sp = this.spaceProps = mk(env, {});
      function onWall(a, r) { var t = a * Math.PI / 180; return (Math.sin(t) * r).toFixed(3) + ' ' + (Math.cos(t) * r).toFixed(3); }
      function at(a, r, y) { var xz = onWall(a, r).split(' '); return xz[0] + ' ' + y + ' ' + xz[1]; }
      [-135, -105, -75, -45, -15, 15, 45, 75, 135].forEach(function (a) {   // 角度從背後算起，避開門口和右邊的齒輪
        mk(sp, { geometry: 'primitive: box; width: 0.12; height: ' + ROOM_H + '; depth: 0.06', position: at(a, ROOM_R - 0.05, ROOM_H / 2), rotation: '0 ' + a + ' 0', material: METAL });
      });
      [-90, -60, 60, 90].forEach(function (a) {
        mk(sp, { geometry: PX ? 'primitive: box; width: 0.05; height: 0.6; depth: 0.05' : 'primitive: cylinder; radius: 0.022; height: 0.6; segmentsRadial: 8', position: at(a, ROOM_R - 0.16, 1.05), rotation: '0 ' + a + ' 90', material: PX ? PXM('px-metal', '1 3', { color: '#e0b43a' }) : 'color: #c9a23a; roughness: 0.5' });
      });
      [-30, 30].forEach(function (a, i) {
        var rack = mk(sp, { position: at(a, ROOM_R - 0.22, 0.95), rotation: '0 ' + (a + 180) + ' 0' });
        mk(rack, { geometry: 'primitive: box; width: 0.95; height: 1.9; depth: 0.32', material: metal('1 2', PX ? { color: '#d9dde3' } : { color: '#d9dde3', roughness: 0.6, metalness: 0.3 }) });
        mk(rack, { position: '0 0.45 0.165', 'ui-panel': { text: i ? '生命維持\n氧氣 21%\n二氧化碳 正常' : '電力系統\n太陽能板 充電中\n電池 68%', width: 0.7, height: 0.42, fontSize: 30, bg: '#06140f', color: '#7dffb0', border: '#2a3a33' } });
        for (var k = 0; k < 5; k++) {
          mk(rack, { geometry: 'primitive: box; width: 0.05; height: 0.03; depth: 0.01', position: (-0.3 + k * 0.15) + ' -0.05 0.165', material: 'shader: flat; color: ' + ['#39ff88', '#39ff88', '#ffcc33', '#39ff88', '#4fb3ff'][k] });
        }
        for (var v = 0; v < 6; v++) {
          mk(rack, { geometry: 'primitive: box; width: 0.7; height: 0.025; depth: 0.01', position: '0 ' + (-0.35 - v * 0.08) + ' 0.165', material: 'color: #555b66' });
        }
      });
      mk(sp, { geometry: 'primitive: circle; radius: 0.45; segments: ' + S(40, 8), position: '0 1.6 ' + (ROOM_R - 0.1), rotation: '0 180 ' + S(0, 22.5), material: PX ? 'shader: flat; src: #px-window' : 'shader: flat; src: url(' + TEX + 'window-space.jpg)' });
      mk(sp, { geometry: 'primitive: torus; radius: 0.47; radiusTubular: 0.06; segmentsTubular: ' + S(40, 8) + '; segmentsRadial: ' + S(8, 4), rotation: '0 0 ' + S(0, 22.5), position: '0 1.6 ' + (ROOM_R - 0.12), material: METAL });

      // 實驗室的擺設：後面的白板
      var lab = this.labProps = mk(env, { visible: false });
      var board = mk(lab, { position: '0 1.55 ' + (ROOM_R - 0.12), rotation: '0 180 0' });
      mk(board, { geometry: 'primitive: box; width: 2.1; height: 1.15; depth: 0.04', material: PX ? PXM('px-metal', '4 2', { color: '#8a9099' }) : 'color: #8a9099; metalness: 0.4; roughness: 0.5' });
      mk(board, { position: '0 0 0.025', 'ui-panel': { text: '自然教室\n今天的任務：先熟悉怎麼操作', width: 2.0, height: 1.05, fontSize: 56, bg: '#f7f8f6', color: '#2a3a55', border: '#f7f8f6', opacity: 1 } });

      // 牆上的燈（答對時一盞盞亮起）
      for (var i = 0; i < LAMP_COUNT; i++) {
        var a = (i / LAMP_COUNT) * Math.PI * 2 + 0.3;
        var x = Math.sin(a) * (ROOM_R - 0.08), z = Math.cos(a) * (ROOM_R - 0.08);
        if (z < -2.8 && Math.abs(x) < 1.2) continue; // 門口不放燈
        this.lamps.push(mk(env, {
          geometry: PX ? 'primitive: box; width: 0.1; height: 0.1; depth: 0.1' : 'primitive: sphere; radius: 0.06; segmentsWidth: 12; segmentsHeight: 8',
          position: x.toFixed(2) + ' 2.72 ' + z.toFixed(2),
          material: 'shader: flat; color: #333a52'
        }));
      }

      // 會轉的機器（右邊牆上的齒輪）
      var gear = mk(env, { position: '2.95 1.25 -1.0', rotation: '0 -70 0' });
      mk(gear, { geometry: 'primitive: cylinder; radius: 0.42; height: 0.04; segmentsRadial: ' + S(36, 8), rotation: '90 0 0', material: metal('1 1', PX ? { color: '#6d7480' } : { color: '#6d7480', metalness: 0.5, roughness: 0.5 }) });
      var rotor = mk(gear, { position: '0 0 0.05' });
      mk(rotor, { geometry: 'primitive: torus; radius: 0.3; radiusTubular: 0.04; segmentsTubular: ' + S(32, 8) + '; segmentsRadial: ' + S(36, 4), material: METAL });
      for (var k2 = 0; k2 < 4; k2++) {
        mk(rotor, { geometry: 'primitive: box; width: 0.58; height: 0.05; depth: 0.03', rotation: '0 0 ' + (k2 * 45), material: METAL });
      }
      this.gearLight = mk(gear, { geometry: PX ? 'primitive: plane; width: 0.1; height: 0.1' : 'primitive: circle; radius: 0.06', position: '0 0 0.08', material: 'shader: flat; color: #5a2020' });
      rotor.addEventListener('loaded', function () { self.spinner = { obj: rotor.object3D, on: false, speed: 2.2 }; self.tw.spinners.push(self.spinner); });

      // 艙門（兩片）和門框
      [-1, 1].forEach(function (side) {
        self.doors.push(mk(env, {
          geometry: 'primitive: box; width: 0.92; height: 2.3; depth: 0.08',
          position: (side * 0.46) + ' 1.15 -3.05',
          material: metal('1 2', PX ? { color: '#c2c8d0' } : { color: '#c2c8d0', metalness: 0.5, roughness: 0.45 })
        }));
      });
      this.doorFrame = mk(env, {});
      [[-0.95, 1.2, 0.1, 2.4], [0.95, 1.2, 0.1, 2.4], [0, 2.38, 2.0, 0.1]].forEach(function (f) {
        mk(self.doorFrame, { geometry: 'primitive: box; width: ' + f[2] + '; height: ' + f[3] + '; depth: 0.14', position: f[0] + ' ' + f[1] + ' -3.08', material: metal('1 1', PX ? { color: '#e0c24a' } : { color: '#e0c24a', roughness: 0.6 }) });
      });
      this.doorSign = mk(env, { position: '0 2.6 -3.0', 'ui-panel': { text: '', width: 1.2, height: 0.16, fontSize: 30, bg: '#0d1530' } });

      // 門外的走廊：一段有骨架的通道
      var cor = this.corridor = mk(env, {});
      mk(cor, { geometry: 'primitive: cylinder; radius: 1.4; height: 6; openEnded: true; segmentsRadial: ' + S(32, 8), rotation: '90 0 0', position: '0 1.2 -6.1', material: PX ? PXM('px-wall', '4 3', { side: 'back' }) : withNormal(tex('station-wall', '4 3', { side: 'back' }), 'station-wall-n') });
      for (var r = 0; r < 4; r++) {
        mk(cor, { geometry: 'primitive: torus; radius: 1.36; radiusTubular: 0.05; segmentsTubular: ' + S(32, 8) + '; segmentsRadial: ' + S(6, 4) + '', position: '0 1.2 ' + (-4.0 - r * 1.5), material: METAL });
      }
      [-0.6, 0.6].forEach(function (x) {
        self.corLed = mk(cor, { geometry: 'primitive: box; width: 0.04; height: 0.02; depth: 6', position: x + ' 2.35 -6.1', material: 'shader: flat; color: #cfe2ff' });
      });
      mk(cor, { geometry: 'primitive: plane; width: 1.5; height: 6', rotation: '-90 0 0', position: '0 0.02 -6.1', material: PX ? PXM('px-floor', '1.5 6') : withNormal(tex('station-floor', '1.5 6', { roughness: 0.6, metalness: 0.2 }), 'station-floor-n') });
      mk(cor, { geometry: 'primitive: circle; radius: 1.4; segments: ' + S(32, 8), position: '0 1.2 -9.1', material: metal('2 2', PX ? { color: '#9aa1ab' } : { color: '#9aa1ab', metalness: 0.4 }) });

      // 外太空：遠方的太陽（光從右邊來）
      var outer = this.outerProps = mk(env, { visible: false });
      var sunPivot = this.sunPivot = mk(outer, { position: '0 1.15 -1.45' });   // 繞地球中心轉（學習區轉動模型時太陽跟著轉）
      mk(sunPivot, { geometry: 'primitive: sphere; radius: 0.9; segmentsWidth: ' + S(24, 8) + '; segmentsHeight: ' + S(16, 6), position: '14 0.05 0', material: 'shader: flat; color: #fff3c4' });
      mk(sunPivot, { geometry: 'primitive: circle; radius: 2.2; segments: ' + S(32, 8), position: '13.6 0.05 0', rotation: '0 -90 0', material: 'shader: flat; transparent: true; opacity: 0.25; color: #ffd36a; depthWrite: false' });
      mk(sunPivot, { position: '12 1.25 0', rotation: '0 -90 0', 'ui-panel': { text: '太陽（很遠很遠）', width: 1.6, height: 0.3, fontSize: 40, bg: '#1a1400', color: '#ffe9a8', opacity: 0.7 } });

      // 草叢：巨大的草、花和石頭（學生縮小成螞蟻那麼小）
      var meadow = this.meadowProps = mk(env, { visible: false });
      var greens = ['#4f8f3a', '#5fa344', '#3f7a2e', '#6bb04c'];
      for (var gi = 0; gi < 22; gi++) {
        var ga = gi / 22 * Math.PI * 2 + (gi % 3) * 0.13, gr = 3.2 + (gi * 7 % 5) * 0.7;
        if (Math.cos(ga) < -0.82 && gr < 4.5) gr += 1.6;   // 前面留空給模型
        var gh = 2.6 + (gi * 5 % 7) * 0.45;
        mk(meadow, {
          geometry: PX ? 'primitive: box; width: ' + (0.14 + (gi % 3) * 0.04) + '; depth: 0.06; height: ' + gh : 'primitive: cone; radiusBottom: ' + (0.09 + (gi % 3) * 0.03) + '; radiusTop: 0.005; height: ' + gh + '; segmentsRadial: 5',
          position: (Math.sin(ga) * gr).toFixed(2) + ' ' + (gh / 2) + ' ' + (Math.cos(ga) * gr).toFixed(2),
          rotation: ((gi % 5) * 4 - 8) + ' ' + (gi * 37 % 360) + ' ' + ((gi % 4) * 5 - 7),
          material: 'color: ' + greens[gi % 4] + '; roughness: 0.9; flatShading: true'
        });
      }
      var flower = mk(meadow, { position: '-3.4 0 -3.6' });
      mk(flower, { geometry: PX ? 'primitive: box; width: 0.13; height: 3.2; depth: 0.13' : 'primitive: cylinder; radius: 0.07; height: 3.2; segmentsRadial: 6', position: '0 1.6 0', material: 'color: #4f8f3a; flatShading: true' });
      for (var pi = 0; pi < 6; pi++) {
        mk(flower, { geometry: PX ? 'primitive: box; width: 0.9; height: 0.9; depth: 0.9' : 'primitive: sphere; radius: 0.45; segmentsWidth: 8; segmentsHeight: 6', scale: '1 0.25 0.55',
          position: (Math.cos(pi / 6 * Math.PI * 2) * 0.5).toFixed(2) + ' 3.25 ' + (Math.sin(pi / 6 * Math.PI * 2) * 0.5).toFixed(2),
          rotation: '0 ' + (-pi * 60) + ' 0', material: 'color: #f7f2f8; flatShading: true' });
      }
      mk(flower, { geometry: PX ? 'primitive: box; width: 0.5; height: 0.3; depth: 0.5' : 'primitive: sphere; radius: 0.28; segmentsWidth: 10; segmentsHeight: 8', position: '0 3.3 0', material: 'color: #f2c12e; flatShading: true' });
      mk(meadow, { geometry: 'primitive: dodecahedron; radius: 0.9', position: '3.6 0.5 -3.2', scale: '1.3 0.7 1', material: 'color: #8d8a82; roughness: 1; flatShading: true' });
      mk(meadow, { geometry: 'primitive: dodecahedron; radius: 0.5', position: '2.6 0.25 2.8', material: 'color: #9a968c; roughness: 1; flatShading: true' });
      mk(meadow, { geometry: PX ? 'primitive: box; width: 1.8; height: 1; depth: 1.8' : 'primitive: sphere; radius: 0.9; segmentsWidth: 10; segmentsHeight: 6', position: '-3.6 0.05 1.8', scale: '1.6 0.12 0.8', rotation: '0 30 0', material: 'color: #5d9c3c; flatShading: true' });

      // 戶外（操場、公園）：點陣版在遠處種一圈方塊樹，前面留空給模型
      var nat = this.natureProps = mk(env, { visible: false });
      if (PX) {
        for (var ti = 0; ti < 14; ti++) {
          var ta = ti / 14 * Math.PI * 2 + 0.2, tr = 7.5 + (ti * 5 % 3) * 1.2;
          if (Math.cos(ta) < -0.75) continue;   // 正前方不種
          var th = 1.6 + (ti * 7 % 4) * 0.35, tree = mk(nat, { position: (Math.sin(ta) * tr).toFixed(2) + ' 0 ' + (Math.cos(ta) * tr).toFixed(2), rotation: '0 ' + (ti * 29 % 90) + ' 0' });
          mk(tree, { geometry: 'primitive: box; width: 0.35; depth: 0.35; height: ' + th, position: '0 ' + th / 2 + ' 0', material: PXM('px-bark', '1 3') });
          var ls = 1.5 + (ti % 3) * 0.35;
          mk(tree, { geometry: 'primitive: box; width: ' + ls + '; depth: ' + ls + '; height: ' + (ls * 0.8), position: '0 ' + (th + ls * 0.35) + ' 0', material: PXM('px-leaf', '2 2') });
          mk(tree, { geometry: 'primitive: box; width: ' + (ls * 0.6) + '; depth: ' + (ls * 0.6) + '; height: ' + (ls * 0.5), position: '0 ' + (th + ls * 0.95) + ' 0', material: PXM('px-leaf', '1 1') });
        }
      }

      // 傳送門大廳的平台（首頁用）
      var hub = this.hubEnv = mk(env, { visible: false });
      mk(hub, { geometry: 'primitive: circle; radius: 4; segments: ' + S(48, 16), rotation: '-90 0 0', material: PX ? PXM('px-floor', '4 4', { color: '#c8d0dc' }) : withNormal(tex('station-floor', '4 4', { roughness: 0.6, metalness: 0.2, color: '#b8c0cc' }), 'station-floor-n') });
      mk(hub, { geometry: 'primitive: torus; radius: 4; radiusTubular: ' + S(0.04, 0.06) + '; segmentsTubular: ' + S(64, 16) + '; segmentsRadial: ' + S(6, 4), rotation: '90 0 0', position: '0 0.02 0', material: 'shader: flat; color: #6fd3ff' });
      mk(hub, { geometry: 'primitive: ring; radiusInner: 0.55; radiusOuter: 0.62; segmentsTheta: ' + S(48, 8), rotation: '-90 0 0', position: '0 0.012 0', material: 'shader: flat; color: #6fd3ff' });
      for (var h = 0; h < 8; h++) {   // 平台邊緣的燈柱
        var ha = (h / 8) * Math.PI * 2 + Math.PI / 8;
        var hx = (Math.sin(ha) * 3.8).toFixed(2), hz = (Math.cos(ha) * 3.8).toFixed(2);
        mk(hub, { geometry: PX ? 'primitive: box; width: 0.1; height: 1.1; depth: 0.1' : 'primitive: cylinder; radius: 0.05; height: 1.1; segmentsRadial: 8', position: hx + ' 0.55 ' + hz, material: PX ? METAL : HUB_METAL });
        mk(hub, { geometry: PX ? 'primitive: box; width: 0.16; height: 0.16; depth: 0.16' : 'primitive: sphere; radius: 0.08; segmentsWidth: 10; segmentsHeight: 8', position: hx + ' 1.15 ' + hz, material: 'shader: flat; color: #bfefff' });
      }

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
      this.hubEnv.setAttribute('visible', false);
      this.themeName = THEME[name] ? name : 'space';
      // 點陣版：每個場景都用方塊感的平面著色，也清掉上一個場景留下的凹凸貼圖
      function fs(m) { if (PX && typeof m === 'object') { m.flatShading = true; m.normalMap = ''; } return m; }
      if (t.wall) { this.wall.setAttribute('material', fs(t.wall())); this.ceiling.setAttribute('material', fs(t.ceiling())); }
      this.floor.setAttribute('material', fs(t.floor()));
      this.setLight(t.light || DEFAULT_LIGHT);
      if (this.sunPivot) { this.sunPivot.setAttribute('rotation', '0 0 0'); this.sunPivot.setAttribute('visible', true); }
      this.showRoom(true);
    },

    // 遠方的大太陽要不要出現（日地月模型自己有太陽，就先藏起來）
    farSun: function (on) { if (this.sunPivot) this.sunPivot.setAttribute('visible', on !== false); },

    // 外太空的太陽繞地球中心轉 deg 度（光的方向跟著轉）
    turnSun: function (deg) {
      if (!this.sunPivot) return;
      this.sunPivot.setAttribute('rotation', '0 ' + deg + ' 0');
      var t = deg * Math.PI / 180, sl = document.getElementById('sunlight');
      if (sl && this.themeName === 'outer') sl.setAttribute('position', Math.cos(t).toFixed(3) + ' 0 ' + (-Math.sin(t)).toFixed(3));
    },

    // 主題的燈光（模型也可以改太陽光的方向）
    setLight: function (L) {
      this.baseAmbient = L.ambient;
      if (this.ambient) this.ambient.setAttribute('light', { intensity: L.ambient, color: '#ffffff' });
      var h = document.getElementById('hemi'), sl = document.getElementById('sunlight');
      if (h) h.setAttribute('light', 'intensity', L.hemi);
      if (sl) { sl.setAttribute('position', L.sun); sl.setAttribute('light', 'intensity', L.sunI); }
    },

    // 艙房和擺設要不要顯示（有 360 照片時全部藏起來）
    showRoom: function (on) {
      var t = THEME[this.themeName] || THEME.space, walls = on && t.walls;
      [this.wall, this.ceiling, this.trimTop, this.led, this.ceilLights, this.doorSign, this.doorFrame, this.corridor].concat(this.doors).forEach(function (e) { e.setAttribute('visible', walls); });
      this.spaceProps.setAttribute('visible', on && t.props === 'space');
      this.outerProps.setAttribute('visible', on && t.props === 'outer');
      this.meadowProps.setAttribute('visible', on && t.props === 'meadow');
      this.labProps.setAttribute('visible', on && t.props === 'lab');
      this.natureProps.setAttribute('visible', on && t.props === 'nature');
      this.floor.setAttribute('visible', on && !t.noFloor);
      this.ring.setAttribute('visible', on && !t.noFloor);
      this.lamps.forEach(function (l) { l.setAttribute('visible', walls); });
      if (this.gearLight) this.gearLight.parentNode.setAttribute('visible', on && t.props === 'space');
    },

    // 換成這一關的燈光顏色；燈先暗下來
    setStage: function (color, label) {
      this.accentColor = color;
      this.ring.setAttribute('material', 'color', color);
      this.led.setAttribute('material', 'color', color);
      this.doorSign.setAttribute('ui-panel', 'text', label || '');
      this.lamps.forEach(function (l) { l.setAttribute('material', 'color', '#333a52'); });
      if (this.ambient) this.ambient.setAttribute('light', { color: '#ffffff', intensity: this.baseAmbient });
    },

    // 答對：燈一盞盞亮、機器開始轉
    celebrate: function () {
      var self = this, c = this.accentColor;
      this.lamps.forEach(function (l, i) {
        setTimeout(function () { l.setAttribute('material', 'color', c); }, 90 * i);
      });
      if (this.ambient) {
        var b = this.baseAmbient, up = b < 0.2 ? 0.08 : 0.4;
        this.tw.add(900, function (e) { self.ambient.setAttribute('light', 'intensity', b + up * e); });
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
      this.hubEnv.setAttribute('visible', false);
      if (on && this.panoSrc !== src) pano.setAttribute('src', src);
      this.panoSrc = src || '';
      pano.setAttribute('visible', on);
      document.getElementById('sky').setAttribute('visible', !on);
      document.getElementById('stars').setAttribute('visible', !on && (themeName || 'space') === 'space');
      if (themeName) this.themeName = THEME[themeName] ? themeName : 'space';
      this.showRoom(!on);
    },

    // 首頁的傳送門大廳：藏起艙房，只留平台和星空
    hub: function () {
      this.setPano('', 'space');
      this.showRoom(false);
      this.hubEnv.setAttribute('visible', true);
    },

    setMap: function (text) { if (this.wrist) this.wrist.setAttribute('ui-panel', 'text', text); }
  };

  window.VRWorld = W;
})();
