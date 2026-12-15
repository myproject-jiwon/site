/* ==========================================================================
   문장 수호대 — 6학년 2학기 국어 · 이야기 숲 카드·콤보 배틀
   숲으로 몰려오는 오탈자·가짜 뉴스 몬스터를 카드 공격과 콤보로 막고,
   웨이브마다 국어 문제를 풀어 문장 카드를 고릅니다.
   ========================================================================== */
(function () {
  'use strict';

  var W = 1120, H = 700;
  var BANK = window.KoreanBank;
  var SYNC = window.ArcanaSync || null;
  var HEARTBEAT_MS = 8000;
  var ADMIN_POLL_MS = 12000;
  var TOTAL_WAVES = 8;
  var QUIZ_TIME = 45;
  var COMBO_CAP = 30;

  /* 연타 손맛 — 누를수록 발사 쿨다운이 짧아집니다. */
  var TAP_CD_MAX = 0.30;   // 천천히 누를 때
  var TAP_CD_MIN = 0.048;  // 빠르게 연타할 때 (48ms)
  var CHAIN_MAX = 22;      // 연타 단계 상한
  var GAUGE_TAPS = 18;     // 이만큼 연타하면 문장 게이지가 가득 참

  var PROFILE_KEY = 'korean_profile_v1';
  var SAVE_KEY = 'korean_save_v1';
  var STATS_KEY = 'korean_stats_v1';
  var UNIT_KEY = 'korean_unit_v1';

  var canvas, ctx;
  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function rint(a, b) { return Math.floor(a + Math.random() * (b - a + 1)); }
  function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
  function fmt(n) { return Math.round(n).toLocaleString('ko-KR'); }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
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
    bestScore: 0, bestLevel: 0, bestKills: 0, runs: 0, lastScore: 0, firstSeen: 0
  };
  var menuUnit = 'korean';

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

  function validUnit(v) {
    if (v === 'korean') return true;
    for (var i = 0; i < BANK.UNITS.length; i++) if (BANK.UNITS[i].id === v) return true;
    return false;
  }

  function loadProfile() {
    try {
      var o = JSON.parse(lsGet(PROFILE_KEY) || '{}');
      if (o && typeof o === 'object') {
        profile.name = String(o.name || '').slice(0, 12);
        profile.group = String(o.group || '6-1').slice(0, 6);
      }
    } catch (e) { }
    if (!/^6-[1-6]$/.test(profile.group)) profile.group = '6-1';
    var u = lsGet(UNIT_KEY);
    if (u && validUnit(u)) menuUnit = u;
  }
  function saveProfile() { lsSet(PROFILE_KEY, JSON.stringify(profile)); lsSet(UNIT_KEY, menuUnit); }

  function loadProgress() {
    try {
      var o = JSON.parse(lsGet(STATS_KEY) || '{}');
      if (!o || typeof o !== 'object') return;
      progress.total = Math.max(0, Math.floor(Number(o.total) || 0));
      progress.first = Math.max(0, Math.floor(Number(o.first) || 0));
      progress.correct = Math.max(0, Math.floor(Number(o.correct) || 0));
      progress.bestScore = Math.max(0, Math.floor(Number(o.bestScore) || 0));
      progress.bestLevel = Math.max(0, Math.floor(Number(o.bestLevel) || 0));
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
        master.gain.value = 0.3;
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
      osc.frequency.setValueAtTime(Math.max(40, f0), t0);
      if (f1 && f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g); g.connect(master);
      osc.start(t0); osc.stop(t0 + dur + 0.02);
    }
    return {
      setOn: function (v) { on = !!v; save.mute = !on; persist(); updateMute(); },
      getOn: function () { return on; },
      shot: function (chain) {
        var p = 660 + Math.min(22, chain || 0) * 16;
        tone('triangle', p, p * 0.7, 0.07, 0.055);
      },
      pop: function () { tone('sine', 420, 240, 0.12, 0.1); },
      kill: function () { tone('sine', 780, 1180, 0.1, 0.075); },
      hurt: function () { tone('sawtooth', 220, 110, 0.22, 0.1); },
      ok: function () { tone('sine', 660, 990, 0.13, 0.09); tone('sine', 990, 1320, 0.15, 0.07, 0.1); },
      no: function () { tone('triangle', 300, 190, 0.2, 0.08); },
      wave: function () { tone('sine', 560, 840, 0.14, 0.075); tone('sine', 840, 1120, 0.18, 0.06, 0.11); },
      card: function () { tone('sine', 900, 1350, 0.1, 0.07); tone('sine', 1350, 1500, 0.12, 0.05, 0.09); },
      lose: function () { tone('sawtooth', 280, 80, 0.6, 0.09); }
    };
  })();

  function updateMute() {
    var b = $('kh-mute');
    if (b) b.textContent = Sound.getOn() ? '🔊' : '🔇';
  }

  /* ---------------------------------------------------------------- 동기화 */
  var adminRevision = 0, adminPollBusy = false, adminTimer = null, hbTimer = null, pubTimer = null;
  var exitSent = false;

  function pidKor() { return (SYNC ? SYNC.pid() : 'local') + ':kor'; }

  function unitInfo() {
    if (menuUnit === 'korean') return { id: 'korean', name: '국어 전체 단원' };
    var u = BANK.unitById(menuUnit);
    return u ? { id: u.id, name: u.tag + ' · ' + u.name } : { id: 'korean', name: '국어 전체 단원' };
  }

  function isLive(st) { return st === 'play' || st === 'quiz' || st === 'card' || st === 'pause'; }

  function currentRecord() {
    var st = R ? R.state : 'menu';
    var unit = unitInfo();
    var live = isLive(st);
    return {
      id: pidKor(),
      name: profile.name || '이름 없음',
      classCode: profile.group || '',
      className: '문장 수호대',
      subject: 'korean',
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
      bestTime: 0,
      bestLevel: progress.bestLevel,
      bestKills: progress.bestKills,
      runs: progress.runs,
      firstSeen: progress.firstSeen || Date.now()
    };
  }

  function setBadge(kind) {
    var el = $('k-live');
    if (!el) return;
    var map = {
      ok: ['<i></i>실시간 연결됨', 'on'],
      local: ['<i></i>로컬 모드', 'on'],
      error: ['<i></i>서버 연결 안 됨', 'err'],
      idle: ['<i></i>연결 확인 중', '']
    };
    var m = map[kind] || map.idle;
    el.className = 'k-live ' + m[1];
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
        playerId: pidKor(), name: profile.name, classCode: profile.group,
        subject: 'korean',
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
    SYNC.getPlayerControl(pidKor()).then(function (control) {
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

  /* ---------------------------------------------------------------- 몬스터 정의 */
  var ETYPE = {
    typo: { r: 21, hp: 26, speed: 58, dmg: 8, body: '#e8895c', face: '#fff6e6', name: '오탈자', glyph: '됫' },
    slang: { r: 17, hp: 20, speed: 92, dmg: 6, body: '#c96a9c', face: '#fff6e6', name: '뜻모를 줄임말', glyph: 'ㅋ' },
    fake: { r: 27, hp: 48, speed: 40, dmg: 11, body: '#8a6bc0', face: '#fff6e6', name: '가짜 뉴스', glyph: '?' },
    boss: { r: 44, hp: 460, speed: 26, dmg: 16, body: '#6d4a9e', face: '#fff6e6', name: '가짜 뉴스 두목', glyph: '!' }
  };

  /* ---------------------------------------------------------------- 게임 상태 */
  var R = null;
  var T = 0;

  function newRun() {
    return {
      state: 'menu', t: 0, wave: 0, score: 0, kills: 0, combo: 0, comboBest: 0,
      correct: 0, wrong: 0, hp: 110, maxHp: 110, atk: 1, rate: 1, comboPower: 1,
      hero: { x: W / 2, y: H - 100, r: 34, fireCd: 0, hurt: 0, bob: 0, aim: -Math.PI / 2, lastPressT: -9, chain: 0, recoil: 0 },
      monsters: [], shots: [], fx: [], queue: [], spawnT: 0.5,
      gauge: 0, gaugeFlash: 0,
      shake: 0, gotCorrect: false, cardsTaken: []
    };
  }

  /* ---------------------------------------------------------------- 문제 */
  var usedIds = {};
  var lastQuestionId = null;

  function pool() {
    var out = [];
    for (var i = 0; i < BANK.list.length; i++) {
      var q = BANK.list[i];
      if (menuUnit !== 'korean' && q.unit !== menuUnit) continue;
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

  var TYPE_LABEL = {
    choice: '4지선다', ox: 'O/X', blank: '빈칸 채우기',
    fix: '바르게 고치기', match: '짝짓기'
  };

  /* ---------------------------------------------------------------- 문제 UI */
  var Q = null;
  var quizOpen = false;
  var quizTimer = null;
  var quizLeft = 0;

  function openQuiz() {
    if (!R) R = newRun();
    R.state = 'quiz';
    R.gotCorrect = false;
    var raw = nextQuestion();
    Q = buildQuiz(raw);
    quizOpen = true;
    $('kquiz').classList.remove('hidden');
    var u = BANK.unitById(raw.unit);
    $('kq-unit').textContent = '6학년 2학기 국어 · ' + (u ? u.tag : '') +
      (raw.sub ? ' · ' + raw.sub : '');
    $('kq-type').textContent = TYPE_LABEL[raw.t] || '문제';
    $('kq-q').innerHTML = renderQuestion(Q);
    $('kq-explain').className = 'kq-explain hidden';
    $('kq-explain').innerHTML = '';
    $('kq-next').classList.add('hidden');
    $('kq-timer').classList.remove('hidden');
    $('kq-timer-bar').className = '';
    $('kq-timer-bar').style.width = '100%';

    var chBox = $('kq-choices');
    var mtBox = $('kq-match');
    chBox.innerHTML = '';
    mtBox.innerHTML = '';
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
    startQuizTimer();
    updateHud();
  }

  function buildQuiz(raw) {
    var q = { raw: raw, t: raw.t, answered: false, selLeft: -1, matched: {}, wrongTries: 0 };
    if (raw.t === 'match') {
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
      return escapeHtml(raw.q).replace('___', '<span class="blank" id="kq-blank">?</span>');
    }
    return escapeHtml(raw.q);
  }

  function renderChoices(list, isOx) {
    var box = $('kq-choices');
    var html = '';
    for (var i = 0; i < list.length; i++) {
      html += '<button class="kq-choice' + (isOx ? ' ox' : '') + '" data-i="' + i + '">' +
        (isOx ? '' : '<span class="k">' + (i + 1) + '</span>') +
        '<span>' + escapeHtml(list[i].text) + '</span></button>';
    }
    box.innerHTML = html;
    box.onclick = function (ev) {
      var btn = ev.target.closest('.kq-choice');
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
      var blank = $('kq-blank');
      if (blank) blank.textContent = item.text;
    }
    answerQuiz(correct, btn, i);
  }

  function renderMatch() {
    var box = $('kq-match');
    var html = '<div class="km-col">';
    for (var i = 0; i < Q.left.length; i++) {
      html += '<button class="km-item" data-side="L" data-i="' + i + '">' + escapeHtml(Q.left[i]) + '</button>';
    }
    html += '</div><div class="km-col">';
    for (var j = 0; j < Q.right.length; j++) {
      html += '<button class="km-item" data-side="R" data-i="' + j + '">' + escapeHtml(Q.right[j].text) + '</button>';
    }
    html += '</div>';
    box.innerHTML = html;
    box.onclick = function (ev) {
      var btn = ev.target.closest('.km-item');
      if (!btn || Q.answered || btn.classList.contains('done')) return;
      var side = btn.getAttribute('data-side');
      var idx = Number(btn.getAttribute('data-i'));
      if (side === 'L') {
        Q.selLeft = idx;
        var all = box.querySelectorAll('.km-item[data-side="L"]');
        for (var k = 0; k < all.length; k++) all[k].classList.remove('sel');
        btn.classList.add('sel');
        return;
      }
      if (Q.selLeft < 0) return;
      var rightItem = Q.right[idx];
      if (rightItem.idx === Q.selLeft) {
        btn.classList.add('done');
        var leftBtn = box.querySelector('.km-item[data-side="L"][data-i="' + Q.selLeft + '"]');
        if (leftBtn) { leftBtn.classList.remove('sel'); leftBtn.classList.add('done'); }
        Q.matched[Q.selLeft] = true;
        Sound.card();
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
      var bar = $('kq-timer-bar');
      if (bar) {
        bar.style.width = (pct * 100) + '%';
        if (pct < 0.3) bar.className = 'low';
      }
      if (quizLeft <= 0) {
        clearInterval(quizTimer); quizTimer = null;
        answerQuiz(false, null, null, true);
      }
    }, 200);
  }

  function answerQuiz(correct, btn, idx, timeout) {
    if (!Q || Q.answered) return;
    Q.answered = true;
    if (quizTimer) { clearInterval(quizTimer); quizTimer = null; }
    var raw = Q.raw;

    var box = $('kq-choices');
    var buttons = box ? box.querySelectorAll('.kq-choice') : [];
    for (var i = 0; i < buttons.length; i++) {
      var item = Q.display[i];
      if (isRightItem(item)) buttons[i].classList.add('correct');
      else if (btn === buttons[i]) buttons[i].classList.add('wrong');
      else buttons[i].classList.add('dim');
    }
    if (Q.t === 'match') {
      var items = $('kq-match').querySelectorAll('.km-item');
      for (var k = 0; k < items.length; k++) {
        if (items[k].getAttribute('data-side') === 'R') items[k].classList.add('done');
      }
    }
    if (Q.t === 'blank') {
      var blank = $('kq-blank');
      if (blank) blank.textContent = raw.a[raw.ans];
    }

    var firstTry = !timeout && !(Q.wrongTries > 0);
    if (correct) {
      R.correct++;
      R.gotCorrect = true;
      R.score += 180;
      save.gold += 15;
      persist();
      Sound.ok();
    } else {
      R.wrong++;
      R.combo = 0;
      Sound.no();
    }
    noteQuiz(raw.unit, firstTry && correct, correct);
    logQuiz(raw, correct ? probCorrectText(raw) : (timeout ? '(시간 초과)' : '오답'), firstTry);
    schedulePublish(600);

    var ex = $('kq-explain');
    ex.className = 'kq-explain ' + (correct ? 'ok' : 'no');
    ex.innerHTML = '<span class="ex-title">' + (correct ? '✍️ 정답! 문장이 반짝였어요 +180' : (timeout ? '⏰ 시간 초과' : '✕ 조금 아쉬워요')) + '</span>' +
      escapeHtml(raw.hint || '') +
      (correct ? '' : '<br /><br /><b>정답 · ' + escapeHtml(probCorrectText(raw)) + '</b>');
    $('kq-next').classList.remove('hidden');
    $('kq-next').textContent = correct ? '카드 고르기 →' : '계속하기 →';
    $('kq-timer').classList.add('hidden');
    updateHud();
  }

  function noteQuiz(unitId, firstTry, solved) {
    if (!unitId) unitId = 'korean';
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
    $('kquiz').classList.add('hidden');
    updateHud();
    if (R.gotCorrect) openCards();
    else startWave(R.wave + 1);
  }

  /* ---------------------------------------------------------------- 카드 */
  var CARDS = [
    { id: 'ink', icon: '✍️', title: '바른 문장', desc: '카드 공격력이 20% 올라갑니다.',
      apply: function () { R.atk *= 1.2; } },
    { id: 'talk', icon: '💬', title: '말잇기', desc: '공격 속도가 15% 빨라집니다.',
      apply: function () { R.rate *= 1.15; } },
    { id: 'tea', icon: '🍵', title: '따뜻한 차', desc: '체력 30을 바로 회복합니다.',
      apply: function () { R.hp = Math.min(R.maxHp, R.hp + 30); } },
    { id: 'shield', icon: '🛡️', title: '받아쓰기 방패', desc: '최대 체력 20이 늘고 그만큼 회복합니다.',
      apply: function () { R.maxHp += 20; R.hp = Math.min(R.maxHp, R.hp + 20); } },
    { id: 'spark', icon: '🔥', title: '콤보의 불씨', desc: '콤보 하나가 주는 피해가 50% 더 커집니다.',
      apply: function () { R.comboPower *= 1.5; } }
  ];

  function openCards() {
    R.state = 'card';
    var picks = shuffle(CARDS).slice(0, 3);
    $('kc-title').textContent = '정답이에요! 문장 카드 한 장을 골라 주세요.';
    var html = '';
    for (var i = 0; i < picks.length; i++) {
      var c = picks[i];
      html += '<button class="kc-card" data-i="' + i + '"><i>' + c.icon + '</i><b>' + escapeHtml(c.title) +
        '</b><span>' + escapeHtml(c.desc) + '</span></button>';
    }
    $('kc-cards').innerHTML = html;
    $('kcard').classList.remove('hidden');
    $('kc-cards').onclick = function (ev) {
      var btn = ev.target.closest('.kc-card');
      if (!btn) return;
      var c = picks[Number(btn.getAttribute('data-i'))];
      if (!c) return;
      c.apply();
      R.cardsTaken.push(c.id);
      Sound.card();
      toast(c.icon + ' ' + c.title + ' 카드를 받았습니다');
      $('kcard').classList.add('hidden');
      updateHud();
      publish();
      startWave(R.wave + 1);
    };
  }

  /* ---------------------------------------------------------------- 웨이브 */
  var WAVE_LABEL = ['숲의 입구', '이끼 길', '오탈자 소굴', '가짜 뉴스 늪', '버섯 언덕', '옛 이야기 숲', '문장의 다리', '숲의 심장'];

  function startWave(n) {
    if (!R) return;
    R.state = 'play';
    R.wave = n;
    R.queue = buildWave(n);
    R.spawnT = 0.5;
    banner(n + ' 웨이브 · ' + (WAVE_LABEL[n - 1] || '숲길'), '몬스터를 막아라');
    Sound.wave();
    updateHud();
    publish();
  }

  function buildWave(n) {
    var q = [];
    var count = 4 + Math.floor(n * 1.15);
    for (var i = 0; i < count; i++) {
      var r = Math.random();
      var type = 'typo';
      if (n >= 2 && r < 0.24) type = 'fake';
      else if (n >= 1 && r < 0.5) type = 'slang';
      q.push({ type: type, gap: Math.max(0.5, 1.0 - n * 0.05) });
    }
    if (n % 4 === 0) q.push({ type: 'boss', gap: 1.3 });
    return q;
  }

  function spawnMonster(type) {
    var base = ETYPE[type];
    var edge = rint(0, 2);
    var x, y;
    if (edge === 0) { x = rnd(90, W - 90); y = -50; }
    else if (edge === 1) { x = -50; y = rnd(60, H * 0.55); }
    else { x = W + 50; y = rnd(60, H * 0.55); }
    var scale = 1 + (R.wave - 1) * 0.26;
    R.monsters.push({
      type: type, x: x, y: y, r: base.r,
      hp: base.hp * scale, maxHp: base.hp * scale,
      speed: base.speed * (1 + (R.wave - 1) * 0.03),
      dmg: base.dmg * (1 + (R.wave - 1) * 0.06),
      t: rnd(0, 6), spawnT: 0.35, hitT: 0
    });
  }

  function waveClear() {
    var bonus = 240 + R.wave * 55;
    R.score += bonus;
    save.level += 1;
    persist();
    if (R.wave > progress.bestLevel) progress.bestLevel = R.wave;
    if (R.combo > R.comboBest) R.comboBest = R.combo;
    toast('웨이브 ' + R.wave + ' 완료 · +' + bonus + '점 · 수호대 Lv.' + save.level);
    updateHud();
    publish();
    if (R.wave >= TOTAL_WAVES) { endRun(true); return; }
    R.state = 'quiz';
    openQuiz();
  }

  /* ---------------------------------------------------------------- 업데이트 */
  function comboBonus() { return Math.min(R.combo, COMBO_CAP) * 0.9 * R.comboPower; }
  function shotDamage() { return (7 + comboBonus()) * R.atk; }

  function update(dt) {
    if (!R || R.state !== 'play') return;
    R.t += dt;
    var h = R.hero;
    h.bob += dt;
    if (h.fireCd > 0) h.fireCd -= dt;
    if (h.hurt > 0) h.hurt -= dt;
    if (h.recoil > 0) h.recoil = Math.max(0, h.recoil - dt * 7);
    if (R.shake > 0) R.shake = Math.max(0, R.shake - dt * 2.4);
    if (R.gaugeFlash > 0) R.gaugeFlash = Math.max(0, R.gaugeFlash - dt * 3);

    /* 연타가 끊기면 속도 단계가 서서히 풀립니다. */
    if (h.lastPressT >= 0 && R.t - h.lastPressT > 0.5 && h.chain > 0) {
      h.chain = Math.max(0, h.chain - dt * 34);
      if (h.chain < 0.5) h.chain = 0;
    }

    /* 스폰 */
    if (R.queue.length) {
      R.spawnT -= dt;
      if (R.spawnT <= 0) {
        var item = R.queue.shift();
        spawnMonster(item.type);
        R.spawnT = item.gap || 0.9;
      }
    }

    /* 몬스터 이동 */
    for (var i = R.monsters.length - 1; i >= 0; i--) {
      var m = R.monsters[i];
      m.t += dt;
      m.spawnT = Math.max(0, m.spawnT - dt);
      if (m.hitT > 0) m.hitT -= dt;
      if (m.type === 'boss') {
        m.summonT = (m.summonT || 0) + dt;
        if (m.summonT > 3.6) {
          m.summonT = 0;
          var keep = R.monsters.length;
          spawnMonster('typo');
          if (R.monsters.length > keep) {
            R.monsters[R.monsters.length - 1].x = m.x + rnd(-26, 26);
            R.monsters[R.monsters.length - 1].y = m.y + rnd(-26, 26);
          }
        }
      }
      var dx = h.x - m.x, dy = h.y - m.y;
      var d = Math.sqrt(dx * dx + dy * dy) || 1;
      if (d > h.r + m.r - 8) {
        var sway = Math.sin(m.t * 2.4 + i) * (m.type === 'slang' ? 26 : 12);
        m.x += (dx / d) * m.speed * dt - (dy / d) * sway * dt;
        m.y += (dy / d) * m.speed * dt + (dx / d) * sway * dt;
      } else {
        /* 수호대가 맞았습니다 */
        R.hp -= m.dmg;
        R.combo = 0;
        R.shake = 1;
        h.hurt = 0.4;
        addFx(h.x, h.y, '#d0503a', 16);
        Sound.hurt();
        R.monsters.splice(i, 1);
        updateHud();
        publish();
        if (R.hp <= 0) { endRun(false); return; }
        continue;
      }
    }

    /* 카드 탄환 */
    for (var b = R.shots.length - 1; b >= 0; b--) {
      var s = R.shots[b];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      s.spin += dt * 8;
      var hit = false;
      for (var mi = 0; mi < R.monsters.length; mi++) {
        var en = R.monsters[mi];
        if (en.spawnT > 0) continue;
        var rr = en.r + (s.aoe || 8);
        if (dist(s.x, s.y, en.x, en.y) < rr) {
          if (s.aoe > 0) {
            for (var aj = 0; aj < R.monsters.length; aj++) {
              var a2 = R.monsters[aj];
              if (a2.spawnT > 0) continue;
              if (dist(s.x, s.y, a2.x, a2.y) < s.aoe + a2.r) damageMonster(a2, s.dmg * 0.7, false);
            }
            addFx(s.x, s.y, '#f6b64a', 14);
          } else {
            damageMonster(en, s.dmg, false);
          }
          hit = true;
          break;
        }
      }
      if (hit || s.life <= 0 || s.x < -40 || s.x > W + 40 || s.y < -40 || s.y > H + 40) R.shots.splice(b, 1);
    }

    /* 이펙트 */
    for (var f = R.fx.length - 1; f >= 0; f--) {
      var fx = R.fx[f];
      fx.t += dt;
      if (fx.t > fx.life) R.fx.splice(f, 1);
    }

    /* 웨이브 종료 */
    if (!R.queue.length && !R.monsters.length) waveClear();

    if (!R.hbAt) R.hbAt = 0;
    R.hbAt += dt;
    if (R.hbAt > 8) { R.hbAt = 0; publish(); }
  }

  function nearestMonster(tx, ty, range) {
    var best = null, bestD = range;
    for (var i = 0; i < R.monsters.length; i++) {
      var m = R.monsters[i];
      if (m.spawnT > 0) continue;
      var d = dist(tx, ty, m.x, m.y);
      if (d < bestD) { bestD = d; best = m; }
    }
    return best;
  }

  function fireShot(x, y, tx, ty, dmg, aoe) {
    var dx = tx - x, dy = ty - y;
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    var speed = aoe ? 700 : 620;
    R.shots.push({
      x: x, y: y, vx: (dx / d) * speed, vy: (dy / d) * speed,
      dmg: dmg, life: 1.8, aoe: aoe || 0, spin: 0
    });
  }

  function damageMonster(m, dmg, splash) {
    m.hp -= dmg;
    m.hitT = 0.18;
    addFx(m.x, m.y, '#fff0c8', splash ? 12 : 5);
    if (splash) Sound.pop();
    if (m.hp <= 0) killMonster(m);
  }

  function killMonster(m) {
    var idx = R.monsters.indexOf(m);
    if (idx >= 0) R.monsters.splice(idx, 1);
    R.kills++;
    R.combo++;
    if (R.combo > R.comboBest) R.comboBest = R.combo;
    var gain = (m.type === 'boss' ? 420 : 30) + Math.min(R.combo, COMBO_CAP) * 2;
    R.score += gain;
    save.gold += m.type === 'boss' ? 40 : 4;
    addFx(m.x, m.y, m.type === 'boss' ? '#c9a8ea' : '#f6b64a', m.type === 'boss' ? 30 : 14);
    Sound.kill();
    if (R.combo > 0 && R.combo % 5 === 0) toast(R.combo + ' 콤보! 공격이 더 강해졌어요');
    updateHud();
  }

  /* 스페이스 연타 · 화면 탭 공격.
     누를 때마다 카드가 날아가고, 빠르게 누를수록 쿨다운이 48ms까지 줄어듭니다. */
  function chainCooldown() {
    var step = (TAP_CD_MAX - TAP_CD_MIN) / CHAIN_MAX;
    var cd = TAP_CD_MAX - Math.min(CHAIN_MAX, R.hero.chain) * step;
    return Math.max(TAP_CD_MIN, cd) / Math.max(1, R.rate);
  }
  function tapSpeed() {
    if (!R) return 1;
    return Math.max(1, TAP_CD_MAX / chainCooldown());
  }

  function pressAttack(tx, ty) {
    if (!R || R.state !== 'play') return;
    var h = R.hero;
    if (h.fireCd > 0) return;
    var gap = R.t - (h.lastPressT >= 0 ? h.lastPressT : -9);
    h.chain = gap < 0.55 ? Math.min(CHAIN_MAX, h.chain + 1) : 1;
    h.lastPressT = R.t;
    h.fireCd = chainCooldown();
    h.recoil = 1;

    var txx, tyy;
    if (typeof tx === 'number') { txx = tx; tyy = ty; }
    else {
      var near = nearestMonster(h.x, h.y, 1500);
      if (near) { txx = near.x; tyy = near.y; }
      else { txx = h.x; tyy = -60; }
    }
    h.aim = Math.atan2(tyy - h.y, txx - h.x);
    var mx = h.x + Math.cos(h.aim) * 20, my = h.y - 12 + Math.sin(h.aim) * 20;
    fireShot(mx, my, txx, tyy, shotDamage(), 0);
    addFx(mx, my, '#fff6d8', 4);
    Sound.shot(h.chain);

    R.gauge = Math.min(1, R.gauge + 1 / GAUGE_TAPS);
    if (R.gauge >= 1) { R.gauge = 0; R.gaugeFlash = 1; completeStrike(txx, tyy); }
    updateHud();
  }

  /* 게이지가 가득 차면 3갈래 ‘문장 완성 타격’ */
  function completeStrike(tx, ty) {
    var h = R.hero;
    var base = Math.atan2(ty - h.y, tx - h.x);
    for (var i = -1; i <= 1; i++) {
      var a = base + i * 0.34;
      fireShot(h.x, h.y - 12, h.x + Math.cos(a) * 600, h.y - 12 + Math.sin(a) * 600, shotDamage() * 2.1, 46);
    }
    R.shake = 1;
    addFx(h.x, h.y - 12, '#f6b64a', 22);
    Sound.pop();
    toast('문장 완성! 3갈래 타격이 터졌어요');
  }

  function addFx(x, y, color, n) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = rnd(40, 170);
      R.fx.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0, life: rnd(0.3, 0.75), color: color });
    }
  }

  /* ---------------------------------------------------------------- 그리기 */
  function draw() {
    drawSky();
    drawForest();
    drawPollen();
    if (R) {
      drawMonsters();
      drawShots();
      drawHero();
      drawFx();
    }
  }

  function drawSky() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#fff7e8');
    g.addColorStop(0.45, '#fbe8cd');
    g.addColorStop(1, '#f3d7b4');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    var sun = ctx.createRadialGradient(W * 0.8, 110, 10, W * 0.8, 110, 260);
    sun.addColorStop(0, 'rgba(255, 214, 140, 0.85)');
    sun.addColorStop(0.45, 'rgba(255, 226, 176, 0.35)');
    sun.addColorStop(1, 'rgba(255, 240, 210, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(W * 0.8 - 280, 0, 560, 420);

    ctx.save();
    ctx.globalAlpha = 0.32;
    ctx.fillStyle = '#fff4dc';
    for (var i = 0; i < 4; i++) {
      var cy = 130 + i * 42;
      var cx = 150 + ((T * 6 + i * 120) % (W + 300)) - 150;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 96, 24, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawForest() {
    /* 먼 산 */
    ctx.save();
    ctx.fillStyle = '#d8dcb4';
    ctx.beginPath();
    ctx.moveTo(0, 420);
    ctx.quadraticCurveTo(180, 300, 360, 400);
    ctx.quadraticCurveTo(520, 470, 700, 380);
    ctx.quadraticCurveTo(900, 290, 1120, 400);
    ctx.lineTo(1120, H); ctx.lineTo(0, H); ctx.closePath();
    ctx.fill();

    /* 가까운 언덕 */
    ctx.fillStyle = '#b9cf9a';
    ctx.beginPath();
    ctx.moveTo(0, 470);
    ctx.quadraticCurveTo(240, 405, 470, 470);
    ctx.quadraticCurveTo(720, 530, 1120, 455);
    ctx.lineTo(1120, H); ctx.lineTo(0, H); ctx.closePath();
    ctx.fill();

    /* 숲 바닥 */
    var g = ctx.createLinearGradient(0, 540, 0, H);
    g.addColorStop(0, '#a6c184');
    g.addColorStop(1, '#8bad6c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 560);
    ctx.quadraticCurveTo(300, 520, 620, 560);
    ctx.quadraticCurveTo(880, 592, 1120, 552);
    ctx.lineTo(1120, H); ctx.lineTo(0, H); ctx.closePath();
    ctx.fill();
    ctx.restore();

    /* 나무들 */
    var trees = [
      { x: 60, y: 470, s: 1.15 }, { x: 140, y: 508, s: 0.85 },
      { x: 1030, y: 462, s: 1.2 }, { x: 960, y: 500, s: 0.9 },
      { x: 200, y: 560, s: 0.7 }, { x: 900, y: 556, s: 0.72 }
    ];
    for (var i = 0; i < trees.length; i++) drawTree(trees[i].x, trees[i].y, trees[i].s, i);

    /* 숲의 심장 (오른쪽 위) */
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.arc(W - 90, 96, 46, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 238, 196, 0.9)';
    ctx.fill();
    ctx.font = '900 12px Pretendard, sans-serif';
    ctx.fillStyle = '#8c6a45';
    ctx.textAlign = 'center';
    ctx.fillText('숲의 심장', W - 90, 156);
    ctx.restore();
  }

  function drawTree(x, y, s, seed) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = '#a97f52';
    ctx.beginPath();
    ctx.moveTo(-6, 60); ctx.lineTo(-4, 6); ctx.lineTo(4, 6); ctx.lineTo(6, 60);
    ctx.closePath();
    ctx.fill();
    var sway = Math.sin(T * 1.2 + seed) * 2;
    var greens = ['#8fb865', '#7ba653', '#9cc273'];
    for (var i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(sway + (i - 1) * 16, -4 - i * 4, 30 - i * 4, 0, Math.PI * 2);
      ctx.fillStyle = greens[i];
      ctx.fill();
    }
    ctx.restore();
  }

  var pollen = null;
  function drawPollen() {
    if (!pollen) {
      pollen = [];
      for (var i = 0; i < 26; i++) {
        pollen.push({ x: rnd(0, W), y: rnd(0, H), r: rnd(1.5, 3.6), sp: rnd(6, 20), a: rnd(0.2, 0.55) });
      }
    }
    ctx.save();
    for (var j = 0; j < pollen.length; j++) {
      var p = pollen[j];
      p.y -= p.sp * 0.016;
      p.x += Math.sin(T * 0.9 + j) * 0.35;
      if (p.y < -10) { p.y = H + 10; p.x = rnd(0, W); }
      ctx.globalAlpha = p.a;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = '#fff3c4';
      ctx.fill();
    }
    ctx.restore();
  }

  function drawHero() {
    var h = R.hero;
    var bob = Math.sin(h.bob * 2.6) * 3;
    ctx.save();
    ctx.translate(h.x + (R.shake ? rnd(-R.shake * 5, R.shake * 5) : 0), h.y + bob);
    var rec = h.recoil || 0;
    if (rec > 0.02) ctx.scale(1 + rec * 0.06, 1 - rec * 0.05);

    /* 그림자 */
    ctx.beginPath();
    ctx.ellipse(0, 34, 30, 9, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(96, 62, 30, 0.18)';
    ctx.fill();

    /* 콤보 고리 */
    if (R.combo > 0) {
      var ratio = Math.min(1, R.combo / COMBO_CAP);
      ctx.beginPath();
      ctx.arc(0, 0, h.r + 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * 0.02 * R.combo);
      ctx.strokeStyle = ratio > 0.66 ? 'rgba(246, 182, 74, 0.95)' : 'rgba(232, 137, 92, 0.8)';
      ctx.lineWidth = 5;
      ctx.stroke();
    }

    /* 몸통 (펼친 책) */
    ctx.beginPath();
    ctx.moveTo(-26, 16);
    ctx.lineTo(-26, -14);
    ctx.quadraticCurveTo(-14, -24, 0, -14);
    ctx.quadraticCurveTo(14, -24, 26, -14);
    ctx.lineTo(26, 16);
    ctx.quadraticCurveTo(14, 24, 0, 16);
    ctx.quadraticCurveTo(-14, 24, -26, 16);
    ctx.closePath();
    ctx.fillStyle = h.hurt > 0 ? '#ffd2c4' : '#fffaf0';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#c2603f';
    ctx.stroke();

    /* 책장 */
    ctx.strokeStyle = 'rgba(194, 96, 63, 0.35)';
    ctx.lineWidth = 2;
    for (var i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-19, -4 + i * 8);
      ctx.lineTo(-4, -4 + i * 8);
      ctx.moveTo(4, -4 + i * 8);
      ctx.lineTo(19, -4 + i * 8);
      ctx.stroke();
    }

    /* 얼굴 */
    ctx.beginPath();
    ctx.arc(0, -30, 15, 0, Math.PI * 2);
    ctx.fillStyle = '#f7cfa8';
    ctx.fill();
    ctx.strokeStyle = '#c2603f';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-5, -32, 2.2, 0, Math.PI * 2);
    ctx.arc(5, -32, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = '#43321f';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -26, 4, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.strokeStyle = '#a85a38';
    ctx.lineWidth = 2;
    ctx.stroke();

    /* 머리 위 새싹 */
    ctx.beginPath();
    ctx.moveTo(0, -45);
    ctx.quadraticCurveTo(2, -54, 9, -56);
    ctx.quadraticCurveTo(9, -47, 0, -45);
    ctx.fillStyle = '#6f9e4a';
    ctx.fill();

    /* 연타 반동 — 손끝 섬광 */
    if (rec > 0.05) {
      var fa = (h.aim || -Math.PI / 2);
      ctx.globalAlpha = Math.min(1, rec);
      ctx.beginPath();
      ctx.arc(Math.cos(fa) * 34, -12 + Math.sin(fa) * 34, 6 + rec * 7, 0, Math.PI * 2);
      ctx.fillStyle = '#fff3c0';
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  function drawMonsters() {
    for (var i = 0; i < R.monsters.length; i++) {
      var m = R.monsters[i];
      var base = ETYPE[m.type];
      var wob = Math.sin(m.t * 3 + i) * (m.type === 'boss' ? 2 : 3);
      ctx.save();
      ctx.translate(m.x, m.y + wob);
      ctx.globalAlpha = m.spawnT > 0 ? 0.5 : 1;

      /* 그림자 */
      ctx.beginPath();
      ctx.ellipse(0, m.r * 0.85, m.r * 0.8, m.r * 0.28, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(96, 62, 30, 0.14)';
      ctx.fill();

      /* 몸 */
      ctx.beginPath();
      ctx.moveTo(0, -m.r);
      ctx.quadraticCurveTo(m.r, -m.r * 0.6, m.r * 0.9, m.r * 0.5);
      ctx.quadraticCurveTo(m.r * 0.5, m.r * 1.05, 0, m.r * 0.95);
      ctx.quadraticCurveTo(-m.r * 0.5, m.r * 1.05, -m.r * 0.9, m.r * 0.5);
      ctx.quadraticCurveTo(-m.r, -m.r * 0.6, 0, -m.r);
      ctx.closePath();
      ctx.fillStyle = m.hitT > 0 ? '#fff2d8' : base.body;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(67, 50, 31, 0.42)';
      ctx.stroke();

      /* 눈 */
      var eye = m.r * 0.26;
      ctx.beginPath();
      ctx.arc(-m.r * 0.3, -m.r * 0.12, eye, 0, Math.PI * 2);
      ctx.arc(m.r * 0.3, -m.r * 0.12, eye, 0, Math.PI * 2);
      ctx.fillStyle = base.face;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-m.r * 0.3, -m.r * 0.12, eye * 0.45, 0, Math.PI * 2);
      ctx.arc(m.r * 0.3, -m.r * 0.12, eye * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = '#43321f';
      ctx.fill();

      /* 입 */
      ctx.beginPath();
      ctx.arc(0, m.r * 0.28, m.r * 0.26, 0, Math.PI);
      ctx.strokeStyle = 'rgba(67, 50, 31, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();

      /* 글자 */
      ctx.font = '900 ' + Math.round(m.r * 0.62) + 'px Pretendard, sans-serif';
      ctx.fillStyle = 'rgba(255, 250, 240, 0.92)';
      ctx.textAlign = 'center';
      ctx.fillText(base.glyph, 0, -m.r * 0.78);

      if (m.type === 'boss') {
        ctx.beginPath();
        ctx.moveTo(-14, -m.r - 8);
        ctx.lineTo(-7, -m.r - 20);
        ctx.lineTo(0, -m.r - 8);
        ctx.lineTo(7, -m.r - 20);
        ctx.lineTo(14, -m.r - 8);
        ctx.closePath();
        ctx.fillStyle = '#f6d365';
        ctx.fill();
      }
      ctx.restore();

      /* 체력 띠 */
      if (m.hp < m.maxHp) {
        var w = m.r * 2;
        ctx.fillStyle = 'rgba(67, 50, 31, 0.25)';
        ctx.fillRect(m.x - w / 2, m.y - m.r - 14, w, 5);
        ctx.fillStyle = m.type === 'boss' ? '#8a5bd6' : '#f6b64a';
        ctx.fillRect(m.x - w / 2, m.y - m.r - 14, w * clamp(m.hp / m.maxHp, 0, 1), 5);
      }
    }
  }

  function drawShots() {
    for (var i = 0; i < R.shots.length; i++) {
      var s = R.shots[i];
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.spin);
      var w = s.aoe ? 20 : 14, hh = s.aoe ? 26 : 18;
      ctx.beginPath();
      if (ctx.roundRect) { ctx.roundRect(-w / 2, -hh / 2, w, hh, 4); }
      else { ctx.rect(-w / 2, -hh / 2, w, hh); }
      ctx.fillStyle = s.aoe ? '#f6b64a' : '#fffaf0';
      ctx.fill();
      ctx.strokeStyle = '#c2603f';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = '#c2603f';
      ctx.font = '900 ' + (s.aoe ? 11 : 8) + 'px Pretendard, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(s.aoe ? '完' : '가', 0, 1);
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

  /* ---------------------------------------------------------------- HUD */
  function updateHud() {
    if (!R) return;
    $('kh-name').innerHTML = '<b>' + escapeHtml(profile.name || '수호대') + '</b><i>' + escapeHtml(profile.group) + '</i>';
    var ratio = clamp(R.hp / R.maxHp, 0, 1);
    var fill = $('kh-hp-fill');
    fill.style.width = (ratio * 100) + '%';
    var hpBox = fill.parentNode;
    if (hpBox) { if (ratio < 0.35) hpBox.classList.add('low'); else hpBox.classList.remove('low'); }
    $('kh-hp-text').textContent = Math.max(0, Math.round(R.hp)) + ' / ' + R.maxHp;
    $('kh-score').textContent = fmt(R.score);
    $('kh-kills').textContent = fmt(R.kills);
    $('kh-wave').textContent = '웨이브 ' + Math.max(1, R.wave) + ' / ' + TOTAL_WAVES;
    var sp = $('kh-speed');
    if (sp) sp.textContent = '×' + tapSpeed().toFixed(1);
    var gfill = $('kh-gauge-fill');
    if (gfill) {
      gfill.style.width = (clamp(R.gauge, 0, 1) * 100) + '%';
      var gbox = gfill.parentNode;
      if (gbox) {
        if (R.gaugeFlash > 0) gbox.classList.add('full');
        else gbox.classList.remove('full');
      }
    }
    var combo = $('kh-combo');
    combo.querySelector('b').textContent = R.combo;
    if (R.combo >= 10) combo.classList.add('hot'); else combo.classList.remove('hot');
    if (R.combo !== lastCombo) {
      lastCombo = R.combo;
      combo.classList.remove('pop');
      void combo.offsetWidth;
      if (R.combo > 0) combo.classList.add('pop');
      setTimeout(function () { combo.classList.remove('pop'); }, 140);
    }
  }

  var lastCombo = 0;

  var toastTimer = null;
  function toast(msg) {
    var el = $('k-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.add('hidden'); }, 2300);
  }

  var bannerTimer = null;
  function banner(title, sub) {
    var el = $('k-banner');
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
    $('kstart').classList.add('hidden');
    $('kresult').classList.add('hidden');
    $('khud').classList.remove('hidden');
    updateMute();
    updateHud();
    logEvent('run_start', '문장 수호대 · ' + unitInfo().name);
    publish();
    openQuiz();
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
    persist();
    publish();
    logEvent('run_end', '문장 수호대 · ' + unitInfo().name + ' · ' + (win ? '숲의 심장 도착' : '기운을 잃음') +
      ' · 웨이브 ' + R.wave + ' · 처치 ' + R.kills + ' · 최고 콤보 ' + R.comboBest +
      ' · 점수 ' + score + ' · 정답 ' + R.correct + '/' + (R.correct + R.wrong));

    $('kr-title').textContent = win ? '숲의 심장에 닿았어요!' : '숲이 흐려졌어요';
    $('kr-sub').textContent = win
      ? '여덟 개의 숲길을 모두 지나 문장의 심장에 닿았습니다. 오탈자도 가짜 뉴스도 더는 숲을 흔들지 못해요.'
      : '몬스터에게 기운을 너무 많이 빼앗겼습니다. 다시 들어가면 더 멀리 갈 수 있어요.';
    $('kr-grid').innerHTML =
      '<div class="k-stat"><span>숲 점수</span><b>' + fmt(score) + '</b><small>최고 ' + fmt(progress.bestScore) + '</small></div>' +
      '<div class="k-stat"><span>웨이브</span><b>' + R.wave + '</b><small>' + TOTAL_WAVES + ' 중</small></div>' +
      '<div class="k-stat"><span>물리친 몬스터</span><b>' + fmt(R.kills) + '</b><small>마리</small></div>' +
      '<div class="k-stat"><span>최고 콤보</span><b>' + fmt(R.comboBest) + '</b><small>연속</small></div>' +
      '<div class="k-stat"><span>정답</span><b>' + R.correct + '</b><small>' + (R.correct + R.wrong) + '문제 중</small></div>' +
      '<div class="k-stat"><span>모은 별가루</span><b>' + fmt(save.gold) + '</b><small>누적</small></div>';
    $('khud').classList.add('hidden');
    $('kquiz').classList.add('hidden');
    $('kcard').classList.add('hidden');
    $('kresult').classList.remove('hidden');
    updateRecordLine();
    if (win) Sound.ok(); else Sound.lose();
  }

  function updateRecordLine() {
    var el = $('k-start-record');
    if (!el) return;
    el.innerHTML =
      '<span>최고 점수 <b>' + fmt(progress.bestScore) + '</b></span>' +
      '<span>최고 웨이브 <b>' + Math.min(TOTAL_WAVES, progress.bestLevel) + '</b></span>' +
      '<span>누적 정답 <b>' + fmt(progress.total ? Math.round(progress.correct / progress.total * 100) : 0) + '%</b></span>' +
      '<span>수호대 Lv.<b>' + save.level + '</b></span>' +
      '<span>별가루 <b>' + fmt(save.gold) + '</b></span>';
  }

  function shakeName() {
    var el = $('k-name');
    if (!el) return;
    el.style.borderColor = '#d0503a';
    el.focus();
    toast('이름을 먼저 입력해 주세요');
    setTimeout(function () { el.style.borderColor = ''; }, 1200);
  }

  function openPause() {
    if (!R || R.state !== 'play') return;
    R.state = 'pause';
    $('kpause').classList.remove('hidden');
  }
  function closePause() {
    if (!R || R.state !== 'pause') return;
    R.state = 'play';
    $('kpause').classList.add('hidden');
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
        if (!$('kpause').classList.contains('hidden')) closePause();
        else openPause();
        return;
      }
      if (k === 'm' || k === 'M') { Sound.setOn(!Sound.getOn()); return; }
      if (quizOpen) {
        if (k === 'Enter' && Q && Q.answered) { ev.preventDefault(); closeQuiz(); return; }
        var n = Number(k);
        if (n >= 1 && n <= 4 && Q && !Q.answered && Q.display) {
          var btn = document.querySelector('.kq-choice[data-i="' + (n - 1) + '"]');
          if (btn) { ev.preventDefault(); pickChoice(n - 1, btn); }
        }
        return;
      }
      if (k === ' ' || k === 'Spacebar' || ev.code === 'Space') {
        ev.preventDefault();
        if (ev.repeat) return; /* OS 반복 키는 무시하고 직접 누른 만큼만 나가게 */
        pressAttack();
        return;
      }
      var tag = (ev.target && ev.target.tagName) || '';
      if (k === 'Enter' && tag !== 'INPUT' && tag !== 'SELECT' &&
          $('kresult') && !$('kresult').classList.contains('hidden')) startRun();
    });

    function tap(ev) {
      if (!R || R.state !== 'play') return;
      var p = canvasPos(ev);
      pressAttack(p.x, p.y);
      if (ev.preventDefault) ev.preventDefault();
    }
    canvas.addEventListener('mousedown', tap);
    canvas.addEventListener('touchstart', tap, { passive: false });

    var atk = $('kh-attack');
    if (atk) {
      atk.addEventListener('mousedown', function (ev) { ev.preventDefault(); pressAttack(); });
      atk.addEventListener('touchstart', function (ev) { ev.preventDefault(); pressAttack(); }, { passive: false });
    }

    $('kh-mute').addEventListener('click', function () { Sound.setOn(!Sound.getOn()); });
    $('kh-pause').addEventListener('click', openPause);
    $('kp-resume').addEventListener('click', closePause);
    $('kp-quit').addEventListener('click', function () {
      $('kpause').classList.add('hidden');
      endRun(false);
    });
    $('kq-next').addEventListener('click', closeQuiz);
    $('k-btn-start').addEventListener('click', startRun);
    $('k-btn-again').addEventListener('click', startRun);
    $('k-btn-home').addEventListener('click', function () {
      $('kresult').classList.add('hidden');
      $('kstart').classList.remove('hidden');
      $('khud').classList.add('hidden');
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
    var nameInput = $('k-name');
    var groupInput = $('k-group');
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

    var chips = document.querySelectorAll('.k-chip[data-unit]');
    for (var i = 0; i < chips.length; i++) {
      chips[i].addEventListener('click', function () {
        menuUnit = this.getAttribute('data-unit');
        if (!validUnit(menuUnit)) menuUnit = 'korean';
        saveProfile();
        for (var j = 0; j < chips.length; j++) chips[j].classList.toggle('sel', chips[j] === this);
      });
      chips[i].classList.toggle('sel', chips[i].getAttribute('data-unit') === menuUnit);
    }
    updateRecordLine();
  }

  /* ---------------------------------------------------------------- 부트 */
  function boot() {
    canvas = $('grove');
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
      update(dt);
      T += dt;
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
