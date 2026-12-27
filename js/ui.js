/*
 * ui.js：VR 裡的文字面板、按鈕、星空。
 * A-Frame 內建的文字不支援中文，所以這裡把字畫在畫布上再貼到面板。
 */
(function () {
  'use strict';
  var FONT = '"Noto Sans TC","Noto Sans CJK TC","PingFang TC","Microsoft JhengHei","Heiti TC",sans-serif';
  var PPM = 512; // 每公尺幾個像素，越大越清楚
  var NO_LINE_START = '，。！？、；：」』）》〉,.!?;:)%';

  function tokenize(para) {
    return para.match(/[A-Za-z0-9.,!?;:'"()\-+=%/_#@&*]+\s*|\s+|[\s\S]/gu) || [];
  }

  function wrap(ctx, text, maxW) {
    var lines = [];
    String(text).split('\n').forEach(function (para) {
      if (para === '') { lines.push(''); return; }
      var line = '';
      tokenize(para).forEach(function (tok) {
        var test = line + tok;
        var punct = tok.length === 1 && NO_LINE_START.indexOf(tok) >= 0;
        if (line !== '' && ctx.measureText(test.trimEnd()).width > maxW && !punct) {
          lines.push(line.trimEnd());
          line = tok.trimStart();
        } else {
          line = test;
        }
      });
      lines.push(line.trimEnd());
    });
    return lines;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  AFRAME.registerComponent('ui-panel', {
    schema: {
      text: { default: '' },
      width: { default: 1 },
      height: { default: 0.4 },
      bg: { default: '#18223d' },
      color: { default: '#ffffff' },
      border: { default: '' },
      fontSize: { default: 44 },
      bold: { default: false },
      align: { default: 'center' },
      valign: { default: 'middle' },
      opacity: { default: 0.94 },
      padding: { default: 0.05 },
      radius: { default: 0.04 }
    },
    init: function () {
      this.canvas = document.createElement('canvas');
      this.ctx = this.canvas.getContext('2d');
      this.material = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.FrontSide });
      this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.material);
      this.el.setObject3D('mesh', this.mesh);
    },
    makeTexture: function () {
      if (this.texture) this.texture.dispose();
      this.texture = new THREE.CanvasTexture(this.canvas);
      this.texture.colorSpace = THREE.SRGBColorSpace;
      this.texture.anisotropy = 4;
      this.material.map = this.texture;
      this.material.needsUpdate = true;
    },
    update: function () {
      var d = this.data, cv = this.canvas, ctx = this.ctx;
      var w = Math.max(16, Math.round(d.width * PPM)), h = Math.max(16, Math.round(d.height * PPM));
      var resized = cv.width !== w || cv.height !== h;
      cv.width = w; cv.height = h;
      this.mesh.scale.set(d.width, d.height, 1);

      ctx.clearRect(0, 0, w, h);
      var r = d.radius * PPM, lw = d.border ? 6 : 0;
      ctx.globalAlpha = d.opacity;
      ctx.fillStyle = d.bg;
      roundRect(ctx, lw / 2, lw / 2, w - lw, h - lw, r);
      ctx.fill();
      ctx.globalAlpha = 1;
      if (d.border) { ctx.lineWidth = lw; ctx.strokeStyle = d.border; ctx.stroke(); }

      var pad = d.padding * PPM, vpad = Math.min(pad, h * 0.1), maxW = w - pad * 2, maxH = h - vpad * 2;
      var size = d.fontSize, lines, lineH;
      for (; size >= 14; size -= 2) {
        ctx.font = (d.bold ? 'bold ' : '') + size + 'px ' + FONT;
        lines = wrap(ctx, d.text, maxW);
        lineH = size * 1.3;
        if (lines.length * lineH <= maxH) break;
      }
      ctx.fillStyle = d.color;
      ctx.textBaseline = 'middle';
      ctx.textAlign = d.align === 'left' ? 'left' : 'center';
      var total = lines.length * lineH;
      var y0 = d.valign === 'top' ? vpad : (h - total) / 2;
      var x = d.align === 'left' ? pad : w / 2;
      lines.forEach(function (ln, i) { ctx.fillText(ln, x, y0 + lineH * (i + 0.5)); });

      if (resized || !this.texture) this.makeTexture();
      else this.texture.needsUpdate = true;
    },
    remove: function () {
      this.el.removeObject3D('mesh');
      if (this.texture) this.texture.dispose();
      this.material.dispose();
      this.mesh.geometry.dispose();
    }
  });

  // 可以按的面板。按下時發出 press 事件。
  AFRAME.registerComponent('ui-button', {
    dependencies: ['ui-panel'],
    schema: {
      hover: { default: '#4f8cff' },
      disabled: { default: false }
    },
    // 光線指到時：只加白色外框、稍微放大，不改底色（底色變了代表「已開啟」，兩者不會搞混）
    // 每隻手把各算一次，兩隻都離開才恢復，所以不會卡在指到的樣子
    init: function () {
      var el = this.el, self = this;
      el.classList.add('clickable');
      this.base = el.getAttribute('ui-panel').bg;
      this.lastPress = 0;
      this.pointers = [];
      function key(evt) { var d = evt && evt.detail; return (d && (d.cursorEl || d.el)) || 'mouse'; }
      el.addEventListener('mouseenter', function (evt) {
        if (self.data.disabled) return;
        var k = key(evt);
        if (self.pointers.indexOf(k) < 0) self.pointers.push(k);
        self.showHover(true);
      });
      function leave(evt) {
        var i = self.pointers.indexOf(key(evt));
        if (i >= 0) self.pointers.splice(i, 1);
        if (!self.pointers.length) self.showHover(false);
      }
      el.addEventListener('mouseleave', leave);
      el.addEventListener('raycaster-intersected-cleared', leave);
      el.addEventListener('click', function () {
        var now = performance.now();
        if (self.data.disabled || now - self.lastPress < 250) return; // 兩隻手把同時按只算一次
        self.lastPress = now;
        el.emit('press');
      });
    },
    showHover: function (on) {
      if (on === !!this.hovered) return;
      this.hovered = on;
      var el = this.el;
      if (on) { this.baseBorder = el.getAttribute('ui-panel').border || ''; el.setAttribute('ui-panel', 'border', '#ffffff'); }
      else el.setAttribute('ui-panel', 'border', this.baseBorder || '');
      el.object3D.scale.set(on ? 1.05 : 1, on ? 1.05 : 1, on ? 1.05 : 1);
    },
    update: function (old) {
      if (old && old.disabled !== this.data.disabled) {
        this.pointers = []; this.showHover(false);
        if (this.data.disabled) this.el.classList.remove('clickable');
        else this.el.classList.add('clickable');
      }
    },
    remove: function () { this.pointers = []; }
  });

  // 太空場景的星星
  AFRAME.registerComponent('starfield', {
    schema: { count: { default: 900 }, radius: { default: 45 } },
    init: function () {
      var n = this.data.count, pos = new Float32Array(n * 3);
      for (var i = 0; i < n; i++) {
        var u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
        pos[i * 3] = s * Math.cos(t) * this.data.radius;
        pos[i * 3 + 1] = Math.abs(u) * this.data.radius * 0.9 + 2;
        pos[i * 3 + 2] = s * Math.sin(t) * this.data.radius;
      }
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      var m = new THREE.PointsMaterial({ color: 0xffffff, size: 0.18, sizeAttenuation: true });
      this.el.setObject3D('stars', new THREE.Points(g, m));
    },
    remove: function () { this.el.removeObject3D('stars'); }
  });

  // 慢慢旋轉（傳送門的旋渦）。用場景的 tick，戴上頭盔也會轉
  AFRAME.registerComponent('spin', {
    schema: { speed: { default: 0.8 } },
    tick: function (t, dt) { this.el.object3D.rotation.z += this.data.speed * (dt || 16) / 1000; }
  });
})();
