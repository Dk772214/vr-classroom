/*
 * core.js：讀取關卡資料、檢查格式、判斷答案。
 * 這個檔案不碰 VR 畫面，所以也能在電腦上用 node 測試。
 * 一般新增關卡不需要改這個檔。
 */
(function (root) {
  'use strict';

  // ---- 題型名稱：試算表可以寫中文，也可以寫英文 ----
  var TYPE_MAP = {
    '故事': 'story', '說明': 'story', 'story': 'story',
    '選擇': 'choice', '選擇題': 'choice', 'choice': 'choice',
    '排序': 'order', '順序': 'order', 'order': 'order',
    '分類': 'classify', 'classify': 'classify',
    '開關': 'switches', '電路開關': 'switches', 'switches': 'switches',
    '密碼': 'code', '密碼鎖': 'code', 'code': 'code',
    '接電路': 'wire', '動手接電路': 'wire', '電路': 'wire', 'wire': 'wire', 'circuit': 'wire',
    '配對': 'match', '連連看': 'match', 'match': 'match',
    '填空': 'fill', '克漏字': 'fill', 'fill': 'fill',
    '找位置': 'spot', '圖上找位置': 'spot', '找地點': 'spot', 'spot': 'spot',
    '觀察': 'explore', '探索': 'explore', '動手看': 'explore', 'explore': 'explore'
  };
  var TYPE_LABEL = { story: '故事', choice: '選擇', order: '排序', classify: '分類', switches: '開關', code: '密碼', wire: '接電路', match: '配對', fill: '填空', spot: '找位置', explore: '觀察' };

  // 學習：答錯不扣分、直接給提示；闖關：原本的解謎流程（預設）
  var MODE_MAP = { '學習': 'learn', '學習區': 'learn', '教學': 'learn', learn: 'learn', '闖關': 'challenge', '闖關區': 'challenge', '解謎': 'challenge', challenge: 'challenge' };
  var THEME_MAP = {
    '太空': 'space', '太空站': 'space', 'space': 'space',
    '實驗室': 'lab', 'lab': 'lab',
    '自然': 'nature', '森林': 'nature', '戶外': 'nature', '操場': 'nature', 'nature': 'nature',
    '外太空': 'outer', '宇宙': 'outer', '太空中': 'outer', 'outer': 'outer',
    '草叢': 'meadow', '草地': 'meadow', '昆蟲世界': 'meadow', 'meadow': 'meadow'
  };

  // ---- 3D 模型：寫在「模型」欄。每個模型有幾種「狀態」可以切換或點選 ----
  var MODELS = {
    moon: { label: '月相', names: ['月相', '月亮', '月球', 'moon'],
      states: ['新月', '眉月', '上弦月', '盈凸月', '滿月', '虧凸月', '下弦月', '殘月'], views: ['從上面看'] },
    orrery: { label: '日地月', names: ['日地月', '日地月模型', '公轉自轉', '公轉', '太陽地球月亮', 'orrery'],
      states: ['新月', '眉月', '上弦月', '盈凸月', '滿月', '虧凸月', '下弦月', '殘月'] },
    insect: { label: '昆蟲', names: ['昆蟲', '蜜蜂', '螞蟻', '昆蟲構造', 'insect', 'bee', 'ant'],
      states: ['頭', '胸', '腹', '腳', '觸角', '翅膀'], views: ['蜜蜂', '螞蟻', '比一比'] },
    sun: { label: '太陽位置', names: ['太陽位置', '太陽', '影子', '竿影', 'sun'],
      states: ['上午7點', '上午9點', '中午12點', '下午3點', '下午5點'], views: ['春分', '夏至', '秋分', '冬至'] },
    circuit: { label: '電路實驗台', names: ['電路實驗台', '電路', '電路板', 'circuit'],
      states: ['空白', '串聯', '並聯', '電池串聯', '電池並聯'] }
  };
  var MODEL_KEY = {};
  Object.keys(MODELS).forEach(function (k) { MODELS[k].names.forEach(function (n) { MODEL_KEY[n] = k; }); });
  // 把老師寫的狀態對到模型的名稱：「上弦」→「上弦月」、「9點」→「上午9點」、「中午」→「中午12點」
  function resolveState(model, text) {
    var m = MODELS[model], t = String(text || '').replace(/\s/g, '').replace(/時$/, '點').replace(/：/g, '');
    if (!m || !t) return '';
    if (m.states.indexOf(t) >= 0) return t;
    if ((m.views || []).indexOf(t) >= 0) return t;   // 學習區的起始畫面（例如 螞蟻、夏至、從上面看）
    if (model === 'sun') {
      var h = parseInt(t.replace(/[^0-9]/g, ''), 10);
      if (/中午|正午/.test(t)) h = 12;
      if (!isNaN(h)) {
        if (h > 12) h -= 12;
        var hit = m.states.filter(function (st) { return parseInt(st.replace(/[^0-9]/g, ''), 10) === h; });
        if (hit.length === 1) return hit[0];
      }
    }
    var c = m.states.concat(m.views || []).filter(function (st) { return st.indexOf(t) >= 0 || t.indexOf(st) >= 0; });
    return c.length === 1 ? c[0] : '';
  }

  // ---- 試算表欄位名稱（第一列） ----
  var HEADER_MAP = {
    '任務代號': 'missionId', '任務名稱': 'missionTitle', '科目': 'subject', '年級': 'grade',
    '單元': 'unit', '任務開場': 'intro', '任務結尾': 'ending', '場景': 'theme',
    '關卡順序': 'order', '題型': 'type', '關卡標題': 'title', '故事': 'story',
    '題目': 'prompt', '選項': 'options', '答案': 'answer', '提示': 'hint',
    '答對說明': 'success', '答錯提示': 'failMessage', '圖片': 'image',
    '艙名': 'module', '線索': 'clue', '線索位置': 'cluePos', '燈光顏色': 'light',
    '360照片': 'pano', '360 照片': 'pano', '360度照片': 'pano', '360 度照片': 'pano', '反思題': 'reflect', '傳送門圖片': 'portal', '模式': 'mode', '類型': 'mode',
    '模型': 'model', '3D模型': 'model', '3D 模型': 'model', '模型狀態': 'modelState',
    '抽題數': 'draw', '每次抽幾題': 'draw', '題庫': 'pool', '草稿': 'draft'
  };

  var CLUE_POS = {
    '後面': 'back', '背後': 'back', '後方': 'back', 'back': 'back',
    '上面': 'up', '天花板': 'up', '上方': 'up', 'up': 'up',
    '左邊': 'left', '左方': 'left', 'left': 'left',
    '右邊': 'right', '右方': 'right', 'right': 'right',
    '地板': 'floor', '下面': 'floor', '下方': 'floor', 'floor': 'floor'
  };
  var CLUE_ORDER = ['left', 'right', 'up', 'floor', 'back'];
  var COLOR_NAMES = {
    '紅': '#ff5a4e', '紅色': '#ff5a4e', '橙': '#ff9a3c', '橘': '#ff9a3c', '橘色': '#ff9a3c', '黃': '#ffd84a', '黃色': '#ffd84a',
    '綠': '#4ee08a', '綠色': '#4ee08a', '青': '#3fd0c9', '青色': '#3fd0c9', '藍': '#4f8cff', '藍色': '#4f8cff',
    '紫': '#b07cff', '紫色': '#b07cff', '白': '#f2f4ff', '白色': '#f2f4ff', '粉紅': '#ff8fc8', '粉紅色': '#ff8fc8'
  };
  var PALETTE = ['#4f8cff', '#3fd0c9', '#ffd84a', '#ff9a3c', '#b07cff', '#4ee08a', '#ff8fc8'];

  var LIMITS = { choice: 6, order: 8, classify: 8, switches: 6, wire: 6, match: 5, fill: 8 };
  var BLANK = /＿{2,}|_{2,}/g;

  function str(v) { return v === undefined || v === null ? '' : String(v).trim(); }
  function isYes(v) { return v === true || /^(是|題庫|要|y|yes|1|v|✓|✔|○|o)$/i.test(str(v)); }

  function splitList(v) {
    if (Array.isArray(v)) return v;
    return str(v).split(/\s*[|｜\n]\s*/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  // ---- CSV 解析（Google 試算表「發布到網路」輸出的格式） ----
  function parseCSV(text) {
    text = String(text).replace(/^\uFEFF/, '');
    var rows = [], row = [], field = '', inQuotes = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (inQuotes) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; } else { inQuotes = false; }
        } else { field += c; }
      } else if (c === '"') { inQuotes = true; }
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); rows.push(row); row = []; field = '';
      } else { field += c; }
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  // 把試算表的每一列（一列 = 一關）組成任務
  function rowsToData(rows) {
    if (!rows.length) return { missions: [] };
    var keys = rows[0].map(function (h) { var t = str(h); return HEADER_MAP[t] || t; });
    var missions = [], byId = {}, lastId = '';
    for (var r = 1; r < rows.length; r++) {
      var cells = rows[r];
      if (!cells.some(function (c) { return str(c) !== ''; })) continue;
      var o = {};
      keys.forEach(function (k, i) { o[k] = str(cells[i]); });
      var id = o.missionId || o.missionTitle || lastId;
      if (!id) id = 'mission-' + (missions.length + 1);
      lastId = id;
      var m = byId[id];
      if (!m) {
        m = byId[id] = { id: id, title: '', stages: [], _row: r + 1 };
        missions.push(m);
      }
      ['missionTitle:title', 'subject', 'grade', 'unit', 'intro', 'ending', 'theme', 'reflect', 'portal', 'mode', 'draw'].forEach(function (pair) {
        var p = pair.split(':'), from = p[0], to = p[1] || p[0];
        if (!m[to] && o[from]) m[to] = o[from];
      });
      m.stages.push({
        _row: r + 1, _seq: m.stages.length,
        order: o.order, type: o.type, title: o.title, story: o.story, prompt: o.prompt,
        options: o.options, answer: o.answer, hint: o.hint, success: o.success,
        failMessage: o.failMessage, image: o.image,
        module: o.module, clue: o.clue, cluePos: o.cluePos, light: o.light, pano: o.pano,
        model: o.model, modelState: o.modelState, pool: o.pool, draft: o.draft
      });
    }
    missions.forEach(function (m) {
      m.stages.sort(function (a, b) {
        var na = parseFloat(a.order), nb = parseFloat(b.order);
        var ha = !isNaN(na), hb = !isNaN(nb);
        if (ha && hb && na !== nb) return na - nb;
        if (ha !== hb) return ha ? -1 : 1;
        return a._seq - b._seq;
      });
    });
    return { missions: missions };
  }

  function toBool(v) {
    if (typeof v === 'boolean') return v;
    var s = str(v).toLowerCase();
    if (['開', '開啟', '打開', '接通', 'on', '1', 'true', '是', '亮', 'o'].indexOf(s) >= 0) return true;
    if (['關', '關閉', '關上', '斷開', 'off', '0', 'false', '否', '暗', 'x'].indexOf(s) >= 0) return false;
    return null;
  }

  // ---- 檢查一關的資料，轉成程式要用的格式 ----
  function normalizeStage(raw, where) {
    var errors = [], warnings = [];
    var typeKey = str(raw.type);
    var type = TYPE_MAP[typeKey] || TYPE_MAP[typeKey.toLowerCase()];
    if (!type) {
      errors.push(where + '：題型「' + typeKey + '」看不懂，請填 故事、選擇、排序、分類、開關、密碼、接電路、配對、填空、找位置 或 觀察。');
      return { stage: null, errors: errors, warnings: warnings };
    }
    var s = {
      type: type,
      title: str(raw.title) || TYPE_LABEL[type],
      story: str(raw.story),
      prompt: str(raw.prompt),
      hint: str(raw.hint),
      success: str(raw.success),
      failMessage: str(raw.failMessage),
      image: str(raw.image),
      clue: str(raw.clue),
      cluePos: CLUE_POS[str(raw.cluePos)] || CLUE_POS[str(raw.cluePos).toLowerCase()] || '',
      module: str(raw.module) || (/[：:]/.test(str(raw.title)) ? str(raw.title).split(/[：:]/)[0].trim() : ''),
      light: '',
      pano: str(raw.pano),
      model: '', modelState: '',
      pool: isYes(raw.pool),   // 「題庫」欄寫「是」：這題放進題庫，每次隨機抽
      draft: isYes(raw.draft)  // 「草稿」欄寫「是」：AI 幫忙出的題目，老師還沒審過
    };
    var mk = str(raw.model);
    if (mk) {
      s.model = MODEL_KEY[mk] || MODEL_KEY[mk.toLowerCase()] || '';
      if (!s.model) errors.push(where + '：模型「' + mk + '」看不懂，目前有：' + Object.keys(MODELS).map(function (k) { return MODELS[k].label; }).join('、') + '。');
    }
    if (s.model && str(raw.modelState)) {
      s.modelState = resolveState(s.model, raw.modelState);
      if (!s.modelState) warnings.push(where + '：模型狀態「' + str(raw.modelState) + '」看不懂，可以填 ' + MODELS[s.model].states.concat(MODELS[s.model].views || []).join('、') + '。');
    }
    if (s.model === 'insect' && !s.modelState && /螞蟻|^ant$/i.test(mk)) s.modelState = '螞蟻';
    var lt = str(raw.light);
    if (lt) {
      if (/^#[0-9a-f]{6}$/i.test(lt)) s.light = lt;
      else if (COLOR_NAMES[lt]) s.light = COLOR_NAMES[lt];
      else warnings.push(where + '：燈光顏色「' + lt + '」看不懂，可以填 紅、橙、黃、綠、青、藍、紫、白，或 #4f8cff 這種色碼。');
    }
    if (str(raw.cluePos) && !s.cluePos) warnings.push(where + '：線索位置「' + str(raw.cluePos) + '」看不懂，請填 後面、上面、左邊、右邊 或 地板。');
    var opts = splitList(raw.options !== undefined ? raw.options : (raw.items || raw.switches));

    function limit(n) {
      if (opts.length > n) {
        warnings.push(where + '：選項最多 ' + n + ' 個，多的 ' + (opts.length - n) + ' 個沒有顯示。');
        opts = opts.slice(0, n);
      }
    }

    if (type === 'story') {
      if (!s.story && !s.prompt) warnings.push(where + '：故事頁沒有內容。');
    } else if (type === 'choice') {
      limit(LIMITS.choice);
      if (opts.length < 2) errors.push(where + '：選擇題至少要 2 個選項（用 | 隔開）。');
      var a = str(raw.answer), idx = -1;
      if (/^\d+$/.test(a)) idx = parseInt(a, 10) - 1;
      else idx = opts.indexOf(a);
      if (opts.length >= 2 && (idx < 0 || idx >= opts.length)) {
        errors.push(where + '：答案「' + a + '」對不到選項。請填第幾個（1、2、3…）或和選項一模一樣的文字。');
      }
      s.options = opts.map(String); s.answerIndex = idx;
    } else if (type === 'order') {
      limit(LIMITS.order);
      if (opts.length < 2) errors.push(where + '：排序題至少要 2 個項目，請照正確順序填，用 | 隔開。');
      s.items = opts.map(String);
    } else if (type === 'classify') {
      limit(LIMITS.classify);
      var items = [], groups = Array.isArray(raw.groups) ? raw.groups.map(str) : [];
      opts.forEach(function (o) {
        var text, group;
        if (typeof o === 'object' && o) { text = str(o.text); group = str(o.group); }
        else {
          var p = String(o).split(/[=＝]/);
          text = str(p[0]); group = str(p.slice(1).join('='));
        }
        if (!group) errors.push(where + '：「' + text + '」沒有寫分到哪一類，格式是「鐵釘=良導體」。');
        if (group && groups.indexOf(group) < 0) groups.push(group);
        items.push({ text: text, group: group });
      });
      if (groups.length < 2) errors.push(where + '：分類題至少要有 2 種類別。');
      if (groups.length > 4) errors.push(where + '：分類題最多 4 種類別。');
      if (items.length < 2) errors.push(where + '：分類題至少要 2 張卡片。');
      s.items = items; s.groups = groups;
    } else if (type === 'switches') {
      limit(LIMITS.switches);
      if (opts.length < 1) errors.push(where + '：開關題要在「選項」寫開關名稱，用 | 隔開。');
      var ans = Array.isArray(raw.answer) ? raw.answer : splitList(String(raw.answer || '').replace(/[,，、]/g, '|'));
      var pattern = ans.map(toBool);
      if (pattern.length !== opts.length || pattern.some(function (b) { return b === null; })) {
        errors.push(where + '：開關題的答案要寫每個開關是「開」或「關」，數量要和開關一樣（例如 開|開|關）。');
      }
      s.switches = opts.map(String); s.pattern = pattern;
    } else if (type === 'wire') {
      limit(LIMITS.wire);
      var pieces = [], hasBattery = false, conductors = 0;
      opts.forEach(function (o) {
        var p = String(o).split(/[=＝]/), text = str(p[0]), kind = str(p.slice(1).join('='));
        // 康軒課本的說法是「電的良導體／不良導體」，舊的「導體／絕緣體」也照樣能用
        kind = { '良導體': '導體', '電的良導體': '導體', '不良導體': '絕緣體', '電的不良導體': '絕緣體' }[kind] || kind;
        if (['電池', '導體', '絕緣體'].indexOf(kind) < 0) {
          errors.push(where + '：「' + text + '」要寫成「名稱=電池」「名稱=良導體」或「名稱=不良導體」。');
        }
        if (kind === '電池') { if (hasBattery) errors.push(where + '：接電路題只能有 1 個電池。'); hasBattery = true; }
        if (kind === '導體') conductors++;
        pieces.push({ text: text, kind: kind });
      });
      var gaps = parseInt(str(raw.answer), 10);
      if (str(raw.answer) === '') gaps = 2;
      if (!(gaps >= 1 && gaps <= 3)) errors.push(where + '：接電路題的答案要填電路上有幾個缺口，1、2 或 3。');
      else if (conductors < gaps) errors.push(where + '：缺口有 ' + gaps + ' 個，但良導體只有 ' + conductors + ' 個，不夠接起來。');
      s.pieces = pieces; s.gaps = gaps; s.hasBattery = hasBattery;
    } else if (type === 'match') {
      limit(LIMITS.match);
      var pairs = [];
      opts.forEach(function (o) {
        var p = String(o).split(/[=＝]/), l = str(p[0]), r = str(p.slice(1).join('='));
        if (!l || !r) errors.push(where + '：配對要寫成「左邊=右邊」，例如「N=北」，用 | 隔開。');
        pairs.push({ left: l, right: r });
      });
      if (pairs.length < 2) errors.push(where + '：配對題至少要 2 組。');
      s.pairs = pairs;
    } else if (type === 'fill') {
      limit(LIMITS.fill);
      var answers = splitList(raw.answer);
      var blanks = (s.prompt.match(BLANK) || []).length;
      if (!blanks) errors.push(where + '：填空題的題目裡要用「＿＿」（兩個以上底線）標出空格。');
      else if (blanks !== answers.length) errors.push(where + '：題目有 ' + blanks + ' 個空格，但答案有 ' + answers.length + ' 個，數量要一樣。');
      var words = opts.length ? opts.map(String) : answers.slice();
      answers.forEach(function (a) { if (words.indexOf(a) < 0) errors.push(where + '：答案「' + a + '」不在選項裡。'); });
      s.answers = answers; s.words = words;
    } else if (type === 'explore') {
      if (!s.model) errors.push(where + '：觀察題要在「模型」欄填一個 3D 模型，例如 月相、昆蟲、太陽位置。');
      else {
        var want = splitList(raw.answer).map(function (a) { return resolveState(s.model, a); });
        splitList(raw.answer).forEach(function (a, i) { if (!want[i]) warnings.push(where + '：要看的「' + a + '」看不懂，可以填 ' + MODELS[s.model].states.join('、') + '。'); });
        want = want.filter(Boolean);
        s.targets = want.length ? want : MODELS[s.model].states.slice();
      }
    } else if (type === 'spot' && s.model) {
      s.targetState = resolveState(s.model, raw.answer);
      if (!s.targetState) errors.push(where + '：用模型的找位置題，答案要填 ' + MODELS[s.model].states.join('、') + ' 其中一個。');
    } else if (type === 'spot') {
      var nums = str(raw.answer).split(/[,，、\s]+/).filter(Boolean).map(Number);
      if (!s.image) errors.push(where + '：找位置題要在「圖片」欄放一張圖。');
      if (nums.length < 2 || nums.some(isNaN) || nums[0] < 0 || nums[0] > 100 || nums[1] < 0 || nums[1] > 100) {
        errors.push(where + '：找位置題的答案要寫目標在圖上的位置，例如「35,60」（從左邊算 35%、從上面算 60%）。可以在電腦開檢查頁點圖片查位置。');
      }
      s.target = { x: nums[0], y: nums[1], r: nums[2] > 0 ? nums[2] : 8 };
    } else if (type === 'code') {
      var code = str(raw.answer).replace(/\s/g, '');
      if (!/^\d{1,8}$/.test(code)) errors.push(where + '：密碼題的答案只能是 1 到 8 位數字。');
      s.code = code;
    }
    if (!s.prompt && type !== 'story' && !(type === 'explore' && s.story)) warnings.push(where + '：沒有寫題目，學生可能不知道要做什麼。');
    return { stage: errors.length ? null : s, errors: errors, warnings: warnings };
  }

  // ---- 檢查全部任務 ----
  function normalizeData(data) {
    var list = Array.isArray(data) ? data : (data && data.missions) || [];
    var out = [], problems = [];
    list.forEach(function (m, mi) {
      var name = str(m.title) || str(m.id) || ('第 ' + (mi + 1) + ' 個任務');
      var mission = {
        id: str(m.id) || ('mission-' + (mi + 1)),
        title: str(m.title) || name,
        subject: str(m.subject), grade: str(m.grade), unit: str(m.unit),
        intro: str(m.intro), ending: str(m.ending), reflect: splitList(m.reflect).map(String),
        portal: str(m.portal), draw: 0,
        mode: MODE_MAP[str(m.mode)] || MODE_MAP[str(m.mode).toLowerCase()] || 'challenge',
        theme: THEME_MAP[str(m.theme)] || THEME_MAP[str(m.theme).toLowerCase()] || 'space',
        stages: []
      };
      if (!str(m.title)) problems.push({ level: 'warn', text: '「' + name + '」沒有任務名稱。' });
      var clueCount = 0;
      (m.stages || []).forEach(function (st, si) {
        var where = '「' + name + '」第 ' + (si + 1) + ' 關' + (st._row ? '（試算表第 ' + st._row + ' 列）' : '');
        var r = normalizeStage(st, where);
        r.errors.forEach(function (t) { problems.push({ level: 'error', text: t }); });
        r.warnings.forEach(function (t) { problems.push({ level: 'warn', text: t }); });
        if (r.stage) {
          // 360 照片：空白就沿用上一關，寫「無」就不用照片
          var prev = mission.stages[mission.stages.length - 1];
          if (!r.stage.pano && prev) r.stage.pano = prev.pano;
          if (r.stage.pano === '無' || r.stage.pano === '不用') r.stage.pano = '';
          if (!r.stage.light) r.stage.light = PALETTE[mission.stages.length % PALETTE.length];
          if (r.stage.clue && !r.stage.cluePos) r.stage.cluePos = CLUE_ORDER[clueCount % CLUE_ORDER.length];
          if (r.stage.clue) clueCount++;
          mission.stages.push(r.stage);
        }
      });
      // 題庫：每次從題庫抽幾題（「抽題數」欄）
      var poolN = mission.stages.filter(function (st2) { return st2.pool; }).length, want = parseInt(str(m.draw).replace(/[^0-9]/g, ''), 10);
      if (poolN) {
        mission.draw = !want || want > poolN ? poolN : want;
        if (want > poolN) problems.push({ level: 'warn', text: '「' + name + '」抽題數 ' + want + ' 比題庫的 ' + poolN + ' 題多，先每次全部出。' });
        mission.stages.forEach(function (st2) { if (st2.pool && st2.clue) problems.push({ level: 'warn', text: '「' + name + '」題庫裡的「' + st2.title + '」有線索；題庫題不一定會抽到，線索最好放在固定的關卡。' }); });
      } else if (want) problems.push({ level: 'warn', text: '「' + name + '」有寫抽題數，可是沒有任何一題的「題庫」欄寫「是」。' });
      if (!mission.stages.length) {
        problems.push({ level: 'error', text: '「' + name + '」沒有可以玩的關卡，先不顯示。' });
      } else {
        out.push(mission);
      }
    });
    return { missions: out, problems: problems };
  }

  // 自動判斷是 JSON 還是 CSV
  function parseSource(text) {
    var t = String(text).replace(/^\uFEFF/, '').trim();
    if (t[0] === '{' || t[0] === '[') {
      var j = JSON.parse(t);
      // Apps Script 回傳的是試算表的每一列 { rows: [[...], [...]] }
      if (j && Array.isArray(j.rows)) return rowsToData(j.rows);
      if (j && j.error) throw new Error(j.error);
      return j;
    }
    return rowsToData(parseCSV(t));
  }

  // ---- 判斷答案 ----
  var check = {
    choice: function (s, i) { return i === s.answerIndex; },
    // 回傳 'next'（對，繼續）、'done'（全部排好）、'wrong'
    orderStep: function (s, doneCount, item) {
      if (item !== s.items[doneCount]) return 'wrong';
      return doneCount + 1 === s.items.length ? 'done' : 'next';
    },
    // 回傳 { unassigned: 數量, wrong: [索引] }
    classify: function (s, assigned) {
      var res = { unassigned: 0, wrong: [] };
      s.items.forEach(function (it, i) {
        if (!assigned[i]) res.unassigned++;
        else if (assigned[i] !== it.group) res.wrong.push(i);
      });
      return res;
    },
    switches: function (s, states) {
      return s.pattern.every(function (b, i) { return !!states[i] === b; });
    },
    code: function (s, input) { return String(input) === s.code; },
    match: function (s, leftIndex, rightText) { return s.pairs[leftIndex] && s.pairs[leftIndex].right === rightText; },
    fillStep: function (s, doneCount, word) {
      if (word !== s.answers[doneCount]) return 'wrong';
      return doneCount + 1 === s.answers.length ? 'done' : 'next';
    },
    // x、y 是點在圖上的位置（0～100，從左上角算）
    spot: function (s, x, y) { return Math.hypot(x - s.target.x, y - s.target.y) <= s.target.r; },
    // filled: { battery: 放進電池位置的種類（沒有電池位置就不用）, gaps: [每個缺口放的種類] }
    wire: function (s, filled) {
      if (s.hasBattery && filled.battery !== '電池') return false;
      if (!filled.gaps || filled.gaps.length !== s.gaps) return false;
      return filled.gaps.every(function (k) { return k === '導體'; });
    }
  };

  // 這一次要玩的關卡：固定的關卡照順序，題庫題隨機抽 draw 題、放在第一題題庫題的位置
  function drawStages(m, rand) {
    rand = rand || Math.random;
    var pool = m.stages.filter(function (s) { return s.pool; });
    if (!pool.length) return m.stages.slice();
    var pick = shuffled(pool, rand).slice(0, m.draw || pool.length), out = [], put = false;
    m.stages.forEach(function (s) {
      if (!s.pool) { out.push(s); return; }
      if (!put) { put = true; out = out.concat(pick); }
    });
    return out;
  }

  // 打亂順序，而且不和原本一樣
  function shuffled(arr, rand) {
    rand = rand || Math.random;
    var a = arr.slice();
    for (var tries = 0; tries < 10; tries++) {
      for (var i = a.length - 1; i > 0; i--) {
        var j = Math.floor(rand() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t;
      }
      if (a.length < 2 || a.some(function (v, k) { return v !== arr[k]; })) break;
    }
    return a;
  }

  var api = {
    TYPE_LABEL: TYPE_LABEL, BLANK: BLANK, MODELS: MODELS, resolveState: resolveState, parseCSV: parseCSV, rowsToData: rowsToData, normalizeStage: normalizeStage,
    normalizeData: normalizeData, parseSource: parseSource, check: check, shuffled: shuffled, drawStages: drawStages
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VRCore = api;
})(this);
