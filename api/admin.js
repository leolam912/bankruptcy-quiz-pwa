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

async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.status(405).json({ ok: false, error: "method_not_allowed" });
    return;
  }
  var expected = process.env.ADMIN_PASSWORD || "";
  if (!expected) {
    res.status(503).json({ ok: false, error: "not_configured" });
    return;
  }
  var given = req.headers ? req.headers["x-admin-password"] : "";
  if (!passwordOk(given, expected)) {
    res.status(401).json({ ok: false, error: "unauthorized" });
    return;
  }
  var cfg = redisConfig();
  if (!cfg) {
    res.status(503).json({ ok: false, error: "not_configured" });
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
    res.status(200).json({ ok: true, generatedAt: Date.now(), count: players.length, players: players });
  } catch (e) {
    res.status(502).json({ ok: false, error: "storage_error" });
  }
}

module.exports = handler;
module.exports.passwordOk = passwordOk;
module.exports.redisConfig = redisConfig;
