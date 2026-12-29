// 點陣風格試看版：網址加上 ?style=pixel 才會啟用，只改太空站艙房的外觀
// 貼圖都是程式畫的小方格圖（不用外部素材），放大時保持一格一格的像素
(function () {
  var on = false;
  try { on = /^(pixel|px|8bit)$/i.test(new URLSearchParams(location.search).get('style') || ''); } catch (e) { on = false; }

  // 固定的亂數，每次畫出來都一樣
  function rng(seed) { var s = seed >>> 0; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  function canvas(id, w, h, draw) {
    var c = document.createElement('canvas');
    c.id = id; c.width = w; c.height = h; c.className = 'px-tex'; c.style.display = 'none';
    var g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    function px(x, y, col, ww, hh) { g.fillStyle = col; g.fillRect(x, y, ww || 1, hh || 1); }
    draw(px, g);
    return c;
  }

  // 一塊有斜面的板子：左上亮、右下暗
  function plate(px, x, y, w, h, base, light, dark) {
    px(x, y, base, w, h);
    px(x, y, light, w, 1); px(x, y, light, 1, h);
    px(x, y + h - 1, dark, w, 1); px(x + w - 1, y, dark, 1, h);
  }
  function rivet(px, x, y, dark, light) { px(x, y, dark, 2, 2); px(x, y, light); }
  function noise(px, x, y, w, h, col, amount, r) {
    for (var j = y; j < y + h; j++) for (var i = x; i < x + w; i++) if (r() < amount) px(i, j, col);
  }

  var DRAW = {
    // 牆：上面一塊平板，下面一塊有通風口
    'px-wall': [32, 32, function (px) {
      var r = rng(7), B = '#8e9ab0', L = '#b7c1d1', D = '#5b6680', K = '#3a4258';
      plate(px, 0, 0, 32, 14, B, L, D);
      plate(px, 0, 14, 32, 18, B, L, D);
      noise(px, 1, 1, 30, 12, '#9aa6bb', 0.12, r);
      noise(px, 1, 15, 30, 16, '#8592a8', 0.12, r);
      [[2, 2], [28, 2], [2, 10], [28, 10], [2, 16], [28, 16], [2, 28], [28, 28]].forEach(function (p) { rivet(px, p[0], p[1], K, L); });
      for (var v = 0; v < 4; v++) { px(9, 19 + v * 3, K, 14, 1); px(9, 20 + v * 3, L, 14, 1); }
      px(6, 6, '#4f8cff', 3, 2); px(10, 6, '#39d98a', 2, 2);   // 小指示燈
    }],
    // 天花板：淺色的格子板
    'px-ceil': [32, 32, function (px) {
      var r = rng(11);
      for (var y = 0; y < 2; y++) for (var x = 0; x < 2; x++) plate(px, x * 16, y * 16, 16, 16, '#a8b2c3', '#cdd4df', '#6f7a90');
      noise(px, 0, 0, 32, 32, '#9ca7b9', 0.08, r);
      rivet(px, 7, 7, '#4a5468', '#e1e6ee'); rivet(px, 23, 23, '#4a5468', '#e1e6ee');
    }],
    // 地板：深色金屬格柵
    'px-floor': [32, 32, function (px) {
      var r = rng(3), B = '#4d5566', L = '#6e7789', D = '#2f3542', H = '#1d212b';
      plate(px, 0, 0, 32, 32, B, L, D);
      noise(px, 1, 1, 30, 30, '#555e70', 0.15, r);
      for (var y = 0; y < 5; y++) for (var x = 0; x < 5; x++) {
        px(4 + x * 5, 4 + y * 5, H, 3, 3);
        px(4 + x * 5, 4 + y * 5, D, 3, 1);
      }
      px(0, 15, '#c9a23a', 32, 1);   // 黃色的分隔線
    }],
    // 金屬：淺灰色，可以用 color 染成別的顏色
    'px-metal': [16, 16, function (px) {
      var r = rng(5);
      plate(px, 0, 0, 16, 16, '#c3c8cf', '#eef0f3', '#7d848f');
      plate(px, 3, 3, 10, 10, '#b4bac3', '#d9dde2', '#8a919c');
      noise(px, 1, 1, 14, 14, '#aab0b9', 0.1, r);
      rivet(px, 1, 1, '#6b727d', '#ffffff'); rivet(px, 13, 13, '#6b727d', '#ffffff');
    }],
    // 實驗室的牆：上面米白色牆面、中間一條藍線、下面淺綠色的磁磚
    'px-labwall': [32, 32, function (px) {
      var r = rng(13);
      px(0, 0, '#eee8d8', 32, 17);
      noise(px, 0, 0, 32, 17, '#e4ddca', 0.18, r);
      px(0, 17, '#3f6fb0', 32, 2); px(0, 19, '#2c4f82', 32, 1);
      for (var y = 0; y < 3; y++) for (var x = 0; x < 4; x++) plate(px, x * 8, 20 + y * 4, 8, 4, '#bfe0d2', '#e1f2ea', '#8fb8a6');
      px(0, 31, '#6f8f82', 32, 1);
      px(31, 0, '#ddd5c0', 1, 17);   // 牆板的接縫
    }],
    // 實驗室天花板：白色格子板
    'px-labceil': [32, 32, function (px) {
      var r = rng(17);
      for (var y = 0; y < 2; y++) for (var x = 0; x < 2; x++) plate(px, x * 16, y * 16, 16, 16, '#f2f2ee', '#ffffff', '#c9c9c2');
      noise(px, 0, 0, 32, 32, '#e6e6e0', 0.1, r);
    }],
    // 木頭地板：一條一條的木板
    'px-wood': [32, 32, function (px) {
      var r = rng(19), C = ['#b9824a', '#a8743f', '#c48f55', '#ad7a44'];
      for (var y = 0; y < 4; y++) {
        px(0, y * 8, C[y], 32, 8);
        px(0, y * 8, '#d6a56c', 32, 1); px(0, y * 8 + 7, '#7a4f26', 32, 1);
        var cut = (y * 11 + 5) % 32; px(cut, y * 8, '#7a4f26', 1, 8);
        for (var k = 0; k < 10; k++) px(Math.floor(r() * 32), y * 8 + 2 + Math.floor(r() * 4), '#94612f', 2 + Math.floor(r() * 3), 1);
      }
    }],
    // 草地：兩三種綠色，零星的小花
    'px-grass': [32, 32, function (px) {
      var r = rng(23);
      px(0, 0, '#5a9c3e', 32, 32);
      noise(px, 0, 0, 32, 32, '#4c8a34', 0.28, r);
      noise(px, 0, 0, 32, 32, '#6db24a', 0.18, r);
      for (var k = 0; k < 14; k++) { var x = Math.floor(r() * 31), y = Math.floor(r() * 30); px(x, y, '#3f7a2c'); px(x, y + 1, '#3f7a2c'); }
      [[5, 7, '#f7f2f8'], [20, 4, '#f2c12e'], [26, 22, '#f7f2f8'], [11, 25, '#e8708a']].forEach(function (f) {
        px(f[0], f[1], f[2]); px(f[0] - 1, f[1] + 1, f[2]); px(f[0] + 1, f[1] + 1, f[2]); px(f[0], f[1] + 2, f[2]); px(f[0], f[1] + 1, '#f2c12e');
      });
    }],
    // 樹葉：給方塊樹用
    'px-leaf': [16, 16, function (px) {
      var r = rng(29);
      px(0, 0, '#3f8a3a', 16, 16);
      noise(px, 0, 0, 16, 16, '#2f6e2c', 0.3, r);
      noise(px, 0, 0, 16, 16, '#5aa64a', 0.2, r);
    }],
    // 樹幹
    'px-bark': [16, 16, function (px) {
      var r = rng(31);
      px(0, 0, '#7a5232', 16, 16);
      for (var x = 0; x < 16; x += 4) px(x, 0, '#5e3d24', 1, 16);
      noise(px, 0, 0, 16, 16, '#8c6140', 0.15, r);
    }],
    // 舷窗外：星空和一顆藍色星球
    'px-window': [32, 32, function (px) {
      var r = rng(21);
      px(0, 0, '#050816', 32, 32);
      for (var s = 0; s < 26; s++) px(Math.floor(r() * 32), Math.floor(r() * 32), r() < 0.3 ? '#9fc4ff' : '#ffffff');
      for (var y = 0; y < 32; y++) for (var x = 0; x < 32; x++) {
        var dx = x - 22, dy = y - 22, d = dx * dx + dy * dy;
        if (d < 100) {
          var col = d > 72 ? '#2b5fb8' : ((x * 7 + y * 3) % 11 < 4 ? '#3fa35a' : '#3f86e0');
          if (dx + dy < -6 && d < 72) col = (x * 7 + y * 3) % 11 < 4 ? '#5cc276' : '#68a8f0';
          px(x, y, col);
        }
      }
    }]
  };

  var made = false;
  function ensure() {
    if (made || !document.body) return;
    made = true;
    Object.keys(DRAW).forEach(function (id) { var d = DRAW[id]; document.body.appendChild(canvas(id, d[0], d[1], d[2])); });
    // 點陣貼圖放大時不要糊掉
    function sharp(t) {
      if (t && t.image && t.image.className === 'px-tex' && t.magFilter !== THREE.NearestFilter) {
        t.magFilter = THREE.NearestFilter;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.needsUpdate = true;
      }
    }
    var scene = document.querySelector('a-scene');
    if (scene) scene.addEventListener('materialtextureloaded', function (e) { sharp(e.detail && e.detail.texture); });
    // 保險：每兩秒再檢查一次場景裡的點陣貼圖（有些貼圖不會發出載入事件）
    setInterval(function () {
      var env = document.getElementById('world');
      if (!env || !env.object3D || !env.object3D.traverse) return;
      env.object3D.traverse(function (o) {
        var m = o.material; if (!m) return;
        (Array.isArray(m) ? m : [m]).forEach(function (mm) { sharp(mm.map); });
      });
    }, 2000);
  }

  function mat(id, rep, extra) {
    var m = { src: '#' + id, repeat: rep || '1 1', color: '#ffffff', roughness: 0.95, metalness: 0, flatShading: true };
    if (extra) Object.keys(extra).forEach(function (k) { m[k] = extra[k]; });
    return m;
  }

  window.VRPixel = {
    on: on,
    ensure: ensure,
    mat: mat,
    // 點陣版用比較少的邊，讓形狀變成一塊一塊的
    seg: function (smooth, blocky) { return on ? blocky : smooth; }
  };
})();
