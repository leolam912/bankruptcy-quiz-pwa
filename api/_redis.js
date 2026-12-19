"use strict";
/* Shared Redis access for api/report.js and api/admin.js.
   Supports Upstash/Vercel-KV REST env vars and a plain REDIS_URL
   (redis:// or rediss://, e.g. Redis Cloud via Vercel Marketplace)
   spoken over a raw RESP socket — no dependencies. */
var net = require("net");
var tls = require("tls");

function redisConfig() {
  var url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
  var token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
  if (url && token) return { kind: "rest", url: url.replace(/\/+$/, ""), token: token };
  var redisUrl = process.env.REDIS_URL || "";
  if (redisUrl) {
    try {
      var u = new URL(redisUrl);
      if (u.protocol === "redis:" || u.protocol === "rediss:") {
        return {
          kind: "tcp",
          secure: u.protocol === "rediss:",
          host: u.hostname,
          port: Number(u.port) || 6379,
          username: decodeURIComponent(u.username || ""),
          password: decodeURIComponent(u.password || ""),
          db: Number((u.pathname || "/0").slice(1)) || 0
        };
      }
    } catch (e) { /* fall through to null */ }
  }
  return null;
}

async function restPipeline(cfg, commands) {
  var res = await fetch(cfg.url + "/pipeline", {
    method: "POST",
    headers: { Authorization: "Bearer " + cfg.token, "Content-Type": "application/json" },
    body: JSON.stringify(commands)
  });
  if (!res.ok) throw new Error("redis_http_" + res.status);
  var out = await res.json();
  if (!Array.isArray(out)) throw new Error("redis_bad_response");
  return out.map(function (r) {
    if (r && r.error) throw new Error("redis_error");
    return r ? r.result : null;
  });
}

function encodeCommand(args) {
  var parts = ["*" + args.length + "\r\n"];
  args.forEach(function (a) {
    var s = String(a);
    parts.push("$" + Buffer.byteLength(s, "utf8") + "\r\n" + s + "\r\n");
  });
  return parts.join("");
}

/* Minimal RESP reply parser: returns {value, next} or null if incomplete. */
function parseReply(buf, offset) {
  if (offset >= buf.length) return null;
  var type = String.fromCharCode(buf[offset]);
  var lineEnd = buf.indexOf("\r\n", offset);
  if (lineEnd < 0) return null;
  var line = buf.toString("utf8", offset + 1, lineEnd);
  var next = lineEnd + 2;
  if (type === "+" ) return { value: line, next: next };
  if (type === "-") return { value: new Error(line), next: next };
  if (type === ":") return { value: Number(line), next: next };
  if (type === "$") {
    var len = Number(line);
    if (len < 0) return { value: null, next: next };
    if (buf.length < next + len + 2) return null;
    return { value: buf.toString("utf8", next, next + len), next: next + len + 2 };
  }
  if (type === "*") {
    var count = Number(line);
    if (count < 0) return { value: null, next: next };
    var arr = [], pos = next;
    for (var i = 0; i < count; i++) {
      var item = parseReply(buf, pos);
      if (!item) return null;
      arr.push(item.value);
      pos = item.next;
    }
    return { value: arr, next: pos };
  }
  throw new Error("redis_bad_reply");
}

function tcpPipeline(cfg, commands) {
  return new Promise(function (resolve, reject) {
    var pre = [];
    if (cfg.password) {
      pre.push(cfg.username && cfg.username !== "default"
        ? ["AUTH", cfg.username, cfg.password]
        : ["AUTH", cfg.password]);
    }
    if (cfg.db) pre.push(["SELECT", String(cfg.db)]);
    var all = pre.concat(commands);
    var socket = cfg.secure
      ? tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host })
      : net.connect({ host: cfg.host, port: cfg.port });
    var buf = Buffer.alloc(0);
    var results = [];
    var settled = false;
    function fail(e) {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch (_) {}
      reject(e instanceof Error ? e : new Error("redis_error"));
    }
    socket.setTimeout(8000, function () { fail(new Error("redis_timeout")); });
    socket.on("error", fail);
    socket.on(cfg.secure ? "secureConnect" : "connect", function () {
      socket.write(all.map(encodeCommand).join(""));
    });
    socket.on("data", function (chunk) {
      buf = Buffer.concat([buf, chunk]);
      try {
        while (results.length < all.length) {
          var parsed = parseReply(buf, 0);
          if (!parsed) break;
          buf = buf.slice(parsed.next);
          if (parsed.value instanceof Error) { fail(parsed.value); return; }
          results.push(parsed.value);
        }
      } catch (e) { fail(e); return; }
      if (results.length >= all.length && !settled) {
        settled = true;
        try { socket.end(); } catch (_) {}
        resolve(results.slice(pre.length));
      }
    });
  });
}

async function redisPipeline(cfg, commands) {
  if (cfg.kind === "rest") return restPipeline(cfg, commands);
  return tcpPipeline(cfg, commands);
}

module.exports = { redisConfig: redisConfig, redisPipeline: redisPipeline };
