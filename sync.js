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

  var RANKINGS_DDL =
    'CREATE TABLE IF NOT EXISTS rankings (' +
    'player_id TEXT PRIMARY KEY, name TEXT, class_code TEXT, ' +
    'best_score INTEGER DEFAULT 0, best_time INTEGER DEFAULT 0, best_kills INTEGER DEFAULT 0, best_level INTEGER DEFAULT 0, ' +
    'questions_solved INTEGER DEFAULT 0, first_try_correct INTEGER DEFAULT 0, updated_at INTEGER DEFAULT 0)';

  var DUEL_ROOMS_DDL =
    'CREATE TABLE IF NOT EXISTS duel_rooms (' +
    'code TEXT PRIMARY KEY, mode TEXT, status TEXT, unit TEXT, seed INTEGER, duration INTEGER, ' +
    'host_id TEXT, host_name TEXT, host_class TEXT, host_hp INTEGER, host_max_hp INTEGER, host_score INTEGER, ' +
    'host_level INTEGER DEFAULT 1, host_kills INTEGER DEFAULT 0, ' +
    'host_correct INTEGER, host_wrong INTEGER, host_attack INTEGER, host_dmg INTEGER, host_leave INTEGER, host_last INTEGER, ' +
    'guest_id TEXT, guest_name TEXT, guest_class TEXT, guest_hp INTEGER, guest_max_hp INTEGER, guest_score INTEGER, ' +
    'guest_level INTEGER DEFAULT 1, guest_kills INTEGER DEFAULT 0, ' +
    'guest_correct INTEGER, guest_wrong INTEGER, guest_attack INTEGER, guest_dmg INTEGER, guest_leave INTEGER, guest_last INTEGER, ' +
    'winner TEXT, started_at INTEGER, finished_at INTEGER, created_at INTEGER, updated_at INTEGER)';

  /* 실제 게임 대전용으로 나중에 추가된 열 — 기존 테이블에는 ALTER로 붙입니다. */
  var DUEL_ADD_COLUMNS = [
    ['host_level', 'INTEGER DEFAULT 1'], ['host_kills', 'INTEGER DEFAULT 0'],
    ['guest_level', 'INTEGER DEFAULT 1'], ['guest_kills', 'INTEGER DEFAULT 0']
  ];

  var DUEL_RECORDS_DDL =
    'CREATE TABLE IF NOT EXISTS duel_records (' +
    'id INTEGER PRIMARY KEY AUTOINCREMENT, match_key TEXT UNIQUE, player_id TEXT, name TEXT, class_code TEXT, ' +
    'opponent_name TEXT, opponent_class TEXT, result TEXT, my_score INTEGER, opp_score INTEGER, ' +
    'my_correct INTEGER, my_total INTEGER, opp_correct INTEGER, opp_total INTEGER, created_at INTEGER)';

  /* Turso(SQLite) 서버 시계(ms). 기기 시계가 달라도 대결 시작/종료 시각이 맞도록 서버 시각을 씁니다. */
  var SERVER_MS = "CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)";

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
      { sql: 'PRAGMA table_info(events)' },
      { sql: RANKINGS_DDL },
      { sql: DUEL_ROOMS_DDL },
      { sql: DUEL_RECORDS_DDL },
      { sql: 'PRAGMA table_info(duel_rooms)' }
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
      var duelInfo = rowsOf(results[8]);
      var duelHave = {};
      for (var dd = 0; dd < duelInfo.length; dd++) duelHave[duelInfo[dd].name] = true;
      for (var dn = 0; dn < DUEL_ADD_COLUMNS.length; dn++) {
        if (duelInfo.length && !duelHave[DUEL_ADD_COLUMNS[dn][0]]) {
          alters.push({
            sql: 'ALTER TABLE duel_rooms ADD COLUMN ' + DUEL_ADD_COLUMNS[dn][0] + ' ' + DUEL_ADD_COLUMNS[dn][1]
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
        { sql: 'DELETE FROM rankings' },
        { sql: 'DELETE FROM duel_records' },
        { sql: 'DELETE FROM duel_rooms' },
        { sql: 'DELETE FROM sqlite_sequence WHERE name IN (\'events\',\'quiz_logs\',\'duel_records\')' }
      ]);
    });
  }

  /* ======================================================================
     실시간 랭킹 (rankings)
     ====================================================================== */
  var RANKING_UPSERT_SQL =
    'INSERT INTO rankings (player_id, name, class_code, best_score, best_time, best_kills, best_level, ' +
    'questions_solved, first_try_correct, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?) ' +
    'ON CONFLICT(player_id) DO UPDATE SET ' +
    'name=excluded.name, class_code=excluded.class_code, ' +
    'best_score=MAX(COALESCE(rankings.best_score,0), COALESCE(excluded.best_score,0)), ' +
    'best_time=MAX(COALESCE(rankings.best_time,0), COALESCE(excluded.best_time,0)), ' +
    'best_kills=MAX(COALESCE(rankings.best_kills,0), COALESCE(excluded.best_kills,0)), ' +
    'best_level=MAX(COALESCE(rankings.best_level,0), COALESCE(excluded.best_level,0)), ' +
    'questions_solved=COALESCE(excluded.questions_solved,0), ' +
    'first_try_correct=COALESCE(excluded.first_try_correct,0), ' +
    'updated_at=COALESCE(excluded.updated_at,0)';

  function submitRanking(rec) {
    rec = rec || {};
    var args = [
      rec.playerId || pid(), rec.name || '', rec.classCode || '',
      Math.max(0, Math.round(Number(rec.bestScore) || 0)),
      Math.max(0, Math.round(Number(rec.bestTime) || 0)),
      Math.max(0, Math.round(Number(rec.bestKills) || 0)),
      Math.max(0, Math.round(Number(rec.bestLevel) || 0)),
      Math.max(0, Math.round(Number(rec.questionsSolved) || 0)),
      Math.max(0, Math.round(Number(rec.firstTryCorrect) || 0)),
      Date.now()
    ];
    return ensureSchema().then(function () {
      return exec([{ sql: RANKING_UPSERT_SQL, args: args }]);
    }).then(function () { return true; });
  }

  function normalizeRanking(row) {
    return {
      playerId: row.player_id || '',
      name: row.name || '',
      classCode: row.class_code || '',
      bestScore: Number(row.best_score) || 0,
      bestTime: Number(row.best_time) || 0,
      bestKills: Number(row.best_kills) || 0,
      bestLevel: Number(row.best_level) || 0,
      questionsSolved: Number(row.questions_solved) || 0,
      firstTryCorrect: Number(row.first_try_correct) || 0,
      updatedAt: Number(row.updated_at) || 0
    };
  }

  function fetchRankings(classCode) {
    return ensureSchema().then(function () {
      var sql = 'SELECT * FROM rankings';
      var args = [];
      if (classCode) { sql += ' WHERE class_code=?'; args.push(classCode); }
      sql += ' ORDER BY best_score DESC, best_time DESC LIMIT 200';
      return exec([{ sql: sql, args: args }]);
    }).then(function (results) {
      return rowsOf(results[0]).map(normalizeRanking);
    });
  }

  /* ======================================================================
     1:1 대결 (duel_rooms / duel_records)
     ====================================================================== */
  var DUEL_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  function randomDuelCode(len) {
    var s = '';
    for (var i = 0; i < (len || 6); i++) s += DUEL_CODE_CHARS[Math.floor(Math.random() * DUEL_CODE_CHARS.length)];
    return s;
  }

  function duelNorm(row) {
    if (!row) return null;
    return {
      code: row.code || '',
      mode: row.mode || 'quick',
      status: row.status || 'waiting',
      unit: row.unit || 'all',
      seed: Number(row.seed) || 0,
      duration: Number(row.duration) || 90,
      host: {
        id: row.host_id || '', name: row.host_name || '', classCode: row.host_class || '',
        hp: Number(row.host_hp) || 0, maxHp: Number(row.host_max_hp) || 100,
        score: Number(row.host_score) || 0, level: Number(row.host_level) || 1, kills: Number(row.host_kills) || 0,
        correct: Number(row.host_correct) || 0,
        wrong: Number(row.host_wrong) || 0, attack: Number(row.host_attack) || 0,
        dmg: Number(row.host_dmg) || 0,
        leave: Number(row.host_leave) === 1, last: Number(row.host_last) || 0
      },
      guest: row.guest_id ? {
        id: row.guest_id || '', name: row.guest_name || '', classCode: row.guest_class || '',
        hp: Number(row.guest_hp) || 0, maxHp: Number(row.guest_max_hp) || 100,
        score: Number(row.guest_score) || 0, level: Number(row.guest_level) || 1, kills: Number(row.guest_kills) || 0,
        correct: Number(row.guest_correct) || 0,
        wrong: Number(row.guest_wrong) || 0, attack: Number(row.guest_attack) || 0,
        dmg: Number(row.guest_dmg) || 0,
        leave: Number(row.guest_leave) === 1, last: Number(row.guest_last) || 0
      } : null,
      winner: row.winner || '',
      startedAt: Number(row.started_at) || 0,
      finishedAt: Number(row.finished_at) || 0,
      createdAt: Number(row.created_at) || 0,
      updatedAt: Number(row.updated_at) || 0
    };
  }

  function serverTimeOf(result) {
    var rows = rowsOf(result);
    return rows.length ? Number(rows[0].now) || 0 : Date.now();
  }

  function duelGet(code) {
    return ensureSchema().then(function () {
      return exec([
        { sql: 'SELECT * FROM duel_rooms WHERE code=?', args: [code] },
        { sql: 'SELECT ' + SERVER_MS + ' AS now' }
      ]);
    }).then(function (results) {
      return { room: duelNorm(rowsOf(results[0])[0]), now: serverTimeOf(results[1]) };
    });
  }

  function duelCreateCode(me, code, opts) {
    opts = opts || {};
    code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    if (code.length < 4) return Promise.reject(new Error('방 코드는 4~8자로 입력하세요'));
    var roomMode = opts.mode === 'coop' ? 'coop' : 'code';
    return ensureSchema().then(function () {
      return exec([
        {
          sql: 'INSERT OR IGNORE INTO duel_rooms (code, mode, status, unit, seed, duration, ' +
            'host_id, host_name, host_class, host_hp, host_max_hp, host_score, host_correct, host_wrong, host_attack, host_leave, host_last, ' +
            'created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,100,100,0,0,0,0,0,' + SERVER_MS + ',' + SERVER_MS + ',' + SERVER_MS + ')',
          args: [code, roomMode, 'waiting', opts.unit || 'all', Math.floor(Math.random() * 2147483646) + 1,
            Math.max(30, Math.min(300, Math.round(opts.duration || 90))),
            me.id || pid(), me.name || '', me.classCode || '']
        },
        { sql: 'SELECT changes() AS changed' },
        { sql: 'SELECT * FROM duel_rooms WHERE code=?', args: [code] },
        { sql: 'SELECT ' + SERVER_MS + ' AS now' }
      ]);
    }).then(function (results) {
      var changed = Number((rowsOf(results[1])[0] || {}).changed) || 0;
      var room = duelNorm(rowsOf(results[2])[0]);
      return { ok: changed === 1, role: 'host', reason: changed === 1 ? '' : 'exists', room: room, now: serverTimeOf(results[3]) };
    });
  }

  function duelJoinCode(me, code) {
    code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return ensureSchema().then(function () {
      return exec([
        {
          sql: 'UPDATE duel_rooms SET guest_id=?, guest_name=?, guest_class=?, guest_hp=100, guest_max_hp=100, ' +
            'guest_score=0, guest_level=1, guest_kills=0, guest_correct=0, guest_wrong=0, guest_attack=0, guest_leave=0, guest_last=' + SERVER_MS + ', ' +
            'status=\'playing\', started_at=' + SERVER_MS + '+3500, updated_at=' + SERVER_MS + ' ' +
            'WHERE code=? AND status=\'waiting\' AND (guest_id IS NULL OR guest_id=\'\') AND host_id<>?',
          args: [me.id || pid(), me.name || '', me.classCode || '', code, me.id || pid()]
        },
        { sql: 'SELECT changes() AS changed' },
        { sql: 'SELECT * FROM duel_rooms WHERE code=?', args: [code] },
        { sql: 'SELECT ' + SERVER_MS + ' AS now' }
      ]);
    }).then(function (results) {
      var changed = Number((rowsOf(results[1])[0] || {}).changed) || 0;
      var room = duelNorm(rowsOf(results[2])[0]);
      var reason = '';
      if (changed !== 1) {
        if (!room) reason = 'notfound';
        else if (room.host.id === (me.id || pid())) reason = 'self';
        else if (room.status !== 'waiting' || room.guest) reason = 'full';
        else reason = 'unavailable';
      }
      return { ok: changed === 1, role: 'guest', reason: reason, room: room, now: serverTimeOf(results[3]) };
    });
  }

  function duelQuickMatch(me, opts) {
    opts = opts || {};
    var myId = me.id || pid();
    var unit = opts.unit || 'all';
    var duration = Math.max(30, Math.min(300, Math.round(opts.duration || 90)));
    var classOnly = opts.scope === 'class' && !!me.classCode;
    var queueMode = opts.mode === 'coop' ? 'coop' : 'quick';

    function createQuickRoom(tries) {
      var code = 'Q' + randomDuelCode(5);
      return exec([
        {
          sql: 'INSERT OR IGNORE INTO duel_rooms (code, mode, status, unit, seed, duration, ' +
            'host_id, host_name, host_class, host_hp, host_max_hp, host_score, host_correct, host_wrong, host_attack, host_leave, host_last, ' +
            'created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,100,100,0,0,0,0,0,' + SERVER_MS + ',' + SERVER_MS + ',' + SERVER_MS + ')',
          args: [code, queueMode, 'waiting', unit, Math.floor(Math.random() * 2147483646) + 1, duration,
            myId, me.name || '', me.classCode || '']
        },
        { sql: 'SELECT changes() AS changed' },
        { sql: 'SELECT * FROM duel_rooms WHERE code=?', args: [code] },
        { sql: 'SELECT ' + SERVER_MS + ' AS now' }
      ]).then(function (results) {
        var changed = Number((rowsOf(results[1])[0] || {}).changed) || 0;
        if (changed !== 1 && (tries || 0) < 3) return createQuickRoom((tries || 0) + 1);
        return { ok: true, role: 'host', room: duelNorm(rowsOf(results[2])[0]), now: serverTimeOf(results[3]) };
      });
    }

    function tryClaim(codes, idx) {
      if (idx >= codes.length) return Promise.resolve(null);
      var code = codes[idx];
      return exec([
        {
          sql: 'UPDATE duel_rooms SET guest_id=?, guest_name=?, guest_class=?, guest_hp=100, guest_max_hp=100, ' +
            'guest_score=0, guest_level=1, guest_kills=0, guest_correct=0, guest_wrong=0, guest_attack=0, guest_leave=0, guest_last=' + SERVER_MS + ', ' +
            'status=\'playing\', started_at=' + SERVER_MS + '+3500, updated_at=' + SERVER_MS + ' ' +
            'WHERE code=? AND status=\'waiting\' AND (guest_id IS NULL OR guest_id=\'\') AND host_id<>?',
          args: [myId, me.name || '', me.classCode || '', code, myId]
        },
        { sql: 'SELECT changes() AS changed' },
        { sql: 'SELECT * FROM duel_rooms WHERE code=?', args: [code] },
        { sql: 'SELECT ' + SERVER_MS + ' AS now' }
      ]).then(function (results) {
        var changed = Number((rowsOf(results[1])[0] || {}).changed) || 0;
        if (changed === 1) {
          return { ok: true, role: 'guest', room: duelNorm(rowsOf(results[2])[0]), now: serverTimeOf(results[3]) };
        }
        return tryClaim(codes, idx + 1);
      });
    }

    function search(attempt) {
      var where = 'status=\'waiting\' AND (guest_id IS NULL OR guest_id=\'\') AND host_id<>? AND ' +
        'updated_at>=' + SERVER_MS + '-15000 AND mode=? AND unit=?';
      var args = [myId, queueMode, unit];
      if (classOnly) { where += ' AND host_class=?'; args.push(me.classCode); }
      return exec([
        { sql: 'SELECT code FROM duel_rooms WHERE ' + where + ' ORDER BY created_at ASC LIMIT 4', args: args }
      ]).then(function (results) {
        var codes = rowsOf(results[0]).map(function (r) { return r.code; });
        return tryClaim(codes, 0).then(function (claimed) {
          if (claimed) return claimed;
          if (attempt < 1) return search(attempt + 1);
          return createQuickRoom(0);
        });
      });
    }

    return ensureSchema().then(function () { return search(0); });
  }

  /* 대기 중인 방의 생존 신호(updated_at)를 갱신합니다. */
  function duelTouch(code, role, meId) {
    var col = role === 'host' ? 'host' : 'guest';
    return ensureSchema().then(function () {
      return exec([
        {
          sql: 'UPDATE duel_rooms SET ' + col + '_last=' + SERVER_MS + ', updated_at=' + SERVER_MS + ' ' +
            'WHERE code=? AND ' + col + '_id=? AND status IN (\'waiting\',\'playing\')',
          args: [code, meId || pid()]
        },
        { sql: 'SELECT * FROM duel_rooms WHERE code=?', args: [code] },
        { sql: 'SELECT ' + SERVER_MS + ' AS now' }
      ]);
    }).then(function (results) {
      return { room: duelNorm(rowsOf(results[1])[0]), now: serverTimeOf(results[2]) };
    });
  }

  /* 내 상태(체력·점수·정답 수·누적 공격 횟수·나가기)를 올립니다. */
  function duelUpdate(code, role, meId, st) {
    st = st || {};
    var col = role === 'host' ? 'host' : 'guest';
    var extra = '';
    if (typeof st.dmg !== 'undefined') {
      extra = ', ' + col + '_dmg=' + Math.max(0, Math.round(Number(st.dmg) || 0));
    }
    return ensureSchema().then(function () {
      return exec([
        {
          sql: 'UPDATE duel_rooms SET ' + col + '_hp=?, ' + col + '_max_hp=?, ' + col + '_score=?, ' +
            col + '_level=?, ' + col + '_kills=?, ' + col + '_correct=?, ' +
            col + '_wrong=?, ' + col + '_attack=?, ' + col + '_leave=?, ' + col + '_last=' + SERVER_MS + extra + ', ' +
            'updated_at=' + SERVER_MS + ' WHERE code=? AND ' + col + '_id=? AND status=\'playing\'',
          args: [Math.max(0, Math.round(Number(st.hp) || 0)),
            Math.max(1, Math.round(Number(st.maxHp) || 100)),
            Math.max(0, Math.round(Number(st.score) || 0)),
            Math.max(1, Math.round(Number(st.level) || 1)),
            Math.max(0, Math.round(Number(st.kills) || 0)),
            Math.max(0, Math.round(Number(st.correct) || 0)), Math.max(0, Math.round(Number(st.wrong) || 0)),
            Math.max(0, Math.round(Number(st.attack) || 0)), st.leave ? 1 : 0, code, meId || pid()]
        },
        { sql: 'SELECT changes() AS changed' },
        { sql: 'SELECT * FROM duel_rooms WHERE code=?', args: [code] },
        { sql: 'SELECT ' + SERVER_MS + ' AS now' }
      ]);
    }).then(function (results) {
      return {
        changed: Number((rowsOf(results[1])[0] || {}).changed) || 0,
        room: duelNorm(rowsOf(results[2])[0]), now: serverTimeOf(results[3])
      };
    });
  }

  function duelFinish(code, winnerId) {
    return ensureSchema().then(function () {
      return exec([
        {
          sql: 'UPDATE duel_rooms SET status=\'finished\', winner=?, finished_at=' + SERVER_MS + ', updated_at=' + SERVER_MS + ' ' +
            'WHERE code=? AND status=\'playing\'',
          args: [winnerId || '', code]
        },
        { sql: 'SELECT changes() AS changed' },
        { sql: 'SELECT * FROM duel_rooms WHERE code=?', args: [code] },
        { sql: 'SELECT ' + SERVER_MS + ' AS now' }
      ]);
    }).then(function (results) {
      return {
        changed: Number((rowsOf(results[1])[0] || {}).changed) || 0,
        room: duelNorm(rowsOf(results[2])[0]), now: serverTimeOf(results[3])
      };
    });
  }

  function duelLeave(code, role, meId) {
    var col = role === 'host' ? 'host' : 'guest';
    return ensureSchema().then(function () {
      return exec([
        {
          sql: 'UPDATE duel_rooms SET ' +
            'status=CASE WHEN status=\'waiting\' THEN \'closed\' ELSE status END, ' +
            col + '_leave=CASE WHEN status=\'playing\' THEN 1 ELSE ' + col + '_leave END, ' +
            'updated_at=' + SERVER_MS + ' WHERE code=? AND ' + col + '_id=?',
          args: [code, meId || pid()]
        },
        { sql: 'SELECT * FROM duel_rooms WHERE code=?', args: [code] },
        { sql: 'SELECT ' + SERVER_MS + ' AS now' }
      ]);
    }).then(function (results) {
      return { room: duelNorm(rowsOf(results[1])[0]), now: serverTimeOf(results[2]) };
    });
  }

  function duelRecord(rec) {
    rec = rec || {};
    return ensureSchema().then(function () {
      return exec([{
        sql: 'INSERT OR IGNORE INTO duel_records (match_key, player_id, name, class_code, opponent_name, opponent_class, ' +
          'result, my_score, opp_score, my_correct, my_total, opp_correct, opp_total, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        args: [
          rec.matchKey || '', rec.playerId || pid(), rec.name || '', rec.classCode || '',
          rec.opponentName || '', rec.opponentClass || '', rec.result || 'draw',
          Math.round(Number(rec.myScore) || 0), Math.round(Number(rec.oppScore) || 0),
          Math.round(Number(rec.myCorrect) || 0), Math.round(Number(rec.myTotal) || 0),
          Math.round(Number(rec.oppCorrect) || 0), Math.round(Number(rec.oppTotal) || 0),
          rec.createdAt || Date.now()
        ]
      }]);
    }).then(function () { return true; });
  }

  function fetchDuelStats(playerId) {
    return ensureSchema().then(function () {
      return exec([{
        sql: 'SELECT result, COUNT(*) AS n FROM duel_records WHERE player_id=? GROUP BY result',
        args: [playerId || pid()]
      }]);
    }).then(function (results) {
      var out = { wins: 0, losses: 0, draws: 0, matches: 0 };
      var rows = rowsOf(results[0]);
      for (var i = 0; i < rows.length; i++) {
        var n = Number(rows[i].n) || 0;
        out.matches += n;
        if (rows[i].result === 'win') out.wins = n;
        else if (rows[i].result === 'loss') out.losses = n;
        else out.draws += n;
      }
      return out;
    });
  }

  function fetchDuelLeaderboard(classCode) {
    return ensureSchema().then(function () {
      var where = classCode ? ' WHERE class_code=?' : '';
      return exec([{
        sql: 'SELECT player_id, MAX(name) AS name, MAX(class_code) AS class_code, COUNT(*) AS matches, ' +
          'SUM(CASE WHEN result=\'win\' THEN 1 ELSE 0 END) AS wins, ' +
          'SUM(CASE WHEN result=\'draw\' THEN 1 ELSE 0 END) AS draws ' +
          'FROM duel_records' + where + ' GROUP BY player_id ORDER BY wins DESC, matches ASC LIMIT 20',
        args: classCode ? [classCode] : []
      }]);
    }).then(function (results) {
      return rowsOf(results[0]).map(function (r) {
        return {
          playerId: r.player_id || '', name: r.name || '', classCode: r.class_code || '',
          matches: Number(r.matches) || 0, wins: Number(r.wins) || 0, draws: Number(r.draws) || 0,
          losses: (Number(r.matches) || 0) - (Number(r.wins) || 0) - (Number(r.draws) || 0)
        };
      });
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
    submitRanking: submitRanking,
    fetchRankings: fetchRankings,
    duelGet: duelGet,
    duelCreateCode: duelCreateCode,
    duelJoinCode: duelJoinCode,
    duelQuickMatch: duelQuickMatch,
    duelTouch: duelTouch,
    duelUpdate: duelUpdate,
    duelFinish: duelFinish,
    duelLeave: duelLeave,
    duelRecord: duelRecord,
    fetchDuelStats: fetchDuelStats,
    fetchDuelLeaderboard: fetchDuelLeaderboard,
    localAll: localAll,
    localPut: localPut,
    localClear: localClear,
    onLocalChange: onLocalChange
  };
})(window);
