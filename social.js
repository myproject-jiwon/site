/* ==========================================================================
   블록 월드 3D — 6학년 2학기 사회 · 마인크래프트풍 복셀 1인칭 탐험
   - Three.js(CDN) 로 16×16 픽셀 텍스처를 입힌 복셀 월드(초원·숲·사막·설원·돌산)
   - Pointer Lock 1인칭 시점 + WASD/점프/채굴/설치, 모바일은 드래그 시점 + 조이스틱
   - 블록으로 만든 크리퍼·좀비·스켈레톤·엔더맨과 조우하면 6-2 사회 문제
   ========================================================================== */
(function () {
  'use strict';

  /* ---------------------------------------------------------------- 기본 */
  var THREE = window.THREE;
  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function rint(a, b) { return Math.floor(a + Math.random() * (b - a + 1)); }
  function dist2(ax, az, bx, bz) { var dx = ax - bx, dz = az - bz; return Math.sqrt(dx * dx + dz * dz); }
  function fmt(n) { return Math.round(n).toLocaleString('ko-KR'); }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  function hash2(x, z, s) {
    var n = Math.sin(x * 127.1 + z * 311.7 + s * 74.7) * 43758.5453;
    return n - Math.floor(n);
  }

  var SYNC = window.ArcanaSync || null;
  var BANK = window.SocialBank;
  var TOTAL_WAVES = 6;
  var QUIZ_TIME = 60;
  var DAY_LEN = 240;
  var HEART_MAX = 10;

  /* 월드 — 무한 청크 */
  var CH = 16;            // 청크 한 변(블록)
  var WH = 56;            // 월드 높이
  var SEA = 20;           // 해수면 높이
  var LOAD_R = 4;         // 플레이어 주변 로드 반경(청크)
  var KEEP_R = 6;         // 이보다 멀면 언로드
  var B = { AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, COBBLE: 4, LOG: 5, LEAVES: 6, SAND: 7, WATER: 8, ORE_E: 9, ORE_D: 10, SNOW: 11, BEDROCK: 12, BIRCH_LOG: 13, BIRCH_LEAVES: 14, CACTUS: 15, COAL_ORE: 16 };

  var chunks = {};        // "cx,cz" -> chunk
  var chunkMods = {};     // "cx,cz" -> { blockIndex: blockId }
  var buildQueue = [];
  var worldSeed = 1337;

  var BIOMES = {
    grass: { name: '초원', climate: '온대 기후', icon: '🌳' },
    forest: { name: '숲', climate: '온대 기후', icon: '🌲' },
    desert: { name: '사막', climate: '건조 기후', icon: '🏜️' },
    snow: { name: '설원', climate: '한대 기후', icon: '❄️' },
    stone: { name: '돌산', climate: '고산 지대', icon: '⛰️' },
    ocean: { name: '바다', climate: '해양', icon: '🌊' }
  };
  var BIOME_ID = { grass: 0, forest: 1, desert: 2, snow: 3, stone: 4, ocean: 5 };
  var BIOME_KEY = ['grass', 'forest', 'desert', 'snow', 'stone', 'ocean'];

  function chunkKey(cx, cz) { return cx + ',' + cz; }

  function getBlock(x, y, z) {
    if (y < 0 || y >= WH) return 0;
    var c = chunks[chunkKey(x >> 4, z >> 4)];
    if (!c) return 0;
    return c.blocks[(y * CH + (z & 15)) * CH + (x & 15)];
  }
  function setBlock(x, y, z, b) {
    if (y < 0 || y >= WH) return;
    var k = chunkKey(x >> 4, z >> 4);
    var c = chunks[k];
    if (!c) return;
    var idx = (y * CH + (z & 15)) * CH + (x & 15);
    c.blocks[idx] = b;
    var m = chunkMods[k];
    if (!m) m = chunkMods[k] = {};
    m[idx] = b;
  }
  function isSolid(b) { return b !== 0 && b !== B.WATER; }

  /* ---------------------------------------------------------------- 저장 */
  var save = { gold: 0, level: 1, mute: false, best: { score: 0, kills: 0, waves: 0 } };
  var profile = { name: '', group: '6-1' };
  var progress = {
    total: 0, first: 0, correct: 0, byUnit: {},
    bestScore: 0, bestLevel: 1, bestKills: 0, runs: 0, lastScore: 0, firstSeen: 0
  };
  var menuUnit = 'social';
  var PROFILE_KEY = 'voyage_profile_v1';
  var SAVE_KEY = 'voyage_save_v1';
  var STATS_KEY = 'voyage_stats_v1';

  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { } }

  function loadSave() {
    try {
      var o = JSON.parse(lsGet(SAVE_KEY) || '{}');
      if (o && typeof o === 'object') {
        save.gold = Math.max(0, Math.floor(Number(o.gold) || 0));
        save.level = Math.max(1, Math.floor(Number(o.level) || 1));
        save.mute = !!o.mute;
        if (o.best && typeof o.best === 'object') {
          save.best.score = Math.max(0, Math.floor(Number(o.best.score) || 0));
          save.best.kills = Math.max(0, Math.floor(Number(o.best.kills) || 0));
          save.best.waves = Math.max(0, Math.floor(Number(o.best.waves) || 0));
        }
      }
    } catch (e) { }
  }
  function persist() { lsSet(SAVE_KEY, JSON.stringify(save)); }

  function unitOk(v) { return v === 'soc1' || v === 'soc2' || v === 'soc3' || v === 'social'; }

  function loadProfile() {
    try {
      var o = JSON.parse(lsGet(PROFILE_KEY) || '{}');
      if (o && typeof o === 'object') {
        profile.name = String(o.name || '').slice(0, 12);
        profile.group = String(o.group || '6-1').slice(0, 6);
      }
    } catch (e) { }
    if (!/^6-[1-6]$/.test(profile.group)) profile.group = '6-1';
    var u = lsGet('voyage_unit');
    if (u && unitOk(u)) menuUnit = u;
  }
  function saveProfile() { lsSet(PROFILE_KEY, JSON.stringify(profile)); lsSet('voyage_unit', menuUnit); }

  function loadProgress() {
    try {
      var o = JSON.parse(lsGet(STATS_KEY) || '{}');
      if (!o || typeof o !== 'object') return;
      progress.total = Math.max(0, Math.floor(Number(o.total) || 0));
      progress.first = Math.max(0, Math.floor(Number(o.first) || 0));
      progress.correct = Math.max(0, Math.floor(Number(o.correct) || 0));
      progress.bestScore = Math.max(0, Math.floor(Number(o.bestScore) || 0));
      progress.bestLevel = Math.max(1, Math.floor(Number(o.bestLevel) || 1));
      progress.bestKills = Math.max(0, Math.floor(Number(o.bestKills) || 0));
      progress.runs = Math.max(0, Math.floor(Number(o.runs) || 0));
      progress.lastScore = Math.max(0, Math.floor(Number(o.lastScore) || 0));
      progress.firstSeen = Math.max(0, Math.floor(Number(o.firstSeen) || 0));
      if (o.byUnit && typeof o.byUnit === 'object') {
        for (var k in o.byUnit) {
          if (!Object.prototype.hasOwnProperty.call(o.byUnit, k)) continue;
          var u = o.byUnit[k];
          if (!u || typeof u !== 'object') continue;
          progress.byUnit[k] = {
            total: Math.max(0, Math.floor(Number(u.total) || 0)),
            first: Math.max(0, Math.floor(Number(u.first) || 0)),
            correct: Math.max(0, Math.floor(Number(u.correct) || 0))
          };
        }
      }
    } catch (e) { }
  }
  function saveProgress() { lsSet(STATS_KEY, JSON.stringify(progress)); }

  /* ---------------------------------------------------------------- 소리 */
  var Sound = (function () {
    var actx = null, master = null, on = !save.mute;
    function ensure() {
      if (actx) return actx;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        actx = new AC();
        master = actx.createGain();
        master.gain.value = 0.24;
        master.connect(actx.destination);
      } catch (e) { actx = null; }
      return actx;
    }
    function tone(type, f0, f1, dur, vol, delay) {
      if (!on) return;
      var ac = ensure();
      if (!ac) return;
      if (ac.state === 'suspended') { try { ac.resume(); } catch (e) { } }
      var t0 = ac.currentTime + (delay || 0);
      var osc = ac.createOscillator(), g = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(30, f0), t0);
      if (f1 && f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g); g.connect(master);
      osc.start(t0); osc.stop(t0 + dur + 0.02);
    }
    return {
      setOn: function (v) { on = !!v; save.mute = !on; persist(); updateMute(); },
      getOn: function () { return on; },
      dig: function () { tone('square', 190, 130, 0.05, 0.045); },
      breakB: function () { tone('square', 260, 90, 0.13, 0.07); tone('triangle', 150, 70, 0.16, 0.05, 0.03); },
      place: function () { tone('square', 230, 300, 0.06, 0.055); },
      step: function () { tone('triangle', 110, 85, 0.03, 0.02); },
      pop: function () { tone('sine', 520, 780, 0.08, 0.06); },
      coin: function () { tone('sine', 880, 1320, 0.09, 0.06); tone('sine', 1320, 1560, 0.1, 0.045, 0.08); },
      hurt: function () { tone('sawtooth', 210, 90, 0.24, 0.09); },
      hiss: function () { tone('square', 900, 1400, 0.32, 0.03); },
      boom: function () { tone('sawtooth', 130, 40, 0.5, 0.12); tone('square', 90, 30, 0.45, 0.07, 0.02); },
      arrow: function () { tone('triangle', 700, 320, 0.07, 0.045); },
      lvup: function () { tone('sine', 660, 880, 0.1, 0.07); tone('sine', 880, 1180, 0.12, 0.06, 0.08); tone('sine', 1180, 1480, 0.14, 0.05, 0.18); },
      ok: function () { tone('sine', 640, 960, 0.12, 0.08); tone('sine', 960, 1280, 0.14, 0.06, 0.09); },
      no: function () { tone('square', 300, 150, 0.22, 0.07); },
      wave: function () { tone('sine', 520, 780, 0.16, 0.07); tone('sine', 780, 1040, 0.2, 0.06, 0.12); },
      lose: function () { tone('sawtooth', 300, 80, 0.7, 0.1); }
    };
  })();

  function updateMute() {
    var b = $('vh-mute');
    if (b) b.textContent = Sound.getOn() ? '🔊' : '🔇';
  }

  /* ---------------------------------------------------------------- 동기화 */
  var adminRevision = 0, adminPollBusy = false, adminTimer = null, hbTimer = null, pubTimer = null;
  var exitSent = false;

  function pidSocial() { return (SYNC ? SYNC.pid() : 'local') + ':soc'; }

  function unitInfo() {
    if (menuUnit === 'social') return { id: 'social', name: '사회 전체 단원' };
    var u = BANK.unitById(menuUnit);
    return u ? { id: u.id, name: u.no + '. ' + u.name } : { id: 'social', name: '사회 전체 단원' };
  }
  function isLive(st) { return st === 'play' || st === 'quiz' || st === 'reward' || st === 'pause'; }

  function currentRecord() {
    var st = R ? R.state : 'menu';
    var unit = unitInfo();
    var live = isLive(st);
    return {
      id: pidSocial(),
      name: profile.name || '이름 없음',
      classCode: profile.group || '',
      className: '탐험가',
      subject: 'social',
      unit: unit.id,
      unitName: unit.name,
      status: live ? 'playing' : (st === 'result' ? 'ended' : 'menu'),
      level: save.level,
      gold: save.gold,
      adminRevision: adminRevision,
      survivalTime: R ? Math.round(R.t) : 0,
      kills: R ? R.kills : 0,
      score: R ? Math.round(R.score) : 0,
      questionsSolved: progress.total,
      firstTryCorrect: progress.first,
      totalCorrect: progress.correct,
      unitStats: progress.byUnit,
      lastHeartbeat: Date.now(),
      bestScore: progress.bestScore,
      bestTime: R ? Math.round(R.t) : 0,
      bestLevel: progress.bestLevel,
      bestKills: progress.bestKills,
      runs: progress.runs,
      firstSeen: progress.firstSeen || Date.now()
    };
  }

  function setBadge(kind) {
    var el = $('v-live');
    if (!el) return;
    var map = {
      ok: ['<i></i>실시간 연결됨', 'on'],
      local: ['<i></i>로컬 모드', 'on'],
      error: ['<i></i>서버 연결 안 됨', 'err'],
      idle: ['<i></i>연결 확인 중', '']
    };
    var m = map[kind] || map.idle;
    el.className = 'v-live ' + m[1];
    el.innerHTML = m[0];
  }

  function publish() {
    if (!SYNC || !profile.name) return;
    var rec = currentRecord();
    try { SYNC.localPut(rec); } catch (e) { }
    if (!SYNC.config().configured) { setBadge('local'); return; }
    SYNC.upsertPlayer(rec).then(function () { setBadge('ok'); }, function () { setBadge('error'); });
  }
  function schedulePublish(ms) {
    if (pubTimer) clearTimeout(pubTimer);
    pubTimer = setTimeout(function () { pubTimer = null; publish(); }, ms || 1000);
  }
  function logEvent(type, details) {
    if (!SYNC || !profile.name) return;
    try { SYNC.logEvent(profile.name, profile.group, type, details).then(null, function () { }); } catch (e) { }
  }
  function logQuiz(prob, chosen, firstTry) {
    if (!SYNC || !profile.name) return;
    try {
      SYNC.logQuiz({
        playerId: pidSocial(), name: profile.name, classCode: profile.group,
        subject: 'social', unit: prob.unit,
        question: probText(prob), chosen: chosen || '',
        correct: probCorrectText(prob), firstTry: !!firstTry
      }).then(null, function () { });
    } catch (e) { }
  }
  function pullAdmin() {
    if (!SYNC || !SYNC.config().configured || adminPollBusy || typeof SYNC.getPlayerControl !== 'function') return;
    adminPollBusy = true;
    SYNC.getPlayerControl(pidSocial()).then(function (control) {
      if (control && control.adminRevision > adminRevision) {
        adminRevision = control.adminRevision;
        save.gold = Math.max(0, Math.floor(control.gold));
        save.level = Math.max(1, Math.floor(control.level));
        persist();
        if (R) {
          R.level = Math.max(R.level, save.level);
          if (isLive(R.state)) {
            if (control.kills > R.kills) R.kills = control.kills;
            if (control.score > R.score) R.score = control.score;
          }
        }
        var boosted = Math.max(control.score || 0, control.bestScore || 0);
        if (boosted > progress.bestScore) progress.bestScore = boosted;
        if (boosted > progress.lastScore) progress.lastScore = boosted;
        saveProgress();
        updateHud();
        updateRecordLine();
        schedulePublish(400);
      }
    }, function () { }).then(function () { adminPollBusy = false; }, function () { adminPollBusy = false; });
  }
  function sendExit() {
    if (exitSent || !SYNC || !profile.name) return;
    if (!R || !isLive(R.state)) return;
    exitSent = true;
    var rec = currentRecord();
    rec.status = 'ended';
    rec.lastHeartbeat = Date.now();
    try { SYNC.localPut(rec); } catch (e) { }
    if (!SYNC.config().configured) return;
    try { SYNC.endPlayer(rec).then(null, function () { }); } catch (e) { }
  }

  /* ---------------------------------------------------------------- 텍스처 */
  var ATLAS_COLS = 8, ATLAS_ROWS = 3, TPX = 16;
  var TEX_LIST = ['grass_top', 'grass_side', 'dirt', 'stone', 'cobble', 'log_side', 'log_top', 'leaves',
    'sand', 'water', 'ore_emerald', 'ore_diamond', 'snow', 'bedrock',
    'birch_log_side', 'birch_log_top', 'birch_leaves', 'cactus_side', 'coal_ore'];
  var TEX_FILES = {
    grass_top: 'textures/grass_top.png',
    grass_side: 'textures/grass_side.png',
    dirt: 'textures/dirt.png',
    stone: 'textures/stone.png',
    cobble: 'textures/cobblestone.png',
    log_side: 'textures/oak_log_side.png',
    log_top: 'textures/oak_log_top.png',
    leaves: 'textures/oak_leaves.png',
    sand: 'textures/sand.png',
    water: 'textures/water.png',
    ore_emerald: 'textures/ore_emerald.png',
    ore_diamond: 'textures/ore_diamond.png',
    snow: 'textures/snow.png',
    bedrock: 'textures/bedrock.png',
    birch_log_side: 'textures/birch_log_side.png',
    birch_log_top: 'textures/birch_log_top.png',
    birch_leaves: 'textures/birch_leaves.png',
    cactus_side: 'textures/cactus_side.png',
    coal_ore: 'textures/coal_ore.png'
  };
  var atlasCanvas = null;
  var atlasTex = null;
  var texReady = false;
  var texFail = 0;

  function tileIndex(name) {
    for (var i = 0; i < TEX_LIST.length; i++) if (TEX_LIST[i] === name) return i;
    return 3;
  }

  /* 텍스처를 못 불러왔을 때 쓰는 최소 그림 */
  function fallbackTile(g, x, y, name) {
    var colors = {
      grass_top: ['#5aa737', '#68b642', '#4e8c2e'],
      grass_side: ['#8a5a34', '#7a4f2c', '#6b9b3a'],
      dirt: ['#8a5a34', '#7a4f2c', '#96653c'],
      stone: ['#8d8d8d', '#7e7e7e', '#9c9c9c'],
      cobble: ['#8f8f8f', '#6f6f6f', '#a4a4a4'],
      log_side: ['#6d4726', '#85562e', '#57391d'],
      log_top: ['#a8763f', '#8a5a34', '#6d4726'],
      leaves: ['#3f8b2e', '#2f6b24', '#4fa03a'],
      sand: ['#e3d39b', '#eddfab', '#d6c286'],
      water: ['#3b82bd', '#2f6fa8', '#5aa8de'],
      ore_emerald: ['#8d8d8d', '#35e07e', '#7e7e7e'],
      ore_diamond: ['#8d8d8d', '#5ff0ff', '#7e7e7e'],
      snow: ['#eef5fc', '#dbe8f4', '#ffffff'],
      bedrock: ['#2a2a2a', '#151515', '#4a4a4a']
    }[name] || ['#888888'];
    for (var yy = 0; yy < TPX; yy++) {
      for (var xx = 0; xx < TPX; xx++) {
        g.fillStyle = colors[Math.floor(hash2(xx, yy, 7) * colors.length)];
        g.fillRect(x + xx, y + yy, 1, 1);
      }
    }
  }

  function loadTextures(done) {
    atlasCanvas = makeCanvas(ATLAS_COLS * TPX, ATLAS_ROWS * TPX);
    var g = atlasCanvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    var pending = TEX_LIST.length;
    texFail = 0;

    function finish() {
      pending--;
      if (pending > 0) return;
      texReady = true;
      atlasTex = new THREE.CanvasTexture(atlasCanvas);
      atlasTex.magFilter = THREE.NearestFilter;
      atlasTex.minFilter = THREE.NearestFilter;
      atlasTex.generateMipmaps = false;
      atlasTex.colorSpace = THREE.SRGBColorSpace;
      atlasTex.wrapS = THREE.ClampToEdgeWrapping;
      atlasTex.wrapT = THREE.ClampToEdgeWrapping;
      if (done) done();
    }

    for (var i = 0; i < TEX_LIST.length; i++) {
      (function (idx) {
        var name = TEX_LIST[idx];
        var tx = (idx % ATLAS_COLS) * TPX, ty = Math.floor(idx / ATLAS_COLS) * TPX;
        var img = new Image();
        img.onload = function () {
          g.imageSmoothingEnabled = false;
          g.clearRect(tx, ty, TPX, TPX);
          g.drawImage(img, 0, 0, img.width, img.height, tx, ty, TPX, TPX);
          finish();
        };
        img.onerror = function () {
          texFail++;
          fallbackTile(g, tx, ty, name);
          finish();
        };
        img.src = TEX_FILES[name];
      })(i);
    }
  }

  function tileUV(tile, uvx, uvy) {
    var col = tile % ATLAS_COLS, row = Math.floor(tile / ATLAS_COLS);
    var u0 = col / ATLAS_COLS, u1 = (col + 1) / ATLAS_COLS;
    var v1 = 1 - row / ATLAS_ROWS, v0 = 1 - (row + 1) / ATLAS_ROWS;
    return [u0 + uvx * (u1 - u0), v0 + uvy * (v1 - v0)];
  }

  function tileFor(b, face) {
    /* face: 0 +X, 1 -X, 2 +Y(위), 3 -Y(아래), 4 +Z, 5 -Z */
    switch (b) {
      case B.GRASS: return face === 2 ? 0 : (face === 3 ? 2 : 1);
      case B.DIRT: return 2;
      case B.STONE: return 3;
      case B.COBBLE: return 4;
      case B.LOG: return (face === 2 || face === 3) ? 6 : 5;
      case B.LEAVES: return 7;
      case B.SAND: return 8;
      case B.WATER: return 9;
      case B.ORE_E: return 10;
      case B.ORE_D: return 11;
      case B.SNOW: return 12;
      case B.BEDROCK: return 13;
      case B.BIRCH_LOG: return (face === 2 || face === 3) ? 15 : 14;
      case B.BIRCH_LEAVES: return 16;
      case B.CACTUS: return 17;
      case B.COAL_ORE: return 18;
    }
    return 3;
  }

  /* ---------------------------------------------------------------- 월드 생성 */
  /* ---------------------------------------------------------------- 노이즈 */
  function ihash(x, z, s) {
    var h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = h ^ (h >>> 16);
    return (h >>> 0) / 4294967296;
  }
  function vnoise(x, z, s) {
    var xi = Math.floor(x), zi = Math.floor(z);
    var xf = x - xi, zf = z - zi;
    var u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    var a = ihash(xi, zi, s), b = ihash(xi + 1, zi, s);
    var c = ihash(xi, zi + 1, s), d = ihash(xi + 1, zi + 1, s);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }
  function fbm(x, z, s, oct) {
    var sum = 0, amp = 0.6, freq = 1, norm = 0;
    var n = oct || 3;
    for (var i = 0; i < n; i++) {
      sum += vnoise(x * freq, z * freq, s + i * 17) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.07;
    }
    return sum / norm;
  }

  /* 높이 · 바이옴 (좌표만으로 결정되는 끝없는 지형) */
  function terrainHeight(x, z) {
    var cont = fbm(x * 0.0042, z * 0.0042, worldSeed + 11, 4);
    var hills = fbm(x * 0.021, z * 0.021, worldSeed + 23, 3);
    var mtn = fbm(x * 0.0075, z * 0.0075, worldSeed + 37, 3);
    var h = 4 + cont * 30 + hills * 9;
    if (mtn > 0.63) h += (mtn - 0.63) * 110;
    return clamp(Math.floor(h), 2, WH - 10);
  }
  function biomeFor(x, z, h) {
    if (h <= SEA) return 'ocean';
    var temp = fbm(x * 0.006, z * 0.006, worldSeed + 51, 3) - (h - SEA) * 0.008;
    var moist = fbm(x * 0.0075, z * 0.0075, worldSeed + 67, 3);
    if (h > SEA + 20) return 'stone';
    if (temp < 0.32) return 'snow';
    if (temp > 0.53 && moist < 0.55) return 'desert';
    if (moist > 0.58) return 'forest';
    return 'grass';
  }
  function topBlockFor(bio) {
    if (bio === 'desert') return B.SAND;
    if (bio === 'snow') return B.SNOW;
    if (bio === 'stone') return B.STONE;
    if (bio === 'ocean') return B.SAND;
    return B.GRASS;
  }

  /* ---------------------------------------------------------------- 청크 생성 */
  function setLocal(c, lx, y, lz, b) {
    if (y < 0 || y >= WH) return;
    c.blocks[(y * CH + lz) * CH + lx] = b;
  }

  function genChunk(cx, cz) {
    var c = {
      cx: cx, cz: cz,
      blocks: new Uint8Array(CH * CH * WH),
      heights: new Int16Array(CH * CH),
      biomes: new Uint8Array(CH * CH),
      mesh: null, water: null, built: false
    };
    var pad = 3, span = CH + pad * 2;
    var hg = new Int16Array(span * span), bg = new Uint8Array(span * span);
    var px, pz;
    for (pz = 0; pz < span; pz++) {
      for (px = 0; px < span; px++) {
        var wx0 = cx * CH + px - pad, wz0 = cz * CH + pz - pad;
        var hh0 = terrainHeight(wx0, wz0);
        hg[pz * span + px] = hh0;
        bg[pz * span + px] = BIOME_ID[biomeFor(wx0, wz0, hh0)];
      }
    }

    var lx, lz, y;
    for (lz = 0; lz < CH; lz++) {
      for (lx = 0; lx < CH; lx++) {
        var wx = cx * CH + lx, wz = cz * CH + lz;
        var h = hg[(lz + pad) * span + (lx + pad)];
        var bioId = bg[(lz + pad) * span + (lx + pad)];
        var bio = BIOME_KEY[bioId];
        c.heights[lz * CH + lx] = h;
        c.biomes[lz * CH + lx] = bioId;

        for (y = 0; y <= h; y++) {
          var b;
          if (y === 0) b = B.BEDROCK;
          else if (y < h - 3) {
            b = B.STONE;
            var r = ihash(wx * 7 + y, wz * 13 - y, worldSeed + 91);
            if (r < 0.012) b = B.COAL_ORE;
            else if (r < 0.021) b = B.ORE_E;
            else if (r < 0.025) b = B.ORE_D;
          } else if (y < h) {
            b = (bio === 'desert' || bio === 'ocean') ? B.SAND : (bio === 'stone' ? B.STONE : B.DIRT);
          } else {
            b = topBlockFor(bio);
          }
          setLocal(c, lx, y, lz, b);
        }
        if (h < SEA) {
          for (y = h + 1; y <= SEA; y++) setLocal(c, lx, y, lz, B.WATER);
        }
      }
    }
    decorateChunk(c, hg, bg, pad, span);
    applyMods(c);
    return c;
  }

  function applyMods(c) {
    var m = chunkMods[chunkKey(c.cx, c.cz)];
    if (!m) return;
    for (var idx in m) {
      if (!Object.prototype.hasOwnProperty.call(m, idx)) continue;
      c.blocks[idx | 0] = m[idx];
    }
  }

  /* 나무·선인장 — 청크 경계를 넘어도 이어지도록 주변 3칸까지 훑습니다 */
  function decorateChunk(c, hg, bg, pad, span) {
    var x0 = c.cx * CH, z0 = c.cz * CH;
    for (var pz = 0; pz < span; pz++) {
      for (var px = 0; px < span; px++) {
        var h = hg[pz * span + px];
        if (h <= SEA) continue;
        var bio = BIOME_KEY[bg[pz * span + px]];
        var tx = x0 + px - pad, tz = z0 + pz - pad;
        var r = ihash(tx, tz, worldSeed + 131);
        if (bio === 'forest') {
          if (r < 0.06) placeTree(c, tx, h + 1, tz, r < 0.022 ? 'birch' : 'oak', 5 + (r < 0.03 ? 1 : 0));
        } else if (bio === 'grass') {
          if (r < 0.008) placeTree(c, tx, h + 1, tz, r < 0.003 ? 'birch' : 'oak', 5);
        } else if (bio === 'desert') {
          if (r < 0.008) placeCactus(c, tx, h + 1, tz, 1 + (r < 0.004 ? 1 : 0) + (r < 0.001 ? 1 : 0));
        }
      }
    }
  }

  function putInside(c, x, y, z, b) {
    var lx = x - c.cx * CH, lz = z - c.cz * CH;
    if (lx < 0 || lz < 0 || lx >= CH || lz >= CH || y < 0 || y >= WH) return;
    if (c.blocks[(y * CH + lz) * CH + lx] !== B.AIR) return;
    c.blocks[(y * CH + lz) * CH + lx] = b;
  }

  function placeTree(c, x, y, z, kind, h) {
    var logB = kind === 'birch' ? B.BIRCH_LOG : B.LOG;
    var leafB = kind === 'birch' ? B.BIRCH_LEAVES : B.LEAVES;
    var i, dx, dz, dy;
    for (i = 0; i < h; i++) putInside(c, x, y + i, z, logB);
    var top = y + h;
    for (dx = -2; dx <= 2; dx++) {
      for (dz = -2; dz <= 2; dz++) {
        for (dy = -1; dy <= 1; dy++) {
          if (Math.abs(dx) + Math.abs(dz) + Math.abs(dy) > 2) continue;
          if (dx === 0 && dz === 0 && dy <= 0) continue;
          putInside(c, x + dx, top + dy, z + dz, leafB);
        }
      }
    }
  }

  function placeCactus(c, x, y, z, h) {
    for (var i = 0; i < h; i++) putInside(c, x, y + i, z, B.CACTUS);
  }

  /* ---------------------------------------------------------------- 청크 스트리밍 */
  function ensureChunk(cx, cz) {
    var k = chunkKey(cx, cz);
    if (!chunks[k]) {
      chunks[k] = genChunk(cx, cz);
      /* 이웃 청크의 경계면이 바뀔 수 있으니 다시 그리게 합니다 */
      markDirty(cx - 1, cz); markDirty(cx + 1, cz);
      markDirty(cx, cz - 1); markDirty(cx, cz + 1);
    }
    return chunks[k];
  }
  function markDirty(cx, cz) {
    var c = chunks[chunkKey(cx, cz)];
    if (c && c.built) queueBuild(c);
  }
  function queueBuild(c) {
    if (!c) return;
    c.queued = true;
    buildQueue.push(c);
  }

  function updateChunks(px, pz) {
    var pcx = Math.floor(px / CH), pcz = Math.floor(pz / CH);
    var i, j;
    for (j = pcz - LOAD_R - 1; j <= pcz + LOAD_R + 1; j++) {
      for (i = pcx - LOAD_R - 1; i <= pcx + LOAD_R + 1; i++) ensureChunk(i, j);
    }
    for (j = pcz - LOAD_R; j <= pcz + LOAD_R; j++) {
      for (i = pcx - LOAD_R; i <= pcx + LOAD_R; i++) {
        var c = chunks[chunkKey(i, j)];
        if (c && !c.built && !c.queued) queueBuild(c);
      }
    }
    for (var k in chunks) {
      if (!Object.prototype.hasOwnProperty.call(chunks, k)) continue;
      var ch = chunks[k];
      if (Math.abs(ch.cx - pcx) > KEEP_R || Math.abs(ch.cz - pcz) > KEEP_R) removeChunk(ch);
    }
  }

  function removeChunk(c) {
    if (c.mesh) { scene.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh = null; }
    if (c.water) { scene.remove(c.water); c.water.geometry.dispose(); c.water = null; }
    delete chunks[chunkKey(c.cx, c.cz)];
  }

  function processBuildQueue(maxN) {
    var n = 0;
    while (buildQueue.length && n < maxN) {
      var c = buildQueue.shift();
      c.queued = false;
      if (!chunks[chunkKey(c.cx, c.cz)]) continue;
      buildChunkMesh(c);
      n++;
    }
  }

  function heightAt(x, z) {
    var c = chunks[chunkKey(Math.floor(x) >> 4, Math.floor(z) >> 4)];
    if (!c) return terrainHeight(x, z);
    return c.heights[(Math.floor(z) & 15) * CH + (Math.floor(x) & 15)];
  }
  function biomeAt(x, z) {
    var c = chunks[chunkKey(Math.floor(x) >> 4, Math.floor(z) >> 4)];
    if (!c) return biomeFor(x, z, terrainHeight(x, z));
    return BIOME_KEY[c.biomes[(Math.floor(z) & 15) * CH + (Math.floor(x) & 15)]] || 'grass';
  }

  /* ---------------------------------------------------------------- 메싱 */
  var FACES = [
    { n: [1, 0, 0], v: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
    { n: [-1, 0, 0], v: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
    { n: [0, 1, 0], v: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
    { n: [0, -1, 0], v: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
    { n: [0, 0, 1], v: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
    { n: [0, 0, -1], v: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] }
  ];
  var QUV = [[0, 0], [1, 0], [1, 1], [0, 1]];

  var scene, camera, renderer, worldGroup;
  var matOpaque = null, matWater = null;
  var highlight = null;

  function buildChunkMesh(c) {
    if (!c) return;
    var pos = [], nor = [], uv = [], idx = [];
    var wpos = [], wnor = [], wuv = [], widx = [];
    var x0 = c.cx * CH, z0 = c.cz * CH;
    c.built = true;

    for (var lx = 0; lx < CH; lx++) {
      for (var lz = 0; lz < CH; lz++) {
        for (var y = 0; y < WH; y++) {
          var b = c.blocks[(y * CH + lz) * CH + lx];
          if (!b) continue;
          var x = x0 + lx, z = z0 + lz;
          var isWater = b === B.WATER;
          var P2 = isWater ? wpos : pos, N = isWater ? wnor : nor,
            U = isWater ? wuv : uv, I = isWater ? widx : idx;
          for (var f = 0; f < 6; f++) {
            var F = FACES[f];
            var nb = getBlock(x + F.n[0], y + F.n[1], z + F.n[2]);
            if (isWater) { if (nb !== 0) continue; }
            else { if (nb !== 0 && nb !== B.WATER) continue; }
            var base = P2.length / 3;
            var tile = tileFor(b, f);
            for (var k = 0; k < 4; k++) {
              var v = F.v[k];
              P2.push(x + v[0], y + v[1], z + v[2]);
              N.push(F.n[0], F.n[1], F.n[2]);
              var t = tileUV(tile, QUV[k][0], QUV[k][1]);
              U.push(t[0], t[1]);
            }
            I.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }
      }
    }

    if (c.mesh) { scene.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh = null; }
    if (c.water) { scene.remove(c.water); c.water.geometry.dispose(); c.water = null; }
    if (pos.length) {
      c.mesh = new THREE.Mesh(geometryFrom(pos, nor, uv, idx), matOpaque);
      scene.add(c.mesh);
    }
    if (wpos.length) {
      c.water = new THREE.Mesh(geometryFrom(wpos, wnor, wuv, widx), matWater);
      c.water.renderOrder = 1;
      scene.add(c.water);
    }
  }

  function geometryFrom(pos, nor, uv, idx) {
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }

  function rebuildChunkAt(cx, cz) {
    var c = chunks[chunkKey(cx, cz)];
    if (c) buildChunkMesh(c);
  }

  function touchBlock(x, y, z, b) {
    if (getBlock(x, y, z) === b) return;
    setBlock(x, y, z, b);
    var cx = x >> 4, cz = z >> 4;
    rebuildChunkAt(cx, cz);
    if ((x & 15) === 0) rebuildChunkAt(cx - 1, cz);
    if ((x & 15) === 15) rebuildChunkAt(cx + 1, cz);
    if ((z & 15) === 0) rebuildChunkAt(cx, cz - 1);
    if ((z & 15) === 15) rebuildChunkAt(cx, cz + 1);
  }

  /* ---------------------------------------------------------------- 3D 준비 */
  var stage, canvas, isTouch = false, useLock = true;
  var handGroup = null, handParts = null, cloudGroup = null;
  var hemiLight = null, sunLight = null;

  function initThree() {
    stage = $('stage');
    canvas = $('mc');
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(stage.clientWidth, stage.clientHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87c9f0);
    scene.fog = new THREE.Fog(0x87c9f0, 26, 58);

    camera = new THREE.PerspectiveCamera(74, stage.clientWidth / stage.clientHeight, 0.08, 260);
    camera.rotation.order = 'YXZ';
    scene.add(camera);

    hemiLight = new THREE.HemisphereLight(0xffffff, 0x6a7a4a, 1.0);
    scene.add(hemiLight);
    sunLight = new THREE.DirectionalLight(0xffffff, 0.85);
    sunLight.position.set(40, 70, 25);
    scene.add(sunLight);

    matOpaque = new THREE.MeshLambertMaterial({ map: atlasTex });
    matWater = new THREE.MeshLambertMaterial({ map: atlasTex, transparent: true, opacity: 0.72, color: 0xa8d8ff, depthWrite: false });

    worldGroup = new THREE.Group();
    scene.add(worldGroup);

    /* 선택 상자 */
    var eg = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002));
    highlight = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: 0x101010, transparent: true, opacity: 0.65 }));
    highlight.visible = false;
    scene.add(highlight);

    buildHand();
    buildClouds();


    window.addEventListener('resize', onResize);
    onResize();
  }

  function onResize() {
    if (!renderer || !stage) return;
    var w = stage.clientWidth, h = stage.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function buildHand() {
    handGroup = new THREE.Group();
    handGroup.position.set(0.42, -0.42, -0.62);
    camera.add(handGroup);
    handParts = {};
    renderHandItem();
  }

  var handKey = '';
  function renderHandItem() {
    if (!handGroup) return;
    var id = ITEMS[R ? R.sel : 1].id;
    if (id === handKey) return;
    handKey = id;
    while (handGroup.children.length) {
      var c = handGroup.children.pop();
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
    }
    var mat = function (c) { return new THREE.MeshLambertMaterial({ color: c }); };
    if (id === 'pickaxe') {
      var h = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.44, 0.045), mat(0x6d4726));
      h.position.set(0, -0.06, 0); handGroup.add(h);
      var hd = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.06), mat(0x9a9a9a));
      hd.position.set(0.06, 0.16, 0); hd.rotation.z = 0.25; handGroup.add(hd);
    } else if (id === 'sword') {
      var b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.02), mat(0xd0d0d0));
      b.position.set(0, 0.06, 0); handGroup.add(b);
      var hd2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.06), mat(0x6d4726));
      hd2.position.set(0, -0.2, 0); handGroup.add(hd2);
      var gd = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.06), mat(0xa8763f));
      gd.position.set(0, -0.1, 0); handGroup.add(gd);
    } else if (id === 'apple') {
      var ap = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), mat(0xd8342b));
      ap.position.set(0, 0, 0); handGroup.add(ap);
    } else {
      var tz = tileFor(itemBlockId(id), 2);
      var mm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), new THREE.MeshLambertMaterial({ map: atlasTex }));
      setBoxUV(mm, tz);
      handGroup.add(mm);
    }
  }

  /* 손에 든 블록의 UV를 그 타일로 (기본 박스 UV 덮어쓰기) */
  function setBoxUV(mesh, tile) {
    var g = mesh.geometry;
    var uv = g.attributes.uv;
    for (var f = 0; f < 6; f++) {
      for (var k = 0; k < 4; k++) {
        var i = f * 4 + k;
        var t = tileUV(tile, QUV[k][0], QUV[k][1]);
        uv.setXY(i, t[0], t[1]);
      }
    }
    uv.needsUpdate = true;
  }

  function buildClouds() {
    cloudGroup = new THREE.Group();
    var mat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.82 });
    for (var i = 0; i < 14; i++) {
      var w = rnd(6, 14), d = rnd(5, 11);
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.8, d), mat);
      m.position.set(rnd(-40, 90), rnd(26, 32), rnd(-40, 90));
      cloudGroup.add(m);
    }
    scene.add(cloudGroup);
  }

  /* ---------------------------------------------------------------- 게임 상태 */
  var R = null;
  var keys = {};
  var quizOpen = false, Q = null, quizTimer = null, quizLeft = 0;
  var rafId = null, lastTime = 0;

  var ITEMS = [
    { id: 'sword', name: '나무 검', kind: 'tool' },
    { id: 'pickaxe', name: '돌 곡괭이', kind: 'tool' },
    { id: 'grass', name: '잔디 블록', kind: 'block', block: B.GRASS },
    { id: 'cobble', name: '조약돌', kind: 'block', block: B.COBBLE },
    { id: 'log', name: '원목', kind: 'block', block: B.LOG },
    { id: 'leaves', name: '나뭇잎', kind: 'block', block: B.LEAVES },
    { id: 'dirt', name: '흙', kind: 'block', block: B.DIRT },
    { id: 'sand', name: '모래', kind: 'block', block: B.SAND },
    { id: 'apple', name: '사과', kind: 'food' }
  ];

  function itemBlockId(id) {
    for (var i = 0; i < ITEMS.length; i++) if (ITEMS[i].id === id && ITEMS[i].block !== undefined) return ITEMS[i].block;
    return B.GRASS;
  }

  function defaultInv() {
    return { grass: 16, cobble: 24, log: 8, leaves: 8, dirt: 16, sand: 8, apple: 2 };
  }

  function findSpawnPoint() {
    var pass, r, a, angle, x, z, h, bio;
    for (pass = 0; pass < 2; pass++) {
      for (r = 0; r < 140; r += 3) {
        for (a = 0; a < 16; a++) {
          angle = a / 16 * Math.PI * 2;
          x = Math.round(Math.cos(angle) * r);
          z = Math.round(Math.sin(angle) * r);
          h = terrainHeight(x, z);
          bio = biomeFor(x, z, h);
          if (h <= SEA || bio === 'stone') continue;
          if (pass === 0 && bio !== 'grass' && bio !== 'forest') continue;
          return { x: x + 0.5, z: z + 0.5, y: h + 1.2 };
        }
      }
    }
    return { x: 0.5, z: 0.5, y: SEA + 6 };
  }

  function newRun() {
    var sp = findSpawnPoint();
    return {
      state: 'menu', t: 0, wave: 0, score: 0, kills: 0, correct: 0, wrong: 0,
      hp: HEART_MAX, maxHp: HEART_MAX, level: Math.max(1, save.level || 1), xp: 0,
      player: { x: sp.x, y: sp.y, z: sp.z, vx: 0, vy: 0, vz: 0, yaw: Math.PI, pitch: -0.12, onGround: false, inWater: false, walk: 0 },
      monsters: [], drops: [], particles: [], queue: [], spawnT: 0, waveLock: 0,
      pendingReward: false, nextWave: 1, pendingMonster: null, invuln: 0, hurtT: 0,
      sel: 1, inv: defaultInv(), hotDirty: true, mining: false, mineTarget: null, mineP: 0, mined: 0,
      dayT: 0.16, explored: {}, biome: 'grass', speedMul: 1, pickMul: 1,
      swing: 0, hbAt: 0, joy: { dx: 0, dy: 0 }, lockWanted: false
    };
  }

  /* ---------------------------------------------------------------- 문제 */
  var usedIds = {};
  var lastQuestionId = null;

  function pool() {
    var out = [];
    for (var i = 0; i < BANK.list.length; i++) {
      var q = BANK.list[i];
      if (menuUnit !== 'social' && q.unit !== menuUnit) continue;
      out.push(q);
    }
    return out;
  }
  function nextQuestion() {
    var p = pool();
    var fresh = p.filter(function (q) { return !usedIds[q.id] && q.id !== lastQuestionId; });
    if (!fresh.length) { usedIds = {}; fresh = p.filter(function (q) { return q.id !== lastQuestionId; }); }
    if (!fresh.length) fresh = p;
    var q = fresh[Math.floor(Math.random() * fresh.length)];
    usedIds[q.id] = true;
    lastQuestionId = q.id;
    return q;
  }
  function probText(q) {
    if (q.t === 'blank') return q.q.replace('___', '[ ' + q.a[q.ans] + ' ]');
    return q.q;
  }
  function probCorrectText(q) {
    if (q.t === 'ox') return q.ans ? 'O' : 'X';
    if (q.t === 'match') return q.m.map(function (p) { return p[0] + '→' + p[1]; }).join(', ');
    return q.a[q.ans];
  }
  var TYPE_LABEL = { choice: '4지선다', ox: 'O/X', clues: '3단서', blank: '빈칸 채우기', match: '연결하기' };

  function encounter(m, reason) {
    if (!R || R.state !== 'play' || R.pendingMonster) return;
    if (R.invuln > 0) return;
    R.pendingMonster = m;
    R.mining = false;
    releasePointer();
    openQuiz(reason);
  }

  function openQuiz(reason) {
    if (!R) R = newRun();
    R.state = 'quiz';
    var raw = nextQuestion();
    Q = buildQuiz(raw);
    quizOpen = true;
    $('vquiz').classList.remove('hidden');
    var rawUnit = BANK.unitById(raw.unit);
    $('vq-unit').textContent = '6학년 2학기 사회 · ' + (rawUnit ? rawUnit.no + '단원' : '') + (raw.sub ? ' ' + raw.sub : '');
    $('vq-type').textContent = TYPE_LABEL[raw.t] || '문제';
    $('vq-q').innerHTML = renderQuestion(Q);
    $('vq-explain').className = 'vq-explain hidden';
    $('vq-explain').innerHTML = '';
    $('vq-next').classList.add('hidden');
    $('vq-timer').classList.remove('hidden');
    $('vq-timer-bar').className = '';
    $('vq-timer-bar').style.width = '100%';

    var chBox = $('vq-choices'), mtBox = $('vq-match'), clBox = $('vq-clues');
    chBox.innerHTML = ''; mtBox.innerHTML = ''; clBox.innerHTML = '';
    chBox.classList.remove('hidden', 'ox', 'one');
    mtBox.classList.add('hidden');

    if (Q.t === 'match') {
      chBox.classList.add('hidden');
      mtBox.classList.remove('hidden');
      renderMatch();
    } else if (Q.t === 'ox') {
      chBox.classList.add('ox');
      renderChoices(Q.display, true);
    } else {
      if (Q.display.length === 2) chBox.classList.add('one');
      renderChoices(Q.display, false);
    }

    if (Q.t === 'clues') {
      clBox.classList.remove('hidden');
      Q.shown = 1;
      renderClues();
    } else {
      clBox.classList.add('hidden');
    }

    if (reason) banner(reason, '정답이면 한 방에 처치!');
    startQuizTimer();
    updateHud();
  }

  function buildQuiz(raw) {
    var q = { raw: raw, t: raw.t, answered: false, shown: 3, selLeft: -1, matched: {}, wrongTries: 0 };
    if (raw.t === 'clues') {
      var order = shuffle([0, 1, 2]);
      q.clues = order.map(function (i) { return raw.c[i]; });
      q.display = shuffle(raw.a.map(function (text, i) { return { text: text, idx: i }; }));
    } else if (raw.t === 'match') {
      q.left = raw.m.map(function (pair) { return pair[0]; });
      q.right = shuffle(raw.m.map(function (pair, i) { return { text: pair[1], idx: i }; }));
    } else if (raw.t === 'ox') {
      q.display = [{ text: 'O', idx: 0 }, { text: 'X', idx: 1 }];
    } else {
      q.display = shuffle(raw.a.map(function (text, i) { return { text: text, idx: i }; }));
    }
    return q;
  }

  function renderQuestion(q) {
    var raw = q.raw;
    if (raw.t === 'blank') return escapeHtml(raw.q).replace('___', '<span class="blank" id="vq-blank">?</span>');
    return escapeHtml(raw.q);
  }

  function renderClues() {
    var box = $('vq-clues');
    var html = '';
    for (var i = 0; i < Q.shown; i++) {
      html += '<div class="vq-clue' + (i === Q.shown - 1 ? ' new' : '') + '">' + (i + 1) + '단서 · ' + escapeHtml(Q.clues[i]) + '</div>';
    }
    if (Q.shown < 3 && !Q.answered) {
      html += '<button class="vq-choice vq-more" id="vq-more">＋ 다음 단서 보기 (단서가 적을수록 점수가 높아요)</button>';
    }
    box.innerHTML = html;
    var more = $('vq-more');
    if (more) more.addEventListener('click', function () {
      Q.shown = Math.min(3, Q.shown + 1);
      renderClues();
      Sound.pop();
    });
  }

  function renderChoices(list, isOx) {
    var box = $('vq-choices');
    var html = '';
    for (var i = 0; i < list.length; i++) {
      html += '<button class="vq-choice' + (isOx ? ' ox' : '') + '" data-i="' + i + '">' +
        (isOx ? '' : '<span class="k">' + (i + 1) + '</span>') +
        '<span>' + escapeHtml(list[i].text) + '</span></button>';
    }
    box.innerHTML = html;
    box.onclick = function (ev) {
      var btn = ev.target.closest('.vq-choice');
      if (!btn || Q.answered) return;
      pickChoice(Number(btn.getAttribute('data-i')), btn);
    };
  }

  function isRightItem(item) {
    if (!item || !Q) return false;
    if (Q.t === 'ox') return item.text === (Q.raw.ans ? 'O' : 'X');
    return item.idx === Q.raw.ans;
  }

  function pickChoice(i, btn) {
    var item = Q.display[i];
    var correct = isRightItem(item);
    if (Q.t === 'blank') {
      var blank = $('vq-blank');
      if (blank) blank.textContent = item.text;
    }
    answerQuiz(correct, btn, i);
  }

  function renderMatch() {
    var box = $('vq-match');
    var html = '<div class="vm-col">';
    for (var i = 0; i < Q.left.length; i++) {
      html += '<button class="vm-item" data-side="L" data-i="' + i + '">' + escapeHtml(Q.left[i]) + '</button>';
    }
    html += '</div><div class="vm-col">';
    for (var j = 0; j < Q.right.length; j++) {
      html += '<button class="vm-item" data-side="R" data-i="' + j + '">' + escapeHtml(Q.right[j].text) + '</button>';
    }
    html += '</div>';
    box.innerHTML = html;
    box.onclick = function (ev) {
      var btn = ev.target.closest('.vm-item');
      if (!btn || Q.answered || btn.classList.contains('done')) return;
      var side = btn.getAttribute('data-side');
      var idx = Number(btn.getAttribute('data-i'));
      if (side === 'L') {
        Q.selLeft = idx;
        var all = box.querySelectorAll('.vm-item[data-side="L"]');
        for (var k = 0; k < all.length; k++) all[k].classList.remove('sel');
        btn.classList.add('sel');
        return;
      }
      if (Q.selLeft < 0) return;
      var rightItem = Q.right[idx];
      if (rightItem.idx === Q.selLeft) {
        btn.classList.add('done');
        var leftBtn = box.querySelector('.vm-item[data-side="L"][data-i="' + Q.selLeft + '"]');
        if (leftBtn) { leftBtn.classList.remove('sel'); leftBtn.classList.add('done'); }
        Q.matched[Q.selLeft] = true;
        Sound.pop();
        Q.selLeft = -1;
        if (Object.keys(Q.matched).length === Q.left.length) answerQuiz(true, null, null);
      } else {
        Q.wrongTries++;
        btn.classList.add('bad');
        setTimeout(function () { btn.classList.remove('bad'); }, 420);
        Sound.no();
        if (Q.wrongTries >= 2) answerQuiz(false, null, null, true);
      }
    };
  }

  function startQuizTimer() {
    if (quizTimer) clearInterval(quizTimer);
    quizLeft = QUIZ_TIME;
    quizTimer = setInterval(function () {
      if (Q && Q.answered) { clearInterval(quizTimer); quizTimer = null; return; }
      if (document.hidden) return;
      quizLeft -= 0.2;
      var pct = clamp(quizLeft / QUIZ_TIME, 0, 1);
      var bar = $('vq-timer-bar');
      if (bar) {
        bar.style.width = (pct * 100) + '%';
        if (pct < 0.28) bar.className = 'low';
      }
      if (quizLeft <= 0) {
        clearInterval(quizTimer); quizTimer = null;
        answerQuiz(false, null, null, true);
      }
    }, 200);
  }

  function clueBonus() {
    if (!Q || Q.t !== 'clues') return 0;
    return Q.shown === 1 ? 90 : (Q.shown === 2 ? 45 : 0);
  }

  function answerQuiz(correct, btn, idx, timeout) {
    if (!Q || Q.answered) return;
    Q.answered = true;
    if (quizTimer) { clearInterval(quizTimer); quizTimer = null; }
    var raw = Q.raw;

    var box = $('vq-choices');
    var buttons = box ? box.querySelectorAll('.vq-choice') : [];
    for (var i = 0; i < buttons.length; i++) {
      var item = Q.display[i];
      if (isRightItem(item)) buttons[i].classList.add('correct');
      else if (btn === buttons[i]) buttons[i].classList.add('wrong');
      else buttons[i].classList.add('dim');
    }
    if (Q.t === 'match') {
      var items = $('vq-match').querySelectorAll('.vm-item');
      for (var k = 0; k < items.length; k++) {
        if (items[k].getAttribute('data-side') === 'R') items[k].classList.add('done');
      }
    }
    if (Q.t === 'blank') {
      var blank = $('vq-blank');
      if (blank) blank.textContent = raw.a[raw.ans];
    }
    var more = $('vq-more');
    if (more) more.remove();

    var firstTry = !timeout && !(Q.wrongTries > 0);
    var gained = 0, line = '';

    if (correct) {
      gained = Math.round((150 + clueBonus()) * 1.25);
      R.correct++;
      R.score += gained;
      R.invuln = 2.4;
      Sound.ok();
      line = hitMonster();
    } else {
      if (!timeout) R.wrong++;
      R.invuln = 1.8;
      hurtPlayer(1);
      knockMonster();
      Sound.no();
      line = '몬스터가 반격했습니다. 하트 1칸을 잃었어요.';
    }

    noteQuiz(raw.unit, firstTry && correct, correct);
    logQuiz(raw, correct ? probCorrectText(raw) : (timeout ? '(시간 초과)' : '오답'), firstTry);
    schedulePublish(600);

    var ex = $('vq-explain');
    ex.className = 'vq-explain ' + (correct ? 'ok' : 'no');
    ex.innerHTML = '<span class="ex-title">' + (correct ? '⚔ 정답! +' + gained + '점' : (timeout ? '⏰ 시간 초과' : '✕ 아쉬워요')) + '</span>' +
      escapeHtml(raw.hint || '') +
      (correct ? '<br /><span style="opacity:.85">' + escapeHtml(line) + '</span>'
        : '<br /><br /><b>정답 · ' + escapeHtml(probCorrectText(raw)) + '</b><br /><span style="opacity:.85">' + escapeHtml(line) + '</span>');
    $('vq-next').classList.remove('hidden');
    $('vq-next').textContent = '계속 탐험 →';
    $('vq-timer').classList.add('hidden');
    updateHud();
  }

  function noteQuiz(unitId, firstTry, solved) {
    if (!unitId) unitId = 'social';
    progress.total++;
    if (firstTry) progress.first++;
    if (solved) progress.correct++;
    var u = progress.byUnit[unitId];
    if (!u) u = progress.byUnit[unitId] = { total: 0, first: 0, correct: 0 };
    u.total++;
    if (firstTry) u.first++;
    if (solved) u.correct++;
    if (!progress.firstSeen) progress.firstSeen = Date.now();
    saveProgress();
  }

  function closeQuiz() {
    if (quizTimer) { clearInterval(quizTimer); quizTimer = null; }
    quizOpen = false;
    Q = null;
    R.pendingMonster = null;
    $('vquiz').classList.add('hidden');
    if (R.state === 'quiz') R.state = 'play';
    R.invuln = Math.max(R.invuln, 3.2);
    /* 방금 싸운 자리에서 바로 또 만나지 않도록 주변 몬스터를 밀어냅니다 */
    for (var i = 0; i < R.monsters.length; i++) pushAway(R.monsters[i], 11, 13);
    updateHud();
    requestPointer();
    checkWaveClear();
  }

  /* ---------------------------------------------------------------- 몬스터 */
  var MTYPE = {
    zombie: { hp: 1, speed: 1.5, label: '좀비' },
    creeper: { hp: 1, speed: 1.9, label: '크리퍼' },
    skeleton: { hp: 1, speed: 1.4, label: '스켈레톤' },
    enderman: { hp: 3, speed: 1.8, label: '엔더맨', boss: true }
  };

  function boxMesh(w, h, d, color) {
    return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: color }));
  }
  function part(g, w, h, d, color, x, y, z) {
    var m = boxMesh(w, h, d, color);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  }

  function makeMonster(type) {
    var g = new THREE.Group();
    var skin = 0x5d9e56, dark = 0x1a1a1a;
    if (type === 'creeper') {
      part(g, 0.52, 0.62, 0.32, 0x57b957, 0, 0.62, 0);
      part(g, 0.56, 0.56, 0.56, 0x57b957, 0, 1.2, 0);
      part(g, 0.14, 0.14, 0.02, 0x111111, -0.14, 1.26, 0.29);
      part(g, 0.14, 0.14, 0.02, 0x111111, 0.14, 1.26, 0.29);
      part(g, 0.16, 0.22, 0.02, 0x111111, 0, 1.06, 0.29);
      part(g, 0.14, 0.42, 0.14, 0x4aa54a, -0.14, 0.21, 0.1);
      part(g, 0.14, 0.42, 0.14, 0x4aa54a, 0.14, 0.21, 0.1);
      part(g, 0.14, 0.42, 0.14, 0x4aa54a, -0.14, 0.21, -0.1);
      part(g, 0.14, 0.42, 0.14, 0x4aa54a, 0.14, 0.21, -0.1);
    } else if (type === 'zombie') {
      part(g, 0.5, 0.72, 0.28, 0x2f6f8f, 0, 1.02, 0);
      part(g, 0.48, 0.48, 0.48, skin, 0, 1.62, 0);
      part(g, 0.1, 0.1, 0.02, 0x101010, -0.11, 1.64, 0.25);
      part(g, 0.1, 0.1, 0.02, 0x101010, 0.11, 1.64, 0.25);
      part(g, 0.16, 0.6, 0.16, skin, -0.33, 1.06, 0.16);
      part(g, 0.16, 0.6, 0.16, skin, 0.33, 1.06, 0.16);
      part(g, 0.18, 0.66, 0.18, 0x2c3570, -0.13, 0.33, 0);
      part(g, 0.18, 0.66, 0.18, 0x2c3570, 0.13, 0.33, 0);
    } else if (type === 'skeleton') {
      part(g, 0.34, 0.66, 0.2, 0xdcdcdc, 0, 1.02, 0);
      part(g, 0.42, 0.42, 0.42, 0xe6e6e6, 0, 1.58, 0);
      part(g, 0.1, 0.1, 0.02, 0x1a1a1a, -0.1, 1.6, 0.22);
      part(g, 0.1, 0.1, 0.02, 0x1a1a1a, 0.1, 1.6, 0.22);
      part(g, 0.08, 0.56, 0.08, 0xdcdcdc, -0.24, 1.06, 0);
      part(g, 0.08, 0.56, 0.08, 0xdcdcdc, 0.24, 1.06, 0);
      part(g, 0.1, 0.6, 0.1, 0xdcdcdc, -0.1, 0.3, 0);
      part(g, 0.1, 0.6, 0.1, 0xdcdcdc, 0.1, 0.3, 0);
      part(g, 0.05, 0.5, 0.05, 0x8a5a34, 0.3, 1.1, 0.12);
    } else {
      /* 엔더맨 */
      part(g, 0.42, 1.3, 0.26, 0x101018, 0, 1.35, 0);
      part(g, 0.46, 0.46, 0.46, 0x101018, 0, 2.2, 0);
      part(g, 0.1, 0.06, 0.02, 0xc06bff, -0.11, 2.24, 0.24);
      part(g, 0.1, 0.06, 0.02, 0xc06bff, 0.11, 2.24, 0.24);
      part(g, 0.09, 1.2, 0.09, 0x101018, -0.3, 1.5, 0);
      part(g, 0.09, 1.2, 0.09, 0x101018, 0.3, 1.5, 0);
      part(g, 0.1, 1.0, 0.1, 0x101018, -0.12, 0.5, 0);
      part(g, 0.1, 1.0, 0.1, 0x101018, 0.12, 0.5, 0);
    }
    return g;
  }

  function spawnMonster(type) {
    var pos = findSpawn(18, 34);
    if (!pos) return;
    var g = makeMonster(type);
    g.position.set(pos.x, pos.y, pos.z);
    scene.add(g);
    R.monsters.push({
      type: type, mesh: g, hp: MTYPE[type].hp, maxHp: MTYPE[type].hp,
      speed: MTYPE[type].speed * (nightAmount() > 0.5 ? 1.15 : 1),
      t: rnd(0, 6), baseY: pos.y, boss: !!MTYPE[type].boss, dead: false
    });
  }

  function findSpawn(minD, maxD) {
    for (var i = 0; i < 60; i++) {
      var a = Math.random() * Math.PI * 2, d = rnd(minD, maxD);
      var x = P.x + Math.cos(a) * d;
      var z = P.z + Math.sin(a) * d;
      var h = heightAt(x, z);
      if (getBlock(Math.floor(x), h, Math.floor(z)) === B.WATER) continue;
      return { x: x + 0.5, y: h + 1, z: z + 0.5 };
    }
    return null;
  }

  function updateMonsters(dt) {
    for (var i = R.monsters.length - 1; i >= 0; i--) {
      var m = R.monsters[i];
      if (m.dead) continue;
      m.t += dt;
      var dx = P.x - m.mesh.position.x, dz = P.z - m.mesh.position.z;
      var d = Math.sqrt(dx * dx + dz * dz) || 1;
      if (d > 1.6 && R.state === 'play') {
        var sp = m.speed * dt;
        var nx = m.mesh.position.x + (dx / d) * sp;
        var nz = m.mesh.position.z + (dz / d) * sp;
        var gh = heightAt(nx, nz);
        if (Math.abs(gh + 1 - m.mesh.position.y) < 2.2) {
          m.mesh.position.x = nx;
          m.mesh.position.z = nz;
          m.mesh.position.y = gh + 1;
        }
      }
      m.mesh.rotation.y = Math.atan2(dx, dz);
      m.mesh.position.y = heightAt(m.mesh.position.x, m.mesh.position.z) + 1 + Math.sin(m.t * 6) * 0.04;

      if (d < 2.3 && R.state === 'play' && R.invuln <= 0 && !R.pendingMonster) {
        encounter(m, MTYPE[m.type].label + ' 조우!');
      }
    }
  }

  function hitMonster() {
    var m = R.pendingMonster;
    if (!m) return '문제를 맞혔습니다.';
    m.hp -= m.boss ? 2 : 1;
    if (m.hp <= 0) {
      killMonster(m);
      return m.boss ? '엔더맨을 쓰러뜨렸습니다!' : (MTYPE[m.type].label + ' 처치! 한 방에 쓰러뜨렸습니다.');
    }
    burst(m.mesh.position, 0xd9a6ff, 10);
    banner('크리티컬!', '남은 약점 ' + m.hp + '개');
    return '치명타! ' + MTYPE[m.type].label + '의 약점이 ' + m.hp + '개 남았습니다.';
  }

  function knockMonster() {
    var m = R.pendingMonster;
    if (!m) return;
    var dx = m.mesh.position.x - P.x, dz = m.mesh.position.z - P.z;
    var d = Math.sqrt(dx * dx + dz * dz) || 1;
    m.mesh.position.x = m.mesh.position.x + (dx / d) * 3.2;
    m.mesh.position.z = m.mesh.position.z + (dz / d) * 3.2;
    m.mesh.position.y = heightAt(m.mesh.position.x, m.mesh.position.z) + 1;
  }

  function pushAway(m, near, to) {
    var dx = m.mesh.position.x - P.x, dz = m.mesh.position.z - P.z;
    var d = Math.sqrt(dx * dx + dz * dz) || 1;
    if (d > near) return;
    m.mesh.position.x = P.x + (dx / d) * to;
    m.mesh.position.z = P.z + (dz / d) * to;
    m.mesh.position.y = heightAt(m.mesh.position.x, m.mesh.position.z) + 1;
  }

  function killMonster(m) {
    var idx = R.monsters.indexOf(m);
    if (idx >= 0) R.monsters.splice(idx, 1);
    if (R.pendingMonster === m) R.pendingMonster = null;
    m.dead = true;
    var pos = m.mesh.position.clone();
    scene.remove(m.mesh);
    disposeGroup(m.mesh);
    burst(pos, m.boss ? 0xd9a6ff : 0x7fe04f, m.boss ? 34 : 16);
    Sound.pop();
    Sound.boom();
    R.kills++;
    R.score += m.boss ? 600 : 70;
    addXp(m.boss ? 90 : 22);
    var n = m.boss ? 10 : rint(3, 6);
    for (var i = 0; i < n; i++) spawnDrop(pos, m.boss ? 12 : 3);
    toast(m.boss ? '엔더맨 처치! 에메랄드가 쏟아집니다' : MTYPE[m.type].label + ' 처치! 에메랄드 획득');
    updateHud();
  }

  function disposeGroup(g) {
    if (!g) return;
    for (var i = 0; i < g.children.length; i++) {
      var c = g.children[i];
      if (c.geometry) c.geometry.dispose();
      if (c.material) {
        if (c.material.map && c.material.map !== atlasTex) c.material.map.dispose();
        c.material.dispose();
      }
    }
  }

  /* ---------------------------------------------------------------- 이펙트 */
  var dropGeo = null, dropMat = null, partGeo = null;

  function spawnDrop(pos, value) {
    if (!dropGeo) {
      dropGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
      dropMat = new THREE.MeshLambertMaterial({ color: 0x2fe07e, emissive: 0x0d5c33 });
      partGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
    }
    var m = new THREE.Mesh(dropGeo, dropMat);
    m.position.copy(pos);
    scene.add(m);
    R.drops.push({
      mesh: m, value: value, t: 0,
      vx: rnd(-2, 2), vy: rnd(2.5, 4.5), vz: rnd(-2, 2)
    });
  }

  function updateDrops(dt) {
    for (var i = R.drops.length - 1; i >= 0; i--) {
      var d = R.drops[i];
      d.t += dt;
      var mp = d.mesh.position;
      if (d.t < 0.45) {
        d.vy -= 12 * dt;
        mp.x += d.vx * dt; mp.y += d.vy * dt; mp.z += d.vz * dt;
      } else {
        var dx = P.x - mp.x, dy = (P.y + 1) - mp.y, dz = P.z - mp.z;
        var dd = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        var sp = Math.min(16, 4 + d.t * 6);
        mp.x += (dx / dd) * sp * dt;
        mp.y += (dy / dd) * sp * dt;
        mp.z += (dz / dd) * sp * dt;
        if (dd < 0.6) {
          save.gold += d.value;
          persist();
          R.score += d.value * 2;
          Sound.coin();
          scene.remove(d.mesh);
          R.drops.splice(i, 1);
          updateHud();
          continue;
        }
      }
      d.mesh.rotation.y += dt * 5;
      d.mesh.rotation.x += dt * 3;
      if (d.t > 8) { scene.remove(d.mesh); R.drops.splice(i, 1); }
    }
  }

  function burst(pos, color, n) {
    if (!partGeo) partGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
    for (var i = 0; i < n; i++) {
      var m = new THREE.Mesh(partGeo, new THREE.MeshLambertMaterial({ color: color }));
      m.position.copy(pos);
      scene.add(m);
      R.particles.push({
        mesh: m, t: 0, life: rnd(0.4, 0.9),
        vx: rnd(-3, 3), vy: rnd(1.5, 5), vz: rnd(-3, 3)
      });
    }
  }

  function updateParticles(dt) {
    for (var i = R.particles.length - 1; i >= 0; i--) {
      var p = R.particles[i];
      p.t += dt;
      p.vy -= 14 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.t > p.life) {
        scene.remove(p.mesh);
        if (p.mesh.material) p.mesh.material.dispose();
        R.particles.splice(i, 1);
      }
    }
  }

  /* ---------------------------------------------------------------- 플레이어 */
  var P = null;

  function isSolidAt(x, y, z) {
    return isSolid(getBlock(Math.floor(x), Math.floor(y), Math.floor(z)));
  }

  function collides(x, y, z) {
    var r = 0.3, h = 1.8;
    var x0 = Math.floor(x - r), x1 = Math.floor(x + r);
    var y0 = Math.floor(y + 0.001), y1 = Math.floor(y + h - 0.001);
    var z0 = Math.floor(z - r), z1 = Math.floor(z + r);
    for (var yy = y0; yy <= y1; yy++) {
      for (var zz = z0; zz <= z1; zz++) {
        for (var xx = x0; xx <= x1; xx++) {
          if (isSolid(getBlock(xx, yy, zz))) return true;
        }
      }
    }
    return false;
  }

  function inWater() {
    return getBlock(Math.floor(P.x), Math.floor(P.y + 0.4), Math.floor(P.z)) === B.WATER;
  }

  function updatePlayer(dt) {
    var fwd = 0, str = 0;
    if (keys.up) fwd += 1;
    if (keys.down) fwd -= 1;
    if (keys.right) str += 1;
    if (keys.left) str -= 1;
    if (R.joy && (Math.abs(R.joy.dx) > 0.05 || Math.abs(R.joy.dy) > 0.05)) {
      str += R.joy.dx;
      fwd += -R.joy.dy;
    }
    var len = Math.sqrt(fwd * fwd + str * str);
    if (len > 1) { fwd /= len; str /= len; }

    var sin = Math.sin(P.yaw), cos = Math.cos(P.yaw);
    var wx = fwd * -sin + str * cos;
    var wz = fwd * -cos + str * -sin;

    P.inWater = inWater();
    var speed = 4.7 * R.speedMul * (P.inWater ? 0.55 : 1);
    var mx = wx * speed * dt, mz = wz * speed * dt;

    if (wx || wz) {
      P.walk += dt * 6;
      if (Math.random() < dt * 3) Sound.step();
    }

    /* 좌우 */
    P.x += mx;
    if (collides(P.x, P.y, P.z)) P.x -= mx;
    P.z += mz;
    if (collides(P.x, P.y, P.z)) P.z -= mz;

    /* 위아래 */
    P.vy -= (P.inWater ? 9 : 26) * dt;
    if (P.inWater) P.vy = Math.max(P.vy, -3.2);
    if (keys.jump && (P.onGround || P.inWater)) {
      P.vy = P.inWater ? 4.2 : 8.6;
      P.onGround = false;
    }
    var my = P.vy * dt;
    P.y += my;
    if (collides(P.x, P.y, P.z)) {
      if (my < 0) { P.onGround = true; }
      P.y -= my;
      P.vy = 0;
    } else {
      P.onGround = false;
    }

    if (P.y < -4) { P.y = heightAt(P.x, P.z) + 2.5; P.vy = 0; }

    camera.position.set(P.x, P.y + 1.62, P.z);
    camera.rotation.set(P.pitch, P.yaw, 0, 'YXZ');

    /* 손 흔들림 */
    if (handGroup) {
      R.swing = Math.max(0, R.swing - dt * 4);
      handGroup.rotation.z = Math.sin(R.swing * Math.PI) * 0.5;
      handGroup.rotation.x = -Math.abs(Math.sin(R.swing * Math.PI)) * 0.4;
      if (P.walk && (wx || wz)) handGroup.position.y = -0.42 + Math.sin(P.walk * 2) * 0.012;
    }
  }

  /* ---------------------------------------------------------------- 레이캐스트 */
  function raycastVoxel(maxD) {
    var dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ'));
    var ox = camera.position.x, oy = camera.position.y, oz = camera.position.z;
    var x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    var stepX = dir.x > 0 ? 1 : -1, stepY = dir.y > 0 ? 1 : -1, stepZ = dir.z > 0 ? 1 : -1;
    var tDeltaX = Math.abs(1 / (dir.x || 1e-9));
    var tDeltaY = Math.abs(1 / (dir.y || 1e-9));
    var tDeltaZ = Math.abs(1 / (dir.z || 1e-9));
    var tMaxX = ((dir.x > 0 ? (x + 1 - ox) : (ox - x)) / Math.abs(dir.x || 1e-9));
    var tMaxY = ((dir.y > 0 ? (y + 1 - oy) : (oy - y)) / Math.abs(dir.y || 1e-9));
    var tMaxZ = ((dir.z > 0 ? (z + 1 - oz) : (oz - z)) / Math.abs(dir.z || 1e-9));
    var nx = 0, ny = 0, nz = 0;
    var t = 0;
    for (var i = 0; i < 120 && t <= maxD; i++) {
      var b = getBlock(x, y, z);
      if (isSolid(b)) return { x: x, y: y, z: z, nx: nx, ny: ny, nz: nz, block: b };
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX; t = tMaxX; tMaxX += tDeltaX; nx = -stepX; ny = 0; nz = 0;
      } else if (tMaxY < tMaxZ) {
        y += stepY; t = tMaxY; tMaxY += tDeltaY; nx = 0; ny = -stepY; nz = 0;
      } else {
        z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ;
      }
    }
    return null;
  }

  /* ---------------------------------------------------------------- 채굴/설치 */
  var HARD = {};
  HARD[B.GRASS] = 0.45; HARD[B.DIRT] = 0.42; HARD[B.SAND] = 0.38; HARD[B.SNOW] = 0.3;
  HARD[B.LEAVES] = 0.22; HARD[B.LOG] = 0.9; HARD[B.STONE] = 1.6; HARD[B.COBBLE] = 1.3;
  HARD[B.ORE_E] = 2.2; HARD[B.ORE_D] = 2.4; HARD[B.BEDROCK] = 999;

  function mineSpeed(blockId) {
    var t = HARD[blockId] || 1;
    var id = ITEMS[R.sel].id;
    if (id === 'pickaxe' && (blockId === B.STONE || blockId === B.COBBLE || blockId === B.ORE_E || blockId === B.ORE_D)) t *= 0.45;
    if (id === 'sword') t *= 1.25;
    return t / R.pickMul;
  }

  function updateMining(dt) {
    var hit = raycastVoxel(5.5);
    if (hit) {
      highlight.visible = true;
      highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    } else {
      highlight.visible = false;
    }
    var fill = $('mc-mining-fill');
    if (!R.mining || !hit) {
      R.mineP = 0;
      R.mineTarget = null;
      if (fill) fill.parentNode.style.opacity = '0';
      return;
    }
    if (!R.mineTarget || R.mineTarget.x !== hit.x || R.mineTarget.y !== hit.y || R.mineTarget.z !== hit.z) {
      R.mineTarget = { x: hit.x, y: hit.y, z: hit.z };
      R.mineP = 0;
    }
    var need = mineSpeed(hit.block);
    R.mineP += dt / need;
    R.swing = Math.min(1, R.swing + dt * 4);
    if (Math.random() < dt * 8) Sound.dig();
    if (fill) {
      fill.parentNode.style.opacity = '1';
      fill.style.width = (clamp(R.mineP, 0, 1) * 100) + '%';
    }
    if (R.mineP >= 1) {
      breakBlock(hit);
      R.mineP = 0;
      R.mineTarget = null;
    }
  }

  function breakBlock(hit) {
    var b = hit.block;
    if (b === B.BEDROCK) return;
    touchBlock(hit.x, hit.y, hit.z, B.AIR);
    R.mined++;
    burst(new THREE.Vector3(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5), 0xbbbbbb, 8);
    Sound.breakB();
    addXp(2);
    var dropId = null;
    if (b === B.GRASS || b === B.DIRT) dropId = 'dirt';
    else if (b === B.SAND) dropId = 'sand';
    else if (b === B.COBBLE || b === B.STONE) dropId = 'cobble';
    else if (b === B.LOG) dropId = 'log';
    else if (b === B.LEAVES) dropId = 'leaves';
    else if (b === B.SNOW) dropId = 'snow';

    if (b === B.ORE_E) {
      save.gold += 12; persist();
      R.score += 40;
      toast('에메랄드 원석! +12 에메랄드');
      Sound.coin();
      for (var i = 0; i < 3; i++) spawnDrop(new THREE.Vector3(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5), 4);
    } else if (b === B.ORE_D) {
      save.gold += 45; persist();
      R.score += 120;
      toast('다이아몬드 원석! +45 에메랄드');
      Sound.coin();
      for (var d = 0; d < 2; d++) spawnDrop(new THREE.Vector3(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5), 10);
    } else if (dropId) {
      if (R.inv[dropId] === undefined) R.inv[dropId] = 0;
      R.inv[dropId] += (b === B.LOG ? 2 : 1);
      R.hotDirty = true;
      toast('블록 캐기 · ' + (b === B.LOG ? '원목 2개' : (ITEM_NAME[dropId] || '재료')) + ' 획득');
    }
    updateHud();
  }

  var ITEM_NAME = { dirt: '흙', sand: '모래', cobble: '조약돌', log: '원목', leaves: '나뭇잎', snow: '눈' };

  function placeBlock() {
    if (!R || R.state !== 'play') return;
    var it = ITEMS[R.sel];
    if (it.kind !== 'block') { toast(it.kind === 'food' ? '사과는 9번 슬롯을 누르면 먹습니다' : '도구는 설치할 수 없어요'); return; }
    if ((R.inv[it.id] || 0) <= 0) { toast('재료가 없습니다. 블록을 캐서 모으세요'); return; }
    var hit = raycastVoxel(5.5);
    if (!hit) { toast('설치할 곳을 바라보세요'); return; }
    var tx = hit.x + hit.nx, ty = hit.y + hit.ny, tz = hit.z + hit.nz;
    if (ty < 0 || ty >= WH) return;
    if (getBlock(tx, ty, tz) !== B.AIR && getBlock(tx, ty, tz) !== B.WATER) { toast('빈 곳에만 설치할 수 있어요'); return; }
    /* 플레이어와 겹치면 안 됨 */
    if (tx === Math.floor(P.x) && tz === Math.floor(P.z) && ty >= Math.floor(P.y) && ty <= Math.floor(P.y + 1.7)) {
      toast('내가 서 있는 자리에는 놓을 수 없어요');
      return;
    }
    touchBlock(tx, ty, tz, it.block);
    R.inv[it.id]--;
    R.hotDirty = true;
    R.swing = 1;
    Sound.place();
    updateHud();
  }

  /* ---------------------------------------------------------------- 몬스터/웨이브 */
  function nightAmount() {
    if (!R) return 0;
    var t = R.dayT;
    if (t < 0.06) return 1 - t / 0.06;
    if (t < 0.48) return 0;
    if (t < 0.62) return (t - 0.48) / 0.14;
    if (t < 0.9) return 1;
    return 1 - (t - 0.9) / 0.1;
  }

  function updateSky() {
    if (!R) return;
    var n = nightAmount();
    var daySky = new THREE.Color(0x87c9f0), nightSky = new THREE.Color(0x0a1030);
    var sky = daySky.clone().lerp(nightSky, n);
    scene.background = sky;
    if (scene.fog) scene.fog.color = sky;
    hemiLight.intensity = 1.0 - n * 0.72;
    sunLight.intensity = 0.85 - n * 0.75;
    if (cloudGroup) cloudGroup.position.x = Math.sin(R.t * 0.02) * 4;
  }

  function startWave(n) {
    if (!R) return;
    if (n > TOTAL_WAVES) { endRun(true); return; }
    R.state = 'play';
    R.wave = n;
    R.queue = buildWave(n);
    R.spawnT = 1.4;
    R.waveLock = 0;
    banner('웨이브 ' + n, '몬스터를 만나면 사회 문제!');
    Sound.wave();
    updateHud();
    publish();
  }

  function buildWave(n) {
    var counts = [3, 3, 4, 3, 4, 4];
    var count = counts[n - 1] || 4;
    var q = [];
    for (var i = 0; i < count; i++) {
      var r = Math.random(), type = 'zombie';
      if (n >= 2 && r < 0.34) type = 'creeper';
      else if (n >= 2 && r < 0.6) type = 'skeleton';
      else if (r < 0.22) type = 'creeper';
      q.push({ type: type, gap: Math.max(4.5, 8.5 - n * 0.5) });
    }
    if (n === 4 || n === 6) q.push({ type: 'enderman', gap: 3 });
    return q;
  }

  function waveClear() {
    var bonus = 280 + R.wave * 60;
    R.score += bonus;
    R.waveLock = 2.2;
    R.pendingReward = (R.wave === 2 || R.wave === 4);
    R.nextWave = R.wave + 1;
    R.hp = Math.min(R.maxHp, R.hp + 1);
    if (R.wave > progress.bestLevel) progress.bestLevel = R.wave;
    toast('웨이브 ' + R.wave + ' 완료 · +' + bonus + '점 · 하트 1칸 회복');
    Sound.lvup();
    updateHud();
    publish();
    if (R.wave >= TOTAL_WAVES) { endRun(true); }
  }

  function checkWaveClear() {
    if (!R || R.state !== 'play') return;
    if (R.waveLock > 0 || R.queue.length || R.monsters.length) return;
    if (R.wave < 1 || R.wave > TOTAL_WAVES) return;
    waveClear();
  }

  function openReward() {
    R.state = 'reward';
    releasePointer();
    var options = [
      { icon: '🍎', title: '황금 사과', desc: '하트를 2칸 회복하고 최대 하트가 2칸 늘어납니다.' },
      { icon: '⛏', title: '다이아 곡괭이', desc: '이번 탐험 동안 채굴 속도가 2배가 됩니다.' },
      { icon: '💨', title: '신속의 물약', desc: '이동 속도가 15% 빨라집니다.' },
      { icon: '💚', title: '에메랄드 꾸러미', desc: '에메랄드 60개를 바로 받습니다.' }
    ];
    var html = '';
    for (var i = 0; i < options.length; i++) {
      html += '<button class="vr-card" data-i="' + i + '"><i>' + options[i].icon + '</i><b>' + options[i].title + '</b><span>' + options[i].desc + '</span></button>';
    }
    $('vr-cards').innerHTML = html;
    $('vreward').classList.remove('hidden');
    $('vr-cards').onclick = function (ev) {
      var btn = ev.target.closest('.vr-card');
      if (!btn) return;
      var i = Number(btn.getAttribute('data-i'));
      if (i === 0) { R.maxHp += 2; R.hp = Math.min(R.maxHp, R.hp + 2); }
      else if (i === 1) R.pickMul *= 2;
      else if (i === 2) R.speedMul += 0.15;
      else { save.gold += 60; persist(); }
      $('vreward').classList.add('hidden');
      R.state = 'play';
      Sound.lvup();
      toast(options[i].title + ' 획득!');
      updateHud();
      requestPointer();
      startWave(R.nextWave);
    };
  }

  /* ---------------------------------------------------------------- 피해/경험치 */
  function hurtPlayer(n) {
    if (!R) return;
    R.hp = Math.max(0, R.hp - n);
    R.hurtT = 0.45;
    Sound.hurt();
    var hearts = $('vh-hearts');
    if (hearts) {
      hearts.classList.add('beat');
      setTimeout(function () { hearts.classList.remove('beat'); }, 240);
    }
    updateHud();
    if (R.hp <= 0) endRun(false);
  }

  function addXp(n) {
    R.xp += n;
    var need = 90 + R.level * 45;
    var ups = 0;
    while (R.xp >= need) {
      R.xp -= need;
      R.level++;
      ups++;
      need = 90 + R.level * 45;
    }
    if (ups > 0) {
      save.level = R.level;
      persist();
      R.hp = Math.min(R.maxHp, R.hp + ups);
      Sound.lvup();
      toast('레벨 업! Lv.' + R.level + ' · 하트를 회복했습니다');
      updateHud();
    }
  }

  function updateBiome() {
    var b = biomeAt(P.x, P.z);
    if (b !== R.biome) {
      R.biome = b;
      if (!R.explored[b]) {
        R.explored[b] = true;
        R.score += 60;
        var bi = BIOMES[b] || BIOMES.grass;
        banner(bi.icon + ' ' + bi.name + ' 발견!', bi.name + ' · ' + bi.climate + ' (+60점)');
        Sound.lvup();
      }
      updateHud();
    }
  }

  /* ---------------------------------------------------------------- 루프 */
  function streamChunks() {
    if (!R || !P) return;
    var pcx = Math.floor(P.x / CH), pcz = Math.floor(P.z / CH);
    if (R.lastCx !== pcx || R.lastCz !== pcz) {
      R.lastCx = pcx; R.lastCz = pcz;
      updateChunks(P.x, P.z);
    }
    processBuildQueue(buildQueue.length > 20 ? 6 : 2);
  }

  function update(dt) {
    if (!R) return;
    R.dayT = (R.dayT + dt / DAY_LEN) % 1;
    if (R.hurtT > 0) R.hurtT = Math.max(0, R.hurtT - dt);
    if (R.invuln > 0) R.invuln = Math.max(0, R.invuln - dt);
    updateSky();
    if (R.state !== 'play') return;
    R.t += dt;

    updatePlayer(dt);
    streamChunks();
    updateMining(dt);
    updateMonsters(dt);
    updateDrops(dt);
    updateParticles(dt);
    updateBiome();

    if (R.waveLock > 0) {
      R.waveLock -= dt;
      if (R.waveLock <= 0) {
        if (R.pendingReward) { R.pendingReward = false; openReward(); }
        else startWave(R.nextWave);
      }
    }

    if (R.queue.length && R.waveLock <= 0) {
      R.spawnT -= dt;
      if (R.spawnT <= 0) {
        var item = R.queue.shift();
        spawnMonster(item.type);
        R.spawnT = item.gap * (nightAmount() > 0.5 ? 0.65 : 1);
      }
    }

    R.hbAt += dt;
    if (R.hbAt > 8) { R.hbAt = 0; publish(); }
    checkWaveClear();
  }

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
    lastTime = now;
    if (!R) return;
    update(dt);
    renderer.render(scene, camera);
  }

  /* ---------------------------------------------------------------- 흐름 */
  function startRun() {
    if (!profile.name) { shakeName(); return; }
    if (!texReady) { toast('월드를 준비하는 중입니다…'); return; }

    /* 이전 월드 정리 */
    if (R) {
      for (var i = 0; i < R.monsters.length; i++) { scene.remove(R.monsters[i].mesh); disposeGroup(R.monsters[i].mesh); }
      for (var j = 0; j < R.drops.length; j++) scene.remove(R.drops[j].mesh);
      for (var k = 0; k < R.particles.length; k++) scene.remove(R.particles[k].mesh);
    }
    for (var key in chunks) {
      if (!Object.prototype.hasOwnProperty.call(chunks, key)) continue;
      removeChunk(chunks[key]);
    }
    chunks = {};
    chunkMods = {};
    buildQueue = [];
    worldSeed = 1 + Math.floor(Math.random() * 999999);

    R = newRun();
    P = R.player;
    updateChunks(P.x, P.z);
    /* 시작 지점 주변은 바로 그려서 빈 화면이 보이지 않게 */
    for (var bq = 0; bq < 26 && buildQueue.length; bq++) {
      var cc = buildQueue.shift();
      cc.queued = false;
      if (chunks[chunkKey(cc.cx, cc.cz)]) buildChunkMesh(cc);
    }
    P.y = heightAt(P.x, P.z) + 1.2;
    handKey = '';
    renderHandItem();
    exitSent = false;
    progress.runs++;
    progress.firstSeen = progress.firstSeen || Date.now();
    saveProgress();
    R.level = Math.max(1, save.level);
    camera.position.set(P.x, P.y + 1.62, P.z);
    camera.rotation.set(P.pitch, P.yaw, 0, 'YXZ');

    $('vstart').classList.add('hidden');
    $('vresult').classList.add('hidden');
    $('vhud').classList.remove('hidden');
    updateMute();
    updateHud();
    logEvent('run_start', '블록 월드 3D · ' + unitInfo().name);
    publish();
    startWave(1);
    requestPointer();
  }

  function endRun(win) {
    if (!R) return;
    R.state = 'result';
    releasePointer();
    if (quizTimer) { clearInterval(quizTimer); quizTimer = null; }
    var score = Math.round(R.score);
    if (score > progress.bestScore) progress.bestScore = score;
    progress.lastScore = score;
    if (R.kills > progress.bestKills) progress.bestKills = R.kills;
    if (R.wave > progress.bestLevel) progress.bestLevel = R.wave;
    saveProgress();
    if (score > save.best.score) save.best.score = score;
    if (R.kills > save.best.kills) save.best.kills = R.kills;
    if (R.wave > save.best.waves) save.best.waves = R.wave;
    save.level = R.level;
    persist();
    publish();
    logEvent('run_end', '블록 월드 3D · ' + unitInfo().name + ' · ' + (win ? '월드 구출' : '쓰러짐') +
      ' · 웨이브 ' + R.wave + ' · 처치 ' + R.kills + ' · 점수 ' + score +
      ' · 정답 ' + R.correct + '/' + (R.correct + R.wrong) + ' · 지대 ' + Object.keys(R.explored).length);

    $('vr-title').textContent = win ? '월드를 구했어요!' : '쓰러졌습니다';
    $('vr-sub').textContent = win
      ? '여섯 웨이브를 모두 넘기고 3D 블록 월드를 지켜 냈습니다. 사회 문제도 척척 풀었어요.'
      : '하트를 모두 잃었습니다. 다시 들어가면 더 멀리 탐험할 수 있어요.';
    var explored = Object.keys(R.explored).length;
    $('vr-grid').innerHTML =
      '<div class="v-stat"><span>탐험 점수</span><b>' + fmt(score) + '</b><small>최고 ' + fmt(progress.bestScore) + '</small></div>' +
      '<div class="v-stat"><span>웨이브</span><b>' + R.wave + '</b><small>' + TOTAL_WAVES + ' 중</small></div>' +
      '<div class="v-stat"><span>처치</span><b>' + fmt(R.kills) + '</b><small>마리</small></div>' +
      '<div class="v-stat"><span>정답</span><b>' + R.correct + '</b><small>' + (R.correct + R.wrong) + '문제 중</small></div>' +
      '<div class="v-stat"><span>발견한 지대</span><b>' + explored + '</b><small>6 곳 중</small></div>' +
      '<div class="v-stat"><span>레벨</span><b>' + R.level + '</b><small>탐험가</small></div>' +
      '<div class="v-stat"><span>에메랄드</span><b>' + fmt(save.gold) + '</b><small>누적</small></div>' +
      '<div class="v-stat"><span>캔 블록</span><b>' + fmt(R.mined) + '</b><small>개</small></div>';
    $('vhud').classList.add('hidden');
    $('vquiz').classList.add('hidden');
    $('vreward').classList.add('hidden');
    $('vresult').classList.remove('hidden');
    updateRecordLine();
    if (win) Sound.lvup(); else Sound.lose();
  }

  function updateRecordLine() {
    var el = $('v-start-record');
    if (!el) return;
    el.innerHTML =
      '<span>최고 점수 <b>' + fmt(progress.bestScore) + '</b></span>' +
      '<span>최고 웨이브 <b>' + Math.min(TOTAL_WAVES, progress.bestLevel) + '</b></span>' +
      '<span>누적 정답 <b>' + fmt(progress.total ? Math.round(progress.correct / progress.total * 100) : 0) + '%</b></span>' +
      '<span>탐험가 Lv.<b>' + save.level + '</b></span>' +
      '<span>에메랄드 <b>' + fmt(save.gold) + '</b></span>';
  }

  function shakeName() {
    var el = $('v-name');
    if (!el) return;
    el.style.borderColor = '#ff6b5a';
    el.focus();
    toast('이름을 먼저 입력해 주세요');
    setTimeout(function () { el.style.borderColor = ''; }, 1200);
  }

  /* ---------------------------------------------------------------- HUD */
  var HEART_ROWS = ['.##.##.', '#######', '#######', '#######', '.#####.', '..###..', '...#...'];
  var lastHeartKey = '';

  function heartSvg(kind) {
    var cells = '';
    for (var y = 0; y < HEART_ROWS.length; y++) {
      for (var x = 0; x < HEART_ROWS[y].length; x++) {
        if (HEART_ROWS[y].charAt(x) !== '#') continue;
        var col;
        if (kind === 'full') col = (y === 0 || (x === 1 && y === 1)) ? '#ff5a4a' : '#e8322b';
        else col = '#3b1414';
        cells += '<rect x="' + x + '" y="' + y + '" width="1" height="1" fill="' + col + '"/>';
      }
    }
    return '<svg class="hp-heart" viewBox="0 0 7 7" shape-rendering="crispEdges">' + cells + '</svg>';
  }

  function renderHearts() {
    var box = $('vh-hearts');
    if (!box || !R) return;
    var key = R.hp + '/' + R.maxHp;
    if (key === lastHeartKey) return;
    lastHeartKey = key;
    var html = '';
    for (var i = 0; i < R.maxHp; i++) html += i < R.hp ? heartSvg('full') : heartSvg('empty');
    box.innerHTML = html;
  }

  var ITEM_ART = {
    sword: {
      pal: { b: '#c8c8c8', B: '#8f8f8f', h: '#6d4726', H: '#4f351d', g: '#a8763f' },
      rows: ['................', '.............bB.', '............bB..', '...........bB...', '..........bB....', '.........bB.....', '........bB......', '.......bB.......', '......bB........', '.....bB.........', '....gbB.........', '...gHhb.........', '..gHh...........', '.gH.............', '................', '................']
    },
    pickaxe: {
      pal: { b: '#b8b8b8', B: '#7c7c7c', h: '#6d4726', H: '#4f351d' },
      rows: ['................', '....BBBBBBBB....', '...BbbbbbbbbB...', '...BbB....BbB...', '....B...h...B...', '.......h........', '......h.........', '......h.........', '.....h..........', '.....h..........', '....h...........', '....h...........', '...h............', '...H............', '................', '................']
    },
    apple: {
      pal: { r: '#d8342b', R: '#a81f1a', l: '#7fe04f', s: '#5a3a1c' },
      rows: ['................', '........s.......', '......ll........', '.....lrrr.......', '....rRrrrr......', '...rRrrrrrr.....', '...rRrrrrrr.....', '...rrrrrrrr.....', '...rrrrrrrr.....', '...rrrrrrrr.....', '....rrrrrr......', '.....rrrr.......', '......rr........', '................', '................', '................']
    }
  };

  function iconCanvas(id) {
    var c = makeCanvas(32, 32), g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    var item = null;
    for (var i = 0; i < ITEMS.length; i++) if (ITEMS[i].id === id) item = ITEMS[i];
    if (item && item.kind === 'block' && atlasCanvas) {
      var tile = tileFor(item.block, 0);
      var col = tile % ATLAS_COLS, row = Math.floor(tile / ATLAS_COLS);
      g.drawImage(atlasCanvas, col * TPX, row * TPX, TPX, TPX, 0, 0, 32, 32);
    } else if (ITEM_ART[id]) {
      var art = ITEM_ART[id];
      var u = 2;
      for (var r = 0; r < art.rows.length; r++) {
        for (var cc = 0; cc < art.rows[r].length; cc++) {
          var ch = art.rows[r].charAt(cc);
          if (ch === '.') continue;
          g.fillStyle = art.pal[ch];
          g.fillRect(cc * u, r * u, u, u);
        }
      }
    }
    return c;
  }

  function renderHotbar() {
    var box = $('vh-hotbar');
    if (!box || !R) return;
    var html = '';
    for (var i = 0; i < ITEMS.length; i++) {
      var it = ITEMS[i];
      var count = it.kind === 'block' ? (R.inv[it.id] || 0) : null;
      html += '<button class="hb-slot' + (i === R.sel ? ' sel' : '') + (count === 0 ? ' empty' : '') + '" data-i="' + i + '">' +
        '<span class="hb-k">' + (i + 1) + '</span><canvas width="32" height="32" data-ico="' + it.id + '"></canvas>' +
        (count !== null ? '<span class="hb-n">' + count + '</span>' : '') + '</button>';
    }
    box.innerHTML = html;
    var cvs = box.querySelectorAll('canvas');
    for (var k = 0; k < cvs.length; k++) {
      var g2 = cvs[k].getContext('2d');
      g2.imageSmoothingEnabled = false;
      g2.clearRect(0, 0, 32, 32);
      g2.drawImage(iconCanvas(cvs[k].getAttribute('data-ico')), 0, 0);
    }
    box.onclick = function (ev) {
      var btn = ev.target.closest('.hb-slot');
      if (!btn) return;
      selectSlot(Number(btn.getAttribute('data-i')));
    };
    R.hotDirty = false;
  }

  function selectSlot(i) {
    if (!R || i < 0 || i >= ITEMS.length) return;
    var it = ITEMS[i];
    if (it.kind === 'food') { eatApple(); return; }
    R.sel = i;
    R.mining = false;
    handKey = '';
    renderHandItem();
    renderHotbar();
    toast(it.name + (it.kind === 'block' ? ' 선택 · 우클릭/E 로 설치' : ' 선택'));
  }

  function eatApple() {
    if (!R || (R.inv.apple || 0) <= 0) { toast('사과가 없습니다'); return; }
    if (R.hp >= R.maxHp) { toast('하트가 가득 차 있어요'); return; }
    R.inv.apple--;
    R.hp = Math.min(R.maxHp, R.hp + 2);
    R.hotDirty = true;
    Sound.pop();
    toast('사과를 먹었습니다 · 하트 2칸 회복');
    updateHud();
  }

  function updateHud() {
    if (!R) return;
    $('vh-name').innerHTML = '<b>' + escapeHtml(profile.name || '탐험가') + '</b><i>' + escapeHtml(profile.group) + '</i>';
    renderHearts();
    var bi = BIOMES[R.biome] || BIOMES.grass;
    var night = nightAmount() > 0.5;
    $('vh-biome').textContent = bi.icon + ' ' + bi.name + ' · ' + bi.climate + (night ? ' · 🌙 밤' : ' · ☀ 낮');
    $('vh-wave').textContent = '웨이브 ' + Math.max(1, R.wave) + ' / ' + TOTAL_WAVES;
    $('vh-emerald').textContent = fmt(save.gold);
    $('vh-score').textContent = fmt(R.score);
    $('vh-lv').textContent = 'Lv.' + R.level;
    var need = 90 + R.level * 45;
    $('vh-xp-fill').style.width = (clamp(R.xp / need, 0, 1) * 100) + '%';

    var boss = null;
    for (var i = 0; i < R.monsters.length; i++) if (R.monsters[i].boss) boss = R.monsters[i];
    var bossBox = $('vh-boss');
    if (boss) {
      bossBox.classList.remove('hidden');
      $('vh-boss-fill').style.width = (boss.hp / boss.maxHp * 100) + '%';
    } else {
      bossBox.classList.add('hidden');
    }
    if (R.hotDirty) renderHotbar();
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $('v-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.add('hidden'); }, 2200);
  }
  var bannerTimer = null;
  function banner(title, sub) {
    var el = $('v-banner');
    if (!el) return;
    el.innerHTML = escapeHtml(title) + (sub ? '<small>' + escapeHtml(sub) + '</small>' : '');
    el.classList.remove('hidden');
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () { el.classList.add('hidden'); }, 1800);
  }

  /* ---------------------------------------------------------------- 포인터 */
  function requestPointer() {
    if (isTouch || !useLock || !canvas || R && R.state !== 'play') return;
    try {
      var p = canvas.requestPointerLock();
      if (p && p.catch) p.catch(function () { });
    } catch (e) { }
  }
  function releasePointer() {
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { }
  }

  function onPointerLockChange() {
    var locked = document.pointerLockElement === canvas;
    var hint = $('mc-lockhint');
    if (hint) hint.classList.toggle('hidden', locked || isTouch);
    if (!locked && R && R.state === 'play' && !isTouch) openPause();
  }

  function openPause() {
    if (!R || R.state !== 'play') return;
    R.state = 'pause';
    R.mining = false;
    releasePointer();
    $('vpause').classList.remove('hidden');
  }
  function closePause() {
    if (!R || R.state !== 'pause') return;
    R.state = 'play';
    $('vpause').classList.add('hidden');
    requestPointer();
  }

  function bindInput() {
    document.addEventListener('pointerlockchange', onPointerLockChange);

    document.addEventListener('keydown', function (ev) {
      var k = ev.key;
      if (k === 'Escape') return;
      if (k === 'm' || k === 'M') { Sound.setOn(!Sound.getOn()); return; }
      if (quizOpen) {
        if (k === 'Enter' && Q && Q.answered) { ev.preventDefault(); closeQuiz(); return; }
        var n = Number(k);
        if (n >= 1 && n <= 4 && Q && !Q.answered && Q.display) {
          var btn = document.querySelector('.vq-choice[data-i="' + (n - 1) + '"]');
          if (btn) { ev.preventDefault(); pickChoice(n - 1, btn); }
        }
        return;
      }
      if (!R || R.state !== 'play') return;
      if (k === 'w' || k === 'W' || k === 'ArrowUp') { keys.up = true; ev.preventDefault(); }
      if (k === 's' || k === 'S' || k === 'ArrowDown') { keys.down = true; ev.preventDefault(); }
      if (k === 'a' || k === 'A' || k === 'ArrowLeft') { keys.left = true; ev.preventDefault(); }
      if (k === 'd' || k === 'D' || k === 'ArrowRight') { keys.right = true; ev.preventDefault(); }
      if (k === ' ') { keys.jump = true; ev.preventDefault(); }
      if (k === 'e' || k === 'E') { ev.preventDefault(); placeBlock(); }
      if (k >= '1' && k <= '9') selectSlot(Number(k) - 1);
    });

    document.addEventListener('keyup', function (ev) {
      var k = ev.key;
      if (k === 'w' || k === 'W' || k === 'ArrowUp') keys.up = false;
      if (k === 's' || k === 'S' || k === 'ArrowDown') keys.down = false;
      if (k === 'a' || k === 'A' || k === 'ArrowLeft') keys.left = false;
      if (k === 'd' || k === 'D' || k === 'ArrowRight') keys.right = false;
      if (k === ' ') keys.jump = false;
    });

    var dragLook = false;
    document.addEventListener('mousemove', function (ev) {
      if (!R || R.state !== 'play') return;
      if (document.pointerLockElement === canvas) {
        P.yaw -= ev.movementX * 0.0024;
        P.pitch = clamp(P.pitch - ev.movementY * 0.0024, -1.55, 1.55);
      } else if (dragLook && ev.buttons) {
        /* 포인터 고정이 안 되는 환경에서는 드래그로 시점 회전 */
        P.yaw -= ev.movementX * 0.0032;
        P.pitch = clamp(P.pitch - ev.movementY * 0.0032, -1.55, 1.55);
      }
    });

    canvas.addEventListener('mousedown', function (ev) {
      if (!R || R.state !== 'play') return;
      if (!isTouch && !document.pointerLockElement) { requestPointer(); dragLook = true; }
      if (ev.button === 0) { R.mining = true; R.swing = 1; }
      else if (ev.button === 2) { ev.preventDefault(); placeBlock(); }
    });
    window.addEventListener('mouseup', function (ev) {
      dragLook = false;
      if (R && ev.button === 0) R.mining = false;
    });
    canvas.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });

    /* 터치 시점 회전 */
    var lookId = null, lookX = 0, lookY = 0;
    canvas.addEventListener('touchstart', function (ev) {
      if (!R || R.state !== 'play') return;
      if (ev.touches.length === 1) {
        lookId = ev.touches[0].identifier;
        lookX = ev.touches[0].clientX;
        lookY = ev.touches[0].clientY;
      }
      ev.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchmove', function (ev) {
      if (!R || R.state !== 'play' || lookId === null) return;
      for (var i = 0; i < ev.touches.length; i++) {
        var t = ev.touches[i];
        if (t.identifier !== lookId) continue;
        var dx = t.clientX - lookX, dy = t.clientY - lookY;
        lookX = t.clientX; lookY = t.clientY;
        P.yaw -= dx * 0.006;
        P.pitch = clamp(P.pitch - dy * 0.006, -1.5, 1.5);
      }
      ev.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchend', function (ev) {
      if (ev.touches.length === 0) lookId = null;
    });

    /* 버튼 */
    var mineBtn = $('btn-mine');
    mineBtn.addEventListener('pointerdown', function (ev) {
      ev.preventDefault();
      if (!R || R.state !== 'play') return;
      R.mining = true;
      R.swing = 1;
      mineBtn.classList.add('on');
    });
    function stopMine() { if (R) R.mining = false; mineBtn.classList.remove('on'); }
    mineBtn.addEventListener('pointerup', stopMine);
    mineBtn.addEventListener('pointercancel', stopMine);

    $('btn-place').addEventListener('pointerdown', function (ev) { ev.preventDefault(); placeBlock(); });
    var jumpBtn = $('btn-jump');
    jumpBtn.addEventListener('pointerdown', function (ev) { ev.preventDefault(); keys.jump = true; jumpBtn.classList.add('on'); });
    function stopJump() { keys.jump = false; jumpBtn.classList.remove('on'); }
    jumpBtn.addEventListener('pointerup', stopJump);
    jumpBtn.addEventListener('pointerleave', stopJump);
    jumpBtn.addEventListener('pointercancel', stopJump);

    /* 조이스틱 */
    var joy = $('joy'), knob = $('joy-knob');
    var joyId = null, joyCenter = null;
    joy.addEventListener('pointerdown', function (ev) {
      ev.preventDefault();
      var r = joy.getBoundingClientRect();
      joyCenter = { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 };
      joyId = ev.pointerId;
      try { joy.setPointerCapture(joyId); } catch (e) { }
    });
    joy.addEventListener('pointermove', function (ev) {
      if (joyId === null || !joyCenter || !R) return;
      ev.preventDefault();
      var dx = ev.clientX - joyCenter.x, dy = ev.clientY - joyCenter.y;
      var d = Math.sqrt(dx * dx + dy * dy) || 1;
      var max = joyCenter.r * 0.72;
      var k = Math.min(1, d / max);
      var nx = (dx / d) * k, ny = (dy / d) * k;
      knob.style.transform = 'translate(' + (nx * max) + 'px,' + (ny * max) + 'px)';
      R.joy = { dx: Math.abs(nx) < 0.18 ? 0 : nx, dy: Math.abs(ny) < 0.18 ? 0 : ny };
    });
    function joyEnd(ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      joyId = null; joyCenter = null;
      knob.style.transform = '';
      if (R) R.joy = { dx: 0, dy: 0 };
    }
    joy.addEventListener('pointerup', joyEnd);
    joy.addEventListener('pointercancel', joyEnd);
    joy.addEventListener('pointerleave', joyEnd);

    $('vh-mute').addEventListener('click', function () { Sound.setOn(!Sound.getOn()); });
    $('vh-pause').addEventListener('click', openPause);
    $('vp-resume').addEventListener('click', closePause);
    $('vp-quit').addEventListener('click', function () {
      $('vpause').classList.add('hidden');
      endRun(false);
    });
    $('vq-next').addEventListener('click', closeQuiz);
    $('v-btn-start').addEventListener('click', startRun);
    $('v-btn-again').addEventListener('click', startRun);
    $('v-btn-home').addEventListener('click', function () {
      $('vresult').classList.add('hidden');
      $('vstart').classList.remove('hidden');
      $('vhud').classList.add('hidden');
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && R && R.state === 'play') openPause();
    });
    window.addEventListener('pagehide', sendExit);
    window.addEventListener('beforeunload', sendExit);
  }

  /* ---------------------------------------------------------------- 시작 화면 */
  function bindStart() {
    var nameInput = $('v-name');
    var groupInput = $('v-group');
    nameInput.value = profile.name;
    groupInput.value = profile.group;
    nameInput.addEventListener('input', function () {
      profile.name = String(this.value || '').replace(/\s+/g, ' ').trim().slice(0, 12);
      this.style.borderColor = '';
      saveProfile();
      if (profile.name) schedulePublish(1500);
    });
    groupInput.addEventListener('change', function () {
      profile.group = /^6-[1-6]$/.test(this.value) ? this.value : '6-1';
      groupInput.value = profile.group;
      saveProfile();
      schedulePublish(500);
    });
    nameInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); startRun(); }
    });

    var chips = document.querySelectorAll('.v-chip[data-unit]');
    for (var i = 0; i < chips.length; i++) {
      chips[i].addEventListener('click', function () {
        menuUnit = this.getAttribute('data-unit');
        if (!unitOk(menuUnit)) menuUnit = 'social';
        saveProfile();
        for (var j = 0; j < chips.length; j++) chips[j].classList.toggle('sel', chips[j] === this);
      });
      chips[i].classList.toggle('sel', chips[i].getAttribute('data-unit') === menuUnit);
    }
    updateRecordLine();
  }

  /* ---------------------------------------------------------------- 부트 */
  function boot() {
    if (!THREE) {
      var startBtn = $('v-btn-start');
      if (startBtn) { startBtn.disabled = true; startBtn.textContent = '3D를 불러오지 못했어요'; }
      return;
    }
    isTouch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    if (isTouch) $('mc-lockhint').classList.add('hidden');

    loadSave();
    loadProfile();
    loadProgress();

    setBadge(SYNC ? (SYNC.config().configured ? 'idle' : 'local') : 'local');

    loadTextures(function () {
      initThree();
      R = newRun();
      P = R.player;
      bindStart();
      bindInput();
      updateMute();
      updateHud();
      renderHotbar();
      lastTime = performance.now();
      rafId = requestAnimationFrame(frame);
    });

    if (SYNC) {
      if (profile.name) {
        setTimeout(function () { pullAdmin(); publish(); }, 1200);
      }
      hbTimer = setInterval(function () {
        pullAdmin();
        if (profile.name && (!R || isLive(R.state))) publish();
      }, HEARTBEAT_MS);
      adminTimer = setInterval(pullAdmin, ADMIN_POLL_MS);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
