/* ==========================================================================
   아르카나 게이트 (ARCANA GATE) — 10분 생존 액션 RPG
   단일 파일 게임 엔진. 외부 라이브러리 없음.
   ========================================================================== */
(function () {
  'use strict';

  /* ---------------------------------------------------------------- 기본 */
  var $ = function (id) { return document.getElementById(id); };
  var canvas = $('game');
  var ctx = canvas.getContext('2d', { alpha: false });
  var view = { w: 960, h: 600, dpr: 1, cx: 480, cy: 300 };

  var TAU = Math.PI * 2;

  function showError(msg) {
    var box = $('errbox');
    if (!box) return;
    box.classList.remove('hidden');
    box.textContent = String(msg).slice(0, 800);
  }
  window.addEventListener('error', function (e) {
    showError('오류: ' + (e.message || e.error) + (e.lineno ? ' (line ' + e.lineno + ')' : ''));
  });
  window.addEventListener('unhandledrejection', function (e) {
    showError('오류: ' + (e.reason && e.reason.message ? e.reason.message : e.reason));
  });

  function resize() {
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.w = Math.max(320, window.innerWidth);
    view.h = Math.max(320, window.innerHeight);
    view.cx = view.w / 2;
    view.cy = view.h / 2;
    canvas.width = Math.round(view.w * view.dpr);
    canvas.height = Math.round(view.h * view.dpr);
    canvas.style.width = view.w + 'px';
    canvas.style.height = view.h + 'px';
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', function () { setTimeout(resize, 120); });
  resize();

  /* ---------------------------------------------------------------- 계산 */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function randInt(a, b) { return Math.floor(a + Math.random() * (b - a + 1)); }
  function chance(p) { return Math.random() < p; }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function dist2(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
  function dist(ax, ay, bx, by) { return Math.sqrt(dist2(ax, ay, bx, by)); }
  function angTo(ax, ay, bx, by) { return Math.atan2(by - ay, bx - ax); }
  function norm(x, y) {
    var l = Math.sqrt(x * x + y * y);
    if (l < 0.0001) return { x: 0, y: 0 };
    return { x: x / l, y: y / l };
  }
  function fmt(n) {
    n = Math.round(n);
    return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function fmtTime(s) {
    s = Math.max(0, Math.ceil(s));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* ---------------------------------------------------------------- 저장 */
  var SAVE_KEY = 'arcanagate_save_v1';

  var META_UPGRADES = [
    { id: 'might', name: '공격력', icon: '⚔', desc: '모든 무기 피해 +4%', max: 10, base: 70, step: 55 },
    { id: 'vitality', name: '생명력', icon: '❤', desc: '최대 체력 +10', max: 10, base: 60, step: 45 },
    { id: 'crit', name: '치명타', icon: '🎯', desc: '치명타 확률 +1.5%', max: 8, base: 90, step: 70 },
    { id: 'haste', name: '가속', icon: '💨', desc: '공격 속도 +3%', max: 8, base: 100, step: 75 },
    { id: 'swift', name: '민첩', icon: '👣', desc: '이동 속도 +2%', max: 8, base: 80, step: 60 },
    { id: 'greed', name: '탐욕', icon: '◈', desc: '골드 획득 +12%', max: 8, base: 110, step: 80 },
    { id: 'magnet', name: '자석', icon: '🧲', desc: '획득 범위 +12%', max: 6, base: 70, step: 55 },
    { id: 'regen', name: '재생', icon: '🌿', desc: '체력 재생 +0.25/s', max: 6, base: 90, step: 70 },
    { id: 'reroll', name: '리롤', icon: '🎲', desc: '시작 리롤 +1', max: 3, base: 150, step: 120 },
    { id: 'fortune', name: '행운', icon: '🍀', desc: '행운 +4 (등급 상승)', max: 6, base: 100, step: 85 },
    { id: 'armor', name: '수호의 인장', icon: '🛡️', desc: '방어력 +1.5', max: 8, base: 180, step: 130 },
    { id: 'critDmg', name: '파멸의 각인', icon: '💥', desc: '치명타 피해 +10%', max: 8, base: 200, step: 150 },
    { id: 'hourglass', name: '시간의 모래', icon: '⌛', desc: '최종 보스 출현 +1분 · 1회 구매', max: 1, base: 10000, step: 0 }
  ];

  var save = {
    gold: 0, best: { time: 0, kills: 0, level: 1, victory: false },
    runs: 0, totalGold: 0, mute: false, upg: {}
  };

  function loadSave() {
    try {
      var raw = window.localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return;
      if (typeof o.gold === 'number') save.gold = Math.max(0, Math.floor(o.gold));
      if (o.best && typeof o.best === 'object') {
        save.best.time = Number(o.best.time) || 0;
        save.best.kills = Number(o.best.kills) || 0;
        save.best.level = Number(o.best.level) || 1;
        save.best.victory = !!o.best.victory;
      }
      save.runs = Number(o.runs) || 0;
      save.totalGold = Number(o.totalGold) || 0;
      save.mute = !!o.mute;
      if (o.upg && typeof o.upg === 'object') {
        for (var i = 0; i < META_UPGRADES.length; i++) {
          var u = META_UPGRADES[i];
          var v = Math.floor(Number(o.upg[u.id]) || 0);
          if (v > 0) save.upg[u.id] = clamp(v, 0, u.max);
        }
      }
    } catch (err) { /* 저장 손상 시 기본값으로 시작 */ }
  }

  function persist() {
    try { window.localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (err) { }
  }

  function upgLevel(id) { return save.upg[id] || 0; }
  function upgCost(u) { return Math.round(u.base + u.step * upgLevel(u.id)); }

  function metaBonus() {
    return {
      atk: upgLevel('might') * 0.04,
      hp: upgLevel('vitality') * 10,
      crit: upgLevel('crit') * 0.015,
      critDmg: upgLevel('critDmg') * 0.1,
      armor: upgLevel('armor') * 1.5,
      atkSpeed: upgLevel('haste') * 0.03,
      spd: upgLevel('swift') * 0.02,
      gold: upgLevel('greed') * 0.12,
      pickup: upgLevel('magnet') * 0.12,
      regen: upgLevel('regen') * 0.25,
      reroll: upgLevel('reroll'),
      luck: upgLevel('fortune') * 4,
      time: upgLevel('hourglass') * 60
    };
  }

  loadSave();

  /* ---------------------------------------------------------------- 플레이어 · 서버 동기화 */
  var SYNC = window.ArcanaSync || null;
  var PROFILE_KEY = 'arcanagate_profile_v1';
  var STATS_KEY = 'arcanagate_stats_v1';
  var HEARTBEAT_MS = 8000;

  var profile = { name: '', group: '' };
  var progress = {
    total: 0, first: 0, correct: 0, byUnit: {},
    bestScore: 0, bestTime: 0, bestLevel: 1, bestKills: 0, runs: 0, lastScore: 0, firstSeen: 0
  };
  var syncBadge = '';
  var publishTimer = null;
  var flashTimer = null;
  var adminRevision = 0;
  var reloadRevision = 0;
  var reloadRevisionReady = false;
  var pendingAdminLevel = null;
  var adminPullBusy = false;
  var deviceKicked = false;
  var kickStatusReady = false;
  var autoMoveTarget = null;
  var exitSent = false;
  var refreshPending = false;
  var isRefreshing = false;
  var RUN_SNAPSHOT_KEY = 'arcanagate_run_refresh_v1';

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function plainText(html) {
    var s = String(html || '');
    s = s.replace(/<span class="frac"><span class="n">([^<]*)<\/span><span class="d">([^<]*)<\/span><\/span>/g, '$1/$2');
    s = s.replace(/<span class="mixed"><b>([^<]*)<\/b>/g, '$1 ');
    return s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function loadProfile() {
    try {
      var o = JSON.parse(window.localStorage.getItem(PROFILE_KEY) || '{}');
      if (o && typeof o === 'object') {
        profile.name = String(o.name || '').slice(0, 12);
        profile.group = String(o.group || '6-1').slice(0, 10);
      }
    } catch (err) { }
    if (!/^6-[1-6]$/.test(profile.group)) profile.group = '6-1';
  }

  function saveProfile() {
    try { window.localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); } catch (err) { }
  }

  function loadProgress() {
    try {
      var o = JSON.parse(window.localStorage.getItem(STATS_KEY) || '{}');
      if (!o || typeof o !== 'object') return;
      progress.total = Math.max(0, Math.floor(Number(o.total) || 0));
      progress.first = Math.max(0, Math.floor(Number(o.first) || 0));
      progress.correct = Math.max(0, Math.floor(Number(o.correct) || 0));
      progress.bestScore = Math.max(0, Math.floor(Number(o.bestScore) || 0));
      progress.bestTime = Math.max(0, Math.floor(Number(o.bestTime) || 0));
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
    } catch (err) { }
  }

  function saveProgress() {
    try { window.localStorage.setItem(STATS_KEY, JSON.stringify(progress)); } catch (err) { }
  }

  function noteQuiz(unitId, firstTry, solved) {
    if (!unitId) unitId = 'all';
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
    schedulePublish(1500);
  }

  function currentUnitInfo() {
    if (menuUnit === 'all' || !menuUnit) return { id: 'all', name: '전체 단원 랜덤' };
    var u = MATHBANK.unitById(menuUnit);
    return u ? { id: u.id, name: u.no + '. ' + u.name } : { id: menuUnit, name: '' };
  }

  function runScoreOf(survived) {
    return Math.round(survived * 8 + G.kills * 4 + G.level * 60 + G.gold * 0.5);
  }

  function isLiveState(st) {
    return st === 'play' || st === 'quiz' || st === 'levelup' || st === 'chest' || st === 'shrine' || st === 'pause';
  }

  function currentRecord() {
    var unit = currentUnitInfo();
    var live = isLiveState(G.state);
    var survived = (live || G.state === 'result') ? G.t : 0;
    return {
      id: SYNC ? SYNC.pid() : 'local',
      name: profile.name || '이름 없음',
      classCode: profile.group || '',
      className: G.cls ? G.cls.name : '',
      unit: unit.id,
      unitName: unit.name,
      status: live ? 'playing' : (G.state === 'result' ? 'ended' : 'menu'),
      level: pendingAdminLevel !== null ? pendingAdminLevel : (G.player ? G.level : 1),
      gold: save.gold,
      adminRevision: adminRevision,
      survivalTime: Math.round(survived),
      kills: G.player ? G.kills : 0,
      score: live ? runScoreOf(survived) : (G.state === 'result' ? (progress.lastScore || 0) : 0),
      questionsSolved: progress.total,
      firstTryCorrect: progress.first,
      totalCorrect: progress.correct,
      unitStats: progress.byUnit,
      lastHeartbeat: Date.now(),
      bestScore: progress.bestScore,
      bestTime: progress.bestTime,
      bestLevel: progress.bestLevel,
      bestKills: progress.bestKills,
      runs: progress.runs,
      firstSeen: progress.firstSeen || Date.now()
    };
  }

  function setBadge(kind) {
    var el = $('pb-live');
    syncBadge = kind;
    if (!el) return;
    var map = {
      ok: ['<i class="on"></i>실시간 연결됨', 'ok'],
      local: ['<i class="on"></i>로컬 모드', 'local'],
      error: ['<i></i>서버 연결 안 됨', 'error'],
      idle: ['<i></i>연결 확인 중', '']
    };
    var m = map[kind] || map.idle;
    el.className = 'pb-live' + (m[1] ? ' ' + m[1] : '');
    el.innerHTML = m[0];
  }

  function flashBar(msg) {
    var el = $('pb-live');
    if (!el) return;
    if (flashTimer) clearTimeout(flashTimer);
    el.className = 'pb-live warn';
    el.textContent = msg;
    flashTimer = setTimeout(function () {
      flashTimer = null;
      setBadge(syncBadge || 'idle');
    }, 2600);
  }

  function applyProfileToUI() {
    var el = $('hud-name');
    if (!el) return;
    el.innerHTML = '<b>' + escapeHtml(profile.name || '모험가') + '</b>' +
      (profile.group ? '<i>' + escapeHtml(profile.group) + '</i>' : '');
  }

  function initProfileUI() {
    var nameInput = $('input-name');
    var groupInput = $('input-group');
    if (nameInput) {
      nameInput.value = profile.name;
      nameInput.addEventListener('input', function () {
        profile.name = String(this.value || '').replace(/\s+/g, ' ').trim().slice(0, 12);
        saveProfile();
        if (profile.name) schedulePublish(1800);
      });
      nameInput.addEventListener('change', function () {
        profile.name = String(this.value || '').replace(/\s+/g, ' ').trim().slice(0, 12);
        this.value = profile.name;
        saveProfile();
        if (profile.name) schedulePublish(400);
      });
    }
    if (groupInput) {
      groupInput.value = profile.group;
      groupInput.addEventListener('change', function () {
        profile.group = /^6-[1-6]$/.test(this.value) ? this.value : '6-1';
        groupInput.value = profile.group;
        saveProfile();
        if (profile.name) schedulePublish(400);
      });
    }
    applyProfileToUI();
    if (SYNC) {
      setBadge(SYNC.config().configured ? 'idle' : 'local');
      if (profile.name) setTimeout(function () {
        pullAdminState();
        publish();
        submitRankingSafe();
        loadRankings();
      }, 900);
    }
  }

  function requireName() {
    var input = $('input-name');
    if (input) {
      input.classList.remove('shake');
      void input.offsetWidth;
      input.classList.add('shake');
      setTimeout(function () { input.classList.remove('shake'); }, 620);
      input.focus();
    }
    flashBar('이름을 먼저 입력해 주세요');
    Audio.deny();
  }

  function requireGroup() {
    var input = $('input-group');
    if (input) {
      input.classList.remove('shake');
      void input.offsetWidth;
      input.classList.add('shake');
      setTimeout(function () { input.classList.remove('shake'); }, 620);
      input.focus();
    }
    flashBar('반을 선택해 주세요');
    Audio.deny();
  }

  function publish() {
    if (deviceKicked || !SYNC || !profile.name) return;
    var rec = currentRecord();
    SYNC.localPut(rec);
    if (!SYNC.config().configured) { setBadge('local'); return; }
    SYNC.upsertPlayer(rec).then(function () {
      if (syncBadge !== 'ok') setBadge('ok');
    }, function () {
      if (syncBadge !== 'error') setBadge('error');
    });
  }

  /* 창/탭/폰이 닫힐 때 — 플레이 중이면 'ended'를 한 번만 keepalive로 올립니다.
     pagehide와 beforeunload가 연달아 와도 exitSent 가드로 한 번만 보냅니다. */
  function sendExitRecord() {
    if (exitSent || isRefreshing || deviceKicked || !SYNC || !profile.name) return;
    if (!G.player || !isLiveState(G.state)) return;
    exitSent = true;
    var rec = currentRecord();
    rec.status = 'ended';
    rec.lastHeartbeat = Date.now();
    try { SYNC.localPut(rec); } catch (err) { }
    if (!SYNC.config().configured) return;
    try {
      if (typeof SYNC.endPlayer === 'function') {
        SYNC.endPlayer(rec).then(null, function () { });
      } else if (typeof SYNC.upsertPlayer === 'function') {
        SYNC.upsertPlayer(rec, { keepalive: true }).then(null, function () { });
      }
    } catch (err) { }
  }

  function applyRunLevel(level) {
    G.level = level;
    G.xp = 0;
    G.xpNext = level === 1 ? 5 : Math.round(7 + Math.pow(level, 1.5) * 3.1);
    G.pendingLevel = 0;
    if (G.player) G.player.level = level;
  }

  function forceKick() {
    if (deviceKicked) return;
    deviceKicked = true;
    G.over = true;
    G.state = 'kicked';
    quizState = null;
    Input.keys = {};
    closeModal();
    hideJoystick();
    $('hud').classList.add('hidden');
    $('menu').classList.add('hidden');
    openModal(
      '<div class="modal-head"><h2>강퇴되었습니다</h2>' +
      '<p>관리자가 이 기기의 접속을 종료하고 차단했습니다. 다시 이용하려면 관리자에게 문의하세요.</p></div>'
    );
  }

  function pullAdminState() {
    if (deviceKicked) return;
    if (!SYNC || !SYNC.config().configured) { kickStatusReady = true; return; }
    if (!profile.name || adminPullBusy || typeof SYNC.getPlayerControl !== 'function') return;
    adminPullBusy = true;
    SYNC.getPlayerControl(SYNC.pid()).then(function (control) {
      kickStatusReady = true;
      if (!control) return;
      if (control.kicked) {
        forceKick();
        return;
      }
      var nextReloadRevision = Math.max(0, Math.floor(Number(control.reloadRevision) || 0));
      if (!reloadRevisionReady) {
        reloadRevision = nextReloadRevision;
        reloadRevisionReady = true;
      } else if (nextReloadRevision > reloadRevision) {
        reloadRevision = nextReloadRevision;
        refreshPending = true;
        if (G.state !== 'play' && G.state !== 'pause') {
          toast('새로고침 예약됨 · 현재 선택을 마치면 게임을 보존하고 새로고침합니다');
        }
      }
      if (control.adminRevision > adminRevision) {
        adminRevision = control.adminRevision;
        save.gold = control.gold;
        persist();
        pendingAdminLevel = Math.max(1, Math.floor(control.level));
        if (isLiveState(G.state) && G.player) {
          applyRunLevel(pendingAdminLevel);
          pendingAdminLevel = null;
          syncHUD(0);
        } else if (G.state === 'menu') {
          renderMenu();
        }
      }
      performPendingRefresh();
    }, function () {
      kickStatusReady = true;
      if (syncBadge !== 'error') setBadge('error');
    }).then(function () {
      adminPullBusy = false;
    }, function () {
      adminPullBusy = false;
    });
  }

  function schedulePublish(ms) {
    if (publishTimer) clearTimeout(publishTimer);
    publishTimer = setTimeout(function () { publishTimer = null; publish(); }, ms || 1200);
  }

  function logEventSafe(type, details) {
    if (deviceKicked || !SYNC || !profile.name) return;
    try {
      SYNC.logEvent(profile.name, profile.group, type, details, SYNC.pid()).then(null, function () { });
    } catch (err) { }
  }

  function logQuizSafe(prob, chosen, firstTry) {
    if (deviceKicked || !SYNC || !profile.name || !prob) return;
    try {
      SYNC.logQuiz({
        playerId: SYNC.pid(),
        name: profile.name,
        classCode: profile.group,
        unit: prob.unit,
        question: plainText(prob.q),
        chosen: plainText(chosen),
        correct: plainText(prob.choices[prob.answer]),
        firstTry: !!firstTry
      }).then(null, function () { });
    } catch (err) { }
  }

  loadProfile();
  loadProgress();

  /* ---------------------------------------------------------------- 사운드 */
  /* Web Audio API 합성 사운드 엔진 (v2)
     - master gain → DynamicsCompressor 로 음량을 정리해 겹치는 소리가 깨지지 않게 합니다.
     - 오실레이터 레이어 + 필터 스윕 노이즈 + 서브베이스 + 피치 벤드 조합으로 효과음을 만듭니다.
     - 모든 소리는 save.mute 설정(enabled)을 그대로 존중합니다. */
  var Audio = (function () {
    var actx = null;
    var master = null;
    var comp = null;
    var noiseBuf = null;
    var enabled = !save.mute;

    function ensure() {
      if (actx) return actx;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        actx = new AC();
        master = actx.createGain();
        master.gain.value = 0.6;
        if (typeof actx.createDynamicsCompressor === 'function') {
          comp = actx.createDynamicsCompressor();
          try {
            comp.threshold.value = -18;
            comp.knee.value = 20;
            comp.ratio.value = 8;
            comp.attack.value = 0.003;
            comp.release.value = 0.22;
          } catch (e) { }
          master.connect(comp);
          comp.connect(actx.destination);
        } else {
          comp = null;
          master.connect(actx.destination);
        }
      } catch (e) { actx = null; master = null; comp = null; }
      return actx;
    }

    function ready() {
      if (!enabled) return null;
      var ac = ensure();
      if (!ac) return null;
      if (ac.state === 'suspended') { try { ac.resume(); } catch (e) { } }
      return ac;
    }

    /* 단일 오실레이터 레이어: 엔벨로프 · 피치 벤드 · 선택적 필터 스윕 */
    function osc(ac, o) {
      var t0 = ac.currentTime + (o.delay || 0);
      var dur = Math.max(0.02, o.dur || 0.1);
      var node = ac.createOscillator();
      node.type = o.type || 'sine';
      var f0 = Math.max(15, o.f0 || 440);
      var f1 = Math.max(15, (typeof o.f1 === 'number' ? o.f1 : f0));
      node.frequency.setValueAtTime(f0, t0);
      if (f1 !== f0) {
        if (o.linear) node.frequency.linearRampToValueAtTime(f1, t0 + dur);
        else node.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
      }
      if (o.detune) { try { node.detune.setValueAtTime(o.detune, t0); } catch (e) { } }
      var g = ac.createGain();
      var peak = Math.max(0.0002, o.vol || 0.05);
      var atk = o.attack != null ? Math.max(0.002, o.attack) : Math.min(0.012, dur * 0.25);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + Math.min(atk, dur * 0.6));
      if (o.hold) g.gain.setValueAtTime(peak, t0 + Math.min(atk, dur * 0.6) + o.hold);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      var out = g;
      if (o.filter) {
        var flt = ac.createBiquadFilter();
        flt.type = o.filter.type || 'lowpass';
        var ff0 = Math.max(30, o.filter.f0 || 1200);
        flt.frequency.setValueAtTime(ff0, t0);
        if (o.filter.f1 && o.filter.f1 !== ff0) {
          flt.frequency.exponentialRampToValueAtTime(Math.max(30, o.filter.f1), t0 + dur);
        }
        flt.Q.value = o.filter.q != null ? o.filter.q : 1;
        g.connect(flt);
        out = flt;
      }
      node.connect(g);
      out.connect(master);
      node.start(t0);
      node.stop(t0 + dur + 0.04);
      return node;
    }

    function noiseBuffer(ac) {
      if (noiseBuf) return noiseBuf;
      var len = Math.floor(ac.sampleRate * 1.5);
      var buf = ac.createBuffer(1, len, ac.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      noiseBuf = buf;
      return buf;
    }

    /* 필터가 움직이는 노이즈 버스트 (타격감·바람·폭발 레이어) */
    function noise(ac, o) {
      var t0 = ac.currentTime + (o.delay || 0);
      var dur = Math.max(0.02, o.dur || 0.12);
      var src = ac.createBufferSource();
      src.buffer = noiseBuffer(ac);
      src.loop = true;
      var flt = ac.createBiquadFilter();
      flt.type = o.type || 'bandpass';
      var f0 = Math.max(30, o.f0 || 1200);
      var f1 = Math.max(30, o.f1 || f0);
      flt.frequency.setValueAtTime(f0, t0);
      if (f1 !== f0) flt.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
      flt.Q.value = o.q != null ? o.q : 0.8;
      var g = ac.createGain();
      var vol = Math.max(0.0002, o.vol || 0.05);
      var atk = o.attack != null ? Math.max(0.002, o.attack) : Math.min(0.01, dur * 0.3);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol, t0 + atk);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt);
      flt.connect(g);
      g.connect(master);
      src.start(t0, Math.random() * 1.1);
      src.stop(t0 + dur + 0.04);
    }

    function sub(ac, f0, f1, dur, vol, delay) {
      osc(ac, { type: 'sine', f0: f0, f1: (f1 != null ? f1 : f0), dur: dur, vol: vol, delay: delay || 0, attack: 0.008 });
    }

    /* 아르페지오: 각 음에 벨 레이어(2배음)·서브 레이어를 선택적으로 겹칩니다. */
    function arp(ac, notes, o) {
      o = o || {};
      var gap = o.gap != null ? o.gap : 0.09;
      var dur = o.dur != null ? o.dur : 0.16;
      var vol = o.vol != null ? o.vol : 0.045;
      var type = o.type || 'triangle';
      for (var i = 0; i < notes.length; i++) {
        var d = (o.delay || 0) + i * gap;
        osc(ac, { type: type, f0: notes[i], f1: notes[i] * (o.bend || 1), dur: dur, vol: vol, delay: d, attack: 0.008, detune: o.detune || 0 });
        if (o.bell) osc(ac, { type: 'sine', f0: notes[i] * 2, f1: notes[i] * 2, dur: dur * 0.9, vol: vol * 0.38, delay: d + 0.005, attack: 0.004 });
        if (o.sub) sub(ac, notes[i] / 2, notes[i] / 2, dur * 1.2, vol * 0.55, d);
      }
    }

    /* 화음: 여러 음을 동시에(또는 살짝 쪼개어) 울립니다. */
    function chord(ac, notes, o) {
      o = o || {};
      for (var i = 0; i < notes.length; i++) {
        osc(ac, {
          type: o.type || 'triangle', f0: notes[i], f1: notes[i],
          dur: o.dur || 0.5, vol: (o.vol || 0.03) / Math.sqrt(notes.length),
          delay: (o.delay || 0) + i * (o.stagger || 0),
          attack: o.attack != null ? o.attack : 0.02,
          filter: o.filter
        });
      }
    }

    var last = {};
    function throttled(key, ms) {
      var now = Date.now();
      if (last[key] && now - last[key] < ms) return false;
      last[key] = now;
      return true;
    }

    function defShoot(ac) {
      osc(ac, { type: 'triangle', f0: 900, f1: 220, dur: 0.1, vol: 0.045, filter: { type: 'lowpass', f0: 3200, f1: 700 } });
      noise(ac, { dur: 0.05, vol: 0.018, type: 'highpass', f0: 2200 });
    }

    return {
      unlock: function () { ensure(); if (actx && actx.state === 'suspended') { try { actx.resume(); } catch (e) { } } },
      isOn: function () { return enabled; },
      toggle: function () {
        enabled = !enabled;
        save.mute = !enabled;
        persist();
        if (enabled) { ensure(); }
        return enabled;
      },

      /* UI */
      click: function () {
        var ac = ready(); if (!ac || !throttled('click', 40)) return;
        osc(ac, { type: 'triangle', f0: 720, f1: 480, dur: 0.045, vol: 0.035, attack: 0.003 });
        noise(ac, { dur: 0.025, vol: 0.012, type: 'highpass', f0: 3000 });
      },
      buy: function () {
        var ac = ready(); if (!ac) return;
        osc(ac, { type: 'triangle', f0: 760, f1: 980, dur: 0.07, vol: 0.035 });
        osc(ac, { type: 'triangle', f0: 1140, f1: 1460, dur: 0.11, vol: 0.035, delay: 0.06 });
        noise(ac, { dur: 0.03, vol: 0.015, type: 'highpass', f0: 5200, delay: 0.06 });
      },
      deny: function () {
        var ac = ready(); if (!ac || !throttled('deny', 120)) return;
        osc(ac, { type: 'square', f0: 170, f1: 120, dur: 0.11, vol: 0.035, filter: { type: 'lowpass', f0: 700 } });
        osc(ac, { type: 'square', f0: 150, f1: 105, dur: 0.12, vol: 0.03, delay: 0.1, filter: { type: 'lowpass', f0: 600 } });
        sub(ac, 70, 52, 0.14, 0.035);
      },

      /* 전투 기본 */
      shoot: function () {
        var ac = ready(); if (!ac || !throttled('shoot', 55)) return;
        defShoot(ac);
      },
      slash: function () {
        var ac = ready(); if (!ac || !throttled('slash', 70)) return;
        noise(ac, { dur: 0.17, vol: 0.065, type: 'bandpass', f0: 700, f1: 3400, q: 0.9 });
        osc(ac, { type: 'sawtooth', f0: 190, f1: 70, dur: 0.12, vol: 0.032, filter: { type: 'lowpass', f0: 1400, f1: 500 } });
        noise(ac, { dur: 0.22, vol: 0.022, type: 'bandpass', f0: 5200, f1: 2600, q: 4, delay: 0.03 });
        sub(ac, 90, 55, 0.1, 0.03);
      },
      hit: function () {
        var ac = ready(); if (!ac || !throttled('hit', 45)) return;
        osc(ac, { type: 'triangle', f0: 170, f1: 65, dur: 0.07, vol: 0.04 });
        noise(ac, { dur: 0.05, vol: 0.028, type: 'lowpass', f0: 900, f1: 300 });
      },
      crit: function () {
        var ac = ready(); if (!ac || !throttled('crit', 60)) return;
        osc(ac, { type: 'square', f0: 1050, f1: 1680, dur: 0.085, vol: 0.035, filter: { type: 'highpass', f0: 600 } });
        osc(ac, { type: 'sine', f0: 2520, f1: 2520, dur: 0.16, vol: 0.03, delay: 0.01 });
        noise(ac, { dur: 0.09, vol: 0.03, type: 'highpass', f0: 3200, f1: 5200 });
        sub(ac, 120, 70, 0.08, 0.035);
      },
      /* 무기별 발사음 */
      weaponFire: function (id) {
        var ac = ready(); if (!ac) return;
        if (id === 'lightning') {
          if (!throttled('w-lightning', 90)) return;
          osc(ac, { type: 'sawtooth', f0: 1500, f1: 240, dur: 0.13, vol: 0.04, filter: { type: 'bandpass', f0: 3600, f1: 800, q: 1.4 } });
          noise(ac, { dur: 0.12, vol: 0.05, type: 'bandpass', f0: 4200, f1: 900, q: 1.2 });
          osc(ac, { type: 'square', f0: 2600, f1: 900, dur: 0.07, vol: 0.025, delay: 0.035 });
        } else if (id === 'laser') {
          if (!throttled('w-laser', 70)) return;
          osc(ac, { type: 'sawtooth', f0: 2100, f1: 260, dur: 0.2, vol: 0.04, filter: { type: 'bandpass', f0: 3000, f1: 700, q: 2.2 } });
          osc(ac, { type: 'sine', f0: 140, f1: 60, dur: 0.18, vol: 0.05 });
          noise(ac, { dur: 0.16, vol: 0.03, type: 'highpass', f0: 2400, f1: 900 });
        } else if (id === 'shield') {
          if (!throttled('w-shield', 120)) return;
          osc(ac, { type: 'triangle', f0: 520, f1: 500, dur: 0.12, vol: 0.03 });
        } else if (id === 'flame') {
          if (!throttled('w-flame', 120)) return;
          noise(ac, { dur: 0.3, vol: 0.055, type: 'lowpass', f0: 500, f1: 1500, q: 0.7 });
          noise(ac, { dur: 0.26, vol: 0.025, type: 'bandpass', f0: 2600, f1: 900, q: 0.8, delay: 0.04 });
          sub(ac, 80, 55, 0.2, 0.035);
        } else if (id === 'frost') {
          if (!throttled('w-frost', 70)) return;
          osc(ac, { type: 'sine', f0: 1980, f1: 1460, dur: 0.11, vol: 0.03 });
          osc(ac, { type: 'triangle', f0: 2630, f1: 2960, dur: 0.09, vol: 0.02, delay: 0.015 });
          noise(ac, { dur: 0.09, vol: 0.022, type: 'highpass', f0: 4800, f1: 3400 });
        } else if (id === 'missile') {
          if (!throttled('w-missile', 60)) return;
          osc(ac, { type: 'triangle', f0: 520, f1: 980, dur: 0.14, vol: 0.04, filter: { type: 'lowpass', f0: 1600, f1: 3200 } });
          noise(ac, { dur: 0.12, vol: 0.02, type: 'bandpass', f0: 900, f1: 2600, q: 1.2 });
        } else if (id === 'arrow') {
          if (!throttled('w-arrow', 55)) return;
          osc(ac, { type: 'sawtooth', f0: 260, f1: 120, dur: 0.075, vol: 0.035, filter: { type: 'lowpass', f0: 1800, f1: 700 } });
          noise(ac, { dur: 0.05, vol: 0.026, type: 'highpass', f0: 2800, f1: 5200 });
        } else if (id === 'dagger') {
          if (!throttled('w-dagger', 55)) return;
          noise(ac, { dur: 0.05, vol: 0.032, type: 'bandpass', f0: 2200, f1: 4600, q: 2 });
          osc(ac, { type: 'triangle', f0: 1100, f1: 700, dur: 0.05, vol: 0.02 });
        } else if (id === 'aura') {
          if (!throttled('w-aura', 380)) return;
          osc(ac, { type: 'sine', f0: 784, f1: 784, dur: 0.4, vol: 0.022, attack: 0.08 });
          osc(ac, { type: 'sine', f0: 1175, f1: 1175, dur: 0.36, vol: 0.014, attack: 0.08, delay: 0.03 });
        } else {
          if (!throttled('shoot', 55)) return;
          defShoot(ac);
        }
      },
      shieldHit: function () {
        var ac = ready(); if (!ac || !throttled('shield-hit', 130)) return;
        osc(ac, { type: 'triangle', f0: 610, f1: 580, dur: 0.14, vol: 0.03 });
        osc(ac, { type: 'sine', f0: 1780, f1: 1720, dur: 0.16, vol: 0.02 });
        osc(ac, { type: 'sine', f0: 2590, f1: 2540, dur: 0.1, vol: 0.012 });
        noise(ac, { dur: 0.035, vol: 0.03, type: 'highpass', f0: 3600 });
      },

      /* 픽업 · 성장 */
      pickup: function () {
        var ac = ready(); if (!ac || !throttled('pickup', 40)) return;
        osc(ac, { type: 'sine', f0: 880, f1: 1320, dur: 0.075, vol: 0.028, attack: 0.004 });
        osc(ac, { type: 'sine', f0: 1760, f1: 1760, dur: 0.06, vol: 0.012, delay: 0.02 });
      },
      gold: function () {
        var ac = ready(); if (!ac || !throttled('gold', 45)) return;
        osc(ac, { type: 'triangle', f0: 1320, f1: 1320, dur: 0.06, vol: 0.028 });
        osc(ac, { type: 'triangle', f0: 1760, f1: 1980, dur: 0.09, vol: 0.026, delay: 0.055 });
        noise(ac, { dur: 0.025, vol: 0.016, type: 'highpass', f0: 5200 });
      },
      levelup: function () {
        var ac = ready(); if (!ac) return;
        arp(ac, [523.25, 659.25, 783.99, 1046.5], { gap: 0.085, dur: 0.18, vol: 0.05, type: 'triangle', bell: true, sub: true });
        osc(ac, { type: 'sine', f0: 2093, f1: 2093, dur: 0.5, vol: 0.02, delay: 0.26 });
        noise(ac, { dur: 0.42, vol: 0.022, type: 'bandpass', f0: 700, f1: 4200, q: 0.8, delay: 0.05 });
      },
      chest: function () {
        var ac = ready(); if (!ac) return;
        noise(ac, { dur: 0.09, vol: 0.04, type: 'bandpass', f0: 420, f1: 900, q: 1.2 });
        osc(ac, { type: 'triangle', f0: 220, f1: 320, dur: 0.1, vol: 0.035 });
        arp(ac, [659.25, 783.99, 987.77, 1318.5], { gap: 0.075, dur: 0.22, vol: 0.045, type: 'triangle', bell: true, delay: 0.07 });
        noise(ac, { dur: 0.35, vol: 0.018, type: 'highpass', f0: 4200, f1: 6400, delay: 0.12 });
      },
      awaken: function () {
        var ac = ready(); if (!ac) return;
        sub(ac, 120, 42, 0.7, 0.085);
        noise(ac, { dur: 0.9, vol: 0.045, type: 'bandpass', f0: 300, f1: 5200, q: 0.7 });
        arp(ac, [329.63, 493.88, 659.25, 987.77], { gap: 0.1, dur: 0.22, vol: 0.055, type: 'square', bell: true, sub: true });
        arp(ac, [1318.5, 1568, 1975.5, 2637], { gap: 0.06, dur: 0.45, vol: 0.028, type: 'sine', bell: true, delay: 0.42 });
        chord(ac, [329.63, 493.88, 659.25, 987.77], { type: 'triangle', dur: 0.9, vol: 0.06, delay: 0.42, attack: 0.03 });
      },

      /* 피격 · 처치 */
      hurt: function () {
        var ac = ready(); if (!ac || !throttled('hurt', 140)) return;
        osc(ac, { type: 'sawtooth', f0: 230, f1: 62, dur: 0.2, vol: 0.055, filter: { type: 'lowpass', f0: 1100, f1: 260 } });
        noise(ac, { dur: 0.12, vol: 0.04, type: 'lowpass', f0: 600, f1: 160 });
        sub(ac, 75, 42, 0.18, 0.055);
      },
      die: function () {
        var ac = ready(); if (!ac || !throttled('die', 70)) return;
        osc(ac, { type: 'sine', f0: 330, f1: 90, dur: 0.11, vol: 0.04 });
        noise(ac, { dur: 0.11, vol: 0.04, type: 'lowpass', f0: 1400, f1: 260 });
        sub(ac, 95, 50, 0.1, 0.035);
      },

      /* 제단 · 보스 */
      shrine: function () {
        var ac = ready(); if (!ac) return;
        arp(ac, [660, 880, 990, 1320, 1760], { gap: 0.075, dur: 0.4, vol: 0.035, type: 'sine', bell: true });
        noise(ac, { dur: 0.55, vol: 0.025, type: 'bandpass', f0: 500, f1: 3600, q: 0.9, delay: 0.05 });
        sub(ac, 110, 110, 0.4, 0.03);
      },
      bossWarn: function () {
        var ac = ready(); if (!ac) return;
        for (var k = 0; k < 2; k++) {
          var d = k * 0.55;
          osc(ac, { type: 'sawtooth', f0: 98, f1: 73, dur: 0.52, vol: 0.06, delay: d, attack: 0.05, filter: { type: 'lowpass', f0: 260, f1: 900, q: 2 } });
          osc(ac, { type: 'sawtooth', f0: 103, f1: 76, dur: 0.52, vol: 0.045, delay: d, attack: 0.05, detune: 12 });
          sub(ac, 49, 40, 0.55, 0.07, d);
          noise(ac, { dur: 0.5, vol: 0.028, type: 'bandpass', f0: 180, f1: 520, q: 0.8, delay: d });
        }
        osc(ac, { type: 'sine', f0: 440, f1: 415, dur: 1.1, vol: 0.015, delay: 0.1, attack: 0.1 });
      },
      bossDie: function () {
        var ac = ready(); if (!ac) return;
        sub(ac, 150, 32, 0.9, 0.09);
        noise(ac, { dur: 0.85, vol: 0.075, type: 'lowpass', f0: 2600, f1: 140, q: 0.9 });
        noise(ac, { dur: 0.4, vol: 0.035, type: 'bandpass', f0: 3200, f1: 700, q: 1.4, delay: 0.02 });
        osc(ac, { type: 'sawtooth', f0: 260, f1: 36, dur: 0.8, vol: 0.055, filter: { type: 'lowpass', f0: 900, f1: 180 } });
        arp(ac, [523.25, 659.25, 783.99, 1046.5], { gap: 0.08, dur: 0.35, vol: 0.028, type: 'sine', bell: true, delay: 0.35 });
      },
      waveSpecial: function (kind) {
        var ac = ready(); if (!ac) return;
        if (kind === 'bossrush') {
          for (var i = 0; i < 3; i++) {
            var d = i * 0.16;
            osc(ac, { type: 'sawtooth', f0: 147, f1: 110, dur: 0.3, vol: 0.055, delay: d, filter: { type: 'lowpass', f0: 400, f1: 1500, q: 2 } });
            sub(ac, 55, 45, 0.22, 0.07, d);
            noise(ac, { dur: 0.12, vol: 0.045, type: 'lowpass', f0: 900, f1: 200, delay: d });
          }
          return;
        }
        arp(ac, [523.25, 659.25, 783.99, 1046.5, 1318.5], { gap: 0.07, dur: 0.22, vol: 0.05, type: 'triangle', bell: true, sub: true });
        noise(ac, { dur: 0.5, vol: 0.03, type: 'bandpass', f0: 1200, f1: 6000, q: 0.8, delay: 0.05 });
        sub(ac, 65.4, 65.4, 0.5, 0.05, 0.05);
      },

      /* 수학 문제 */
      quizOpen: function () {
        var ac = ready(); if (!ac) return;
        osc(ac, { type: 'sine', f0: 440, f1: 660, dur: 0.16, vol: 0.03, attack: 0.02 });
        osc(ac, { type: 'sine', f0: 880, f1: 660, dur: 0.2, vol: 0.022, delay: 0.07, attack: 0.02 });
        noise(ac, { dur: 0.2, vol: 0.015, type: 'bandpass', f0: 900, f1: 3000, q: 0.8 });
      },
      quizCorrect: function () {
        var ac = ready(); if (!ac) return;
        arp(ac, [523.25, 659.25, 783.99, 1046.5], { gap: 0.07, dur: 0.2, vol: 0.05, type: 'triangle', bell: true });
        chord(ac, [523.25, 659.25, 783.99], { type: 'triangle', dur: 0.45, vol: 0.045, delay: 0.21, attack: 0.02 });
        noise(ac, { dur: 0.35, vol: 0.016, type: 'highpass', f0: 5200, f1: 7200, delay: 0.2 });
      },
      quizWrong: function () {
        var ac = ready(); if (!ac) return;
        osc(ac, { type: 'sawtooth', f0: 196, f1: 130, dur: 0.28, vol: 0.05, filter: { type: 'lowpass', f0: 900, f1: 320, q: 2 } });
        osc(ac, { type: 'sawtooth', f0: 185, f1: 123, dur: 0.28, vol: 0.04, delay: 0.01, filter: { type: 'lowpass', f0: 800, f1: 300, q: 2 } });
        sub(ac, 82, 48, 0.3, 0.06);
        noise(ac, { dur: 0.16, vol: 0.03, type: 'lowpass', f0: 500, f1: 180, delay: 0.02 });
      },

      /* 1:1 대결 */
      duelMatch: function () {
        var ac = ready(); if (!ac) return;
        arp(ac, [659.25, 987.77, 1318.5], { gap: 0.075, dur: 0.3, vol: 0.05, type: 'triangle', bell: true });
        noise(ac, { dur: 0.32, vol: 0.022, type: 'bandpass', f0: 900, f1: 4200, q: 0.8 });
      },
      duelGo: function () {
        var ac = ready(); if (!ac) return;
        osc(ac, { type: 'triangle', f0: 660, f1: 990, dur: 0.14, vol: 0.05 });
        osc(ac, { type: 'sine', f0: 1320, f1: 1320, dur: 0.22, vol: 0.03, delay: 0.05 });
        noise(ac, { dur: 0.16, vol: 0.025, type: 'highpass', f0: 3000, f1: 5200 });
      },
      duelAttack: function () {
        var ac = ready(); if (!ac || !throttled('duel-attack', 80)) return;
        noise(ac, { dur: 0.14, vol: 0.05, type: 'bandpass', f0: 1200, f1: 4200, q: 1.4 });
        osc(ac, { type: 'sawtooth', f0: 520, f1: 1180, dur: 0.13, vol: 0.035, filter: { type: 'lowpass', f0: 1200, f1: 3600 } });
        sub(ac, 110, 70, 0.1, 0.04);
      },
      duelHit: function () {
        var ac = ready(); if (!ac) return;
        noise(ac, { dur: 0.18, vol: 0.07, type: 'lowpass', f0: 1800, f1: 180 });
        osc(ac, { type: 'sawtooth', f0: 240, f1: 58, dur: 0.3, vol: 0.06, filter: { type: 'lowpass', f0: 1000, f1: 240 } });
        osc(ac, { type: 'square', f0: 330, f1: 300, dur: 0.16, vol: 0.03, delay: 0.02 });
        sub(ac, 80, 38, 0.26, 0.075);
      },
      duelWin: function () {
        var ac = ready(); if (!ac) return;
        arp(ac, [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568], { gap: 0.08, dur: 0.22, vol: 0.055, type: 'triangle', bell: true, sub: true });
        chord(ac, [523.25, 659.25, 783.99, 1046.5], { type: 'triangle', dur: 0.9, vol: 0.055, delay: 0.5, attack: 0.02 });
        noise(ac, { dur: 0.65, vol: 0.025, type: 'highpass', f0: 5000, f1: 7600, delay: 0.25 });
      },
      duelLose: function () {
        var ac = ready(); if (!ac) return;
        arp(ac, [659.25, 587.33, 493.88, 392, 329.63], { gap: 0.11, dur: 0.3, vol: 0.05, type: 'triangle', sub: true });
        sub(ac, 110, 45, 0.7, 0.06, 0.45);
        noise(ac, { dur: 0.45, vol: 0.025, type: 'lowpass', f0: 700, f1: 140, delay: 0.44 });
      },
      duelDraw: function () {
        var ac = ready(); if (!ac) return;
        arp(ac, [523.25, 523.25, 659.25], { gap: 0.14, dur: 0.3, vol: 0.045, type: 'triangle', bell: true });
      }
    };
  })();

  /* ---------------------------------------------------------------- 입력 */
  var Input = {
    keys: {},
    joyActive: false,
    joyId: null,
    joyOrigin: { x: 0, y: 0 },
    joyVec: { x: 0, y: 0 },
    joyMag: 0,
    hintShown: false
  };

  var KEYMAP = {
    KeyW: 'up', ArrowUp: 'up',
    KeyS: 'down', ArrowDown: 'down',
    KeyA: 'left', ArrowLeft: 'left',
    KeyD: 'right', ArrowRight: 'right'
  };

  window.addEventListener('keydown', function (e) {
    var target = e.target;
    var isFormControl = target && (
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable
    );
    if (isFormControl && G.state === 'quiz') {
      onKeyDown(e);
      return;
    }
    if (isFormControl) return;
    if (KEYMAP[e.code]) {
      if (G.state === 'play') Input.keys[KEYMAP[e.code]] = true;
      e.preventDefault();
    }
    if (e.code === 'Escape') { onEscape(); }
    if (e.code === 'KeyM') { toggleMute(); }
    onKeyDown(e);
  }, { passive: false });

  window.addEventListener('keyup', function (e) {
    var target = e.target;
    var isFormControl = target && (
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable
    );
    if (isFormControl) return;
    if (KEYMAP[e.code]) { Input.keys[KEYMAP[e.code]] = false; e.preventDefault(); }
  }, { passive: false });

  window.addEventListener('blur', clearMovementInput);

  function pointerStart(id, x, y) {
    if (id !== null && Input.joyId !== null) return;
    Input.joyId = id;
    Input.joyActive = true;
    Input.joyOrigin.x = x;
    Input.joyOrigin.y = y;
    Input.joyVec.x = 0;
    Input.joyVec.y = 0;
    Input.joyMag = 0;
    if (G.state === 'play') showJoystick(x, y);
  }
  function pointerMove(x, y) {
    if (!Input.joyActive) return;
    var dx = x - Input.joyOrigin.x;
    var dy = y - Input.joyOrigin.y;
    var len = Math.sqrt(dx * dx + dy * dy);
    var dead = 7;
    if (len < dead) { Input.joyMag = 0; Input.joyVec.x = 0; Input.joyVec.y = 0; return; }
    var maxR = 58;
    var m = clamp((len - dead) / (maxR - dead), 0, 1);
    Input.joyMag = m;
    Input.joyVec.x = dx / len;
    Input.joyVec.y = dy / len;
    moveJoystickThumb(dx / len * Math.min(len, maxR), dy / len * Math.min(len, maxR));
  }
  function pointerEnd() {
    Input.joyActive = false;
    Input.joyId = null;
    Input.joyMag = 0;
    Input.joyVec.x = 0;
    Input.joyVec.y = 0;
    hideJoystick();
  }

  function clearMovementInput() {
    Input.keys = {};
    Input.joyActive = false;
    Input.joyId = null;
    Input.joyMag = 0;
    Input.joyVec.x = 0;
    Input.joyVec.y = 0;
    hideJoystick();
  }

  canvas.addEventListener('pointerdown', function (e) {
    if (G.state !== 'play') return;
    e.preventDefault();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointerStart(e.pointerId, e.clientX, e.clientY);
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { }
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!Input.joyActive || e.pointerId !== Input.joyId) return;
    e.preventDefault();
    pointerMove(e.clientX, e.clientY);
  });
  canvas.addEventListener('pointerup', function (e) {
    if (e.pointerId !== Input.joyId) return;
    pointerEnd();
  });
  canvas.addEventListener('pointercancel', function () { pointerEnd(); });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  function moveInput() {
    var x = 0, y = 0;
    if (Input.keys.up) y -= 1;
    if (Input.keys.down) y += 1;
    if (Input.keys.left) x -= 1;
    if (Input.keys.right) x += 1;
    if (x || y) {
      var n = norm(x, y);
      autoMoveTarget = null;
      return { x: n.x, y: n.y, mag: 1 };
    }
    if (Input.joyMag > 0.12) {
      autoMoveTarget = null;
      return { x: Input.joyVec.x, y: Input.joyVec.y, mag: Input.joyMag };
    }
    if (autoMoveTarget && G.player) {
      var dx = autoMoveTarget.x - G.player.x;
      var dy = autoMoveTarget.y - G.player.y;
      var distance = Math.sqrt(dx * dx + dy * dy);
      if (distance < 8) {
        autoMoveTarget = null;
        toast('맵 끝에 도착했습니다');
        return { x: 0, y: 0, mag: 0 };
      }
      return { x: dx / distance, y: dy / distance, mag: 1 };
    }
    return { x: 0, y: 0, mag: 0 };
  }

  function startAutoMoveToEdge() {
    var p = G.player;
    if (!p) return;
    var dx = p.facing.x, dy = p.facing.y;
    if (Math.abs(dx) + Math.abs(dy) < 0.001) dx = 1;
    var edge = ARENA - p.r;
    var distance = Infinity;
    if (dx > 0) distance = Math.min(distance, (edge - p.x) / dx);
    else if (dx < 0) distance = Math.min(distance, (-edge - p.x) / dx);
    if (dy > 0) distance = Math.min(distance, (edge - p.y) / dy);
    else if (dy < 0) distance = Math.min(distance, (-edge - p.y) / dy);
    if (!isFinite(distance) || distance < 0) return;
    autoMoveTarget = { x: p.x + dx * distance, y: p.y + dy * distance };
    toast('자동 이동 중 · 맵 끝까지');
  }

  /* ---------------------------------------------------------------- 데이터 */
  var CLASSES = [
    {
      id: 'vanguard', name: '뱅가드 기사', icon: '⚔️', role: '근접 · 탱커', color: '#ffcf6b',
      hp: 140, atk: 100, crit: 6, critDmg: 150, spd: 100, luck: 4, regen: 0.4,
      weapon: 'greatsword',
      passiveName: '강철의 맹세',
      passiveDesc: '받는 피해 15% 감소, 체력 재생 +0.4/s',
      desc: '무거운 대검으로 전방을 쓸어버린다. 가장 단단한 몸으로 오래 버틴다.'
    },
    {
      id: 'archmage', name: '아크메이지', icon: '🔮', role: '원거리 · 폭딜', color: '#8b7bff',
      hp: 96, atk: 118, crit: 8, critDmg: 160, spd: 98, luck: 6, regen: 0.2,
      weapon: 'missile',
      passiveName: '마나 순환',
      passiveDesc: '공격 속도 +10%, 경험치 획득 +10%',
      desc: '스스로 적을 쫓는 비전 미사일. 물몸이지만 화력은 압도적이다.'
    },
    {
      id: 'ranger', name: '섀도우 레인저', icon: '🏹', role: '관통 · 사수', color: '#67d6a4',
      hp: 106, atk: 106, crit: 16, critDmg: 180, spd: 108, luck: 8, regen: 0.2,
      weapon: 'arrow',
      passiveName: '사냥꾼의 눈',
      passiveDesc: '치명타 피해 +30%, 이동 속도 +6%',
      desc: '여러 적을 꿰뚫는 화살. 치명타가 터지면 전장이 정리된다.'
    },
    {
      id: 'assassin', name: '팬텀 어쌔신', icon: '🗡️', role: '난전 · 회피', color: '#ff7a9c',
      hp: 88, atk: 112, crit: 22, critDmg: 195, spd: 116, luck: 10, regen: 0.1,
      weapon: 'dagger',
      passiveName: '그림자 걸음',
      passiveDesc: '치명타 시 체력 2 회복, 이동 속도 +4%',
      desc: '독을 바른 단검을 흩뿌린다. 빠르고, 아프고, 잘 피한다.'
    },
    /* ── 추가 클래스 4종: 기존 클래스보다 기본 능력치가 아주 살짝 낮은 도전형 ── */
    {
      id: 'prism', name: '프리즘 메이지', icon: '🔆', role: '원거리 · 관통', color: '#ff6bd6',
      hp: 92, atk: 110, crit: 7, critDmg: 152, spd: 95, luck: 5, regen: 0.15,
      weapon: 'laser',
      passiveName: '굴절 집중',
      passiveDesc: '공격 속도 +6%',
      desc: '정면으로 뻗는 관통 레이저로 일직선의 적을 쓸어버린다. 원래 클래스보다 살짝 약하다.'
    },
    {
      id: 'warden', name: '성벽 수호자', icon: '🛡️', role: '근접 · 방어', color: '#9fe8ff',
      hp: 130, atk: 96, crit: 5, critDmg: 146, spd: 96, luck: 4, regen: 0.3,
      weapon: 'shield',
      passiveName: '철의 방벽',
      passiveDesc: '받는 피해 10% 감소',
      desc: '몸을 도는 회전 방패로 적을 밀치고 탄막을 막아 낸다. 원래 클래스보다 살짝 약하다.'
    },
    {
      id: 'storm', name: '뇌전 술사', icon: '⚡', role: '원거리 · 연쇄', color: '#7fd8ff',
      hp: 90, atk: 110, crit: 7, critDmg: 152, spd: 96, luck: 5, regen: 0.15,
      weapon: 'lightning',
      passiveName: '전류 순환',
      passiveDesc: '공격 속도 +5%, 경험치 +5%',
      desc: '적들 사이를 튀어 다니는 번개 사슬을 내리친다. 원래 클래스보다 살짝 약하다.'
    },
    {
      id: 'venom', name: '독안개 도적', icon: '🗡️', role: '난전 · 중독', color: '#b6e05a',
      hp: 84, atk: 104, crit: 16, critDmg: 170, spd: 108, luck: 7, regen: 0.1,
      weapon: 'dagger',
      passiveName: '맹독의 손길',
      passiveDesc: '치명타 시 체력 1 회복, 이동 속도 +3%',
      desc: '독침 단검을 흩뿌려 적을 중독시킨다. 원래 클래스보다 살짝 약하다.'
    }
  ];

  /* 랜덤 클래스 선택 시 적용되는 아주 살짝 낮은 보정 */
  var RANDOM_CLASS_PENALTY = { hp: 0.96, atk: 0.96, spd: 0.98 };

  function pickRandomClassId() {
    return CLASSES[Math.floor(Math.random() * CLASSES.length)].id;
  }

  function classById(id) {
    for (var i = 0; i < CLASSES.length; i++) if (CLASSES[i].id === id) return CLASSES[i];
    return CLASSES[0];
  }

  /* 무기 정의: stats(레벨, 각성) -> 수치 */
  var WEAPONS = {
    greatsword: {
      id: 'greatsword', name: '룬 대검', icon: '⚔️', color: '#ffcf6b',
      desc: '전방 부채꼴을 크게 베어낸다. 적을 밀쳐낸다.',
      evoName: '심연의 대검', evoRelic: 'iron', evoDesc: '360° 회전 참격 + 충격파. 피해 30% 증가.',
      stats: function (lv, awk) {
        return {
          cd: (0.94 - 0.055 * (lv - 1)) * (awk ? 0.85 : 1),
          dmg: (17 + 4.5 * (lv - 1)) * (awk ? 1.3 : 1),
          radius: (98 + 6.5 * (lv - 1)) * (awk ? 1.06 : 1),
          arc: awk ? TAU : 1.95,
          knock: awk ? 135 : 105,
          crit: 0.06
        };
      }
    },


    missile: {
      id: 'missile', name: '비전 미사일', icon: '🔮', color: '#8b7bff',
      desc: '가장 가까운 적을 추적하는 마법탄.',
      evoName: '유성 폭풍', evoRelic: 'core', evoDesc: '거대 유성이 폭발하며 광범위 피해.',
      stats: function (lv, awk) {
        return {
          cd: (1.02 - 0.065 * (lv - 1)) * (awk ? 0.85 : 1),
          dmg: (13 + 4.4 * (lv - 1)) * (awk ? 1.55 : 1),
          count: (1 + Math.floor(lv / 2)) + (awk ? 1 : 0),
          speed: awk ? 330 : 430,
          splash: awk ? 74 : 0,
          homing: awk ? 2.4 : 3.6,
          crit: 0.05
        };
      }
    },
    arrow: {
      id: 'arrow', name: '연쇄 화살', icon: '🏹', color: '#67d6a4',
      desc: '일직선으로 적을 꿰뚫는 화살.',
      evoName: '천공의 화살비', evoRelic: 'mark', evoDesc: '주변에 화살이 쏟아지는 폭풍을 소환.',
      stats: function (lv, awk) {
        return {
          cd: (0.8 - 0.055 * (lv - 1)) * (awk ? 0.82 : 1),
          dmg: (11 + 3.2 * (lv - 1)) * (awk ? 1.4 : 1),
          count: 1 + Math.floor(lv / 3) + (awk ? 1 : 0),
          pierce: 2 + lv + (awk ? 3 : 0),
          speed: awk ? 720 : 620,
          crit: 0.1
        };
      }
    },
    dagger: {
      id: 'dagger', name: '독침 단검', icon: '🗡️', color: '#ff7a9c',
      desc: '짧은 사거리의 단검을 빠르게 흩뿌린다. 중독 피해.',
      evoName: '환영의 칼날', evoRelic: 'pact', evoDesc: '유령 칼날이 추가로 적을 관통한다.',
      stats: function (lv, awk) {
        return {
          cd: (0.58 - 0.035 * (lv - 1)) * (awk ? 0.7 : 1),
          dmg: (8 + 2.5 * (lv - 1)) * (awk ? 1.35 : 1),
          count: 2 + lv,
          range: 250,
          spread: 0.62,
          pierce: awk ? 3 : 1,
          poison: (2.4 + 0.7 * (lv - 1)) * (awk ? 1.6 : 1),
          crit: 0.12
        };
      }
    },
    scythe: {
      id: 'scythe', name: '회전 낫', icon: '🌀', color: '#c8d4ff',
      desc: '몸 주위를 도는 낫이 닿는 적을 계속 벤다.',
      evoName: '죽음의 소용돌이', evoRelic: 'ring', evoDesc: '낫의 궤도가 넓어지고 피해가 50% 증가.',
      stats: function (lv, awk) {
        return {
          cd: 0, count: 1 + lv + (awk ? 2 : 0),
          radius: (78 + 9 * (lv - 1)) * (awk ? 1.2 : 1),
          dmg: (9 + 2.7 * (lv - 1)) * (awk ? 1.5 : 1),
          spin: 2.1 + 0.12 * lv,
          hitCd: 0.42,
          crit: 0.04
        };
      }
    },
    aura: {
      id: 'aura', name: '성스러운 빛', icon: '✨', color: '#ffe6a3',
      desc: '주변을 감싸는 성광이 지속 피해를 준다.',
      evoName: '심판의 광선', evoRelic: 'grail', evoDesc: '광선이 뻗어나가며 피해가 크게 증가.',
      stats: function (lv, awk) {
        return {
          cd: 0,
          tick: 0.55,
          radius: (86 + 11 * (lv - 1)) * (awk ? 1.18 : 1),
          dmg: (8 + 2.6 * (lv - 1)) * (awk ? 1.6 : 1),
          crit: 0.04
        };
      }
    },
    lightning: {
      id: 'lightning', name: '번개 사슬', icon: '⚡', color: '#7fd8ff',
      desc: '적들 사이를 튀어 다니는 번개.',
      evoName: '폭풍의 군주', evoRelic: 'charm', evoDesc: '폭풍이 내려찍고 연쇄가 2회 늘어난다.',
      stats: function (lv, awk) {
        return {
          cd: (1.7 - 0.1 * (lv - 1)) * (awk ? 0.8 : 1),
          dmg: (19 + 5.4 * (lv - 1)) * (awk ? 1.5 : 1),
          chains: 2 + lv + (awk ? 2 : 0),
          range: 320,
          crit: 0.08
        };
      }
    },
    flame: {
      id: 'flame', name: '화염 장판', icon: '🔥', color: '#ff9a4a',
      desc: '적이 지나가면 타오르는 불길을 남긴다.',
      evoName: '지옥불', evoRelic: 'heart', evoDesc: '이동 경로에 불길이 계속 남는다.',
      stats: function (lv, awk) {
        return {
          cd: (1.9 - 0.11 * (lv - 1)) * (awk ? 0.8 : 1),
          dmg: (7 + 2.3 * (lv - 1)) * (awk ? 1.5 : 1),
          radius: (58 + 6 * (lv - 1)) * (awk ? 1.2 : 1),
          duration: 4.2,
          tick: 0.42,
          crit: 0.03
        };
      }
    },
    frost: {
      id: 'frost', name: '얼음 파편', icon: '❄️', color: '#a8e6ff',
      desc: '파편이 적을 얼려 이동 속도를 늦춘다.',
      evoName: '절대 영도', evoRelic: 'crystal', evoDesc: '주변을 얼리는 냉기 폭발을 일으킨다.',
      stats: function (lv, awk) {
        return {
          cd: (0.95 - 0.055 * (lv - 1)) * (awk ? 0.78 : 1),
          dmg: (10 + 2.8 * (lv - 1)) * (awk ? 1.45 : 1),
          count: 1 + Math.floor(lv / 2) + (awk ? 1 : 0),
          speed: 460,
          slow: awk ? 0.4 : 0.55,
          slowDur: awk ? 3 : 2.2,
          crit: 0.06
        };
      }
    },
    laser: {
      id: 'laser', name: '관통 레이저', icon: '🔆', color: '#ff6bd6',
      desc: '정면으로 뻗는 광선이 지나가는 모든 적을 꿰뚫는다.',
      evoName: '천상의 심판광', evoRelic: 'lens', evoDesc: '세 갈래 심판광이 퍼지고 맞은 적이 불타오릅니다.',
      stats: function (lv, awk) {
        return {
          cd: (1.9 - 0.11 * (lv - 1)) * (awk ? 0.74 : 1),
          dmg: (20 + 5.8 * (lv - 1)) * (awk ? 1.6 : 1),
          range: 560 + 18 * (lv - 1),
          width: 13 + 1.6 * (lv - 1),
          count: awk ? 3 : 1,
          burn: awk ? 1 : 0,
          crit: 0.07
        };
      }
    },
    shield: {
      id: 'shield', name: '회전 방패', icon: '🛡️', color: '#9fe8ff',
      desc: '몸을 도는 방패가 적을 밀치고 적의 탄막을 막아 낸다.',
      evoName: '절대 성역', evoRelic: 'bulwark', evoDesc: '방패 수와 궤도가 늘고, 막아낸 탄막을 되튀겨 낸다.',
      stats: function (lv, awk) {
        return {
          cd: 0,
          count: 2 + Math.floor(lv / 2) + (awk ? 2 : 0),
          radius: (64 + 7 * (lv - 1)) * (awk ? 1.22 : 1),
          dmg: (10 + 3.1 * (lv - 1)) * (awk ? 1.55 : 1),
          spin: 2.5 + 0.14 * lv,
          hitCd: 0.46,
          knock: awk ? 150 : 95,
          reflect: awk ? 1 : 0,
          crit: 0.05
        };
      }
    }
  };

  var WEAPON_IDS = ['greatsword', 'missile', 'arrow', 'dagger', 'scythe', 'aura', 'lightning', 'flame', 'frost', 'laser', 'shield'];

  var RELICS = {
    iron: { id: 'iron', name: '철벽의 문장', icon: '🛡️', stat: 'armor', per: 1.7, desc: '방어력 +1.7', evo: 'greatsword' },
    core: { id: 'core', name: '마력의 핵', icon: '🔵', stat: 'atk', per: 0.05, desc: '공격력 +5%', evo: 'missile' },
    mark: { id: 'mark', name: '사냥꾼의 표식', icon: '🎯', stat: 'critDmg', per: 0.13, desc: '치명타 피해 +13%', evo: 'arrow' },
    pact: { id: 'pact', name: '암살자의 계약', icon: '📜', stat: 'crit', per: 0.03, desc: '치명타 확률 +3%', evo: 'dagger' },
    ring: { id: 'ring', name: '회전의 고리', icon: '💫', stat: 'atkSpeed', per: 0.07, desc: '공격 속도 +7%', evo: 'scythe' },
    grail: { id: 'grail', name: '신성한 성배', icon: '🏆', stat: 'regen', per: 0.55, desc: '체력 재생 +0.55/s', evo: 'aura' },
    charm: { id: 'charm', name: '뇌전의 부적', icon: '🧿', stat: 'spd', per: 0.05, desc: '이동 속도 +5%', evo: 'lightning' },
    heart: { id: 'heart', name: '화염의 심장', icon: '🫀', stat: 'pickup', per: 0.18, desc: '획득 범위 +18%', evo: 'flame' },
    crystal: { id: 'crystal', name: '서리 결정', icon: '💎', stat: 'luck', per: 6, desc: '행운 +6', evo: 'frost' },
    lens: { id: 'lens', name: '굴절 렌즈', icon: '🔎', stat: 'critDmg', per: 0.14, desc: '치명타 피해 +14%', evo: 'laser' },
    bulwark: { id: 'bulwark', name: '성벽의 파편', icon: '🧱', stat: 'armor', per: 2.2, desc: '방어력 +2.2', evo: 'shield' }
  };

  var RELIC_IDS = ['iron', 'core', 'mark', 'pact', 'ring', 'grail', 'charm', 'heart', 'crystal', 'lens', 'bulwark'];

  /* 적 정의 */
  var ENEMIES = {
    slime: { id: 'slime', name: '슬라임', hp: 14, dmg: 6, spd: 58, r: 13, xp: 1, color: '#5ad48a', shape: 'blob' },
    bat: { id: 'bat', name: '박쥐', hp: 9, dmg: 5, spd: 118, r: 10, xp: 1, color: '#a06bff', shape: 'bat' },
    skeleton: { id: 'skeleton', name: '해골 병사', hp: 26, dmg: 9, spd: 66, r: 13, xp: 2, color: '#dedbcd', shape: 'skull' },
    ghoul: { id: 'ghoul', name: '구울', hp: 46, dmg: 12, spd: 52, r: 16, xp: 3, color: '#8fbf6f', shape: 'blob' },
    wraith: { id: 'wraith', name: '망령', hp: 34, dmg: 11, spd: 92, r: 14, xp: 3, color: '#6fd8e8', shape: 'ghost' },
    brute: { id: 'brute', name: '오크 투사', hp: 92, dmg: 16, spd: 46, r: 20, xp: 5, color: '#c9764a', shape: 'brute' },
    wraithlord: { id: 'wraithlord', name: '그림자 기사', hp: 150, dmg: 20, spd: 60, r: 22, xp: 8, color: '#8f7bff', shape: 'knight' },
    imp: { id: 'imp', name: '임프', hp: 20, dmg: 8, spd: 102, r: 11, xp: 2, color: '#ff7a4a', shape: 'bat' },
    golem: { id: 'golem', name: '돌 골렘', hp: 260, dmg: 24, spd: 38, r: 26, xp: 12, color: '#9aa0a8', shape: 'brute' }
  };

  var BOSSES = {
    boneking: {
      id: 'boneking', name: '뼈대왕 모르가스', title: '1차 중간보스',
      hp: 1500, dmg: 22, spd: 62, r: 34, xp: 60, color: '#dedbd0', shape: 'skull',
      atkCd: 2.6, gold: 120
    },
    abyssmage: {
      id: 'abyssmage', name: '심연의 마도사 벨제', title: '2차 중간보스',
      hp: 4200, dmg: 26, spd: 54, r: 32, xp: 110, color: '#9b7bff', shape: 'ghost',
      atkCd: 2.2, gold: 220
    },
    arithguard: {
      id: 'arithguard', name: '산술 수호자 아카이브', title: '수학 방어막 보스',
      hp: 3400, dmg: 24, spd: 52, r: 38, xp: 150, color: '#62d0ff', shape: 'warden',
      atkCd: 2.1, gold: 320
    },
    shadowlord: {
      id: 'shadowlord', name: '그림자 군주 아르카노', title: '최종 보스',
      hp: 11000, dmg: 32, spd: 68, r: 44, xp: 220, color: '#ff5f8f', shape: 'knight',
      atkCd: 1.9, gold: 500
    },
    chronos: {
      id: 'chronos', name: '시간의 군주 크로노스', title: '무한 생존 보스',
      hp: 9000, dmg: 38, spd: 76, r: 46, xp: 320, color: '#7ff0d0', shape: 'warden',
      atkCd: 1.6, gold: 700
    }
  };

  var ARENA = 1560; /* 중심 0,0 기준 반폭 → 3120 × 3120 던전 */

  /* 카드 등급 */
  var RARITIES = {
    common: { key: 'common', name: '일반', color: '#9aa3b2', mult: 1, w: 50 },
    rare: { key: 'rare', name: '희귀', color: '#4f9dff', mult: 1.65, w: 30 },
    epic: { key: 'epic', name: '영웅', color: '#b06bff', mult: 2.45, w: 14 },
    legend: { key: 'legend', name: '전설', color: '#ffb347', mult: 3.4, w: 6 }
  };

  /* 통계형 카드 */
  var STAT_CARDS = [
    { id: 'atk', name: '분노의 룬', icon: '⚔️', desc: '공격력', stat: 'atk', per: 0.08, fmt: 'pct' },
    { id: 'crit', name: '예리한 감각', icon: '🎯', desc: '치명타 확률', stat: 'crit', per: 0.05, fmt: 'pct' },
    { id: 'critdmg', name: '파멸의 일격', icon: '💥', desc: '치명타 피해', stat: 'critDmg', per: 0.18, fmt: 'pct' },
    { id: 'aspd', name: '질풍', icon: '💨', desc: '공격 속도', stat: 'atkSpeed', per: 0.1, fmt: 'pct' },
    { id: 'spd', name: '가벼운 발', icon: '👣', desc: '이동 속도', stat: 'spd', per: 0.07, fmt: 'pct' },
    { id: 'pickup', name: '탐욕의 손', icon: '🧲', desc: '획득 범위', stat: 'pickup', per: 0.22, fmt: 'pct' },
    { id: 'armor', name: '강철 피부', icon: '🛡️', desc: '방어력', stat: 'armor', per: 2.2, fmt: 'flat' },
    { id: 'regen', name: '회복의 샘', icon: '🌿', desc: '체력 재생', stat: 'regen', per: 0.6, fmt: 'rate' },
    { id: 'hp', name: '생명의 그릇', icon: '❤️', desc: '최대 체력', stat: 'maxHp', per: 22, fmt: 'flat' },
    { id: 'luck', name: '행운의 주사위', icon: '🍀', desc: '행운', stat: 'luck', per: 8, fmt: 'flat' }
  ];
  /* ---------------------------------------------------------------- 게임 상태 */
  var G = {
    state: 'menu',
    t: 0,
    duration: 600,
    kills: 0,
    gold: 0,
    level: 1,
    xp: 0,
    xpNext: 8,
    wave: 1,
    nextWave: 30,
    nextElite: 42,
    nextEvent: 26,
    nextBossIdx: 0,
    durationReached: false,
    bossPlan: [
      { t: 180, id: 'boneking' },
      { t: 320, id: 'arithguard' },
      { t: 450, id: 'abyssmage' },
      { t: 600, id: 'shadowlord' }
    ],
    feverT: 0,
    waveMode: '',
    nextEndlessBoss: 0,
    endlessBossCount: 0,
    enemies: [],
    projectiles: [],
    eprojectiles: [],
    gems: [],
    pickups: [],
    particles: [],
    texts: [],
    hazards: [],
    beacons: [],
    effects: [],
    player: null,
    boss: null,
    bossKilled: 0,
    cls: null,
    spawnAcc: 0,
    rerolls: 3,
    cam: { x: 0, y: 0, shake: 0, ox: 0, oy: 0 },
    combo: 0,
    comboT: 0,
    pendingLevel: 0,
    finalSpawned: false,
    over: false,
    victory: false,
    time: 0,
    fpsSmooth: 60,
    runGoldStart: 0,
    damageDealt: 0,
    shrinesTaken: 0,
    chestsOpened: 0
  };

  var SPAWN_CAP = 190;

  /* ---------------------------------------------------------------- 플레이어 */
  function recalc(p) {
    var cls = G.cls;
    var m = metaBonus();
    var reli = { armor: 0, atk: 0, crit: 0, critDmg: 0, atkSpeed: 0, spd: 0, pickup: 0, regen: 0, luck: 0 };
    for (var i = 0; i < p.relics.length; i++) {
      var r = p.relics[i];
      var rd = RELICS[r.id];
      if (!rd) continue;
      reli[rd.stat] += rd.per * r.lv * (r.pot || 1);
    }

    var clsSpd = 0, clsAtkSpeed = 0;
    if (cls.id === 'archmage') clsAtkSpeed += 0.10;
    if (cls.id === 'ranger') clsSpd += 0.06;
    if (cls.id === 'assassin') clsSpd += 0.04;
    /* 추가 클래스는 같은 계열의 원래 클래스보다 패시브 보정도 살짝 낮습니다. */
    if (cls.id === 'prism') clsAtkSpeed += 0.06;
    if (cls.id === 'warden') clsSpd += 0.02;
    if (cls.id === 'storm') clsAtkSpeed += 0.05;
    if (cls.id === 'venom') clsSpd += 0.03;

    var s = p.s;
    s.maxHp = cls.hp + m.hp + p.bonus.maxHp;
    s.atkMul = (cls.atk / 100) * (1 + m.atk + p.bonus.atk + reli.atk);
    s.crit = clamp(cls.crit / 100 + m.crit + p.bonus.crit + reli.crit, 0, 0.95);
    s.critDmg = cls.critDmg / 100 + m.critDmg + p.bonus.critDmg + reli.critDmg;
    s.atkSpeed = 1 + m.atkSpeed + p.bonus.atkSpeed + reli.atkSpeed + clsAtkSpeed;
    s.spd = (cls.spd / 100) * (1 + m.spd + p.bonus.spd + reli.spd + clsSpd);
    s.pickup = 74 * (1 + m.pickup + p.bonus.pickup + reli.pickup);
    s.armor = m.armor + p.bonus.armor + reli.armor;
    s.regen = cls.regen + m.regen + p.bonus.regen + reli.regen;
    s.luck = cls.luck + m.luck + p.bonus.luck + reli.luck;
    s.damageReduce = cls.id === 'vanguard' ? 0.15 : (cls.id === 'warden' ? 0.10 : 0);
    s.xpBonus = cls.id === 'archmage' ? 1.1 : (cls.id === 'storm' ? 1.05 : 1);

    /* 🎲 랜덤 클래스: 원래 클래스보다 아주 살짝 낮은 보정 */
    if (G.randomClass) {
      s.maxHp = Math.max(1, Math.round(s.maxHp * RANDOM_CLASS_PENALTY.hp));
      s.atkMul *= RANDOM_CLASS_PENALTY.atk;
      s.spd *= RANDOM_CLASS_PENALTY.spd;
    }

    if (p.hp > s.maxHp) p.hp = s.maxHp;
  }

  function makePlayer(cls) {
    var p = {
      x: 0, y: 0, r: 15,
      hp: 1,
      level: 1,
      weapons: [],
      relics: [],
      facing: { x: 0, y: -1 },
      walk: 0,
      invuln: 0,
      hurt: 0,
      bonus: {
        atk: 0, crit: 0, critDmg: 0, atkSpeed: 0, spd: 0,
        pickup: 0, armor: 0, regen: 0, luck: 0, maxHp: 0
      },
      s: {},
      lifeOnCrit: cls.id === 'assassin' ? 2 : (cls.id === 'venom' ? 1 : 0),
      magnetT: 0,
      duelSlowT: 0, duelSlowMul: 1
    };
    addWeapon(p, cls.weapon);
    recalc(p);
    p.hp = p.s.maxHp;
    return p;
  }

  function addWeapon(p, id) {
    p.weapons.push({ id: id, lv: 1, awk: false, timer: 0.35, angle: Math.random() * TAU, beamT: 0, trailT: 0, dmgBonus: 0 });
  }

  function addRelic(p, id) {
    p.relics.push({ id: id, lv: 1 });
  }

  function hasWeapon(p, id) {
    for (var i = 0; i < p.weapons.length; i++) if (p.weapons[i].id === id) return p.weapons[i];
    return null;
  }
  function hasRelic(p, id) {
    for (var i = 0; i < p.relics.length; i++) if (p.relics[i].id === id) return p.relics[i];
    return null;
  }

  /* ---------------------------------------------------------------- 유틸: 각도/텍스트/이펙트 */
  function angDiff(a, b) {
    var d = (a - b) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return Math.abs(d);
  }

  function addText(x, y, txt, color, size, crit) {
    if (G.texts.length > 90) G.texts.shift();
    G.texts.push({
      x: x + rand(-4, 4), y: y - 6, txt: txt, color: color || '#fff',
      size: size || 12, life: crit ? 0.85 : 0.62, maxLife: crit ? 0.85 : 0.62,
      vy: crit ? -62 : -46, crit: !!crit
    });
  }

  function addParticles(x, y, n, color, spd, size, life) {
    if (G.particles.length > 420) return;
    for (var i = 0; i < n; i++) {
      var a = Math.random() * TAU;
      var v = rand(spd * 0.35, spd);
      G.particles.push({
        x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        r: rand(size * 0.5, size), color: color,
        life: life || rand(0.28, 0.6), maxLife: life || 0.5, drag: 0.9
      });
    }
  }

  function shake(amt) { G.cam.shake = Math.min(14, G.cam.shake + amt); }

  function addEffect(e) {
    if (G.effects.length > 60) G.effects.shift();
    G.effects.push(e);
  }

  function nearestEnemy(x, y, maxD, exclude) {
    var best = null, bd = maxD ? maxD * maxD : Infinity;
    for (var i = 0; i < G.enemies.length; i++) {
      var e = G.enemies[i];
      if (e.dead || e === exclude) continue;
      var d = dist2(x, y, e.x, e.y);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  function enemiesInRadius(x, y, r) {
    var out = [], rr = r * r;
    for (var i = 0; i < G.enemies.length; i++) {
      var e = G.enemies[i];
      if (e.dead) continue;
      if (dist2(x, y, e.x, e.y) <= rr + e.r * e.r) out.push(e);
    }
    return out;
  }

  /* ---------------------------------------------------------------- 피해 */
  function rollCrit(bonus) {
    var p = G.player;
    var c = clamp(p.s.crit + (bonus || 0), 0, 0.95);
    if (Math.random() < c) return { crit: true, mult: p.s.critDmg };
    return { crit: false, mult: 1 };
  }

  function damageEnemy(e, amount, crit, opts) {
    if (!e || e.dead) return;
    opts = opts || {};
    var dmg = Math.max(1, amount);
    if (e.boss && e.shield) dmg *= 0.22;
    e.hp -= dmg;
    e.flash = 0.1;
    G.damageDealt += dmg;

    var col = crit ? '#ffcf5c' : (opts.color || '#ffffff');
    if (crit) {
      addText(e.x, e.y - e.r - 4, 'CRIT ' + Math.round(dmg), '#ffb347', 15, true);
      Audio.crit();
      for (var i = 0; i < 5; i++) {
        var a = Math.random() * TAU;
        G.particles.push({
          x: e.x, y: e.y, vx: Math.cos(a) * rand(60, 190), vy: Math.sin(a) * rand(60, 190),
          r: rand(1.5, 3.4), color: '#ffd166', life: 0.35, maxLife: 0.35, drag: 0.9
        });
      }
      if (G.player.lifeOnCrit > 0 && G.player.hp < G.player.s.maxHp) {
        healPlayer(G.player.lifeOnCrit, true);
      }
    } else {
      if (crit === false || opts.plain) addText(e.x, e.y - e.r - 2, Math.round(dmg), col, 11, false);
    }

    if (opts.slow) { e.slow = Math.max(e.slow, opts.slow); e.slowT = Math.max(e.slowT, opts.slowDur || 2); }
    if (opts.knock && !e.boss) {
      var kd = norm(e.x - (opts.fromX || G.player.x), e.y - (opts.fromY || G.player.y));
      e.kx = (e.kx || 0) + kd.x * opts.knock;
      e.ky = (e.ky || 0) + kd.y * opts.knock;
    }

    if (e.hp <= 0) killEnemy(e);
  }

  function healPlayer(amt, quiet) {
    var p = G.player;
    if (!p) return;
    var before = p.hp;
    p.hp = Math.min(p.s.maxHp, p.hp + amt);
    var gained = p.hp - before;
    if (gained > 0.5 && !quiet) addText(p.x, p.y - 24, '+' + Math.round(gained), '#7ff0a6', 12, false);
    if (gained > 0.5 && !quiet) addParticles(p.x, p.y, 6, '#7ff0a6', 90, 2.4);
  }

  function damagePlayer(raw) {
    var p = G.player;
    if (!p || p.invuln > 0 || G.over) return;
    var dmg = Math.max(1, raw * (1 - p.s.damageReduce) - p.s.armor);
    p.hp -= dmg;
    p.invuln = 0.42;
    p.hurt = 0.3;
    G.combo = 0;
    G.comboT = 0;
    shake(5.5);
    Audio.hurt();
    addText(p.x, p.y - 26, '-' + Math.round(dmg), '#ff7f8a', 13, false);
    addParticles(p.x, p.y, 7, '#ff5f6d', 130, 2.6);
    if (G.duel && G.duel.active) { duelSyncMine(); duelDirty(); }
    if (p.hp <= 0) {
      p.hp = 0;
      onPlayerDeath();
    }
  }

  function killEnemy(e) {
    if (e.dead) return;
    e.dead = true;
    G.kills++;
    G.combo++;
    G.comboT = 2.2;

    /* 실제 게임 대전: 보스·정예 처치 시 상대 아레나에 방해 몬스터를 보냅니다. */
    if (G.duel && G.duel.active && G.duel === duelState && G.duel.phase === 'play') {
      if (e.boss) duelSendAttack(4, '보스 처치');
      else if (e.elite) duelSendAttack(2, '정예 처치');
      else duelDirty();
    }

    var p = G.player;
    /* 경험치 보석 */
    var xp = e.xp * (e.elite ? 6 : 1);
    var gemCount = e.boss ? 14 : (e.elite ? 5 : 1);
    for (var i = 0; i < gemCount; i++) {
      var a = Math.random() * TAU, d = e.boss ? rand(10, 70) : rand(0, 18);
      G.gems.push({
        x: e.x + Math.cos(a) * d, y: e.y + Math.sin(a) * d,
        vx: Math.cos(a) * rand(20, 90), vy: Math.sin(a) * rand(20, 90),
        val: (xp / gemCount) * (e.elite ? 1 : 1), r: e.boss ? 7 : 5, life: 30
      });
    }
    /* 골드 */
    var goldChance = e.boss ? 1 : (e.elite ? 1 : 0.16);
    if (chance(goldChance)) {
      var coins = e.boss ? 10 : (e.elite ? 4 : 1);
      for (var c = 0; c < coins; c++) {
        var ca = Math.random() * TAU, cd = rand(0, e.r + 12);
        G.pickups.push({
          type: 'gold', x: e.x + Math.cos(ca) * cd, y: e.y + Math.sin(ca) * cd,
          vx: Math.cos(ca) * rand(30, 110), vy: Math.sin(ca) * rand(30, 110),
          val: Math.round((e.boss ? rand(18, 34) : (e.elite ? rand(9, 16) : rand(1, 3))) * (1 + metaBonus().gold)),
          r: 7, life: 26
        });
      }
    }
    /* 체력 */
    if (!e.boss && !e.elite && chance(0.022)) {
      G.pickups.push({ type: 'heart', x: e.x, y: e.y, vx: 0, vy: 0, val: 14, r: 9, life: 20 });
    }
    /* 보물상자 */
    if (e.elite || e.boss) {
      G.pickups.push({ type: 'chest', x: e.x, y: e.y, vx: 0, vy: 0, val: 1, r: 15, life: 999 });
    }

    addParticles(e.x, e.y, e.boss ? 46 : (e.elite ? 22 : 7), e.color, e.boss ? 320 : 170, e.boss ? 5 : 3, e.boss ? 0.9 : 0.5);
    Audio.die();

    if (e.boss) {
      G.boss = null;
      G.bossKilled++;
      shake(12);
      Audio.bossDie();
      banner(e.id === 'shadowlord' ? '최종 보스 처치!' : (e.id === 'chronos' ? '무한 보스 처치! 시간의 파편 획득' : e.name + ' 처치!'));
      /* 보스 처치 보상 */
      for (var g = 0; g < 16; g++) {
        var ga = Math.random() * TAU, gd = rand(0, 90);
        G.gems.push({ x: e.x + Math.cos(ga) * gd, y: e.y + Math.sin(ga) * gd, vx: 0, vy: 0, val: 8, r: 7, life: 40 });
      }
      addBeacon('reward', e.x, e.y);
      if (e.id === 'shadowlord') G.victory = true;
      /* 🤝 협동 모험: 보스를 쓰러뜨리면 즉시 협동 클리어! */
      if (G.duel && G.duel.active && G.duel === duelState && G.duel.mode === 'coop' && G.duel.phase === 'play') {
        finishCoop(true, '보스 처치 · 협동 클리어!');
        return;
      }
    }
    if (e.goblin) {
      for (var gg = 0; gg < 9; gg++) {
        var ga2 = Math.random() * TAU, gd2 = rand(4, 40);
        G.pickups.push({
          type: 'gold', x: e.x + Math.cos(ga2) * gd2, y: e.y + Math.sin(ga2) * gd2,
          vx: Math.cos(ga2) * rand(40, 130), vy: Math.sin(ga2) * rand(40, 130),
          val: Math.round(rand(10, 18) * (1 + metaBonus().gold)), r: 7, life: 30
        });
      }
      toast('황금 고블린 처치! 골드 획득');
    }
    if (e.elite) { G.killsSinceChest = 0; }
  }

  function onPlayerDeath() {
    if (G.over) return;
    G.over = true;
    shake(14);
    addParticles(G.player.x, G.player.y, 40, '#ff5f6d', 260, 4, 0.9);
    Audio.bossDie();
    if (G.duel && G.duel.active) {
      if (G.duel.mode === 'coop') {
        /* 협동: 한 명이 쓰러지면 다운 — 12초 안에 팀원이 문제를 맞히면 부활, 아니면 팀 패배 */
        coopPlayerDowned();
        return;
      }
      /* 1:1 대전: 내 HP가 0이 되면 즉시 KO 패배 */
      duelSyncMine();
      finishDuel(G.duel.opp.id, '체력 0 · KO 패배');
      return;
    }
    setTimeout(function () { endRun(G.victory); }, 700);
  }

  /* ---------------------------------------------------------------- 무기 동작 */
  function segmentEnemies(x1, y1, x2, y2, width) {
    var out = [], dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy || 1;
    for (var i = 0; i < G.enemies.length; i++) {
      var e = G.enemies[i];
      if (e.dead) continue;
      var t = ((e.x - x1) * dx + (e.y - y1) * dy) / len2;
      t = clamp(t, 0, 1);
      var px = x1 + dx * t, py = y1 + dy * t;
      var rr = e.r + (width || 8);
      if (dist2(px, py, e.x, e.y) <= rr * rr) out.push(e);
    }
    return out;
  }

  function shieldOrbHit(x, y, r) {
    var p = G.player;
    if (!p) return null;
    for (var i = 0; i < p.weapons.length; i++) {
      var w = p.weapons[i];
      if (w.id !== 'shield') continue;
      var def = WEAPONS.shield;
      var st = def.stats(w.lv, w.awk);
      var need = (r || 6) + 15;
      for (var b = 0; b < st.count; b++) {
        var a = w.angle + (b * TAU) / st.count;
        var sx = p.x + Math.cos(a) * st.radius;
        var sy = p.y + Math.sin(a) * st.radius;
        if (dist2(sx, sy, x, y) < need * need) return { color: def.color, reflect: !!st.reflect };
      }
    }
    return null;
  }

  function fireWeapon(w) {
    var p = G.player;
    var def = WEAPONS[w.id];
    var st = def.stats(w.lv, w.awk);
    var i, e, ang, list;

    switch (w.id) {
      case 'greatsword': {
        var target = nearestEnemy(p.x, p.y, 260);
        ang = target ? angTo(p.x, p.y, target.x, target.y) : Math.atan2(p.facing.y, p.facing.x);
        p.facing.x = Math.cos(ang); p.facing.y = Math.sin(ang);
        addEffect({
          type: 'slash', x: p.x, y: p.y, ang: ang, arc: st.arc, r: st.radius,
          life: 0.2, maxLife: 0.2, color: def.color, awk: w.awk
        });
        list = enemiesInRadius(p.x, p.y, st.radius);
        for (i = 0; i < list.length; i++) {
          e = list[i];
          var d = dist(p.x, p.y, e.x, e.y);
          var ea = angTo(p.x, p.y, e.x, e.y);
          if (d < st.radius + e.r && (st.arc >= TAU - 0.01 || angDiff(ea, ang) < st.arc / 2)) {
            var cr = rollCrit(st.crit);
            damageEnemy(e, st.dmg * p.s.atkMul * (1 + w.dmgBonus) * cr.mult, cr.crit, { knock: st.knock });
          }
        }
        Audio.slash();
        shake(w.awk ? 3.2 : 1.6);
        break;
      }

      case 'missile': {
        for (i = 0; i < st.count; i++) {
          e = i === 0 ? nearestEnemy(p.x, p.y, 900) : nearestEnemy(p.x, p.y, 900);
          ang = e ? angTo(p.x, p.y, e.x, e.y) : Math.random() * TAU;
          ang += rand(-0.12, 0.12);
          G.projectiles.push({
            x: p.x, y: p.y,
            vx: Math.cos(ang) * st.speed * 0.6, vy: Math.sin(ang) * st.speed * 0.6,
            r: w.awk ? 10 : 6, dmg: st.dmg * p.s.atkMul * (1 + w.dmgBonus),
            pierce: w.awk ? 1 : 0, life: 2.4, homing: st.homing,
            target: e, kind: w.awk ? 'meteor' : 'missile', color: def.color,
            splash: st.splash, critBonus: st.crit, maxSpeed: st.speed, hit: []
          });
        }
        Audio.weaponFire('missile');
        break;
      }

      case 'arrow': {
        var tgt = nearestEnemy(p.x, p.y, 900);
        ang = tgt ? angTo(p.x, p.y, tgt.x, tgt.y) : Math.atan2(p.facing.y, p.facing.x);
        for (i = 0; i < st.count; i++) {
          var a2 = ang + (i - (st.count - 1) / 2) * 0.1;
          G.projectiles.push({
            x: p.x, y: p.y, vx: Math.cos(a2) * st.speed, vy: Math.sin(a2) * st.speed,
            r: 5, dmg: st.dmg * p.s.atkMul * (1 + w.dmgBonus),
            pierce: st.pierce, life: 1.5, kind: 'arrow', color: def.color,
            critBonus: st.crit, hit: [], ang: a2
          });
        }
        Audio.weaponFire('arrow');
        break;
      }

      case 'dagger': {
        var dt2 = nearestEnemy(p.x, p.y, st.range + 80);
        ang = dt2 ? angTo(p.x, p.y, dt2.x, dt2.y) : Math.atan2(p.facing.y, p.facing.x);
        for (i = 0; i < st.count; i++) {
          var a3 = ang + rand(-st.spread, st.spread) * 0.5;
          G.projectiles.push({
            x: p.x, y: p.y, vx: Math.cos(a3) * 540, vy: Math.sin(a3) * 540,
            r: 4, dmg: st.dmg * p.s.atkMul * (1 + w.dmgBonus),
            pierce: st.pierce, life: st.range / 540, kind: 'dagger', color: def.color,
            critBonus: st.crit, hit: [], poison: st.poison, ang: a3
          });
        }
        Audio.weaponFire('dagger');
        break;
      }

      case 'lightning': {
        var start = nearestEnemy(p.x, p.y, st.range + 120);
        if (!start) break;
        var pts = [{ x: p.x, y: p.y - 10 }];
        var cur = start;
        var dmg = st.dmg * p.s.atkMul * (1 + w.dmgBonus);
        var hitList = [];
        for (i = 0; i < st.chains && cur; i++) {
          pts.push({ x: cur.x, y: cur.y });
          hitList.push(cur);
          var cr2 = rollCrit(st.crit);
          damageEnemy(cur, dmg * cr2.mult, cr2.crit, { color: def.color });
          dmg *= 0.86;
          var nxt = null, nd = 240 * 240;
          for (var j = 0; j < G.enemies.length; j++) {
            var en = G.enemies[j];
            if (en.dead || hitList.indexOf(en) >= 0) continue;
            var d2 = dist2(cur.x, cur.y, en.x, en.y);
            if (d2 < nd) { nd = d2; nxt = en; }
          }
          cur = nxt;
        }
        addEffect({ type: 'chain', pts: pts, life: 0.18, maxLife: 0.18, color: def.color });
        Audio.weaponFire('lightning');
        shake(1.6);
        break;
      }

      case 'flame': {
        var ft = nearestEnemy(p.x, p.y, 420);
        var fx = ft ? ft.x : p.x + rand(-60, 60);
        var fy = ft ? ft.y : p.y + rand(-60, 60);
        G.hazards.push({
          type: 'fire', x: fx, y: fy, r: st.radius,
          dmg: st.dmg * p.s.atkMul * (1 + w.dmgBonus), tick: st.tick, tickT: 0,
          life: st.duration, maxLife: st.duration, color: def.color, cds: {}
        });
        Audio.weaponFire('flame');
        break;
      }

      case 'frost': {
        var fr = nearestEnemy(p.x, p.y, 900);
        ang = fr ? angTo(p.x, p.y, fr.x, fr.y) : Math.atan2(p.facing.y, p.facing.x);
        for (i = 0; i < st.count; i++) {
          var a4 = ang + (i - (st.count - 1) / 2) * 0.24;
          G.projectiles.push({
            x: p.x, y: p.y, vx: Math.cos(a4) * st.speed, vy: Math.sin(a4) * st.speed,
            r: 6, dmg: st.dmg * p.s.atkMul * (1 + w.dmgBonus),
            pierce: 1, life: 1.6, kind: 'frost', color: def.color,
            critBonus: st.crit, hit: [], slow: st.slow, slowDur: st.slowDur, ang: a4
          });
        }
        Audio.weaponFire('frost');
        break;
      }

      case 'laser': {
        var lt = nearestEnemy(p.x, p.y, st.range + 160);
        var la = lt ? angTo(p.x, p.y, lt.x, lt.y) : Math.atan2(p.facing.y, p.facing.x);
        var beamDmg = st.dmg * p.s.atkMul * (1 + w.dmgBonus);
        for (i = 0; i < st.count; i++) {
          var off = (i - (st.count - 1) / 2) * 0.28;
          var ba = la + off;
          var ex = clamp(p.x + Math.cos(ba) * st.range, -ARENA, ARENA);
          var ey = clamp(p.y + Math.sin(ba) * st.range, -ARENA, ARENA);
          addEffect({ type: 'laser', x: p.x, y: p.y, x2: ex, y2: ey, width: st.width, life: 0.22, maxLife: 0.22, color: def.color });
          var hitL = segmentEnemies(p.x, p.y, ex, ey, st.width);
          for (var li = 0; li < hitL.length; li++) {
            var le = hitL[li];
            var lcr = rollCrit(st.crit);
            var ldmg = beamDmg * (i === 0 ? 1 : 0.7);
            damageEnemy(le, ldmg * lcr.mult, lcr.crit, { color: def.color, knock: 20, fromX: p.x, fromY: p.y });
            if (st.burn && !le.dead) {
              le.poison = Math.max(le.poison || 0, beamDmg * 0.12);
              le.poisonT = Math.max(le.poisonT || 0, 2.4);
              G.hazards.push({
                type: 'fire', x: le.x, y: le.y, r: 34, dmg: beamDmg * 0.18, tick: 0.45, tickT: 0,
                life: 1.2, maxLife: 1.2, color: '#ff8ad8', cds: {}
              });
            }
          }
        }
        Audio.weaponFire('laser');
        shake(w.awk ? 3 : 1.8);
        break;
      }
    }
  }

  function updateWeapons(dt) {
    var p = G.player;
    for (var i = 0; i < p.weapons.length; i++) {
      var w = p.weapons[i];
      var def = WEAPONS[w.id];
      var st = def.stats(w.lv, w.awk);

      if (w.id === 'shield') {
        w.angle += st.spin * dt * (0.7 + p.s.atkSpeed * 0.3);
        w.timer -= dt;
        if (w.timer <= 0) {
          w.timer = 0.08;
          for (var sb = 0; sb < st.count; sb++) {
            var sa = w.angle + (sb * TAU) / st.count;
            var sx = p.x + Math.cos(sa) * st.radius;
            var sy = p.y + Math.sin(sa) * st.radius;
            for (var sj = 0; sj < G.enemies.length; sj++) {
              var se = G.enemies[sj];
              if (se.dead) continue;
              var sr = se.r + 16;
              if (dist2(sx, sy, se.x, se.y) < sr * sr) {
                if (!se.cds) se.cds = {};
                if (se.cds['shield' + i] && se.cds['shield' + i] > 0) continue;
                se.cds['shield' + i] = st.hitCd;
                var scr = rollCrit(st.crit);
                damageEnemy(se, st.dmg * p.s.atkMul * (1 + w.dmgBonus) * scr.mult, scr.crit,
                  { color: def.color, knock: st.knock, fromX: p.x, fromY: p.y });
                Audio.shieldHit();
              }
            }
          }
        }
        continue;
      }

      if (w.id === 'scythe') {
        w.angle += st.spin * dt * (0.6 + p.s.atkSpeed * 0.4);
        w.timer -= dt;
        if (w.timer > 0) continue;
        w.timer = 0.1;
        for (var b = 0; b < st.count; b++) {
          var a = w.angle + (b * TAU) / st.count;
          var bx = p.x + Math.cos(a) * st.radius;
          var by = p.y + Math.sin(a) * st.radius;
          for (var j = 0; j < G.enemies.length; j++) {
            var e = G.enemies[j];
            if (e.dead) continue;
            if (dist2(bx, by, e.x, e.y) < (e.r + 17) * (e.r + 17)) {
              if (!e.cds) e.cds = {};
              if (e.cds['scythe' + i] && e.cds['scythe' + i] > 0) continue;
              e.cds['scythe' + i] = st.hitCd;
              var cr = rollCrit(st.crit);
              damageEnemy(e, st.dmg * p.s.atkMul * (1 + w.dmgBonus) * cr.mult, cr.crit, { color: def.color, knock: 40 });
            }
          }
        }
        continue;
      }

      if (w.id === 'aura') {
        w.timer -= dt;
        if (w.timer <= 0) {
          w.timer = st.tick;
          var near = enemiesInRadius(p.x, p.y, st.radius);
          for (var k = 0; k < near.length; k++) {
            var en2 = near[k];
            var cr3 = rollCrit(st.crit);
            damageEnemy(en2, st.dmg * p.s.atkMul * (1 + w.dmgBonus) * cr3.mult, cr3.crit, { color: def.color });
            Audio.weaponFire('aura');
          }
        }
        if (w.awk) {
          w.beamT -= dt;
          if (w.beamT <= 0) {
            w.beamT = 1.1;
            var bt = nearestEnemy(p.x, p.y, 620);
            if (bt) {
              var cr4 = rollCrit(st.crit);
              damageEnemy(bt, st.dmg * 1.4 * p.s.atkMul * (1 + w.dmgBonus) * cr4.mult, cr4.crit, { color: '#fff3c4' });
              addEffect({
                type: 'beam', x: p.x, y: p.y, x2: bt.x, y2: bt.y,
                life: 0.22, maxLife: 0.22, color: '#ffe9a8'
              });
            }
          }
        }
        continue;
      }

      w.timer -= dt * p.s.atkSpeed;
      if (w.timer <= 0) {
        w.timer = Math.max(0.08, st.cd);
        fireWeapon(w);
      }

      if (w.id === 'flame' && w.awk) {
        w.trailT -= dt;
        if (w.trailT <= 0) {
          w.trailT = 0.42;
          G.hazards.push({
            type: 'fire', x: p.x, y: p.y + 8, r: st.radius * 0.72,
            dmg: st.dmg * 0.75 * p.s.atkMul * (1 + w.dmgBonus), tick: st.tick, tickT: 0,
            life: 2.4, maxLife: 2.4, color: '#ff7a2a', cds: {}
          });
        }
      }
    }
  }

  /* ---------------------------------------------------------------- 투사체 */
  function updateProjectiles(dt) {
    var p = G.player;
    for (var i = G.projectiles.length - 1; i >= 0; i--) {
      var pr = G.projectiles[i];
      pr.life -= dt;
      if (pr.life <= 0) { G.projectiles.splice(i, 1); continue; }

      if (pr.homing && pr.target && !pr.target.dead) {
        var desired = angTo(pr.x, pr.y, pr.target.x, pr.target.y);
        var cur = Math.atan2(pr.vy, pr.vx);
        var diff = desired - cur;
        while (diff > Math.PI) diff -= TAU;
        while (diff < -Math.PI) diff += TAU;
        cur += clamp(diff, -pr.homing * dt, pr.homing * dt);
        var sp = Math.min(pr.maxSpeed, Math.sqrt(pr.vx * pr.vx + pr.vy * pr.vy) + 700 * dt);
        pr.vx = Math.cos(cur) * sp;
        pr.vy = Math.sin(cur) * sp;
      }

      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      var hitSomething = false;
      for (var j = 0; j < G.enemies.length; j++) {
        var e = G.enemies[j];
        if (e.dead) continue;
        if (pr.hit.indexOf(e) >= 0) continue;
        var rr = e.r + pr.r;
        if (dist2(pr.x, pr.y, e.x, e.y) < rr * rr) {
          var cr = rollCrit(pr.critBonus);
          damageEnemy(e, pr.dmg * cr.mult, cr.crit, {
            color: pr.color, slow: pr.slow, slowDur: pr.slowDur,
            knock: pr.kind === 'dagger' ? 20 : 0,
            fromX: pr.x, fromY: pr.y
          });
          if (pr.poison) {
            e.poison = Math.max(e.poison || 0, pr.poison);
            e.poisonT = Math.max(e.poisonT || 0, 3);
          }
          pr.hit.push(e);
          hitSomething = true;
          addParticles(pr.x, pr.y, 4, pr.color, 110, 2, 0.3);

          if (pr.splash > 0) {
            var splash = enemiesInRadius(pr.x, pr.y, pr.splash);
            for (var s = 0; s < splash.length; s++) {
              if (splash[s] === e) continue;
              var cr2 = rollCrit(0.05);
              damageEnemy(splash[s], pr.dmg * 0.6 * cr2.mult, cr2.crit, { color: pr.color });
            }
            addEffect({ type: 'boom', x: pr.x, y: pr.y, r: pr.splash, life: 0.3, maxLife: 0.3, color: pr.color });
            addParticles(pr.x, pr.y, 16, pr.color, 210, 3.4, 0.5);
            shake(2.2);
            G.projectiles.splice(i, 1);
            break;
          }

          if (pr.pierce > 0) {
            pr.pierce--;
          } else {
            G.projectiles.splice(i, 1);
            break;
          }
        }
      }
      if (hitSomething && pr.kind === 'meteor') {
        /* 유성은 관통 후에도 폭발 */
        addEffect({ type: 'boom', x: pr.x, y: pr.y, r: pr.splash, life: 0.3, maxLife: 0.3, color: pr.color });
      }
    }
  }

  function updateEnemyProjectiles(dt) {
    var p = G.player;
    for (var i = G.eprojectiles.length - 1; i >= 0; i--) {
      var pr = G.eprojectiles[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      if (pr.life <= 0) { G.eprojectiles.splice(i, 1); continue; }
      if (!p) continue;
      var sh = shieldOrbHit(pr.x, pr.y, pr.r);
      if (sh) {
        addParticles(pr.x, pr.y, 8, sh.color, 140, 2.4);
        if (sh.reflect) {
          var re = nearestEnemy(pr.x, pr.y, 620);
          var rang = re ? angTo(pr.x, pr.y, re.x, re.y) : Math.atan2(pr.vy, pr.vx) + Math.PI;
          G.projectiles.push({
            x: pr.x, y: pr.y, vx: Math.cos(rang) * 560, vy: Math.sin(rang) * 560,
            r: 6, dmg: 30 * p.s.atkMul, pierce: 2, life: 1.4, kind: 'frost', color: sh.color,
            critBonus: 0.05, hit: [], ang: rang
          });
        }
        G.eprojectiles.splice(i, 1);
        continue;
      }
      var rr = p.r + pr.r;
      if (dist2(pr.x, pr.y, p.x, p.y) < rr * rr) {
        damagePlayer(pr.dmg);
        addParticles(pr.x, pr.y, 6, pr.color, 130, 2.4);
        G.eprojectiles.splice(i, 1);
      }
    }
  }
  /* ---------------------------------------------------------------- 적 */
  /* 🤝 협동 모험은 몬스터 체력·스폰 밀도·보스 체력이 1.4배 어렵습니다. */
  function coopMul() {
    return (G.duel && G.duel.active && G.duel === duelState && G.duel.mode === 'coop') ? 1.4 : 1;
  }
  function hpScale() {
    var m = G.t / 60;
    return (1 + m * 0.34 + Math.pow(G.t / 600, 2) * 1.9) * coopMul();
  }
  function dmgScale() {
    return 1 + (G.t / 60) * 0.17;
  }

  function spawnPos(minD, maxD) {
    var p = G.player;
    var a = Math.random() * TAU;
    var d = rand(minD, maxD);
    var x = p.x + Math.cos(a) * d;
    var y = p.y + Math.sin(a) * d;
    return { x: clamp(x, -ARENA + 24, ARENA - 24), y: clamp(y, -ARENA + 24, ARENA - 24) };
  }

  function spawnEdgePos(extra) {
    var hw = view.w / 2, hh = view.h / 2;
    var a = gr() * TAU;
    var c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    var d1 = c > 0.0001 ? hw / c : 1e9;
    var d2 = s > 0.0001 ? hh / s : 1e9;
    var d = Math.min(d1, d2) + (extra || 60) + gr() * 90;
    d = clamp(d, 320, 1500);
    return {
      x: clamp(G.player.x + Math.cos(a) * d, -ARENA + 24, ARENA - 24),
      y: clamp(G.player.y + Math.sin(a) * d, -ARENA + 24, ARENA - 24)
    };
  }

  function spawnEnemy(typeId, x, y, elite) {
    var base = ENEMIES[typeId];
    if (!base) return null;
    var hs = hpScale(), ds = dmgScale();
    var e = {
      type: typeId,
      name: base.name,
      x: x, y: y,
      r: base.r * (elite ? 1.35 : 1),
      hp: base.hp * hs * (elite ? 6.5 : 1),
      maxHp: base.hp * hs * (elite ? 6.5 : 1),
      dmg: base.dmg * ds * (elite ? 1.3 : 1),
      spd: base.spd * (elite ? 0.92 : 1) * (1 + G.t / 600 * 0.18),
      xp: base.xp * (elite ? 1 : 1),
      color: base.color,
      shape: base.shape,
      elite: !!elite,
      boss: false,
      dead: false,
      flash: 0,
      slow: 1, slowT: 0,
      kx: 0, ky: 0,
      spawnT: 0.3,
      cds: {},
      hitCd: 0,
      wob: Math.random() * TAU,
      poison: 0, poisonT: 0, poisonAcc: 0
    };
    G.enemies.push(e);
    return e;
  }

  function spawnBoss(id, opts) {
    var b = BOSSES[id];
    opts = opts || {};
    var scale = opts.scale || 1;
    var hp = Math.round(b.hp * scale);
    var e = {
      id: id,
      type: id,
      name: opts.rush ? b.name + ' (러시)' : b.name,
      x: G.player.x + (chance(0.5) ? 1 : -1) * 520,
      y: G.player.y + rand(-260, 260),
      r: b.r,
      hp: hp, maxHp: hp,
      dmg: b.dmg * (opts.dmgScale || 1),
      spd: b.spd,
      xp: b.xp,
      color: b.color,
      shape: b.shape,
      elite: false,
      boss: true,
      dead: false,
      flash: 0,
      slow: 1, slowT: 0,
      kx: 0, ky: 0,
      spawnT: 0.8,
      cds: {},
      hitCd: 0,
      atkT: 1.6,
      atkCd: b.atkCd,
      shield: true,
      quizDone: false,
      nextQuizAt: 0.985,
      shieldT: 0,
      quizPending: false,
      rush: !!opts.rush,
      endless: !!opts.endless,
      phase: 0,
      wob: 0,
      pattern: 0,
      dash: 0, dashAng: 0,
      poison: 0, poisonT: 0, poisonAcc: 0
    };
    e.x = clamp(e.x, -ARENA + 60, ARENA - 60);
    e.y = clamp(e.y, -ARENA + 60, ARENA - 60);
    G.enemies.push(e);
    G.boss = e;
    banner('⚠ ' + b.name + ' 등장 ⚠');
    Audio.bossWarn();
    shake(6);
    return e;
  }

  function triggerBossRush() {
    if (!G.player) return;
    Audio.waveSpecial('bossrush');
    if (!G.boss || G.boss.dead) {
      var pool = ['boneking', 'arithguard', 'abyssmage'];
      var bid = pick(pool);
      var scale = 0.7 + Math.max(0, (G.t - 150) / 420);
      banner('⚔ 보스 러시! ' + BOSSES[bid].name + ' 습격');
      toast('보스 러시 웨이브 — 시간이 지날수록 강해진 보스가 다시 몰려옵니다');
      spawnBoss(bid, { rush: true, scale: scale, dmgScale: 1 + Math.max(0, (G.t - 150) / 900) });
    } else {
      banner('⚔ 보스 러시! 정예 무리 습격');
      toast('보스가 살아 있는 동안 정예 무리가 몰려듭니다');
      for (var i = 0; i < 3; i++) spawnElite();
      spawnBatch(10 + Math.floor(G.t / 120));
    }
  }

  function triggerWaveSpecial() {
    if (G.wave % 5 === 0 && G.wave % 8 !== 0) {
      G.feverT = 30;
      G.waveMode = 'fever';
      banner('🔥 피버 웨이브! 골드·경험치 2배 (30초)');
      toast('피버 웨이브 — 30초 동안 골드와 경험치 2배');
      Audio.waveSpecial('fever');
      if (G.player) addEffect({ type: 'levelring', x: G.player.x, y: G.player.y, r: 180, life: 0.8, maxLife: 0.8, color: '#ffd166' });
      return;
    }
    if (G.wave % 8 === 0) {
      G.waveMode = 'bossrush';
      triggerBossRush();
      return;
    }
    G.waveMode = '';
    banner('웨이브 ' + G.wave);
  }

  function updateEnemies(dt) {
    var p = G.player;
    for (var i = G.enemies.length - 1; i >= 0; i--) {
      var e = G.enemies[i];
      if (e.dead) { G.enemies.splice(i, 1); continue; }

      if (e.flash > 0) e.flash -= dt;
      if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slow = 1; }
      if (e.spawnT > 0) { e.spawnT -= dt; continue; }
      if (e.hitCd > 0) e.hitCd -= dt;
      if (e.cds) {
        for (var k in e.cds) if (e.cds[k] > 0) e.cds[k] -= dt;
      }
      if (e.poisonT > 0) {
        e.poisonT -= dt;
        e.poisonAcc += dt;
        if (e.poisonAcc >= 0.5) {
          e.poisonAcc -= 0.5;
          e.hp -= e.poison * 0.5;
          addText(e.x + rand(-4, 4), e.y - e.r, Math.round(e.poison * 0.5), '#8ef07a', 9, false);
          if (e.hp <= 0) { killEnemy(e); continue; }
        }
      }

      e.wob += dt * 6;

      if (!p) continue;
      if (e.flees) {
        e.life -= dt;
        if (e.life <= 0) { e.dead = true; addParticles(e.x, e.y, 8, '#ffd166', 90, 2.2); continue; }
      }
      var ang = e.flees ? angTo(p.x, p.y, e.x, e.y) : angTo(e.x, e.y, p.x, p.y);
      var spd = e.spd * e.slow;
      var dx = Math.cos(ang) * spd * dt;
      var dy = Math.sin(ang) * spd * dt;

      if (e.kx || e.ky) {
        dx += e.kx * dt;
        dy += e.ky * dt;
        e.kx *= Math.pow(0.0016, dt);
        e.ky *= Math.pow(0.0016, dt);
        if (Math.abs(e.kx) < 2) e.kx = 0;
        if (Math.abs(e.ky) < 2) e.ky = 0;
      }

      e.x += dx;
      e.y += dy;

      /* 몸 겹침 완화 */
      var nx = G.enemies[(i + 1) % G.enemies.length];
      if (nx && nx !== e && !nx.dead && nx.spawnT <= 0) {
        var ddx = e.x - nx.x, ddy = e.y - nx.y;
        var dd = ddx * ddx + ddy * ddy;
        var minD = (e.r + nx.r) * 0.85;
        if (dd < minD * minD && dd > 0.01) {
          var l = Math.sqrt(dd);
          var push = (minD - l) * 0.5;
          e.x += (ddx / l) * push;
          e.y += (ddy / l) * push;
          nx.x -= (ddx / l) * push;
          nx.y -= (ddy / l) * push;
        }
      }

      e.x = clamp(e.x, -ARENA - 20, ARENA + 20);
      e.y = clamp(e.y, -ARENA - 20, ARENA + 20);

      if (e.boss) continue;

      if (e.flees) continue;
      var rr = e.r + p.r;
      if (dist2(e.x, e.y, p.x, p.y) < rr * rr && e.hitCd <= 0) {
        damagePlayer(e.dmg);
        e.hitCd = 0.7;
      }
    }
  }

  function bossShootRing(b, count, speed, dmg, offset) {
    for (var i = 0; i < count; i++) {
      var a = offset + (i / count) * TAU;
      G.eprojectiles.push({
        x: b.x, y: b.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        r: 7, dmg: dmg, life: 4, color: b.color
      });
    }
  }

  function bossSummon(b, typeId, n) {
    if (G.enemies.length > SPAWN_CAP + 20) return;
    for (var i = 0; i < n; i++) {
      var a = Math.random() * TAU, d = rand(60, 140);
      var e = spawnEnemy(typeId, b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, false);
      if (e) { e.spawnT = 0.5; addParticles(e.x, e.y, 8, b.color, 120, 2.6); }
    }
  }

  function updateBoss(dt) {
    var b = G.boss;
    if (!b || b.dead) return;
    var p = G.player;
    if (!p) return;

    if (b.spawnT > 0) { b.spawnT -= dt; return; }

    var ang = angTo(b.x, b.y, p.x, p.y);

    if (b.dash > 0) {
      b.dash -= dt;
      var ds = 620;
      b.x += Math.cos(b.dashAng) * ds * dt;
      b.y += Math.sin(b.dashAng) * ds * dt;
      addParticles(b.x, b.y, 2, b.color, 60, 3, 0.3);
    } else {
      var spd = b.spd * (1 + (G.t > 600 ? 0.2 : 0));
      b.x += Math.cos(ang) * spd * dt;
      b.y += Math.sin(ang) * spd * dt;
    }
    b.x = clamp(b.x, -ARENA + 30, ARENA - 30);
    b.y = clamp(b.y, -ARENA + 30, ARENA - 30);

    if (b.type === 'arithguard') {
      if (b.shieldT > 0) {
        b.shieldT -= dt;
        if (b.shieldT <= 0 && b.hp > 0) {
          b.shield = true;
          b.quizDone = false;
          b.nextQuizAt = Math.max(0.15, (b.hp / b.maxHp) - 0.18);
          banner('수학 방어막 재생성!');
          Audio.bossWarn();
          addParticles(b.x, b.y, 18, b.color, 180, 3);
        }
      }
      if (b.shield && !b.quizDone && !b.quizPending && b.hp < b.maxHp * (b.nextQuizAt || 0.985) && G.state === 'play') {
        b.quizDone = true;
        b.quizPending = true;
        openQuizForBoss(b);
        return;
      }
    } else if (b.shield && !b.quizDone && b.hp < b.maxHp * 0.999 && G.state === 'play') {
      b.quizDone = true;
      openQuizForBoss(b);
      return;
    }

    var rr = b.r + p.r;
    if (dist2(b.x, b.y, p.x, p.y) < rr * rr && b.hitCd <= 0) {
      damagePlayer(b.dmg);
      b.hitCd = 0.85;
    }

    b.atkT -= dt;
    if (b.atkT <= 0) {
      b.atkT = b.atkCd;
      b.pattern++;
      if (b.type === 'boneking') {
        if (b.pattern % 3 === 0) {
          bossSummon(b, 'skeleton', 4);
          addEffect({ type: 'boom', x: b.x, y: b.y, r: 90, life: 0.35, maxLife: 0.35, color: b.color });
        } else {
          bossShootRing(b, 10, 190, b.dmg * 0.55, ang);
          Audio.shoot();
        }
      } else if (b.type === 'abyssmage') {
        if (b.pattern % 3 === 0) {
          /* 순간이동 */
          var ta = Math.random() * TAU;
          addParticles(b.x, b.y, 16, b.color, 180, 3);
          b.x = clamp(p.x + Math.cos(ta) * 300, -ARENA + 60, ARENA - 60);
          b.y = clamp(p.y + Math.sin(ta) * 300, -ARENA + 60, ARENA - 60);
          addParticles(b.x, b.y, 16, b.color, 180, 3);
          bossSummon(b, 'wraith', 3);
        } else {
          for (var s = 0; s < 3; s++) {
            bossShootRing(b, 8, 165 + s * 30, b.dmg * 0.5, ang + s * 0.4);
          }
          Audio.shoot();
        }
      } else if (b.type === 'arithguard') {
        /* 수학 방어막 보스: 연산 구체를 흘리고, 순간이동하며 소환한다 */
        if (b.pattern % 3 === 0) {
          bossSummon(b, 'wraith', 2);
          bossSummon(b, 'golem', 1);
        } else if (b.pattern % 3 === 1) {
          bossShootRing(b, 12, 190, b.dmg * 0.5, ang + b.pattern * 0.13);
          bossShootRing(b, 12, 140, b.dmg * 0.4, ang + 0.26 + b.pattern * 0.13);
          Audio.shoot();
        } else {
          var taa = Math.random() * TAU;
          addParticles(b.x, b.y, 14, b.color, 180, 3);
          b.x = clamp(p.x + Math.cos(taa) * 280, -ARENA + 60, ARENA - 60);
          b.y = clamp(p.y + Math.sin(taa) * 280, -ARENA + 60, ARENA - 60);
          addParticles(b.x, b.y, 14, b.color, 180, 3);
          bossShootRing(b, 8, 230, b.dmg * 0.45, ang);
        }
      } else if (b.type === 'chronos') {
        /* 무한 생존 보스: 빠른 돌진과 탄막 */
        if (b.pattern % 4 === 0) {
          b.dash = 0.3;
          b.dashAng = ang;
          shake(4);
        } else if (b.pattern % 4 === 2) {
          bossSummon(b, 'wraithlord', 2);
          bossSummon(b, 'imp', 5);
        } else {
          bossShootRing(b, 18, 215, b.dmg * 0.5, ang + b.pattern * 0.17);
          bossShootRing(b, 18, 145, b.dmg * 0.4, ang + b.pattern * 0.17 + 0.18);
          Audio.shoot();
        }
      } else {
        /* 그림자 군주 */
        if (b.pattern % 4 === 0) {
          b.dash = 0.35;
          b.dashAng = ang;
          shake(4);
        } else if (b.pattern % 4 === 2) {
          bossSummon(b, 'wraithlord', 2);
          bossSummon(b, 'imp', 6);
        } else {
          bossShootRing(b, 16, 210, b.dmg * 0.5, ang + b.pattern * 0.2);
          bossShootRing(b, 16, 140, b.dmg * 0.4, ang + b.pattern * 0.2 + 0.2);
          Audio.shoot();
        }
      }
    }
  }

  /* ---------------------------------------------------------------- 스폰 */
  /* 실제 게임 대전·협동은 같은 시드의 몬스터 진행을 위해 전용 난수열을 사용합니다. */
  var duelRngState = 1;
  function duelSeedReset(seed) {
    duelRngState = (((seed >>> 0) ^ 0x9e3779b9) >>> 0) || 1;
  }
  function duelRng() {
    duelRngState = (Math.imul(duelRngState, 1664525) + 1013904223) >>> 0;
    return duelRngState / 4294967296;
  }
  function gr() { return (G.duel && G.duel.active) ? duelRng() : Math.random(); }

  function spawnBatch(n) {
    for (var i = 0; i < n; i++) {
      if (G.enemies.length >= SPAWN_CAP) return;
      var pos = spawnEdgePos(50);
      spawnEnemy(pickType(), pos.x, pos.y, false);
    }
  }

  function pickType() {
    var pool = ['slime', 'slime', 'bat'];
    if (G.t > 22) { pool.push('skeleton', 'skeleton'); }
    if (G.t > 55) { pool.push('ghoul', 'wraith'); }
    if (G.t > 100) { pool.push('imp', 'brute'); }
    if (G.t > 170) { pool.push('wraithlord', 'golem', 'brute'); }
    return pool[Math.floor(gr() * pool.length) % pool.length];
  }

  function spawnElite() {
    if (G.enemies.length >= SPAWN_CAP) return;
    var pos = spawnEdgePos(130);
    var types = ['ghoul', 'brute', 'wraith', 'skeleton'];
    if (G.t > 150) types.push('golem', 'wraithlord');
    var e = spawnEnemy(types[Math.floor(gr() * types.length) % types.length], pos.x, pos.y, true);
    if (e) {
      addParticles(e.x, e.y, 18, '#ffd166', 170, 3.4);
    }
    toast('정예 몬스터 출현! 처치하면 보물상자');
  }

  function updateSpawning(dt) {
    G.spawnAcc += dt;
    var cm = coopMul();
    var interval = Math.max(0.15, 0.62 - G.t * 0.0018) / cm;
    var batch = 1 + Math.floor(G.t / 110);
    while (G.spawnAcc >= interval) {
      G.spawnAcc -= interval;
      if (G.enemies.length < SPAWN_CAP) spawnBatch(batch);
    }

    if (G.t >= G.nextWave) {
      G.nextWave += 30;
      G.wave++;
      triggerWaveSpecial();
      spawnBatch(Math.round((6 + Math.floor(G.t / 90)) * cm));
    }

    if (G.t >= G.nextElite) {
      G.nextElite = G.t + Math.max(28, 45 - G.t * 0.02) / (cm > 1 ? 1.25 : 1);
      spawnElite();
    }

    if (G.t >= G.nextEvent) {
      G.nextEvent = G.t + rand(34, 52);
      spawnFieldEvent();
    }

    /* 보스 */
    while (G.nextBossIdx < G.bossPlan.length && G.t >= G.bossPlan[G.nextBossIdx].t) {
      if (G.boss && !G.boss.dead) break;
      var bp = G.bossPlan[G.nextBossIdx];
      spawnBoss(bp.id, { scale: (bp.scale || 1) * cm, dmgScale: bp.dmgScale || 1 });
      G.nextBossIdx++;
      break;
    }

    /* 무한 생존(10분 이후) 스케일링 보스 */
    if (!(G.duel && G.duel.active) && G.t >= G.duration && G.nextEndlessBoss > 0 && G.t >= G.nextEndlessBoss) {
      if (!G.boss || G.boss.dead) {
        G.endlessBossCount++;
        G.nextEndlessBoss = G.t + Math.max(70, 130 - G.endlessBossCount * 8);
        var escale = 1 + G.endlessBossCount * 0.85 + Math.max(0, G.t - G.duration) / 60 * 0.25;
        var eid = (G.endlessBossCount % 2 === 1) ? 'chronos' : pick(['shadowlord', 'abyssmage', 'arithguard']);
        spawnBoss(eid, { scale: escale, dmgScale: 1 + G.endlessBossCount * 0.12, endless: true });
        banner('♾ 무한 생존 보스 강화 ' + G.endlessBossCount + '단계!');
      } else {
        G.nextEndlessBoss = G.t + 8;
      }
    }
  }

  /* ---------------------------------------------------------------- 필드 이벤트 */
  function spawnFieldEvent() {
    var roll = gr();
    var pos = spawnEdgePos(180);
    if (roll < 0.4) addBeacon('bless', pos.x, pos.y);
    else if (roll < 0.66) addBeacon('gamble', pos.x, pos.y);
    else if (roll < 0.86) addBeacon('rush', pos.x, pos.y);
    else spawnGoblin();
  }

  function hasJong(word) {
    var c = word.charCodeAt(word.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return true;
    return (c - 0xAC00) % 28 !== 0;
  }

  function addBeacon(type, x, y) {
    var conf = {
      bless: { icon: '🕯️', label: '축복의 제단', color: '#ffd166' },
      gamble: { icon: '🎲', label: '도박의 제단', color: '#b06bff' },
      rush: { icon: '⚔️', label: '웨이브 러시', color: '#ff7a7a' },
      reward: { icon: '🎁', label: '보스 보상', color: '#7ff0a6' }
    }[type] || { icon: '❔', label: '제단', color: '#fff' };
    G.beacons.push({
      type: type, x: clamp(x, -ARENA + 60, ARENA - 60), y: clamp(y, -ARENA + 60, ARENA - 60),
      r: 26, icon: conf.icon, label: conf.label, color: conf.color,
      life: type === 'reward' ? 999 : 40, pulse: 0, used: false
    });
    if (type !== 'reward') toast(conf.icon + ' ' + conf.label + (hasJong(conf.label) ? '이' : '가') + ' 나타났습니다');
  }

  function spawnGoblin() {
    var pos = spawnEdgePos(200);
    var e = spawnEnemy('imp', pos.x, pos.y, false);
    if (!e) return;
    e.goblin = true;
    e.name = '황금 고블린';
    e.color = '#ffd166';
    e.hp = 60 * hpScale();
    e.maxHp = e.hp;
    e.spd = 148;
    e.r = 13;
    e.xp = 12;
    e.flees = true;
    e.life = 18;
    toast('💰 황금 고블린! 잡으면 큰 골드');
  }

  function updateBeacons(dt) {
    var p = G.player;
    for (var i = G.beacons.length - 1; i >= 0; i--) {
      var b = G.beacons[i];
      b.life -= dt;
      b.pulse += dt * 3;
      if (b.life <= 0 || b.used) { G.beacons.splice(i, 1); continue; }
      if (!p) continue;
      if (dist2(b.x, b.y, p.x, p.y) < (b.r + p.r) * (b.r + p.r)) {
        openShrine(b);
      }
    }
  }

  /* ---------------------------------------------------------------- 픽업 */
  function gainXP(v) {
    var p = G.player;
    G.xp += v * p.s.xpBonus * (G.feverT > 0 ? 2 : 1);
    while (G.xp >= G.xpNext) {
      G.xp -= G.xpNext;
      G.level++;
      p.level = G.level;
      G.pendingLevel++;
      G.xpNext = Math.round(7 + Math.pow(G.level, 1.5) * 3.1);
      Audio.levelup();
      addEffect({ type: 'levelring', x: p.x, y: p.y, r: 120, life: 0.6, maxLife: 0.6, color: '#ffd166' });
      addParticles(p.x, p.y, 20, '#ffd166', 180, 3);
    }
  }

  function updatePickups(dt) {
    var p = G.player;
    if (!p) return;
    var pr = p.s.pickup;

    for (var i = G.gems.length - 1; i >= 0; i--) {
      var g = G.gems[i];
      g.life -= dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.vx *= Math.pow(0.02, dt);
      g.vy *= Math.pow(0.02, dt);
      if (g.life <= 0) { G.gems.splice(i, 1); continue; }
      var d = dist(g.x, g.y, p.x, p.y);
      if (d < pr) {
        var s = clamp(1 - d / pr, 0.1, 1);
        var sp = 220 + 420 * s;
        var ang = angTo(g.x, g.y, p.x, p.y);
        g.x += Math.cos(ang) * sp * dt;
        g.y += Math.sin(ang) * sp * dt;
      }
      if (d < p.r + 12) {
        gainXP(g.val);
        addParticles(g.x, g.y, 3, '#7fd0ff', 80, 1.8, 0.25);
        Audio.pickup();
        G.gems.splice(i, 1);
      }
    }

    for (var j = G.pickups.length - 1; j >= 0; j--) {
      var u = G.pickups[j];
      u.life -= dt;
      if (u.life <= 0) { G.pickups.splice(j, 1); continue; }
      u.x += (u.vx || 0) * dt;
      u.y += (u.vy || 0) * dt;
      if (u.vx) u.vx *= Math.pow(0.02, dt);
      if (u.vy) u.vy *= Math.pow(0.02, dt);

      var d2 = dist(u.x, u.y, p.x, p.y);
      if (u.type !== 'chest' && d2 < pr * 0.85) {
        var a2 = angTo(u.x, u.y, p.x, p.y);
        var sp2 = 260 + 380 * clamp(1 - d2 / pr, 0, 1);
        u.x += Math.cos(a2) * sp2 * dt;
        u.y += Math.sin(a2) * sp2 * dt;
      }

      var reach = u.type === 'chest' ? p.r + u.r : p.r + u.r + 4;
      if (d2 < reach) {
        if (u.type === 'gold') {
          var goldVal = Math.round(u.val * (G.feverT > 0 ? 2 : 1));
          G.gold += goldVal;
          addText(p.x, p.y - 30, '+' + goldVal + '◈', G.feverT > 0 ? '#ffe98a' : '#ffd166', 11, false);
          Audio.gold();
          G.pickups.splice(j, 1);
        } else if (u.type === 'heart') {
          healPlayer(u.val * (1 + p.s.regen * 0.1));
          Audio.pickup();
          G.pickups.splice(j, 1);
        } else if (u.type === 'chest') {
          openChest();
          G.pickups.splice(j, 1);
        }
      }
    }
  }

  /* ---------------------------------------------------------------- 장판 / 효과 */
  function updateHazards(dt) {
    for (var i = G.hazards.length - 1; i >= 0; i--) {
      var h = G.hazards[i];
      h.life -= dt;
      if (h.life <= 0) { G.hazards.splice(i, 1); continue; }
      h.tickT -= dt;
      if (h.tickT <= 0) {
        h.tickT = h.tick;
        var list = enemiesInRadius(h.x, h.y, h.r);
        for (var j = 0; j < list.length; j++) {
          var e = list[j];
          var cr = rollCrit(0.03);
          damageEnemy(e, h.dmg * cr.mult, cr.crit, { color: h.color });
        }
      }
    }
  }

  function updateEffects(dt) {
    for (var i = G.effects.length - 1; i >= 0; i--) {
      var e = G.effects[i];
      e.life -= dt;
      if (e.life <= 0) G.effects.splice(i, 1);
    }
    for (var j = G.particles.length - 1; j >= 0; j--) {
      var pt = G.particles[j];
      pt.life -= dt;
      if (pt.life <= 0) { G.particles.splice(j, 1); continue; }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(0.05, dt);
      pt.vy *= Math.pow(0.05, dt);
    }
    for (var k = G.texts.length - 1; k >= 0; k--) {
      var tx = G.texts[k];
      tx.life -= dt;
      tx.y += tx.vy * dt;
      tx.vy *= Math.pow(0.2, dt);
      if (tx.life <= 0) G.texts.splice(k, 1);
    }
    if (G.comboT > 0) {
      G.comboT -= dt;
      if (G.comboT <= 0) G.combo = 0;
    }
  }

  /* ---------------------------------------------------------------- 카메라 */
  function updateCamera(dt) {
    var p = G.player;
    if (!p) return;
    var targetX = p.x, targetY = p.y;
    /* 이동 방향 살짝 앞을 본다 */
    var lead = 26;
    var mi = moveInput();
    targetX += mi.x * lead;
    targetY += mi.y * lead;

    G.cam.x = lerp(G.cam.x, targetX, clamp(dt * 7, 0, 1));
    G.cam.y = lerp(G.cam.y, targetY, clamp(dt * 7, 0, 1));

    var halfW = view.w / 2, halfH = view.h / 2;
    if (ARENA * 2 > view.w) G.cam.x = clamp(G.cam.x, -ARENA + halfW, ARENA - halfW);
    else G.cam.x = 0;
    if (ARENA * 2 > view.h) G.cam.y = clamp(G.cam.y, -ARENA + halfH, ARENA - halfH);
    else G.cam.y = 0;

    if (G.cam.shake > 0) {
      G.cam.shake = Math.max(0, G.cam.shake - dt * 26);
      G.cam.ox = rand(-1, 1) * G.cam.shake;
      G.cam.oy = rand(-1, 1) * G.cam.shake;
    } else {
      G.cam.ox = 0; G.cam.oy = 0;
    }
  }

  /* ---------------------------------------------------------------- 그리기 */
  function drawGrid(camX, camY) {
    ctx.fillStyle = '#07070e';
    ctx.fillRect(0, 0, view.w, view.h);

    var step = 96;
    var x0 = Math.floor((camX - view.w / 2) / step) * step;
    var y0 = Math.floor((camY - view.h / 2) / step) * step;
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(120, 130, 200, 0.07)';
    ctx.beginPath();
    for (var x = x0; x < camX + view.w / 2 + step; x += step) {
      ctx.moveTo(x, camY - view.h / 2 - step);
      ctx.lineTo(x, camY + view.h / 2 + step);
    }
    for (var y = y0; y < camY + view.h / 2 + step; y += step) {
      ctx.moveTo(camX - view.w / 2 - step, y);
      ctx.lineTo(camX + view.w / 2 + step, y);
    }
    ctx.stroke();
  }

  /* 경기장 바닥 · 룬 원 · 경계 (세계 좌표계 안에서 호출) */
  var arenaGrad = null;

  /* 던전 지형지물 — 고정 시드로 배치해 이동감을 준다 */
  var PROPS = (function () {
    var out = [];
    var seed = 20251214;
    function rr() { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }
    for (var i = 0; i < 130; i++) {
      var x = (rr() * 2 - 1) * (ARENA - 90);
      var y = (rr() * 2 - 1) * (ARENA - 90);
      if (x * x + y * y < 300 * 300) continue;
      var t = rr();
      out.push({
        x: x, y: y, s: 0.7 + rr() * 0.9, rot: rr() * TAU,
        type: t < 0.3 ? 'pillar' : (t < 0.6 ? 'rune' : (t < 0.82 ? 'crystal' : 'crack'))
      });
    }
    return out;
  })();

  function drawProps(camX, camY) {
    var m = 140;
    for (var i = 0; i < PROPS.length; i++) {
      var p = PROPS[i];
      if (Math.abs(p.x - camX) > view.w / 2 + m || Math.abs(p.y - camY) > view.h / 2 + m) continue;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(p.s, p.s);
      if (p.type === 'pillar') {
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.beginPath();
        ctx.ellipse(0, 10, 26, 10, 0, 0, TAU);
        ctx.fill();
        /* 밑받침 */
        ctx.fillStyle = '#171827';
        ctx.strokeStyle = 'rgba(120,130,180,0.22)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.rect(-20, 0, 40, 10);
        ctx.fill();
        ctx.stroke();
        /* 기둥 몸통 */
        ctx.fillStyle = '#1e1f31';
        ctx.strokeStyle = 'rgba(130,140,190,0.28)';
        ctx.beginPath();
        ctx.rect(-12, -44, 24, 46);
        ctx.fill();
        ctx.stroke();
        /* 부러진 윗면 */
        ctx.fillStyle = '#2a2c44';
        ctx.beginPath();
        ctx.moveTo(-12, -44);
        ctx.lineTo(-4, -52);
        ctx.lineTo(9, -47);
        ctx.lineTo(12, -44);
        ctx.closePath();
        ctx.fill();
        /* 룬 새김 */
        ctx.strokeStyle = 'rgba(232,194,104,0.22)';
        ctx.beginPath();
        ctx.moveTo(0, -34);
        ctx.lineTo(0, -22);
        ctx.moveTo(-6, -28);
        ctx.lineTo(6, -28);
        ctx.stroke();
      } else if (p.type === 'rune') {
        ctx.strokeStyle = 'rgba(139,123,255,0.2)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([4, 9]);
        ctx.beginPath();
        ctx.arc(0, 0, 24, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(-11, 0);
        ctx.lineTo(0, -13);
        ctx.lineTo(11, 0);
        ctx.lineTo(0, 13);
        ctx.closePath();
        ctx.stroke();
      } else if (p.type === 'crystal') {
        ctx.fillStyle = 'rgba(127,208,255,0.42)';
        ctx.shadowColor = '#7fd0ff';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(0, -18);
        ctx.lineTo(8, 0);
        ctx.lineTo(0, 12);
        ctx.lineTo(-8, 0);
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.055)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-20, -8);
        ctx.lineTo(-4, 2);
        ctx.lineTo(10, -4);
        ctx.lineTo(22, 8);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawArena(t) {
    var r = 26;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-ARENA + r, -ARENA);
    ctx.lineTo(ARENA - r, -ARENA);
    ctx.quadraticCurveTo(ARENA, -ARENA, ARENA, -ARENA + r);
    ctx.lineTo(ARENA, ARENA - r);
    ctx.quadraticCurveTo(ARENA, ARENA, ARENA - r, ARENA);
    ctx.lineTo(-ARENA + r, ARENA);
    ctx.quadraticCurveTo(-ARENA, ARENA, -ARENA, ARENA - r);
    ctx.lineTo(-ARENA, -ARENA + r);
    ctx.quadraticCurveTo(-ARENA, -ARENA, -ARENA + r, -ARENA);
    ctx.closePath();

    if (!arenaGrad) {
      arenaGrad = ctx.createRadialGradient(0, 0, 200, 0, 0, ARENA * 1.5);
      arenaGrad.addColorStop(0, 'rgba(28, 26, 52, 0.55)');
      arenaGrad.addColorStop(0.7, 'rgba(18, 17, 34, 0.5)');
      arenaGrad.addColorStop(1, 'rgba(10, 10, 18, 0.62)');
    }
    ctx.fillStyle = arenaGrad;
    ctx.fill();

    /* 룬 원 */
    ctx.strokeStyle = 'rgba(140, 120, 255, 0.10)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 420, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 820, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([10, 22]);
    ctx.strokeStyle = 'rgba(232, 194, 104, 0.10)';
    ctx.beginPath();
    ctx.arc(0, 0, 620, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);

    /* 중앙 문양 */
    ctx.save();
    ctx.rotate(t * 0.08);
    ctx.strokeStyle = 'rgba(232, 194, 104, 0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (var s = 0; s < 6; s++) {
      var a = (s / 6) * TAU;
      ctx.moveTo(Math.cos(a) * 120, Math.sin(a) * 120);
      ctx.lineTo(Math.cos(a) * 240, Math.sin(a) * 240);
    }
    ctx.stroke();
    ctx.restore();
    ctx.restore();

    /* 경계 */
    ctx.save();
    ctx.strokeStyle = 'rgba(232, 194, 104, 0.45)';
    ctx.lineWidth = 3;
    ctx.shadowColor = 'rgba(232, 194, 104, 0.5)';
    ctx.shadowBlur = 22;
    ctx.beginPath();
    ctx.moveTo(-ARENA + r, -ARENA);
    ctx.lineTo(ARENA - r, -ARENA);
    ctx.quadraticCurveTo(ARENA, -ARENA, ARENA, -ARENA + r);
    ctx.lineTo(ARENA, ARENA - r);
    ctx.quadraticCurveTo(ARENA, ARENA, ARENA - r, ARENA);
    ctx.lineTo(-ARENA + r, ARENA);
    ctx.quadraticCurveTo(-ARENA, ARENA, -ARENA, ARENA - r);
    ctx.lineTo(-ARENA, -ARENA + r);
    ctx.quadraticCurveTo(-ARENA, -ARENA, -ARENA + r, -ARENA);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  function drawShape(e, t) {
    var r = e.r;
    ctx.save();
    ctx.translate(e.x, e.y);

    /* 그림자 */
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.75, r * 0.85, r * 0.38, 0, 0, TAU);
    ctx.fill();

    if (e.elite) {
      ctx.strokeStyle = 'rgba(255, 209, 102, ' + (0.4 + Math.sin(t * 4) * 0.2) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r + 6, 0, TAU);
      ctx.stroke();
    }
    if (e.boss) {
      var g = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 2.1);
      g.addColorStop(0, 'rgba(255, 60, 100, 0.34)');
      g.addColorStop(1, 'rgba(255, 60, 100, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r * 2.1, 0, TAU);
      ctx.fill();
    }
    if (e.boss && e.shield) {
      ctx.save();
      ctx.strokeStyle = e.type === 'arithguard' ? 'rgba(98,208,255,0.9)' : 'rgba(255,209,102,0.5)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash(e.type === 'arithguard' ? [10, 6] : [4, 6]);
      ctx.lineDashOffset = -t * 30;
      ctx.beginPath();
      ctx.arc(0, 0, r + 12 + Math.sin(t * 3) * 2, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    var body = e.flash > 0 ? '#ffffff' : e.color;
    ctx.fillStyle = body;

    if (e.shape === 'bat') {
      var flap = Math.sin(t * 14 + e.wob) * 0.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-r * 1.6, -r * (0.9 + flap), -r * 2.1, r * 0.2);
      ctx.quadraticCurveTo(-r * 1.1, r * 0.1, 0, r * 0.5);
      ctx.quadraticCurveTo(r * 1.1, r * 0.1, r * 2.1, r * 0.2);
      ctx.quadraticCurveTo(r * 1.6, -r * (0.9 + flap), 0, 0);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ff5f6d';
      ctx.beginPath();
      ctx.arc(-r * 0.24, -r * 0.1, 1.7, 0, TAU);
      ctx.arc(r * 0.24, -r * 0.1, 1.7, 0, TAU);
      ctx.fill();
    } else if (e.shape === 'skull') {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
      ctx.fillRect(-r * 0.5, r * 0.5, r, r * 0.45);
      ctx.fillStyle = '#12121c';
      ctx.beginPath();
      ctx.arc(-r * 0.36, -r * 0.12, r * 0.28, 0, TAU);
      ctx.arc(r * 0.36, -r * 0.12, r * 0.28, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ff5f6d';
      ctx.beginPath();
      ctx.arc(-r * 0.36, -r * 0.12, r * 0.12, 0, TAU);
      ctx.arc(r * 0.36, -r * 0.12, r * 0.12, 0, TAU);
      ctx.fill();
    } else if (e.shape === 'ghost') {
      ctx.globalAlpha = 0.86;
      ctx.beginPath();
      ctx.arc(0, -r * 0.15, r, Math.PI, 0);
      ctx.lineTo(r, r * 0.7);
      for (var i = 0; i < 4; i++) {
        var wx = r - (i * r) / 2;
        ctx.quadraticCurveTo(wx - r * 0.25, r * (1.1 + Math.sin(t * 5 + i) * 0.16), wx - r * 0.5, r * 0.7);
      }
      ctx.lineTo(-r, r * 0.7);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#0b0b14';
      ctx.beginPath();
      ctx.arc(-r * 0.32, -r * 0.2, r * 0.16, 0, TAU);
      ctx.arc(r * 0.32, -r * 0.2, r * 0.16, 0, TAU);
      ctx.fill();
    } else if (e.shape === 'brute') {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
      ctx.fillRect(-r * 0.75, -r * 1.25, r * 0.4, r * 0.6);
      ctx.fillRect(r * 0.35, -r * 1.25, r * 0.4, r * 0.6);
      ctx.fillStyle = '#ffcf6b';
      ctx.beginPath();
      ctx.arc(-r * 0.3, -r * 0.1, r * 0.13, 0, TAU);
      ctx.arc(r * 0.3, -r * 0.1, r * 0.13, 0, TAU);
      ctx.fill();
    } else if (e.shape === 'knight') {
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.15);
      ctx.lineTo(r * 0.85, -r * 0.2);
      ctx.lineTo(r * 0.7, r);
      ctx.lineTo(-r * 0.7, r);
      ctx.lineTo(-r * 0.85, -r * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#0b0b14';
      ctx.fillRect(-r * 0.55, -r * 0.28, r * 1.1, r * 0.28);
      ctx.fillStyle = '#ff5f8f';
      ctx.fillRect(-r * 0.42, -r * 0.24, r * 0.3, r * 0.14);
      ctx.fillRect(r * 0.12, -r * 0.24, r * 0.3, r * 0.14);
    } else if (e.shape === 'warden') {
      /* 육각 룬 몸체 — 산술 수호자 / 시간의 군주 */
      ctx.beginPath();
      for (var hi = 0; hi < 6; hi++) {
        var ha = (hi / 6) * TAU - Math.PI / 2;
        var hx = Math.cos(ha) * r, hy = Math.sin(ha) * r;
        if (hi === 0) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#0b0b14';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.44, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold ' + Math.round(r * 0.6) + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(e.type === 'arithguard' ? '∑' : '∞', 0, 2);
      ctx.beginPath();
      ctx.arc(-r * 0.66, -r * 0.58, 2.6, 0, TAU);
      ctx.arc(r * 0.66, -r * 0.58, 2.6, 0, TAU);
      ctx.fill();
    } else {
      /* blob */
      var sq = 1 + Math.sin(t * 8 + e.wob) * 0.07;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * sq, r / sq, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.arc(-r * 0.3, -r * 0.16, r * 0.16, 0, TAU);
      ctx.arc(r * 0.3, -r * 0.16, r * 0.16, 0, TAU);
      ctx.fill();
    }

    if (e.elite) {
      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold ' + Math.round(r * 0.8) + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('♛', 0, -r - 8);
    }
    ctx.restore();

    /* 체력 바 */
    if ((e.elite || e.boss) && e.hp < e.maxHp) {
      var w = Math.max(30, e.r * 2.4);
      var pct = clamp(e.hp / e.maxHp, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(e.x - w / 2, e.y - e.r - 16, w, 4);
      ctx.fillStyle = e.boss ? '#ff5f6d' : '#ffd166';
      ctx.fillRect(e.x - w / 2, e.y - e.r - 16, w * pct, 4);
    }
  }

  function drawPlayer(t) {
    var p = G.player;
    if (!p) return;
    var cls = G.cls;
    var r = p.r;
    var bob = Math.sin(p.walk * 9) * (p.moving ? 2 : 0.7);
    var cx = p.x, cy = p.y + bob;

    /* 바닥 그림자 */
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + r * 0.95, r * 1.1, r * 0.44, 0, 0, TAU);
    ctx.fill();

    /* 바닥 룬 링 */
    ctx.save();
    ctx.translate(p.x, p.y + r * 0.95);
    ctx.rotate(t * 0.5);
    ctx.strokeStyle = 'rgba(232, 194, 104, 0.3)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.65, r * 0.68, 0, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([5, 7]);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 2.2, r * 0.9, 0, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    /* 후광 */
    ctx.save();
    ctx.globalAlpha = 0.34;
    var g = ctx.createRadialGradient(cx, cy - r * 0.2, 2, cx, cy, r * 2.9);
    g.addColorStop(0, cls.color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 2.9, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(cx, cy);
    if (p.invuln > 0 && Math.floor(p.invuln * 24) % 2 === 0) ctx.globalAlpha = 0.55;

    /* 망토 */
    var flap = Math.sin(t * 6) * 1.8;
    var cape = p.hurt > 0 ? '#ffffff' : cls.color;
    ctx.fillStyle = cape;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.25);
    ctx.quadraticCurveTo(r * 1.5 + flap, -r * 0.1, r * 1.35, r * 1.15);
    ctx.quadraticCurveTo(r * 0.6, r * 0.75, 0, r * 0.85);
    ctx.quadraticCurveTo(-r * 0.6, r * 0.75, -r * 1.35, r * 1.15);
    ctx.quadraticCurveTo(-r * 1.5 + flap, -r * 0.1, 0, -r * 1.25);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(6,6,14,0.75)';
    ctx.lineWidth = 2;
    ctx.stroke();

    /* 몸통 */
    var bodyGrad = ctx.createLinearGradient(0, -r, 0, r);
    bodyGrad.addColorStop(0, p.hurt > 0 ? '#ffffff' : '#2b3050');
    bodyGrad.addColorStop(1, p.hurt > 0 ? '#ffe4e6' : '#0b0f1d');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.arc(0, -r * 0.05, r * 0.66, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = cls.color;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    /* 투구 장식 */
    ctx.fillStyle = cls.color;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.42);
    ctx.lineTo(r * 0.3, -r * 0.95);
    ctx.lineTo(-r * 0.3, -r * 0.95);
    ctx.closePath();
    ctx.fill();

    /* 눈 */
    var fx = p.facing.x * 2.4, fy = p.facing.y * 2.4;
    ctx.fillStyle = '#fffbe8';
    ctx.shadowColor = cls.color;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(-r * 0.26 + fx, -r * 0.16 + fy, 2.6, 0, TAU);
    ctx.arc(r * 0.26 + fx, -r * 0.16 + fy, 2.6, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.restore();

    /* 무적 링 */
    if (p.invuln > 0) {
      ctx.save();
      ctx.globalAlpha = 0.45 * (p.invuln / 0.42);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 10, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawWorld(t) {
    var camX = G.cam.x + G.cam.ox;
    var camY = G.cam.y + G.cam.oy;

    drawGrid(camX, camY);

    ctx.save();
    ctx.translate(view.cx - camX, view.cy - camY);

    drawArena(t);
    drawProps(camX, camY);

    /* 장판 */
    for (var h = 0; h < G.hazards.length; h++) {
      var hz = G.hazards[h];
      var a = clamp(hz.life / hz.maxLife, 0, 1);
      ctx.globalAlpha = 0.22 * a;
      ctx.fillStyle = hz.color;
      ctx.beginPath();
      ctx.arc(hz.x, hz.y, hz.r, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 0.5 * a;
      ctx.strokeStyle = hz.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(hz.x, hz.y, hz.r * (0.85 + Math.sin(t * 6 + h) * 0.1), 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    /* 제단 */
    for (var b = 0; b < G.beacons.length; b++) {
      var bc = G.beacons[b];
      var pulse = 1 + Math.sin(bc.pulse) * 0.08;
      ctx.save();
      ctx.translate(bc.x, bc.y);
      ctx.shadowColor = bc.color;
      ctx.shadowBlur = 22;
      ctx.strokeStyle = bc.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, bc.r * pulse, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = bc.color;
      ctx.beginPath();
      ctx.arc(0, 0, bc.r * pulse, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
      ctx.font = '24px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bc.icon, 0, 1);
      ctx.font = '600 10px sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillText(bc.label, 0, bc.r + 14);
      ctx.restore();
    }

    /* 경험치 보석 */
    for (var i = 0; i < G.gems.length; i++) {
      var gm = G.gems[i];
      ctx.save();
      ctx.translate(gm.x, gm.y);
      ctx.rotate(t * 2);
      ctx.fillStyle = '#7fd0ff';
      ctx.beginPath();
      ctx.moveTo(0, -gm.r);
      ctx.lineTo(gm.r * 0.7, 0);
      ctx.lineTo(0, gm.r);
      ctx.lineTo(-gm.r * 0.7, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath();
      ctx.moveTo(0, -gm.r * 0.55);
      ctx.lineTo(gm.r * 0.3, 0);
      ctx.lineTo(0, gm.r * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    /* 픽업 */
    for (var j = 0; j < G.pickups.length; j++) {
      var u = G.pickups[j];
      if (u.type === 'gold') {
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.arc(u.x, u.y, u.r * (0.9 + Math.sin(t * 8 + j) * 0.08), 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#8a6510';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('◈', u.x, u.y + 3);
      } else if (u.type === 'heart') {
        ctx.save();
        ctx.translate(u.x, u.y);
        var s = 1 + Math.sin(t * 7) * 0.1;
        ctx.fillStyle = '#ff5f6d';
        ctx.beginPath();
        ctx.moveTo(0, 6 * s);
        ctx.bezierCurveTo(-12 * s, -2 * s, -6 * s, -10 * s, 0, -4 * s);
        ctx.bezierCurveTo(6 * s, -10 * s, 12 * s, -2 * s, 0, 6 * s);
        ctx.fill();
        ctx.restore();
      } else if (u.type === 'chest') {
        ctx.save();
        ctx.translate(u.x, u.y + Math.sin(t * 3) * 2);
        ctx.shadowColor = '#ffd166';
        ctx.shadowBlur = 18;
        ctx.font = '26px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🎁', 0, 0);
        ctx.restore();
      }
    }

    /* 적 */
    var en = G.enemies;
    for (var k = 0; k < en.length; k++) {
      var e = en[k];
      if (e.spawnT > 0) {
        ctx.globalAlpha = clamp(1 - e.spawnT / 0.3, 0, 1) * 0.7;
      }
      drawShape(e, t);
      ctx.globalAlpha = 1;
    }

    drawPlayer(t);

    /* 회전 방패 궤도 */
    var pws = (G.player && G.player.weapons) || [];
    for (var swi = 0; swi < pws.length; swi++) {
      if (pws[swi].id !== 'shield') continue;
      var sw = pws[swi];
      var sst = WEAPONS.shield.stats(sw.lv, sw.awk);
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.strokeStyle = '#9fe8ff';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.arc(G.player.x, G.player.y, sst.radius, 0, TAU);
      ctx.stroke();
      ctx.restore();
      for (var sb2 = 0; sb2 < sst.count; sb2++) {
        var sa2 = sw.angle + (sb2 * TAU) / sst.count;
        var ox = G.player.x + Math.cos(sa2) * sst.radius;
        var oy = G.player.y + Math.sin(sa2) * sst.radius;
        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(sa2 + Math.PI / 2);
        ctx.shadowColor = '#9fe8ff';
        ctx.shadowBlur = sw.awk ? 18 : 10;
        ctx.fillStyle = sw.awk ? '#e8fbff' : '#9fe8ff';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -11);
        ctx.lineTo(11, -5);
        ctx.lineTo(11, 7);
        ctx.lineTo(0, 13);
        ctx.lineTo(-11, 7);
        ctx.lineTo(-11, -5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    /* 투사체 */
    for (var pi = 0; pi < G.projectiles.length; pi++) {
      var pr = G.projectiles[pi];
      ctx.save();
      ctx.translate(pr.x, pr.y);
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = pr.color;
      ctx.beginPath();
      ctx.arc(0, 0, pr.r * 2.1, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
      if (pr.kind === 'arrow' || pr.kind === 'dagger') {
        ctx.rotate(Math.atan2(pr.vy, pr.vx));
        ctx.fillStyle = pr.color;
        ctx.beginPath();
        ctx.moveTo(pr.r * 2.6, 0);
        ctx.lineTo(-pr.r * 1.6, pr.r * 0.9);
        ctx.lineTo(-pr.r * 1.6, -pr.r * 0.9);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = pr.color;
        ctx.beginPath();
        ctx.arc(0, 0, pr.r, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.arc(0, 0, pr.r * 2, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    /* 적 투사체 */
    for (var ei = 0; ei < G.eprojectiles.length; ei++) {
      var ep = G.eprojectiles[ei];
      ctx.save();
      ctx.shadowColor = ep.color;
      ctx.shadowBlur = 10;
      ctx.fillStyle = ep.color;
      ctx.beginPath();
      ctx.arc(ep.x, ep.y, ep.r, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    /* 효과 */
    for (var fi = 0; fi < G.effects.length; fi++) {
      var ef = G.effects[fi];
      var lifePct = clamp(ef.life / ef.maxLife, 0, 1);
      ctx.save();
      if (ef.type === 'slash') {
        ctx.translate(ef.x, ef.y);
        ctx.rotate(ef.ang);
        ctx.globalAlpha = lifePct * 0.85;
        var grad = ctx.createRadialGradient(0, 0, ef.r * 0.2, 0, 0, ef.r);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.7, ef.color);
        grad.addColorStop(1, 'rgba(255,255,255,0.9)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, ef.r, -ef.arc / 2, ef.arc / 2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.globalAlpha = lifePct * 0.5;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, ef.r * (0.95 + (1 - lifePct) * 0.12), -ef.arc / 2, ef.arc / 2);
        ctx.stroke();
      } else if (ef.type === 'chain') {
        ctx.globalAlpha = lifePct;
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = 3;
        ctx.shadowColor = ef.color;
        ctx.shadowBlur = 16;
        ctx.beginPath();
        for (var ci = 0; ci < ef.pts.length; ci++) {
          var pt = ef.pts[ci];
          if (ci === 0) ctx.moveTo(pt.x, pt.y);
          else {
            var prev = ef.pts[ci - 1];
            var mx = (prev.x + pt.x) / 2 + rand(-8, 8);
            var my = (prev.y + pt.y) / 2 + rand(-8, 8);
            ctx.quadraticCurveTo(mx, my, pt.x, pt.y);
          }
        }
        ctx.stroke();
      } else if (ef.type === 'boom') {
        ctx.globalAlpha = lifePct * 0.8;
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, ef.r * (1.1 - lifePct * 0.5), 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = lifePct * 0.2;
        ctx.fillStyle = ef.color;
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, ef.r * (1.1 - lifePct * 0.5), 0, TAU);
        ctx.fill();
      } else if (ef.type === 'beam') {
        ctx.globalAlpha = lifePct;
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = 5 * lifePct + 1;
        ctx.shadowColor = ef.color;
        ctx.shadowBlur = 20;
        ctx.beginPath();
        ctx.moveTo(ef.x, ef.y);
        ctx.lineTo(ef.x2, ef.y2);
        ctx.stroke();
      } else if (ef.type === 'levelring') {
        ctx.globalAlpha = lifePct * 0.7;
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, ef.r * (1.4 - lifePct), 0, TAU);
        ctx.stroke();
      } else if (ef.type === 'laser') {
        var ldx = ef.x2 - ef.x, ldy = ef.y2 - ef.y, llen = Math.sqrt(ldx * ldx + ldy * ldy) || 1;
        var lnx = -ldy / llen, lny = ldx / llen;
        var lw = (ef.width || 12) * (0.4 + lifePct * 0.6);
        ctx.globalAlpha = lifePct * 0.32;
        ctx.fillStyle = ef.color;
        ctx.beginPath();
        ctx.moveTo(ef.x + lnx * lw, ef.y + lny * lw);
        ctx.lineTo(ef.x2 + lnx * lw * 0.5, ef.y2 + lny * lw * 0.5);
        ctx.lineTo(ef.x2 - lnx * lw * 0.5, ef.y2 - lny * lw * 0.5);
        ctx.lineTo(ef.x - lnx * lw, ef.y - lny * lw);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = lifePct;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(2, lw * 0.45);
        ctx.shadowColor = ef.color;
        ctx.shadowBlur = 22;
        ctx.beginPath();
        ctx.moveTo(ef.x, ef.y);
        ctx.lineTo(ef.x2, ef.y2);
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.fillStyle = ef.color;
        ctx.globalAlpha = lifePct * 0.8;
        ctx.beginPath();
        ctx.arc(ef.x2, ef.y2, lw * 0.8, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    /* 파티클 */
    for (var qi = 0; qi < G.particles.length; qi++) {
      var pa = G.particles[qi];
      ctx.globalAlpha = clamp(pa.life / pa.maxLife, 0, 1);
      ctx.fillStyle = pa.color;
      ctx.beginPath();
      ctx.arc(pa.x, pa.y, pa.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    /* 데미지 텍스트 */
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var ti = 0; ti < G.texts.length; ti++) {
      var tx = G.texts[ti];
      var la = clamp(tx.life / tx.maxLife, 0, 1);
      ctx.globalAlpha = la;
      ctx.font = (tx.crit ? '900 ' : '700 ') + tx.size + 'px ' + '-apple-system, sans-serif';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.strokeText(tx.txt, tx.x, tx.y);
      ctx.fillStyle = tx.color;
      ctx.fillText(tx.txt, tx.x, tx.y);
    }
    ctx.globalAlpha = 1;

    /* 조이스틱 방향 표시 */
    if (Input.joyActive && Input.joyMag > 0.1) {
      ctx.save();
      var pl = G.player;
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = '#e8c268';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pl.x, pl.y, pl.r + 7, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    /* 화면 밖 표시 */
    drawOffscreenMarkers(camX, camY);
  }

  function drawOffscreenMarkers(camX, camY) {
    var targets = [];
    if (G.boss && !G.boss.dead) targets.push({ x: G.boss.x, y: G.boss.y, color: '#ff5f6d', icon: '☠', big: true });
    for (var i = 0; i < G.beacons.length; i++) {
      var b = G.beacons[i];
      targets.push({ x: b.x, y: b.y, color: b.color, icon: b.icon });
    }
    for (var j = 0; j < G.pickups.length; j++) {
      var u = G.pickups[j];
      if (u.type === 'chest') targets.push({ x: u.x, y: u.y, color: '#ffd166', icon: '🎁' });
    }

    var pad = 54;
    for (var k = 0; k < targets.length; k++) {
      var tg = targets[k];
      var sx = tg.x - camX + view.cx;
      var sy = tg.y - camY + view.cy;
      if (sx > pad && sx < view.w - pad && sy > pad && sy < view.h - pad) continue;
      var ang = Math.atan2(tg.y - camY, tg.x - camX);
      var ex = view.cx + Math.cos(ang) * (view.w / 2 - pad);
      var ey = view.cy + Math.sin(ang) * (view.h / 2 - pad);
      ex = clamp(ex, pad, view.w - pad);
      ey = clamp(ey, pad, view.h - pad);

      ctx.save();
      ctx.translate(ex, ey);
      ctx.globalAlpha = 0.9;
      ctx.rotate(ang + Math.PI / 2);
      ctx.fillStyle = tg.color;
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(-8, 6);
      ctx.lineTo(8, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = 0.95;
      ctx.font = (tg.big ? '15px' : '12px') + ' sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = tg.color;
      ctx.fillText(tg.icon, ex, ey + 16);
      ctx.restore();
    }
  }

  function render(t) {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    drawWorld(t);
  }
  /* ==========================================================================
     수학 문제 엔진 — 초등 6학년 2학기
     단원: 분수의 나눗셈 / 소수의 나눗셈 / 공간과 입체 / 비례식과 비례배분
           / 원의 넓이 / 원기둥, 원뿔, 구
     모든 문제는 생성 시점에 정답을 계산하고, 오답 보기는 정답과 다른 값만 남깁니다.
     한 번에 하나의 문제를 만들며, 실행 중에는 중복 서명을 피합니다.
     ========================================================================== */
  var MATHBANK = (function () {
    'use strict';

    var UNITS = [
      { id: 'frac', no: 1, name: '분수의 나눗셈', icon: '½', color: '#ffcf6b', sub: '자연수·분수로 나누기' },
      { id: 'dec', no: 2, name: '소수의 나눗셈', icon: '÷', color: '#7fd0ff', sub: '소수÷소수 · 반올림' },
      { id: 'space', no: 3, name: '공간과 입체', icon: '🧱', color: '#8fd0a0', sub: '쌓기나무 · 본 모양' },
      { id: 'ratio', no: 4, name: '비례식과 비례배분', icon: '⚖️', color: '#c9a4ff', sub: '비의 성질 · 비례배분' },
      { id: 'circle', no: 5, name: '원의 넓이', icon: '⭕', color: '#ff9a9a', sub: '원주 · 넓이 · 색칠' },
      { id: 'solid', no: 6, name: '원기둥, 원뿔, 구', icon: '🧊', color: '#a8e6ff', sub: '전개도 · 회전체' }
    ];

    var PI = 3.14;
    var EPS = 1e-6;

    function gcd(a, b) {
      a = Math.abs(a); b = Math.abs(b);
      while (b) { var t = a % b; a = b; b = t; }
      return a || 1;
    }
    function rint(a, b) { return Math.floor(a + Math.random() * (b - a + 1)); }
    function round2(x) { return Math.round(x * 100) / 100; }
    function num(x) { return String(round2(x)); }
    function dec1(x) { return (Math.round(x * 10) / 10).toFixed(1); }
    function dec2(x) { return (Math.round(x * 100) / 100).toFixed(2); }
    function shuffleSelf(a) { shuffle(a); return a; }

    /* ---- 분수 표시 ---- */
    function frN(n, d) {
      var g = gcd(n, d); n = n / g; d = d / g;
      if (d === 1) return '<b>' + n + '</b>';
      return '<span class="frac"><span class="n">' + n + '</span><span class="d">' + d + '</span></span>';
    }
    function mixedN(w, n, d) {
      if (n === 0) return '<b>' + w + '</b>';
      return '<span class="mixed"><b>' + w + '</b>' + frN(n, d) + '</span>';
    }
    function fracAny(n, d) {
      var g = gcd(n, d); n = n / g; d = d / g;
      if (d === 1) return { html: '<b>' + n + '</b>', val: n };
      if (n > d) { var w = Math.floor(n / d); return { html: mixedN(w, n - w * d, d), val: n / d }; }
      return { html: frN(n, d), val: n / d };
    }
    function fracProper(n, d) {
      var g = gcd(n, d); n = n / g; d = d / g;
      return { html: frN(n, d), val: n / d };
    }
    function randProper() {
      var d = rint(2, 9);
      var n = rint(1, d - 1);
      var g = gcd(n, d);
      return { n: n / g, d: d / g };
    }
    function randMixed() {
      var d = rint(2, 6);
      var n = rint(1, d - 1);
      var w = rint(1, 3);
      return { w: w, n: n, d: d, imp: w * d + n };
    }

    /* ---- 그림 ---- */
    function gridHTML(rows, numbers) {
      var h = '<div class="grid3">';
      for (var i = 0; i < rows.length; i++) {
        h += '<div class="grid-row">';
        for (var j = 0; j < rows[i].length; j++) {
          if (numbers) {
            h += '<span class="gcell num">' + (rows[i][j] || '·') + '</span>';
          } else {
            h += '<span class="gcell' + (rows[i][j] ? ' on' : '') + '">' + (rows[i][j] ? '■' : '□') + '</span>';
          }
        }
        h += '</div>';
      }
      return h + '</div>';
    }

    function randGrid(cols, rows, onCount) {
      var cells = [];
      for (var i = 0; i < cols * rows; i++) cells.push(i < onCount ? 1 : 0);
      shuffle(cells);
      var out = [];
      for (var r = 0; r < rows; r++) out.push(cells.slice(r * cols, r * cols + cols));
      return out;
    }

    function randHeights(cols, rows) {
      var out = [], filled = 0;
      for (var r = 0; r < rows; r++) {
        var row = [];
        for (var c = 0; c < cols; c++) {
          var v = Math.random() < 0.22 ? 0 : rint(1, 3);
          if (v > 0) filled++;
          row.push(v);
        }
        out.push(row);
      }
      if (filled < 3) {
        out[0][0] = 2; out[0][1] = out[0][1] || 1;
        if (cols > 2) out[1][0] = out[1][0] || 1;
      }
      return out;
    }

    /* ---- 문제 조립 ---- */
    function build(unit, qHTML, correct, wrongs, hint, sol) {
      var opts = [correct];
      for (var i = 0; i < wrongs.length; i++) {
        var w = wrongs[i];
        if (!w || typeof w.val !== 'number' || !isFinite(w.val)) continue;
        var dup = false;
        for (var j = 0; j < opts.length; j++) {
          if (Math.abs(opts[j].val - w.val) <= EPS * Math.max(1, Math.abs(w.val))) { dup = true; break; }
        }
        if (!dup) opts.push(w);
        if (opts.length === 4) break;
      }
      if (opts.length < 4) return null;
      var arr = opts.slice();
      shuffle(arr);
      var answer = 0;
      for (var k = 0; k < arr.length; k++) if (arr[k] === correct) answer = k;
      return {
        unit: unit.id, unitName: unit.name, unitNo: unit.no,
        q: qHTML,
        choices: arr.map(function (o) { return o.html; }),
        answer: answer,
        hint: hint,
        sol: sol
      };
    }

    function concept(unit, qHTML, correctText, wrongTexts, hint, sol) {
      var opts = [{ html: correctText, val: 10 }];
      for (var i = 0; i < wrongTexts.length; i++) opts.push({ html: wrongTexts[i], val: 11 + i });
      var arr = opts.slice();
      shuffle(arr);
      var answer = 0;
      for (var k = 0; k < arr.length; k++) if (arr[k].val === 10) answer = k;
      return {
        unit: unit.id, unitName: unit.name, unitNo: unit.no,
        q: qHTML, choices: arr.map(function (o) { return o.html; }),
        answer: answer, hint: hint, sol: sol
      };
    }

    /* ======================================================================
       단원 1. 분수의 나눗셈
       ====================================================================== */
    function gFracDivNat() {
      var U = UNITS[0], f = randProper(), n = rint(2, 9);
      var r = fracAny(f.n, f.d * n);
      return build(U,
        '<p>' + frN(f.n, f.d) + ' ÷ ' + n + '의 몫은 얼마입니까?</p>',
        r,
        [fracProper(f.n * n, f.d), fracProper(f.d, f.n * n), fracProper(f.n, f.d + n), fracProper(f.n * n, f.d * n)],
        '분수를 자연수로 나눌 때는 분모에 그 자연수를 곱합니다.',
        frN(f.n, f.d) + ' ÷ ' + n + ' = ' + frN(f.n, f.d * n));
    }

    function gMixedDivNat() {
      var U = UNITS[0], m = randMixed(), k = rint(2, 6);
      var r = fracAny(m.imp, m.d * k);
      return build(U,
        '<p>' + mixedN(m.w, m.n, m.d) + ' ÷ ' + k + '의 몫은 얼마입니까?</p>',
        r,
        [fracAny(m.imp, m.d + k), fracAny(m.d * k, m.imp), fracAny(m.imp * k, m.d), fracAny(m.w, m.d * k)],
        '대분수를 가분수로 바꾼 뒤 분모에 자연수를 곱합니다.',
        mixedN(m.w, m.n, m.d) + ' = ' + frN(m.imp, m.d) + ' → ' + frN(m.imp, m.d) + ' ÷ ' + k + ' = ' + frN(m.imp, m.d * k));
    }

    function gFracDivFracSame() {
      var U = UNITS[0];
      var d = rint(3, 9), a = rint(1, d - 1), b = rint(1, d - 1);
      if (a === b) b = a === 1 ? 2 : 1;
      var r = fracAny(a, b);
      return build(U,
        '<p>' + frN(a, d) + ' ÷ ' + frN(b, d) + '의 몫은 얼마입니까?</p>',
        r,
        [fracAny(b, a), fracAny(a * b, d * d), fracAny(a + b, d), fracAny(d, a + b)],
        '분모가 같으면 분자끼리 나누어 구할 수 있습니다.',
        frN(a, d) + ' ÷ ' + frN(b, d) + ' = ' + a + ' ÷ ' + b + ' = ' + frN(a, b));
    }

    function gFracDivFrac() {
      var U = UNITS[0], a = randProper(), b = randProper();
      var r = fracAny(a.n * b.d, a.d * b.n);
      return build(U,
        '<p>' + frN(a.n, a.d) + ' ÷ ' + frN(b.n, b.d) + '의 몫은 얼마입니까?</p>',
        r,
        [fracAny(a.n * b.n, a.d * b.d), fracAny(a.d * b.n, a.n * b.d), fracAny(a.n + b.n, a.d + b.d), fracAny(a.d * b.d, a.n * b.n)],
        '나누는 분수의 분모와 분자를 바꾸어 곱합니다.',
        frN(a.n, a.d) + ' ÷ ' + frN(b.n, b.d) + ' = ' + frN(a.n, a.d) + ' × ' + frN(b.d, b.n) + ' = ' + frN(a.n * b.d, a.d * b.n));
    }

    function gNatDivFrac() {
      var U = UNITS[0], f = randProper(), n = rint(2, 9);
      var r = fracAny(n * f.d, f.n);
      return build(U,
        '<p>' + n + ' ÷ ' + frN(f.n, f.d) + '의 몫은 얼마입니까?</p>',
        r,
        [fracProper(n * f.n, f.d), fracProper(f.n, n * f.d), fracAny(n + f.n, f.d), fracAny(n * f.d * 2, f.n)],
        '자연수를 분수로 나눌 때도 나누는 수의 역수를 곱합니다.',
        n + ' ÷ ' + frN(f.n, f.d) + ' = ' + n + ' × ' + frN(f.d, f.n) + ' = ' + frN(n * f.d, f.n));
    }

    function gMixedDivMixed() {
      var U = UNITS[0];
      var m1 = randMixed(), m2 = randMixed();
      var A = m1.imp, B = m1.d, C = m2.imp, D = m2.d;
      var r = fracAny(A * D, B * C);
      return build(U,
        '<p>' + mixedN(m1.w, m1.n, m1.d) + ' ÷ ' + mixedN(m2.w, m2.n, m2.d) + '의 몫은 얼마입니까?</p>',
        r,
        [fracAny(A * C, B * D), fracAny(B * C, A * D), fracAny(A + C, B + D), fracAny(A * D * 2, B * C)],
        '대분수를 가분수로 바꾼 뒤, 나누는 수의 역수를 곱합니다.',
        frN(A, B) + ' × ' + frN(D, C) + ' = ' + frN(A * D, B * C));
    }

    function gFracWord() {
      var U = UNITS[0];
      var kind = rint(1, 4);
      if (kind === 1) {
        var d1 = rint(3, 8), n1 = rint(2, d1 * 2), people = rint(2, 4);
        var guard = 0;
        while (n1 % d1 === 0 && guard++ < 20) n1 = rint(2, d1 * 2);
        var r1 = fracAny(n1, d1 * people);
        return build(U,
          '<p>길이가 ' + frN(n1, d1) + ' m인 리본을 ' + people + '명이 똑같이 나누어 가졌습니다. 한 명이 가진 리본은 몇 m입니까?</p>',
          r1,
          [fracAny(n1 * people, d1), fracAny(d1, n1 * people), fracAny(n1, d1 + people), fracAny(n1 + people, d1)],
          '전체 길이를 사람 수로 똑같이 나눕니다.',
          frN(n1, d1) + ' ÷ ' + people + ' = ' + frN(n1, d1 * people));
      }
      if (kind === 2) {
        var d2 = rint(3, 8), pieces = rint(3, 7);
        return build(U,
          '<p>' + frN(pieces, d2) + ' L의 주스를 한 컵에 ' + frN(1, d2) + ' L씩 담으려고 합니다. 모두 몇 컵에 담을 수 있습니까?</p>',
          { html: '<b>' + pieces + '</b>컵', val: pieces },
          [
            { html: '<b>' + (pieces + 1) + '</b>컵', val: pieces + 1 },
            { html: '<b>' + (pieces - 1) + '</b>컵', val: pieces - 1 },
            { html: '<b>' + (pieces * d2) + '</b>컵', val: pieces * d2 },
            { html: '<b>' + d2 + '</b>컵', val: d2 }
          ],
          '전체 양을 한 컵의 양으로 나눕니다.',
          frN(pieces, d2) + ' ÷ ' + frN(1, d2) + ' = ' + pieces + '컵');
      }
      if (kind === 3) {
        var r3 = randProper(), b3 = randProper();
        var a3 = fracProper(r3.n * b3.n, r3.d * b3.d);
        return build(U,
          '<p>무게가 ' + a3.html + ' kg인 철사의 길이가 ' + frN(b3.n, b3.d) + ' m입니다. 이 철사 1 m의 무게는 몇 kg입니까?</p>',
          fracProper(r3.n, r3.d),
          [fracProper(b3.n * b3.d, r3.n * r3.d), fracProper(r3.d, r3.n), fracProper(r3.n * r3.n, r3.d * r3.d)],
          '1 m의 무게는 (전체 무게) ÷ (전체 길이)입니다.',
          a3.html + ' ÷ ' + frN(b3.n, b3.d) + ' = ' + frN(r3.n, r3.d) + ' kg');
      }
      var r4 = randProper(), b4 = randProper();
      var a4 = fracProper(r4.n * b4.n, r4.d * b4.d);
      return build(U,
        '<p>넓이가 ' + a4.html + ' m²인 직사각형 모양의 밭이 있습니다. 가로가 ' + frN(b4.n, b4.d) + ' m일 때 세로는 몇 m입니까?</p>',
        fracProper(r4.n, r4.d),
        [fracProper(b4.n * b4.d, r4.n * r4.d), fracProper(r4.d, r4.n), fracProper(r4.n * r4.n, r4.d * r4.d)],
        '(넓이) ÷ (가로) = (세로)입니다.',
        a4.html + ' ÷ ' + frN(b4.n, b4.d) + ' = ' + frN(r4.n, r4.d) + ' m');
    }

    function gFracWhichNumber() {
      var U = UNITS[0], a = randProper(), b = randProper();
      var target = fracAny(a.n * b.n, a.d * b.d);
      return build(U,
        '<p>어떤 수 ÷ ' + frN(a.n, a.d) + ' = ' + frN(b.n, b.d) + ' 일 때, 어떤 수는 얼마입니까?</p>',
        target,
        [fracAny(a.d * b.d, a.n * b.n), fracAny(a.n + b.n, a.d + b.d), fracAny(a.n * b.d, a.d * b.n), fracAny(a.d * b.n, a.n * b.d)],
        '어떤 수 = 몫 × 나누는 수 입니다.',
        frN(b.n, b.d) + ' × ' + frN(a.n, a.d) + ' = ' + frN(a.n * b.n, a.d * b.d));
    }

    function gFracDivideResultCompare() {
      var U = UNITS[0];
      var a = randProper(), b = randProper();
      var va = fracAny(a.n, a.d * 2).val;
      var vb = fracAny(b.n * 2, b.d).val;
      var guard = 0;
      while (Math.abs(va - vb) <= EPS && guard++ < 20) {
        b = randProper();
        vb = fracAny(b.n * 2, b.d).val;
      }
      var textA = frN(a.n, a.d) + ' ÷ 2';
      var textB = frN(b.n, b.d) + ' × 2';
      var correct = va < vb ? textA : textB;
      var wrongs = [textA === correct ? textB : textA, '두 식의 값은 같다', '위의 두 식과는 다른 식'];
      return concept(U,
        '<p>' + textA + '와 ' + textB + ' 중 <b>값이 더 작은 식</b>은 어느 것입니까?</p>',
        correct, wrongs,
        '각 식의 몫을 구한 뒤 크기를 비교합니다.',
        textA + ' = ' + num(va) + ', ' + textB + ' = ' + num(vb) + '이므로 ' + correct + '이(가) 더 작습니다.');
    }

    function gFracMissingDivisor() {
      var U = UNITS[0];
      var f = randProper(), n = rint(2, 6);
      var quotient = fracAny(f.n, f.d * n);
      return build(U,
        '<p>' + frN(f.n, f.d) + ' ÷ □ = ' + quotient.html + '일 때, □에 알맞은 수는 얼마입니까?</p>',
        { html: '<b>' + n + '</b>', val: n },
        [
          { html: '<b>' + (n + 1) + '</b>', val: n + 1 },
          { html: '<b>' + (n - 1) + '</b>', val: n - 1 },
          { html: '<b>' + (n * 2) + '</b>', val: n * 2 },
          { html: '<b>1</b>', val: 1 }
        ],
        '나누는 수는 나누어지는 수를 몫으로 나누어 구합니다.',
        '□ = ' + frN(f.n, f.d) + ' ÷ ' + quotient.html + ' = ' + n);
    }

    function gFracRemainingArea() {
      var U = UNITS[0];
      var a = randProper(), used = randProper(), guard = 0;
      while ((used.n / used.d >= a.n / a.d) && guard++ < 20) used = randProper();
      if (used.n / used.d >= a.n / a.d) {
        used = { n: 1, d: a.d * 2 };
      }
      var remainVal = fracAny(a.n * used.d - a.d * used.n, a.d * used.d);
      return build(U,
        '<p>전체 밭의 넓이가 ' + frN(a.n, a.d) + ' km²이고 그중 ' + frN(used.n, used.d) + ' km²를 사용했습니다. 남은 밭의 넓이는 몇 km²입니까?</p>',
        remainVal,
        [fracProper(a.n + used.n, a.d + used.d), fracProper(a.n * used.n, a.d * used.d), fracProper(a.n, a.d + used.d), fracProper(a.d, a.n + used.n)],
        '남은 넓이는 전체 넓이에서 사용한 넓이를 빼서 구합니다.',
        frN(a.n, a.d) + ' − ' + frN(used.n, used.d) + ' = ' + remainVal.html + ' km²');
    }

    /* ======================================================================
       단원 2. 소수의 나눗셈
       ====================================================================== */
    function gDecDivDec() {
      var U = UNITS[1];
      var q = rint(2, 9), d10 = rint(11, 45);
      if (d10 % 10 === 0) d10 += 1;
      var a10 = q * d10, a = a10 / 10, d = d10 / 10;
      return build(U,
        '<p>' + num(a) + ' ÷ ' + num(d) + '의 몫은 얼마입니까?</p>',
        { html: '<b>' + q + '</b>', val: q },
        [
          { html: '<b>' + num(q / 10) + '</b>', val: q / 10 },
          { html: '<b>' + num(q * 10) + '</b>', val: q * 10 },
          { html: '<b>' + num(q + 1) + '</b>', val: q + 1 },
          { html: '<b>' + num(a - d) + '</b>', val: a - d }
        ],
        '두 수의 소수점을 같은 자리만큼 오른쪽으로 옮겨 자연수의 나눗셈으로 바꿉니다.',
        a10 + ' ÷ ' + d10 + ' = ' + q);
    }

    function gDecDivDecDecimal() {
      var U = UNITS[1];
      var d10 = rint(12, 45); if (d10 % 10 === 0) d10 += 1;
      var q10 = rint(12, 45); if (q10 % 10 === 0) q10 += 1;
      var a = (d10 * q10) / 100, q = q10 / 10;
      return build(U,
        '<p>' + num(a) + ' ÷ ' + num(d10 / 10) + '의 몫은 얼마입니까?</p>',
        { html: '<b>' + num(q) + '</b>', val: q },
        [
          { html: '<b>' + num(q * 10) + '</b>', val: q * 10 },
          { html: '<b>' + num(q / 10) + '</b>', val: q / 10 },
          { html: '<b>' + num(q + 0.5) + '</b>', val: q + 0.5 },
          { html: '<b>' + num(q - 0.4) + '</b>', val: q - 0.4 }
        ],
        '나누는 수의 소수점을 옮긴 만큼 나뉘는 수의 소수점도 옮깁니다.',
        (d10 * q10) + ' ÷ ' + d10 + ' = ' + num(q));
    }

    function gDecDivTwoPlace() {
      var U = UNITS[1];
      var q = rint(2, 9);
      var d100 = rint(15, 60);           /* 0.15 ~ 0.60 */
      if (d100 % 10 === 0) d100 += 1;
      var a100 = q * d100;               /* 소수 두 자리 */
      var a = a100 / 100, d = d100 / 100;
      return build(U,
        '<p>' + num(a) + ' ÷ ' + num(d) + '의 몫은 얼마입니까?</p>',
        { html: '<b>' + q + '</b>', val: q },
        [
          { html: '<b>' + num(q / 10) + '</b>', val: q / 10 },
          { html: '<b>' + num(q * 10) + '</b>', val: q * 10 },
          { html: '<b>' + num(q + 1) + '</b>', val: q + 1 },
          { html: '<b>' + num(q - 1) + '</b>', val: q - 1 }
        ],
        '소수 두 자리 수끼리 나눌 때도 소수점을 같은 만큼 옮깁니다.',
        a100 + ' ÷ ' + d100 + ' = ' + q);
    }

    function gNatDivDec() {
      var U = UNITS[1];
      var pairs = [[5, 4], [5, 6], [5, 8], [4, 5], [8, 5], [2, 5]];
      var pr = pairs[rint(0, pairs.length - 1)];
      var d10 = pr[0], q = pr[1];
      var n = (q * d10) / 10;
      var d = d10 / 10;
      return build(U,
        '<p>' + n + ' ÷ ' + num(d) + '의 몫은 얼마입니까?</p>',
        { html: '<b>' + q + '</b>', val: q },
        [
          { html: '<b>' + num(q / 10) + '</b>', val: q / 10 },
          { html: '<b>' + num(q * 10) + '</b>', val: q * 10 },
          { html: '<b>' + num(n * d) + '</b>', val: round2(n * d) },
          { html: '<b>' + num(q + 2) + '</b>', val: q + 2 }
        ],
        '나누는 수가 소수이면 소수점을 옮겨 자연수로 만들어 계산합니다.',
        (n * 10) + ' ÷ ' + d10 + ' = ' + q);
    }

    function gDecRound1() {
      var U = UNITS[1];
      var d10 = rint(11, 35), a100, v, rounded, guard = 0;
      do {
        a100 = rint(d10 * 12, d10 * 45);
        v = (a100 / 100) / (d10 / 10);
        rounded = Math.round(v * 10) / 10;
        guard++;
      } while ((Math.abs((v * 10) % 1 - 0.5) < 0.04 || rounded === round2(v)) && guard < 40);
      var a = a100 / 100, d = d10 / 10;
      return build(U,
        '<p>' + num(a) + ' ÷ ' + num(d) + '의 몫을 소수 첫째 자리까지 반올림하여 나타내면 얼마입니까?</p>',
        { html: '<b>' + dec1(rounded) + '</b>', val: rounded },
        [
          { html: '<b>' + dec1(rounded + 0.1) + '</b>', val: rounded + 0.1 },
          { html: '<b>' + dec1(rounded - 0.1) + '</b>', val: rounded - 0.1 },
          { html: '<b>' + dec1(Math.floor(v * 10) / 10) + '</b>', val: Math.floor(v * 10) / 10 },
          { html: '<b>' + dec1(rounded + 0.2) + '</b>', val: rounded + 0.2 }
        ],
        '몫을 소수 둘째 자리까지 구한 뒤, 둘째 자리에서 반올림합니다.',
        num(a) + ' ÷ ' + num(d) + ' = ' + num(v) + '… → ' + dec1(rounded));
    }

    function gDecRound2() {
      var U = UNITS[1];
      var d10 = rint(11, 30), a100, v, rounded, guard = 0;
      do {
        a100 = rint(d10 * 10, d10 * 40);
        v = (a100 / 100) / (d10 / 10);
        rounded = Math.round(v * 100) / 100;
        guard++;
      } while ((Math.abs((v * 100) % 1 - 0.5) < 0.04 || rounded === round2(v)) && guard < 40);
      var a = a100 / 100, d = d10 / 10;
      return build(U,
        '<p>' + num(a) + ' ÷ ' + num(d) + '의 몫을 소수 둘째 자리까지 반올림하여 나타내면 얼마입니까?</p>',
        { html: '<b>' + dec2(rounded) + '</b>', val: rounded },
        [
          { html: '<b>' + dec2(rounded + 0.01) + '</b>', val: rounded + 0.01 },
          { html: '<b>' + dec2(rounded - 0.01) + '</b>', val: rounded - 0.01 },
          { html: '<b>' + dec2(rounded + 0.1) + '</b>', val: rounded + 0.1 },
          { html: '<b>' + dec2(rounded - 0.1) + '</b>', val: rounded - 0.1 }
        ],
        '몫을 소수 셋째 자리까지 구한 뒤, 셋째 자리에서 반올림합니다.',
        num(a) + ' ÷ ' + num(d) + ' = ' + num(v) + '… → ' + dec2(rounded));
    }

    function gDecWord() {
      var U = UNITS[1];
      var kind = rint(1, 4);
      if (kind === 1) {
        var q1 = rint(4, 9), d10 = rint(15, 45);
        var a1 = (q1 * d10) / 10;
        return build(U,
          '<p>' + num(a1) + ' L의 주스를 한 컵에 ' + num(d10 / 10) + ' L씩 담으려고 합니다. 모두 몇 컵에 담을 수 있습니까?</p>',
          { html: '<b>' + q1 + '</b>컵', val: q1 },
          [
            { html: '<b>' + (q1 + 1) + '</b>컵', val: q1 + 1 },
            { html: '<b>' + (q1 - 1) + '</b>컵', val: q1 - 1 },
            { html: '<b>' + (q1 * 10) + '</b>컵', val: q1 * 10 },
            { html: '<b>' + d10 + '</b>컵', val: d10 }
          ],
          '전체 양을 한 컵의 양으로 나눕니다.',
          (q1 * d10) + ' ÷ ' + d10 + ' = ' + q1 + '컵');
      }
      if (kind === 2) {
        var q2 = rint(4, 9), dd = rint(15, 45);
        var total2 = (q2 * dd) / 100;
        return build(U,
          '<p>길이가 ' + num(total2) + ' m인 철사를 ' + num(dd / 100) + ' m씩 자르면 모두 몇 도막이 됩니까?</p>',
          { html: '<b>' + q2 + '</b>도막', val: q2 },
          [
            { html: '<b>' + (q2 + 1) + '</b>도막', val: q2 + 1 },
            { html: '<b>' + (q2 - 1) + '</b>도막', val: q2 - 1 },
            { html: '<b>' + (q2 * 10) + '</b>도막', val: q2 * 10 },
            { html: '<b>' + dd + '</b>도막', val: dd }
          ],
          '전체 길이를 한 도막의 길이로 나눕니다.',
          (q2 * dd) + ' ÷ ' + dd + ' = ' + q2 + '도막');
      }
      if (kind === 3) {
        var q3 = rint(3, 8), w3 = rint(2, 6);
        return build(U,
          '<p>' + num(q3 * w3 / 10) + ' kg의 쌀을 한 봉지에 ' + num(w3 / 10) + ' kg씩 담으려고 합니다. 모두 몇 봉지에 담을 수 있습니까?</p>',
          { html: '<b>' + q3 + '</b>봉지', val: q3 },
          [
            { html: '<b>' + (q3 + 1) + '</b>봉지', val: q3 + 1 },
            { html: '<b>' + (q3 - 1) + '</b>봉지', val: q3 - 1 },
            { html: '<b>' + (q3 * 10) + '</b>봉지', val: q3 * 10 },
            { html: '<b>' + w3 + '</b>봉지', val: w3 }
          ],
          '전체 무게를 한 봉지에 담는 무게로 나눕니다.',
          (q3 * w3) + ' ÷ ' + w3 + ' = ' + q3 + '봉지');
      }
      /* 나머지가 있는 나눗셈 */
      var d10b = rint(15, 40);
      var qb = rint(3, 7);
      var extra = rint(1, d10b - 1);
      var total10 = qb * d10b + extra;
      var rem = extra / 10;
      return build(U,
        '<p>' + num(total10 / 10) + ' L의 물을 한 통에 ' + num(d10b / 10) + ' L씩 담으려고 합니다. 통에 담고 남는 물은 몇 L입니까?</p>',
        { html: '<b>' + num(rem) + '</b> L', val: rem },
        [
          { html: '<b>' + num(d10b / 10) + '</b> L', val: d10b / 10 },
          { html: '<b>' + num(rem + 0.1) + '</b> L', val: rem + 0.1 },
          { html: '<b>' + num(qb) + '</b> L', val: qb },
          { html: '<b>0</b> L', val: 0 }
        ],
        '몫을 구한 뒤, 나누는 수 × 몫을 빼면 남는 양이 됩니다.',
        num(total10 / 10) + ' = ' + num(d10b / 10) + ' × ' + qb + ' + ' + num(rem) + ' → 남는 물은 ' + num(rem) + ' L');
    }

    function gDecMissingDivisor() {
      var U = UNITS[1];
      var quotient = rint(3, 9);
      var d10 = rint(11, 45);
      var divisor = d10 / 10;
      var a = round2(d10 * quotient / 10);
      return build(U,
        '<p>' + num(a) + ' ÷ □ = ' + quotient + '일 때, □에 알맞은 수는 얼마입니까?</p>',
        { html: '<b>' + num(divisor) + '</b>', val: divisor },
        [
          { html: '<b>' + num(round2(divisor + 0.1)) + '</b>', val: round2(divisor + 0.1) },
          { html: '<b>' + num(round2(divisor - 0.1)) + '</b>', val: round2(divisor - 0.1) },
          { html: '<b>' + num(round2(divisor * 10)) + '</b>', val: round2(divisor * 10) },
          { html: '<b>' + num(round2(quotient / 10)) + '</b>', val: round2(quotient / 10) }
        ],
        '나누는 수 = 나누어지는 수 ÷ 몫 입니다.',
        num(a) + ' ÷ ' + quotient + ' = ' + num(divisor));
    }

    function gDecPerPerson() {
      var U = UNITS[1];
      var people = rint(3, 8);
      var each = rint(8, 25) / 10;
      var total = round2(people * each);
      return build(U,
        '<p>사탕이 모두 ' + num(total) + ' kg 있습니다. ' + people + '명이 똑같이 나누어 가지면 한 사람이 몇 kg을 가지겠습니까?</p>',
        { html: '<b>' + num(each) + '</b> kg', val: each },
        [
          { html: '<b>' + num(round2(each + 0.5)) + '</b> kg', val: round2(each + 0.5) },
          { html: '<b>' + num(round2(each - 0.2)) + '</b> kg', val: round2(each - 0.2) },
          { html: '<b>' + num(round2(total * people)) + '</b> kg', val: round2(total * people) },
          { html: '<b>' + people + '</b> kg', val: people }
        ],
        '전체 무게를 사람 수로 나눕니다.',
        num(total) + ' ÷ ' + people + ' = ' + num(each) + ' kg');
    }

    function gDecAverageWord() {
      var U = UNITS[1];
      var a = rint(12, 30) / 10, b = rint(12, 30) / 10, c = rint(12, 30) / 10;
      var avg = round2((a + b + c) / 3);
      return build(U,
        '<p>세 번 뛰어간 거리로 ' + num(a) + ' km, ' + num(b) + ' km, ' + num(c) + ' km를 뛰었습니다. 평균은 몇 km입니까? (소수 둘째 자리까지 반올림)</p>',
        { html: '<b>' + dec2(avg) + '</b> km', val: avg },
        [
          { html: '<b>' + dec2(avg + 0.1) + '</b> km', val: avg + 0.1 },
          { html: '<b>' + dec2(avg - 0.1) + '</b> km', val: avg - 0.1 },
          { html: '<b>' + dec2(avg + 0.01) + '</b> km', val: avg + 0.01 },
          { html: '<b>' + dec2(a + b + c) + '</b> km', val: round2(a + b + c) }
        ],
        '세 거리의 합을 횟수 3으로 나눕니다.',
        '(' + num(a) + ' + ' + num(b) + ' + ' + num(c) + ') ÷ 3 = ' + dec2(avg) + ' km');
    }

    /* ======================================================================
       단원 3. 공간과 입체
       ====================================================================== */
    function gridTotal(rows) {
      var s = 0;
      for (var i = 0; i < rows.length; i++) for (var j = 0; j < rows[i].length; j++) s += rows[i][j];
      return s;
    }
    function gridFloor(rows, f) {
      var s = 0;
      for (var i = 0; i < rows.length; i++) for (var j = 0; j < rows[i].length; j++) if (rows[i][j] >= f) s++;
      return s;
    }
    function gridFront(rows, cols) {
      var s = 0, i, j;
      for (j = 0; j < cols; j++) {
        var m = 0;
        for (i = 0; i < rows.length; i++) m = Math.max(m, rows[i][j]);
        s += m;
      }
      return s;
    }
    function gridSide(rows, cols) {
      var s = 0, i, j;
      for (i = 0; i < rows.length; i++) {
        var m = 0;
        for (j = 0; j < cols; j++) m = Math.max(m, rows[i][j]);
        s += m;
      }
      return s;
    }

    function gSpaceTotal() {
      var U = UNITS[2];
      var cols = rint(2, 3), rows = rint(2, 3);
      var g = randHeights(cols, rows);
      var total = gridTotal(g);
      var cells = 0, i, j;
      for (i = 0; i < rows; i++) for (j = 0; j < cols; j++) if (g[i][j] > 0) cells++;
      return build(U,
        '<p>아래 표는 바닥을 위에서 본 모양이고, 각 칸의 수는 그 자리에 쌓은 쌓기나무의 수입니다. 쌓기나무는 모두 몇 개입니까?</p>' + gridHTML(g, true),
        { html: '<b>' + total + '</b>개', val: total },
        [
          { html: '<b>' + cells + '</b>개', val: cells },
          { html: '<b>' + (total + 1) + '</b>개', val: total + 1 },
          { html: '<b>' + (total - 1) + '</b>개', val: total - 1 },
          { html: '<b>' + (total + cells) + '</b>개', val: total + cells }
        ],
        '표에 적힌 수를 모두 더하면 쌓기나무의 전체 개수입니다.',
        '각 칸의 수를 모두 더하면 ' + total + '개입니다.');
    }

    function gSpaceFloor() {
      var U = UNITS[2];
      var cols = rint(2, 3), rows = rint(2, 3);
      var g = randHeights(cols, rows);
      var f = rint(1, 2);
      var answer = gridFloor(g, f);
      var total = gridTotal(g);
      return build(U,
        '<p>아래 표의 각 칸은 그 자리에 쌓은 쌓기나무의 수입니다. <b>' + f + '층</b>에 놓인 쌓기나무는 몇 개입니까?</p>' + gridHTML(g, true),
        { html: '<b>' + answer + '</b>개', val: answer },
        [
          { html: '<b>' + total + '</b>개', val: total },
          { html: '<b>' + (answer + 1) + '</b>개', val: answer + 1 },
          { html: '<b>' + gridFloor(g, f + 1) + '</b>개', val: gridFloor(g, f + 1) },
          { html: '<b>' + (answer > 0 ? answer - 1 : answer + 2) + '</b>개', val: answer > 0 ? answer - 1 : answer + 2 }
        ],
        f + '층에 놓이려면 각 칸의 수가 ' + f + ' 이상이어야 합니다.',
        f + ' 이상인 칸을 세면 ' + answer + '개입니다.');
    }

    function gSpaceFront() {
      var U = UNITS[2];
      var cols = 3, rows = 2;
      var g = randHeights(cols, rows);
      var answer = gridFront(g, cols);
      var total = gridTotal(g);
      return build(U,
        '<p>아래 표는 각 자리에 쌓은 쌓기나무의 수입니다. <b>앞에서</b> 보았을 때 보이는 정사각형은 모두 몇 개입니까? (앞은 표의 아래쪽)</p>' + gridHTML(g, true),
        { html: '<b>' + answer + '</b>개', val: answer },
        [
          { html: '<b>' + total + '</b>개', val: total },
          { html: '<b>' + gridSide(g, cols) + '</b>개', val: gridSide(g, cols) },
          { html: '<b>' + (answer + 1) + '</b>개', val: answer + 1 },
          { html: '<b>' + gridFloor(g, 1) + '</b>개', val: gridFloor(g, 1) }
        ],
        '앞에서 보면 각 세로줄에서 가장 높이 쌓인 만큼만 보입니다.',
        '세로줄마다 가장 높은 수를 더하면 ' + answer + '개입니다.');
    }

    function gSpaceSide() {
      var U = UNITS[2];
      var cols = 2, rows = 3;
      var g = randHeights(cols, rows);
      var answer = gridSide(g, cols);
      var total = gridTotal(g);
      return build(U,
        '<p>아래 표는 각 자리에 쌓은 쌓기나무의 수입니다. <b>옆에서</b> 보았을 때 보이는 정사각형은 모두 몇 개입니까? (옆은 표의 오른쪽)</p>' + gridHTML(g, true),
        { html: '<b>' + answer + '</b>개', val: answer },
        [
          { html: '<b>' + total + '</b>개', val: total },
          { html: '<b>' + gridFront(g, cols) + '</b>개', val: gridFront(g, cols) },
          { html: '<b>' + (answer + 1) + '</b>개', val: answer + 1 },
          { html: '<b>' + gridFloor(g, 1) + '</b>개', val: gridFloor(g, 1) }
        ],
        '옆에서 보면 각 가로줄에서 가장 높이 쌓인 만큼만 보입니다.',
        '가로줄마다 가장 높은 수를 더하면 ' + answer + '개입니다.');
    }

    function gSpaceMax() {
      var U = UNITS[2];
      var cols = 3, rows = 2;
      var g = randGrid(cols, rows, rint(4, 6));
      var cells = 0, i, j;
      for (i = 0; i < rows; i++) for (j = 0; j < cols; j++) if (g[i][j]) cells++;
      var answer = cells * 3;
      return build(U,
        '<p>아래는 쌓기나무를 위에서 본 모양입니다(■는 쌓기나무가 있는 자리). 각 자리에 <b>1개 이상 3개 이하</b>로 쌓을 때, 쌓기나무를 <b>가장 많이</b> 사용하는 경우는 모두 몇 개입니까?</p>' + gridHTML(g),
        { html: '<b>' + answer + '</b>개', val: answer },
        [
          { html: '<b>' + cells + '</b>개', val: cells },
          { html: '<b>' + (answer - 3) + '</b>개', val: answer - 3 },
          { html: '<b>' + (answer + 3) + '</b>개', val: answer + 3 },
          { html: '<b>' + (cells * 2) + '</b>개', val: cells * 2 }
        ],
        '가장 많이 쌓으려면 모든 자리에 3개씩 놓습니다.',
        '■ ' + cells + '자리 × 3개 = ' + answer + '개');
    }

    function gSpaceLayers() {
      var U = UNITS[2];
      var on = rint(4, 7), per = rint(2, 3);
      var grid = randGrid(3, 3, on);
      var total = on * per;
      return build(U,
        '<p>아래는 쌓기나무를 <b>위에서 본 모양</b>입니다. ■가 있는 자리마다 똑같이 ' + per + '개씩 쌓았을 때, 쌓기나무는 모두 몇 개입니까?</p>' + gridHTML(grid),
        { html: '<b>' + total + '</b>개', val: total },
        [
          { html: '<b>' + (on + per) + '</b>개', val: on + per },
          { html: '<b>' + (total + per) + '</b>개', val: total + per },
          { html: '<b>' + (total - per) + '</b>개', val: total - per },
          { html: '<b>' + (on * 9) + '</b>개', val: on * 9 }
        ],
        '■가 있는 자리의 수를 세고, 자리마다 쌓은 개수를 곱합니다.',
        '■ ' + on + '자리 × ' + per + '개 = ' + total + '개');
    }

    function gSpaceFloors() {
      var U = UNITS[2];
      var f1 = rint(6, 12), f2 = rint(3, 7), f3 = rint(1, 3);
      var total = f1 + f2 + f3;
      return build(U,
        '<p>쌓기나무를 1층에 ' + f1 + '개, 2층에 ' + f2 + '개, 3층에 ' + f3 + '개 쌓았습니다. 쌓기나무는 모두 몇 개입니까?</p>',
        { html: '<b>' + total + '</b>개', val: total },
        [
          { html: '<b>' + f1 + '</b>개', val: f1 },
          { html: '<b>' + (f1 + f2) + '</b>개', val: f1 + f2 },
          { html: '<b>' + (total + 2) + '</b>개', val: total + 2 },
          { html: '<b>' + (f1 * f2) + '</b>개', val: f1 * f2 }
        ],
        '층별로 쌓은 개수를 모두 더합니다.',
        f1 + ' + ' + f2 + ' + ' + f3 + ' = ' + total + '개');
    }

    function gSpaceCube() {
      var U = UNITS[2];
      var n = rint(2, 5);
      var total = n * n * n;
      return build(U,
        '<p>한 모서리에 쌓기나무를 ' + n + '개씩 놓아 정육면체를 만들려고 합니다. 쌓기나무는 모두 몇 개 필요합니까?</p>',
        { html: '<b>' + total + '</b>개', val: total },
        [
          { html: '<b>' + (n * n) + '</b>개', val: n * n },
          { html: '<b>' + (n * 12) + '</b>개', val: n * 12 },
          { html: '<b>' + (n * 6) + '</b>개', val: n * 6 },
          { html: '<b>' + (n * n + n) + '</b>개', val: n * n + n }
        ],
        '정육면체는 가로·세로·높이에 놓인 개수를 모두 곱합니다.',
        n + ' × ' + n + ' × ' + n + ' = ' + total + '개');
    }

    function gSpaceMin() {
      var U = UNITS[2];
      var on = rint(4, 8);
      var grid = randGrid(3, 3, on);
      return build(U,
        '<p>아래는 쌓기나무를 <b>위에서 본 모양</b>입니다. 이 모양이 되도록 쌓기나무를 <b>가장 적게</b> 사용할 때, 쌓기나무는 모두 몇 개입니까?</p>' + gridHTML(grid),
        { html: '<b>' + on + '</b>개', val: on },
        [
          { html: '<b>' + (on + 1) + '</b>개', val: on + 1 },
          { html: '<b>' + (on + 3) + '</b>개', val: on + 3 },
          { html: '<b>' + (on * 2) + '</b>개', val: on * 2 },
          { html: '<b>9</b>개', val: 9 }
        ],
        '위에서 본 모양의 ■ 자리마다 1개씩만 놓으면 가장 적습니다.',
        '■ ' + on + '자리 × 1개 = ' + on + '개');
    }

    function gSpaceConcept() {
      var U = UNITS[2];
      var items = [
        { q: '쌓기나무를 <b>앞에서 본 모양</b>과 <b>위에서 본 모양</b>을 함께 보면 알 수 있는 것은 무엇입니까?',
          c: '쌓기나무의 전체 개수와 쌓은 모양', w: ['쌓기나무의 색깔', '쌓기나무의 무게', '쌓기나무를 쌓은 순서'],
          h: '여러 방향에서 본 모양을 함께 보면 입체의 모양을 짐작할 수 있습니다.',
          s: '앞에서 본 모양과 위에서 본 모양을 함께 보면 쌓기나무의 개수와 쌓은 모양을 알 수 있습니다.' },
        { q: '쌓기나무로 만든 모양을 <b>옆에서만</b> 보았을 때 알 수 <b>없는</b> 것은 무엇입니까?',
          c: '쌓기나무의 전체 개수', w: ['가장 높이 쌓은 층의 수', '옆에서 보이는 칸의 수', '쌓기나무를 쌓은 높이'],
          h: '옆에서 본 모양에는 뒤쪽에 숨은 쌓기나무가 있을 수 있습니다.',
          s: '옆에서 본 모양만으로는 보이지 않는 쌓기나무가 있어 전체 개수를 알 수 없습니다.' },
        { q: '쌓기나무를 <b>위에서 본 모양</b>만으로 알 수 있는 것은 무엇입니까?',
          c: '바닥에 놓인 쌓기나무의 자리', w: ['각 자리에 쌓은 높이', '쌓기나무의 전체 개수', '앞에서 본 모양'],
          h: '위에서 보면 바닥의 자리만 보입니다.',
          s: '위에서 본 모양으로는 바닥에 놓인 자리만 알 수 있고 높이는 알 수 없습니다.' }
      ];
      var item = items[rint(0, items.length - 1)];
      return concept(U, '<p>' + item.q + '</p>', item.c, item.w, item.h, item.s);
    }

    function gSpaceLayerDifference() {
      var U = UNITS[2];
      var n1 = rint(3, 9), n2 = rint(1, n1 - 1);
      var diff = n1 - n2;
      return build(U,
        '<p>첫 번째 층에 쌓기나무가 ' + n1 + '개 있고, 두 번째 층에 ' + n2 + '개 있습니다. 두 층의 차이는 몇 개입니까?</p>',
        { html: '<b>' + diff + '</b>개', val: diff },
        [
          { html: '<b>' + (n1 + n2) + '</b>개', val: n1 + n2 },
          { html: '<b>' + n1 + '</b>개', val: n1 },
          { html: '<b>' + n2 + '</b>개', val: n2 },
          { html: '<b>' + (diff + 2) + '</b>개', val: diff + 2 }
        ],
        '큰 수에서 작은 수를 빼면 차이를 구할 수 있습니다.',
        n1 + ' - ' + n2 + ' = ' + diff + '개');
    }

    function gSpaceTopViewPosition() {
      var U = UNITS[2];
      var cols = 3, rows = 3;
      var g = randGrid(cols, rows, rint(5, 7));
      var answer = gridFloor(g, 1);
      return build(U,
        '<p>다음 위에서 본 모양에서 ■이 표시된 자리는 몇 개입니까?</p>' + gridHTML(g),
        { html: '<b>' + answer + '</b>개', val: answer },
        [
          { html: '<b>' + (answer + 1) + '</b>개', val: answer + 1 },
          { html: '<b>' + (answer - 1) + '</b>개', val: answer - 1 },
          { html: '<b>' + (answer * 2) + '</b>개', val: answer * 2 },
          { html: '<b>9</b>개', val: 9 }
        ],
        '위에서 본 모양에서 ■로 표시된 칸을 직접 세어야 합니다.',
        '■로 표시된 칸은 모두 ' + answer + '개입니다.');
    }

    function gSpaceHiddenCubes() {
      var U = UNITS[2];
      var cols = 3, rows = 2;
      var g = randHeights(cols, rows);
      var visible = gridFront(g, cols);
      var total = gridTotal(g);
      var hidden = total - visible;
      return build(U,
        '<p>아래 표의 쌓기나무를 앞에서 보았을 때 보이는 정사각형은 ' + visible + '개입니다. 전체 쌓기나무 중 앞에서 보이지 않는 쌓기나무는 몇 개입니까?</p>' + gridHTML(g, true),
        { html: '<b>' + hidden + '</b>개', val: hidden },
        [
          { html: '<b>' + total + '</b>개', val: total },
          { html: '<b>' + visible + '</b>개', val: visible },
          { html: '<b>' + (hidden + 1) + '</b>개', val: hidden + 1 },
          { html: '<b>' + (hidden > 0 ? hidden - 1 : hidden + 2) + '</b>개', val: hidden > 0 ? hidden - 1 : hidden + 2 }
        ],
        '전체 개수에서 앞에서 보이는 개수를 빼면 보이지 않는 개수를 구할 수 있습니다.',
        '전체 ' + total + '개 - 앞에서 보이는 ' + visible + '개 = ' + hidden + '개');
    }

    /* ======================================================================
       단원 4. 비례식과 비례배분
       ====================================================================== */
    function gRatioProperty() {
      var U = UNITS[3];
      var a = rint(2, 9), b = rint(2, 9), k = rint(2, 6);
      while (a === b) b = rint(2, 9);
      return build(U,
        '<p>비 ' + a + ' : ' + b + '의 전항과 후항을 각각 ' + k + '배 한 비는?</p>',
        { html: (a * k) + ' : ' + (b * k), val: (a * k) * 100 + b * k },
        [
          { html: (a + k) + ' : ' + (b + k), val: (a + k) * 100 + b + k },
          { html: (a * k) + ' : ' + b, val: (a * k) * 100 + b },
          { html: a + ' : ' + (b * k), val: a * 100 + b * k },
          { html: (a * k) + ' : ' + (b * k + k), val: (a * k) * 100 + b * k + k }
        ],
        '비의 전항과 후항에 같은 수를 곱해도 비의 값은 변하지 않습니다.',
        a + ' : ' + b + ' = ' + (a * k) + ' : ' + (b * k));
    }

    function gRatioSimplest() {
      var U = UNITS[3];
      var a = rint(2, 9), b = rint(2, 9), k = rint(2, 8);
      while (a === b) b = rint(2, 9);
      var g = gcd(a, b), sa = a / g, sb = b / g;
      var A = a * k, B = b * k;
      return build(U,
        '<p>다음 비를 가장 간단한 자연수의 비로 나타내면?</p><div class="ratio-line">' + A + ' : ' + B + '</div>',
        { html: sa + ' : ' + sb, val: sa * 100 + sb },
        [
          { html: sb + ' : ' + sa, val: sb * 100 + sa },
          { html: (sa + 1) + ' : ' + sb, val: (sa + 1) * 100 + sb },
          { html: sa + ' : ' + (sb + 1), val: sa * 100 + sb + 1 },
          { html: (sa * 2) + ' : ' + sb, val: sa * 200 + sb }
        ],
        '두 수를 최대공약수로 나누면 가장 간단한 자연수의 비가 됩니다.',
        A + ' : ' + B + ' = ' + sa + ' : ' + sb);
    }

    function gRatioDecimal() {
      var U = UNITS[3];
      var a10 = rint(2, 9), b10 = rint(10, 45);
      var g = gcd(a10, b10);
      var sa = a10 / g, sb = b10 / g;
      var a = a10 / 10, b = b10 / 10;
      return build(U,
        '<p>다음 비를 가장 간단한 자연수의 비로 나타내면?</p><div class="ratio-line">' + num(a) + ' : ' + num(b) + '</div>',
        { html: sa + ' : ' + sb, val: sa * 1000 + sb },
        [
          { html: sb + ' : ' + sa, val: sb * 1000 + sa },
          { html: (sa + 1) + ' : ' + sb, val: (sa + 1) * 1000 + sb },
          { html: sa + ' : ' + (sb + 1), val: sa * 1000 + sb + 1 },
          { html: (sa * 2) + ' : ' + (sb * 2), val: sa * 2000 + sb * 2 }
        ],
        '소수의 비는 두 수에 10을 곱해 자연수의 비로 바꾼 뒤 간단히 합니다.',
        num(a) + ' : ' + num(b) + ' = ' + a10 + ' : ' + b10 + ' = ' + sa + ' : ' + sb);
    }

    function gRatioFraction() {
      var U = UNITS[3];
      var a = randProper(), b = randProper();
      var A = a.n * b.d, B = a.d * b.n;   /* a/b : c/d => a*d : b*c */
      var g = gcd(A, B);
      var sa = A / g, sb = B / g;
      return build(U,
        '<p>다음 비를 가장 간단한 자연수의 비로 나타내면?</p><div class="ratio-line">' + frN(a.n, a.d) + ' : ' + frN(b.n, b.d) + '</div>',
        { html: sa + ' : ' + sb, val: sa * 1000 + sb },
        [
          { html: sb + ' : ' + sa, val: sb * 1000 + sa },
          { html: (a.n * b.n) + ' : ' + (a.d * b.d), val: (a.n * b.n) * 1000 + a.d * b.d },
          { html: (sa + 1) + ' : ' + sb, val: (sa + 1) * 1000 + sb },
          { html: sa + ' : ' + (sb + 1), val: sa * 1000 + sb + 1 }
        ],
        '분수의 비는 두 분모의 곱을 곱해 자연수의 비로 바꿉니다.',
        frN(a.n, a.d) + ' : ' + frN(b.n, b.d) + ' = ' + A + ' : ' + B + ' = ' + sa + ' : ' + sb);
    }

    function gProportionBlank() {
      var U = UNITS[3];
      var a = rint(2, 8), b = rint(2, 8), k = rint(2, 6);
      while (a === b) b = rint(2, 8);
      var c = a * k, d = b * k;
      return build(U,
        '<p>비례식 ' + a + ' : ' + b + ' = ' + c + ' : □ 가 성립할 때, □에 알맞은 수는?</p>',
        { html: '<b>' + d + '</b>', val: d },
        [
          { html: '<b>' + (d + b) + '</b>', val: d + b },
          { html: '<b>' + (d - 1) + '</b>', val: d - 1 },
          { html: '<b>' + (c + a) + '</b>', val: c + a },
          { html: '<b>' + (a + b + c) + '</b>', val: a + b + c }
        ],
        '비례식에서 외항의 곱과 내항의 곱은 같습니다.',
        a + ' × □ = ' + b + ' × ' + c + ' → □ = ' + d);
    }

    function gProportionBlank2() {
      var U = UNITS[3];
      var a = rint(2, 9), b = rint(2, 9), k = rint(2, 6);
      while (a === b) b = rint(2, 9);
      var c = a * k, d = b * k;
      return build(U,
        '<p>비례식 ' + a + ' : □ = ' + c + ' : ' + d + ' 가 성립할 때, □에 알맞은 수는?</p>',
        { html: '<b>' + b + '</b>', val: b },
        [
          { html: '<b>' + (b + 1) + '</b>', val: b + 1 },
          { html: '<b>' + (b - 1) + '</b>', val: b - 1 },
          { html: '<b>' + (a * c) + '</b>', val: a * c },
          { html: '<b>' + (d + a) + '</b>', val: d + a }
        ],
        '비례식의 성질을 이용해 식을 세웁니다.',
        a + ' × ' + d + ' = □ × ' + c + ' → □ = ' + b);
    }

    function gProportionShift() {
      var U = UNITS[3];
      var a = rint(4, 12), k = rint(1, a - 2), b = rint(2, 9);
      var m = rint(2, 5), c = a * m, d = b * m;
      var answer = a - k;
      return build(U,
        '<p>비례식 (□ + ' + k + ') : ' + b + ' = ' + c + ' : ' + d + ' 가 성립할 때, □에 알맞은 수는?</p>',
        { html: '<b>' + answer + '</b>', val: answer },
        [
          { html: '<b>' + a + '</b>', val: a },
          { html: '<b>' + (answer + k + k) + '</b>', val: answer + k + k },
          { html: '<b>' + (answer + 1) + '</b>', val: answer + 1 },
          { html: '<b>' + (k) + '</b>', val: k }
        ],
        '먼저 (□ + ' + k + ')의 값을 구한 뒤 ' + k + '을 뺍니다.',
        '(□ + ' + k + ') : ' + b + ' = ' + c + ' : ' + d + ' → □ + ' + k + ' = ' + a + ' → □ = ' + answer);
    }

    function gProportionProduct() {
      var U = UNITS[3];
      var a = rint(2, 9), b = rint(2, 9), m = rint(2, 5);
      while (a === b) b = rint(2, 9);
      var c = a * m, d = b * m;
      var prod = a * d;
      return build(U,
        '<p>비례식 ' + a + ' : ' + b + ' = ' + c + ' : ' + d + ' 에서 <b>외항의 곱</b>과 <b>내항의 곱</b>은 각각 얼마입니까?</p>',
        { html: '모두 <b>' + prod + '</b>', val: prod },
        [
          { html: '모두 <b>' + (a * c) + '</b>', val: a * c },
          { html: '모두 <b>' + (b * d) + '</b>', val: b * d },
          { html: '모두 <b>' + (a * b) + '</b>', val: a * b },
          { html: '모두 <b>' + (a + b + c + d) + '</b>', val: a + b + c + d }
        ],
        '비례식에서 외항의 곱과 내항의 곱은 항상 같습니다.',
        '외항의 곱 ' + a + ' × ' + d + ' = ' + prod + ', 내항의 곱 ' + b + ' × ' + c + ' = ' + prod + ' 로 같습니다.');
    }

    function gDistribute() {
      var U = UNITS[3];
      if (Math.random() < 0.5) {
        var a = rint(2, 5), b = rint(2, 5);
        var unit = rint(3, 8);
        var total = (a + b) * unit;
        var big = Math.max(a, b) * unit;
        return build(U,
          '<p>구슬 ' + total + '개를 ' + a + ' : ' + b + '의 비로 나누었습니다. 더 많이 가진 쪽은 몇 개를 받았습니까?</p>',
          { html: '<b>' + big + '</b>개', val: big },
          [
            { html: '<b>' + (Math.min(a, b) * unit) + '</b>개', val: Math.min(a, b) * unit },
            { html: '<b>' + Math.floor(total / 2) + '</b>개', val: Math.floor(total / 2) },
            { html: '<b>' + (big + unit) + '</b>개', val: big + unit },
            { html: '<b>' + total + '</b>개', val: total }
          ],
          '비의 합을 구해 1개의 크기를 구한 뒤, 큰 쪽의 몫을 계산합니다.',
          '1개 = ' + total + ' ÷ ' + (a + b) + ' = ' + unit + '개 → ' + Math.max(a, b) + ' × ' + unit + ' = ' + big + '개');
      }
      var a1 = rint(1, 4), b1 = rint(2, 6), c1 = rint(2, 7);
      var parts = a1 + b1 + c1;
      var unitAmt = rint(3, 9) * 1000;
      var total2 = parts * unitAmt;
      var biggest = Math.max(a1, b1, c1) * unitAmt;
      return build(U,
        '<p>돈 ' + total2 + '원을 세 사람 A, B, C에게 ' + a1 + ' : ' + b1 + ' : ' + c1 + '의 비로 나누어 주려고 합니다. 가장 많이 받는 사람이 받는 돈은 얼마입니까?</p>',
        { html: '<b>' + biggest + '</b>원', val: biggest },
        [
          { html: '<b>' + (unitAmt * (parts - 1)) + '</b>원', val: unitAmt * (parts - 1) },
          { html: '<b>' + Math.floor(total2 / parts) + '</b>원', val: Math.floor(total2 / parts) },
          { html: '<b>' + (biggest + unitAmt) + '</b>원', val: biggest + unitAmt },
          { html: '<b>' + (total2 - unitAmt) + '</b>원', val: total2 - unitAmt }
        ],
        '전체를 비의 합으로 나눈 1개의 크기를 먼저 구합니다.',
        '비의 합 ' + parts + ', 1개 ' + unitAmt + '원 → 가장 큰 몫 ' + biggest + '원');
    }

    function gDistributeRect() {
      var U = UNITS[3];
      var a = rint(2, 6), b = rint(2, 6);
      while (a === b) b = rint(2, 6);
      var unit = rint(2, 6);
      var w = a * unit, h = b * unit;
      var perim = 2 * (w + h);
      return build(U,
        '<p>가로와 세로의 비가 ' + a + ' : ' + b + '이고 둘레가 ' + perim + ' cm인 직사각형이 있습니다. 이 직사각형의 <b>가로</b>는 몇 cm입니까?</p>',
        { html: '<b>' + w + '</b> cm', val: w },
        [
          { html: '<b>' + h + '</b> cm', val: h },
          { html: '<b>' + (w + h) + '</b> cm', val: w + h },
          { html: '<b>' + perim + '</b> cm', val: perim },
          { html: '<b>' + (w + unit) + '</b> cm', val: w + unit }
        ],
        '둘레의 절반이 (가로 + 세로)입니다. 그 값을 비로 나눕니다.',
        '가로 + 세로 = ' + perim + ' ÷ 2 = ' + (w + h) + ' cm → ' + a + ' : ' + b + '로 나누면 가로는 ' + w + ' cm');
    }

    function gDistributeTime() {
      var U = UNITS[3];
      var a = rint(2, 5), b = rint(2, 5);
      var unit = rint(5, 15);
      var total = (a + b) * unit;
      var big = Math.max(a, b) * unit;
      return build(U,
        '<p>' + total + '분 동안 공부와 운동을 ' + a + ' : ' + b + '의 비로 나누어 하려고 합니다. 더 오래 하는 쪽은 몇 분입니까?</p>',
        { html: '<b>' + big + '</b>분', val: big },
        [
          { html: '<b>' + (Math.min(a, b) * unit) + '</b>분', val: Math.min(a, b) * unit },
          { html: '<b>' + Math.floor(total / 2) + '</b>분', val: Math.floor(total / 2) },
          { html: '<b>' + (big + unit) + '</b>분', val: big + unit },
          { html: '<b>' + total + '</b>분', val: total }
        ],
        '비의 합으로 나누어 1개의 크기를 구합니다.',
        '1개 = ' + total + ' ÷ ' + (a + b) + ' = ' + unit + '분 → ' + Math.max(a, b) + ' × ' + unit + ' = ' + big + '분');
    }

    function gRatioCompare() {
      var U = UNITS[3];
      var k = rint(2, 5);
      var a = rint(2, 8), b = rint(2, 8);
      while (a === b) b = rint(2, 8);
      var p = a / b, q = (a + k) / (b + k);
      var correct = p > q ? a + ' : ' + b : (a + k) + ' : ' + (b + k);
      var wrongs = p > q
        ? [(a + k) + ' : ' + (b + k), b + ' : ' + a, (a + k + 1) + ' : ' + (b + k)]
        : [a + ' : ' + b, b + ' : ' + a, (a + k) + ' : ' + (b + k + 1)];
      return concept(U,
        '<p>다음 두 비 중 <b>값이 더 큰 비</b>는 어느 것입니까? ' + a + ' : ' + b + ', ' + (a + k) + ' : ' + (b + k) + '</p>',
        correct, wrongs,
        '전항을 후항으로 나누어 비의 값을 비교합니다.',
        a + ' ÷ ' + b + '와 ' + (a + k) + ' ÷ ' + (b + k) + '을 비교하면 ' + correct + '의 값이 더 큽니다.');
    }

    function gRatioFindOriginal() {
      var U = UNITS[3];
      var a = rint(2, 6), b = rint(2, 6);
      while (a === b) b = rint(2, 6);
      var unit = rint(3, 9);
      var A = a * unit, B = b * unit;
      var total = A + B;
      return build(U,
        '<p>A와 B의 비가 ' + a + ' : ' + b + '이고 A와 B의 합이 ' + total + '일 때, A는 얼마입니까?</p>',
        { html: '<b>' + A + '</b>', val: A },
        [
          { html: '<b>' + B + '</b>', val: B },
          { html: '<b>' + unit + '</b>', val: unit },
          { html: '<b>' + (A + unit) + '</b>', val: A + unit },
          { html: '<b>' + (B - unit) + '</b>', val: B - unit }
        ],
        '비의 합으로 전체를 나눈 뒤 전항에 해당하는 몫을 구합니다.',
        '1개 = ' + total + ' ÷ ' + (a + b) + ' = ' + unit + ' → A = ' + A);
    }

    function gRatioScaleWord() {
      var U = UNITS[3];
      var real = rint(3, 9), map = rint(1, 3);
      var length = rint(4, 12);
      var answer = real * length;
      return build(U,
        '<p>지도에서 ' + map + ' cm가 실제로 ' + real + ' km를 나타냅니다. 지도에서 ' + (length * map) + ' cm인 두 장소 사이의 실제 거리는 몇 km입니까?</p>',
        { html: '<b>' + answer + '</b> km', val: answer },
        [
          { html: '<b>' + (length + real) + '</b> km', val: length + real },
          { html: '<b>' + (answer + real) + '</b> km', val: answer + real },
          { html: '<b>' + length + '</b> km', val: length },
          { html: '<b>' + (answer - real) + '</b> km', val: answer - real }
        ],
        '지도 길이와 실제 거리의 비를 이용해 1 cm가 나타내는 실제 거리를 구합니다.',
        (length * map) + ' cm = ' + length + ' × ' + map + ' cm이므로 실제 거리는 ' + answer + ' km입니다.');
    }

    /* ======================================================================
       단원 5. 원의 넓이
       ====================================================================== */
    function gCircumference() {
      var U = UNITS[4];
      var r = rint(2, 12), d = r * 2;
      var c = round2(d * PI);
      return build(U,
        '<p>지름이 ' + d + ' cm인 원의 원주는 몇 cm입니까? (원주율 3.14)</p>',
        { html: '<b>' + num(c) + '</b> cm', val: c },
        [
          { html: '<b>' + num(round2(r * PI)) + '</b> cm', val: round2(r * PI) },
          { html: '<b>' + num(round2(d * 3.1)) + '</b> cm', val: round2(d * 3.1) },
          { html: '<b>' + num(round2(r * r * PI)) + '</b> cm', val: round2(r * r * PI) },
          { html: '<b>' + num(round2(d * 2 * PI)) + '</b> cm', val: round2(d * 2 * PI) }
        ],
        '원주 = 지름 × 원주율 입니다.',
        d + ' × 3.14 = ' + num(c) + ' cm');
    }

    function gCircleArea() {
      var U = UNITS[4];
      var r = rint(2, 12);
      var a = round2(r * r * PI);
      return build(U,
        '<p>반지름이 ' + r + ' cm인 원의 넓이는 몇 cm²입니까? (원주율 3.14)</p>',
        { html: '<b>' + num(a) + '</b> cm²', val: a },
        [
          { html: '<b>' + num(round2(r * PI)) + '</b> cm²', val: round2(r * PI) },
          { html: '<b>' + num(round2(r * 2 * PI)) + '</b> cm²', val: round2(r * 2 * PI) },
          { html: '<b>' + num(round2(r * r * 3.1)) + '</b> cm²', val: round2(r * r * 3.1) },
          { html: '<b>' + num(round2(r * r * PI * 2)) + '</b> cm²', val: round2(r * r * PI * 2) }
        ],
        '원의 넓이 = 반지름 × 반지름 × 원주율 입니다.',
        r + ' × ' + r + ' × 3.14 = ' + num(a) + ' cm²');
    }

    function gCirclePi3() {
      var U = UNITS[4];
      var r = rint(2, 12);
      if (Math.random() < 0.5) {
        var c = r * 2 * 3;
        return build(U,
          '<p>원주율을 3으로 할 때, 지름이 ' + (r * 2) + ' cm인 원의 원주는 몇 cm입니까?</p>',
          { html: '<b>' + c + '</b> cm', val: c },
          [
            { html: '<b>' + (r * 3) + '</b> cm', val: r * 3 },
            { html: '<b>' + round2(r * 2 * 3.14) + '</b> cm', val: round2(r * 2 * 3.14) },
            { html: '<b>' + (r * r * 3) + '</b> cm', val: r * r * 3 },
            { html: '<b>' + (r * 2 * 2 * 3) + '</b> cm', val: r * 2 * 2 * 3 }
          ],
          '원주 = 지름 × 원주율 입니다.',
          (r * 2) + ' × 3 = ' + c + ' cm');
      }
      var area = r * r * 3;
      return build(U,
        '<p>원주율을 3으로 할 때, 반지름이 ' + r + ' cm인 원의 넓이는 몇 cm²입니까?</p>',
        { html: '<b>' + area + '</b> cm²', val: area },
        [
          { html: '<b>' + round2(r * r * 3.14) + '</b> cm²', val: round2(r * r * 3.14) },
          { html: '<b>' + (r * 2 * 3) + '</b> cm²', val: r * 2 * 3 },
          { html: '<b>' + (r * 3) + '</b> cm²', val: r * 3 },
          { html: '<b>' + (r * r * 3 * 2) + '</b> cm²', val: r * r * 3 * 2 }
        ],
        '원의 넓이 = 반지름 × 반지름 × 원주율 입니다.',
        r + ' × ' + r + ' × 3 = ' + area + ' cm²');
    }

    function gCircumferenceToRadius() {
      var U = UNITS[4];
      var r = rint(2, 12);
      var c = round2(r * 2 * PI);
      return build(U,
        '<p>원주가 ' + num(c) + ' cm인 원의 반지름은 몇 cm입니까? (원주율 3.14)</p>',
        { html: '<b>' + r + '</b> cm', val: r },
        [
          { html: '<b>' + (r * 2) + '</b> cm', val: r * 2 },
          { html: '<b>' + num(round2(c / PI)) + '</b> cm', val: round2(c / PI) },
          { html: '<b>' + (r + 2) + '</b> cm', val: r + 2 },
          { html: '<b>' + num(round2(c / 2)) + '</b> cm', val: round2(c / 2) }
        ],
        '원주 ÷ 원주율 = 지름, 지름 ÷ 2 = 반지름입니다.',
        num(c) + ' ÷ 3.14 = ' + (r * 2) + ' cm → 반지름은 ' + r + ' cm');
    }

    function gCircumferenceToArea() {
      var U = UNITS[4];
      var r = rint(2, 10);
      var c = round2(r * 2 * PI);
      var a = round2(r * r * PI);
      return build(U,
        '<p>원주가 ' + num(c) + ' cm인 원의 넓이는 몇 cm²입니까? (원주율 3.14)</p>',
        { html: '<b>' + num(a) + '</b> cm²', val: a },
        [
          { html: '<b>' + num(round2(r * r * PI * 2)) + '</b> cm²', val: round2(r * r * PI * 2) },
          { html: '<b>' + num(round2(r * PI)) + '</b> cm²', val: round2(r * PI) },
          { html: '<b>' + num(round2((r * 2) * (r * 2) * PI)) + '</b> cm²', val: round2((r * 2) * (r * 2) * PI) },
          { html: '<b>' + num(round2(r * r * 3.1)) + '</b> cm²', val: round2(r * r * 3.1) }
        ],
        '먼저 반지름을 구한 뒤 원의 넓이를 계산합니다.',
        num(c) + ' ÷ 3.14 ÷ 2 = ' + r + ' cm → ' + r + ' × ' + r + ' × 3.14 = ' + num(a) + ' cm²');
    }

    function gHalfCircle() {
      var U = UNITS[4];
      var r = rint(2, 10);
      var a = round2(r * r * PI / 2);
      return build(U,
        '<p>반지름이 ' + r + ' cm인 반원의 넓이는 몇 cm²입니까? (원주율 3.14)</p>',
        { html: '<b>' + num(a) + '</b> cm²', val: a },
        [
          { html: '<b>' + num(round2(r * r * PI)) + '</b> cm²', val: round2(r * r * PI) },
          { html: '<b>' + num(round2(r * PI / 2)) + '</b> cm²', val: round2(r * PI / 2) },
          { html: '<b>' + num(round2(r * r * PI / 4)) + '</b> cm²', val: round2(r * r * PI / 4) },
          { html: '<b>' + num(round2(r * 2 * PI / 2)) + '</b> cm²', val: round2(r * 2 * PI / 2) }
        ],
        '반원의 넓이는 원의 넓이를 2로 나눈 값입니다.',
        r + ' × ' + r + ' × 3.14 ÷ 2 = ' + num(a) + ' cm²');
    }

    function gQuarterCircle() {
      var U = UNITS[4];
      var r = rint(2, 10);
      var a = round2(r * r * PI / 4);
      return build(U,
        '<p>반지름이 ' + r + ' cm인 사분원의 넓이는 몇 cm²입니까? (원주율 3.14)</p>',
        { html: '<b>' + num(a) + '</b> cm²', val: a },
        [
          { html: '<b>' + num(round2(r * r * PI / 2)) + '</b> cm²', val: round2(r * r * PI / 2) },
          { html: '<b>' + num(round2(r * r * PI)) + '</b> cm²', val: round2(r * r * PI) },
          { html: '<b>' + num(round2(r * PI / 4)) + '</b> cm²', val: round2(r * PI / 4) },
          { html: '<b>' + num(round2(r * 2 * PI / 4)) + '</b> cm²', val: round2(r * 2 * PI / 4) }
        ],
        '사분원의 넓이는 원의 넓이를 4로 나눈 값입니다.',
        r + ' × ' + r + ' × 3.14 ÷ 4 = ' + num(a) + ' cm²');
    }

    function gDonut() {
      var U = UNITS[4];
      var R = rint(5, 12), r = rint(2, R - 1);
      var a = round2((R * R - r * r) * PI);
      return build(U,
        '<p>큰 원의 반지름이 ' + R + ' cm, 작은 원의 반지름이 ' + r + ' cm인 색칠한 부분(도넛 모양)의 넓이는 몇 cm²입니까? (원주율 3.14)</p>',
        { html: '<b>' + num(a) + '</b> cm²', val: a },
        [
          { html: '<b>' + num(round2((R - r) * (R - r) * PI)) + '</b> cm²', val: round2((R - r) * (R - r) * PI) },
          { html: '<b>' + num(round2((R * R + r * r) * PI)) + '</b> cm²', val: round2((R * R + r * r) * PI) },
          { html: '<b>' + num(round2((R * R - r * r) * 3.1)) + '</b> cm²', val: round2((R * R - r * r) * 3.1) },
          { html: '<b>' + num(round2((R - r) * PI)) + '</b> cm²', val: round2((R - r) * PI) }
        ],
        '큰 원의 넓이에서 작은 원의 넓이를 뺍니다.',
        '(' + R + ' × ' + R + ' − ' + r + ' × ' + r + ') × 3.14 = ' + num(a) + ' cm²');
    }

    function gSquareCircle() {
      var U = UNITS[4];
      var s = rint(4, 14) * 2;
      var hc = round2(s * s - (s / 2) * (s / 2) * PI);
      return build(U,
        '<p>한 변이 ' + s + ' cm인 정사각형 안에 지름이 ' + s + ' cm인 원이 있습니다. 정사각형에서 원을 뺀 색칠한 부분의 넓이는 몇 cm²입니까? (원주율 3.14)</p>',
        { html: '<b>' + num(hc) + '</b> cm²', val: hc },
        [
          { html: '<b>' + num(round2(s * s)) + '</b> cm²', val: round2(s * s) },
          { html: '<b>' + num(round2((s / 2) * (s / 2) * PI)) + '</b> cm²', val: round2((s / 2) * (s / 2) * PI) },
          { html: '<b>' + num(round2(s * s - (s / 2) * (s / 2) * 3.1)) + '</b> cm²', val: round2(s * s - (s / 2) * (s / 2) * 3.1) },
          { html: '<b>' + num(round2(s * 4 - s * PI)) + '</b> cm²', val: round2(s * 4 - s * PI) }
        ],
        '정사각형의 넓이에서 원의 넓이를 뺍니다. 원의 반지름은 한 변의 절반입니다.',
        s + ' × ' + s + ' − ' + (s / 2) + ' × ' + (s / 2) + ' × 3.14 = ' + num(hc) + ' cm²');
    }

    function gCircleOutsideArc() {
      var U = UNITS[4];
      var r = rint(3, 10);
      var arc = round2(r * PI);
      var perimeter = round2(r * 2 + arc);
      return build(U,
        '<p>반지름이 ' + r + ' cm인 반원의 호의 길이와 지름의 합은 몇 cm입니까? (원주율 3.14)</p>',
        { html: '<b>' + num(perimeter) + '</b> cm', val: perimeter },
        [
          { html: '<b>' + num(arc) + '</b> cm', val: arc },
          { html: '<b>' + num(round2(r * PI)) + '</b> cm', val: round2(r * PI) },
          { html: '<b>' + num(round2(r * 2 * PI + r)) + '</b> cm', val: round2(r * 2 * PI + r) },
          { html: '<b>' + num(round2(r * 2 * 3.1)) + '</b> cm', val: round2(r * 2 * 3.1) }
        ],
        '반원의 호는 원주를 2로 나눈 값입니다. 지름을 더합니다.',
        '호 ' + num(arc) + ' cm + 지름 ' + (r * 2) + ' cm = ' + num(perimeter) + ' cm');
    }

    function gCircleAreaFromDiameter() {
      var U = UNITS[4];
      var d = rint(4, 20) * 2;
      var r = d / 2;
      var area = round2(r * r * PI);
      return build(U,
        '<p>지름이 ' + d + ' cm인 원의 넓이는 몇 cm²입니까? (원주율 3.14)</p>',
        { html: '<b>' + num(area) + '</b> cm²', val: area },
        [
          { html: '<b>' + num(round2(d * d * PI)) + '</b> cm²', val: round2(d * d * PI) },
          { html: '<b>' + num(round2(d * PI)) + '</b> cm²', val: round2(d * PI) },
          { html: '<b>' + num(round2(r * r * 3.1)) + '</b> cm²', val: round2(r * r * 3.1) },
          { html: '<b>' + num(round2(area * 2)) + '</b> cm²', val: round2(area * 2) }
        ],
        '지름을 2로 나누어 반지름을 구한 뒤 넓이를 계산합니다.',
        d + ' ÷ 2 = ' + r + ' cm → ' + r + ' × ' + r + ' × 3.14 = ' + num(area) + ' cm²');
    }

    function gCircleShadedRectangle() {
      var U = UNITS[4];
      var w = rint(5, 12), h = rint(4, 10);
      var dia = Math.min(w, h);
      var r = dia / 2;
      var square = w * h;
      var area = round2(square - r * r * PI);
      return build(U,
        '<p>가로가 ' + w + ' cm, 세로가 ' + h + ' cm인 직사각형 안에 지름이 ' + dia + ' cm인 원이 있습니다. 원을 뺀 나머지 넓이는 몇 cm²입니까? (원주율 3.14)</p>',
        { html: '<b>' + num(area) + '</b> cm²', val: area },
        [
          { html: '<b>' + square + '</b> cm²', val: square },
          { html: '<b>' + num(round2(r * r * PI)) + '</b> cm²', val: round2(r * r * PI) },
          { html: '<b>' + num(round2(area + 10)) + '</b> cm²', val: round2(area + 10) },
          { html: '<b>' + num(round2(square - r * r * 3.1)) + '</b> cm²', val: round2(square - r * r * 3.1) }
        ],
        '직사각형의 넓이에서 원의 넓이를 빼면 됩니다.',
        w + ' × ' + h + ' − ' + r + ' × ' + r + ' × 3.14 = ' + num(area) + ' cm²');
    }

    /* ======================================================================
       단원 6. 원기둥, 원뿔, 구
       ====================================================================== */
    var SOLID_ITEMS = [
      { q: '<b>밑면이 2개</b>이고 옆면이 굽은 면인 입체도형은 무엇입니까?',
        c: '원기둥', w: ['원뿔', '구', '삼각기둥'], h: '위아래로 똑같은 원이 두 개 있습니다.', s: '원기둥은 밑면인 원이 위아래로 2개 있습니다.' },
      { q: '원기둥의 밑면의 수는 몇 개입니까?',
        c: '2개', w: ['1개', '3개', '0개'], h: '위와 아래에 하나씩 있습니다.', s: '원기둥의 밑면은 위와 아래에 하나씩 모두 2개입니다.' },
      { q: '원뿔의 밑면의 수는 몇 개입니까?',
        c: '1개', w: ['2개', '3개', '0개'], h: '아래쪽에만 원이 있습니다.', s: '원뿔의 밑면은 1개입니다.' },
      { q: '원뿔에서 <b>꼭짓점과 밑면의 한 점을 잇는 선분</b>을 무엇이라고 합니까?',
        c: '모선', w: ['높이', '지름', '원주'], h: '옆면을 따라 비스듬히 이어지는 선입니다.', s: '원뿔의 꼭짓점과 밑면의 한 점을 잇는 선분을 모선이라고 합니다.' },
      { q: '원기둥에서 <b>두 밑면 사이의 거리</b>를 무엇이라고 합니까?',
        c: '높이', w: ['모선', '반지름', '지름'], h: '기둥이 얼마나 길쭉한지를 나타냅니다.', s: '원기둥의 두 밑면 사이의 거리가 높이입니다.' },
      { q: '원뿔을 밑면에 <b>평행한 평면</b>으로 자를 때 생기는 단면의 모양은?',
        c: '원', w: ['삼각형', '직사각형', '부채꼴'], h: '밑면과 나란히 자르면 밑면과 같은 모양이 됩니다.', s: '밑면에 평행하게 자르면 단면은 원입니다.' },
      { q: '원기둥을 밑면에 <b>수직인 평면</b>으로 자를 때 생기는 단면의 모양은?',
        c: '직사각형', w: ['원', '삼각형', '부채꼴'], h: '세로로 자르면 네모난 단면이 보입니다.', s: '원기둥을 밑면에 수직으로 자르면 단면은 직사각형입니다.' },
      { q: '원뿔을 <b>꼭짓점을 지나도록</b> 자를 때 생기는 단면의 모양은?',
        c: '삼각형', w: ['원', '직사각형', '부채꼴'], h: '꼭짓점에서 밑면까지 두 변이 생깁니다.', s: '원뿔을 꼭짓점을 지나게 자르면 단면은 삼각형입니다.' },
      { q: '직사각형을 한 변을 축으로 하여 한 바퀴 돌릴 때 생기는 회전체는?',
        c: '원기둥', w: ['원뿔', '구', '반구'], h: '직사각형이 돌면 위아래가 평평한 기둥 모양이 됩니다.', s: '직사각형을 한 변을 축으로 돌리면 원기둥이 됩니다.' },
      { q: '직각삼각형을 한 변(높이)을 축으로 하여 한 바퀴 돌릴 때 생기는 회전체는?',
        c: '원뿔', w: ['원기둥', '구', '도넛 모양'], h: '한 점에서 모여 뾰족한 모양이 됩니다.', s: '직각삼각형을 한 변을 축으로 돌리면 원뿔이 됩니다.' },
      { q: '반원을 지름을 축으로 하여 한 바퀴 돌릴 때 생기는 회전체는?',
        c: '구', w: ['원뿔', '원기둥', '반원기둥'], h: '어느 방향에서 보아도 동그란 모양입니다.', s: '반원을 지름을 축으로 돌리면 구가 됩니다.' },
      { q: '원뿔의 옆면을 펼쳤을 때 나타나는 모양은?',
        c: '부채꼴', w: ['직사각형', '삼각형', '원'], h: '한 점을 중심으로 둥글게 펼쳐집니다.', s: '원뿔의 전개도에서 옆면은 부채꼴입니다.' },
      { q: '원기둥의 옆면을 펼쳤을 때 나타나는 모양은?',
        c: '직사각형', w: ['부채꼴', '원', '삼각형'], h: '곧게 펼치면 네모 모양이 됩니다.', s: '원기둥의 옆면을 펼치면 직사각형이 됩니다.' },
      { q: '구를 어떤 평면으로 잘라도 단면의 모양은 항상 무엇입니까?',
        c: '원', w: ['타원', '삼각형', '직사각형'], h: '어느 방향에서 잘라도 동그란 단면이 나옵니다.', s: '구는 어느 방향으로 잘라도 단면이 원입니다.' },
      { q: '원뿔의 꼭짓점의 개수는 몇 개입니까?',
        c: '1개', w: ['0개', '2개', '3개'], h: '뾰족한 한 점만 있습니다.', s: '원뿔의 꼭짓점은 1개입니다.' },
      { q: '원기둥의 전개도에서 옆면인 직사각형의 <b>가로</b>는 무엇과 같습니까?',
        c: '밑면인 원의 원주', w: ['밑면인 원의 넓이', '원기둥의 높이', '밑면인 원의 반지름'], h: '옆면을 펼치면 밑면의 둘레가 가로가 됩니다.', s: '직사각형의 가로는 밑면인 원의 원주, 세로는 높이와 같습니다.' },
      { q: '원기둥의 전개도에서 옆면인 직사각형의 <b>세로</b>는 무엇과 같습니까?',
        c: '원기둥의 높이', w: ['밑면인 원의 원주', '밑면인 원의 지름', '밑면인 원의 넓이'], h: '세로는 기둥의 길이와 같습니다.', s: '직사각형의 세로는 원기둥의 높이와 같습니다.' }
    ];

    function gSolidConcept() {
      var U = UNITS[5];
      var item = SOLID_ITEMS[rint(0, SOLID_ITEMS.length - 1)];
      return concept(U, '<p>' + item.q + '</p>', item.c, item.w, item.h, item.s);
    }

    function gSolidDiameter() {
      var U = UNITS[5];
      var r = rint(3, 14), d = r * 2;
      return build(U,
        '<p>반지름이 ' + r + ' cm인 구의 지름은 몇 cm입니까?</p>',
        { html: '<b>' + d + '</b> cm', val: d },
        [
          { html: '<b>' + r + '</b> cm', val: r },
          { html: '<b>' + num(round2(r * PI)) + '</b> cm', val: round2(r * PI) },
          { html: '<b>' + (d + 2) + '</b> cm', val: d + 2 },
          { html: '<b>' + num(round2(r * r * PI)) + '</b> cm', val: round2(r * r * PI) }
        ],
        '지름은 반지름의 2배입니다.',
        r + ' × 2 = ' + d + ' cm');
    }

    function gSolidBaseArea() {
      var U = UNITS[5];
      var r = rint(2, 10), dia = r * 2;
      var a = round2(r * r * PI);
      return build(U,
        '<p>밑면의 지름이 ' + dia + ' cm인 원뿔이 있습니다. 밑면인 원의 넓이는 몇 cm²입니까? (원주율 3.14)</p>',
        { html: '<b>' + num(a) + '</b> cm²', val: a },
        [
          { html: '<b>' + num(round2(dia * PI)) + '</b> cm²', val: round2(dia * PI) },
          { html: '<b>' + num(round2(dia * dia * PI)) + '</b> cm²', val: round2(dia * dia * PI) },
          { html: '<b>' + num(round2(r * PI)) + '</b> cm²', val: round2(r * PI) },
          { html: '<b>' + num(round2(r * r * 3.1)) + '</b> cm²', val: round2(r * r * 3.1) }
        ],
        '지름의 절반이 반지름입니다. 넓이 = 반지름 × 반지름 × 원주율',
        '반지름 ' + r + ' cm → ' + r + ' × ' + r + ' × 3.14 = ' + num(a) + ' cm²');
    }

    function gSolidNetWidth() {
      var U = UNITS[5];
      var d = rint(4, 12), h = rint(4, 12);
      var circ = round2(d * PI);
      return build(U,
        '<p>밑면의 지름이 ' + d + ' cm, 높이가 ' + h + ' cm인 원기둥의 전개도에서 옆면인 직사각형의 <b>가로</b>는 몇 cm입니까? (원주율 3.14)</p>',
        { html: '<b>' + num(circ) + '</b> cm', val: circ },
        [
          { html: '<b>' + d + '</b> cm', val: d },
          { html: '<b>' + h + '</b> cm', val: h },
          { html: '<b>' + num(round2(d * 2 * PI)) + '</b> cm', val: round2(d * 2 * PI) },
          { html: '<b>' + num(round2((d / 2) * PI)) + '</b> cm', val: round2((d / 2) * PI) }
        ],
        '직사각형의 가로는 밑면의 원주와 같습니다.',
        d + ' × 3.14 = ' + num(circ) + ' cm');
    }

    function gSolidNetHeight() {
      var U = UNITS[5];
      var d = rint(4, 12), h = rint(3, 15);
      return build(U,
        '<p>어떤 원기둥의 전개도에서 옆면인 직사각형의 세로가 ' + h + ' cm이고 밑면의 지름이 ' + d + ' cm입니다. 이 원기둥의 높이는 몇 cm입니까?</p>',
        { html: '<b>' + h + '</b> cm', val: h },
        [
          { html: '<b>' + d + '</b> cm', val: d },
          { html: '<b>' + num(round2(d * PI)) + '</b> cm', val: round2(d * PI) },
          { html: '<b>' + (h + d) + '</b> cm', val: h + d },
          { html: '<b>' + (h + 2) + '</b> cm', val: h + 2 }
        ],
        '전개도에서 옆면 직사각형의 세로가 원기둥의 높이입니다.',
        '직사각형의 세로 = 원기둥의 높이 = ' + h + ' cm');
    }

    function gSolidSideArea() {
      var U = UNITS[5];
      var d = rint(4, 10), h = rint(4, 12);
      var circ = round2(d * PI);
      var area = round2(circ * h);
      return build(U,
        '<p>밑면의 지름이 ' + d + ' cm, 높이가 ' + h + ' cm인 원기둥의 옆면의 넓이는 몇 cm²입니까? (원주율 3.14)</p>',
        { html: '<b>' + num(area) + '</b> cm²', val: area },
        [
          { html: '<b>' + num(round2(d * h)) + '</b> cm²', val: round2(d * h) },
          { html: '<b>' + num(round2(circ)) + '</b> cm²', val: round2(circ) },
          { html: '<b>' + num(round2((d / 2) * (d / 2) * PI)) + '</b> cm²', val: round2((d / 2) * (d / 2) * PI) },
          { html: '<b>' + num(round2(area + circ)) + '</b> cm²', val: round2(area + circ) }
        ],
        '옆면의 넓이 = 밑면의 원주 × 높이 입니다.',
        num(circ) + ' × ' + h + ' = ' + num(area) + ' cm²');
    }

    function gSolidElements() {
      var U = UNITS[5];
      var items = [
        { q: '원기둥의 모서리의 수는 몇 개입니까?', c: '0개', w: ['1개', '2개', '무수히 많음'], h: '원기둥은 모서리가 없습니다.', s: '원기둥은 두 밑면과 옆면이 만나 곡면을 이루므로 모서리가 없습니다.' },
        { q: '원뿔의 모서리의 수는 몇 개입니까?', c: '1개', w: ['0개', '2개', '무수히 많음'], h: '밑면과 옆면이 만나는 선을 세어 봅니다.', s: '원뿔의 밑면과 옆면이 만나는 원 모양의 모서리는 1개입니다.' },
        { q: '구의 꼭짓점의 수는 몇 개입니까?', c: '0개', w: ['1개', '2개', '무수히 많음'], h: '구에는 뾰족한 부분이 없습니다.', s: '구에는 꼭짓점이 없습니다.' },
        { q: '원기둥의 면의 수는 몇 개입니까?', c: '3개', w: ['1개', '2개', '4개'], h: '밑면 2개와 옆면 1개를 더합니다.', s: '원기둥은 밑면 2개와 옆면 1개로 모두 3개입니다.' }
      ];
      var item = items[rint(0, items.length - 1)];
      return concept(U, '<p>' + item.q + '</p>', item.c, item.w, item.h, item.s);
    }

    function gSolidConeBaseCircumference() {
      var U = UNITS[5];
      var d = rint(4, 12);
      var circumference = round2(d * PI);
      return build(U,
        '<p>밑면의 지름이 ' + d + ' cm인 원뿔이 있습니다. 밑면인 원의 둘레는 몇 cm입니까? (원주율 3.14)</p>',
        { html: '<b>' + num(circumference) + '</b> cm', val: circumference },
        [
          { html: '<b>' + num(round2((d / 2) * PI)) + '</b> cm', val: round2((d / 2) * PI) },
          { html: '<b>' + d + '</b> cm', val: d },
          { html: '<b>' + num(round2(d * d * PI)) + '</b> cm', val: round2(d * d * PI) },
          { html: '<b>' + num(round2(d * 3.1 * 2)) + '</b> cm', val: round2(d * 3.1 * 2) }
        ],
        '원뿔 밑면의 둘레는 원주와 같으므로 지름 × 원주율입니다.',
        d + ' × 3.14 = ' + num(circumference) + ' cm');
    }

    function gSolidCompareSections() {
      var U = UNITS[5];
      var items = [
        { q: '원기둥을 밑면에 평행한 평면으로 자르면 두 단면은 서로 어떤 관계입니까?', c: '합동인 원', w: ['서로 다른 원', '삼각형', '직사각형'], h: '밑면과 나란히 자르면 밑면과 같은 모양이 됩니다.', s: '밑면에 평행하게 자른 원기둥의 단면은 밑면과 합동인 원입니다.' },
        { q: '구를 중심을 지나도록 자른 단면은 구의 무엇입니까?', c: '가장 큰 원', w: ['가장 작은 원', '삼각형', '직사각형'], h: '중심을 지나는 원은 지름이 구의 지름과 같습니다.', s: '구의 중심을 지나는 단면은 구의 가장 큰 원입니다.' },
        { q: '원뿔을 밑면에 평행한 평면으로 자르면 위쪽에 생기는 입체도형은 무엇입니까?', c: '작은 원뿔', w: ['원기둥', '구', '삼각기둥'], h: '꼭짓점부터 자른 위쪽은 뾰족한 모양이 남습니다.', s: '밑면에 평행하게 자르면 위쪽은 작은 원뿔이 됩니다.' }
      ];
      var item = items[rint(0, items.length - 1)];
      return concept(U, '<p>' + item.q + '</p>', item.c, item.w, item.h, item.s);
    }

    /* ======================================================================
       단원별 생성기 목록
       ====================================================================== */
    var NORMAL = {
      frac: [gFracDivNat, gFracDivNat, gMixedDivNat, gFracDivFracSame, gFracDivFrac, gFracDivFrac, gNatDivFrac, gMixedDivMixed, gFracWord, gFracWord, gFracWhichNumber, gFracDivideResultCompare, gFracMissingDivisor, gFracRemainingArea],
      dec: [gDecDivDec, gDecDivDec, gDecDivDecDecimal, gDecDivTwoPlace, gNatDivDec, gDecWord, gDecWord, gDecRound1, gDecRound2, gDecMissingDivisor, gDecPerPerson, gDecAverageWord],
      space: [gSpaceTotal, gSpaceTotal, gSpaceFloor, gSpaceFront, gSpaceSide, gSpaceLayers, gSpaceFloors, gSpaceCube, gSpaceMin, gSpaceConcept, gSpaceLayerDifference, gSpaceTopViewPosition, gSpaceHiddenCubes],
      ratio: [gRatioProperty, gRatioSimplest, gRatioSimplest, gRatioDecimal, gRatioFraction, gProportionBlank, gProportionBlank2, gDistribute, gDistributeRect, gDistributeTime, gRatioCompare, gRatioFindOriginal, gRatioScaleWord],
      circle: [gCircumference, gCircleArea, gCircleArea, gCirclePi3, gHalfCircle, gQuarterCircle, gDonut, gCircumferenceToRadius, gSquareCircle, gCircleOutsideArc, gCircleAreaFromDiameter, gCircleShadedRectangle],
      solid: [gSolidConcept, gSolidConcept, gSolidDiameter, gSolidBaseArea, gSolidNetWidth, gSolidNetHeight, gSolidSideArea, gSolidElements, gSolidConeBaseCircumference, gSolidCompareSections]
    };

    var HARD = {
      frac: [gMixedDivNat, gMixedDivMixed, gFracWord, gFracWord, gFracDivFrac, gNatDivFrac, gFracWhichNumber, gFracDivideResultCompare, gFracMissingDivisor, gFracRemainingArea],
      dec: [gDecRound1, gDecRound2, gDecWord, gDecWord, gDecDivTwoPlace, gNatDivDec, gDecMissingDivisor, gDecPerPerson, gDecAverageWord],
      space: [gSpaceFront, gSpaceSide, gSpaceMax, gSpaceFloor, gSpaceMin, gSpaceCube, gSpaceLayerDifference, gSpaceHiddenCubes, gSpaceTopViewPosition],
      ratio: [gDistribute, gDistributeRect, gDistributeTime, gProportionShift, gProportionProduct, gProportionBlank2, gRatioFraction, gRatioCompare, gRatioFindOriginal, gRatioScaleWord],
      circle: [gDonut, gSquareCircle, gHalfCircle, gQuarterCircle, gCircumferenceToArea, gCircumferenceToRadius, gCirclePi3, gCircleOutsideArc, gCircleAreaFromDiameter, gCircleShadedRectangle],
      solid: [gSolidSideArea, gSolidNetWidth, gSolidNetHeight, gSolidDiameter, gSolidBaseArea, gSolidConcept, gSolidElements, gSolidConeBaseCircumference, gSolidCompareSections]
    };

    /* 안전망: 생성 실패 시 사용할 고정 문제 */
    var FALLBACK = {
      frac: function () {
        return build(UNITS[0], '<p>' + frN(3, 4) + ' ÷ 2의 몫은 얼마입니까?</p>',
          { html: frN(3, 8), val: 3 / 8 },
          [{ html: frN(3, 2), val: 1.5 }, { html: frN(2, 3), val: 2 / 3 }, { html: frN(3, 6), val: 0.5 }],
          '분모에 자연수를 곱합니다.', '3/4 ÷ 2 = 3/8');
      },
      dec: function () {
        return build(UNITS[1], '<p>4.8 ÷ 1.2의 몫은 얼마입니까?</p>',
          { html: '<b>4</b>', val: 4 },
          [{ html: '<b>0.4</b>', val: 0.4 }, { html: '<b>40</b>', val: 40 }, { html: '<b>5</b>', val: 5 }],
          '소수점을 같은 만큼 옮겨 계산합니다.', '48 ÷ 12 = 4');
      },
      space: function () {
        return build(UNITS[2], '<p>쌓기나무를 1층에 8개, 2층에 5개, 3층에 2개 쌓았습니다. 모두 몇 개입니까?</p>',
          { html: '<b>15</b>개', val: 15 },
          [{ html: '<b>8</b>개', val: 8 }, { html: '<b>13</b>개', val: 13 }, { html: '<b>17</b>개', val: 17 }],
          '층별로 더합니다.', '8 + 5 + 2 = 15개');
      },
      ratio: function () {
        return build(UNITS[3], '<p>구슬 36개를 2 : 1로 나눌 때 더 많이 가진 쪽은 몇 개입니까?</p>',
          { html: '<b>24</b>개', val: 24 },
          [{ html: '<b>12</b>개', val: 12 }, { html: '<b>18</b>개', val: 18 }, { html: '<b>30</b>개', val: 30 }],
          '비의 합으로 나누어 1개의 크기를 구합니다.', '36 ÷ 3 = 12 → 12 × 2 = 24개');
      },
      circle: function () {
        return build(UNITS[4], '<p>반지름이 5 cm인 원의 넓이는 몇 cm²입니까? (원주율 3.14)</p>',
          { html: '<b>78.5</b> cm²', val: 78.5 },
          [{ html: '<b>31.4</b> cm²', val: 31.4 }, { html: '<b>15.7</b> cm²', val: 15.7 }, { html: '<b>157</b> cm²', val: 157 }],
          '반지름 × 반지름 × 원주율', '5 × 5 × 3.14 = 78.5 cm²');
      },
      solid: function () {
        return build(UNITS[5], '<p>밑면이 2개이고 옆면이 굽은 면인 입체도형은 무엇입니까?</p>',
          { html: '원기둥', val: 10 },
          [{ html: '원뿔', val: 11 }, { html: '구', val: 12 }, { html: '삼각기둥', val: 13 }],
          '위아래로 같은 원이 두 개 있습니다.', '원기둥입니다.');
      }
    };

    function signature(p) {
      return p.unit + '§' + p.q.replace(/\s+/g, '') + '§' + p.choices.join('|');
    }

    /* seen: 이번 판에서 이미 낸 문제의 서명 집합 (없으면 중복 허용) */
    function make(unitId, hard, seen) {
      var id = unitId;
      if (!id || id === 'all') id = UNITS[rint(0, UNITS.length - 1)].id;
      var list = (hard ? HARD[id] : NORMAL[id]) || NORMAL[id];
      var fallbackP = null;
      for (var attempt = 0; attempt < 22; attempt++) {
        var gen = list[rint(0, list.length - 1)];
        var p = null;
        try { p = gen(hard); } catch (e) { p = null; }
        if (!p || !p.choices || p.choices.length !== 4 || p.answer < 0) continue;
        var correctChoice = p.choices[p.answer];
        shuffle(p.choices);
        p.answer = p.choices.indexOf(correctChoice);
        if (!fallbackP) fallbackP = p;
        if (!seen) return p;
        var s = signature(p);
        if (!seen[s]) { seen[s] = 1; return p; }
      }
      if (fallbackP) return fallbackP;
      var fb = FALLBACK[id] ? FALLBACK[id]() : FALLBACK.frac();
      if (fb) {
        var correctChoice = fb.choices[fb.answer];
        shuffle(fb.choices);
        fb.answer = fb.choices.indexOf(correctChoice);
        if (seen) seen[signature(fb)] = 1;
      }
      return fb;
    }

    function unitById(id) {
      for (var i = 0; i < UNITS.length; i++) if (UNITS[i].id === id) return UNITS[i];
      return null;
    }

    return { units: UNITS, make: make, unitById: unitById, signature: signature };
  })();
  /* ======================================================================
     실시간 랭킹 보드 (Turso rankings)
     ====================================================================== */
  var rankingTab = 'score';
  var rankingClass = '';
  var rankingCache = [];
  var rankingUpdated = 0;
  var rankingBusy = false;
  var rankingFailed = false;
  var duelStatsAt = 0;

  function clockHM(ts) {
    var d = new Date(ts);
    var p = function (n) { return n < 10 ? '0' + n : '' + n; };
    return p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function submitRankingSafe() {
    if (deviceKicked || !SYNC || !SYNC.config().configured || !profile.name) return;
    if (typeof SYNC.submitRanking !== 'function') return;
    try {
      SYNC.submitRanking({
        playerId: SYNC.pid(), name: profile.name, classCode: profile.group,
        bestScore: progress.bestScore, bestTime: progress.bestTime, bestKills: progress.bestKills,
        bestLevel: progress.bestLevel, questionsSolved: progress.total, firstTryCorrect: progress.first
      }).then(null, function () { });
    } catch (err) { }
  }

  function localRankingRows() {
    var local = (SYNC && SYNC.localAll) ? SYNC.localAll() : [];
    return local.map(function (p) {
      return {
        playerId: p.id, name: p.name, classCode: p.classCode,
        bestScore: Number(p.bestScore) || 0, bestTime: Number(p.bestTime) || 0,
        bestKills: Number(p.bestKills) || 0, bestLevel: Number(p.bestLevel) || 0,
        questionsSolved: Number(p.questionsSolved) || 0, firstTryCorrect: Number(p.firstTryCorrect) || 0,
        updatedAt: Number(p.lastHeartbeat) || 0
      };
    });
  }

  function loadRankings() {
    if (rankingBusy) return;
    if (!SYNC || !SYNC.config().configured || typeof SYNC.fetchRankings !== 'function') {
      rankingCache = localRankingRows();
      rankingUpdated = Date.now();
      rankingFailed = false;
      renderRankings();
      return;
    }
    rankingBusy = true;
    SYNC.fetchRankings().then(function (list) {
      rankingBusy = false;
      rankingCache = list || [];
      rankingUpdated = Date.now();
      rankingFailed = false;
      renderRankings();
    }, function () {
      rankingBusy = false;
      rankingFailed = true;
      rankingCache = localRankingRows();
      renderRankings();
    });
  }

  function rankingAccuracy(r) {
    if (!r.questionsSolved) return 0;
    return Math.round((r.firstTryCorrect / r.questionsSolved) * 100);
  }

  function renderRankings() {
    var listEl = $('ranking-list');
    if (!listEl) return;
    var rows = rankingCache.slice();
    if (rankingClass) rows = rows.filter(function (r) { return r.classCode === rankingClass; });
    if (rankingTab === 'accuracy') {
      rows = rows.filter(function (r) { return (r.questionsSolved || 0) >= 3; });
      rows.sort(function (a, b) {
        return rankingAccuracy(b) - rankingAccuracy(a) ||
          b.questionsSolved - a.questionsSolved || b.bestScore - a.bestScore;
      });
    } else if (rankingTab === 'time') {
      rows.sort(function (a, b) { return b.bestTime - a.bestTime || b.bestScore - a.bestScore; });
    } else if (rankingTab === 'kills') {
      rows.sort(function (a, b) { return b.bestKills - a.bestKills || b.bestScore - a.bestScore; });
    } else {
      rows.sort(function (a, b) { return b.bestScore - a.bestScore || b.bestTime - a.bestTime; });
    }
    rows = rows.slice(0, 10);
    var myId = SYNC ? SYNC.pid() : '';
    if (!rows.length) {
      listEl.innerHTML = '<div class="empty-inline">' +
        (rankingTab === 'accuracy' && rankingCache.length ? '아직 정답률 기록(3문제 이상)이 없습니다.' : '아직 랭킹 기록이 없습니다. 첫 기록의 주인공이 되어 보세요!') + '</div>';
    } else {
      var html = '';
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        var val = '', sub = '';
        if (rankingTab === 'time') { val = fmtTime(r.bestTime); sub = '점수 ' + fmt(r.bestScore); }
        else if (rankingTab === 'kills') { val = fmt(r.bestKills) + ' 처치'; sub = '점수 ' + fmt(r.bestScore); }
        else if (rankingTab === 'accuracy') { val = rankingAccuracy(r) + '%'; sub = r.questionsSolved + '문제'; }
        else { val = fmt(r.bestScore) + '점'; sub = fmtTime(r.bestTime) + ' 생존'; }
        var medal = i === 0 ? '🥇' : (i === 1 ? '🥈' : (i === 2 ? '🥉' : (i + 1)));
        html += '<div class="rank-row' + (r.playerId === myId ? ' me' : '') + '">' +
          '<span class="rr-no">' + medal + '</span>' +
          '<span class="rr-name">' + escapeHtml(r.name || '이름 없음') +
          (r.classCode ? ' <i>' + escapeHtml(r.classCode) + '</i>' : '') + '</span>' +
          '<span class="rr-val">' + val + '<em>' + sub + '</em></span></div>';
      }
      listEl.innerHTML = html;
    }
    var note = $('ranking-note');
    if (note) {
      if (!SYNC || !SYNC.config().configured) note.textContent = '로컬 기록만 표시 중 · 서버 연결 시 전체 학급 랭킹이 표시됩니다.';
      else if (rankingFailed) note.textContent = '랭킹 서버에 연결하지 못해 로컬 기록을 표시합니다.';
      else note.textContent = '게임을 마치면 기록이 자동으로 올라갑니다' + (rankingUpdated ? ' · ' + clockHM(rankingUpdated) + ' 갱신' : '');
    }
  }

  function refreshDuelStats(force) {
    var el = $('duel-record');
    if (!el) return;
    var now = Date.now();
    if (!force && now - duelStatsAt < 4000) return;
    if (!SYNC || !SYNC.config().configured || typeof SYNC.fetchDuelStats !== 'function') {
      el.textContent = '서버 연결 필요';
      return;
    }
    duelStatsAt = now;
    SYNC.fetchDuelStats(SYNC.pid()).then(function (s) {
      el.textContent = s.matches ? (s.wins + '승 ' + s.losses + '패 ' + s.draws + '무') : '전적 없음';
    }, function () { el.textContent = '전적 확인 실패'; });
  }

  /* ======================================================================
     1:1 실제 게임 대전 · 🤝 2인 협동 모험 — Turso duel_rooms 폴링 (별도 서버 없음)
     - 매칭되면 실제 아르카나 게이트 아레나 게임(game.js)을 같은 시드로 시작합니다.
     - 1:1 대전: 내 실제 HP가 0 → 즉시 KO 패배. 제한 시간 종료 시 점수(→남은 HP→처치)가 높은 쪽 승리.
       레벨업·제단 문제 정답 / 정예·보스 처치 → 상대 아레나에 방해 몬스터(정예·탄막) 소환.
       오답 → 내 캐릭터 둔화 + 약한 피해, 상대 공격 없음.
     - 협동 모험(mode 'coop'): 몬스터 체력·스폰 밀도·보스 체력 1.4배.
       문제 정답마다 팀원에게 체력 +10 · 지원 번개/파동. 한 명이 쓰러지면 12초 안에 팀원이 문제를
       맞혀 부활시켜야 하고, 둘 다 쓰러지면 패배. 제한 시간 완주 또는 보스 처치 → 협동 클리어!
     ====================================================================== */
  var duelServerOffset = 0;
  var duelState = null;
  var duelMatch = null;

  function duelNow() { return Date.now() + duelServerOffset; }
  function updateServerOffset(serverNow) {
    if (serverNow && isFinite(serverNow)) duelServerOffset = Number(serverNow) - Date.now();
  }

  function matchEls(mode) {
    if (mode === 'coop') {
      return { status: 'coop-status', code: 'coop-code-input', duration: 'coop-duration', scope: null,
        quick: 'btn-coop-quick', create: 'btn-coop-create', join: 'btn-coop-join' };
    }
    return { status: 'duel-status', code: 'duel-code-input', duration: 'duel-duration', scope: 'duel-scope',
      quick: 'btn-duel-quick', create: 'btn-duel-create', join: 'btn-duel-join' };
  }

  function showMatchStatus(mode, html, cls) {
    var el = $(matchEls(mode === 'coop' ? 'coop' : 'duel').status);
    if (!el) return;
    el.className = 'duel-status' + (cls ? ' ' + cls : '');
    el.innerHTML = html;
    el.classList.remove('hidden');
  }
  function hideMatchStatus(mode) {
    var el = $(matchEls(mode === 'coop' ? 'coop' : 'duel').status);
    if (el) el.classList.add('hidden');
  }
  function showDuelStatus(html, cls) { showMatchStatus('duel', html, cls); }
  function hideDuelStatus() { hideMatchStatus('duel'); }

  function duelReadyCheck() {
    if (!SYNC || !SYNC.config().configured || typeof SYNC.duelQuickMatch !== 'function') {
      showMatchStatus((duelMatch && duelMatch.mode) || 'duel', '⚠ 1:1 대전·협동은 실시간 서버 연결이 필요합니다. 서버 설정을 확인해 주세요.', 'error');
      return false;
    }
    if (deviceKicked) return false;
    if (!profile.name) { requireName(); return false; }
    if (!/^6-[1-6]$/.test(profile.group)) { requireGroup(); return false; }
    if (G.state !== 'menu') { toast('메뉴 화면에서만 시작할 수 있습니다'); return false; }
    if (duelMatch || (duelState && duelState.active)) return false;
    return true;
  }
  function duelMe() { return { id: SYNC.pid(), name: profile.name, classCode: profile.group }; }

  function setMatchBusy(mode, busy) {
    var e = matchEls(mode === 'coop' ? 'coop' : 'duel');
    var ids = [e.quick, e.create, e.join];
    for (var i = 0; i < ids.length; i++) { var b = $(ids[i]); if (b) b.disabled = !!busy; }
  }
  function resetDuelMenuButtons() { setMatchBusy('duel', false); setMatchBusy('coop', false); }

  function genDuelCode() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var s = '';
    for (var i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  }

  function matchWaitingStatusHtml() {
    var m = duelMatch;
    if (!m) return '';
    var coop = m.mode === 'coop';
    if (m.kind === 'quick') {
      return '<div class="ds-title">⚡ ' + (coop ? '함께할 팀원을' : '상대를') + ' 찾는 중…</div>' +
        '<div class="ds-sub">같은 단원·조건의 학생이 들어오면 자동으로 시작됩니다.</div>' +
        '<button class="duel-btn small" id="btn-duel-cancel">매칭 취소</button>';
    }
    return '<div class="ds-title">🔑 ' + (coop ? '협동 방 코드' : '친선전 방 코드') + '</div><div class="duel-code-big">' + escapeHtml(m.code) + '</div>' +
      '<div class="ds-sub">' + (coop ? '팀원에게 이 코드를 알려 주세요. 팀원이 입장하면 자동으로 시작됩니다.'
        : '친구에게 이 코드를 알려 주세요. 친구가 입장하면 자동으로 시작됩니다.') + '</div>' +
      '<button class="duel-btn small" id="btn-duel-cancel">방 닫기</button>';
  }

  function startQuickMatchMode(mode) {
    mode = mode === 'coop' ? 'coop' : 'duel';
    if (!duelReadyCheck()) return;
    var els = matchEls(mode);
    var scopeEl = els.scope ? $(els.scope) : null;
    var scope = mode === 'coop' ? 'all' : (scopeEl ? scopeEl.value : 'all');
    var durEl = $(els.duration);
    var duration = parseInt(durEl ? durEl.value : '90', 10) || 90;
    setMatchBusy(mode, true);
    showMatchStatus(mode, '<div class="ds-title">⚡ 빠른 매칭 중…</div><div class="ds-sub">잠시만 기다려 주세요.</div>', 'wait');
    SYNC.duelQuickMatch(duelMe(), { unit: menuUnit || 'all', scope: scope, duration: duration, mode: mode === 'coop' ? 'coop' : 'quick' }).then(function (res) {
      if (!res || !res.room) throw new Error('방을 만들지 못했습니다');
      if (res.role === 'guest' && res.room.guest && res.room.status === 'playing') {
        onDuelMatched(res.room, 'guest', res.now);
        return;
      }
      setMatchBusy(mode, false);
      duelMatch = { code: res.room.code, role: 'host', mode: mode, kind: 'quick', room: res.room, now: res.now, timer: null };
      updateServerOffset(res.now);
      showMatchStatus(mode, matchWaitingStatusHtml(), 'wait');
      scheduleMatchPoll();
    }, function (err) {
      setMatchBusy(mode, false);
      showMatchStatus(mode, '⚠ 매칭 실패 · ' + (err && err.message ? err.message : '서버 오류'), 'error');
    });
  }

  function createCodeRoomMode(mode) {
    mode = mode === 'coop' ? 'coop' : 'duel';
    if (!duelReadyCheck()) return;
    var els = matchEls(mode);
    var inp = $(els.code);
    var code = inp && inp.value ? String(inp.value).toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
    if (!code) code = genDuelCode();
    if (code.length < 4) { showMatchStatus(mode, '⚠ 방 코드는 4~8자로 입력해 주세요.', 'error'); return; }
    var durEl = $(els.duration);
    var duration = parseInt(durEl ? durEl.value : '90', 10) || 90;
    setMatchBusy(mode, true);
    showMatchStatus(mode, '<div class="ds-title">방을 만드는 중…</div>', 'wait');
    SYNC.duelCreateCode(duelMe(), code, { unit: menuUnit || 'all', duration: duration, mode: mode === 'coop' ? 'coop' : 'code' }).then(function (res) {
      setMatchBusy(mode, false);
      if (!res || !res.ok) {
        showMatchStatus(mode, '⚠ ' + (res && res.reason === 'exists' ? '이미 사용 중인 코드입니다. 다른 코드를 입력해 주세요.' : '방을 만들지 못했습니다.'), 'error');
        return;
      }
      if (inp) inp.value = res.room.code;
      duelMatch = { code: res.room.code, role: 'host', mode: mode, kind: 'code', room: res.room, now: res.now, timer: null };
      updateServerOffset(res.now);
      showMatchStatus(mode, matchWaitingStatusHtml(), 'wait');
      scheduleMatchPoll();
    }, function (err) {
      setMatchBusy(mode, false);
      showMatchStatus(mode, '⚠ 방 만들기 실패 · ' + (err && err.message ? err.message : '서버 오류'), 'error');
    });
  }

  function joinCodeRoomMode(mode) {
    mode = mode === 'coop' ? 'coop' : 'duel';
    if (!duelReadyCheck()) return;
    var els = matchEls(mode);
    var inp = $(els.code);
    var code = inp ? String(inp.value).toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
    if (code.length < 4) {
      showMatchStatus(mode, '⚠ ' + (mode === 'coop' ? '팀원에게 받은 방 코드(4~8자)를 입력해 주세요.' : '친구에게 받은 방 코드(4~8자)를 입력해 주세요.'), 'error');
      if (inp) inp.focus();
      return;
    }
    setMatchBusy(mode, true);
    SYNC.duelJoinCode(duelMe(), code).then(function (res) {
      setMatchBusy(mode, false);
      if (!res || !res.ok) {
        var msg = res && res.reason === 'notfound' ? '그런 코드의 방이 없습니다.' :
          (res && res.reason === 'full' ? '이미 시작했거나 자리가 찬 방입니다.' :
            (res && res.reason === 'self' ? '내가 만든 방에는 입장할 수 없습니다.' : '입장하지 못했습니다.'));
        showMatchStatus(mode, '⚠ ' + msg, 'error');
        return;
      }
      onDuelMatched(res.room, 'guest', res.now);
    }, function (err) {
      setMatchBusy(mode, false);
      showMatchStatus(mode, '⚠ 입장 실패 · ' + (err && err.message ? err.message : '서버 오류'), 'error');
    });
  }

  function cancelMatch() {
    var m = duelMatch;
    if (!m) return;
    duelMatch = null;
    if (m.timer) clearTimeout(m.timer);
    hideMatchStatus(m.mode);
    resetDuelMenuButtons();
    if (SYNC && SYNC.config().configured) SYNC.duelLeave(m.code, m.role, SYNC.pid()).then(null, function () { });
  }

  function scheduleMatchPoll() {
    var m = duelMatch;
    if (!m) return;
    m.timer = setTimeout(matchPollTick, 1200);
  }

  function matchPollTick() {
    var m = duelMatch;
    if (!m) return;
    SYNC.duelTouch(m.code, m.role, SYNC.pid()).then(function (res) {
      if (!duelMatch || duelMatch !== m) return;
      updateServerOffset(res.now);
      var room = res.room;
      if (!room) {
        duelMatch = null;
        resetDuelMenuButtons();
        showMatchStatus(m.mode, '⚠ 방이 사라졌습니다. 다시 시도해 주세요.', 'error');
        return;
      }
      if (room.status === 'closed' || room.status === 'finished') {
        duelMatch = null;
        resetDuelMenuButtons();
        showMatchStatus(m.mode, room.status === 'closed' ? '매칭이 취소되었습니다.' : '이미 끝난 방입니다.', '');
        return;
      }
      if (room.status === 'playing' && room.guest) {
        duelMatch = null;
        if (m.timer) clearTimeout(m.timer);
        resetDuelMenuButtons();
        hideMatchStatus(m.mode);
        onDuelMatched(room, m.role, res.now);
        return;
      }
      scheduleMatchPoll();
    }, function () {
      if (!duelMatch || duelMatch !== m) return;
      showMatchStatus(m.mode, matchWaitingStatusHtml() + '<div class="ds-sub">연결이 불안정합니다… 다시 시도 중</div>', 'wait');
      scheduleMatchPoll();
    });
  }

  function onDuelMatched(room, role, now) {
    updateServerOffset(now);
    var me = role === 'host' ? room.host : room.guest;
    var opp = role === 'host' ? room.guest : room.host;
    var mode = room.mode === 'coop' ? 'coop' : 'duel';
    if (!room || !me || !opp) {
      resetDuelMenuButtons();
      showMatchStatus(mode, '⚠ ' + (mode === 'coop' ? '팀원' : '상대') + ' 정보를 읽지 못했습니다.', 'error');
      return;
    }
    resetDuelMenuButtons();
    hideMatchStatus('duel');
    hideMatchStatus('coop');
    if (duelState && duelState.active) return;
    var dur = Math.max(20, Number(room.duration) || 90);
    duelState = {
      active: true, mode: mode, code: room.code, role: role, unit: room.unit || 'all', seed: Number(room.seed) || 1,
      duration: dur,
      startedAt: Number(room.startedAt) || (duelNow() + 3500),
      me: { id: me.id, name: me.name || profile.name, classCode: me.classCode || profile.group },
      opp: { id: opp.id, name: opp.name || (mode === 'coop' ? '팀원' : '상대'), classCode: opp.classCode || '' },
      hp: 100, maxHp: 100, score: 0, level: 1, kills: 0,
      oppHp: 100, oppMaxHp: 100, oppScore: 0, oppLevel: 1, oppKills: 0,
      correct: 0, oppCorrect: 0, wrong: 0, oppWrong: 0,
      fxSent: 0, oppFxSeen: 0, attackCount: 0,
      oppLastSeen: opp.last || Number(now) || duelNow(),
      phase: 'countdown', finished: false, finishing: false, recordSubmitted: false,
      downed: false, downedAt: 0, reviveDeadline: 0, coopResult: '',
      pollTimer: null, tickTimer: null, pushTimer: null, alertTimer: null, lastDownAlert: 0,
      sending: false, pendingPush: false, lastPushAt: 0
    };
    Audio.unlock();
    Audio.duelMatch();
    beginDuelRun(duelState);
    duelState.pollTimer = setInterval(duelPoll, 1500);
    duelState.tickTimer = setInterval(duelTick, 100);
    duelPoll();
  }

  function makeSeededProblem(unitId, hard, seed) {
    var orig = Math.random;
    var s = (seed >>> 0) || 1;
    /* mulberry32: LCG보다 하위 비트 편향이 적어 보기 셔플이 고르게 섞입니다. */
    Math.random = function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    try {
      return MATHBANK.make(unitId, hard, null);
    } finally {
      Math.random = orig;
    }
  }

  function duelBossPlanFor(ds) {
    var dur = ds.duration;
    if (ds.mode === 'coop') {
      return [{ t: Math.max(18, Math.round(dur * 0.45)), id: 'boneking', scale: dur >= 110 ? 0.55 : 0.42, dmgScale: 0.8 }];
    }
    return [{ t: Math.max(16, Math.round(dur * 0.5)), id: 'boneking', scale: dur >= 110 ? 0.48 : 0.36, dmgScale: 0.7 }];
  }

  /* 매칭 성사 → 실제 아르카나 게이트 게임 시작 (같은 시드·제한 시간) */
  function beginDuelRun(ds) {
    var isRandomCls = menuSel === 'random';
    var chosenClsId = isRandomCls ? pickRandomClassId() : menuSel;
    G.classSel = menuSel;
    G.randomClass = isRandomCls;
    G.cls = classById(chosenClsId);
    G.unitId = (ds.unit && ds.unit !== 'all' && MATHBANK.unitById(ds.unit)) ? ds.unit : 'all';
    G.unit = MATHBANK.unitById(G.unitId);
    resetGame();
    G.duration = ds.duration;
    G.bossPlan = duelBossPlanFor(ds);
    G.nextEndlessBoss = 0;
    G.nextElite = Math.max(10, Math.round(ds.duration * 0.18));
    G.nextEvent = Math.max(14, Math.round(ds.duration * 0.25));
    G.nextWave = 30;
    G.duel = ds;
    ds.phase = 'countdown';
    duelSeedReset(ds.seed);
    G.player = makePlayer(G.cls);
    G.player.x = 0;
    G.player.y = 0;
    G.state = 'play';
    Input.keys = {};
    exitSent = false;
    closeModal();
    $('menu').classList.add('hidden');
    var hud = $('hud');
    hud.classList.remove('hidden');
    hud.classList.add('duel-on');
    hud.classList.toggle('coop-on', ds.mode === 'coop');
    $('duel-bar').classList.remove('hidden');
    $('duel-screen').classList.add('hidden');
    $('duel-result').innerHTML = '';
    $('duel-alert').classList.toggle('coop', ds.mode === 'coop');
    var cd = $('duel-countdown');
    cd.classList.remove('hidden');
    $('duel-cd-title').textContent = ds.mode === 'coop' ? '🤝 2인 협동 모험 매칭!' : '⚔ 1:1 실제 게임 대전 매칭!';
    $('duel-cd-me').textContent = ds.me.name + (ds.me.classCode ? ' · ' + ds.me.classCode : '');
    $('duel-cd-opp').textContent = ds.opp.name + (ds.opp.classCode ? ' · ' + ds.opp.classCode : '');
    $('duel-cd-vs').textContent = ds.mode === 'coop' ? '🤝 팀' : 'VS';
    $('duel-cd-num').textContent = '3';
    $('duel-cd-rule').textContent = '⏱ ' + ds.duration + '초 · 같은 시드의 아르카나 게이트 아레나' +
      (ds.mode === 'coop' ? ' · 몬스터 1.4배 · 정답마다 팀원 회복+지원 번개' : ' · 정답은 방해 몬스터, 오답은 둔화');
    var quitBtnEl = $('btn-duel-quit');
    if (quitBtnEl) { quitBtnEl.classList.remove('hidden'); quitBtnEl.textContent = ds.mode === 'coop' ? '포기' : '기권'; }
    renderSlots();
    syncHUD(1);
    applyProfileToUI();
    Audio.unlock();
    duelSyncMine();
    renderDuelBar();
    resize();
    if (!progress.firstSeen) { progress.firstSeen = Date.now(); saveProgress(); }
    logEventSafe('duel_start', (ds.mode === 'coop' ? '협동 모험' : '1:1 대전') + ' · ' + ds.opp.name + ' · ' + G.cls.name + (isRandomCls ? ' (랜덤)' : ''));
    publish();
  }

  function duelSyncMine() {
    var ds = duelState;
    if (!ds || !ds.active || ds !== G.duel || !G.player) return;
    if (ds.phase !== 'play') return;
    ds.hp = Math.max(0, Math.round(G.player.hp));
    ds.maxHp = Math.max(1, Math.round(G.player.s.maxHp));
    ds.score = runScoreOf(G.t);
    ds.level = G.level;
    ds.kills = G.kills;
  }

  function duelPayload(ds) {
    return {
      hp: ds.hp, maxHp: ds.maxHp, score: ds.score, level: ds.level, kills: ds.kills,
      correct: ds.correct, wrong: ds.wrong, attack: ds.attackCount, dmg: ds.fxSent, leave: false
    };
  }

  function duelDirty() {
    var ds = duelState;
    if (!ds || ds.finished || ds !== G.duel || ds.phase !== 'play') return;
    if (ds.pushTimer) return;
    ds.pushTimer = setTimeout(function () {
      if (!ds || duelState !== ds) return;
      ds.pushTimer = null;
      duelPush(false);
    }, 220);
  }

  function duelPush(force) {
    var ds = duelState;
    if (!ds || ds.finished || !SYNC || !SYNC.config().configured) return Promise.resolve(null);
    if (ds.sending) { ds.pendingPush = true; return Promise.resolve(null); }
    var nowMs = Date.now();
    if (!force && nowMs - ds.lastPushAt < 500) { duelDirty(); return Promise.resolve(null); }
    ds.lastPushAt = nowMs;
    ds.sending = true;
    ds.pendingPush = false;
    duelSyncMine();
    return SYNC.duelUpdate(ds.code, ds.role, ds.me.id, duelPayload(ds)).then(function (res) {
      ds.sending = false;
      if (duelState !== ds) return null;
      if (res) {
        updateServerOffset(res.now);
        if (!ds.finished && res.room) duelApplyRoom(res.room, res.now);
      }
      if (ds.pendingPush && !ds.finished) {
        ds.pendingPush = false;
        setTimeout(function () { if (duelState === ds && !ds.finished) duelPush(true); }, 150);
      }
      return res;
    }, function () {
      ds.sending = false;
      return null;
    });
  }

  function duelPoll() {
    var ds = duelState;
    if (!ds || ds.finished) return;
    duelPush(true);
  }

  function duelApplyRoom(room, now) {
    var ds = duelState;
    if (!ds || !room) return;
    updateServerOffset(now);
    var oppSide = ds.role === 'host' ? room.guest : room.host;
    if (!oppSide) return;
    var oppFx = Number(oppSide.dmg) || 0;
    if (oppFx > ds.oppFxSeen) {
      var delta = Math.min(8, oppFx - ds.oppFxSeen);
      ds.oppFxSeen = oppFx;
      if (!ds.finished && ds.phase === 'play' && G.duel === ds) {
        if (ds.mode === 'coop') applyCoopSupport(delta, oppSide.name);
        else applyIncomingDuelAttack(delta, oppSide.name);
      }
    }
    ds.oppHp = Math.max(0, Number(oppSide.hp) || 0);
    ds.oppMaxHp = Math.max(1, Number(oppSide.maxHp) || 100);
    ds.oppScore = Number(oppSide.score) || 0;
    ds.oppLevel = Math.max(1, Number(oppSide.level) || 1);
    ds.oppKills = Math.max(0, Number(oppSide.kills) || 0);
    ds.oppCorrect = Number(oppSide.correct) || 0;
    ds.oppWrong = Number(oppSide.wrong) || 0;
    if (oppSide.last) ds.oppLastSeen = oppSide.last;
    renderDuelBar();
    if (ds.finished) return;
    if (room.status === 'finished') { finishDuelFromRoom(room); return; }
    if (oppSide.leave) {
      if (ds.mode === 'coop') finishCoop(false, '팀원이 나갔습니다');
      else finishDuel(ds.me.id, '상대가 나갔습니다');
      return;
    }
    if (ds.phase === 'play' && room.status === 'playing') {
      if (ds.mode !== 'coop' && ds.oppHp <= 0 && ds.hp > 0 && !ds.finishing) {
        finishDuel(ds.me.id, '상대 체력 0 · KO 승리');
        return;
      }
      if (ds.mode === 'coop') {
        if (ds.oppHp <= 0 && ds.hp > 0 && !ds.downed && !ds.finishing) {
          if (duelNow() - (ds.lastDownAlert || 0) > 4000) {
            ds.lastDownAlert = duelNow();
            banner('💀 ' + (oppSide.name || '팀원') + '이(가) 쓰러졌습니다! 문제를 맞혀 부활시켜 주세요');
            duelAlert('💀 ' + (oppSide.name || '팀원') + ' 다운! 문제 정답으로 부활시키세요');
            Audio.bossWarn();
          }
        }
        if (ds.oppHp <= 0 && ds.hp <= 0 && !ds.finishing) {
          finishCoop(false, '둘 다 쓰러졌습니다');
          return;
        }
      }
    }
    if (ds.phase === 'play' && duelNow() >= ds.startedAt + ds.duration * 1000 && !ds.finishing) {
      if (ds.mode === 'coop') finishCoop(true, '제한 시간 완주 · 협동 클리어!');
      else finishDuelByTime();
    }
  }

  /* 1:1 대전: 상대가 보낸 방해를 내 실제 아레나에 소환 */
  function applyIncomingDuelAttack(dealt, oppName) {
    var ds = duelState;
    if (!ds || ds.finished) return;
    spawnDuelDisruption(dealt, oppName);
  }

  function spawnDuelDisruption(delta, oppName) {
    var p = G.player;
    if (!p || !G.duel || G.duel.phase !== 'play' || G.over) return;
    var pack = Math.min(10, 3 + delta * 2);
    var pool = ['skeleton', 'wraith', 'imp', 'slime'];
    for (var i = 0; i < pack && G.enemies.length < SPAWN_CAP; i++) {
      var a = Math.random() * TAU, d = rand(230, 380);
      var ex = clamp(p.x + Math.cos(a) * d, -ARENA + 24, ARENA - 24);
      var ey = clamp(p.y + Math.sin(a) * d, -ARENA + 24, ARENA - 24);
      var e = spawnEnemy(pool[Math.floor(Math.random() * pool.length)], ex, ey, false);
      if (e) { e.spawnT = 0.5; addParticles(ex, ey, 6, '#ff5f6d', 120, 2.6); }
    }
    if (delta >= 3 && G.enemies.length < SPAWN_CAP) {
      var ea = Math.random() * TAU, ed = 320;
      var ee = spawnEnemy('brute', clamp(p.x + Math.cos(ea) * ed, -ARENA + 30, ARENA - 30), clamp(p.y + Math.sin(ea) * ed, -ARENA + 30, ARENA - 30), true);
      if (ee) { ee.spawnT = 0.6; addParticles(ee.x, ee.y, 16, '#ffd166', 170, 3.4); }
    }
    if (delta >= 4) {
      /* 탄막: 한 지점에서 플레이어를 향해 부채꼴로 */
      var ba = Math.random() * TAU, bd = 260;
      var bx = clamp(p.x + Math.cos(ba) * bd, -ARENA + 30, ARENA - 30);
      var by = clamp(p.y + Math.sin(ba) * bd, -ARENA + 30, ARENA - 30);
      var aim = angTo(bx, by, p.x, p.y);
      var n = 9;
      for (var k = 0; k < n; k++) {
        var aa = aim + (k - (n - 1) / 2) * 0.16;
        G.eprojectiles.push({ x: bx, y: by, vx: Math.cos(aa) * 170, vy: Math.sin(aa) * 170, r: 7, dmg: 10 * dmgScale(), life: 3.2, color: '#ff5f6d' });
      }
      addEffect({ type: 'boom', x: bx, y: by, r: 60, life: 0.3, maxLife: 0.3, color: '#ff5f6d' });
    }
    var who = oppName || '상대';
    duelAlert('👾 ' + who + '의 방해 몬스터 습격!');
    toast('👾 ' + who + '의 방해 몬스터 습격!');
    Audio.duelHit();
    shake(6);
    addEffect({ type: 'levelring', x: p.x, y: p.y, r: 200, life: 0.5, maxLife: 0.5, color: '#ff5f6d' });
  }

  /* 🤝 협동: 팀원의 정답 지원 — 체력 +10, 쓰러졌다면 부활, 지원 번개 */
  function applyCoopSupport(delta, oppName) {
    var ds = duelState, p = G.player;
    if (!p || !ds || ds.finished || ds.phase !== 'play') return;
    var n = Math.max(1, Math.min(3, delta));
    var revived = false;
    for (var i = 0; i < n; i++) {
      if (ds.downed && !revived) {
        revived = true;
        ds.downed = false;
        ds.downedAt = 0;
        ds.reviveDeadline = 0;
        G.over = false;
        p.hp = Math.max(1, Math.round(p.s.maxHp * 0.4));
        p.invuln = Math.max(p.invuln || 0, 1.5);
        banner('❤ ' + (oppName || '팀원') + '의 부활 지원! 다시 싸웁니다');
        Audio.levelup();
      } else if (p.hp < p.s.maxHp) {
        healPlayer(10, false);
      }
    }
    var targets = [];
    for (var j = 0; j < G.enemies.length; j++) {
      var en = G.enemies[j];
      if (en.dead) continue;
      var d2 = dist2(p.x, p.y, en.x, en.y);
      if (d2 < 520 * 520) targets.push({ e: en, d: d2 });
    }
    targets.sort(function (a, b) { return a.d - b.d; });
    var hit = Math.min(6, targets.length);
    for (var k = 0; k < hit; k++) {
      var t = targets[k].e;
      var dmg = (26 + G.level * 4) * p.s.atkMul * (t.boss ? 0.5 : 1);
      addEffect({ type: 'boom', x: t.x, y: t.y, r: 26, life: 0.25, maxLife: 0.25, color: '#7fd8ff' });
      addText(t.x, t.y - t.r, '⚡지원', '#7fd8ff', 12, false);
      damageEnemy(t, dmg, false, { color: '#7fd8ff' });
    }
    addEffect({ type: 'levelring', x: p.x, y: p.y, r: 520, life: 0.6, maxLife: 0.6, color: '#7fd8ff' });
    addParticles(p.x, p.y, 18, '#7fd8ff', 220, 3);
    var who = oppName || '팀원';
    duelAlert('⚡ ' + who + '의 지원! ' + (revived ? '부활 · ' : '') + '체력 회복 + 연쇄 번개');
    toast('⚡ ' + who + '의 지원! ' + (revived ? '부활! ' : '체력 +10 ') + '· 연쇄 번개 ' + hit + '발');
    Audio.duelGo();
    Audio.crit();
    duelSyncMine();
    duelDirty();
  }

  function coopPlayerDowned() {
    var ds = duelState;
    if (!ds || ds.finished || ds.mode !== 'coop') return;
    ds.downed = true;
    ds.downedAt = duelNow();
    ds.reviveDeadline = ds.downedAt + 12000;
    G.over = true;
    if (G.player) G.player.hp = 0;
    duelSyncMine();
    banner('💀 쓰러졌습니다! 12초 안에 팀원이 문제를 맞히면 부활합니다');
    toast('팀원이 문제를 맞히면 부활합니다 · 남은 시간 12초');
    Audio.duelLose();
    duelPush(true);
  }

  function duelSendAttack(power, why) {
    var ds = duelState;
    if (!ds || ds.finished || ds.phase !== 'play' || ds !== G.duel) return;
    ds.fxSent += Math.max(1, Math.round(power || 1));
    ds.attackCount = (ds.attackCount || 0) + 1;
    Audio.duelAttack();
    if (ds.mode === 'coop') {
      toast('⚡ ' + (ds.opp.name || '팀원') + '에게 지원! 체력 +10 · 번개' + (why ? ' · ' + why : ''));
    } else {
      toast('👾 ' + (ds.opp.name || '상대') + '에게 방해 몬스터 소환!' + (why ? ' · ' + why : ''));
    }
    duelSyncMine();
    duelPush(true);
  }

  function duelQuizPenalty(pct) {
    var ds = duelState, p = G.player;
    if (!ds || !p || ds.finished || ds.phase !== 'play' || G.over) return;
    var dmg = Math.max(1, Math.round(p.s.maxHp * (pct || 3) / 100));
    p.hp = Math.max(0, p.hp - dmg);
    p.duelSlowT = Math.max(p.duelSlowT || 0, 2.5);
    p.duelSlowMul = 0.65;
    addText(p.x, p.y - 28, '-' + dmg + ' 둔화', '#ff9a9a', 13, false);
    addParticles(p.x, p.y, 10, '#b06bff', 140, 2.8);
    Audio.duelHit();
    toast('오답 페널티 · 체력 -' + dmg + ' · 2.5초 둔화');
    if (p.hp <= 0) onPlayerDeath();
    else { duelSyncMine(); duelDirty(); }
  }

  function duelTick() {
    var ds = duelState;
    if (!ds) return;
    var now = duelNow();
    if (ds.phase === 'countdown') {
      var left = Math.ceil((ds.startedAt - now) / 1000);
      var numEl = $('duel-cd-num');
      if (left <= 0) {
        startDuelPlay();
      } else if (numEl) {
        var txt = String(Math.min(9, left));
        if (numEl.textContent !== txt) { numEl.textContent = txt; Audio.click(); }
      }
      var tEl0 = $('db-timer');
      if (tEl0) tEl0.textContent = String(ds.duration);
      return;
    }
    if (ds.phase !== 'play') return;
    var msLeft = ds.startedAt + ds.duration * 1000 - now;
    var sec = Math.max(0, Math.ceil(msLeft / 1000));
    var tEl = $('db-timer');
    if (tEl) {
      var sTxt = String(sec);
      if (tEl.textContent !== sTxt) tEl.textContent = sTxt;
      tEl.classList.toggle('danger', sec <= 10);
    }
    duelSyncMine();
    if (G.player && G.duel === ds) renderDuelBar();
    if (ds.mode === 'coop' && ds.downed && !ds.finished) {
      if (now >= ds.reviveDeadline) { finishCoop(false, '팀원 부활 실패'); return; }
    }
    if (ds.oppLastSeen && now - ds.oppLastSeen > 30000 && !ds.finishing) {
      if (ds.mode === 'coop') finishCoop(false, '팀원 연결이 끊겼습니다 (30초)');
      else finishDuel(ds.me.id, '상대 연결이 끊겼습니다 (30초)');
      return;
    }
    if (msLeft <= 0 && !ds.finishing) {
      if (ds.mode === 'coop') finishCoop(true, '제한 시간 완주 · 협동 클리어!');
      else finishDuelByTime();
    }
  }

  function startDuelPlay() {
    var ds = duelState;
    if (!ds || ds.phase !== 'countdown') return;
    ds.phase = 'play';
    $('duel-countdown').classList.add('hidden');
    duelSyncMine();
    renderDuelBar();
    Audio.unlock();
    Audio.duelGo();
    banner(ds.mode === 'coop' ? '🤝 협동 모험 시작! 팀원과 함께 버텨라' : '⚔ 1:1 대전 시작! 상대를 쓰러뜨려라');
    toast(ds.mode === 'coop' ? '문제를 맞히면 팀원에게 체력 +10 · 지원 번개!' : '문제를 맞히면 상대 아레나에 방해 몬스터가 소환됩니다');
    duelPush(true);
  }

  function setElText(id, v) {
    var el = $(id);
    if (el && el.textContent !== String(v)) el.textContent = String(v);
  }

  function renderDuelBar() {
    var ds = duelState;
    if (!ds) return;
    var coop = ds.mode === 'coop';
    setElText('db-me-name', ds.me.name || '나');
    setElText('db-me-class', ds.me.classCode || '');
    setElText('db-opp-name', ds.opp.name || (coop ? '팀원' : '상대'));
    setElText('db-opp-class', ds.opp.classCode || '');
    var hp = Math.max(0, Math.round(ds.hp)), mhp = Math.max(1, ds.maxHp);
    var ohp = Math.max(0, Math.round(ds.oppHp)), omhp = Math.max(1, ds.oppMaxHp);
    var meFill = $('db-me-hp');
    if (meFill) meFill.style.width = (clamp(hp / mhp, 0, 1) * 100) + '%';
    var oppFill = $('db-opp-hp');
    if (oppFill) oppFill.style.width = (clamp(ohp / omhp, 0, 1) * 100) + '%';
    setElText('db-me-hptext', hp + ' / ' + mhp);
    setElText('db-opp-hptext', ohp + ' / ' + omhp);
    setElText('db-me-lvl', ds.level);
    setElText('db-me-kills', ds.kills);
    setElText('db-me-score', fmt(ds.score));
    setElText('db-opp-lvl', ds.oppLevel);
    setElText('db-opp-kills', ds.oppKills);
    setElText('db-opp-score', fmt(ds.oppScore));
    setElText('db-mode', coop ? '🤝 협동' : 'VS 1:1');
    setElText('db-opp-label', coop ? '팀원' : '상대');
    var meBox = $('db-me-side');
    if (meBox) meBox.classList.toggle('down', hp <= 0 && ds.phase === 'play');
    var oppBox = $('db-opp-side');
    if (oppBox) oppBox.classList.toggle('down', ohp <= 0 && ds.phase === 'play');
  }

  function duelAlert(text) {
    var el = $('duel-alert');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('hidden', 'pop');
    void el.offsetWidth;
    el.classList.add('pop');
    var ds = duelState;
    if (ds) {
      if (ds.alertTimer) clearTimeout(ds.alertTimer);
      ds.alertTimer = setTimeout(function () { el.classList.add('hidden'); el.classList.remove('pop'); }, 2400);
    }
  }

  function duelWinnerId(a, b) {
    if (!a || !b) return '';
    if ((a.hp || 0) <= 0 && (b.hp || 0) > 0) return b.id;
    if ((b.hp || 0) <= 0 && (a.hp || 0) > 0) return a.id;
    if ((a.score || 0) !== (b.score || 0)) return a.score > b.score ? a.id : b.id;
    if ((a.hp || 0) !== (b.hp || 0)) return a.hp > b.hp ? a.id : b.id;
    if ((a.kills || 0) !== (b.kills || 0)) return a.kills > b.kills ? a.id : b.id;
    return '';
  }

  function stopDuelGame(ds) {
    if (ds.tickTimer) clearInterval(ds.tickTimer);
    if (ds.pollTimer) clearInterval(ds.pollTimer);
    if (ds.pushTimer) { clearTimeout(ds.pushTimer); ds.pushTimer = null; }
    try { closeModal(); } catch (err) { }
    if (G.duel === ds) {
      G.state = 'duelend';
      G.over = true;
    }
    clearMovementInput();
    autoMoveTarget = null;
    hideJoystick();
    Input.keys = {};
  }

  function pushFinalThenFinish(ds, winnerId, done) {
    if (!SYNC || !SYNC.config().configured) { done(null); return; }
    var finish = function () {
      return SYNC.duelFinish(ds.code, winnerId || '').then(function (res) {
        return res && res.room ? res.room : null;
      }, function () { return null; });
    };
    SYNC.duelUpdate(ds.code, ds.role, ds.me.id, duelPayload(ds)).then(function (upd) {
      if (upd && upd.room && upd.room.status === 'finished') { done(upd.room); return null; }
      return finish().then(function (room) { done(room); });
    }, function () {
      return finish().then(function (room) { done(room); });
    });
  }

  function finishDuelByTime() {
    var ds = duelState;
    if (!ds || ds.finished || ds.finishing) return;
    ds.finishing = true;
    duelSyncMine();
    if (!SYNC || !SYNC.config().configured) {
      var h0 = { id: ds.me.id, hp: ds.hp, score: ds.score, kills: ds.kills };
      var g0 = { id: ds.opp.id, hp: ds.oppHp, score: ds.oppScore, kills: ds.oppKills };
      ds.finishing = false;
      finishDuel(duelWinnerId(h0, g0), '시간 종료');
      return;
    }
    SYNC.duelUpdate(ds.code, ds.role, ds.me.id, duelPayload(ds)).then(function (upd) {
      if (duelState !== ds || ds.finished) return;
      var room = upd && upd.room ? upd.room : null;
      var winnerId = '';
      if (room && room.host && room.guest) winnerId = duelWinnerId(room.host, room.guest);
      ds.finishing = false;
      finishDuel(winnerId, '시간 종료');
    }, function () {
      if (duelState === ds && !ds.finished) { ds.finishing = false; finishDuel('', '시간 종료'); }
    });
  }

  function finishDuelFromRoom(room) {
    var ds = duelState;
    if (!ds || ds.finished) return;
    ds.finished = true;
    ds.finishing = true;
    ds.phase = 'finished';
    stopDuelGame(ds);
    showDuelResult(room, room.winner || '', '');
  }

  function finishDuel(winnerId, reason) {
    var ds = duelState;
    if (!ds || ds.finished) return;
    duelSyncMine();
    ds.finished = true;
    ds.finishing = true;
    ds.phase = 'finished';
    stopDuelGame(ds);
    pushFinalThenFinish(ds, winnerId, function (room) {
      if (duelState !== ds) return;
      var w = (room && room.status === 'finished') ? (room.winner || winnerId) : (winnerId || '');
      showDuelResult(room, w, reason);
    });
  }

  function finishCoop(success, reason) {
    var ds = duelState;
    if (!ds || ds.finished) return;
    duelSyncMine();
    ds.downed = false;
    ds.coopResult = success ? 'clear' : 'fail';
    ds.finished = true;
    ds.finishing = true;
    ds.phase = 'finished';
    stopDuelGame(ds);
    var winnerId = success ? 'clear' : 'fail';
    pushFinalThenFinish(ds, winnerId, function (room) {
      if (duelState !== ds) return;
      var w = (room && room.status === 'finished') ? (room.winner || winnerId) : winnerId;
      showDuelResult(room, w, reason);
    });
  }

  function showDuelResult(room, winnerId, reason) {
    var ds = duelState;
    if (!ds) return;
    var coop = ds.mode === 'coop';
    var opp = (room && (ds.role === 'host' ? room.guest : room.host)) || null;
    var oppHp = opp ? Number(opp.hp) || 0 : ds.oppHp;
    var oppScore = opp ? Number(opp.score) || 0 : ds.oppScore;
    var oppCorrect = opp ? Number(opp.correct) || 0 : ds.oppCorrect;
    var oppWrong = opp ? Number(opp.wrong) || 0 : (ds.oppWrong || 0);
    var oppKills = opp ? Number(opp.kills) || 0 : ds.oppKills;
    var oppLevel = opp ? Number(opp.level) || 1 : ds.oppLevel;
    var oppMaxHp = opp ? Number(opp.maxHp) || 100 : ds.oppMaxHp;
    var result, title, cls;
    if (coop) {
      var clear = winnerId === 'clear' || winnerId === 'win' || winnerId === 'success';
      result = clear ? 'win' : 'loss';
      title = clear ? '🤝 협동 클리어!' : '협동 실패';
      cls = clear ? 'win' : 'lose';
    } else {
      result = winnerId === ds.me.id ? 'win' : (winnerId ? 'loss' : 'draw');
      title = result === 'win' ? '승리!' : (result === 'loss' ? '패배' : '무승부');
      cls = result === 'win' ? 'win' : (result === 'loss' ? 'lose' : 'draw');
    }
    var myTotal = ds.correct + ds.wrong;
    var myAcc = myTotal ? Math.round((ds.correct / myTotal) * 100) : 0;
    var oppTotal = oppCorrect + oppWrong;
    var oppAcc = oppTotal ? Math.round((oppCorrect / oppTotal) * 100) : 0;
    var oppLabel = coop ? '팀원' : '상대';
    var resultRow;
    if (coop) {
      resultRow = '<div class="dc-row"><span>결과</span><b>' + (result === 'win' ? '클리어' : '실패') + '</b><b>' + (result === 'win' ? '클리어' : '실패') + '</b></div>';
    } else {
      var meR = result === 'win' ? '승리' : (result === 'loss' ? '패배' : '무승부');
      var oppR = result === 'win' ? '패배' : (result === 'loss' ? '승리' : '무승부');
      resultRow = '<div class="dc-row"><span>결과</span><b>' + meR + '</b><b>' + oppR + '</b></div>';
    }
    var html = '<div class="duel-result-title ' + cls + '">' + title + '</div>' +
      '<div class="duel-result-sub">' + escapeHtml(ds.opp.name || oppLabel) + (ds.opp.classCode ? ' · ' + escapeHtml(ds.opp.classCode) : '') +
      (reason ? ' · ' + escapeHtml(reason) : '') + '</div>' +
      '<div class="duel-compare">' +
        '<div class="dc-head"><span>전투 기록</span><b>나</b><b>' + oppLabel + '</b></div>' +
        resultRow +
        '<div class="dc-row"><span>처치</span><b>' + fmt(ds.kills) + '</b><b>' + fmt(oppKills) + '</b></div>' +
        '<div class="dc-row"><span>레벨</span><b>' + ds.level + '</b><b>' + oppLevel + '</b></div>' +
        '<div class="dc-row"><span>정답률</span><b>' + myAcc + '% <small>(' + ds.correct + '/' + myTotal + ')</small></b><b>' + oppAcc + '% <small>(' + oppCorrect + '/' + oppTotal + ')</small></b></div>' +
        '<div class="dc-row"><span>점수</span><b>' + fmt(ds.score) + '</b><b>' + fmt(oppScore) + '</b></div>' +
        '<div class="dc-row"><span>남은 HP</span><b>' + Math.max(0, Math.round(ds.hp)) + ' / ' + ds.maxHp + '</b><b>' + Math.max(0, Math.round(oppHp)) + ' / ' + oppMaxHp + '</b></div>' +
      '</div>' +
      '<div class="duel-result-foot">' +
        '<button class="btn primary" id="btn-duel-again">' + (coop ? '🤝 다시 협동' : '다시 대결') + '</button>' +
        '<button class="btn" id="btn-duel-menu">메뉴로</button>' +
      '</div>';
    $('duel-countdown').classList.add('hidden');
    $('duel-alert').classList.add('hidden');
    $('duel-bar').classList.add('hidden');
    var quitBtn2 = $('btn-duel-quit');
    if (quitBtn2) quitBtn2.classList.add('hidden');
    var resEl = $('duel-result');
    resEl.innerHTML = html;
    resEl.className = 'duel-result' + (coop ? ' coop' : '');
    $('duel-screen').classList.remove('hidden');
    renderDuelBar();
    if (result === 'loss') Audio.duelLose(); else if (result === 'win') Audio.duelWin(); else Audio.duelDraw();
    if (!coop && !ds.recordSubmitted && SYNC && SYNC.config().configured) {
      ds.recordSubmitted = true;
      try {
        SYNC.duelRecord({
          matchKey: ds.code + ':' + ds.startedAt + ':' + ds.me.id,
          playerId: ds.me.id, name: ds.me.name, classCode: ds.me.classCode,
          opponentName: ds.opp.name, opponentClass: ds.opp.classCode,
          result: result, myScore: ds.score, oppScore: oppScore,
          myCorrect: ds.correct, myTotal: myTotal, oppCorrect: oppCorrect, oppTotal: oppTotal,
          createdAt: Date.now()
        }).then(function () { refreshDuelStats(true); }, function () { });
      } catch (err) { }
    }
    var againBtn = $('btn-duel-again');
    if (againBtn) againBtn.addEventListener('click', function () {
      var m = ds.mode;
      closeDuelScreen();
      startQuickMatchMode(m);
    });
    var menuBtn = $('btn-duel-menu');
    if (menuBtn) menuBtn.addEventListener('click', function () { closeDuelScreen(); });
  }

  function quitDuel() {
    var ds = duelState;
    if (!ds || ds.finished) { closeDuelScreen(); return; }
    if (ds.mode === 'coop') {
      if (SYNC && SYNC.config().configured) {
        try { SYNC.duelLeave(ds.code, ds.role, ds.me.id).then(null, function () { }); } catch (err) { }
      }
      finishCoop(false, '포기');
      return;
    }
    var oppId = ds.opp.id;
    ds.finished = true;
    ds.finishing = true;
    ds.phase = 'finished';
    stopDuelGame(ds);
    if (SYNC && SYNC.config().configured) {
      SYNC.duelLeave(ds.code, ds.role, ds.me.id).then(function () {
        return SYNC.duelFinish(ds.code, oppId);
      }).then(function (res) {
        if (duelState === ds) showDuelResult(res && res.room ? res.room : null, oppId, '기권');
      }, function () {
        if (duelState === ds) showDuelResult(null, oppId, '기권');
      });
    } else {
      showDuelResult(null, oppId, '기권');
    }
  }

  function closeDuelScreen() {
    var ds = duelState;
    if (ds) {
      if (ds.pollTimer) clearInterval(ds.pollTimer);
      if (ds.tickTimer) clearInterval(ds.tickTimer);
      if (ds.pushTimer) clearTimeout(ds.pushTimer);
      if (ds.alertTimer) clearTimeout(ds.alertTimer);
    }
    duelState = null;
    $('duel-screen').classList.add('hidden');
    $('duel-countdown').classList.add('hidden');
    $('duel-alert').classList.add('hidden');
    $('duel-bar').classList.add('hidden');
    $('duel-result').innerHTML = '';
    var hud = $('hud');
    if (hud) { hud.classList.add('hidden'); hud.classList.remove('duel-on', 'coop-on'); }
    G.duel = null;
    G.state = 'menu';
    G.player = null;
    closeModal();
    Input.keys = {};
    autoMoveTarget = null;
    hideJoystick();
    $('menu').classList.remove('hidden');
    renderMenu();
    refreshDuelStats(true);
    loadRankings();
  }

  function bindDuelAndRanking() {
    var qBtn = $('btn-duel-quick');
    if (qBtn) qBtn.addEventListener('click', function () { startQuickMatchMode('duel'); });
    var cBtn = $('btn-duel-create');
    if (cBtn) cBtn.addEventListener('click', function () { createCodeRoomMode('duel'); });
    var jBtn = $('btn-duel-join');
    if (jBtn) jBtn.addEventListener('click', function () { joinCodeRoomMode('duel'); });
    var cqBtn = $('btn-coop-quick');
    if (cqBtn) cqBtn.addEventListener('click', function () { startQuickMatchMode('coop'); });
    var ccBtn = $('btn-coop-create');
    if (ccBtn) ccBtn.addEventListener('click', function () { createCodeRoomMode('coop'); });
    var cjBtn = $('btn-coop-join');
    if (cjBtn) cjBtn.addEventListener('click', function () { joinCodeRoomMode('coop'); });
    var codeInputs = [['duel-code-input', 'duel'], ['coop-code-input', 'coop']];
    for (var ci = 0; ci < codeInputs.length; ci++) {
      (function (id, md) {
        var inp = $(id);
        if (!inp) return;
        inp.addEventListener('input', function () {
          this.value = String(this.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
        });
        inp.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter') joinCodeRoomMode(md);
        });
      })(codeInputs[ci][0], codeInputs[ci][1]);
    }
    var statusIds = ['duel-status', 'coop-status'];
    for (var si = 0; si < statusIds.length; si++) {
      (function (id) {
        var statusEl = $(id);
        if (statusEl) statusEl.addEventListener('click', function (ev) {
          if (ev.target && ev.target.id === 'btn-duel-cancel') cancelMatch();
        });
      })(statusIds[si]);
    }
    var quitBtn = $('btn-duel-quit');
    if (quitBtn) quitBtn.addEventListener('click', function () {
      var coop = duelState && duelState.mode === 'coop';
      var msg = coop ? '협동 모험을 포기하고 나갈까요? (실패로 처리됩니다)' : '대전에서 기권하고 나갈까요? (패배로 기록됩니다)';
      if (typeof window.confirm === 'function' && !window.confirm(msg)) return;
      quitDuel();
    });
    var tabs = $('ranking-tabs');
    if (tabs) tabs.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('.rtab') : null;
      if (!btn) return;
      rankingTab = btn.getAttribute('data-tab') || 'score';
      var all = tabs.querySelectorAll('.rtab');
      for (var i = 0; i < all.length; i++) all[i].classList.toggle('sel', all[i] === btn);
      Audio.click();
      renderRankings();
    });
    var rc = $('ranking-class');
    if (rc) rc.addEventListener('change', function () { rankingClass = this.value || ''; renderRankings(); });
    var rr = $('btn-ranking-refresh');
    if (rr) rr.addEventListener('click', function () { loadRankings(); Audio.click(); });
  }

  /* ---------------------------------------------------------------- UI 헬퍼 */
  var bannerT = 0, toastT = 0;

  function banner(txt) {
    var el = $('banner');
    el.textContent = txt;
    el.classList.remove('hidden');
    el.style.animation = 'none';
    /* 강제 리플로우로 애니메이션 재시작 */
    void el.offsetWidth;
    el.style.animation = '';
    bannerT = 2.3;
  }

  function toast(txt) {
    var el = $('toast');
    el.textContent = txt;
    el.classList.remove('hidden');
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    toastT = 2.6;
  }

  function openModal(html, extraClass) {
    clearMovementInput();
    var layer = $('modal-layer');
    var m = $('modal');
    m.className = 'modal' + (extraClass ? ' ' + extraClass : '');
    m.innerHTML = html;
    layer.classList.remove('hidden');
    layer.scrollTop = 0;
  }

  function closeModal() {
    $('modal-layer').classList.add('hidden');
    $('modal').innerHTML = '';
  }

  function showJoystick(x, y) {
    var joy = $('joystick');
    joy.style.left = x + 'px';
    joy.style.top = y + 'px';
    joy.classList.remove('hidden');
    moveJoystickThumb(0, 0);
  }
  function hideJoystick() {
    $('joystick').classList.add('hidden');
  }
  function moveJoystickThumb(dx, dy) {
    var th = $('joy-thumb');
    th.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
  }

  function toggleMute() {
    var on = Audio.toggle();
    var a = $('btn-mute'), b = $('btn-mute-menu');
    if (a) a.textContent = on ? '🔊' : '🔇';
    if (b) b.textContent = on ? '🔊' : '🔇';
    if (on) Audio.click();
  }

  /* ---------------------------------------------------------------- 메뉴 */
  var menuSel = 'vanguard';
  var menuUnit = 'frac';

  function renderMenu() {
    var list = $('class-list');
    var html = '';
    for (var i = 0; i < CLASSES.length; i++) {
      var c = CLASSES[i];
      html += '<button class="class-card' + (c.id === menuSel ? ' sel' : '') + '" data-cls="' + c.id + '">' +
        '<span class="tag">' + (c.id === menuSel ? '선택' : '') + '</span>' +
        '<div class="ci">' + c.icon + '</div>' +
        '<div class="cn">' + c.name + '</div>' +
        '<div class="cr">' + c.role + '</div>' +
        '<div class="cp">' + c.passiveName + '</div>' +
        '</button>';
    }
    html += '<button class="class-card random-card' + (menuSel === 'random' ? ' sel' : '') + '" data-cls="random">' +
      '<span class="tag">' + (menuSel === 'random' ? '선택' : '') + '</span>' +
      '<div class="ci">🎲</div>' +
      '<div class="cn">랜덤 클래스</div>' +
      '<div class="cr">8종 중 무작위 배정</div>' +
      '<div class="cp">HP·ATK -4% · SPD -2% 보정</div>' +
      '</button>';
    list.innerHTML = html;
    var noteEl = $('class-note');
    if (noteEl) noteEl.textContent = CLASSES.length + '개 클래스 + 랜덤';
    var btns = list.querySelectorAll('.class-card');
    for (var b = 0; b < btns.length; b++) {
      btns[b].addEventListener('click', function () {
        menuSel = this.getAttribute('data-cls');
        Audio.click();
        renderMenu();
      });
    }

    if (menuSel === 'random') {
      $('class-detail').innerHTML =
        '<div class="stat-cell"><span>CLASS</span><b>8종</b></div>' +
        '<div class="stat-cell"><span>HP</span><b>×' + RANDOM_CLASS_PENALTY.hp + '</b></div>' +
        '<div class="stat-cell"><span>ATK</span><b>×' + RANDOM_CLASS_PENALTY.atk + '</b></div>' +
        '<div class="stat-cell"><span>SPD</span><b>×' + RANDOM_CLASS_PENALTY.spd + '</b></div>' +
        '<div class="detail-line">🎲 8개 클래스 중 하나가 게임 시작 시 무작위로 배정됩니다.<br>' +
        '<em>랜덤 보정</em> : 원래 클래스보다 체력·공격력 -4%, 이동 속도 -2% — 아주 살짝 어렵게 플레이합니다.</div>';
    } else {
      var c2 = classById(menuSel);
      var w = WEAPONS[c2.weapon];
      $('class-detail').innerHTML =
        '<div class="stat-cell"><span>HP</span><b>' + c2.hp + '</b></div>' +
        '<div class="stat-cell"><span>ATK</span><b>' + c2.atk + '%</b></div>' +
        '<div class="stat-cell"><span>CRIT</span><b class="g">' + c2.crit + '%</b></div>' +
        '<div class="stat-cell"><span>CRIT DMG</span><b class="g">' + c2.critDmg + '%</b></div>' +
        '<div class="stat-cell"><span>SPD</span><b>' + c2.spd + '%</b></div>' +
        '<div class="stat-cell"><span>LUCK</span><b>' + c2.luck + '</b></div>' +
        '<div class="detail-line">' + c2.desc + '<br><em>' + w.icon + ' ' + w.name + '</em> · ' + w.desc +
        '<br><em>패시브 · ' + c2.passiveName + '</em> : ' + c2.passiveDesc + '</div>';
    }

    renderShop();
    renderUnits();
    renderRecords();
    renderRankings();
    refreshDuelStats();

    $('btn-mute').textContent = Audio.isOn() ? '🔊' : '🔇';
    $('btn-mute-menu').textContent = Audio.isOn() ? '🔊' : '🔇';
  }

  function renderShop() {
    $('shop-gold').textContent = fmt(save.gold);
    var html = '';
    for (var i = 0; i < META_UPGRADES.length; i++) {
      var u = META_UPGRADES[i];
      var lv = upgLevel(u.id);
      var maxed = lv >= u.max;
      var cost = upgCost(u);
      var canBuy = !maxed && save.gold >= cost;
      var pips = '';
      for (var p = 0; p < u.max; p++) pips += '<i class="' + (p < lv ? 'on' : '') + '"></i>';
      html += '<div class="shop-row">' +
        '<div><div class="sn">' + u.icon + ' ' + u.name + '</div>' +
        '<div class="sd">' + u.desc + '</div>' +
        '<div class="pips">' + pips + '</div></div>' +
        '<button class="buy' + (maxed ? ' max' : '') + '" data-upg="' + u.id + '"' +
        (canBuy ? '' : ' disabled') + '>' + (maxed ? 'MAX' : '◈ ' + fmt(cost)) + '</button>' +
        '</div>';
    }
    var box = $('shop-list');
    box.innerHTML = html;
    var btns = box.querySelectorAll('.buy');
    for (var b = 0; b < btns.length; b++) {
      btns[b].addEventListener('click', function () {
        buyUpgrade(this.getAttribute('data-upg'));
      });
    }
  }

  function buyUpgrade(id) {
    var u = null;
    for (var i = 0; i < META_UPGRADES.length; i++) if (META_UPGRADES[i].id === id) u = META_UPGRADES[i];
    if (!u) return;
    var lv = upgLevel(id);
    if (lv >= u.max) return;
    var cost = upgCost(u);
    if (save.gold < cost) { Audio.deny(); return; }
    save.gold -= cost;
    save.upg[id] = lv + 1;
    persist();
    Audio.buy();
    renderShop();
  }

  function renderRecords() {
    var b = save.best;
    var html = '<span>최고 생존 <b>' + fmtTime(b.time) + '</b></span>' +
      '<span>최다 처치 <b>' + fmt(b.kills) + '</b></span>' +
      '<span>최고 레벨 <b>' + b.level + '</b></span>' +
      '<span>플레이 <b>' + save.runs + '</b>회</span>' +
      (b.victory ? '<span style="color:#ffd166;border-color:rgba(255,209,102,.45)">🏆 최종 보스 격파</span>' : '');
    $('records').innerHTML = html;
  }

  function renderUnits() {
    var box = $('unit-list');
    var html = '';
    var i, u;
    for (i = 0; i < MATHBANK.units.length; i++) {
      u = MATHBANK.units[i];
      html += '<button class="unit-chip' + (menuUnit === u.id ? ' sel' : '') + '" data-unit="' + u.id + '">' +
        '<div class="ui">' + u.icon + '</div>' +
        '<div class="un">' + u.no + '. ' + u.name + '</div>' +
        '<div class="us">' + u.sub + '</div>' +
        '</button>';
    }
    html += '<button class="unit-chip' + (menuUnit === 'all' ? ' sel' : '') + '" data-unit="all">' +
      '<div class="ui">🎲</div><div class="un">전체 단원 랜덤</div>' +
      '<div class="us">6개 단원 혼합</div></button>';
    box.innerHTML = html;

    var chips = box.querySelectorAll('.unit-chip');
    for (var c = 0; c < chips.length; c++) {
      chips[c].addEventListener('click', function () {
        menuUnit = this.getAttribute('data-unit');
        Audio.click();
        renderUnits();
      });
    }

    var desc;
    if (menuUnit === 'all') {
      desc = '여섯 단원이 무작위로 섞여 나옵니다. 레벨업·보스·제단에서 이 문제를 풀어 보상을 얻습니다.';
    } else {
      var sel = MATHBANK.unitById(menuUnit);
      desc = sel.no + '단원 <b>' + sel.name + '</b> — ' + sel.sub + ' 문제가 나옵니다.';
    }
    $('unit-desc').innerHTML = desc;
  }

  /* ---------------------------------------------------------------- 런 시작/종료 */
  function resetGame() {
    G.duel = null;
    G.bossPlan = [
      { t: 180, id: 'boneking' },
      { t: 320, id: 'arithguard' },
      { t: 450, id: 'abyssmage' },
      { t: 600, id: 'shadowlord' }
    ];
    G.duration = 600 + metaBonus().time;
    for (var bpi = 0; bpi < G.bossPlan.length; bpi++) {
      if (G.bossPlan[bpi].id === 'shadowlord') G.bossPlan[bpi].t = G.duration;
    }
    G.feverT = 0;
    G.waveMode = '';
    G.nextEndlessBoss = G.duration + 75;
    G.endlessBossCount = 0;
    G.t = 0;
    autoMoveTarget = null;
    G.kills = 0;
    G.gold = 0;
    G.level = 1;
    G.xp = 0;
    G.xpNext = 5;
    G.wave = 1;
    G.nextWave = 30;
    G.nextElite = 40;
    G.nextEvent = 24;
    G.nextBossIdx = 0;
    G.durationReached = false;
    G.enemies = [];
    G.projectiles = [];
    G.eprojectiles = [];
    G.gems = [];
    G.pickups = [];
    G.particles = [];
    G.texts = [];
    G.hazards = [];
    G.beacons = [];
    G.effects = [];
    G.boss = null;
    G.bossKilled = 0;
    G.damageDealt = 0;
    G.shrinesTaken = 0;
    G.chestsOpened = 0;
    G.pendingLevel = 0;
    G.over = false;
    G.victory = false;
    G.combo = 0;
    G.comboT = 0;
    G.spawnAcc = 0;
    G.cam.x = 0;
    G.cam.y = 0;
    G.cam.shake = 0;
    G.rerolls = 3 + metaBonus().reroll;
    G.rarityCap = null;
    G.asked = {};
    G.quiz = { total: 0, first: 0, correct: 0, byUnit: {} };
  }

  function performPendingRefresh() {
    if (!refreshPending || (G.state !== 'play' && G.state !== 'pause') || !G.player) return;
    var game = {};
    for (var key in G) {
      if (!Object.prototype.hasOwnProperty.call(G, key) ||
          key === 'boss' || key === 'cls' || key === 'unit') continue;
      game[key] = G[key];
    }
    var snapshot = {
      expiresAt: Date.now() + 120000,
      state: G.state,
      classId: G.cls && G.cls.id,
      unitId: G.unitId,
      bossId: G.boss && G.boss.id,
      autoMoveTarget: autoMoveTarget,
      menuSel: menuSel,
      menuUnit: menuUnit,
      adminRevision: adminRevision,
      reloadRevision: reloadRevision,
      game: game
    };
    try {
      window.sessionStorage.setItem(RUN_SNAPSHOT_KEY, JSON.stringify(snapshot));
    } catch (err) {
      refreshPending = false;
      toast('새로고침을 취소했습니다 · 게임 상태를 저장할 수 없습니다');
      return;
    }
    refreshPending = false;
    isRefreshing = true;
    window.location.reload();
  }

  function restoreRunSnapshot() {
    var raw;
    try {
      raw = window.sessionStorage.getItem(RUN_SNAPSHOT_KEY);
      if (raw) window.sessionStorage.removeItem(RUN_SNAPSHOT_KEY);
    } catch (err) {
      return false;
    }
    if (!raw) return false;
    try {
      var snapshot = JSON.parse(raw);
      if (!snapshot || snapshot.expiresAt < Date.now() || !snapshot.game ||
          !snapshot.game.player || !snapshot.classId ||
          (snapshot.state !== 'play' && snapshot.state !== 'pause')) return false;
      for (var key in snapshot.game) {
        if (Object.prototype.hasOwnProperty.call(snapshot.game, key)) G[key] = snapshot.game[key];
      }
      G.cls = classById(snapshot.classId);
      G.unitId = snapshot.unitId || 'all';
      G.unit = MATHBANK.unitById(G.unitId);
      G.boss = null;
      if (snapshot.bossId) {
        for (var i = 0; i < G.enemies.length; i++) {
          if (G.enemies[i].id === snapshot.bossId) { G.boss = G.enemies[i]; break; }
        }
      }
      G.state = 'play';
      autoMoveTarget = snapshot.autoMoveTarget || null;
      menuSel = snapshot.menuSel || G.cls.id;
      menuUnit = snapshot.menuUnit || G.unitId;
      adminRevision = Math.max(0, Number(snapshot.adminRevision) || 0);
      reloadRevision = Math.max(0, Number(snapshot.reloadRevision) || 0);
      reloadRevisionReady = true;
      Input.keys = {};
      exitSent = false;
      return snapshot.state;
    } catch (err) {
      showError('진행 중인 게임 상태를 복구하지 못했습니다.');
      return false;
    }
  }

  function startRun(classId) {
    if (!profile.name) { requireName(); return; }
    if (!/^6-[1-6]$/.test(profile.group)) { requireGroup(); return; }
    if (deviceKicked) return;
    if (!kickStatusReady) {
      toast('관리자 연결을 확인하고 있습니다. 잠시 후 다시 시작하세요.');
      pullAdminState();
      return;
    }
    G.classSel = classId || menuSel;
    var isRandomCls = G.classSel === 'random';
    var chosenClsId = isRandomCls ? pickRandomClassId() : G.classSel;
    G.randomClass = isRandomCls;
    G.cls = classById(chosenClsId);
    G.unitId = menuUnit;
    G.unit = MATHBANK.unitById(menuUnit);
    resetGame();
    G.player = makePlayer(G.cls);
    if (pendingAdminLevel !== null) {
      applyRunLevel(pendingAdminLevel);
      pendingAdminLevel = null;
    }
    G.player.x = 0;
    G.player.y = 0;
    G.state = 'play';
    Input.keys = {};
    exitSent = false;
    closeModal();
    $('menu').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('hud').classList.remove('duel-on', 'coop-on');
    $('duel-bar').classList.add('hidden');
    $('mobile-hint').classList.add('hidden');
    if ('ontouchstart' in window && window.innerWidth < 900) {
      $('mobile-hint').classList.remove('hidden');
      setTimeout(function () { $('mobile-hint').classList.add('hidden'); }, 3200);
    }
    renderSlots();
    syncHUD(1);
    applyProfileToUI();
    Audio.unlock();
    Audio.click();
    banner(profile.name + ' 님 · ' + (isRandomCls ? '🎲 랜덤 ' : '') + G.cls.name + ' · ' + fmtTime(G.duration) + ' 최종 보스전');
    if (isRandomCls) toast('🎲 랜덤 클래스: ' + G.cls.name + ' · 체력/공격 -4%, 이동 -2%');
    resize();
    if (!progress.firstSeen) { progress.firstSeen = Date.now(); saveProgress(); }
    logEventSafe('run_start', (G.unit ? (G.unit.no + '. ' + G.unit.name) : '전체 단원 랜덤') + ' · ' + G.cls.name + (isRandomCls ? ' (랜덤)' : ''));
    publish();
  }

  function endRun(victory) {
    if (deviceKicked || G.state === 'kicked') return;
    if (G.state === 'result') return;
    G.state = 'result';
    var survived = G.t;
    var bonus = victory ? 250 : 0;
    var earned = Math.floor(G.gold + bonus);

    save.gold += earned;
    save.totalGold += earned;
    save.runs++;
    var newBestTime = survived > save.best.time;
    var newBestKill = G.kills > save.best.kills;
    var newBestLv = G.level > save.best.level;
    save.best.time = Math.max(save.best.time, survived);
    save.best.kills = Math.max(save.best.kills, G.kills);
    save.best.level = Math.max(save.best.level, G.level);
    if (victory) save.best.victory = true;
    persist();

    var score = runScoreOf(survived);
    progress.runs++;
    progress.lastScore = score;
    if (score > progress.bestScore) progress.bestScore = score;
    progress.bestTime = Math.max(progress.bestTime, Math.round(survived));
    progress.bestLevel = Math.max(progress.bestLevel, G.level);
    progress.bestKills = Math.max(progress.bestKills, G.kills);
    saveProgress();
    publish();
    submitRankingSafe();
    logEventSafe('run_end', (G.unit ? (G.unit.no + '. ' + G.unit.name) : '전체 단원 랜덤') +
      ' · ' + fmtTime(survived) + ' · Lv.' + G.level + ' · 처치 ' + G.kills + ' · 점수 ' + score + (victory ? ' · 승리' : ''));

    hideJoystick();
    $('hud').classList.add('hidden');

    var statHtml = '<div class="stat-grid">' +
      '<div class="sg"><span>점수</span><b>' + fmt(score) + '</b></div>' +
      '<div class="sg"><span>생존 시간</span><b>' + fmtTime(survived) + (newBestTime ? ' ★' : '') + '</b></div>' +
      '<div class="sg"><span>처치</span><b>' + fmt(G.kills) + (newBestKill ? ' ★' : '') + '</b></div>' +
      '<div class="sg"><span>레벨</span><b>' + G.level + (newBestLv ? ' ★' : '') + '</b></div>' +
      '<div class="sg"><span>가한 피해</span><b>' + fmt(G.damageDealt) + '</b></div>' +
      '<div class="sg"><span>상자</span><b>' + G.chestsOpened + '</b></div>' +
      '<div class="sg"><span>제단</span><b>' + G.shrinesTaken + '</b></div>' +
      '</div>';

    var loadout = '<div class="loadout">' +
      '<div><h3>무기</h3>' + G.player.weapons.map(function (w) {
        var d = WEAPONS[w.id];
        return '<div class="lo-row"><span class="li">' + d.icon + '</span><span class="ll">' +
          (w.awk ? d.evoName : d.name) + '</span><span class="lv">Lv.' + w.lv + (w.awk ? ' ✦' : '') + '</span></div>';
      }).join('') + '</div>' +
      '<div><h3>유물</h3>' + G.player.relics.map(function (r) {
        var d = RELICS[r.id];
        return '<div class="lo-row"><span class="li">' + d.icon + '</span><span class="ll">' + d.name +
          '</span><span class="lv">Lv.' + r.lv + '</span></div>';
      }).join('') + '</div></div>';

    openModal(
      '<div class="result-big' + (victory ? '' : ' lose') + '">' +
      '<div class="rt">' + (victory ? '승리' : '전투 종료') + '</div>' +
      '<div class="rs">' + (victory ? '성문 너머의 어둠을 밝혔다 · 최종 보스 격파' : '어둠이 너를 삼켰다. 골드는 남는다.') + '</div>' +
      '</div>' +
      '<div class="gold-earned">◈ ' + fmt(earned) + (bonus ? ' <small>승리 보너스 +' + bonus + ' 포함</small>' : '') + '</div>' +
      '<p class="result-unit">' + escapeHtml(profile.name || '') + (profile.group ? ' · ' + escapeHtml(profile.group) : '') +
      ' · 던전 · ' + (G.unit ? (G.unit.no + '. ' + G.unit.name) : '전체 단원 랜덤') + '</p>' +
      statHtml + quizStatsHTML() + loadout +
      '<div class="modal-foot">' +
      '<button class="btn primary" id="btn-again">다시 도전</button>' +
      '<button class="btn" id="btn-shop">강화 상점</button>' +
      '</div>'
    );

    $('btn-again').addEventListener('click', function () { startRun(G.classSel || G.cls.id); });
    $('btn-shop').addEventListener('click', function () {
      closeModal();
      G.state = 'menu';
      G.player = null;
      $('menu').classList.remove('hidden');
      renderMenu();
    });
    Audio.levelup();
  }

  /* 10분은 최종 보스가 등장하는 시점이며, 이후에도 런을 계속할 수 있습니다. */
  function checkTimeUp() {
    if (G.duel && G.duel.active) return false; /* 1:1 대전·협동 모험은 서버 제한 시간으로 종료됩니다. */
    if (!G.player || G.durationReached || G.t < G.duration || !isLiveState(G.state)) return false;
    G.durationReached = true;
    banner('10분 생존 성공! 계속해서 싸우세요');
    return false;
  }

  function goMenu() {
    closeModal();
    G.state = 'menu';
    G.player = null;
    $('hud').classList.add('hidden');
    $('menu').classList.remove('hidden');
    renderMenu();
    loadRankings();
    refreshDuelStats(true);
  }

  /* ---------------------------------------------------------------- 레벨업 */
  var RARITY_ORDER = ['common', 'rare', 'epic', 'legend'];

  function rarityRoll(luck, cap) {
    var w = {
      common: Math.max(6, 50 - luck * 0.55),
      rare: 30 + luck * 0.1,
      epic: 14 + luck * 0.28,
      legend: 6 + luck * 0.17
    };
    var total = w.common + w.rare + w.epic + w.legend;
    var r = Math.random() * total;
    var out;
    if (r < w.common) out = RARITIES.common;
    else {
      r -= w.common;
      if (r < w.rare) out = RARITIES.rare;
      else {
        r -= w.rare;
        if (r < w.epic) out = RARITIES.epic;
        else out = RARITIES.legend;
      }
    }
    if (cap) {
      var ci = RARITY_ORDER.indexOf(cap);
      var oi = RARITY_ORDER.indexOf(out.key);
      if (ci >= 0 && oi > ci) out = RARITIES[RARITY_ORDER[ci]];
    }
    return out;
  }

  function weaponPowerBonus(rarity) {
    if (rarity.key === 'rare') return 0.08;
    if (rarity.key === 'epic') return 0.16;
    if (rarity.key === 'legend') return 0.26;
    return 0;
  }
  function relicPotency(rarity) {
    if (rarity.key === 'rare') return 1.15;
    if (rarity.key === 'epic') return 1.3;
    if (rarity.key === 'legend') return 1.5;
    return 1;
  }

  function buildOfferPool() {
    var p = G.player;
    var pool = [];
    var i, w, r;

    /* 각성 */
    for (i = 0; i < p.weapons.length; i++) {
      w = p.weapons[i];
      var def = WEAPONS[w.id];
      if (w.lv >= 5 && !w.awk && hasRelic(p, def.evoRelic)) {
        pool.push({ kind: 'awaken', weaponId: w.id });
      }
    }

    if (p.weapons.length < 5) {
      for (i = 0; i < WEAPON_IDS.length; i++) {
        if (!hasWeapon(p, WEAPON_IDS[i])) pool.push({ kind: 'weaponNew', weaponId: WEAPON_IDS[i] });
      }
    }
    for (i = 0; i < p.weapons.length; i++) {
      if (p.weapons[i].lv < 5) pool.push({ kind: 'weaponUp', weaponId: p.weapons[i].id });
    }
    if (p.relics.length < 5) {
      for (i = 0; i < RELIC_IDS.length; i++) {
        if (!hasRelic(p, RELIC_IDS[i])) pool.push({ kind: 'relicNew', relicId: RELIC_IDS[i] });
      }
    }
    for (i = 0; i < p.relics.length; i++) {
      if (p.relics[i].lv < 5) pool.push({ kind: 'relicUp', relicId: p.relics[i].id });
    }
    for (i = 0; i < STAT_CARDS.length; i++) pool.push({ kind: 'stat', statId: STAT_CARDS[i].id });

    return pool;
  }

  function makeOffer(entry) {
    var p = G.player;
    var rarity = rarityRoll(p.s.luck, G.rarityCap);
    var o = { kind: entry.kind, rarity: rarity };
    var d, w, r, sc;

    if (entry.kind === 'awaken') {
      w = hasWeapon(p, entry.weaponId);
      d = WEAPONS[entry.weaponId];
      o.rarity = { key: 'awaken', name: '각성', color: '#ffd166', mult: 1 };
      o.icon = d.icon;
      o.title = '각성 · ' + d.evoName;
      o.lvText = '무기 각성';
      o.desc = d.evoDesc;
      o.apply = function () {
        w.awk = true;
        Audio.awaken();
        banner('무기 각성! ' + d.evoName);
        addParticles(p.x, p.y, 40, '#ffd166', 240, 3.6, 0.9);
        shake(7);
      };
      return o;
    }

    if (entry.kind === 'weaponNew' || entry.kind === 'weaponUp') {
      d = WEAPONS[entry.weaponId];
      w = hasWeapon(p, entry.weaponId);
      var pw = weaponPowerBonus(rarity);
      o.icon = d.icon;
      o.title = d.name;
      o.lvText = entry.kind === 'weaponNew' ? '새 무기 · Lv.1' : 'Lv.' + w.lv + ' → Lv.' + (w.lv + 1);
      o.desc = d.desc;
      if (pw > 0) o.desc += ' <span class="tag-up">위력 +' + Math.round(pw * 100) + '%</span>';
      o.apply = function () {
        if (entry.kind === 'weaponNew') {
          addWeapon(p, entry.weaponId);
          var nw = hasWeapon(p, entry.weaponId);
          nw.dmgBonus = pw;
          nw.timer = 0.2;
        } else {
          var ww = hasWeapon(p, entry.weaponId);
          ww.lv = Math.min(5, ww.lv + 1);
          ww.dmgBonus += pw;
        }
        Audio.click();
      };
      return o;
    }

    if (entry.kind === 'relicNew' || entry.kind === 'relicUp') {
      d = RELICS[entry.relicId];
      r = hasRelic(p, entry.relicId);
      var pot = relicPotency(rarity);
      o.icon = d.icon;
      o.title = d.name;
      o.lvText = entry.kind === 'relicNew' ? '새 유물 · Lv.1' : 'Lv.' + r.lv + ' → Lv.' + (r.lv + 1);
      o.desc = d.desc + (pot > 1 ? ' <span class="tag-up">효과 +' + Math.round((pot - 1) * 100) + '%</span>' : '');
      o.apply = function () {
        if (entry.kind === 'relicNew') {
          addRelic(p, entry.relicId);
          hasRelic(p, entry.relicId).pot = pot;
        } else {
          var rr = hasRelic(p, entry.relicId);
          rr.lv = Math.min(5, rr.lv + 1);
          rr.pot = Math.max(rr.pot || 1, pot);
        }
        Audio.click();
      };
      return o;
    }

    /* 스탯 카드 */
    sc = null;
    for (var s = 0; s < STAT_CARDS.length; s++) if (STAT_CARDS[s].id === entry.statId) sc = STAT_CARDS[s];
    var val = sc.per * rarity.mult;
    o.icon = sc.icon;
    o.title = sc.name;
    o.lvText = '영구 강화';
    var shown = sc.fmt === 'pct' ? '+' + Math.round(val * 100) + '%' :
      (sc.fmt === 'rate' ? '+' + val.toFixed(2) + '/s' : '+' + Math.round(val));
    o.desc = sc.desc + ' <b>' + shown + '</b>';
    o.apply = function () {
      if (sc.stat === 'maxHp') {
        p.bonus.maxHp += val;
        recalc(p);
        p.hp = Math.min(p.s.maxHp, p.hp + val);
      } else {
        p.bonus[sc.stat] += val;
        recalc(p);
      }
      Audio.click();
    };
    return o;
  }

  var currentOffers = [];

  function openLevelUp() {
    G.state = 'levelup';
    Audio.levelup();
    currentOffers = rollOffers();
    G.rarityCap = null;
    renderLevelUp();
  }

  function rollOffers() {
    var pool = buildOfferPool();
    /* 각성은 반드시 1장 포함 */
    var awaken = [];
    var rest = [];
    for (var i = 0; i < pool.length; i++) {
      if (pool[i].kind === 'awaken') awaken.push(pool[i]); else rest.push(pool[i]);
    }
    shuffle(rest);
    var picks = [];
    if (awaken.length > 0) picks.push(makeOffer(awaken[0]));
    var used = {};
    for (var j = 0; j < rest.length && picks.length < 3; j++) {
      var key = rest[j].kind + ':' + (rest[j].weaponId || rest[j].relicId || rest[j].statId);
      if (used[key]) continue;
      used[key] = true;
      picks.push(makeOffer(rest[j]));
    }
    while (picks.length < 3) {
      picks.push(makeOffer({ kind: 'stat', statId: pick(STAT_CARDS).id }));
    }
    return picks;
  }

  function renderLevelUp() {
    var html = '<div class="modal-head"><h2>레벨 업 <span class="lvl">Lv.' + G.level + '</span></h2>' +
      '<p>카드 선택을 마치면 바라보던 방향으로 맵 끝까지 자동 이동합니다</p></div><div class="cards">';
    for (var i = 0; i < currentOffers.length; i++) {
      var o = currentOffers[i];
      html += '<button class="card" data-r="' + o.rarity.key + '" data-i="' + i + '">' +
        '<span class="key">' + (i + 1) + '</span>' +
        '<div class="rarity">' + o.rarity.name + '</div>' +
        '<div class="cicon">' + o.icon + '</div>' +
        '<div class="cname">' + o.title + '</div>' +
        '<div class="clv">' + o.lvText + '</div>' +
        '<div class="cdesc">' + o.desc + '</div>' +
        '</button>';
    }
    html += '</div><div class="modal-foot">' +
      '<button class="btn reroll" id="btn-reroll"' + (G.rerolls <= 0 ? ' disabled' : '') + '>🎲 리롤 (' + G.rerolls + ')</button>' +
      '</div>';
    openModal(html, 'levelup');
    var cards = $('modal').querySelectorAll('.card');
    for (var c = 0; c < cards.length; c++) {
      cards[c].addEventListener('click', function () {
        chooseOffer(parseInt(this.getAttribute('data-i'), 10));
      });
    }
    $('btn-reroll').addEventListener('click', function () { doReroll(); });
  }

  function doReroll() {
    if (G.rerolls <= 0) { Audio.deny(); return; }
    G.rerolls--;
    currentOffers = rollOffers();
    Audio.chest();
    renderLevelUp();
  }

  function chooseOffer(i) {
    if (deviceKicked) return;
    var o = currentOffers[i];
    if (!o) return;
    o.apply();
    recalc(G.player);
    G.pendingLevel = Math.max(0, G.pendingLevel - 1);
    renderSlots();
    syncHUD(1);
    if (G.pendingLevel > 0) {
      currentOffers = rollOffers();
      renderLevelUp();
    } else {
      closeModal();
      G.state = 'play';
      lastTs = 0;
      startAutoMoveToEdge();
    }
  }

  /* ---------------------------------------------------------------- 지혜의 시험 (6학년 2학기) */
  var quizState = null;

  function openQuiz(opts) {
    if (G.state !== 'play') return;
    var prob;
    if (G.duel && G.duel.active && G.duel === duelState && G.duel.phase === 'play') {
      /* 실제 게임 대전·협동: 같은 시드 — 매 문제 새 시드(문제 일련번호)로 보기 순서까지 동일하게 섞습니다. */
      G.duel.qSerial = (G.duel.qSerial || 0) + 1;
      prob = makeSeededProblem(G.unitId, !!opts.hard, ((G.duel.seed >>> 0) + G.duel.qSerial * 7919) >>> 0);
    } else {
      prob = MATHBANK.make(G.unitId, !!opts.hard, G.asked);
    }
    quizState = {
      prob: prob, hard: !!opts.hard, reason: opts.reason,
      onDone: opts.onDone, title: opts.title || '지혜의 시험',
      sub: opts.sub || '', attempts: 0, locked: false, firstTry: false, outcome: false
    };
    G.state = 'quiz';
    Audio.quizOpen();
    renderQuiz();
  }

  function renderQuiz() {
    var q = quizState;
    var html = '<div class="modal-head quiz-head">' +
      '<div class="quiz-unit">6학년 2학기 · ' + q.prob.unitNo + '. ' + q.prob.unitName + '</div>' +
      '<h2>' + q.title + '</h2>' +
      '<p>' + q.sub + '</p></div>' +
      '<div class="quiz-q">' + q.prob.q + '</div>' +
      '<form class="quiz-input" id="quiz-answer-form">' +
      '<label for="quiz-answer-input">키보드로 답 입력</label>' +
      '<div class="quiz-input-row">' +
      '<input id="quiz-answer-input" type="text" inputmode="text" autocomplete="off" placeholder="정답을 입력하세요" />' +
      '<button class="btn primary" type="submit">확인</button>' +
      '</div></form>' +
      '<div class="quiz-choices">';
    for (var i = 0; i < q.prob.choices.length; i++) {
      html += '<button class="qchoice" data-i="' + i + '"><span class="qnum">' + (i + 1) + '</span><span class="qtext">' + q.prob.choices[i] + '</span></button>';
    }
    var note = q.reason === 'boss' ? '정답이면 방어막이 깨지고 큰 피해를 줍니다'
      : (q.reason === 'shrine' ? '정답이면 큰 보상을 받습니다' : '첫 시도에 맞히면 정답 보너스');
    html += '</div><div class="quiz-feedback" id="quiz-feedback"></div>' +
      '<div class="modal-foot" id="quiz-foot"><span class="quiz-note">' + note + '</span></div>';
    openModal(html, 'quiz');
    var btns = $('modal').querySelectorAll('.qchoice');
    for (var b = 0; b < btns.length; b++) {
      /* 새 문제를 띄울 때마다 보기 상태를 완전히 초기화 (이전 문제의 초록 정답 표시·비활성 잔상 제거) */
      btns[b].classList.remove('correct', 'wrong', 'sel', 'picked');
      btns[b].disabled = false;
      btns[b].removeAttribute('aria-pressed');
      btns[b].style.cssText = '';
      btns[b].addEventListener('click', function () {
        answerQuiz(parseInt(this.getAttribute('data-i'), 10));
      });
    }
    var fbEl = $('quiz-feedback');
    if (fbEl) { fbEl.innerHTML = ''; fbEl.className = 'quiz-feedback'; }
    var footEl = $('quiz-foot');
    if (footEl) footEl.innerHTML = '<span class="quiz-note">' + note + '</span>';
    var form = $('quiz-answer-form');
    var input = $('quiz-answer-input');
    if (input) input.value = '';
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        submitTypedQuiz();
      });
    }
    if (input) {
      setTimeout(function () {
        input.focus();
        input.select();
      }, 0);
    }
  }

  function recordQuiz(prob, firstTry, solved) {
    var s = G.quiz;
    if (!s) return;
    s.total++;
    if (firstTry) s.first++;
    if (solved) s.correct++;
    var u = s.byUnit[prob.unit];
    if (!u) u = s.byUnit[prob.unit] = { total: 0, first: 0, correct: 0, name: prob.unitName, no: prob.unitNo };
    u.total++;
    if (firstTry) u.first++;
    if (solved) u.correct++;
    noteQuiz(prob.unit, firstTry, solved);
  }

  function answerQuiz(idx) {
    var q = quizState;
    if (!q || q.locked) return;
    var chosenText = typeof idx === 'string' ? idx : null;
    if (chosenText !== null) idx = -1;
    var btns = $('modal').querySelectorAll('.qchoice');
    var fb = $('quiz-feedback');
    var ok = idx === q.prob.answer;
    var i;

    if (ok) {
      q.locked = true;
      q.firstTry = q.attempts === 0;
      q.outcome = true;
      recordQuiz(q.prob, q.firstTry, true);
      for (i = 0; i < btns.length; i++) {
        btns[i].disabled = true;
        if (i === q.prob.answer) btns[i].classList.add('correct');
      }
      Audio.quizCorrect();
      var okMsg;
      if (q.reason === 'boss') okMsg = '정답! 방어막이 깨집니다.';
      else if (q.reason === 'shrine') okMsg = '정답! 큰 보상이 열립니다.';
      else okMsg = q.firstTry ? '첫 시도 성공 — 정답 보너스가 적용됩니다.' : '정답입니다. 카드가 열립니다.';
      fb.innerHTML = '<span class="ok">정답!</span> ' + okMsg +
        '<div class="hintbox"><b>풀이</b> · ' + q.prob.sol + '</div>';
      logQuizSafe(q.prob, chosenText !== null ? chosenText : q.prob.choices[idx], q.firstTry);
      if (G.duel && G.duel.active && G.duel === duelState && G.duel.phase === 'play') {
        G.duel.correct++;
        if (G.duel.mode === 'coop') {
          /* 협동: 정답마다 팀원에게 체력 +10 · 지원 번개/파동 */
          duelSendAttack(1, q.reason === 'shrine' ? '제단 정답' : (q.reason === 'boss' ? '방어막 정답' : '레벨업 정답'));
        } else {
          var pw = q.reason === 'shrine' ? 2 : (q.reason === 'boss' ? 2 : 1);
          duelSendAttack(pw, q.reason === 'shrine' ? '제단 정답' : (q.reason === 'boss' ? '방어막 정답' : '레벨업 정답'));
        }
      }
      showQuizContinue('계속');
    } else {
      q.attempts++;
      if (idx >= 0 && btns[idx]) {
        btns[idx].classList.add('wrong');
        btns[idx].disabled = true;
      }
      Audio.quizWrong();
      if (G.duel && G.duel.active && G.duel === duelState && G.duel.phase === 'play') {
        duelQuizPenalty(q.attempts >= 2 ? 4 : 3);
        if (duelState && duelState.finished) return;
      }
      if (q.attempts >= 2) {
        q.locked = true;
        q.outcome = false;
        recordQuiz(q.prob, false, false);
        if (G.duel && G.duel.active && G.duel === duelState && G.duel.phase === 'play') { G.duel.wrong++; duelDirty(); }
        for (i = 0; i < btns.length; i++) {
          btns[i].disabled = true;
          if (i === q.prob.answer) btns[i].classList.add('correct');
        }
        fb.innerHTML = '<span class="no">두 번 모두 아쉬웠습니다.</span> 정답은 ' + q.prob.choices[q.prob.answer] + ' 입니다.' +
          '<div class="hintbox"><b>풀이</b> · ' + q.prob.sol + '</div>';
        logQuizSafe(q.prob, chosenText !== null ? chosenText : q.prob.choices[idx], false);
        showQuizContinue('계속 (보상 축소)');
      } else {
        fb.innerHTML = '<span class="no">다시 한 번!</span> 한 번 더 도전할 수 있습니다.' +
          '<div class="hintbox"><b>힌트</b> · ' + q.prob.hint + '</div>';
      }
    }
  }

  function normalizeQuizAnswer(value) {
    var s = plainText(value);
    s = s.replace(/&nbsp;/gi, ' ')
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, '')
      .replace(/,/g, '')
      .toLowerCase();
    s = s.replace(/(개|cm2|cm²|m2|m²|km|cm|m|kg|원)$/g, '');
    return s;
  }

  function submitTypedQuiz() {
    var q = quizState;
    var input = $('quiz-answer-input');
    if (!q || q.locked || !input) return;
    var typed = input.value.trim();
    if (!typed) {
      input.focus();
      return;
    }
    var normalized = normalizeQuizAnswer(typed);
    var choices = q.prob.choices;
    for (var i = 0; i < choices.length; i++) {
      if (normalizeQuizAnswer(choices[i]) === normalized) {
        input.value = '';
        answerQuiz(i);
        return;
      }
    }
    answerQuiz(typed);
  }

  function showQuizContinue(label) {
    var foot = $('quiz-foot');
    foot.innerHTML = '<button class="btn primary" id="quiz-next">' + label + '</button>';
    $('quiz-next').addEventListener('click', finishQuiz);
  }

  function finishQuiz() {
    if (deviceKicked) { quizState = null; return; }
    var q = quizState;
    if (!q) return;
    var cb = q.onDone;
    var ok = q.outcome;
    quizState = null;
    closeModal();
    G.state = 'play';
    if (cb) cb(ok, q);
  }

  function openQuizForLevel() {
    openQuiz({
      hard: G.level >= 9,
      reason: 'levelup',
      title: '지혜의 시험',
      sub: '문제를 풀면 카드가 열립니다 · Lv.' + G.level,
      onDone: function (ok, q) {
        var bonus = 0;
        if (ok && q.firstTry) {
          bonus = 18 + G.level * 3;
          G.gold += bonus;
          healPlayer(G.player.s.maxHp * 0.08, true);
          G.rarityCap = null;
          toast('정답 보너스 +' + bonus + ' 골드 · 체력 회복');
        } else if (ok) {
          bonus = 8;
          G.gold += bonus;
          G.rarityCap = 'rare';
          toast('정답! +' + bonus + ' 골드');
        } else {
          G.rarityCap = 'common';
          toast('카드는 열리지만 등급이 제한됩니다');
        }
        openLevelUp();
      }
    });
  }

  function openQuizForBoss(b) {
    openQuiz({
      hard: true,
      reason: 'boss',
      title: '방어막 해제',
      sub: b.name + '의 약점을 파악하라 · 정답이면 큰 피해',
      onDone: function (ok) {
        if (!b || b.dead) return;
        b.shield = false;
        b.quizDone = true;
        b.quizPending = false;
        banner(ok ? '방어막 파괴! 결정적 피해' : '방어막 파괴');
        shake(9);
        Audio.bossDie();
        damageEnemy(b, b.maxHp * (ok ? 0.11 : 0.05), false, { color: '#ffd166' });
        addParticles(b.x, b.y, 26, '#ffd166', 220, 3.4);
        if (b.type === 'arithguard' && !b.dead) {
          b.shieldT = ok ? 12 : 8;
          toast(ok ? '수학 방어막 파괴! ' + b.shieldT + '초 동안 방어막이 꺼집니다' : '방어막이 잠시 꺼집니다');
        }
      }
    });
  }

  function quizStatsHTML() {
    var s = G.quiz;
    var html = '<div class="qstat"><h3>6학년 2학기 문제 기록</h3>';
    if (!s || s.total === 0) {
      html += '<div class="qrow"><span class="qn">아직 푼 문제가 없습니다</span></div></div>';
      return html;
    }
    var rate = Math.round((s.first / s.total) * 100);
    html += '<div class="qrow"><span class="qn">첫 시도 정답률</span><span class="bar2"><i style="width:' + rate + '%"></i></span><span class="qv">' + rate + '% (' + s.total + '문제)</span></div>';
    for (var i = 0; i < MATHBANK.units.length; i++) {
      var u = MATHBANK.units[i];
      var b = s.byUnit[u.id];
      if (!b) continue;
      var r2 = Math.round((b.first / b.total) * 100);
      html += '<div class="qrow"><span class="qn">' + u.no + '. ' + u.name + '</span><span class="bar2"><i style="width:' + r2 + '%"></i></span><span class="qv">' + r2 + '% (' + b.total + ')</span></div>';
    }
    html += '</div>';
    return html;
  }

  /* ---------------------------------------------------------------- 보물상자 */
  function rollReward() {
    var p = G.player;
    var pool = [];
    pool.push({
      w: 16, icon: '❤', name: '생명력 회복', apply: function () {
        var h = Math.round(p.s.maxHp * 0.35);
        healPlayer(h, true);
        return '+' + h + ' HP';
      }
    });
    var upWeapons = p.weapons.filter(function (w) { return w.lv < 5; });
    if (upWeapons.length) {
      pool.push({
        w: 20, icon: '⚔', name: '무기 강화', apply: function () {
          var w = pick(upWeapons);
          w.lv++;
          var d = WEAPONS[w.id];
          return d.name + ' Lv.' + w.lv;
        }
      });
    }
    var upRelics = p.relics.filter(function (r) { return r.lv < 5; });
    if (upRelics.length) {
      pool.push({
        w: 18, icon: '💎', name: '유물 강화', apply: function () {
          var r = pick(upRelics);
          r.lv++;
          var d = RELICS[r.id];
          return d.name + ' Lv.' + r.lv;
        }
      });
    }
    pool.push({
      w: 12, icon: '🎲', name: '리롤', apply: function () {
        G.rerolls++;
        return '리롤 +1';
      }
    });
    pool.push({
      w: 14, icon: '✨', name: '경험치', apply: function () {
        var v = Math.round(G.xpNext * 0.45);
        gainXP(v);
        return '+' + v + ' XP';
      }
    });
    pool.push({
      w: 12, icon: '🔮', name: '공격력', apply: function () {
        p.bonus.atk += 0.06;
        recalc(p);
        return '공격력 +6%';
      }
    });
    pool.push({
      w: 10, icon: '⚡', name: '무기 위력', apply: function () {
        for (var i = 0; i < p.weapons.length; i++) p.weapons[i].dmgBonus += 0.05;
        return '모든 무기 +5%';
      }
    });

    var total = 0, i;
    for (i = 0; i < pool.length; i++) total += pool[i].w;
    var r = Math.random() * total;
    for (i = 0; i < pool.length; i++) {
      r -= pool[i].w;
      if (r <= 0) return pool[i];
    }
    return pool[0];
  }

  function openChest() {
    if (G.state !== 'play') return;
    G.state = 'chest';
    G.chestsOpened++;
    Audio.chest();
    var n = chance(0.3 + G.player.s.luck * 0.012) ? 3 : 2;
    var rewards = [];
    for (var i = 0; i < n; i++) rewards.push(rollReward());
    showChest(rewards);
  }

  function showChest(rewards) {
    var names = rewards.map(function (r) { return r.icon + ' ' + r.name; });
    var html = '<div class="modal-head"><h2>🎁 보물상자</h2><p>행운이 갈라놓은 전리품</p></div>' +
      '<div class="chest-wrap">' +
      '<div class="chest-icon">🎁</div>' +
      '<div class="roulette"><div class="strip" id="strip"></div><div class="frame"></div></div>' +
      '<div class="rewards" id="rewards" style="visibility:hidden"></div>' +
      '</div>' +
      '<div class="modal-foot"><button class="btn primary" id="btn-chest-ok" disabled>계속</button></div>';
    openModal(html);

    var pool = ['❤ 생명력', '⚔ 무기 강화', '💎 유물 강화', '🎲 리롤', '✨ 경험치', '🔮 공격력', '⚡ 무기 위력'];
    var strip = $('strip');
    var rowH = 44;
    var pre = 16;
    var total = pre + names.length + 3;
    var rowsHtml = '';
    for (var i = 0; i < total; i++) {
      var label = i >= pre && i < pre + names.length ? names[i - pre] : pick(pool);
      rowsHtml += '<div class="rrow' + (i >= pre && i < pre + names.length ? ' hit' : '') + '">' + label + '</div>';
    }
    strip.innerHTML = rowsHtml;

    var boxH = 132;
    var targetY = -(pre * rowH) + (boxH / 2 - rowH / 2);
    var t0 = 0;
    function step(ts) {
      if (deviceKicked) return;
      if (!t0) t0 = ts;
      var prog = clamp((ts - t0) / 2300, 0, 1);
      var ease = 1 - Math.pow(1 - prog, 3);
      strip.style.transform = 'translateY(' + (targetY * ease).toFixed(1) + 'px)';
      if (prog < 1) {
        requestAnimationFrame(step);
      } else {
        var listHtml = '';
        for (var k = 0; k < rewards.length; k++) {
          var res = rewards[k].apply();
          listHtml += '<div class="reward-row" style="animation-delay:' + (k * 0.12) + 's">' +
            '<span class="ric">' + rewards[k].icon + '</span>' +
            '<span class="rname">' + rewards[k].name + '</span>' +
            '<span class="rval">' + res + '</span></div>';
        }
        recalc(G.player);
        renderSlots();
        syncHUD(1);
        var rw = $('rewards');
        rw.innerHTML = listHtml;
        rw.style.visibility = 'visible';
        var ok = $('btn-chest-ok');
        ok.disabled = false;
        ok.addEventListener('click', function () {
          closeModal();
          G.state = 'play';
          lastTs = 0;
        });
      }
    }
    requestAnimationFrame(step);
  }

  /* ---------------------------------------------------------------- 제단 */
  function openShrine(b) {
    if (G.state !== 'play') return;
    b.used = true;
    G.state = 'shrine';
    G.shrinesTaken++;
    Audio.shrine();
    var p = G.player;
    var html = '';

    if (b.type === 'bless') {
      html = '<div class="modal-head"><div class="shrine-icon">🕯️</div><h2>축복의 제단</h2>' +
        '<p>빛나는 제단이 네 갈래 은총을 내민다</p></div><div class="shrine-choices">' +
        '<button class="choice" data-c="heal"><div class="ct">❤ 생명의 은총</div><div class="cd"><span class="gain">최대 체력의 45% 회복</span> · 즉시 적용</div></button>' +
        '<button class="choice" data-c="atk"><div class="ct">⚔ 힘의 은총</div><div class="cd"><span class="gain">공격력 +9%</span> (이번 런 영구)</div></button>' +
        '<button class="choice" data-c="gold"><div class="ct">◈ 탐욕의 은총</div><div class="cd"><span class="gain">골드 +90</span> 즉시 획득</div></button>' +
        '<button class="choice" data-c="wisdom"><div class="ct">🧠 현자의 시험</div><div class="cd">6학년 2학기 문제 · <span class="gain">정답이면 골드 +150과 강화 2회</span></div></button>' +
        '</div>';
    } else if (b.type === 'gamble') {
      html = '<div class="modal-head"><div class="shrine-icon">🎲</div><h2>도박의 제단</h2>' +
        '<p>무언가를 걸어야 무언가를 얻는다</p></div><div class="shrine-choices">' +
        '<button class="choice" data-c="bet"><div class="ct">🎲 운명을 건다</div><div class="cd"><span class="gain">55% · 골드 +180, 무작위 강화 1회</span><br><span class="risk">45% · 최대 체력의 35% 손실</span></div></button>' +
        '<button class="choice" data-c="gamblequiz"><div class="ct">🧠 지혜의 도박</div><div class="cd"><span class="gain">정답 · 골드 +250과 강화 1회</span><br><span class="risk">오답 · 최대 체력의 20% 손실</span></div></button>' +
        '<button class="choice" data-c="leave"><div class="ct">조용히 물러난다</div><div class="cd">아무 일도 일어나지 않는다</div></button>' +
        '</div>';
    } else if (b.type === 'rush') {
      html = '<div class="modal-head"><div class="shrine-icon">⚔️</div><h2>웨이브 러시</h2>' +
        '<p>어둠이 몰려온다. 도전하면 큰 보상이 기다린다</p></div><div class="shrine-choices">' +
        '<button class="choice" data-c="rush"><div class="ct">⚔ 도전한다</div><div class="cd">적 다수가 몰려온다 · <span class="gain">처치할수록 골드와 경험치</span></div></button>' +
        '<button class="choice" data-c="leave"><div class="ct">무시한다</div><div class="cd">전장을 빠져나간다</div></button>' +
        '</div>';
    } else {
      html = '<div class="modal-head"><div class="shrine-icon">🎁</div><h2>보스의 전리품</h2>' +
        '<p>쓰러진 자의 힘이 흩어진다</p></div><div class="shrine-choices">' +
        '<button class="choice" data-c="loot"><div class="ct">🎁 전리품 회수</div><div class="cd"><span class="gain">무작위 보상 3개</span></div></button>' +
        '<button class="choice" data-c="leave"><div class="ct">그냥 지나간다</div><div class="cd">보상을 포기한다</div></button>' +
        '</div>';
    }
    openModal(html);

    var choices = $('modal').querySelectorAll('.choice');
    for (var i = 0; i < choices.length; i++) {
      choices[i].addEventListener('click', function () {
        applyShrine(this.getAttribute('data-c'), p);
      });
    }
  }

  function applyShrine(action, p) {
    if (deviceKicked) return;
    closeModal();
    G.state = 'play';
    lastTs = 0;

    if (action === 'heal') {
      healPlayer(p.s.maxHp * 0.45);
      toast('생명의 은총 · 체력 회복');
    } else if (action === 'atk') {
      p.bonus.atk += 0.09;
      recalc(p);
      toast('힘의 은총 · 공격력 +9%');
    } else if (action === 'gold') {
      G.gold += 90;
      toast('탐욕의 은총 · 골드 +90');
      Audio.gold();
    } else if (action === 'bet') {
      if (chance(0.55)) {
        G.gold += 180;
        var rewards = [rollReward()];
        var res = rewards[0].apply();
        recalc(G.player);
        renderSlots();
        toast('운명은 너를 택했다! 골드 +180 · ' + res);
        Audio.chest();
        addParticles(p.x, p.y, 26, '#ffd166', 220, 3.4);
      } else {
        var dmg = p.hp * 0.35;
        p.hp = Math.max(1, p.hp - dmg);
        toast('운명이 너를 배신했다… 체력 -' + Math.round(dmg));
        Audio.hurt();
        shake(6);
      }
    } else if (action === 'wisdom') {
      openQuiz({
        hard: true, reason: 'shrine', title: '현자의 시험',
        sub: '정답이면 골드와 강화를 받습니다',
        onDone: function (ok) {
          if (ok) {
            G.gold += 150;
            var r1 = rollReward();
            var s1 = r1.apply();
            var r2 = rollReward();
            var s2 = r2.apply();
            recalc(G.player);
            renderSlots();
            syncHUD(1);
            Audio.chest();
            banner('현자의 축복!');
            toast('골드 +150 · ' + s1 + ' · ' + s2);
          } else {
            G.gold += 30;
            toast('아쉽습니다. 위로의 골드 +30');
          }
        }
      });
    } else if (action === 'gamblequiz') {
      openQuiz({
        hard: true, reason: 'shrine', title: '지혜의 도박',
        sub: '정답이면 큰 보상, 오답이면 체력 손실',
        onDone: function (ok) {
          if (ok) {
            G.gold += 250;
            var rr = rollReward();
            var s3 = rr.apply();
            recalc(G.player);
            renderSlots();
            syncHUD(1);
            Audio.chest();
            toast('지혜가 통했다! 골드 +250 · ' + s3);
          } else {
            var loss = G.player.hp * 0.2;
            G.player.hp = Math.max(1, G.player.hp - loss);
            shake(6);
            toast('체력 -' + Math.round(loss));
          }
        }
      });
    } else if (action === 'rush') {
      banner('웨이브 러시!');
      Audio.bossWarn();
      for (var i = 0; i < 26; i++) {
        var a = Math.random() * TAU;
        var d = rand(200, 380);
        var pos = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d };
        var e = spawnEnemy(pickType(), clamp(pos.x, -ARENA + 20, ARENA - 20), clamp(pos.y, -ARENA + 20, ARENA - 20), false);
        if (e) e.hp *= 0.7;
      }
    } else if (action === 'loot') {
      openChest();
    }
    syncHUD(1);
  }

  /* ---------------------------------------------------------------- 일시정지 */
  function pauseGame() {
    if (G.state !== 'play') return;
    if (G.duel && G.duel.active) { toast('1:1 대전·협동 모험 중에는 일시정지할 수 없습니다'); return; }
    G.state = 'pause';
    Audio.click();
    var p = G.player, s = p.s;
    function cell(label, value, gold) {
      return '<div class="sg"><span>' + label + '</span><b' + (gold ? ' style="color:#ffd166"' : '') + '>' + value + '</b></div>';
    }
    var stats = '<div class="stat-grid">' +
      cell('공격력', Math.round(s.atkMul * 100) + '%', true) +
      cell('치명타', Math.round(s.crit * 100) + '%') +
      cell('치명 피해', Math.round(s.critDmg * 100) + '%') +
      cell('공격 속도', Math.round(s.atkSpeed * 100) + '%') +
      cell('이동 속도', Math.round(s.spd * 100) + '%') +
      cell('방어력', s.armor.toFixed(1)) +
      cell('재생', s.regen.toFixed(2) + '/s') +
      cell('획득 범위', Math.round(s.pickup)) +
      cell('행운', Math.round(s.luck)) +
      cell('리롤', G.rerolls) +
      '</div>';

    var loadout = '<div class="loadout">' +
      '<div><h3>무기 (' + p.weapons.length + '/5)</h3>' + p.weapons.map(function (w) {
        var d = WEAPONS[w.id];
        return '<div class="lo-row"><span class="li">' + d.icon + '</span><span class="ll">' +
          (w.awk ? d.evoName + ' ✦' : d.name) + '</span><span class="lv">Lv.' + w.lv + '</span></div>';
      }).join('') + '</div>' +
      '<div><h3>유물 (' + p.relics.length + '/5)</h3>' + (p.relics.length ? p.relics.map(function (r) {
        var d = RELICS[r.id];
        return '<div class="lo-row"><span class="li">' + d.icon + '</span><span class="ll">' + d.name +
          '</span><span class="lv">Lv.' + r.lv + '</span></div>';
      }).join('') : '<div class="lo-row" style="color:#8e93a8">아직 없음</div>') + '</div></div>';

    var unitName = G.unit ? (G.unit.no + '. ' + G.unit.name) : '전체 단원 랜덤';
    openModal('<div class="modal-head"><h2>일시정지</h2><p>' + escapeHtml(profile.name || '') +
      (profile.group ? ' · ' + escapeHtml(profile.group) : '') + ' · ' +
      fmtTime(G.t) + (G.t >= G.duration ? ' · 무한 생존' : ' / ' + fmtTime(G.duration)) +
      ' · ' + G.cls.name + ' · ' + unitName + '</p></div>' +
      stats + loadout + quizStatsHTML() +
      '<div class="modal-foot">' +
      '<button class="btn primary" id="btn-resume">계속하기</button>' +
      '<button class="btn" id="btn-abandon">포기하고 나가기</button>' +
      '</div>');

    $('btn-resume').addEventListener('click', resumeGame);
    $('btn-abandon').addEventListener('click', function () {
      closeModal();
      G.state = 'play';
      endRun(false);
    });
  }

  function resumeGame() {
    if (deviceKicked) return;
    closeModal();
    G.state = 'play';
    lastTs = 0;
  }

  /* ---------------------------------------------------------------- HUD */
  function renderSlots() {
    var p = G.player;
    if (!p) return;
    var wh = '', rh = '';
    for (var i = 0; i < p.weapons.length; i++) {
      var w = p.weapons[i];
      var d = WEAPONS[w.id];
      wh += '<div class="slot' + (w.awk ? ' evolved' : '') + '" title="' + (w.awk ? d.evoName : d.name) + '">' +
        d.icon + '<i>' + w.lv + '</i></div>';
    }
    for (var j = 0; j < p.relics.length; j++) {
      var r = p.relics[j];
      var rd = RELICS[r.id];
      rh += '<div class="slot" title="' + rd.name + '">' + rd.icon + '<i>' + r.lv + '</i></div>';
    }
    $('weapon-slots').innerHTML = wh;
    $('relic-slots').innerHTML = rh;
  }

  var hudAcc = 0, hudLastGold = -1, hudLastSlots = '';

  function syncHUD(dt) {
    var p = G.player;
    if (!p) return;

    if (bannerT > 0) {
      bannerT -= dt;
      if (bannerT <= 0) $('banner').classList.add('hidden');
    }
    if (toastT > 0) {
      toastT -= dt;
      if (toastT <= 0) $('toast').classList.add('hidden');
    }

    hudAcc += dt;
    if (hudAcc < 0.08) return;
    hudAcc = 0;

    var hpPct = clamp(p.hp / p.s.maxHp, 0, 1);
    $('hp-fill').style.width = (hpPct * 100).toFixed(1) + '%';
    $('hp-text').textContent = Math.ceil(p.hp) + ' / ' + Math.round(p.s.maxHp);
    $('hp-fill').parentNode.classList.toggle('low', hpPct < 0.3);

    var xpPct = clamp(G.xp / G.xpNext, 0, 1);
    $('xp-fill').style.width = (xpPct * 100).toFixed(1) + '%';
    $('lvl-text').textContent = 'Lv.' + G.level;

    var remain = Math.max(0, G.duration - G.t);
    var dgs = (G.duel && G.duel.active && G.duel === duelState) ? G.duel : null;
    if (dgs) remain = Math.max(0, Math.ceil((dgs.startedAt + dgs.duration * 1000 - duelNow()) / 1000));
    $('timer').textContent = (G.t >= G.duration && !dgs) ? fmtTime(G.t) : fmtTime(remain);
    $('timer').classList.toggle('danger', remain < 60 || !!G.boss);
    $('wave-label').textContent = (G.unit ? (G.unit.no + '단원 · ') : '랜덤 · ') + G.wave + ' 웨이브' +
      (G.feverT > 0 ? ' · 🔥 피버 ' + Math.ceil(G.feverT) + 's' : (G.t >= G.duration ? ' · ♾ 무한 생존 ' + (G.endlessBossCount || 0) + '단계' : ''));

    $('kill-label').textContent = '☠ ' + fmt(G.kills);
    $('gold-label').textContent = '◈ ' + fmt(G.gold);

    if (G.boss && !G.boss.dead) {
      $('boss-wrap').classList.remove('hidden');
      $('boss-name').textContent = G.boss.name + (G.boss.shield ? ' · 🛡 방어막' : '');
      $('boss-fill').style.width = clamp(G.boss.hp / G.boss.maxHp, 0, 1) * 100 + '%';
    } else {
      $('boss-wrap').classList.add('hidden');
    }

    if (G.combo > 4 && G.comboT > 0) {
      $('combo').classList.remove('hidden');
      $('combo').textContent = G.combo + ' COMBO';
    } else {
      $('combo').classList.add('hidden');
    }

    var slotKey = p.weapons.map(function (w) { return w.id + w.lv + (w.awk ? 'a' : ''); }).join(',') + '|' +
      p.relics.map(function (r) { return r.id + r.lv; }).join(',');
    if (slotKey !== hudLastSlots) {
      hudLastSlots = slotKey;
      renderSlots();
    }
  }

  /* ---------------------------------------------------------------- 시뮬레이션 */
  function simulate(dt) {
    if (G.duel && G.duel.active) {
      if (G.duel.phase === 'countdown') { updateEffects(dt); return; }
      if (G.duel.phase !== 'play') return;
    }
    if (G.over) {
      updateEffects(dt);
      return;
    }
    G.t += dt;

    var p = G.player;
    if (!p) return;

    /* 이동 */
    var mi = moveInput();
    p.moving = mi.mag > 0.05;
    if (p.moving) {
      var slowMul = (p.duelSlowT > 0) ? (p.duelSlowMul || 0.65) : 1;
      var spd = 194 * p.s.spd * slowMul * (Input.keys.up || Input.keys.down || Input.keys.left || Input.keys.right ? 1 : clamp(mi.mag, 0.35, 1));
      p.x += mi.x * spd * dt;
      p.y += mi.y * spd * dt;
      p.facing.x = mi.x;
      p.facing.y = mi.y;
      p.walk += dt;
    }
    p.x = clamp(p.x, -ARENA + p.r, ARENA - p.r);
    p.y = clamp(p.y, -ARENA + p.r, ARENA - p.r);

    if (p.invuln > 0) p.invuln -= dt;
    if (p.hurt > 0) p.hurt -= dt;
    if (p.duelSlowT > 0) p.duelSlowT -= dt;
    if (G.feverT > 0) {
      G.feverT -= dt;
      if (G.feverT <= 0) {
        G.feverT = 0;
        if (G.waveMode === 'fever') G.waveMode = '';
        toast('피버 웨이브 종료');
      }
    }
    if (p.s.regen > 0 && p.hp < p.s.maxHp) {
      p.hp = Math.min(p.s.maxHp, p.hp + p.s.regen * dt);
    }

    updateWeapons(dt);
    updateSpawning(dt);
    updateEnemies(dt);
    updateBoss(dt);
    updateProjectiles(dt);
    updateEnemyProjectiles(dt);
    updatePickups(dt);
    updateHazards(dt);
    updateBeacons(dt);
    updateEffects(dt);
    updateCamera(dt);

    if (checkTimeUp()) return;

    if (G.pendingLevel > 0 && G.state === 'play') {
      openQuizForLevel();
    }
  }

  /* ---------------------------------------------------------------- 루프 */
  var lastTs = 0, acc = 0, prevTs = 0;

  function loop(ts) {
    requestAnimationFrame(loop);
    if (refreshPending && (G.state === 'play' || G.state === 'pause')) {
      performPendingRefresh();
      if (isRefreshing) return;
    }
    if (!prevTs) prevTs = ts;
    var dt = Math.min(0.05, (ts - prevTs) / 1000);
    prevTs = ts;

    if (G.state === 'play') {
      acc += dt;
      var step = 1 / 60;
      var guard = 0;
      while (acc >= step && guard < 4) {
        simulate(step);
        acc -= step;
        guard++;
        if (G.state !== 'play') { acc = 0; break; }
      }
    } else {
      acc = 0;
    }

    /* 10분은 무한 생존 구간의 시작일 뿐 런을 종료하지 않습니다. */
    checkTimeUp();

    render(ts / 1000);

    if (G.state === 'play' || G.state === 'levelup' || G.state === 'chest' ||
      G.state === 'shrine' || G.state === 'pause' || G.state === 'quiz') {
      syncHUD(dt);
    }
  }

  /* ---------------------------------------------------------------- 키보드 */
  function onKeyDown(e) {
    if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName || '')) return;
    if (duelMatch) {
      if (e.key === 'Escape') cancelMatch();
      return;
    }
    if (G.state === 'levelup') {
      if (e.key === '1' || e.code === 'Digit1') { chooseOffer(0); }
      else if (e.key === '2' || e.code === 'Digit2') { chooseOffer(1); }
      else if (e.key === '3' || e.code === 'Digit3') { chooseOffer(2); }
      else if (e.key === 'r' || e.key === 'R') { doReroll(); }
    } else if (G.state === 'result') {
      if (e.key === 'Enter') { startRun(G.cls ? G.cls.id : menuSel); }
    } else if (G.state === 'menu') {
      if (e.key === 'Enter') { startRun(menuSel); }
    } else if (G.state === 'quiz') {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (/^[1-4]$/.test(e.key)) {
        var btns = $('modal') ? $('modal').querySelectorAll('.qchoice') : [];
        var n = parseInt(e.key, 10) - 1;
        if (btns[n] && !btns[n].disabled) btns[n].click();
      }
    } else if (G.state === 'chest') {
      if (e.key === 'Enter') {
        var ok = $('btn-chest-ok');
        if (ok && !ok.disabled) ok.click();
      }
    }
  }

  function onEscape() {
    if (G.state === 'play') pauseGame();
    else if (G.state === 'pause') resumeGame();
  }

  /* ---------------------------------------------------------------- 초기화 */
  function init() {
    var resumedState = restoreRunSnapshot();
    initProfileUI();
    if (resumedState) {
      $('menu').classList.add('hidden');
      $('hud').classList.remove('hidden');
      renderSlots();
      syncHUD(0);
      applyProfileToUI();
      if (resumedState === 'pause') pauseGame();
    } else {
      renderMenu();
    }
    bindDuelAndRanking();
    loadRankings();
    refreshDuelStats(true);
    setInterval(function () {
      if (document.hidden) return;
      if (G.state === 'menu' && !(duelState && duelState.active) && !duelMatch) loadRankings();
    }, 9000);
    $('btn-start').addEventListener('click', function () { startRun(menuSel); });
    $('btn-pause').addEventListener('click', function () {
      if (G.state === 'play') pauseGame();
      else if (G.state === 'pause') resumeGame();
    });
    $('btn-mute').addEventListener('click', toggleMute);
    $('btn-mute-menu').addEventListener('click', toggleMute);

    /* 첫 상호작용에서 오디오 활성화 */
    var unlock = function () {
      Audio.unlock();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);

    /* 서버 하트비트 — 8초마다 현재 상태를 올립니다. */
    setInterval(function () {
      if (document.hidden) return;
      pullAdminState();
      publish();
    }, HEARTBEAT_MS);
    pullAdminState();
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) {
        pullAdminState();
        publish();
      }
    });

    /* 창/탭/폰이 닫힐 때 마지막 상태를 'ended'로 남깁니다. */
    window.addEventListener('pagehide', sendExitRecord);
    window.addEventListener('beforeunload', sendExitRecord);
    window.addEventListener('pagehide', function () {
      if (duelState && duelState.active && !duelState.finished && SYNC && SYNC.config().configured) {
        try { SYNC.duelLeave(duelState.code, duelState.role, duelState.me.id).then(null, function () { }); } catch (err) { }
      }
      if (duelMatch && SYNC && SYNC.config().configured) {
        try { SYNC.duelLeave(duelMatch.code, duelMatch.role, SYNC.pid()).then(null, function () { }); } catch (err) { }
      }
    });

    /* 뒤로가기 캐시에서 되돌아온 경우는 다시 'playing'으로 되돌립니다. */
    window.addEventListener('pageshow', function (e) {
      if (e && e.persisted) { exitSent = false; publish(); }
    });

    requestAnimationFrame(loop);
  }

  /* 테스트/디버그용 읽기 전용 핸들 */
  window.__ARCANA__ = {
    G: G,
    meta: metaBonus,
    save: save,
    classes: CLASSES,
    weapons: WEAPONS,
    math: MATHBANK,
    start: startRun,
    sync: SYNC,
    profile: profile,
    progress: progress,
    publish: publish,
    ranking: { load: loadRankings, list: function () { return rankingCache; } },
    duel: { state: function () { return duelState; }, match: function () { return duelMatch; }, makeSeededProblem: makeSeededProblem },
    test: {
      step: function (dt) { simulate(dt); },
      render: function (t) { render(t || 0); },
      addWeapon: addWeapon, addRelic: addRelic, spawnBoss: spawnBoss, spawnEnemy: spawnEnemy,
      damageEnemy: damageEnemy, finishQuiz: finishQuiz, triggerWaveSpecial: triggerWaveSpecial,
      chooseOffer: chooseOffer, closeModal: closeModal,
      quizState: function () { return quizState; }
    },
    bosses: BOSSES,
    audio: Audio,
    version: '1.3.1'
  };

  init();
})();
