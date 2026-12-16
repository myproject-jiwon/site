/* ==========================================================================
   아르카나 게이트 — 실시간 동기화 클라이언트
   Turso/libSQL HTTP pipeline API만 사용합니다. SDK도, 빌드도 없습니다.

   - 게임(index.html, 0.html 별칭): 하트비트·문제 기록·런 결과를 players / quiz_logs / events에 기록
   - 관리실(admin.html): players / events를 읽어 대시보드 구성
   - 서버에 닿지 않으면 localStorage + BroadcastChannel로 자동 대체
   ========================================================================== */
(function (global) {
  'use strict';

  /* 기본 서버. 관리실 "서버 설정"에서 브라우저별로 바꿀 수 있습니다. */
  var DEFAULT_URL = 'https://game-myproject-jiwon.aws-ap-northeast-1.turso.io/v2/pipeline';
  var DEFAULT_TOKEN = 'eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9.eyJhIjoicnciLCJpYXQiOjE3OTcyNDcwMjcsImlkIjoiMDFhMjc0NDQtZjMwMS03ZjM0LWIwZjItMjNmYjZhY2Y0NjFkIiwia2lkIjoiMWNKQWpodHFsOGxaSkZxWUdrYUJFeHhnZ3BiTktwMlB3VEg1c0tUYWY0QSIsInJpZCI6ImQ5ZGE0M2FhLWJmYzAtNDM5YS05NWJkLTVlYjI5YWM5Yjg4NSJ9.x6XNUbmWgKKNG-ecySxyb6HdK9ctFU2N-nKrL1lblBafztetkSO9WgFUdGYIPdsXtrmZesI3hAVmrnKWn7wuAA';

  var LS = {
    url: 'arcanagate_db_url_v1',
    token: 'arcanagate_db_token_v1',
    off: 'arcanagate_db_off_v1',
    pid: 'arcanagate_pid_v1',
    cache: 'arcanagate_players_cache_v1'
  };
  var BC_NAME = 'arcanagate-sync';
  var TIMEOUT_MS = 12000;

  /* ------------------------------------------------------------ 저장소 접근 */
  function lsGet(k) {
    try { return global.localStorage.getItem(k); } catch (e) { return null; }
  }
  function lsSet(k, v) {
    try { global.localStorage.setItem(k, v); return true; } catch (e) { return false; }
  }
  function lsDel(k) {
    try { global.localStorage.removeItem(k); } catch (e) { }
  }
  function jsonParse(s, fallback) {
    if (!s) return fallback;
    try {
      var v = JSON.parse(s);
      return (v === null || typeof v === 'undefined') ? fallback : v;
    } catch (e) { return fallback; }
  }

  /* ---------------------------------------------------------------- 설정 */
  function config() {
    var off = lsGet(LS.off) === '1';
    var url = lsGet(LS.url) || DEFAULT_URL;
    var token = lsGet(LS.token) || DEFAULT_TOKEN;
    return {
      url: url,
      token: token,
      off: off,
      configured: !off && !!url && !!token,
      custom: !!(lsGet(LS.url) || lsGet(LS.token)),
      defaultUrl: DEFAULT_URL
    };
  }

  function setConfig(url, token) {
    if (url) lsSet(LS.url, String(url).trim()); else lsDel(LS.url);
    if (token) lsSet(LS.token, String(token).trim()); else lsDel(LS.token);
    lsDel(LS.off);
    schemaPromise = null;
  }

  function setOff(off) {
    if (off) lsSet(LS.off, '1'); else lsDel(LS.off);
  }

  function resetConfig() {
    lsDel(LS.url); lsDel(LS.token); lsDel(LS.off);
    schemaPromise = null;
  }

  /* ------------------------------------------------------------ 기기 식별자 */
  var memPid = null;
  function pid() {
    if (memPid) return memPid;
    var v = lsGet(LS.pid);
    if (!v) {
      v = 'd_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
      lsSet(LS.pid, v);
    }
    memPid = v;
    return v;
  }

  /* ------------------------------------------------------------ HTTP 파이프라인 */
  function arg(v) {
    if (v === null || typeof v === 'undefined') return { type: 'null' };
    if (typeof v === 'boolean') return { type: 'integer', value: v ? '1' : '0' };
    if (typeof v === 'number') {
      if (isFinite(v) && Math.floor(v) === v) return { type: 'integer', value: String(v) };
      return { type: 'float', value: String(v) };
    }
    return { type: 'text', value: String(v) };
  }

  function cellValue(c) {
    if (!c || c.type === 'null' || typeof c.value === 'undefined') return null;
    if (c.type === 'integer') return parseInt(c.value, 10);
    if (c.type === 'float') return parseFloat(c.value);
    return c.value;
  }

  function rowsOf(result) {
    if (!result) return [];
    var cols = (result.cols || []).map(function (c) { return c.name; });
    var rows = result.rows || [];
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var o = {};
      for (var j = 0; j < cols.length; j++) o[cols[j]] = cellValue(rows[i][j]);
      out.push(o);
    }
    return out;
  }

  function exec(stmts, options) {
    var cfg = config();
    if (!cfg.configured) {
      return Promise.reject(new Error('서버가 설정되지 않았습니다'));
    }

    var requests = [];
    for (var i = 0; i < stmts.length; i++) {
      var s = stmts[i];
      requests.push({ type: 'execute', stmt: { sql: s.sql, args: (s.args || []).map(arg) } });
    }
    requests.push({ type: 'close' });

    var opts = {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + cfg.token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ requests: requests })
    };

    /* keepalive: 창/탭이 닫히는 중에도 요청이 살아남도록 합니다. */
    if (options && options.keepalive) {
      opts.keepalive = true;
    }

    var timer = null;
    if (!opts.keepalive && typeof global.AbortController === 'function') {
      var ac = new global.AbortController();
      opts.signal = ac.signal;
      timer = setTimeout(function () { try { ac.abort(); } catch (e) { } }, TIMEOUT_MS);
    }

    return global.fetch(cfg.url, opts).then(function (res) {
      if (timer) clearTimeout(timer);
      return res.text().then(function (txt) {
        var data = null;
        try { data = JSON.parse(txt); } catch (e) { }
        if (!data) throw new Error('서버 응답을 읽을 수 없습니다 (HTTP ' + res.status + ')');
        var results = data.results || [];
        var out = [];
        for (var k = 0; k < results.length; k++) {
          var it = results[k];
          if (it.type === 'error') {
            throw new Error((it.error && it.error.message) || '쿼리 오류');
          }
          if (it.type === 'ok' && it.response && it.response.type === 'execute') {
            out.push(it.response.result);
          }
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return out;
      });
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw new Error('서버에 연결하지 못했습니다' + (err && err.message ? ' (' + err.message + ')' : ''));
    });
  }

  /* ---------------------------------------------------------------- 스키마 */
  var PLAYERS_DDL =
    'CREATE TABLE IF NOT EXISTS players (' +
    'id TEXT PRIMARY KEY, name TEXT, class_code TEXT, class_name TEXT, ' +
    'unit TEXT, unit_name TEXT, level INTEGER DEFAULT 1, gold INTEGER DEFAULT 0, admin_revision INTEGER DEFAULT 0, reload_revision INTEGER DEFAULT 0, kicked INTEGER DEFAULT 0, survival_time INTEGER DEFAULT 0, ' +
    'kills INTEGER DEFAULT 0, score INTEGER DEFAULT 0, questions_solved INTEGER DEFAULT 0, ' +
    'first_try_correct INTEGER DEFAULT 0, total_correct INTEGER DEFAULT 0, unit_stats TEXT DEFAULT \'{}\', ' +
    'last_heartbeat INTEGER DEFAULT 0, status TEXT DEFAULT \'playing\', ' +
    'best_score INTEGER DEFAULT 0, best_time INTEGER DEFAULT 0, best_level INTEGER DEFAULT 0, ' +
    'best_kills INTEGER DEFAULT 0, runs INTEGER DEFAULT 0, first_seen INTEGER DEFAULT 0)';

  var EVENTS_DDL =
    'CREATE TABLE IF NOT EXISTS events (' +
    'id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, class_code TEXT, player_id TEXT, ' +
    'event_type TEXT, details TEXT, created_at INTEGER)';

  var QUIZ_DDL =
    'CREATE TABLE IF NOT EXISTS quiz_logs (' +
    'id INTEGER PRIMARY KEY AUTOINCREMENT, player_id TEXT, name TEXT, class_code TEXT, unit TEXT, ' +
    'question TEXT, chosen_answer TEXT, correct_answer TEXT, is_first_try INTEGER, created_at INTEGER)';

  /* 기존에 만들어진 players 테이블이 있으면 빠진 열만 덧붙입니다. */
  var ADD_COLUMNS = [
    ['class_name', 'TEXT'], ['unit_name', 'TEXT'], ['kills', 'INTEGER DEFAULT 0'],
    ['score', 'INTEGER DEFAULT 0'], ['status', 'TEXT DEFAULT \'playing\''],
    ['best_score', 'INTEGER DEFAULT 0'], ['best_time', 'INTEGER DEFAULT 0'],
    ['best_level', 'INTEGER DEFAULT 0'], ['best_kills', 'INTEGER DEFAULT 0'],
    ['runs', 'INTEGER DEFAULT 0'], ['first_seen', 'INTEGER DEFAULT 0'],
    ['gold', 'INTEGER DEFAULT 0'], ['admin_revision', 'INTEGER DEFAULT 0'],
    ['reload_revision', 'INTEGER DEFAULT 0'],
    ['kicked', 'INTEGER DEFAULT 0']
  ];

  var EVENT_ADD_COLUMNS = [['player_id', 'TEXT']];
  var SERVER_WRITE_GUARDS = [
    {
      sql: 'CREATE TRIGGER IF NOT EXISTS block_kicked_player_updates ' +
        'BEFORE UPDATE ON players WHEN OLD.kicked=1 AND NEW.kicked=1 ' +
        'BEGIN SELECT RAISE(IGNORE); END'
    },
    {
      sql: 'CREATE TRIGGER IF NOT EXISTS block_kicked_quiz_logs ' +
        'BEFORE INSERT ON quiz_logs WHEN EXISTS (' +
        'SELECT 1 FROM players WHERE id=NEW.player_id AND kicked=1) ' +
        'BEGIN SELECT RAISE(IGNORE); END'
    },
    {
      sql: 'CREATE TRIGGER IF NOT EXISTS block_unidentified_player_events_v2 ' +
        'BEFORE INSERT ON events WHEN ' +
        '(NEW.player_id IS NOT NULL AND EXISTS (' +
        'SELECT 1 FROM players WHERE id=NEW.player_id AND kicked=1)) OR ' +
        '(NEW.player_id IS NULL AND (NEW.name<>\'관리실\' OR ' +
        'NEW.event_type NOT IN (\'player_kick\',\'player_un_kick\',\'player_update\',\'player_refresh\',\'reset\'))) ' +
        'BEGIN SELECT RAISE(IGNORE); END'
    }
  ];

  var schemaPromise = null;

  function ensureSchema() {
    if (schemaPromise) return schemaPromise;
    schemaPromise = exec([
      { sql: PLAYERS_DDL },
      { sql: EVENTS_DDL },
      { sql: QUIZ_DDL },
      { sql: 'PRAGMA table_info(players)' },
      { sql: 'PRAGMA table_info(events)' }
    ]).then(function (results) {
      var info = rowsOf(results[3]);
      var eventInfo = rowsOf(results[4]);
      var have = {};
      for (var i = 0; i < info.length; i++) have[info[i].name] = true;
      var alters = [];
      for (var j = 0; j < ADD_COLUMNS.length; j++) {
        if (!have[ADD_COLUMNS[j][0]]) {
          alters.push({ sql: 'ALTER TABLE players ADD COLUMN ' + ADD_COLUMNS[j][0] + ' ' + ADD_COLUMNS[j][1] });
        }
      }
      var eventHave = {};
      for (var k = 0; k < eventInfo.length; k++) eventHave[eventInfo[k].name] = true;
      for (var m = 0; m < EVENT_ADD_COLUMNS.length; m++) {
        if (!eventHave[EVENT_ADD_COLUMNS[m][0]]) {
          alters.push({
            sql: 'ALTER TABLE events ADD COLUMN ' + EVENT_ADD_COLUMNS[m][0] + ' ' + EVENT_ADD_COLUMNS[m][1]
          });
        }
      }
      var migrate = alters.length ? exec(alters) : Promise.resolve();
      return migrate.then(function () {
        return exec(SERVER_WRITE_GUARDS).then(function () { return true; });
      }, function (err) {
        schemaPromise = null;
        throw err;
      }).then(null, function (err) {
        schemaPromise = null;
        throw err;
      });
    }, function (err) {
      schemaPromise = null;
      throw err;
    });
    return schemaPromise;
  }

  /* ---------------------------------------------------------------- 쓰기 */
  var UPSERT_SQL =
    'INSERT INTO players (id, name, class_code, class_name, unit, unit_name, level, gold, admin_revision, survival_time, ' +
    'kills, score, questions_solved, first_try_correct, total_correct, unit_stats, last_heartbeat, status, ' +
    'best_score, best_time, best_level, best_kills, runs, first_seen) ' +
    'VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ' +
    'ON CONFLICT(id) DO UPDATE SET ' +
    'name=excluded.name, class_code=excluded.class_code, class_name=excluded.class_name, ' +
    'unit=excluded.unit, unit_name=excluded.unit_name, ' +
    'level=CASE WHEN excluded.admin_revision=players.admin_revision THEN excluded.level ELSE players.level END, ' +
    'gold=CASE WHEN excluded.admin_revision=players.admin_revision THEN excluded.gold ELSE players.gold END, ' +
    'survival_time=excluded.survival_time, kills=excluded.kills, score=excluded.score, ' +
    'questions_solved=excluded.questions_solved, first_try_correct=excluded.first_try_correct, ' +
    'total_correct=excluded.total_correct, unit_stats=excluded.unit_stats, ' +
    'last_heartbeat=excluded.last_heartbeat, status=excluded.status, ' +
    'best_score=excluded.best_score, best_time=excluded.best_time, ' +
    'best_level=excluded.best_level, best_kills=excluded.best_kills, runs=excluded.runs ' +
    'WHERE COALESCE(players.kicked,0)=0';

  function playerArgs(rec) {
    var now = Date.now();
    return [
      rec.id || pid(),
      rec.name || '',
      rec.classCode || '',
      rec.className || '',
      rec.unit || 'all',
      rec.unitName || '',
      Math.round(rec.level || 1),
      Math.max(0, Math.floor(Number(rec.gold) || 0)),
      Math.max(0, Math.floor(Number(rec.adminRevision) || 0)),
      Math.round(rec.survivalTime || 0),
      Math.round(rec.kills || 0),
      Math.round(rec.score || 0),
      Math.round(rec.questionsSolved || 0),
      Math.round(rec.firstTryCorrect || 0),
      Math.round(rec.totalCorrect || 0),
      JSON.stringify(rec.unitStats || {}),
      rec.lastHeartbeat || now,
      rec.status || 'playing',
      Math.round(rec.bestScore || 0),
      Math.round(rec.bestTime || 0),
      Math.round(rec.bestLevel || 0),
      Math.round(rec.bestKills || 0),
      Math.round(rec.runs || 0),
      rec.firstSeen || now
    ];
  }

  function upsertPlayer(rec, options) {
    var args = playerArgs(rec);
    if (options && options.keepalive) {
      return exec([{ sql: UPSERT_SQL, args: args }], { keepalive: true });
    }
    return ensureSchema().then(function () {
      return exec([{ sql: UPSERT_SQL, args: args }]);
    });
  }

  /* 페이지가 닫힐 때 마지막 상태(보통 'ended')를 한 번 올립니다.
     스키마 확인 요청을 끼우지 않고 UPSERT 한 번만 keepalive로 보내,
     페이지가 사라지는 중에도 요청이 취소되지 않게 합니다. */
  function endPlayer(rec) {
    var cfg = config();
    if (!cfg.configured) return Promise.resolve(false);
    try {
      return exec([{ sql: UPSERT_SQL, args: playerArgs(rec) }], { keepalive: true })
        .then(function () { return true; }, function () { return false; });
    } catch (err) {
      return Promise.resolve(false);
    }
  }

  function getPlayerControl(id) {
    return ensureSchema().then(function () {
      return exec([{
        sql: 'SELECT level, gold, admin_revision, reload_revision, kicked FROM players WHERE id=?',
        args: [id || pid()]
      }]);
    }).then(function (results) {
      var rows = rowsOf(results[0]);
      if (!rows.length) return null;
      return {
        level: Number(rows[0].level) || 1,
        gold: Math.max(0, Number(rows[0].gold) || 0),
        adminRevision: Math.max(0, Number(rows[0].admin_revision) || 0),
        reloadRevision: Math.max(0, Number(rows[0].reload_revision) || 0),
        kicked: Number(rows[0].kicked) === 1
      };
    });
  }

  function updatePlayerStats(id, level, gold) {
    return ensureSchema().then(function () {
      return exec([
        {
          sql: 'UPDATE players SET level=?, gold=?, admin_revision=COALESCE(admin_revision,0)+1 WHERE id=?',
          args: [level, gold, id]
        },
        { sql: 'SELECT changes() AS changed' }
      ]);
    }).then(function (results) {
      var rows = rowsOf(results[1]);
      return !!(rows.length && Number(rows[0].changed));
    });
  }

  function updatePlayerKick(id, kicked) {
    return ensureSchema().then(function () {
      return exec([
        {
          sql: 'UPDATE players SET kicked=? WHERE id=?',
          args: [kicked ? 1 : 0, id]
        },
        { sql: 'SELECT changes() AS changed' }
      ]);
    }).then(function (results) {
      var rows = rowsOf(results[1]);
      return !!(rows.length && Number(rows[0].changed));
    });
  }

  function requestRefreshActive() {
    return ensureSchema().then(function () {
      return exec([
        {
          sql: 'UPDATE players SET reload_revision=COALESCE(reload_revision,0)+1 ' +
            'WHERE status=\'playing\' AND last_heartbeat>=? AND COALESCE(kicked,0)=0',
          args: [Date.now() - 20000]
        },
        { sql: 'SELECT changes() AS changed' }
      ]);
    }).then(function (results) {
      var rows = rowsOf(results[1]);
      return rows.length ? Number(rows[0].changed) || 0 : 0;
    });
  }

  function logQuiz(row) {
    return ensureSchema().then(function () {
      return exec([{
        sql: 'INSERT INTO quiz_logs (player_id, name, class_code, unit, question, chosen_answer, ' +
          'correct_answer, is_first_try, created_at) ' +
          'SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (' +
          'SELECT 1 FROM players WHERE id=? AND COALESCE(kicked,0)=0)',
        args: [
          row.playerId || pid(), row.name || '', row.classCode || '', row.unit || '',
          String(row.question || '').slice(0, 240),
          String(row.chosen || '').slice(0, 80),
          String(row.correct || '').slice(0, 80),
          row.firstTry ? 1 : 0,
          Date.now(),
          row.playerId || pid()
        ]
      }]);
    });
  }

  function logEvent(name, classCode, type, details, playerId) {
    return ensureSchema().then(function () {
      return exec([{
        sql: 'INSERT INTO events (name, class_code, event_type, details, created_at, player_id) ' +
          'SELECT ?,?,?,?,?,? WHERE ?=\'\' OR EXISTS (' +
          'SELECT 1 FROM players WHERE id=? AND COALESCE(kicked,0)=0)',
        args: [
          name || '', classCode || '', type || 'event',
          String(details || '').slice(0, 400), Date.now(), playerId || '',
          playerId || '', playerId || ''
        ]
      }]);
    });
  }

  /* ---------------------------------------------------------------- 읽기 */
  function fetchAll() {
    return ensureSchema().then(function () {
      return exec([
        { sql: 'SELECT * FROM players ORDER BY last_heartbeat DESC' },
        { sql: 'SELECT * FROM events ORDER BY id DESC LIMIT 24' },
        { sql: 'SELECT * FROM quiz_logs ORDER BY id DESC LIMIT 12' }
      ]);
    }).then(function (results) {
      return {
        players: rowsOf(results[0]).map(normalizePlayer),
        events: rowsOf(results[1]),
        quizLogs: rowsOf(results[2])
      };
    });
  }

  function normalizePlayer(row) {
    var stats = jsonParse(row.unit_stats, {});
    if (!stats || typeof stats !== 'object') stats = {};
    return {
      id: row.id,
      name: row.name || '',
      classCode: row.class_code || '',
      className: row.class_name || '',
      unit: row.unit || '',
      unitName: row.unit_name || '',
      level: Number(row.level) || 1,
      gold: Math.max(0, Number(row.gold) || 0),
      adminRevision: Math.max(0, Number(row.admin_revision) || 0),
      kicked: Number(row.kicked) === 1,
      survivalTime: Number(row.survival_time) || 0,
      kills: Number(row.kills) || 0,
      score: Number(row.score) || 0,
      questionsSolved: Number(row.questions_solved) || 0,
      firstTryCorrect: Number(row.first_try_correct) || 0,
      totalCorrect: Number(row.total_correct) || 0,
      unitStats: stats,
      lastHeartbeat: Number(row.last_heartbeat) || 0,
      status: row.status || 'menu',
      bestScore: Number(row.best_score) || 0,
      bestTime: Number(row.best_time) || 0,
      bestLevel: Number(row.best_level) || 0,
      bestKills: Number(row.best_kills) || 0,
      runs: Number(row.runs) || 0,
      firstSeen: Number(row.first_seen) || 0
    };
  }

  function clearAll() {
    return ensureSchema().then(function () {
      return exec([
        { sql: 'DELETE FROM players' },
        { sql: 'DELETE FROM events' },
        { sql: 'DELETE FROM quiz_logs' },
        { sql: 'DELETE FROM sqlite_sequence WHERE name IN (\'events\',\'quiz_logs\')' }
      ]);
    });
  }

  function test() {
    var t0 = Date.now();
    return exec([{ sql: 'SELECT 1 AS ok' }, { sql: 'SELECT COUNT(*) AS n FROM players' }])
      .then(function (results) {
        var n = rowsOf(results[1])[0];
        return { ms: Date.now() - t0, players: n ? Number(n.n) : 0 };
      });
  }

  /* ------------------------------------------------- 로컬 저장소 (오프라인 대체) */
  var bc = null;
  function channel() {
    if (bc !== null) return bc;
    try {
      bc = (typeof global.BroadcastChannel === 'function') ? new global.BroadcastChannel(BC_NAME) : false;
    } catch (e) { bc = false; }
    return bc;
  }

  function localAll() {
    var map = jsonParse(lsGet(LS.cache), {});
    var out = [];
    for (var k in map) if (Object.prototype.hasOwnProperty.call(map, k)) out.push(normalizePlayer(map[k]));
    out.sort(function (a, b) { return b.lastHeartbeat - a.lastHeartbeat; });
    return out;
  }

  function localPut(rec) {
    var map = jsonParse(lsGet(LS.cache), {});
    var id = rec.id || pid();
    var existing = map[id];
    var row = {
      id: id, name: rec.name || '', class_code: rec.classCode || '',
      class_name: rec.className || '', unit: rec.unit || 'all', unit_name: rec.unitName || '',
      level: rec.level || 1, survival_time: rec.survivalTime || 0, kills: rec.kills || 0,
      gold: Math.max(0, Math.floor(Number(rec.gold) || 0)),
      admin_revision: Math.max(0, Math.floor(Number(rec.adminRevision) || 0)),
      kicked: typeof rec.kicked === 'boolean' ? (rec.kicked ? 1 : 0) : (existing && Number(existing.kicked) === 1 ? 1 : 0),
      score: rec.score || 0, questions_solved: rec.questionsSolved || 0,
      first_try_correct: rec.firstTryCorrect || 0, total_correct: rec.totalCorrect || 0,
      unit_stats: JSON.stringify(rec.unitStats || {}),
      last_heartbeat: rec.lastHeartbeat || Date.now(), status: rec.status || 'playing',
      best_score: rec.bestScore || 0, best_time: rec.bestTime || 0,
      best_level: rec.bestLevel || 0, best_kills: rec.bestKills || 0,
      runs: rec.runs || 0, first_seen: rec.firstSeen || Date.now()
    };
    map[row.id] = row;
    lsSet(LS.cache, JSON.stringify(map));
    var ch = channel();
    if (ch) { try { ch.postMessage({ type: 'player', id: row.id, at: Date.now() }); } catch (e) { } }
  }

  function localClear() {
    lsDel(LS.cache);
    var ch = channel();
    if (ch) { try { ch.postMessage({ type: 'clear', at: Date.now() }); } catch (e) { } }
  }

  function onLocalChange(cb) {
    var ch = channel();
    if (ch) {
      ch.onmessage = function (ev) { cb(ev && ev.data ? ev.data : { type: 'player' }); };
    }
    if (global.addEventListener) {
      global.addEventListener('storage', function (ev) {
        if (ev && ev.key === LS.cache) cb({ type: 'storage' });
      });
    }
  }

  /* ---------------------------------------------------------------- 공개 */
  global.ArcanaSync = {
    config: config,
    setConfig: setConfig,
    setOff: setOff,
    resetConfig: resetConfig,
    pid: pid,
    ready: ensureSchema,
    test: test,
    upsertPlayer: upsertPlayer,
    endPlayer: endPlayer,
    getPlayerControl: getPlayerControl,
    updatePlayerStats: updatePlayerStats,
    updatePlayerKick: updatePlayerKick,
    requestRefreshActive: requestRefreshActive,
    logQuiz: logQuiz,
    logEvent: logEvent,
    fetchAll: fetchAll,
    clearAll: clearAll,
    localAll: localAll,
    localPut: localPut,
    localClear: localClear,
    onLocalChange: onLocalChange
  };
})(window);
