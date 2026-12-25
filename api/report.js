// Admin reporting endpoint (v4.5.0).
//
// The quiz POSTs a small progress summary here (nickname, attempts,
// correct, accuracy, best score, mastered counts, wrong count, pet,
// coins, app version, standalone flag). The latest state per device
// is stored in Upstash Redis; first-seen / last-seen times and the
// open count are decided here on the server, so client clocks and
// repeated opens cannot inflate them (opens count at most once per
// 5 minutes per device). No IP address and no per-question records
// are stored.
//
// Storage is configured purely through environment variables —
// nothing secret lives in this repo:
//   KV_REST_API_URL / KV_REST_API_TOKEN            (Vercel KV style)
//   UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN (Upstash style)
// Without them this returns 503 and the client silently plays on.
"use strict";

var OPEN_THROTTLE_MS = 5 * 60 * 1000;
var REPORT_MIN_INTERVAL_MS = 2000; /* v4.7.21 anti-spam rate limit per device */
function hkDateKey(ts) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hong_Kong",
      year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ts));
  } catch (e) { return new Date(ts).toISOString().slice(0, 10); }
}
var MAX_BODY_BYTES = 8192;

var _redis = require("./_redis");
var redisConfig = _redis.redisConfig;
var redisPipeline = _redis.redisPipeline;

function cleanStr(v, max) {
  if (typeof v !== "string") return null;
  var s = v.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return s.length <= max ? s : null;
}
function cleanNum(v, max) {
  if (v == null) return 0;
  var n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n < 0 || n > max) return null;
  return Math.floor(n);
}

/* Whitelist-rebuild the payload: unknown fields are dropped, every
   kept field is type- and range-checked. Returns null to reject. */
function validate(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  var deviceId = cleanStr(body.deviceId, 64);
  if (!deviceId || !/^[A-Za-z0-9_-]{8,64}$/.test(deviceId)) return null;
  var nickname = cleanStr(body.nickname == null ? "" : body.nickname, 24);
  if (nickname === null) return null;
  var event = body.event == null ? "activity" : body.event;
  if (event !== "open" && event !== "activity") return null;

  var attempts = cleanNum(body.attempts, 1000000);
  var correct = cleanNum(body.correct, 1000000);
  var bestScore = cleanNum(body.bestScore, 1000000);
  var wrong = cleanNum(body.wrong, 1023);
  var coins = cleanNum(body.coins, 100000000);
  var opensClient = cleanNum(body.opens, 1000000);
  if ([attempts, correct, bestScore, wrong, coins, opensClient].indexOf(null) >= 0) return null;
  if (correct > attempts) return null;

  var accuracy = null;
  if (body.accuracy != null) {
    var a = typeof body.accuracy === "number" ? body.accuracy : Number(body.accuracy);
    if (!Number.isFinite(a) || a < 0 || a > 100) return null;
    accuracy = Math.round(a * 10) / 10;
  }

  var m = (body.mastered && typeof body.mastered === "object" && !Array.isArray(body.mastered))
    ? body.mastered : {};
  var mastered = {
    total: cleanNum(m.total, 1023), bk: cleanNum(m.bk, 482), co: cleanNum(m.co, 541),
    totalProvisions: cleanNum(m.totalProvisions, 1023),
    bkTotal: cleanNum(m.bkTotal, 482), coTotal: cleanNum(m.coTotal, 541)
  };
  if (Object.keys(mastered).some(function (k) { return mastered[k] === null; })) return null;

  var p = (body.pet && typeof body.pet === "object" && !Array.isArray(body.pet)) ? body.pet : {};
  var pet = {
    id: cleanStr(p.id == null ? "" : p.id, 24),
    name: cleanStr(p.name == null ? "" : p.name, 40),
    level: cleanNum(p.level, 10000),
    stage: cleanNum(p.stage, 5),
    stageName: cleanStr(p.stageName == null ? "" : p.stageName, 40)
  };
  if (pet.id === null || pet.name === null || pet.level === null ||
      pet.stage === null || pet.stageName === null) return null;

  var appVersion = cleanStr(body.appVersion == null ? "" : body.appVersion, 16);
  if (appVersion === null) return null;
  if (appVersion && !/^\d+\.\d+\.\d+$/.test(appVersion)) return null; /* v5 anti-forge */
  if (accuracy != null && attempts > 0 && Math.abs(accuracy - Math.round(correct/attempts*1000)/10) > 1) return null;
  if (mastered.total > mastered.bk + mastered.co) return null;

  return {
    deviceId: deviceId, nickname: nickname, event: event,
    attempts: attempts, correct: correct, accuracy: accuracy,
    bestScore: bestScore, mastered: mastered, wrong: wrong,
    pet: pet, coins: coins, opensClient: opensClient,
    appVersion: appVersion, standalone: body.standalone === true
  };
}

function readBody(req) {
  return new Promise(function (resolve, reject) {
    if (req.body != null) {
      var raw = typeof req.body === "string" ? req.body
        : Buffer.isBuffer(req.body) ? req.body.toString("utf8")
        : JSON.stringify(req.body);
      if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) {
        var e1 = new Error("payload_too_large"); e1.status = 413; reject(e1); return;
      }
      resolve(raw); return;
    }
    var chunks = [], size = 0, done = false;
    req.on("data", function (chunk) {
      if (done) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        done = true;
        var e2 = new Error("payload_too_large"); e2.status = 413; reject(e2);
        if (req.destroy) req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", function () { if (!done) resolve(Buffer.concat(chunks).toString("utf8")); });
    req.on("error", function () {
      if (!done) { var e3 = new Error("read_error"); e3.status = 400; reject(e3); }
    });
  });
}

async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.status(405).json({ ok: false, error: "method_not_allowed" });
    return;
  }
  var cfg = redisConfig();
  if (!cfg) {
    res.status(503).json({ ok: false, error: "not_configured" });
    return;
  }
  var raw;
  try {
    raw = await readBody(req);
  } catch (e) {
    res.status(e.status || 400).json({ ok: false, error: e.message || "bad_request" });
    return;
  }
  var parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    res.status(400).json({ ok: false, error: "invalid_json" });
    return;
  }
  var data = validate(parsed);
  if (!data) {
    res.status(400).json({ ok: false, error: "invalid_payload" });
    return;
  }

  var now = Date.now();
  var key = "boq:player:" + data.deviceId;
  try {
    var got = await redisPipeline(cfg, [["HMGET", key, "firstSeen", "opens", "lastOpenAt", "lastReportAt"]]);
    var existing = got[0] || [];
    var lastReportAt = existing[3] ? Number(existing[3]) || 0 : 0;
    if (lastReportAt && now - lastReportAt < REPORT_MIN_INTERVAL_MS) {
      res.setHeader("Retry-After", "2");
      res.status(429).json({ ok: false, error: "rate_limited" });
      return;
    }
    var firstSeen = existing[0] ? Number(existing[0]) || now : now;
    var opens = existing[1] ? Number(existing[1]) || 0 : 0;
    var lastOpenAt = existing[2] ? Number(existing[2]) || 0 : 0;
    if (data.event === "open" && now - lastOpenAt >= OPEN_THROTTLE_MS) {
      opens += 1;
      lastOpenAt = now;
    }
    var record = Object.assign({}, data, { firstSeen: firstSeen, lastSeen: now, opens: opens });
    delete record.event;
    await redisPipeline(cfg, [
      ["HSET", key,
        "data", JSON.stringify(record),
        "firstSeen", String(firstSeen),
        "lastSeen", String(now),
        "opens", String(opens),
        "lastOpenAt", String(lastOpenAt),
        "lastReportAt", String(now)],
      ["SADD", "boq:players", data.deviceId],
      ["SADD", "boq:active:" + hkDateKey(now), data.deviceId],
      ["EXPIRE", "boq:active:" + hkDateKey(now), "2592000"]
    ]);
    res.status(200).json({ ok: true, opens: opens, firstSeen: firstSeen, lastSeen: now });
  } catch (e) {
    res.status(502).json({ ok: false, error: "storage_error" });
  }
}

module.exports = handler;
module.exports.config = { api: { bodyParser: false } };
module.exports.validate = validate;
module.exports.redisConfig = redisConfig;
