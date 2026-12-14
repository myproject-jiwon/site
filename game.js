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
    { id: 'fortune', name: '행운', icon: '🍀', desc: '행운 +4 (등급 상승)', max: 6, base: 100, step: 85 }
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
      atkSpeed: upgLevel('haste') * 0.03,
      spd: upgLevel('swift') * 0.02,
      gold: upgLevel('greed') * 0.12,
      pickup: upgLevel('magnet') * 0.12,
      regen: upgLevel('regen') * 0.25,
      reroll: upgLevel('reroll'),
      luck: upgLevel('fortune') * 4
    };
  }

  loadSave();

  /* ---------------------------------------------------------------- 사운드 */
  var Audio = (function () {
    var actx = null;
    var master = null;
    var enabled = !save.mute;

    function ensure() {
      if (actx) return actx;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        actx = new AC();
        master = actx.createGain();
        master.gain.value = 0.5;
        master.connect(actx.destination);
      } catch (e) { actx = null; }
      return actx;
    }

    function tone(type, f0, f1, dur, vol, delay) {
      if (!enabled) return;
      var ac = ensure();
      if (!ac) return;
      if (ac.state === 'suspended') { try { ac.resume(); } catch (e) { } }
      var t0 = ac.currentTime + (delay || 0);
      var osc = ac.createOscillator();
      var g = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, f0), t0);
      if (f1 && f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + Math.min(0.012, dur * 0.3));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }

    function noise(dur, vol, hp) {
      if (!enabled) return;
      var ac = ensure();
      if (!ac) return;
      var len = Math.max(1, Math.floor(ac.sampleRate * dur));
      var buf = ac.createBuffer(1, len, ac.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      var src = ac.createBufferSource();
      src.buffer = buf;
      var f = ac.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = hp || 900;
      var g = ac.createGain();
      g.gain.value = vol;
      src.connect(f); f.connect(g); g.connect(master);
      src.start();
    }

    var last = {};
    function throttled(key, ms) {
      var now = Date.now();
      if (last[key] && now - last[key] < ms) return false;
      last[key] = now;
      return true;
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
      shoot: function () {
        if (!throttled('shoot', 55)) return;
        tone('square', 620, 300, 0.06, 0.035);
      },
      slash: function () { if (throttled('slash', 70)) { noise(0.1, 0.05, 1400); tone('sawtooth', 300, 120, 0.09, 0.03); } },
      hit: function () { if (throttled('hit', 45)) tone('triangle', 220, 140, 0.045, 0.028); },
      crit: function () { if (throttled('crit', 60)) { tone('square', 900, 1250, 0.07, 0.05); noise(0.05, 0.03, 2400); } },
      pickup: function () { if (throttled('pickup', 40)) tone('sine', 720, 1080, 0.05, 0.025); },
      gold: function () { if (throttled('gold', 40)) tone('sine', 980, 1420, 0.07, 0.03); },
      levelup: function () {
        tone('triangle', 523, 523, 0.11, 0.07, 0);
        tone('triangle', 659, 659, 0.11, 0.07, 0.09);
        tone('triangle', 784, 784, 0.11, 0.07, 0.18);
        tone('triangle', 1046, 1046, 0.2, 0.075, 0.27);
      },
      chest: function () {
        tone('square', 392, 392, 0.08, 0.05, 0);
        tone('square', 523, 523, 0.08, 0.05, 0.07);
        tone('square', 659, 659, 0.08, 0.05, 0.14);
        tone('square', 880, 880, 0.18, 0.06, 0.21);
      },
      hurt: function () { if (throttled('hurt', 140)) { tone('sawtooth', 180, 70, 0.16, 0.06); noise(0.08, 0.04, 400); } },
      die: function () { if (throttled('die', 90)) { noise(0.12, 0.045, 500); tone('square', 180, 60, 0.14, 0.04); } },
      bossWarn: function () {
        tone('sawtooth', 110, 90, 0.5, 0.07, 0);
        tone('sawtooth', 110, 90, 0.5, 0.07, 0.55);
      },
      bossDie: function () {
        noise(0.6, 0.08, 300);
        tone('sawtooth', 220, 40, 0.8, 0.07);
      },
      shrine: function () { tone('sine', 660, 990, 0.14, 0.05); tone('sine', 990, 1320, 0.18, 0.04, 0.1); },
      awaken: function () {
        tone('square', 330, 330, 0.12, 0.06, 0);
        tone('square', 494, 494, 0.12, 0.06, 0.1);
        tone('square', 659, 659, 0.12, 0.06, 0.2);
        tone('square', 988, 988, 0.35, 0.07, 0.3);
      },
      click: function () { tone('triangle', 480, 620, 0.05, 0.035); },
      buy: function () { tone('square', 700, 900, 0.07, 0.045); tone('square', 1100, 1400, 0.08, 0.04, 0.06); },
      deny: function () { tone('square', 200, 140, 0.1, 0.045); }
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
    if (KEYMAP[e.code]) { Input.keys[KEYMAP[e.code]] = true; e.preventDefault(); }
    if (e.code === 'Escape') { onEscape(); }
    if (e.code === 'KeyM') { toggleMute(); }
    onKeyDown(e);
  }, { passive: false });

  window.addEventListener('keyup', function (e) {
    if (KEYMAP[e.code]) { Input.keys[KEYMAP[e.code]] = false; e.preventDefault(); }
  }, { passive: false });

  window.addEventListener('blur', function () {
    Input.keys = {};
    Input.joyActive = false;
    Input.joyMag = 0;
  });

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
      return { x: n.x, y: n.y, mag: 1 };
    }
    if (Input.joyMag > 0.12) return { x: Input.joyVec.x, y: Input.joyVec.y, mag: Input.joyMag };
    return { x: 0, y: 0, mag: 0 };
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
    }
  ];

  function classById(id) {
    for (var i = 0; i < CLASSES.length; i++) if (CLASSES[i].id === id) return CLASSES[i];
    return CLASSES[0];
  }

  /* 무기 정의: stats(레벨, 각성) -> 수치 */
  var WEAPONS = {
    greatsword: {
      id: 'greatsword', name: '룬 대검', icon: '⚔️', color: '#ffcf6b',
      desc: '전방 부채꼴을 크게 베어낸다. 적을 밀쳐낸다.',
      evoName: '심연의 대검', evoRelic: 'iron', evoDesc: '360° 회전 참격 + 충격파. 피해 50% 증가.',
      stats: function (lv, awk) {
        return {
          cd: (0.92 - 0.075 * (lv - 1)) * (awk ? 0.72 : 1),
          dmg: (17 + 6.5 * (lv - 1)) * (awk ? 1.5 : 1),
          radius: (98 + 9 * (lv - 1)) * (awk ? 1.12 : 1),
          arc: awk ? TAU : 1.95,
          knock: awk ? 165 : 105,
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
    }
  };

  var WEAPON_IDS = ['greatsword', 'missile', 'arrow', 'dagger', 'scythe', 'aura', 'lightning', 'flame', 'frost'];

  var RELICS = {
    iron: { id: 'iron', name: '철벽의 문장', icon: '🛡️', stat: 'armor', per: 1.7, desc: '방어력 +1.7', evo: 'greatsword' },
    core: { id: 'core', name: '마력의 핵', icon: '🔵', stat: 'atk', per: 0.05, desc: '공격력 +5%', evo: 'missile' },
    mark: { id: 'mark', name: '사냥꾼의 표식', icon: '🎯', stat: 'critDmg', per: 0.13, desc: '치명타 피해 +13%', evo: 'arrow' },
    pact: { id: 'pact', name: '암살자의 계약', icon: '📜', stat: 'crit', per: 0.03, desc: '치명타 확률 +3%', evo: 'dagger' },
    ring: { id: 'ring', name: '회전의 고리', icon: '💫', stat: 'atkSpeed', per: 0.07, desc: '공격 속도 +7%', evo: 'scythe' },
    grail: { id: 'grail', name: '신성한 성배', icon: '🏆', stat: 'regen', per: 0.55, desc: '체력 재생 +0.55/s', evo: 'aura' },
    charm: { id: 'charm', name: '뇌전의 부적', icon: '🧿', stat: 'spd', per: 0.05, desc: '이동 속도 +5%', evo: 'lightning' },
    heart: { id: 'heart', name: '화염의 심장', icon: '🫀', stat: 'pickup', per: 0.18, desc: '획득 범위 +18%', evo: 'flame' },
    crystal: { id: 'crystal', name: '서리 결정', icon: '💎', stat: 'luck', per: 6, desc: '행운 +6', evo: 'frost' }
  };

  var RELIC_IDS = ['iron', 'core', 'mark', 'pact', 'ring', 'grail', 'charm', 'heart', 'crystal'];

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
    shadowlord: {
      id: 'shadowlord', name: '그림자 군주 아르카노', title: '최종 보스',
      hp: 11000, dmg: 32, spd: 68, r: 44, xp: 220, color: '#ff5f8f', shape: 'knight',
      atkCd: 1.9, gold: 500
    }
  };

  var ARENA = 1180; /* 중심 0,0 기준 반폭 */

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
    bossPlan: [
      { t: 180, id: 'boneking' },
      { t: 360, id: 'abyssmage' },
      { t: 600, id: 'shadowlord' }
    ],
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

    var s = p.s;
    s.maxHp = cls.hp + m.hp + p.bonus.maxHp;
    s.atkMul = (cls.atk / 100) * (1 + m.atk + p.bonus.atk + reli.atk);
    s.crit = clamp(cls.crit / 100 + m.crit + p.bonus.crit + reli.crit, 0, 0.95);
    s.critDmg = cls.critDmg / 100 + p.bonus.critDmg + reli.critDmg;
    s.atkSpeed = 1 + m.atkSpeed + p.bonus.atkSpeed + reli.atkSpeed + clsAtkSpeed;
    s.spd = (cls.spd / 100) * (1 + m.spd + p.bonus.spd + reli.spd + clsSpd);
    s.pickup = 74 * (1 + m.pickup + p.bonus.pickup + reli.pickup);
    s.armor = p.bonus.armor + reli.armor;
    s.regen = cls.regen + m.regen + p.bonus.regen + reli.regen;
    s.luck = cls.luck + m.luck + p.bonus.luck + reli.luck;
    s.damageReduce = cls.id === 'vanguard' ? 0.15 : 0;
    s.xpBonus = cls.id === 'archmage' ? 1.1 : 1;

    if (p.hp > s.maxHp) p.hp = s.maxHp;
  }

  function makePlayer(cls) {
    var p = {
      x: 0, y: 0, r: 13,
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
      lifeOnCrit: cls.id === 'assassin' ? 2 : 0,
      magnetT: 0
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
      banner(e.id === 'shadowlord' ? '최종 보스 처치!' : e.name + ' 처치!');
      /* 보스 처치 보상 */
      for (var g = 0; g < 16; g++) {
        var ga = Math.random() * TAU, gd = rand(0, 90);
        G.gems.push({ x: e.x + Math.cos(ga) * gd, y: e.y + Math.sin(ga) * gd, vx: 0, vy: 0, val: 8, r: 7, life: 40 });
      }
      addBeacon('reward', e.x, e.y);
      if (e.id === 'shadowlord') {
        G.victory = true;
        setTimeout(function () { endRun(true); }, 900);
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
    setTimeout(function () { endRun(false); }, 700);
  }

  /* ---------------------------------------------------------------- 무기 동작 */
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
        Audio.shoot();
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
        Audio.shoot();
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
        Audio.shoot();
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
        Audio.shoot();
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
        Audio.shoot();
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
      var rr = p.r + pr.r;
      if (dist2(pr.x, pr.y, p.x, p.y) < rr * rr) {
        damagePlayer(pr.dmg);
        addParticles(pr.x, pr.y, 6, pr.color, 130, 2.4);
        G.eprojectiles.splice(i, 1);
      }
    }
  }
  /* ---------------------------------------------------------------- 적 */
  function hpScale() {
    var m = G.t / 60;
    return 1 + m * 0.34 + Math.pow(G.t / 600, 2) * 1.9;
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

  function spawnBoss(id) {
    var b = BOSSES[id];
    var e = {
      type: id,
      name: b.name,
      x: G.player.x + (chance(0.5) ? 1 : -1) * 520,
      y: G.player.y + rand(-260, 260),
      r: b.r,
      hp: b.hp, maxHp: b.hp,
      dmg: b.dmg,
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
  function spawnBatch(n) {
    for (var i = 0; i < n; i++) {
      if (G.enemies.length >= SPAWN_CAP) return;
      var pos = spawnPos(Math.max(view.w, view.h) * 0.62 + 60, Math.max(view.w, view.h) * 0.78 + 200);
      spawnEnemy(pickType(), pos.x, pos.y, false);
    }
  }

  function pickType() {
    var pool = ['slime', 'slime', 'bat'];
    if (G.t > 22) { pool.push('skeleton', 'skeleton'); }
    if (G.t > 55) { pool.push('ghoul', 'wraith'); }
    if (G.t > 100) { pool.push('imp', 'brute'); }
    if (G.t > 170) { pool.push('wraithlord', 'golem', 'brute'); }
    return pick(pool);
  }

  function spawnElite() {
    if (G.enemies.length >= SPAWN_CAP) return;
    var pos = spawnPos(420, 560);
    var types = ['ghoul', 'brute', 'wraith', 'skeleton'];
    if (G.t > 150) types.push('golem', 'wraithlord');
    var e = spawnEnemy(pick(types), pos.x, pos.y, true);
    if (e) {
      addParticles(e.x, e.y, 18, '#ffd166', 170, 3.4);
    }
    toast('정예 몬스터 출현! 처치하면 보물상자');
  }

  function updateSpawning(dt) {
    G.spawnAcc += dt;
    var interval = Math.max(0.16, 0.95 - G.t * 0.0021);
    var batch = 1 + Math.floor(G.t / 130);
    while (G.spawnAcc >= interval) {
      G.spawnAcc -= interval;
      if (G.enemies.length < SPAWN_CAP) spawnBatch(batch);
    }

    if (G.t >= G.nextWave) {
      G.nextWave += 30;
      G.wave++;
      banner('웨이브 ' + G.wave);
      spawnBatch(6 + Math.floor(G.t / 90));
    }

    if (G.t >= G.nextElite) {
      G.nextElite = G.t + Math.max(28, 45 - G.t * 0.02);
      spawnElite();
    }

    if (G.t >= G.nextEvent) {
      G.nextEvent = G.t + rand(34, 52);
      spawnFieldEvent();
    }

    /* 보스 */
    while (G.nextBossIdx < G.bossPlan.length && G.t >= G.bossPlan[G.nextBossIdx].t) {
      spawnBoss(G.bossPlan[G.nextBossIdx].id);
      G.nextBossIdx++;
      break;
    }
  }

  /* ---------------------------------------------------------------- 필드 이벤트 */
  function spawnFieldEvent() {
    var roll = Math.random();
    var pos = spawnPos(280, 460);
    if (roll < 0.4) addBeacon('bless', pos.x, pos.y);
    else if (roll < 0.66) addBeacon('gamble', pos.x, pos.y);
    else if (roll < 0.86) addBeacon('rush', pos.x, pos.y);
    else spawnGoblin();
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
    if (type !== 'reward') toast(conf.icon + ' ' + conf.label + '이(가) 나타났습니다');
  }

  function spawnGoblin() {
    var pos = spawnPos(360, 480);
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
    G.xp += v * p.s.xpBonus;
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
          G.gold += u.val;
          addText(p.x, p.y - 30, '+' + u.val + '◈', '#ffd166', 11, false);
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

    /* 바닥 룬 링 */
    ctx.save();
    ctx.translate(p.x, p.y + r * 0.9);
    ctx.rotate(t * 0.6);
    ctx.strokeStyle = 'rgba(232, 194, 104, 0.28)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.5, r * 0.62, 0, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 2.05, r * 0.85, 0, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    /* 기운 */
    ctx.save();
    ctx.globalAlpha = 0.3;
    var g = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, r * 3);
    g.addColorStop(0, cls.color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 3, 0, TAU);
    ctx.fill();
    ctx.restore();

    var bob = Math.sin(p.walk * 9) * (p.moving ? 2 : 0.7);

    ctx.save();
    ctx.translate(p.x, p.y + bob);
    if (p.invuln > 0 && Math.floor(p.invuln * 24) % 2 === 0) ctx.globalAlpha = 0.5;

    /* 그림자 */
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.85 - bob, r * 0.95, r * 0.4, 0, 0, TAU);
    ctx.fill();

    /* 망토 */
    var flap = Math.sin(t * 6) * 1.6;
    ctx.fillStyle = p.hurt > 0 ? '#ffd9dc' : cls.color;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.15);
    ctx.quadraticCurveTo(r * 1.25 + flap, r * 0.3, r * 1.0, r * 1.05);
    ctx.lineTo(0, r * 0.62);
    ctx.lineTo(-r * 1.0, r * 1.05);
    ctx.quadraticCurveTo(-r * 1.25 + flap, r * 0.3, 0, -r * 1.15);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(5,5,12,0.65)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    /* 몸통 */
    var bodyGrad = ctx.createLinearGradient(0, -r, 0, r);
    bodyGrad.addColorStop(0, p.hurt > 0 ? '#ffffff' : '#232840');
    bodyGrad.addColorStop(1, p.hurt > 0 ? '#ffd9dc' : '#0d1120');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.arc(0, -r * 0.05, r * 0.82, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = cls.color;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    /* 눈 */
    var fx = p.facing.x * 2.6, fy = p.facing.y * 2.6;
    ctx.fillStyle = cls.color;
    ctx.shadowColor = cls.color;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(-r * 0.3 + fx, -r * 0.15 + fy, 2.7, 0, TAU);
    ctx.arc(r * 0.3 + fx, -r * 0.15 + fy, 2.7, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;

    /* 머리 장식 */
    ctx.fillStyle = cls.color;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.3);
    ctx.lineTo(r * 0.32, -r * 0.85);
    ctx.lineTo(-r * 0.32, -r * 0.85);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    /* 무적 표시 */
    if (p.invuln > 0) {
      ctx.save();
      ctx.globalAlpha = 0.5 * (p.invuln / 0.42);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 8, 0, TAU);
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
    list.innerHTML = html;
    var btns = list.querySelectorAll('.class-card');
    for (var b = 0; b < btns.length; b++) {
      btns[b].addEventListener('click', function () {
        menuSel = this.getAttribute('data-cls');
        Audio.click();
        renderMenu();
      });
    }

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

    renderShop();
    renderRecords();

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

  /* ---------------------------------------------------------------- 런 시작/종료 */
  function resetGame() {
    G.t = 0;
    G.kills = 0;
    G.gold = 0;
    G.level = 1;
    G.xp = 0;
    G.xpNext = 10;
    G.wave = 1;
    G.nextWave = 30;
    G.nextElite = 40;
    G.nextEvent = 24;
    G.nextBossIdx = 0;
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
  }

  function startRun(classId) {
    G.cls = classById(classId);
    resetGame();
    G.player = makePlayer(G.cls);
    G.player.x = 0;
    G.player.y = 0;
    G.state = 'play';
    Input.keys = {};
    closeModal();
    $('menu').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('mobile-hint').classList.add('hidden');
    if ('ontouchstart' in window && window.innerWidth < 900) {
      $('mobile-hint').classList.remove('hidden');
      setTimeout(function () { $('mobile-hint').classList.add('hidden'); }, 3200);
    }
    renderSlots();
    syncHUD(1);
    Audio.unlock();
    Audio.click();
    banner('10분을 버텨라');
    resize();
  }

  function endRun(victory) {
    if (G.state === 'result') return;
    G.state = 'result';
    var survived = Math.min(G.t, G.duration);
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

    hideJoystick();
    $('hud').classList.add('hidden');

    var statHtml = '<div class="stat-grid">' +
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
      statHtml + loadout +
      '<div class="modal-foot">' +
      '<button class="btn primary" id="btn-again">다시 도전</button>' +
      '<button class="btn" id="btn-shop">강화 상점</button>' +
      '</div>'
    );

    $('btn-again').addEventListener('click', function () { startRun(G.cls.id); });
    $('btn-shop').addEventListener('click', function () {
      closeModal();
      G.state = 'menu';
      G.player = null;
      $('menu').classList.remove('hidden');
      renderMenu();
    });
    Audio.levelup();
  }

  function goMenu() {
    closeModal();
    G.state = 'menu';
    G.player = null;
    $('hud').classList.add('hidden');
    $('menu').classList.remove('hidden');
    renderMenu();
  }

  /* ---------------------------------------------------------------- 레벨업 */
  function rarityRoll(luck) {
    var w = {
      common: Math.max(6, 50 - luck * 0.55),
      rare: 30 + luck * 0.1,
      epic: 14 + luck * 0.28,
      legend: 6 + luck * 0.17
    };
    var total = w.common + w.rare + w.epic + w.legend;
    var r = Math.random() * total;
    if (r < w.common) return RARITIES.common;
    r -= w.common;
    if (r < w.rare) return RARITIES.rare;
    r -= w.rare;
    if (r < w.epic) return RARITIES.epic;
    return RARITIES.legend;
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
    var rarity = rarityRoll(p.s.luck);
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
      '<p>카드를 선택하세요 · 등급이 높을수록 강력합니다</p></div><div class="cards">';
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
    }
  }

  /* ---------------------------------------------------------------- 보물상자 */
  function rollReward() {
    var p = G.player;
    var pool = [];
    pool.push({
      w: 24, icon: '◈', name: '골드', apply: function () {
        var g = Math.round(rand(28, 65) * (1 + metaBonus().gold));
        G.gold += g;
        return '+' + g + ' 골드';
      }
    });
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

    var pool = ['◈ 골드', '❤ 생명력', '⚔ 무기 강화', '💎 유물 강화', '🎲 리롤', '✨ 경험치', '🔮 공격력', '⚡ 무기 위력'];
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
        '<p>빛나는 제단이 세 갈래 은총을 내민다</p></div><div class="shrine-choices">' +
        '<button class="choice" data-c="heal"><div class="ct">❤ 생명의 은총</div><div class="cd"><span class="gain">최대 체력의 45% 회복</span> · 즉시 적용</div></button>' +
        '<button class="choice" data-c="atk"><div class="ct">⚔ 힘의 은총</div><div class="cd"><span class="gain">공격력 +9%</span> (이번 런 영구)</div></button>' +
        '<button class="choice" data-c="gold"><div class="ct">◈ 탐욕의 은총</div><div class="cd"><span class="gain">골드 +90</span> 즉시 획득</div></button>' +
        '</div>';
    } else if (b.type === 'gamble') {
      html = '<div class="modal-head"><div class="shrine-icon">🎲</div><h2>도박의 제단</h2>' +
        '<p>무언가를 걸어야 무언가를 얻는다</p></div><div class="shrine-choices">' +
        '<button class="choice" data-c="bet"><div class="ct">🎲 운명을 건다</div><div class="cd"><span class="gain">55% · 골드 +180, 무작위 강화 1회</span><br><span class="risk">45% · 최대 체력의 35% 손실</span></div></button>' +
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

    openModal('<div class="modal-head"><h2>일시정지</h2><p>' + fmtTime(G.t) + ' / 10:00 · ' + G.cls.name + '</p></div>' +
      stats + loadout +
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
    $('timer').textContent = G.t >= G.duration && G.boss ? 'BOSS' : fmtTime(remain);
    $('timer').classList.toggle('danger', remain < 60 || !!G.boss);
    $('wave-label').textContent = G.wave + ' 웨이브';

    $('kill-label').textContent = '☠ ' + fmt(G.kills);
    $('gold-label').textContent = '◈ ' + fmt(G.gold);

    if (G.boss && !G.boss.dead) {
      $('boss-wrap').classList.remove('hidden');
      $('boss-name').textContent = G.boss.name;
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
      var spd = 194 * p.s.spd * (Input.keys.up || Input.keys.down || Input.keys.left || Input.keys.right ? 1 : clamp(mi.mag, 0.35, 1));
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

    /* 최종 보스 등장 후 타이머 정지 */
    if (G.t >= G.duration && !G.finalSpawned && G.nextBossIdx >= G.bossPlan.length) {
      G.finalSpawned = true;
    }

    if (G.pendingLevel > 0) {
      openLevelUp();
    }
  }

  /* ---------------------------------------------------------------- 루프 */
  var lastTs = 0, acc = 0, prevTs = 0;

  function loop(ts) {
    requestAnimationFrame(loop);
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

    render(ts / 1000);

    if (G.state === 'play' || G.state === 'levelup' || G.state === 'chest' ||
      G.state === 'shrine' || G.state === 'pause') {
      syncHUD(dt);
    }
  }

  /* ---------------------------------------------------------------- 키보드 */
  function onKeyDown(e) {
    if (G.state === 'levelup') {
      if (e.key === '1' || e.code === 'Digit1') { chooseOffer(0); }
      else if (e.key === '2' || e.code === 'Digit2') { chooseOffer(1); }
      else if (e.key === '3' || e.code === 'Digit3') { chooseOffer(2); }
      else if (e.key === 'r' || e.key === 'R') { doReroll(); }
    } else if (G.state === 'result') {
      if (e.key === 'Enter') { startRun(G.cls ? G.cls.id : menuSel); }
    } else if (G.state === 'menu') {
      if (e.key === 'Enter') { startRun(menuSel); }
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
    renderMenu();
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

    requestAnimationFrame(loop);
  }

  /* 테스트/디버그용 읽기 전용 핸들 */
  window.__ARCANA__ = {
    G: G,
    meta: metaBonus,
    save: save,
    classes: CLASSES,
    weapons: WEAPONS,
    start: startRun,
    version: '1.0.0'
  };

  init();
})();
