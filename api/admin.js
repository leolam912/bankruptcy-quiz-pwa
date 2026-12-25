// Admin list endpoint (v4.5.0).
//
// GET with header  x-admin-password: <ADMIN_PASSWORD env var>
// returns every reporting participant's latest state (written by
// api/report.js into Upstash Redis). The password is only ever read
// from the environment — never from this repo — and compared in
// constant time. Wrong password: 401 and no data. Missing
// ADMIN_PASSWORD or Redis env: 503 and no data.
"use strict";

var crypto = require("crypto");

var MAX_PLAYERS = 2000;

var _redis = require("./_redis");
var redisConfig = _redis.redisConfig;
var redisPipeline = _redis.redisPipeline;

/* Constant-time compare via fixed-length digests, so neither the
   password length nor a matching prefix leaks through timing. */
function passwordOk(given, expected) {
  if (typeof given !== "string" || !given || !expected) return false;
  var a = crypto.createHash("sha256").update(given, "utf8").digest();
  var b = crypto.createHash("sha256").update(String(expected), "utf8").digest();
  return crypto.timingSafeEqual(a, b);
}

function hkDateKey(ts) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hong_Kong",
      year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ts));
  } catch (e) { return new Date(ts).toISOString().slice(0, 10); }
}
function readJsonBody(req) {
  return new Promise(function (resolve) {
    if (req.body != null) {
      try { resolve(typeof req.body === "string" ? JSON.parse(req.body) : req.body); }
      catch (e) { resolve(null); }
      return;
    }
    var chunks = [], size = 0;
    req.on("data", function (c) { size += c.length; if (size <= 4096) chunks.push(c); });
    req.on("end", function () {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
      catch (e) { resolve(null); }
    });
    req.on("error", function () { resolve(null); });
  });
}

async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET" && req.method !== "DELETE") {
    res.status(405).json({ ok: false, error: "method_not_allowed" });
    return;
  }
  var expected = process.env.ADMIN_PASSWORD || "";
  if (!expected) {
    res.status(503).json({ ok: false, error: "not_configured" });
    return;
  }
  var given = req.headers ? req.headers["x-admin-password"] : "";
  /* v5: login rate limit — hashed-IP counter in Redis, 10 fails / 15 min.
     Only the hash is stored, never the raw IP. */
  var cfgEarly = redisConfig();
  var ipHash = crypto.createHash("sha256").update(String((req.headers&&req.headers["x-forwarded-for"])||req.socket&&req.socket.remoteAddress||"unknown")).digest("hex").slice(0,24);
  if (cfgEarly && !passwordOk(given, expected)) {
    try {
      var att = await redisPipeline(cfgEarly, [["INCR","boq:loginfail:"+ipHash],["EXPIRE","boq:loginfail:"+ipHash,"900"]]);
      if (Number(att[0]) > 10) { res.setHeader("Retry-After","900"); res.status(429).json({ok:false,error:"rate_limited"}); return; }
    } catch(e) {}
  }
  if (!passwordOk(given, expected)) {
    res.status(401).json({ ok: false, error: "unauthorized" });
    return;
  }
  var cfg = redisConfig();
  if (!cfg) {
    res.status(503).json({ ok: false, error: "not_configured" });
    return;
  }
  /* v4.7.21: delete one player record (password-gated above). */
  if (req.method === "DELETE") {
    var body = await readJsonBody(req);
    var deviceId = body && typeof body.deviceId === "string" ? body.deviceId : "";
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(deviceId)) {
      res.status(400).json({ ok: false, error: "invalid_device" });
      return;
    }
    try {
      await redisPipeline(cfg, [
        ["DEL", "boq:player:" + deviceId],
        ["SREM", "boq:players", deviceId]
      ]);
      res.status(200).json({ ok: true, deleted: deviceId });
    } catch (e) {
      res.status(502).json({ ok: false, error: "storage_error" });
    }
    return;
  }
  try {
    var idsRes = await redisPipeline(cfg, [["SMEMBERS", "boq:players"]]);
    var ids = (idsRes[0] || []).slice(0, MAX_PLAYERS);
    var players = [];
    if (ids.length) {
      var rows = await redisPipeline(cfg, ids.map(function (id) {
        return ["HGET", "boq:player:" + id, "data"];
      }));
      rows.forEach(function (raw) {
        if (!raw) return;
        try {
          var p = JSON.parse(raw);
          if (p && typeof p === "object") players.push(p);
        } catch (e) { /* skip a corrupt record rather than fail the list */ }
      });
    }
    players.sort(function (a, b) { return (b.lastSeen || 0) - (a.lastSeen || 0); });
    /* v4.7.21: last-7-days active trend (unique devices per HK day,
       written by api/report.js; days before this shipped read 0). */
    var trend = [];
    try {
      var days = [];
      for (var di = 29; di >= 0; di--) days.push(hkDateKey(Date.now() - di * 86400000));
      var counts = await redisPipeline(cfg, days.map(function (d) {
        return ["SCARD", "boq:active:" + d];
      }));
      trend = days.map(function (d, i) {
        return { date: d, active: Number(counts[i]) || 0 };
      });
    } catch (e) { trend = []; }
    res.status(200).json({ ok: true, generatedAt: Date.now(), count: players.length, players: players, trend: trend });
  } catch (e) {
    res.status(502).json({ ok: false, error: "storage_error" });
  }
}

module.exports = handler;
module.exports.passwordOk = passwordOk;
module.exports.redisConfig = redisConfig;
