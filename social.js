/* ==========================================================================
   블록 월드 — 6학년 2학기 사회 · 마인크래프트풍 블록 탐험
   - 16px 픽셀 텍스처로 만든 블록 세계(초원·숲·사막·설원·돌산·바다)
   - 곡괭이로 블록을 캐고(금이 가며 부서짐) 블록을 설치
   - 낮/밤 순환, 크리퍼·좀비·스켈레톤·엔더맨과 조우하면 사회 문제 출제
   - 정답이면 한 방 처치 + 에메랄드/경험치 드롭, 오답이면 하트 피해
   ========================================================================== */
(function () {
  'use strict';

  /* ---------------------------------------------------------------- 기본 상수 */
  var W = 1120, H = 700;            // 화면(무대) 크기
  var TILE = 48;                    // 블록 한 칸
  var COLS = 44, ROWS = 30;         // 월드 크기 (블록 수)
  var WORLD_W = COLS * TILE, WORLD_H = ROWS * TILE;
  var TOTAL_WAVES = 6;
  var QUIZ_TIME = 60;
  var DAY_LEN = 210;                // 하루(낮+밤) 길이, 초
  var HEART_MAX = 10;               // 픽셀 하트 10칸
  var REACH = TILE * 2.2;

  var BANK = window.SocialBank;
  var SYNC = window.ArcanaSync || null;
  var HEARTBEAT_MS = 8000;
  var ADMIN_POLL_MS = 12000;

  var PROFILE_KEY = 'voyage_profile_v1';
  var SAVE_KEY = 'voyage_save_v1';
  var STATS_KEY = 'voyage_stats_v1';

  var canvas, ctx, worldCv, worldCtx, nightCv, nightCtx;

  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function rint(a, b) { return Math.floor(a + Math.random() * (b - a + 1)); }
  function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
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
  function hash2(x, y, s) {
    var n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
    return n - Math.floor(n);
  }
  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  /* ---------------------------------------------------------------- 저장 */
  var save = { gold: 0, level: 1, mute: false, best: { score: 0, kills: 0, waves: 0 } };
  var profile = { name: '', group: '6-1' };
  var progress = {
    total: 0, first: 0, correct: 0, byUnit: {},
    bestScore: 0, bestLevel: 1, bestKills: 0, runs: 0, lastScore: 0, firstSeen: 0
  };
  var menuUnit = 'social';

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
        master.gain.value = 0.26;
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
      dig: function () { tone('square', 190, 130, 0.05, 0.05); },
      break: function () { tone('square', 260, 90, 0.13, 0.075); tone('triangle', 150, 70, 0.16, 0.06, 0.03); },
      place: function () { tone('square', 230, 300, 0.06, 0.06); },
      step: function () { tone('triangle', 120, 90, 0.03, 0.025); },
      pop: function () { tone('sine', 520, 780, 0.08, 0.07); },
      coin: function () { tone('sine', 880, 1320, 0.09, 0.07); tone('sine', 1320, 1560, 0.1, 0.05, 0.08); },
      hurt: function () { tone('sawtooth', 210, 90, 0.24, 0.1); },
      hiss: function () { tone('square', 900, 1400, 0.35, 0.04); tone('square', 1200, 700, 0.35, 0.03, 0.02); },
      boom: function () { tone('sawtooth', 130, 40, 0.5, 0.13); tone('square', 90, 30, 0.45, 0.08, 0.02); },
      arrow: function () { tone('triangle', 700, 320, 0.07, 0.05); },
      lvup: function () { tone('sine', 660, 880, 0.1, 0.08); tone('sine', 880, 1180, 0.12, 0.07, 0.08); tone('sine', 1180, 1480, 0.14, 0.06, 0.18); },
      ok: function () { tone('sine', 640, 960, 0.12, 0.09); tone('sine', 960, 1280, 0.14, 0.07, 0.09); },
      no: function () { tone('square', 300, 150, 0.22, 0.08); },
      wave: function () { tone('sine', 520, 780, 0.16, 0.08); tone('sine', 780, 1040, 0.2, 0.07, 0.12); },
      lose: function () { tone('sawtooth', 300, 80, 0.7, 0.11); }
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
        subject: 'social',
        unit: prob.unit,
        question: probText(prob),
        chosen: chosen || '',
        correct: probCorrectText(prob),
        firstTry: !!firstTry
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
        if (control.bestLevel > progress.bestLevel) progress.bestLevel = control.bestLevel;
        if (control.bestKills > progress.bestKills) progress.bestKills = control.bestKills;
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

  /* ---------------------------------------------------------------- 블록 정의 */
  var BLOCK = {
    grass: { solid: false, hard: 0.34, drop: 'dirt', to: 'dirt', name: '잔디 블록' },
    dirt: { solid: false, hard: 0.32, drop: 'dirt', to: 'cave', name: '흙' },
    sand: { solid: false, hard: 0.28, drop: 'sand', to: 'cave', name: '모래' },
    snow: { solid: false, hard: 0.26, drop: 'snow', to: 'dirt', name: '눈' },
    cave: { solid: false, hard: 0, drop: null, name: '동굴 바닥' },
    log: { solid: true, hard: 0.55, drop: 'log', to: 'grass', name: '원목' },
    tree: { solid: true, hard: 0.6, drop: 'log', to: 'grass', name: '나무' },
    leaves: { solid: true, hard: 0.24, drop: 'leaves', to: 'cave', name: '나뭇잎' },
    stone: { solid: true, hard: 0.95, drop: 'cobble', to: 'cave', name: '돌' },
    cobble: { solid: true, hard: 0.75, drop: 'cobble', to: 'cave', name: '조약돌' },
    ore_emerald: { solid: true, hard: 1.15, drop: 'emerald', to: 'cave', name: '에메랄드 원석' },
    ore_diamond: { solid: true, hard: 1.4, drop: 'diamond', to: 'cave', name: '다이아몬드 원석' },
    water: { solid: true, hard: 0, drop: null, name: '물' },
    bedrock: { solid: true, hard: 0, drop: null, name: '기반암' },
    torch: { solid: false, hard: 0.08, drop: 'torch', to: 'grass', name: '횃불' }
  };

  /* ---------------------------------------------------------------- 텍스처 */
  var TEX = {};

  function texFrom(fn) {
    var c = makeCanvas(16, 16), g = c.getContext('2d');
    for (var y = 0; y < 16; y++) {
      for (var x = 0; x < 16; x++) {
        var col = fn(x, y);
        if (!col) continue;
        g.fillStyle = col;
        g.fillRect(x, y, 1, 1);
      }
    }
    return c;
  }
  function pix(g, x, y, w, h, col) { g.fillStyle = col; g.fillRect(x, y, w, h); }

  /* 원석·돌 공통 바탕 픽셀 */
  function stonePixel(x, y) {
    var r = hash2(x, y, 17);
    if (r < 0.08) return '#6a6a6a';
    if (r < 0.45) return '#7f7f7f';
    if (r < 0.85) return '#8e8e8e';
    return '#9d9d9d';
  }

  function buildTextures() {
    /* 잔디 */
    TEX.grass = texFrom(function (x, y) {
      var r = hash2(x, y, 3);
      if (r < 0.1) return '#41772a';
      if (r < 0.5) return '#59a336';
      if (r < 0.86) return '#68b642';
      return '#7cc94f';
    });
    (function () {
      var g = TEX.grass.getContext('2d');
      var tufts = [[2, 3], [7, 8], [11, 4], [5, 12], [13, 10]];
      for (var i = 0; i < tufts.length; i++) {
        pix(g, tufts[i][0], tufts[i][1], 1, 2, '#3f7a24');
        pix(g, tufts[i][0] + 1, tufts[i][1], 1, 1, '#8ad35c');
      }
    })();

    /* 흙 */
    TEX.dirt = texFrom(function (x, y) {
      var r = hash2(x, y, 7);
      if (r < 0.12) return '#5e3c21';
      if (r < 0.5) return '#7a4f2c';
      if (r < 0.85) return '#8a5a34';
      return '#96653c';
    });

    /* 모래 */
    TEX.sand = texFrom(function (x, y) {
      var r = hash2(x, y, 11);
      if (r < 0.1) return '#c9b478';
      if (r < 0.55) return '#e3d39b';
      if (r < 0.9) return '#eddfab';
      return '#f5ebc6';
    });

    /* 눈 */
    TEX.snow = texFrom(function (x, y) {
      var r = hash2(x, y, 13);
      if (r < 0.1) return '#bfd2e6';
      if (r < 0.45) return '#dbe8f4';
      if (r < 0.82) return '#eef5fc';
      return '#ffffff';
    });

    /* 돌 */
    TEX.stone = texFrom(stonePixel);

    /* 조약돌 */
    TEX.cobble = texFrom(function (x, y) {
      var cx = Math.floor(x / 5), cy = Math.floor(y / 5);
      var edge = (x % 5 === 0) || (y % 5 === 0);
      var r = hash2(cx, cy, 23);
      if (edge) return '#4f4f4f';
      if (r < 0.3) return '#7a7a7a';
      if (r < 0.7) return '#8f8f8f';
      return '#a4a4a4';
    });

    /* 원목 */
    TEX.log = texFrom(function (x, y) {
      var n = hash2(x, y, 29);
      var col;
      if (n < 0.14) col = '#4f351d';
      else if (n < 0.5) col = '#6d4726';
      else if (n < 0.85) col = '#85562e';
      else col = '#96653a';
      /* 나뭇결 — 폭이 제각각인 세로 줄기 */
      if (x === 2 || x === 6 || x === 11 || x === 14) col = n < 0.55 ? '#57391d' : '#6a4423';
      if (x === 3 && (y % 5 === 1)) col = '#57391d';
      return col;
    });
    (function () {
      var g = TEX.log.getContext('2d');
      pix(g, 7, 3, 2, 2, '#a8763f');
      pix(g, 7, 4, 1, 1, '#c08d4d');
      pix(g, 8, 11, 2, 2, '#8a5a34');
      pix(g, 9, 12, 1, 1, '#57391d');
    })();

    /* 나뭇잎 */
    TEX.leaves = texFrom(function (x, y) {
      var r = hash2(x, y, 31);
      if (r < 0.1) return '#1f4a17';
      if (r < 0.35) return '#2f6b24';
      if (r < 0.65) return '#3f8b2e';
      if (r < 0.9) return '#4fa03a';
      return '#63b74a';
    });
    (function () {
      var g = TEX.leaves.getContext('2d');
      var holes = [[2, 3], [10, 4], [5, 10], [12, 12]];
      for (var i = 0; i < holes.length; i++) pix(g, holes[i][0], holes[i][1], 2, 2, '#173a12');
      pix(g, 4, 1, 2, 1, '#7cc95a');
      pix(g, 9, 8, 2, 1, '#7cc95a');
      pix(g, 2, 13, 2, 1, '#7cc95a');
    })();

    /* 나무 — 잎사귀 우산 + 아래로 보이는 줄기 */
    TEX.tree = makeCanvas(16, 16);
    (function () {
      var g = TEX.tree.getContext('2d');
      g.drawImage(TEX.leaves, 0, 0);
      pix(g, 7, 9, 3, 6, '#6d4726');
      pix(g, 7, 9, 1, 6, '#8b5f38');
      pix(g, 9, 9, 1, 6, '#4f351d');
      pix(g, 6, 14, 5, 2, 'rgba(0,0,0,0.18)');
      pix(g, 0, 0, 16, 1, 'rgba(0,0,0,0.10)');
    })();

    /* 동굴 바닥 */
    TEX.cave = texFrom(function (x, y) {
      var r = hash2(x, y, 37);
      if (r < 0.14) return '#242424';
      if (r < 0.55) return '#333333';
      if (r < 0.9) return '#3c3c3c';
      return '#474747';
    });

    /* 기반암 */
    TEX.bedrock = texFrom(function (x, y) {
      var r = hash2(x, y, 41);
      if (r < 0.3) return '#151515';
      if (r < 0.7) return '#2a2a2a';
      return '#4a4a4a';
    });

    /* 물 */
    TEX.water = texFrom(function (x, y) {
      var r = hash2(x, y, 43);
      var wave = Math.sin((x + y * 0.6) * 0.9) > 0.75;
      if (wave) return '#5aa8de';
      if (r < 0.3) return '#2f6fa8';
      if (r < 0.75) return '#3b82bd';
      return '#4a94cd';
    });

    /* 에메랄드 원석 */
    TEX.ore_emerald = texFrom(stonePixel);
    (function () {
      var g = TEX.ore_emerald.getContext('2d');
      var gems = [[3, 4], [9, 3], [6, 9], [11, 10]];
      for (var i = 0; i < gems.length; i++) {
        var gx = gems[i][0], gy = gems[i][1];
        pix(g, gx, gy, 3, 2, '#0e6b3a');
        pix(g, gx, gy, 2, 1, '#35e07e');
        pix(g, gx + 1, gy + 1, 1, 1, '#9bffc9');
        pix(g, gx, gy + 2, 2, 1, '#12a356');
      }
    })();

    /* 다이아몬드 원석 */
    TEX.ore_diamond = texFrom(stonePixel);
    (function () {
      var g = TEX.ore_diamond.getContext('2d');
      var gems = [[2, 5], [8, 2], [5, 10], [11, 11]];
      for (var i = 0; i < gems.length; i++) {
        var gx = gems[i][0], gy = gems[i][1];
        pix(g, gx, gy, 3, 2, '#116b7e');
        pix(g, gx, gy, 2, 1, '#5ff0ff');
        pix(g, gx + 1, gy + 1, 1, 1, '#d8ffff');
        pix(g, gx, gy + 2, 2, 1, '#27b6cc');
      }
    })();

    /* 횃불 */
    TEX.torch = makeCanvas(16, 16);
    (function () {
      var g = TEX.torch.getContext('2d');
      g.drawImage(TEX.grass, 0, 0);
      pix(g, 7, 7, 2, 7, '#6d4726');
      pix(g, 7, 12, 2, 2, '#4f351d');
      pix(g, 6, 4, 4, 4, '#f0a021');
      pix(g, 7, 3, 2, 4, '#ffd451');
      pix(g, 7, 4, 1, 1, '#fff6c9');
      pix(g, 5, 5, 1, 1, '#e2741a');
      pix(g, 10, 5, 1, 1, '#e2741a');
    })();
  }

  /* 48px로 구운 타일 캐시 */
  var TILE_CACHE = {};
  function tileImage(id) {
    if (TILE_CACHE[id]) return TILE_CACHE[id];
    var src = TEX[id];
    if (!src) return null;
    var c = makeCanvas(TILE, TILE), g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(src, 0, 0, TILE, TILE);
    TILE_CACHE[id] = c;
    return c;
  }

  /* ---------------------------------------------------------------- 아이템 */
  var ITEMS = [
    { id: 'sword', name: '나무 검', kind: 'tool' },
    { id: 'pickaxe', name: '돌 곡괭이', kind: 'tool' },
    { id: 'grass', name: '잔디 블록', kind: 'block', block: 'grass' },
    { id: 'cobble', name: '조약돌', kind: 'block', block: 'cobble' },
    { id: 'log', name: '원목', kind: 'block', block: 'log' },
    { id: 'leaves', name: '나뭇잎', kind: 'block', block: 'leaves' },
    { id: 'torch', name: '횃불', kind: 'block', block: 'torch' },
    { id: 'dirt', name: '흙', kind: 'block', block: 'dirt' },
    { id: 'apple', name: '사과', kind: 'food' }
  ];

  /* 픽셀 아이템 그림 (16x16 문자열) */
  var ITEM_ART = {
    sword: {
      pal: { b: '#c8c8c8', B: '#8f8f8f', h: '#6d4726', H: '#4f351d', g: '#a8763f' },
      rows: [
        '................',
        '.............bB.',
        '............bB..',
        '...........bB...',
        '..........bB....',
        '.........bB.....',
        '........bB......',
        '.......bB.......',
        '......bB........',
        '.....bB.........',
        '....gbB.........',
        '...gHhb.........',
        '..gHh...........',
        '.gH.............',
        '................',
        '................'
      ]
    },
    pickaxe: {
      pal: { b: '#b8b8b8', B: '#7c7c7c', h: '#6d4726', H: '#4f351d' },
      rows: [
        '................',
        '....BBBBBBBB....',
        '...BbbbbbbbbB...',
        '...BbB....BbB...',
        '....B...h...B...',
        '.......h........',
        '......h.........',
        '......h.........',
        '.....h..........',
        '.....h..........',
        '....h...........',
        '....h...........',
        '...h............',
        '...H............',
        '................',
        '................'
      ]
    },
    apple: {
      pal: { r: '#d8342b', R: '#a81f1a', l: '#7fe04f', s: '#5a3a1c' },
      rows: [
        '................',
        '........s.......',
        '......ll........',
        '.....lrrr.......',
        '....rRrrrr......',
        '...rRrrrrrr.....',
        '...rRrrrrrr.....',
        '...rrrrrrrr.....',
        '...rrrrrrrr.....',
        '...rrrrrrrr.....',
        '....rrrrrr......',
        '.....rrrr.......',
        '......rr........',
        '................',
        '................',
        '................'
      ]
    },
    torch: {
      pal: { s: '#6d4726', S: '#4f351d', f: '#ffd451', F: '#f0a021' },
      rows: [
        '................',
        '.......ff.......',
        '......ffff......',
        '......fFFf......',
        '.......FF.......',
        '.......ss.......',
        '.......ss.......',
        '.......ss.......',
        '.......ss.......',
        '.......ss.......',
        '.......ss.......',
        '.......SS.......',
        '................',
        '................',
        '................',
        '................'
      ]
    }
  };

  /* 몬스터·캐릭터 픽셀 그림 */
  var ART = {
    creeper: {
      pal: { G: '#57b957', D: '#3f8f3f', K: '#121212', L: '#6cc96c' },
      rows: [
        '................',
        '...GGDGGGGDGG...',
        '..GGGGGGGGGGGG..',
        '..GGKKGGGGKKGG..',
        '..GGKKGGGGKKGG..',
        '..GGGGGGGGGGGG..',
        '..GGDKKKKKKDGG..',
        '..GGGKKKKKKGGG..',
        '..GGGKGGGGKGGG..',
        '..GGGGGGGGGGGG..',
        '..GGDGGKGGGDGG..',
        '...GGGGGGGGGG...',
        '....GG....GG....',
        '....GG....GG....',
        '................',
        '................'
      ]
    },
    zombie: {
      pal: { H: '#5d9e56', K: '#1a1a1a', B: '#2f6f8f', L: '#2c3570', M: '#3f6b46' },
      rows: [
        '................',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '....HKKHHKKH....',
        '....HKKHHKKH....',
        '....HHHHHHHH....',
        '....HHKKKKHH....',
        '...BBBBBBBBBB...',
        '..HBBBBBBBBBBH..',
        '..HBBBBBBBBBBH..',
        '...BBBBBBBBBB...',
        '....LLLLLLLL....',
        '....LLL..LLL....',
        '....LLL..LLL....',
        '................',
        '................'
      ]
    },
    skeleton: {
      pal: { W: '#dcdcdc', K: '#262626', B: '#8a5a34' },
      rows: [
        '................',
        '....WWWWWWWW....',
        '....WKKWWKKW....',
        '....WKKWWKKW....',
        '....WWWWWWWW....',
        '.....WKKKKW.....',
        '....WWWWWWWW....',
        '...WW.WW.WW.WW..',
        '....WWWWWWWW....',
        '....WW.WW.WW....',
        '....WWWWWWWW....',
        '.....WW..WW.....',
        '.....WW..WW.....',
        '................',
        '................',
        '................'
      ]
    },
    enderman: {
      pal: { B: '#101018', P: '#c06bff', D: '#05050a' },
      rows: [
        '................',
        '..BBBBBBBBBBBB..',
        '..BBBPPBBPPBBB..',
        '..BBBPPBBPPBBB..',
        '..BBBBBBBBBBBB..',
        '..BBBBBBBBBBBB..',
        '..BBBBBBBBBBBB..',
        '..BBBBBBBBBBBB..',
        '..BB.BBBBBB.BB..',
        '..BB.BBBBBB.BB..',
        '..BB.BBBBBB.BB..',
        '..BB.BBBBBB.BB..',
        '.....BBBBBB.....',
        '.....BB..BB.....',
        '.....BB..BB.....',
        '................'
      ]
    },
    player: {
      pal: { H: '#3b2a17', S: '#c98f63', K: '#1b2a44', M: '#8a5a34', T: '#2f9fc9', L: '#2c3570', W: '#1b2a44' },
      rows: [
        '................',
        '....HHHHHHHH....',
        '....HHHHHHHH....',
        '....SSKSSKSS....',
        '....SSSSSSSS....',
        '....SSSMMSSS....',
        '....TTTTTTTT....',
        '...STTTTTTTTS...',
        '...STTTTTTTTS...',
        '....TTTTTTTT....',
        '....TTTTTTTT....',
        '....LLLLLLLL....',
        '....LLL..LLL....',
        '....LLL..LLL....',
        '................',
        '................'
      ]
    }
  };

  function artCanvas(key, scale) {
    var art = ART[key] || ITEM_ART[key];
    if (!art) return null;
    var unit = scale || 1;
    var c = makeCanvas(16 * unit, 16 * unit), g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    for (var r = 0; r < art.rows.length; r++) {
      var line = art.rows[r];
      for (var col = 0; col < line.length; col++) {
        var ch = line.charAt(col);
        if (ch === '.' || ch === ' ') continue;
        var color = art.pal[ch];
        if (!color) continue;
        g.fillStyle = color;
        g.fillRect(col * unit, r * unit, unit, unit);
      }
    }
    return c;
  }

  /* ---------------------------------------------------------------- 월드 생성 */
  var grid = [];        // grid[y][x] = 블록 id
  var biomeGrid = [];   // biomeGrid[y][x] = 바이옴 id

  var BIOMES = {
    grass: { name: '초원', climate: '온대 기후', icon: '🌳' },
    forest: { name: '숲', climate: '온대 기후', icon: '🌲' },
    desert: { name: '사막', climate: '건조 기후', icon: '🏜️' },
    snow: { name: '설원', climate: '한대 기후', icon: '❄️' },
    stone: { name: '돌산', climate: '고산 지대', icon: '⛰️' },
    ocean: { name: '바다', climate: '해양', icon: '🌊' }
  };

  var ZONES = [
    { b: 'snow', cx: 7, cy: 5 },
    { b: 'stone', cx: 37, cy: 4 },
    { b: 'desert', cx: 38, cy: 23 },
    { b: 'ocean', cx: 6, cy: 24 },
    { b: 'forest', cx: 14, cy: 16 },
    { b: 'forest', cx: 30, cy: 13 },
    { b: 'grass', cx: 22, cy: 14 },
    { b: 'grass', cx: 20, cy: 6 }
  ];

  function genWorld() {
    grid = [];
    biomeGrid = [];
    var x, y, i;
    for (y = 0; y < ROWS; y++) {
      grid[y] = [];
      biomeGrid[y] = [];
      for (x = 0; x < COLS; x++) {
        if (x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1) {
          grid[y][x] = 'bedrock';
          biomeGrid[y][x] = 'grass';
          continue;
        }
        var best = 1e9, biome = 'grass';
        for (i = 0; i < ZONES.length; i++) {
          var z = ZONES[i];
          var jx = z.cx + (hash2(z.cx, z.cy, 5) - 0.5) * 6;
          var jy = z.cy + (hash2(z.cx, z.cy, 9) - 0.5) * 6;
          var d = dist(x, y, jx, jy);
          if (d < best) { best = d; biome = z.b; }
        }
        biomeGrid[y][x] = biome;

        var n = hash2(x, y, 21);
        var block;
        if (biome === 'ocean') block = 'water';
        else if (biome === 'snow') block = n < 0.12 ? 'stone' : 'snow';
        else if (biome === 'desert') block = n < 0.1 ? 'cobble' : 'sand';
        else if (biome === 'stone') {
          block = 'stone';
          if (n < 0.055) block = 'ore_emerald';
          else if (n < 0.075) block = 'ore_diamond';
        } else if (biome === 'forest') block = n < 0.34 ? 'tree' : 'grass';
        else block = n < 0.07 ? 'tree' : 'grass';

        grid[y][x] = block;
      }
    }

    /* 바다 둘레에 해변 모래 */
    for (y = 1; y < ROWS - 1; y++) {
      for (x = 1; x < COLS - 1; x++) {
        if (grid[y][x] === 'grass' && nearBlock(x, y, 'water')) grid[y][x] = 'sand';
      }
    }

    /* 스폰 지점 정리 (가운데 넓게) */
    var sx = Math.floor(COLS / 2), sy = Math.floor(ROWS / 2);
    for (y = sy - 3; y <= sy + 3; y++) {
      for (x = sx - 3; x <= sx + 3; x++) {
        if (x < 1 || y < 1 || x >= COLS - 1 || y >= ROWS - 1) continue;
        grid[y][x] = 'grass';
        biomeGrid[y][x] = 'grass';
      }
    }
  }

  function nearBlock(x, y, id) {
    var dx, dy;
    for (dy = -1; dy <= 1; dy++) {
      for (dx = -1; dx <= 1; dx++) {
        var xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= COLS || yy >= ROWS) continue;
        if (grid[yy][xx] === id) return true;
      }
    }
    return false;
  }

  function blockAt(x, y) {
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return 'bedrock';
    return grid[y][x];
  }
  function solidAt(tx, ty) {
    var b = BLOCK[blockAt(tx, ty)];
    return !!(b && b.solid);
  }

  /* 월드 전체를 캔버스에 구워 둡니다. */
  function bakeWorld() {
    worldCv = makeCanvas(WORLD_W, WORLD_H);
    worldCtx = worldCv.getContext('2d');
    worldCtx.imageSmoothingEnabled = false;
    for (var y = 0; y < ROWS; y++) {
      for (var x = 0; x < COLS; x++) paintTile(x, y);
    }
  }
  function paintTile(x, y) {
    var img = tileImage(blockAt(x, y));
    if (!img) return;
    worldCtx.imageSmoothingEnabled = false;
    worldCtx.drawImage(img, x * TILE, y * TILE);
  }

  /* ---------------------------------------------------------------- 게임 상태 */
  var R = null;
  var keys = {};
  var quizOpen = false;
  var Q = null;
  var quizTimer = null;
  var quizLeft = 0;

  var FACE_VEC = {
    down: { x: 0, y: 1 },
    up: { x: 0, y: -1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 }
  };

  function defaultInv() {
    return { grass: 10, cobble: 16, log: 6, leaves: 8, torch: 12, dirt: 10, sand: 0, snow: 0, apple: 2 };
  }

  function newRun() {
    var sx = Math.floor(COLS / 2), sy = Math.floor(ROWS / 2);
    return {
      state: 'menu', t: 0, wave: 0, score: 0, kills: 0, correct: 0, wrong: 0,
      hp: HEART_MAX, maxHp: HEART_MAX, level: Math.max(1, save.level || 1), xp: 0,
      player: { x: sx * TILE + TILE / 2, y: sy * TILE + TILE / 2, face: 'down', walk: 0, moving: false },
      cam: { x: 0, y: 0 },
      monsters: [], arrows: [], drops: [], fx: [],
      queue: [], spawnT: 0, waveLock: 0, pendingReward: false, nextWave: 1,
      pendingMonster: null, invuln: 0, hurtT: 0, shake: 0,
      sel: 1, inv: defaultInv(), hotDirty: true,
      mining: false, mineX: -1, mineY: -1, mineP: 0, mined: 0,
      aimTile: null, aimActive: false,
      joy: { dx: 0, dy: 0 },
      dayT: 0.12, explored: {}, biome: 'grass', lastBiome: '',
      speedMul: 1, pickMul: 1, swordHit: 1,
      torches: [], hbAt: 0, msg: ''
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

  /* ---------------------------------------------------------------- 퀴즈 UI */
  function encounter(monster, reason) {
    if (!R || R.state !== 'play' || R.pendingMonster) return;
    if (R.invuln > 0) return;
    R.pendingMonster = monster;
    openQuiz(reason);
  }

  function openQuiz(reason) {
    if (!R) R = newRun();
    R.state = 'quiz';
    R.mining = false;
    var raw = nextQuestion();
    Q = buildQuiz(raw);
    quizOpen = true;
    $('vquiz').classList.remove('hidden');
    var rawUnit = BANK.unitById(raw.unit);
    $('vq-unit').textContent = '6학년 2학기 사회 · ' + (rawUnit ? rawUnit.no + '단원' : '') +
      (raw.sub ? ' ' + raw.sub : '');
    $('vq-type').textContent = TYPE_LABEL[raw.t] || '문제';
    $('vq-q').innerHTML = renderQuestion(Q);
    $('vq-explain').className = 'vq-explain hidden';
    $('vq-explain').innerHTML = '';
    $('vq-next').classList.add('hidden');
    $('vq-timer').classList.remove('hidden');
    $('vq-timer-bar').className = '';
    $('vq-timer-bar').style.width = '100%';

    var chBox = $('vq-choices');
    var mtBox = $('vq-match');
    var clBox = $('vq-clues');
    chBox.innerHTML = '';
    mtBox.innerHTML = '';
    clBox.innerHTML = '';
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
    if (raw.t === 'blank') {
      return escapeHtml(raw.q).replace('___', '<span class="blank" id="vq-blank">?</span>');
    }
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
      var i = Number(btn.getAttribute('data-i'));
      pickChoice(i, btn);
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
    var gained = 0;
    var line = '';

    if (correct) {
      gained = Math.round((150 + clueBonus()) * 1.25);
      R.correct++;
      R.score += gained;
      R.invuln = 2.2;
      Sound.ok();
      line = hitMonster(gained);
    } else {
      if (!timeout) R.wrong++;
      R.invuln = 0;
      hurtPlayer(1, 'quiz');
      knockMonsterBack();
      R.invuln = 1.6;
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
    updateHud();
    checkWaveClear();
  }

  /* ---------------------------------------------------------------- 전투 결과 */
  function hitMonster(gained) {
    var m = R.pendingMonster;
    if (!m) return '문제를 맞혔습니다.';
    var idx = R.monsters.indexOf(m);
    if (idx < 0) return '문제를 맞혔습니다.';
    /* 나무 검 효과: 보스는 두 번 맞히면 쓰러집니다. */
    m.hits -= m.boss ? 2 : 1;
    m.flash = 0.45;
    if (m.hits <= 0) {
      killMonster(m);
      return m.boss ? '엔더맨을 쓰러뜨렸습니다!' : (MTYPE[m.type].label + ' 처치! 한 방에 쓰러뜨렸습니다.');
    }
    addFx(m.x, m.y, '#d9a6ff', 22);
    banner('크리티컬!', '남은 약점 ' + m.hits + '개');
    return '치명타! ' + MTYPE[m.type].label + '의 약점이 ' + m.hits + '개 남았습니다.';
  }

  function knockMonsterBack() {
    var m = R.pendingMonster;
    if (!m) return;
    var p = R.player;
    var a = Math.atan2(m.y - p.y, m.x - p.x);
    for (var i = 0; i < 6; i++) {
      var nx = m.x + Math.cos(a) * 12, ny = m.y + Math.sin(a) * 12;
      if (!blockedAt(nx, ny, 16)) { m.x = nx; m.y = ny; }
    }
    m.fuse = 0;
  }

  function killMonster(m) {
    var idx = R.monsters.indexOf(m);
    if (idx >= 0) R.monsters.splice(idx, 1);
    if (R.pendingMonster === m) R.pendingMonster = null;
    R.kills++;
    R.score += m.boss ? 600 : 70;
    addXp(m.boss ? 90 : 22);
    var n = m.boss ? 10 : rint(3, 6);
    for (var i = 0; i < n; i++) {
      R.drops.push({
        x: m.x + rnd(-10, 10), y: m.y + rnd(-10, 10),
        vx: rnd(-70, 70), vy: rnd(-70, 70), t: 0, type: 'emerald',
        value: m.boss ? 12 : 3
      });
    }
    addFx(m.x, m.y, m.boss ? '#d9a6ff' : '#8ef0a8', m.boss ? 40 : 18);
    Sound.pop();
    Sound.boom();
    toast(m.boss ? '엔더맨 처치! 에메랄드가 쏟아집니다' : MTYPE[m.type].label + ' 처치! 에메랄드 획득');
    updateHud();
  }

  function hurtPlayer(n, src) {
    if (!R) return;
    R.hp = Math.max(0, R.hp - n);
    R.hurtT = 0.4;
    R.shake = 1;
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
      addFx(R.player.x, R.player.y - 20, '#b6f76a', 20);
    }
  }

  /* ---------------------------------------------------------------- 광물 · 채굴 */
  var MINE_SPEED_TOOL = {
    pickaxe: { stone: 0.5, cobble: 0.5, ore_emerald: 0.45, ore_diamond: 0.42 },
    sword: { leaves: 0.7, grass: 0.8 }
  };

  function mineTime(blockId, itemId) {
    var b = BLOCK[blockId];
    if (!b || !b.drop) return 0;
    var t = b.hard;
    var tbl = MINE_SPEED_TOOL[itemId];
    if (tbl && tbl[blockId]) t *= tbl[blockId];
    else if (itemId === 'sword') t *= 1.25;
    return t / R.pickMul;
  }

  function reachTile() {
    if (!R) return null;
    var p = R.player;
    var f = FACE_VEC[p.face] || FACE_VEC.down;
    var cands = [];
    if (R.aimActive && R.aimTile) cands.push(R.aimTile);
    cands.push({
      x: Math.floor((p.x + f.x * TILE * 0.95) / TILE),
      y: Math.floor((p.y + f.y * TILE * 0.95) / TILE)
    });
    for (var i = 0; i < cands.length; i++) {
      var tx = cands[i].x, ty = cands[i].y;
      if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) continue;
      var cx = tx * TILE + TILE / 2, cy = ty * TILE + TILE / 2;
      if (dist(cx, cy, p.x, p.y) > REACH) continue;
      return { x: tx, y: ty };
    }
    return null;
  }

  function miningTarget() {
    var t = reachTile();
    if (!t) return null;
    var b = BLOCK[blockAt(t.x, t.y)];
    if (!b || !b.drop) return null;
    return t;
  }

  function updateMining(dt) {
    if (!R.mining || R.state !== 'play') { R.mineX = -1; R.mineP = 0; return; }
    var t = miningTarget();
    if (!t) { R.mineX = -1; R.mineP = 0; return; }
    if (R.mineX !== t.x || R.mineY !== t.y) {
      R.mineX = t.x; R.mineY = t.y; R.mineP = 0;
    }
    var need = mineTime(blockAt(t.x, t.y), ITEMS[R.sel].id);
    if (need <= 0) return;
    R.mineP += dt / need;
    if ((R.mineP * 10 | 0) % 3 === 0) Sound.dig();
    if (R.mineP >= 1) {
      breakBlock(t.x, t.y);
      R.mineP = 0;
      R.mineX = -1;
    }
  }

  function breakBlock(tx, ty) {
    var id = blockAt(tx, ty);
    var b = BLOCK[id];
    if (!b || !b.drop) return;
    grid[ty][tx] = b.to || 'cave';
    paintTile(tx, ty);
    R.mined = (R.mined || 0) + 1;
    var cx = tx * TILE + TILE / 2, cy = ty * TILE + TILE / 2;

    if (b.drop === 'emerald') {
      save.gold += 12;
      R.score += 40;
      persist();
      toast('에메랄드 원석을 캤습니다! +12 에메랄드');
      Sound.coin();
      for (var i = 0; i < 3; i++) R.drops.push({ x: cx, y: cy, vx: rnd(-60, 60), vy: rnd(-60, 60), t: 0, type: 'emerald', value: 4 });
    } else if (b.drop === 'diamond') {
      save.gold += 45;
      R.score += 120;
      persist();
      toast('다이아몬드 원석! +45 에메랄드');
      Sound.coin();
      for (var d = 0; d < 2; d++) R.drops.push({ x: cx, y: cy, vx: rnd(-60, 60), vy: rnd(-60, 60), t: 0, type: 'diamond', value: 10 });
    } else {
      var key = b.drop;
      if (R.inv[key] === undefined) R.inv[key] = 0;
      R.inv[key] += (id === 'log' || id === 'tree' ? 2 : 1);
      R.hotDirty = true;
      toast(BLOCK[id].name + ' 캐기 · ' + (id === 'log' || id === 'tree' ? '원목 2개' : b.drop === 'cobble' ? '조약돌 1개' : BLOCK[b.drop] ? BLOCK[b.drop].name : b.drop) + ' 획득');
    }
    addXp(2);
    addFx(cx, cy, '#d8c8a8', 12);
    Sound.break();
    R.torches = findTorches();

    /* 몬스터가 막힌 길에 서 있으면 조금 밀어냅니다 */
    for (var m = 0; m < R.monsters.length; m++) {
      var mon = R.monsters[m];
      if (blockedAt(mon.x, mon.y, 14)) {
        var a = Math.atan2(mon.y - (R.player.y), mon.x - (R.player.x));
        mon.x += Math.cos(a) * 20; mon.y += Math.sin(a) * 20;
      }
    }
    if (blockedAt(R.player.x, R.player.y, 12)) {
      R.player.y -= TILE * 0.6;
    }
    updateHud();
  }

  function findTorches() {
    var out = [];
    for (var y = 1; y < ROWS - 1; y++) {
      for (var x = 1; x < COLS - 1; x++) {
        if (grid[y][x] === 'torch') out.push({ x: x, y: y });
      }
    }
    return out;
  }

  function placeBlock() {
    if (!R || R.state !== 'play') return;
    var it = ITEMS[R.sel];
    if (it.kind !== 'block') { toast(it.kind === 'food' ? '사과는 9번 슬롯에서 먹을 수 있어요' : '도구는 설치할 수 없어요'); return; }
    if ((R.inv[it.id] || 0) <= 0) { toast('재료가 없습니다. 블록을 캐서 모으세요'); return; }
    var t = reachTile();
    if (!t) { toast('조금 더 가까이에서 설치할 수 있어요'); return; }
    var cur = blockAt(t.x, t.y);
    var okGround = cur === 'grass' || cur === 'dirt' || cur === 'sand' || cur === 'snow' || cur === 'cave';
    if (!okGround) { toast('여기에는 설치할 수 없습니다'); return; }
    var pcx = t.x * TILE + TILE / 2, pcy = t.y * TILE + TILE / 2;
    if (dist(pcx, pcy, R.player.x, R.player.y) < 26) { toast('내가 서 있는 자리에는 놓을 수 없어요'); return; }
    for (var i = 0; i < R.monsters.length; i++) {
      if (dist(pcx, pcy, R.monsters[i].x, R.monsters[i].y) < 30) { toast('몬스터가 있는 자리에는 놓을 수 없어요'); return; }
    }
    grid[t.y][t.x] = it.block;
    R.inv[it.id]--;
    R.hotDirty = true;
    paintTile(t.x, t.y);
    R.torches = findTorches();
    Sound.place();
    addFx(pcx, pcy, '#e0d8c8', 8);
    updateHud();
  }

  /* ---------------------------------------------------------------- 몬스터 */
  var MTYPE = {
    zombie: { r: 20, hits: 1, speed: 40, label: '좀비', art: 'zombie', unit: 3.2 },
    creeper: { r: 20, hits: 1, speed: 52, label: '크리퍼', art: 'creeper', unit: 3.2 },
    skeleton: { r: 19, hits: 1, speed: 34, label: '스켈레톤', art: 'skeleton', unit: 3.0, shoot: 2.6 },
    enderman: { r: 24, hits: 3, speed: 48, label: '엔더맨', art: 'enderman', unit: 3.9, boss: true }
  };

  function blockedAt(px, py, r) {
    var x0 = Math.floor((px - r) / TILE), x1 = Math.floor((px + r) / TILE);
    var y0 = Math.floor((py - r) / TILE), y1 = Math.floor((py + r) / TILE);
    for (var y = y0; y <= y1; y++) {
      for (var x = x0; x <= x1; x++) {
        if (solidAt(x, y)) return true;
      }
    }
    return false;
  }

  function spawnMonster(type, at) {
    var base = MTYPE[type];
    var pos = at || findSpawn(400, 720);
    if (!pos) return;
    R.monsters.push({
      type: type, x: pos.x, y: pos.y, r: base.r, hits: base.hits, maxHits: base.hits,
      speed: base.speed * (nightAmount() > 0.5 ? 1.12 : 1),
      t: rnd(0, 6), fuse: 0, flash: 0, shootT: base.shoot ? rnd(1, base.shoot) : 99,
      teleT: base.boss ? 5 : 99, boss: !!base.boss, wander: 0, wdx: 0, wdy: 0
    });
  }

  function findSpawn(minD, maxD) {
    for (var i = 0; i < 80; i++) {
      var a = Math.random() * Math.PI * 2;
      var d = rnd(minD, maxD);
      var x = clamp(R.player.x + Math.cos(a) * d, TILE * 1.5, WORLD_W - TILE * 1.5);
      var y = clamp(R.player.y + Math.sin(a) * d, TILE * 1.5, WORLD_H - TILE * 1.5);
      if (!blockedAt(x, y, 18)) return { x: x, y: y };
    }
    return null;
  }

  function updateMonsters(dt) {
    var p = R.player;
    for (var i = R.monsters.length - 1; i >= 0; i--) {
      var m = R.monsters[i];
      if (!m) continue;
      var base = MTYPE[m.type];
      m.t += dt;
      if (m.flash > 0) m.flash -= dt;

      var d = dist(m.x, m.y, p.x, p.y);
      var ang = Math.atan2(p.y - m.y, p.x - m.x);

      if (m.type === 'skeleton' && d > 190 && d < 420) {
        m.shootT -= dt;
        if (m.shootT <= 0) {
          m.shootT = base.shoot;
          R.arrows.push({
            x: m.x, y: m.y, vx: Math.cos(ang) * 300, vy: Math.sin(ang) * 300, t: 0
          });
          Sound.arrow();
        }
      } else if (m.type === 'skeleton' && d <= 190) {
        /* 너무 가까우면 뒤로 물러납니다 */
        tryMonsterMove(m, -Math.cos(ang) * m.speed * 0.7 * dt, -Math.sin(ang) * m.speed * 0.7 * dt, dt);
      } else if (m.type === 'creeper' && d < 86) {
        m.fuse += dt;
        if (m.fuse > 0.2) Sound.hiss();
        if (m.fuse > 1.5) { explodeCreeper(m); if (!R || R.state !== 'play') return; continue; }
      } else {
        if (m.fuse > 0) m.fuse = Math.max(0, m.fuse - dt * 2);
        tryMonsterMove(m, Math.cos(ang) * m.speed * dt, Math.sin(ang) * m.speed * dt, dt);
      }

      if (m.boss) {
        m.teleT -= dt;
        if (m.teleT <= 0) {
          m.teleT = 5.5;
          var spot = findSpawn(140, 260);
          if (spot) {
            addFx(m.x, m.y, '#c06bff', 16);
            m.x = spot.x; m.y = spot.y;
            addFx(m.x, m.y, '#c06bff', 16);
            Sound.pop();
          }
        }
      }

      /* 접촉 = 조우 → 사회 문제 */
      var contact = m.r + 16;
      if (dist(m.x, m.y, p.x, p.y) < contact && R.state === 'play' && R.invuln <= 0) {
        encounter(m, MTYPE[m.type].label + ' 조우!');
      }
    }
  }

  function tryMonsterMove(m, dx, dy, dt) {
    m.wander += dt || 0.016;
    if (!blockedAt(m.x + dx, m.y, m.r * 0.7)) m.x += dx;
    if (!blockedAt(m.x, m.y + dy, m.r * 0.7)) m.y += dy;
    if (blockedAt(m.x + dx, m.y + dy, m.r * 0.7)) {
      if (m.wander > 0.6) {
        m.wander = 0;
        var a = Math.random() * Math.PI * 2;
        m.wdx = Math.cos(a); m.wdy = Math.sin(a);
      }
      m.x += m.wdx * m.speed * 0.5 * (dt || 0.016);
      m.y += m.wdy * m.speed * 0.5 * (dt || 0.016);
    }
    m.x = clamp(m.x, TILE, WORLD_W - TILE);
    m.y = clamp(m.y, TILE, WORLD_H - TILE);
  }

  function explodeCreeper(m) {
    var d = dist(m.x, m.y, R.player.x, R.player.y);
    if (d < 120) {
      addFx(m.x, m.y, '#b8ffb0', 30);
      R.shake = 1.4;
      Sound.boom();
      hurtPlayer(d < 70 ? 2 : 1, 'creeper');
      /* 주변 블록을 날려 버립니다 */
      var tx = Math.floor(m.x / TILE), ty = Math.floor(m.y / TILE);
      for (var yy = ty - 1; yy <= ty + 1; yy++) {
        for (var xx = tx - 1; xx <= tx + 1; xx++) {
          var b = BLOCK[blockAt(xx, yy)];
          if (b && b.drop && Math.random() < 0.55) {
            grid[yy][xx] = b.to || 'cave';
            paintTile(xx, yy);
          }
        }
      }
      R.torches = findTorches();
      toast('크리퍼가 폭발했습니다!');
    }
    var idx = R.monsters.indexOf(m);
    if (idx >= 0) R.monsters.splice(idx, 1);
    if (R.pendingMonster === m) R.pendingMonster = null;
    checkWaveClear();
  }

  function updateArrows(dt) {
    var p = R.player;
    for (var i = R.arrows.length - 1; i >= 0; i--) {
      var a = R.arrows[i];
      a.t += dt;
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      var dead = a.t > 2.6;
      if (!dead && solidAt(Math.floor(a.x / TILE), Math.floor(a.y / TILE))) dead = true;
      if (!dead && dist(a.x, a.y, p.x, p.y) < 22) {
        dead = true;
        if (R.invuln <= 0) { R.invuln = 1.0; hurtPlayer(1, 'arrow'); }
      }
      if (dead) R.arrows.splice(i, 1);
    }
  }

  function updateDrops(dt) {
    var p = R.player;
    for (var i = R.drops.length - 1; i >= 0; i--) {
      var d = R.drops[i];
      d.t += dt;
      if (d.t < 0.45) {
        d.x += d.vx * dt; d.y += d.vy * dt;
        d.vx *= 0.9; d.vy *= 0.9;
      } else {
        var dd = dist(d.x, d.y, p.x, p.y);
        if (dd < 12) {
          save.gold += d.value;
          persist();
          R.score += d.value * 2;
          Sound.coin();
          R.drops.splice(i, 1);
          updateHud();
          continue;
        }
        var sp = Math.min(260, 60 + d.t * 180);
        d.x += ((p.x - d.x) / (dd || 1)) * sp * dt;
        d.y += ((p.y - d.y) / (dd || 1)) * sp * dt;
      }
      if (d.t > 8) R.drops.splice(i, 1);
    }
  }

  function addFx(x, y, color, n) {
    if (!R) return;
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = rnd(30, 150);
      R.fx.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0, life: rnd(0.3, 0.7), color: color });
    }
  }

  function updateFx(dt) {
    for (var i = R.fx.length - 1; i >= 0; i--) {
      var f = R.fx[i];
      f.t += dt;
      if (f.t > f.life) R.fx.splice(i, 1);
    }
  }

  /* ---------------------------------------------------------------- 플레이어 */
  function movePlayer(dt, ax, ay) {
    var p = R.player;
    if (!ax && !ay) { p.moving = false; return; }
    var len = Math.sqrt(ax * ax + ay * ay) || 1;
    var speed = 168 * R.speedMul;
    var dx = (ax / len) * speed * dt;
    var dy = (ay / len) * speed * dt;
    if (Math.abs(ax) > Math.abs(ay)) p.face = ax > 0 ? 'right' : 'left';
    else p.face = ay > 0 ? 'down' : 'up';
    if (!blockedAt(p.x + dx, p.y, 15)) p.x += dx;
    if (!blockedAt(p.x, p.y + dy, 15)) p.y += dy;
    p.x = clamp(p.x, TILE + 14, WORLD_W - TILE - 14);
    p.y = clamp(p.y, TILE + 14, WORLD_H - TILE - 14);
    p.walk += dt;
    p.moving = true;
  }

  function joyVector() {
    var j = R.joy || { dx: 0, dy: 0 };
    return { x: j.dx || 0, y: j.dy || 0 };
  }

  function playerTile() {
    return {
      x: Math.floor(R.player.x / TILE),
      y: Math.floor(R.player.y / TILE)
    };
  }

  function updateBiome() {
    var t = playerTile();
    var b = biomeGrid[t.y] && biomeGrid[t.y][t.x] ? biomeGrid[t.y][t.x] : 'grass';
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

  function update(dt) {
    if (!R) return;
    R.dayT = (R.dayT + dt / DAY_LEN) % 1;
    if (R.shake > 0) R.shake = Math.max(0, R.shake - dt * 2.2);
    if (R.hurtT > 0) R.hurtT = Math.max(0, R.hurtT - dt);
    if (R.invuln > 0) R.invuln = Math.max(0, R.invuln - dt);
    if (R.state !== 'play') return;
    R.t += dt;

    if (R.waveLock > 0) {
      R.waveLock -= dt;
      if (R.waveLock <= 0) {
        if (R.pendingReward) { R.pendingReward = false; openReward(); }
        else startWave(R.nextWave);
      }
    }

    var ax = 0, ay = 0;
    if (keys.left) ax -= 1;
    if (keys.right) ax += 1;
    if (keys.up) ay -= 1;
    if (keys.down) ay += 1;
    var jv = joyVector();
    if (jv.x || jv.y) { ax = jv.x; ay = jv.y; }
    if (ax || ay) R.aimActive = false;
    movePlayer(dt, ax, ay);
    if (R.player.moving && Math.random() < dt * 4) Sound.step();

    updateBiome();
    updateMining(dt);
    updateMonsters(dt);
    if (!R || R.state !== 'play') return;
    updateArrows(dt);
    updateDrops(dt);
    updateFx(dt);

    /* 몬스터 스폰 */
    if (R.queue.length && R.waveLock <= 0) {
      R.spawnT -= dt;
      if (R.spawnT <= 0) {
        var item = R.queue.shift();
        spawnMonster(item.type);
        var night = nightAmount() > 0.5;
        R.spawnT = item.gap * (night ? 0.7 : 1);
      }
    }

    if (!R.hbAt) R.hbAt = 0;
    R.hbAt += dt;
    if (R.hbAt > 8) { R.hbAt = 0; publish(); }

    checkWaveClear();
  }

  function checkWaveClear() {
    if (!R || R.state !== 'play') return;
    if (R.waveLock > 0 || R.queue.length || R.monsters.length) return;
    if (R.wave < 1 || R.wave > TOTAL_WAVES) return;
    waveClear();
  }

  /* ---------------------------------------------------------------- 웨이브 */
  var WAVE_LABEL = ['첫 블록', '숲의 소리', '모래 바람', '얼음 들판', '돌산의 밤', '마지막 블록'];

  function startWave(n) {
    if (!R) return;
    if (n > TOTAL_WAVES) { endRun(true); return; }
    R.state = 'play';
    R.wave = n;
    R.queue = buildWave(n);
    R.spawnT = 1.2;
    R.waveLock = 0;
    banner('웨이브 ' + n + ' · ' + (WAVE_LABEL[n - 1] || '블록'), '몬스터를 만나면 사회 문제!');
    Sound.wave();
    if (n === 4 || n === 6) toast('밤이 깊어집니다. 엔더맨이 나타났습니다!');
    updateHud();
    publish();
  }

  function buildWave(n) {
    var counts = [3, 3, 4, 3, 4, 4];
    var count = counts[n - 1] || 4;
    var q = [];
    for (var i = 0; i < count; i++) {
      var r = Math.random();
      var type = 'zombie';
      if (n >= 2 && r < 0.3) type = 'creeper';
      else if (n >= 2 && r < 0.55) type = 'skeleton';
      else if (r < 0.2) type = 'creeper';
      q.push({ type: type, gap: Math.max(2.4, 4.6 - n * 0.25) });
    }
    if (n === 4 || n === 6) q.push({ type: 'enderman', gap: 2.5 });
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
    if (R.wave >= TOTAL_WAVES) { endRun(true); return; }
  }

  /* ---------------------------------------------------------------- 보급 */
  function openReward() {
    R.state = 'reward';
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
      startWave(R.nextWave);
    };
  }

  /* ---------------------------------------------------------------- 흐름 */
  function startRun() {
    if (!profile.name) { shakeName(); return; }
    keys = {};
    genWorld();
    bakeWorld();
    R = newRun();
    R.torches = findTorches();
    exitSent = false;
    progress.runs++;
    progress.firstSeen = progress.firstSeen || Date.now();
    saveProgress();
    R.level = Math.max(1, save.level);
    R.cam.x = clamp(R.player.x - W / 2, 0, WORLD_W - W);
    R.cam.y = clamp(R.player.y - H / 2, 0, WORLD_H - H);
    $('vstart').classList.add('hidden');
    $('vresult').classList.add('hidden');
    $('vhud').classList.remove('hidden');
    updateMute();
    updateHud();
    logEvent('run_start', '블록 월드 · ' + unitInfo().name);
    publish();
    banner('블록 월드', 'WASD로 걷고 스페이스로 블록을 캐세요');
    startWave(1);
  }

  function endRun(win) {
    if (!R) return;
    R.state = 'result';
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
    logEvent('run_end', '블록 월드 · ' + unitInfo().name + ' · ' + (win ? '월드 구출' : '쓰러짐') +
      ' · 웨이브 ' + R.wave + ' · 처치 ' + R.kills + ' · 점수 ' + score +
      ' · 정답 ' + R.correct + '/' + (R.correct + R.wrong) + ' · 지대 ' + Object.keys(R.explored).length);

    $('vr-title').textContent = win ? '월드를 구했어요!' : '쓰러졌습니다';
    $('vr-sub').textContent = win
      ? '여섯 웨이브를 모두 넘기고 블록 월드를 지켜 냈습니다. 사회 문제도 척척 풀었어요.'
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
      '<div class="v-stat"><span>캔 블록</span><b>' + fmt(R.mined || 0) + '</b><small>개</small></div>';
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

  function openPause() {
    if (!R || R.state !== 'play') return;
    R.state = 'pause';
    R.mining = false;
    $('vpause').classList.remove('hidden');
  }
  function closePause() {
    if (!R || R.state !== 'pause') return;
    R.state = 'play';
    $('vpause').classList.add('hidden');
  }

  /* ---------------------------------------------------------------- 그리기 */
  function nightAmount() {
    if (!R) return 0;
    var t = R.dayT;
    if (t < 0.06) return 1 - t / 0.06;
    if (t < 0.48) return 0;
    if (t < 0.62) return (t - 0.48) / 0.14;
    if (t < 0.9) return 1;
    return 1 - (t - 0.9) / 0.1;
  }

  function draw() {
    ctx.imageSmoothingEnabled = false;
    var camX = Math.round(R.cam.x), camY = Math.round(R.cam.y);
    ctx.drawImage(worldCv, camX, camY, W, H, 0, 0, W, H);
    if (R.shake > 0) {
      ctx.save();
      ctx.translate(rnd(-R.shake * 5, R.shake * 5), rnd(-R.shake * 5, R.shake * 5));
    }
    drawDrops(camX, camY);
    drawMonsters(camX, camY);
    drawArrows(camX, camY);
    drawPlayer(camX, camY);
    drawFx(camX, camY);
    drawMine(camX, camY);
    if (R.shake > 0) ctx.restore();
    drawNight(camX, camY);
    if (R.hurtT > 0) {
      ctx.fillStyle = 'rgba(200, 30, 30, ' + (0.28 * R.hurtT / 0.4) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }

  function drawPlayer(camX, camY) {
    var p = R.player;
    var x = p.x - camX, y = p.y - camY;
    var bob = p.moving ? Math.abs(Math.sin(p.walk * 9)) * 2.5 : 0;
    if (R.invuln > 0 && Math.floor(R.invuln * 12) % 2 === 0) ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.ellipse(x, y + 18, 15, 5, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fill();
    drawArt('player', x, y + 22 - bob, 3.3, p.face === 'left');
    if (p.face === 'up') {
      /* 뒤통수: 머리카락만 덮기 */
      ctx.fillStyle = '#3b2a17';
      ctx.fillRect(x - 10, y + 22 - bob - 50, 20, 16);
    }
    ctx.globalAlpha = 1;
  }

  function drawMonsters(camX, camY) {
    for (var i = 0; i < R.monsters.length; i++) {
      var m = R.monsters[i];
      var base = MTYPE[m.type];
      var x = m.x - camX, y = m.y - camY;
      var bob = Math.sin(m.t * 5 + i) * 1.6;
      ctx.beginPath();
      ctx.ellipse(x, y + 16, m.r * 0.8, m.r * 0.3, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fill();

      if (m.flash > 0) ctx.globalAlpha = 0.75;
      drawArt(base.art, x, y + 20 - bob, base.unit, false);
      ctx.globalAlpha = 1;

      if (m.type === 'creeper' && m.fuse > 0) {
        var k = Math.min(1, m.fuse / 1.5);
        ctx.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(fuseTick(m)));
        ctx.beginPath();
        ctx.arc(x, y - 10, m.r + 8 + k * 12, 0, Math.PI * 2);
        ctx.fillStyle = '#eaffea';
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      /* 조우 표시 */
      if (!m.boss) {
        ctx.fillStyle = 'rgba(0,0,0,0.62)';
        ctx.fillRect(x - 8, y - m.r - 32, 16, 15);
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x - 8.5, y - m.r - 32.5, 17, 16);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 11px Galmuri11, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('?', x, y - m.r - 20);
      } else {
        ctx.fillStyle = 'rgba(160,60,220,0.75)';
        ctx.fillRect(x - m.r, y - m.r - 30, m.r * 2, 4);
        ctx.fillStyle = '#e0a6ff';
        ctx.fillRect(x - m.r, y - m.r - 30, m.r * 2 * (m.hits / m.maxHits), 4);
      }
    }
  }

  function fuseTick(m) { return m.fuse * 22; }

  function drawArrows(camX, camY) {
    for (var i = 0; i < R.arrows.length; i++) {
      var a = R.arrows[i];
      var x = a.x - camX, y = a.y - camY;
      var ang = Math.atan2(a.vy, a.vx);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.fillStyle = '#6d4726';
      ctx.fillRect(-9, -1, 14, 2);
      ctx.fillStyle = '#dcdcdc';
      ctx.fillRect(5, -2, 5, 4);
      ctx.restore();
    }
  }

  function drawDrops(camX, camY) {
    for (var i = 0; i < R.drops.length; i++) {
      var d = R.drops[i];
      var x = d.x - camX, y = d.y - camY + Math.sin(d.t * 8) * 2;
      var green = d.type === 'emerald';
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(x - 5, y + 6, 10, 3);
      ctx.fillStyle = green ? '#0e6b3a' : '#116b7e';
      ctx.fillRect(x - 5, y - 5, 10, 10);
      ctx.fillStyle = green ? '#35e07e' : '#5ff0ff';
      ctx.fillRect(x - 4, y - 4, 6, 5);
      ctx.fillStyle = green ? '#b6ffd3' : '#e0ffff';
      ctx.fillRect(x - 3, y - 3, 3, 2);
    }
  }

  function drawFx(camX, camY) {
    for (var i = 0; i < R.fx.length; i++) {
      var f = R.fx[i];
      var k = 1 - f.t / f.life;
      ctx.globalAlpha = Math.max(0, k);
      ctx.fillStyle = f.color;
      ctx.fillRect(f.x - camX + f.vx * f.t - 2, f.y - camY + f.vy * f.t - 2, 4, 4);
      ctx.globalAlpha = 1;
    }
  }

  function drawMine(camX, camY) {
    var t = R.state === 'play' ? reachTile() : null;
    if (!t) return;
    var x = t.x * TILE - camX, y = t.y * TILE - camY;
    /* 선택 상자 */
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, TILE, TILE);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 1.5, y + 1.5, TILE - 3, TILE - 3);

    /* 금이 간 모양 */
    if (R.mineP > 0 && R.mineX === t.x && R.mineY === t.y) {
      var stage = clamp(Math.floor(R.mineP * 4), 0, 3);
      if (stage >= 0) drawCracks(x, y, stage);
    }
  }

  function drawCracks(x, y, stage) {
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 2;
    var lines = [
      [[0.5, 0.1], [0.55, 0.42], [0.45, 0.62]],
      [[0.15, 0.3], [0.42, 0.5], [0.3, 0.85]],
      [[0.8, 0.2], [0.62, 0.55], [0.75, 0.9]],
      [[0.1, 0.7], [0.35, 0.6], [0.6, 0.95]]
    ];
    for (var i = 0; i <= stage && i < lines.length; i++) {
      var l = lines[i];
      ctx.beginPath();
      ctx.moveTo(x + l[0][0] * TILE, y + l[0][1] * TILE);
      for (var k = 1; k < l.length; k++) ctx.lineTo(x + l[k][0] * TILE, y + l[k][1] * TILE);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawNight(camX, camY) {
    var dark = nightAmount() * 0.6;
    if (dark < 0.02) return;
    nightCtx.setTransform(1, 0, 0, 1, 0, 0);
    nightCtx.clearRect(0, 0, W, H);
    nightCtx.fillStyle = 'rgba(6,10,34,' + dark.toFixed(3) + ')';
    nightCtx.fillRect(0, 0, W, H);
    nightCtx.globalCompositeOperation = 'destination-out';
    punchLight(R.player.x - camX, R.player.y - camY, 120, 0.85);
    for (var i = 0; i < R.torches.length; i++) {
      var t = R.torches[i];
      var sx = t.x * TILE + TILE / 2 - camX;
      var sy = t.y * TILE + TILE / 2 - camY;
      if (sx < -160 || sy < -160 || sx > W + 160 || sy > H + 160) continue;
      punchLight(sx, sy, 150, 1);
    }
    nightCtx.globalCompositeOperation = 'source-over';
    ctx.drawImage(nightCv, 0, 0);
  }

  function punchLight(x, y, r, strength) {
    var grad = nightCtx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(0,0,0,' + (0.92 * strength) + ')');
    grad.addColorStop(0.55, 'rgba(0,0,0,' + (0.6 * strength) + ')');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    nightCtx.fillStyle = grad;
    nightCtx.beginPath();
    nightCtx.arc(x, y, r, 0, Math.PI * 2);
    nightCtx.fill();
  }

  function drawArt(key, x, bottomY, unit, flip) {
    var art = ART[key];
    if (!art) return;
    var rows = art.rows;
    var cols = rows[0].length;
    var wpx = cols * unit, hpx = rows.length * unit;
    var left = x - wpx / 2;
    var top = bottomY - hpx;
    if (flip) {
      ctx.save();
      ctx.translate(x, 0);
      ctx.scale(-1, 1);
      ctx.translate(-x, 0);
    }
    for (var r = 0; r < rows.length; r++) {
      var line = rows[r];
      for (var c = 0; c < line.length; c++) {
        var ch = line.charAt(c);
        if (ch === '.') continue;
        var color = art.pal[ch];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(left + c * unit, top + r * unit, unit, unit);
      }
    }
    if (flip) ctx.restore();
  }

  /* ---------------------------------------------------------------- HUD */
  var HEART_ROWS = [
    '.##.##.',
    '#######',
    '#######',
    '#######',
    '.#####.',
    '..###..',
    '...#...'
  ];

  function heartSvg(kind) {
    var cells = '';
    for (var y = 0; y < HEART_ROWS.length; y++) {
      for (var x = 0; x < HEART_ROWS[y].length; x++) {
        if (HEART_ROWS[y].charAt(x) !== '#') continue;
        var col;
        if (kind === 'full') col = y === 0 || (x === 1 && y === 1) ? '#ff5a4a' : '#e8322b';
        else if (kind === 'half' && x <= 3) col = '#e8322b';
        else col = '#3b1414';
        cells += '<rect x="' + x + '" y="' + y + '" width="1" height="1" fill="' + col + '"/>';
      }
    }
    return '<svg class="hp-heart" viewBox="0 0 7 7" shape-rendering="crispEdges">' + cells + '</svg>';
  }

  var lastHeartKey = '';
  function renderHearts() {
    var box = $('vh-hearts');
    if (!box || !R) return;
    var key = R.hp + '/' + R.maxHp;
    if (key === lastHeartKey) return;
    lastHeartKey = key;
    var html = '';
    for (var i = 0; i < R.maxHp; i++) {
      html += i < R.hp ? heartSvg('full') : heartSvg('empty');
    }
    box.innerHTML = html;
  }

  function itemIconCanvas(id) {
    var item = null;
    for (var i = 0; i < ITEMS.length; i++) if (ITEMS[i].id === id) item = ITEMS[i];
    var c = makeCanvas(32, 32), g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    if (item && item.kind === 'block') {
      var src = TEX[item.block] || TEX.grass;
      g.drawImage(src, 0, 0, 32, 32);
    } else if (ART[id]) {
      g.drawImage(artCanvas(id, 2), 0, 0);
    } else if (ITEM_ART[id]) {
      g.drawImage(artCanvas(id, 2), 0, 0);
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
      var cls = 'hb-slot' + (i === R.sel ? ' sel' : '') + (count === 0 ? ' empty' : '');
      html += '<button class="' + cls + '" data-i="' + i + '"><span class="hb-k">' + (i + 1) + '</span>' +
        '<canvas width="32" height="32" data-ico="' + it.id + '"></canvas>' +
        (count !== null ? '<span class="hb-n">' + count + '</span>' : '') + '</button>';
    }
    box.innerHTML = html;
    var cvs = box.querySelectorAll('canvas');
    for (var k = 0; k < cvs.length; k++) {
      var g = cvs[k].getContext('2d');
      g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, 32, 32);
      g.drawImage(itemIconCanvas(cvs[k].getAttribute('data-ico')), 0, 0);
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
    renderHotbar();
    toast(it.name + (it.kind === 'block' ? ' 선택 · F/놓기 버튼으로 설치' : (it.id === 'pickaxe' ? ' 선택 · 돌·원석을 빠르게 캡니다' : ' 선택')));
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
      $('vh-boss-fill').style.width = (boss.hits / boss.maxHits * 100) + '%';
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
    bannerTimer = setTimeout(function () { el.classList.add('hidden'); }, 1900);
  }

  /* ---------------------------------------------------------------- 입력 */
  function canvasPos(ev) {
    var rect = canvas.getBoundingClientRect();
    var t = (ev.touches && ev.touches[0]) || (ev.changedTouches && ev.changedTouches[0]);
    var cx = (t ? t.clientX : ev.clientX) - rect.left;
    var cy = (t ? t.clientY : ev.clientY) - rect.top;
    return { x: (cx / rect.width) * W, y: (cy / rect.height) * H };
  }

  function setAim(p) {
    if (!R || !p) return;
    var wx = p.x + R.cam.x, wy = p.y + R.cam.y;
    var tx = Math.floor(wx / TILE), ty = Math.floor(wy / TILE);
    if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return;
    R.aimTile = { x: tx, y: ty };
    R.aimActive = true;
    var f = Math.atan2(ty * TILE + TILE / 2 - R.player.y, tx * TILE + TILE / 2 - R.player.x);
    R.player.face = Math.abs(Math.cos(f)) > Math.abs(Math.sin(f))
      ? (Math.cos(f) > 0 ? 'right' : 'left')
      : (Math.sin(f) > 0 ? 'down' : 'up');
  }

  function bindInput() {
    document.addEventListener('keydown', function (ev) {
      var k = ev.key;
      if (k === 'Escape') {
        if (!$('vpause').classList.contains('hidden')) closePause();
        else openPause();
        return;
      }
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
      if (k === ' ') {
        ev.preventDefault();
        if (!ev.repeat) R.mining = true;
      }
      if (k === 'f' || k === 'F') { ev.preventDefault(); placeBlock(); }
      if (k >= '1' && k <= '9') { selectSlot(Number(k) - 1); }
    });

    document.addEventListener('keyup', function (ev) {
      var k = ev.key;
      if (k === 'w' || k === 'W' || k === 'ArrowUp') keys.up = false;
      if (k === 's' || k === 'S' || k === 'ArrowDown') keys.down = false;
      if (k === 'a' || k === 'A' || k === 'ArrowLeft') keys.left = false;
      if (k === 'd' || k === 'D' || k === 'ArrowRight') keys.right = false;
      if (k === ' ') R.mining = false;
    });

    /* 캔버스: 누르고 있으면 캐기, 우클릭은 설치 */
    function down(ev) {
      if (!R || R.state !== 'play') return;
      if (ev.button === 2) { ev.preventDefault(); placeBlock(); return; }
      setAim(canvasPos(ev));
      R.mining = true;
      if (ev.preventDefault) ev.preventDefault();
    }
    function move(ev) {
      if (!R || R.state !== 'play') return;
      setAim(canvasPos(ev));
      if (R.mining && ev.preventDefault) ev.preventDefault();
    }
    function up() { if (R) R.mining = false; }
    canvas.addEventListener('mousedown', down);
    canvas.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    canvas.addEventListener('touchstart', down, { passive: false });
    canvas.addEventListener('touchmove', move, { passive: false });
    window.addEventListener('touchend', up, { passive: false });
    canvas.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });

    /* 캐기 / 놓기 버튼 */
    var mineBtn = $('btn-mine');
    function mineOn(ev) {
      ev.preventDefault();
      if (!R || R.state !== 'play') return;
      R.mining = true;
      mineBtn.classList.add('on');
    }
    function mineOff(ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      if (R) R.mining = false;
      mineBtn.classList.remove('on');
    }
    mineBtn.addEventListener('pointerdown', mineOn);
    mineBtn.addEventListener('pointerup', mineOff);
    mineBtn.addEventListener('pointerleave', mineOff);
    mineBtn.addEventListener('pointercancel', mineOff);
    $('btn-place').addEventListener('pointerdown', function (ev) { ev.preventDefault(); placeBlock(); });

    /* 조이스틱 */
    var joy = $('joy'), knob = $('joy-knob');
    var joyId = null, joyCenter = null;
    function joyStart(ev) {
      ev.preventDefault();
      var r = joy.getBoundingClientRect();
      joyCenter = { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 };
      joyId = ev.pointerId;
      try { joy.setPointerCapture(joyId); } catch (e) { }
      joyMove(ev);
    }
    function joyMove(ev) {
      if (joyId === null || !joyCenter || !R) return;
      ev.preventDefault();
      var dx = ev.clientX - joyCenter.x, dy = ev.clientY - joyCenter.y;
      var d = Math.sqrt(dx * dx + dy * dy) || 1;
      var max = joyCenter.r * 0.72;
      var k = Math.min(1, d / max);
      var nx = (dx / d) * k, ny = (dy / d) * k;
      knob.style.transform = 'translate(' + (nx * max) + 'px,' + (ny * max) + 'px)';
      R.joy = { dx: Math.abs(nx) < 0.18 ? 0 : nx, dy: Math.abs(ny) < 0.18 ? 0 : ny };
    }
    function joyEnd(ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      joyId = null;
      joyCenter = null;
      knob.style.transform = '';
      if (R) R.joy = { dx: 0, dy: 0 };
    }
    joy.addEventListener('pointerdown', joyStart);
    joy.addEventListener('pointermove', joyMove);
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
      R = null;
      updateRecordLine();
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
    canvas = $('mc');
    ctx = canvas.getContext('2d');
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    nightCv = makeCanvas(W, H);
    nightCtx = nightCv.getContext('2d');

    buildTextures();
    genWorld();
    bakeWorld();

    loadSave();
    loadProfile();
    loadProgress();

    Sound.setOn(!save.mute);
    bindStart();
    bindInput();
    updateMute();
    setBadge(SYNC ? (SYNC.config().configured ? 'idle' : 'local') : 'local');

    R = newRun();
    R.torches = findTorches();
    R.cam.x = clamp(R.player.x - W / 2, 0, WORLD_W - W);
    R.cam.y = clamp(R.player.y - H / 2, 0, WORLD_H - H);
    updateHud();

    if (SYNC) {
      if (profile.name) {
        setTimeout(function () {
          pullAdmin();
          publish();
        }, 800);
      }
      hbTimer = setInterval(function () {
        pullAdmin();
        if (profile.name && (!R || isLive(R.state))) publish();
      }, HEARTBEAT_MS);
      adminTimer = setInterval(pullAdmin, ADMIN_POLL_MS);
    }

    var last = performance.now();
    var hudAcc = 0;
    function frame(now) {
      var dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (R) {
        update(dt);
        var tx = clamp(R.player.x - W / 2, 0, WORLD_W - W);
        var ty = clamp(R.player.y - H / 2, 0, WORLD_H - H);
        R.cam.x += (tx - R.cam.x) * Math.min(1, dt * 9);
        R.cam.y += (ty - R.cam.y) * Math.min(1, dt * 9);
        draw();
      }
      hudAcc += dt;
      if (hudAcc > 0.25) {
        hudAcc = 0;
        if (R && R.state === 'play') updateHud();
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
