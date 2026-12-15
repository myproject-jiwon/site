/* ==========================================================================
   항로 수호대 — 6학년 2학기 사회 · 대항해 거점 디펜스
   바다 지도 위에서 탐험선을 몰아 무역 거점을 지키고, 웨이브마다 사회 문제를 풉니다.
   ========================================================================== */
(function () {
  'use strict';

  var W = 1120, H = 700;
  var BANK = window.SocialBank;
  var SYNC = window.ArcanaSync || null;
  var HEARTBEAT_MS = 8000;
  var ADMIN_POLL_MS = 12000;
  var TOTAL_WAVES = 10;
  var QUIZ_TIME = 60;

  var PROFILE_KEY = 'voyage_profile_v1';
  var SAVE_KEY = 'voyage_save_v1';
  var STATS_KEY = 'voyage_stats_v1';

  var canvas, ctx;
  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function rint(a, b) { return Math.floor(a + Math.random() * (b - a + 1)); }
  function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
  function fmt(n) { return Math.round(n).toLocaleString('ko-KR'); }

  /* 전투 공격력에 쓰는 선장 레벨. 레벨이 끝없이 오르면 웨이브가 순식간에 끝나므로
     상한(10)을 두고, 그 위로는 완만한 로그 곡선으로만 조금씩 더해 줍니다. */
  var POWER_LEVEL_CAP = 10;
  function powerLevel() {
    var lv = Math.max(1, save.level);
    if (lv <= POWER_LEVEL_CAP) return lv;
    return POWER_LEVEL_CAP + Math.log(lv - POWER_LEVEL_CAP + 1) / Math.LN2;
  }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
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

  function loadProfile() {
    try {
      var o = JSON.parse(lsGet(PROFILE_KEY) || '{}');
      if (o && typeof o === 'object') {
        profile.name = String(o.name || '').slice(0, 12);
        profile.group = String(o.group || '6-1').slice(0, 6);
      }
    } catch (e) { }
    if (!/^6-[1-6]$/.test(profile.group)) profile.group = '6-1';
    if (o2unit(lsGet('voyage_unit')) ) menuUnit = lsGet('voyage_unit');
    function o2unit(v) { return v === 'soc1' || v === 'soc2' || v === 'soc3' || v === 'social'; }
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
        master.gain.value = 0.32;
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
      fire: function () { tone('triangle', 620, 380, 0.1, 0.09); },
      boom: function () { tone('sawtooth', 190, 70, 0.24, 0.12); },
      coin: function () { tone('sine', 880, 1320, 0.12, 0.08); },
      hit: function () { tone('square', 240, 160, 0.07, 0.05); },
      ok: function () { tone('sine', 660, 990, 0.14, 0.1); tone('sine', 990, 1320, 0.16, 0.08, 0.1); },
      no: function () { tone('triangle', 320, 190, 0.2, 0.09); },
      wave: function () { tone('sine', 520, 780, 0.16, 0.08); tone('sine', 780, 1040, 0.2, 0.07, 0.12); },
      lose: function () { tone('sawtooth', 300, 90, 0.6, 0.1); }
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
      className: '선장',
      subject: 'social',
      unit: unit.id,
      unitName: unit.name,
      status: live ? 'playing' : (st === 'result' ? 'ended' : 'menu'),
      level: save.level,
      gold: save.gold,
      adminRevision: adminRevision,
      survivalTime: R ? Math.round(R.t) : 0,
      kills: R ? R.kills : 0,
      score: R ? R.score : 0,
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
        if (R && isLive(R.state)) {
          if (control.kills > R.kills) R.kills = control.kills;
          if (control.score > R.score) R.score = control.score;
        }
        var boosted = Math.max(control.score || 0, control.bestScore || 0);
        if (boosted > progress.bestScore) progress.bestScore = boosted;
        if (boosted > progress.lastScore) progress.lastScore = boosted;
        if (control.bestLevel > progress.bestLevel) progress.bestLevel = control.bestLevel;
        if (control.bestKills > progress.bestKills) progress.bestKills = control.bestKills;
        saveProgress();
        updateHud(true);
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

  /* ---------------------------------------------------------------- 지도 · 거점 */
  var PORTS = [
    { name: '인도 거점', x: 205, y: 215, r: 42 },
    { name: '카리브 거점', x: 960, y: 255, r: 42 },
    { name: '희망봉 거점', x: 585, y: 570, r: 42 }
  ];

  var CONTINENTS = [
    { name: '아시아', color: '#86cfa0', at: 'top-left', pts: [[10, 60], [240, 30], [330, 120], [300, 250], [200, 300], [60, 270], [0, 170]] },
    { name: '아프리카', color: '#e2c98a', at: 'bottom', pts: [[470, 470], [620, 450], [720, 520], [700, 660], [590, 700], [500, 640]] },
    { name: '아메리카', color: '#8fbfe0', at: 'right', pts: [[880, 100], [1100, 80], [1120, 260], [1050, 400], [920, 380], [860, 220]] }
  ];

  function poly(pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) {
      var p = pts[i], prev = pts[i - 1];
      var cx = (prev[0] + p[0]) / 2, cy = (prev[1] + p[1]) / 2;
      ctx.quadraticCurveTo(prev[0], prev[1], cx, cy);
    }
    var last = pts[pts.length - 1];
    ctx.quadraticCurveTo(last[0], last[1], pts[0][0], pts[0][1]);
    ctx.closePath();
  }

  /* ---------------------------------------------------------------- 게임 상태 */
  var R = null;
  var keys = {};
  var quizOpen = false;
  var Q = null;
  var quizTimer = null;
  var quizLeft = 0;

  function newRun() {
    return {
      state: 'menu', t: 0, wave: 0, score: 0, kills: 0, correct: 0, wrong: 0,
      ports: PORTS.map(function (p) {
        return { name: p.name, x: p.x, y: p.y, r: p.r, hp: 160, max: 160, alive: true, hitT: 0 };
      }),
      ship: { x: W / 2, y: H / 2 - 40, vx: 0, vy: 0, r: 18, angle: -Math.PI / 2, fireCd: 0, heavyCd: 0 },
      enemies: [], bullets: [], goods: [], fx: [], queue: [], spawnT: 0,
      cannon: 1, speed: 1, fireRate: 1,
      pointer: null, pointerDown: false, tapT: 0, tapX: 0, tapY: 0,
      discovered: 0, lastBanner: 0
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
    var t = q.q;
    if (q.t === 'blank') t = q.q.replace('___', '[ ' + q.a[q.ans] + ' ]');
    return t;
  }
  function probCorrectText(q) {
    if (q.t === 'ox') return q.ans ? 'O' : 'X';
    if (q.t === 'match') return q.m.map(function (p) { return p[0] + '→' + p[1]; }).join(', ');
    return q.a[q.ans];
  }
  function hintText(q) { return q.hint || ''; }

  /* ---------------------------------------------------------------- 퀴즈 UI */
  function openQuiz(reason) {
    if (!R) R = newRun();
    R.state = 'quiz';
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

    if (reason) banner(reason);
    startQuizTimer();
    updateHud(true);
  }

  var TYPE_LABEL = { choice: '상황 추론', ox: 'O/X 판단', clues: '3단서', blank: '빈칸 채우기', match: '연결하기' };

  function buildQuiz(raw) {
    var q = { raw: raw, t: raw.t, answered: false, shown: 3, selLeft: -1, matched: {}, wrongTries: 0 };
    if (raw.t === 'clues') {
      var order = shuffle([0, 1, 2]);
      q.clues = order.map(function (i) { return raw.c[i]; });
      q.display = shuffle(raw.a.map(function (text, i) { return { text: text, idx: i }; }));
    } else if (raw.t === 'match') {
      q.left = raw.m.map(function (pair) { return pair[0]; });
      q.right = shuffle(raw.m.map(function (pair, i) { return { text: pair[1], idx: i }; }));
      q.correctMap = {};
      for (var i = 0; i < raw.m.length; i++) q.correctMap[i] = i;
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

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function renderClues() {
    var box = $('vq-clues');
    var html = '';
    for (var i = 0; i < Q.shown; i++) {
      html += '<div class="vq-clue' + (i === Q.shown - 1 ? ' new' : '') + '">' + (i + 1) + '단서 · ' + escapeHtml(Q.clues[i]) + '</div>';
    }
    if (Q.shown < 3 && !Q.answered) {
      html += '<button class="vq-choice vq-more" id="vq-more">＋ 다음 단서 보기 <span style="font-size:10.5px;color:#3b6279">(단서가 적을수록 점수가 높아요)</span></button>';
    }
    box.innerHTML = html;
    var more = $('vq-more');
    if (more) more.addEventListener('click', function () {
      Q.shown = Math.min(3, Q.shown + 1);
      renderClues();
      Sound.hit();
    });
  }

  function renderChoices(list, isOx) {
    var box = $('vq-choices');
    var html = '';
    for (var i = 0; i < list.length; i++) {
      var t = list[i].text;
      var cls = 'vq-choice' + (isOx ? ' ox' : '');
      html += '<button class="' + cls + '" data-i="' + i + '"><span class="k">' + (i + 1) + '</span>' +
        '<span>' + escapeHtml(t) + '</span></button>';
    }
    box.innerHTML = html;
    box.onclick = function (ev) {
      var btn = ev.target.closest('.vq-choice');
      if (!btn || Q.answered) return;
      var i = Number(btn.getAttribute('data-i'));
      pickChoice(i, btn);
    };
  }

  /* 보기 하나가 정답인지 — 글자가 아니라 원래 보기 번호(idx)로 판정합니다. */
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
        Sound.coin();
        Q.selLeft = -1;
        if (Object.keys(Q.matched).length === Q.left.length) answerQuiz(true, null, null);
      } else {
        Q.wrongTries++;
        btn.classList.add('bad');
        setTimeout(function () { btn.classList.remove('bad'); }, 420);
        Sound.no();
        if (Q.wrongTries >= 2) {
          // 두 번 틀리면 정답을 보여 주고 해설로 넘어갑니다.
          answerQuiz(false, null, null, true);
        }
      }
    };
  }

  function startQuizTimer() {
    if (quizTimer) clearInterval(quizTimer);
    quizLeft = QUIZ_TIME;
    quizTimer = setInterval(function () {
      if (Q && Q.answered) { clearInterval(quizTimer); quizTimer = null; return; }
      if (document.hidden) return; // 탭이 가려진 동안은 시간이 흐르지 않습니다.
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

    // 보기 표시
    var box = $('vq-choices');
    var buttons = box ? box.querySelectorAll('.vq-choice') : [];
    for (var i = 0; i < buttons.length; i++) {
      var item = Q.display[i];
      var isRight = isRightItem(item);
      if (isRight) buttons[i].classList.add('correct');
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

    // 점수 · 기록
    var gained = 0;
    var firstTry = !timeout && !(Q.wrongTries > 0);
    if (correct) {
      gained = 150 + clueBonus();
      R.correct++;
      R.score += gained;
      save.gold += 20;
      persist();
      Sound.ok();
      applyBoon();
    } else if (!timeout) {
      R.wrong++;
      Sound.no();
    }
    noteQuiz(raw.unit, firstTry && correct, correct);
    logQuiz(raw, correct ? probCorrectText(raw) : (timeout ? '(시간 초과)' : '오답'), firstTry);
    schedulePublish(600);

    // 해설
    var ex = $('vq-explain');
    ex.className = 'vq-explain ' + (correct ? 'ok' : 'no');
    ex.innerHTML = '<span class="ex-title">' + (correct ? '⛵ 정답! +' + gained + '점' : (timeout ? '⏰ 시간 초과' : '✕ 아쉬워요')) + '</span>' +
      escapeHtml(hintText(raw)) +
      (correct ? '' : '<br /><br /><b>정답 · ' + escapeHtml(probCorrectText(raw)) + '</b>' +
        (timeout ? '<br /><span style="font-size:11px;opacity:.75">시간이 다 되었지만 점수만 못 받았어요. 이제 알았으니 다음엔 맞힐 수 있어요!</span>' : ''));
    $('vq-next').classList.remove('hidden');
    $('vq-next').textContent = '계속 항해 →';
    $('vq-timer').classList.add('hidden');
    updateHud(true);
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
    $('vquiz').classList.add('hidden');
    updateHud(true);
    if (R.pendingUpgrade) { R.pendingUpgrade = false; openReward(); }
    else startWave(R.wave + 1);
  }

  /* 퀴즈 정답 보급 — 작은 보상 */
  function applyBoon() {
    var kind = rint(0, 2);
    var msg = '';
    var reps = R.ports.filter(function (p) { return p.alive; });
    if (kind === 0 && reps.length) {
      reps.forEach(function (p) { p.hp = Math.min(p.max, p.hp + 14); });
      msg = '정답 보급 · 거점을 14 수리했습니다';
    } else if (kind === 1) {
      R.cannon = Math.min(2.6, R.cannon + 0.14);
      msg = '정답 보급 · 대포 공격력이 올랐습니다';
    } else {
      save.gold += 25;
      persist();
      msg = '정답 보급 · 금화 25를 받았습니다';
    }
    toast(msg);
  }

  /* 보급 선택 (3·6·9웨이브 뒤) */
  function openReward() {
    R.state = 'reward';
    var options = [
      { icon: '🛠', title: '거점 수리', desc: '모든 거점의 내구도를 40 회복합니다.' },
      { icon: '💥', title: '대포 강화', desc: '이번 항해 동안 공격력이 25% 올라갑니다.' },
      { icon: '⛵', title: '빠른 항해', desc: '이동 속도 12%, 연사 속도 10%가 빨라집니다.' }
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
      if (i === 0) R.ports.forEach(function (p) { if (p.alive) p.hp = Math.min(p.max, p.hp + 40); });
      else if (i === 1) R.cannon = Math.min(2.6, R.cannon + 0.25);
      else { R.speed += 0.12; R.fireRate += 0.10; }
      $('vreward').classList.add('hidden');
      Sound.wave();
      startWave(R.wave + 1);
    };
  }

  /* ---------------------------------------------------------------- 웨이브 */
  var WAVE_LABEL = ['출항 준비', '첫 항로', '해적 출몰', '무역선 호위', '태풍 전선', '해적 함대', '분쟁 해역', '거점 방어', '대서양 횡단', '최후의 항로', '대항해 완성'];

  function startWave(n) {
    if (!R) return;
    R.state = 'play';
    R.wave = n;
    R.queue = buildWave(n);
    R.spawnT = 0.6;
    banner(n + ' 웨이브 · ' + (WAVE_LABEL[n] || '항로') , '거점 3곳을 지켜라');
    Sound.wave();
    updateHud(true);
    publish();
  }

  function buildWave(n) {
    var q = [];
    var count = 5 + Math.floor(n * 1.2);
    var boss = (n % 5 === 0);
    for (var i = 0; i < count; i++) {
      var r = Math.random();
      var type = 'pirate';
      if (n >= 2 && r < 0.2) type = 'storm';
      else if (n >= 1 && r < 0.45) type = 'raider';
      q.push({ type: type, gap: Math.max(0.6, 1.15 - n * 0.045) });
    }
    if (boss) q.push({ type: 'boss', gap: 1.4 });
    return q;
  }

  var ETYPE = {
    pirate: { r: 17, hp: 54, speed: 52, dmg: 8, body: '#d05a4a', sail: '#f4e7d6', name: '해적선' },
    raider: { r: 13, hp: 34, speed: 90, dmg: 6, body: '#e8894a', sail: '#fff3d8', name: '분쟁선' },
    storm: { r: 28, hp: 175, speed: 30, dmg: 13, body: '#5f7fb0', sail: '#cfe4ff', name: '태풍' },
    boss: { r: 36, hp: 900, speed: 26, dmg: 17, body: '#8f3fb0', sail: '#f0d9ff', name: '해적 함대장' }
  };

  function spawnEnemy(type) {
    var base = ETYPE[type];
    var edge = rint(0, 3);
    var x, y;
    if (edge === 0) { x = -40; y = rnd(60, H - 60); }
    else if (edge === 1) { x = W + 40; y = rnd(60, H - 60); }
    else if (edge === 2) { x = rnd(60, W - 60); y = -40; }
    else { x = rnd(60, W - 60); y = H + 40; }
    var scale = 1 + (R.wave - 1) * 0.32;
    R.enemies.push({
      type: type, x: x, y: y, r: base.r,
      hp: base.hp * scale, maxHp: base.hp * scale,
      speed: base.speed * (1 + (R.wave - 1) * 0.02),
      dmg: base.dmg * (1 + (R.wave - 1) * 0.08),
      target: pickPort(), hitT: 0, t: rnd(0, 6), spawnT: 0.35
    });
  }

  /* 살아 있는 거점 중 '지금 노리는 적이 가장 적은' 곳으로 보냅니다.
     한 거점에 적이 몰려 순식간에 함락되는 일을 막습니다. */
  function pickPort() {
    var alive = [], counts = {}, i;
    for (i = 0; i < R.ports.length; i++) {
      if (R.ports[i].alive) { alive.push(i); counts[i] = 0; }
    }
    if (!alive.length) return 0;
    for (i = 0; i < R.enemies.length; i++) {
      var t = R.enemies[i].target;
      if (counts[t] !== undefined) counts[t]++;
    }
    var min = Infinity;
    for (i = 0; i < alive.length; i++) if (counts[alive[i]] < min) min = counts[alive[i]];
    var best = alive.filter(function (idx) { return counts[idx] === min; });
    return best[Math.floor(Math.random() * best.length)];
  }

  function waveClear() {
    var bonus = 260 + R.wave * 40;
    R.score += bonus;
    save.level += 1;
    persist();
    if (R.wave > progress.bestLevel) progress.bestLevel = R.wave;
    R.discovered = R.wave;
    if (R.wave % 3 === 0) R.pendingUpgrade = true;
    toast('웨이브 ' + R.wave + ' 완료 · +' + bonus + '점 · 선장 Lv.' + save.level);
    updateHud(true);
    publish();
    if (R.wave >= TOTAL_WAVES) { endRun(true); return; }
    openQuiz();
  }

  /* ---------------------------------------------------------------- 업데이트 */
  function update(dt) {
    if (!R || R.state !== 'play') return;
    R.t += dt;
    var s = R.ship;

    // 이동 입력
    var ax = 0, ay = 0;
    if (keys.left) ax -= 1;
    if (keys.right) ax += 1;
    if (keys.up) ay -= 1;
    if (keys.down) ay += 1;
    var baseSpeed = 265 * R.speed;
    if (ax || ay) {
      var len = Math.sqrt(ax * ax + ay * ay) || 1;
      s.vx = (ax / len) * baseSpeed;
      s.vy = (ay / len) * baseSpeed;
      s.angle = Math.atan2(s.vy, s.vx);
    } else if (R.pointer && R.pointerDown) {
      var dx = R.pointer.x - s.x, dy = R.pointer.y - s.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d > 8) {
        var sp = Math.min(baseSpeed, d * 4.2);
        s.vx = (dx / d) * sp;
        s.vy = (dy / d) * sp;
        s.angle = Math.atan2(s.vy, s.vx);
      } else { s.vx = 0; s.vy = 0; }
    } else {
      s.vx *= 0.82; s.vy *= 0.82;
    }
    s.x = clamp(s.x + s.vx * dt, 24, W - 24);
    s.y = clamp(s.y + s.vy * dt, 24, H - 24);

    // 자동 포격
    s.fireCd -= dt;
    s.heavyCd -= dt;
    var near = nearestEnemy(470);
    if (near && s.fireCd <= 0) {
      s.fireCd = 0.44 / R.fireRate;
      fireBullet(s.x, s.y, near.x, near.y, (11 + powerLevel() * 1.3) * R.cannon, 6, 640);
      Sound.fire();
    }

    // 스폰
    if (R.queue.length) {
      R.spawnT -= dt;
      if (R.spawnT <= 0) {
        var item = R.queue.shift();
        spawnEnemy(item.type);
        R.spawnT = item.gap || 0.9;
      }
    }

    // 적 이동
    for (var i = R.enemies.length - 1; i >= 0; i--) {
      var e = R.enemies[i];
      e.t += dt;
      e.spawnT = Math.max(0, e.spawnT - dt);
      var port = R.ports[e.target] && R.ports[e.target].alive ? R.ports[e.target] : R.ports[pickPort()];
      var dx2 = port.x - e.x, dy2 = port.y - e.y;
      var dd = Math.sqrt(dx2 * dx2 + dy2 * dy2) || 1;
      if (dd > port.r + e.r - 6) {
        e.x += (dx2 / dd) * e.speed * dt;
        e.y += (dy2 / dd) * e.speed * dt;
      } else {
        port.hp -= e.dmg * dt;
        e.hitT += dt;
        port.hitT = 0.25;
        if (e.hitT > 0.5) {
          e.hitT = 0;
          addFx(port.x + rnd(-16, 16), port.y + rnd(-16, 16), '#ff9b6a', 10);
          Sound.hit();
        }
        if (port.hp <= 0 && port.alive) {
          port.alive = false;
          port.hp = 0;
          addFx(port.x, port.y, '#ff7a59', 26);
          banner(port.name + ' 함락!', '남은 거점을 지켜라');
          Sound.boom();
          for (var k = 0; k < R.enemies.length; k++) R.enemies[k].target = pickPort();
          if (!R.ports.some(function (p) { return p.alive; })) { endRun(false); return; }
        }
      }
      // 보스는 해적을 부릅니다
      if (e.type === 'boss') {
        e.spawnT -= dt;
        if (e.spawnT <= 0) {
          e.spawnT = 4.2;
          var keep = R.enemies.length;
          spawnEnemy('pirate');
          if (R.enemies.length > keep) R.enemies[R.enemies.length - 1].x = e.x + rnd(-20, 20), R.enemies[R.enemies.length - 1].y = e.y + rnd(-20, 20);
        }
      }
    }

    // 탄환
    for (var b = R.bullets.length - 1; b >= 0; b--) {
      var bl = R.bullets[b];
      bl.x += bl.vx * dt;
      bl.y += bl.vy * dt;
      bl.life -= dt;
      var hit = false;
      for (var ei = 0; ei < R.enemies.length; ei++) {
        var en = R.enemies[ei];
        if (en.spawnT > 0) continue;
        if (dist(bl.x, bl.y, en.x, en.y) < en.r + bl.r) {
          if (bl.aoe) {
            for (var a = 0; a < R.enemies.length; a++) {
              var e2 = R.enemies[a];
              if (dist(bl.x, bl.y, e2.x, e2.y) < bl.aoe) { e2.hp -= bl.dmg; }
            }
            addFx(bl.x, bl.y, '#ffd166', 18);
            Sound.boom();
          } else {
            en.hp -= bl.dmg;
            addFx(bl.x, bl.y, '#fff2c2', 5);
          }
          hit = true;
          break;
        }
      }
      if (hit || bl.life <= 0 || bl.x < -30 || bl.x > W + 30 || bl.y < -30 || bl.y > H + 30) R.bullets.splice(b, 1);
    }

    // 적 사망 처리
    for (var d = R.enemies.length - 1; d >= 0; d--) {
      if (R.enemies[d].hp <= 0) {
        var dead = R.enemies[d];
        addFx(dead.x, dead.y, dead.type === 'storm' ? '#cfe4ff' : '#ffb08a', 16);
        R.kills++;
        R.score += dead.type === 'boss' ? 420 : 30;
        save.gold += dead.type === 'boss' ? 90 : 6;
        Sound.boom();
        R.enemies.splice(d, 1);
      }
    }

    // 교역품
    if (R.t - (R.lastGood || 0) > 3.4 && R.goods.length < 4) {
      R.lastGood = R.t;
      R.goods.push({ x: rnd(120, W - 120), y: rnd(120, H - 120), t: 0 });
    }
    for (var g = R.goods.length - 1; g >= 0; g--) {
      var good = R.goods[g];
      good.t += dt;
      if (dist(s.x, s.y, good.x, good.y) < 30) {
        R.goods.splice(g, 1);
        save.gold += 15;
        R.score += 25;
        persist();
        addFx(good.x, good.y, '#ffd166', 10);
        Sound.coin();
        updateHud(true);
      } else if (good.t > 16) R.goods.splice(g, 1);
    }

    // 이펙트
    for (var f = R.fx.length - 1; f >= 0; f--) {
      var fx = R.fx[f];
      fx.t += dt;
      if (fx.t > fx.life) R.fx.splice(f, 1);
    }

    // 거점 피격 표시 감쇠
    for (var p2 = 0; p2 < R.ports.length; p2++) R.ports[p2].hitT = Math.max(0, R.ports[p2].hitT - dt);

    // 웨이브 종료
    if (!R.queue.length && !R.enemies.length) waveClear();

    // 하트비트
    if (!R.hbAt) R.hbAt = 0;
    R.hbAt += dt;
    if (R.hbAt > 8) { R.hbAt = 0; publish(); }
  }

  function nearestEnemy(range) {
    var best = null, bestD = range;
    for (var i = 0; i < R.enemies.length; i++) {
      var e = R.enemies[i];
      if (e.spawnT > 0) continue;
      var d = dist(R.ship.x, R.ship.y, e.x, e.y);
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }

  function fireBullet(x, y, tx, ty, dmg, r, speed) {
    var dx = tx - x, dy = ty - y;
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    R.bullets.push({ x: x, y: y, vx: (dx / d) * speed, vy: (dy / d) * speed, dmg: dmg, r: r, life: 1.6, aoe: 0 });
  }

  function heavyShot(tx, ty) {
    if (!R || R.state !== 'play') return;
    if (R.ship.heavyCd > 0) return;
    R.ship.heavyCd = 1.35;
    var dmg = (24 + powerLevel() * 2) * R.cannon;
    var dx = tx - R.ship.x, dy = ty - R.ship.y;
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    var speed = 560;
    R.bullets.push({
      x: R.ship.x, y: R.ship.y, vx: (dx / d) * speed, vy: (dy / d) * speed,
      dmg: dmg, r: 12, life: 2.2, aoe: 58
    });
    R.ship.angle = Math.atan2(dy, dx);
    Sound.fire();
  }

  function addFx(x, y, color, n) {
    if (!R) return;
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = rnd(30, 150);
      R.fx.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0, life: rnd(0.3, 0.7), color: color });
    }
  }

  /* ---------------------------------------------------------------- 그리기 */
  var T = 0;

  function draw() {
    T += 0.016;
    drawSea();
    drawContinents();
    if (R) {
      drawPorts();
      drawGoods();
      drawEnemies();
      drawBullets();
      drawShip();
      drawFx();
    }
    drawCompass();
  }

  function drawSea() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#3fb4d8');
    g.addColorStop(0.45, '#1e93bd');
    g.addColorStop(1, '#0f7096');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // 위도·경도 격자
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1;
    for (var x = 0; x <= W; x += 80) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (var y = 0; y <= H; y += 80) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    // 적도
    ctx.strokeStyle = 'rgba(255, 231, 173, 0.35)';
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 10]);
    ctx.beginPath(); ctx.moveTo(0, H * 0.52); ctx.lineTo(W, H * 0.52); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // 파도 결
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 2;
    for (var i = 0; i < 9; i++) {
      var wy = 70 + i * 72;
      ctx.beginPath();
      for (var wx = -20; wx <= W + 20; wx += 22) {
        var yy = wy + Math.sin((wx + T * 26 + i * 40) / 46) * 4.5;
        if (wx === -20) ctx.moveTo(wx, yy); else ctx.lineTo(wx, yy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawContinents() {
    for (var i = 0; i < CONTINENTS.length; i++) {
      var c = CONTINENTS[i];
      var found = !R || R.discovered >= (i + 1) * 2;
      ctx.save();
      ctx.globalAlpha = found ? 1 : 0.45;
      poly(c.pts);
      ctx.fillStyle = c.color;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.stroke();
      // 해안 모래빛 가장자리
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(11,49,69,0.18)';
      ctx.stroke();
      ctx.restore();

      // 이름
      var cx = 0, cy = 0;
      for (var p = 0; p < c.pts.length; p++) { cx += c.pts[p][0]; cy += c.pts[p][1]; }
      cx /= c.pts.length; cy /= c.pts.length;
      ctx.save();
      ctx.globalAlpha = found ? 0.9 : 0.5;
      ctx.fillStyle = 'rgba(9,60,80,0.72)';
      ctx.font = '900 15px Pretendard, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(c.name, cx, cy + 4);
      if (!found) {
        ctx.font = '700 10px Pretendard, sans-serif';
        ctx.fillText('미탐험', cx, cy + 20);
      }
      ctx.restore();
    }
  }

  function drawPorts() {
    for (var i = 0; i < R.ports.length; i++) {
      var p = R.ports[i];
      ctx.save();
      if (!p.alive) ctx.globalAlpha = 0.4;
      // 부두
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.hitT > 0.1 ? 'rgba(255,140,110,0.75)' : 'rgba(255,253,246,0.9)';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = p.alive ? '#0b3145' : '#7b4a4a';
      ctx.stroke();
      // 깃발
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 4);
      ctx.lineTo(p.x, p.y - 30);
      ctx.strokeStyle = '#0b3145';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 30);
      ctx.lineTo(p.x + 20, p.y - 24);
      ctx.lineTo(p.x, p.y - 17);
      ctx.closePath();
      ctx.fillStyle = p.alive ? '#ff7a59' : '#8a8a8a';
      ctx.fill();
      // 체력 고리
      var ratio = clamp(p.hp / p.max, 0, 1);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.strokeStyle = ratio > 0.45 ? '#3fb98a' : '#ff7a59';
      ctx.lineWidth = 5;
      ctx.stroke();
      // 이름
      ctx.font = '800 11px Pretendard, sans-serif';
      ctx.fillStyle = 'rgba(255,253,246,0.92)';
      ctx.textAlign = 'center';
      ctx.fillText(p.name, p.x, p.y + p.r + 24);
      ctx.restore();
    }
  }

  function drawShip() {
    var s = R.ship;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle + Math.PI / 2);
    // 항적
    ctx.beginPath();
    ctx.ellipse(0, 16, 12, 18, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fill();
    // 선체
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.quadraticCurveTo(13, -4, 11, 14);
    ctx.quadraticCurveTo(0, 20, -11, 14);
    ctx.quadraticCurveTo(-13, -4, 0, -20);
    ctx.fillStyle = '#fffdf6';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0b3145';
    ctx.stroke();
    // 돛
    ctx.beginPath();
    ctx.moveTo(0, -19);
    ctx.quadraticCurveTo(11, -8, 0, 2);
    ctx.quadraticCurveTo(-11, -8, 0, -19);
    ctx.fillStyle = '#ff8f6d';
    ctx.fill();
    ctx.restore();
  }

  function drawEnemies() {
    for (var i = 0; i < R.enemies.length; i++) {
      var e = R.enemies[i];
      var base = ETYPE[e.type];
      ctx.save();
      ctx.translate(e.x, e.y);
      if (e.type === 'storm') {
        ctx.rotate(e.t * 1.6);
        for (var arm = 0; arm < 3; arm++) {
          ctx.beginPath();
          ctx.arc(0, 0, e.r - arm * 6, arm * 2.1, arm * 2.1 + 2.4);
          ctx.lineWidth = 5;
          ctx.strokeStyle = 'rgba(207,228,255,0.85)';
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.fill();
      } else {
        var bob = Math.sin(e.t * 3 + i) * 2;
        ctx.rotate(Math.sin(e.t * 2 + i) * 0.08);
        ctx.beginPath();
        ctx.moveTo(0, -e.r);
        ctx.quadraticCurveTo(e.r * 0.85, 0, e.r * 0.6, e.r);
        ctx.quadraticCurveTo(0, e.r * 1.25, -e.r * 0.6, e.r);
        ctx.quadraticCurveTo(-e.r * 0.85, 0, 0, -e.r);
        ctx.fillStyle = base.body;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'rgba(11,49,69,0.7)';
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, -e.r * 0.9 + bob);
        ctx.quadraticCurveTo(e.r * 0.5, -e.r * 0.1, 0, e.r * 0.25);
        ctx.quadraticCurveTo(-e.r * 0.5, -e.r * 0.1, 0, -e.r * 0.9 + bob);
        ctx.fillStyle = base.sail;
        ctx.fill();
        if (e.type === 'boss') {
          ctx.fillStyle = '#ffd166';
          ctx.font = '900 16px Pretendard, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('♛', 0, -e.r - 8);
        }
      }
      ctx.restore();

      // 체력 막대
      if (e.hp < e.maxHp || e.type === 'boss') {
        var w = e.r * 2;
        ctx.fillStyle = 'rgba(11,49,69,0.45)';
        ctx.fillRect(e.x - w / 2, e.y - e.r - 12, w, 4);
        ctx.fillStyle = e.type === 'boss' ? '#c46be0' : '#ffd166';
        ctx.fillRect(e.x - w / 2, e.y - e.r - 12, w * clamp(e.hp / e.maxHp, 0, 1), 4);
      }
    }
  }

  function drawBullets() {
    for (var i = 0; i < R.bullets.length; i++) {
      var b = R.bullets[i];
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = b.aoe ? '#fff0b8' : '#fff8dc';
      ctx.fill();
      if (b.aoe) {
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r + 4, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,209,102,0.7)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  function drawGoods() {
    for (var i = 0; i < R.goods.length; i++) {
      var g = R.goods[i];
      var bob = Math.sin(T * 2.5 + i) * 3;
      ctx.save();
      ctx.translate(g.x, g.y + bob);
      ctx.rotate(Math.sin(T + i) * 0.12);
      ctx.fillStyle = '#c98b4b';
      ctx.fillRect(-9, -9, 18, 18);
      ctx.strokeStyle = '#7a4f22';
      ctx.lineWidth = 2;
      ctx.strokeRect(-9, -9, 18, 18);
      ctx.beginPath();
      ctx.moveTo(-9, -3); ctx.lineTo(9, -3);
      ctx.moveTo(-9, 3); ctx.lineTo(9, 3);
      ctx.strokeStyle = '#ffd166';
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawFx() {
    for (var i = 0; i < R.fx.length; i++) {
      var f = R.fx[i];
      var k = 1 - f.t / f.life;
      ctx.globalAlpha = Math.max(0, k);
      ctx.beginPath();
      ctx.arc(f.x + f.vx * f.t, f.y + f.vy * f.t, 3 * k + 1, 0, Math.PI * 2);
      ctx.fillStyle = f.color;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function drawCompass() {
    ctx.save();
    ctx.translate(W - 64, H - 66);
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,253,246,0.28)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,253,246,0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -22); ctx.lineTo(6, 4); ctx.lineTo(0, 0); ctx.lineTo(-6, 4);
    ctx.closePath();
    ctx.fillStyle = '#ff7a59';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 22); ctx.lineTo(6, -4); ctx.lineTo(0, 0); ctx.lineTo(-6, -4);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,253,246,0.85)';
    ctx.fill();
    ctx.font = '900 9px Pretendard, sans-serif';
    ctx.fillStyle = 'rgba(255,253,246,0.9)';
    ctx.textAlign = 'center';
    ctx.fillText('N', 0, -34);
    ctx.restore();
  }

  /* ---------------------------------------------------------------- HUD */
  function updateHud(force) {
    if (!R) return;
    $('vh-name').innerHTML = '<b>' + escapeHtml(profile.name || '선장') + '</b><i>' + escapeHtml(profile.group) + '</i>';
    $('vh-lv').textContent = '선장 Lv.' + save.level;
    $('vh-score').textContent = fmt(R.score);
    $('vh-gold').textContent = fmt(save.gold);
    $('vh-kills').textContent = fmt(R.kills);
    $('vh-wave').textContent = '웨이브 ' + Math.max(1, R.wave) + ' / ' + TOTAL_WAVES;
    var bars = '';
    for (var i = 0; i < R.ports.length; i++) {
      var p = R.ports[i];
      var ratio = clamp(p.hp / p.max, 0, 1) * 100;
      bars += '<div class="vh-port' + (ratio < 45 ? ' low' : '') + (p.alive ? '' : ' lost') + '">' +
        '<span>' + escapeHtml(p.name.replace(' 거점', '')) + '</span>' +
        '<div class="bar"><i style="width:' + ratio + '%"></i></div></div>';
    }
    $('vh-ports').innerHTML = bars;
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $('v-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.add('hidden'); }, 2400);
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

  /* ---------------------------------------------------------------- 흐름 */
  function startRun() {
    if (!profile.name) { shakeName(); return; }
    R = newRun();
    exitSent = false;
    progress.runs++;
    progress.firstSeen = progress.firstSeen || Date.now();
    saveProgress();
    $('vstart').classList.add('hidden');
    $('vresult').classList.add('hidden');
    $('vhud').classList.remove('hidden');
    updateMute();
    updateHud(true);
    logEvent('run_start', '항로 수호대 · ' + unitInfo().name);
    publish();
    // 출항 전 첫 문제
    openQuiz('출항 점검 · 첫 문제');
  }

  function endRun(win) {
    if (!R) return;
    R.state = 'result';
    if (quizTimer) { clearInterval(quizTimer); quizTimer = null; }
    var score = R.score;
    if (score > progress.bestScore) progress.bestScore = score;
    progress.lastScore = score;
    if (R.kills > progress.bestKills) progress.bestKills = R.kills;
    if (R.wave > progress.bestLevel) progress.bestLevel = R.wave;
    saveProgress();
    if (score > save.best.score) save.best.score = score;
    if (R.kills > save.best.kills) save.best.kills = R.kills;
    if (R.wave > save.best.waves) save.best.waves = R.wave;
    persist();
    publish();
    logEvent('run_end', '항로 수호대 · ' + unitInfo().name + ' · ' + (win ? '대항해 완성' : '거점 상실') +
      ' · 웨이브 ' + R.wave + ' · 처치 ' + R.kills + ' · 점수 ' + score + ' · 정답 ' + R.correct + '/' + (R.correct + R.wrong));

    $('vr-title').textContent = win ? '대항해 완성!' : '항로를 잃었습니다';
    $('vr-sub').textContent = win
      ? '10개 웨이브를 모두 막아내고 세 거점을 지켰습니다. 새로운 대륙까지 이어지는 항로가 열렸어요.'
      : '거점 세 곳이 모두 함락되었습니다. 다시 출항하면 더 멀리 갈 수 있습니다.';
    var alive = R.ports.filter(function (p) { return p.alive; }).length;
    $('vr-grid').innerHTML =
      '<div class="v-stat"><span>항해 점수</span><b>' + fmt(score) + '</b><small>최고 ' + fmt(progress.bestScore) + '</small></div>' +
      '<div class="v-stat"><span>웨이브</span><b>' + R.wave + '</b><small>10 중</small></div>' +
      '<div class="v-stat"><span>격퇴</span><b>' + fmt(R.kills) + '</b><small>척</small></div>' +
      '<div class="v-stat"><span>정답</span><b>' + R.correct + '</b><small>' + (R.correct + R.wrong) + '문제 중</small></div>' +
      '<div class="v-stat"><span>남은 거점</span><b>' + alive + '</b><small>3 곳 중</small></div>' +
      '<div class="v-stat"><span>모은 금화</span><b>' + fmt(save.gold) + '</b><small>누적</small></div>';
    $('vhud').classList.add('hidden');
    $('vquiz').classList.add('hidden');
    $('vreward').classList.add('hidden');
    $('vresult').classList.remove('hidden');
    updateRecordLine();
    if (win) Sound.ok(); else Sound.lose();
  }

  function updateRecordLine() {
    var el = $('v-start-record');
    if (!el) return;
    el.innerHTML =
      '<span>최고 점수 <b>' + fmt(progress.bestScore) + '</b></span>' +
      '<span>최고 웨이브 <b>' + Math.min(TOTAL_WAVES, progress.bestLevel) + '</b></span>' +
      '<span>누적 정답 <b>' + fmt(progress.total ? Math.round(progress.correct / progress.total * 100) : 0) + '%</b></span>' +
      '<span>선장 Lv.<b>' + save.level + '</b></span>' +
      '<span>금화 <b>' + fmt(save.gold) + '</b></span>';
  }

  function shakeName() {
    var el = $('v-name');
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.style.borderColor = '#ff7a59';
    el.focus();
    toast('이름을 먼저 입력해 주세요');
    setTimeout(function () { el.style.borderColor = ''; }, 1200);
  }

  function openPause() {
    if (!R || R.state !== 'play') return;
    R.state = 'pause';
    $('vpause').classList.remove('hidden');
  }
  function closePause() {
    if (!R || R.state !== 'pause') return;
    R.state = 'play';
    $('vpause').classList.add('hidden');
  }

  /* ---------------------------------------------------------------- 입력 */
  function canvasPos(ev) {
    var rect = canvas.getBoundingClientRect();
    var t = (ev.touches && ev.touches[0]) || (ev.changedTouches && ev.changedTouches[0]);
    var cx = (t ? t.clientX : ev.clientX) - rect.left;
    var cy = (t ? t.clientY : ev.clientY) - rect.top;
    return { x: (cx / rect.width) * W, y: (cy / rect.height) * H };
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
      if (k === 'w' || k === 'W' || k === 'ArrowUp') keys.up = true;
      if (k === 's' || k === 'S' || k === 'ArrowDown') keys.down = true;
      if (k === 'a' || k === 'A' || k === 'ArrowLeft') keys.left = true;
      if (k === 'd' || k === 'D' || k === 'ArrowRight') keys.right = true;
      if (k === ' ') {
        ev.preventDefault();
        if (R && R.state === 'play') {
          var near = nearestEnemy(900);
          if (near) heavyShot(near.x, near.y);
        }
      }
      var tag = (ev.target && ev.target.tagName) || '';
      if (k === 'Enter' && tag !== 'INPUT' && tag !== 'SELECT' &&
          $('vresult') && !$('vresult').classList.contains('hidden')) startRun();
    });
    document.addEventListener('keyup', function (ev) {
      var k = ev.key;
      if (k === 'w' || k === 'W' || k === 'ArrowUp') keys.up = false;
      if (k === 's' || k === 'S' || k === 'ArrowDown') keys.down = false;
      if (k === 'a' || k === 'A' || k === 'ArrowLeft') keys.left = false;
      if (k === 'd' || k === 'D' || k === 'ArrowRight') keys.right = false;
    });

    function down(ev) {
      if (!R || R.state !== 'play') return;
      var p = canvasPos(ev);
      R.pointer = p;
      R.pointerDown = true;
      R.tapX = p.x; R.tapY = p.y; R.tapT = Date.now();
      if (ev.preventDefault) ev.preventDefault();
    }
    function move(ev) {
      if (!R || !R.pointerDown) return;
      var p = canvasPos(ev);
      R.pointer = p;
      if (ev.preventDefault) ev.preventDefault();
    }
    function up(ev) {
      if (!R || !R.pointerDown) return;
      var p = canvasPos(ev);
      var moved = dist(p.x, p.y, R.tapX, R.tapY);
      var quick = Date.now() - R.tapT < 260;
      R.pointerDown = false;
      if (moved < 24 && quick) heavyShot(R.tapX, R.tapY);
    }
    canvas.addEventListener('mousedown', down);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    canvas.addEventListener('touchstart', down, { passive: false });
    window.addEventListener('touchmove', move, { passive: false });
    window.addEventListener('touchend', up, { passive: false });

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
        saveProfile();
        for (var j = 0; j < chips.length; j++) chips[j].classList.toggle('sel', chips[j] === this);
      });
      chips[i].classList.toggle('sel', chips[i].getAttribute('data-unit') === menuUnit);
    }
    updateRecordLine();
  }

  /* ---------------------------------------------------------------- 부트 */
  function boot() {
    canvas = $('sea');
    ctx = canvas.getContext('2d');
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    loadSave();
    loadProfile();
    loadProgress();

    Sound.setOn(!save.mute);
    bindStart();
    bindInput();
    updateMute();
    setBadge(SYNC ? (SYNC.config().configured ? 'idle' : 'local') : 'local');

    R = newRun();
    updateHud(true);

    // 하트비트 · 관리자 값 동기화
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
      update(dt);
      hudAcc += dt;
      if (hudAcc > 0.2) { hudAcc = 0; if (R && (R.state === 'play' || R.state === 'pause')) updateHud(); }
      draw();
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
