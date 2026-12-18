"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { URL } = require("node:url");

const PORT = Number(process.env.PORT || 8080);
const PUBLIC_DIR = path.join(__dirname, "..", "public");
const DATA_FILE = path.join(__dirname, "data.json");
const MIME = { ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".svg":"image/svg+xml", ".webmanifest":"application/manifest+json", ".json":"application/json" };
const hits = new Map();

function loadDb(){
  try { return JSON.parse(fs.readFileSync(DATA_FILE, "utf8")); }
  catch { return { leaderboard: [], profiles: {} }; }
}
function saveDb(db){
  const tmp = DATA_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}
function sendJson(res, status, body){
  const text = JSON.stringify(body);
  res.writeHead(status, { "Content-Type":"application/json; charset=utf-8", "Content-Length":Buffer.byteLength(text), "Cache-Control":"no-store" });
  res.end(text);
}
function readBody(req){
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", chunk => { size += chunk.length; if (size > 16384) reject(new Error("body too large")); else chunks.push(chunk); });
    req.on("end", () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}); } catch { reject(new Error("invalid json")); } });
    req.on("error", reject);
  });
}
function rateLimited(req){
  const ip = req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const list = (hits.get(ip) || []).filter(t => now - t < 60000);
  list.push(now); hits.set(ip, list);
  return list.length > 90;
}
const cleanName = value => String(value || "Kart Racer").replace(/[^\p{L}\p{N} _.-]/gu, "").trim().slice(0, 16) || "Kart Racer";
const cleanId = value => /^[a-zA-Z0-9-]{8,64}$/.test(String(value || "")) ? String(value) : null;
const clampInt = (value, min, max) => Math.max(min, Math.min(max, Math.floor(Number(value) || 0)));

async function api(req, res, url){
  if (rateLimited(req)) return sendJson(res, 429, { error: "Too many requests. Try again in a minute." });
  const db = loadDb();

  if (req.method === "GET" && url.pathname === "/api/health") {
    return sendJson(res, 200, { ok: true, game: "Kart Chaos", version: "1.0.0", time: new Date().toISOString() });
  }
  if (req.method === "GET" && url.pathname === "/api/missions") {
    const pool = [
      { id:"distance", name:"Race 3,000m today", target:3000, reward:120 },
      { id:"coins", name:"Collect 120 coins", target:120, reward:100 },
      { id:"drift", name:"12 drift boosts", target:12, reward:110 },
      { id:"items", name:"Use 6 items", target:6, reward:90 },
      { id:"tricks", name:"5 ramp tricks", target:5, reward:100 },
      { id:"podium", name:"Finish top 3 once", target:1, reward:200 },
      { id:"near", name:"10 near misses", target:10, reward:90 }
    ];
    const date = new Date().toISOString().slice(0,10);
    const seed = [...date].reduce((a,c)=>a+c.charCodeAt(0),0);
    const picked = [];
    for (let i=0;i<3;i++) picked.push(pool.splice((seed+i*3)%pool.length,1)[0]);
    return sendJson(res, 200, { date, missions: picked });
  }
  if (req.method === "GET" && url.pathname === "/api/leaderboard") {
    return sendJson(res, 200, { scores: db.leaderboard.slice(0, 20) });
  }
  if (req.method === "POST" && url.pathname === "/api/leaderboard") {
    const body = await readBody(req);
    const entry = {
      name: cleanName(body.name),
      score: clampInt(body.score, 0, 10000000),
      distance: clampInt(body.distance, 0, 1000000),
      map: String(body.map || "").slice(0, 40),
      seconds: clampInt(body.seconds, 0, 1000000),
      createdAt: new Date().toISOString()
    };
    if (entry.score <= 0) return sendJson(res, 400, { error: "Score must be above zero." });
    db.leaderboard.push(entry);
    db.leaderboard.sort((a,b) => b.score - a.score);
    db.leaderboard = db.leaderboard.slice(0, 100);
    saveDb(db);
    return sendJson(res, 201, { ok: true, rank: db.leaderboard.indexOf(entry) + 1, scores: db.leaderboard.slice(0, 20) });
  }
  if (url.pathname === "/api/profile") {
    const guestId = cleanId(url.searchParams.get("guestId"));
    if (!guestId) return sendJson(res, 400, { error: "Valid guestId required." });
    if (req.method === "GET") {
      return sendJson(res, 200, { profile: db.profiles[guestId] || null });
    }
    if (req.method === "POST") {
      const body = await readBody(req);
      const upgrades = body.upgrades && typeof body.upgrades === "object" ? body.upgrades : {};
      const profile = {
        coins: clampInt(body.coins, 0, 1000000),
        bestScore: clampInt(body.bestScore, 0, 10000000),
        bestDistance: clampInt(body.bestDistance, 0, 1000000),
        unlockedMaps: clampInt(body.unlockedMaps, 1, 6),
        selectedMap: clampInt(body.selectedMap, 0, 5),
        skin: clampInt(body.skin, 0, 20),
        skins: Array.isArray(body.skins) ? body.skins.slice(0,20).map(v=>clampInt(v,0,20)) : [0],
        upgrades: {
          engine: clampInt(upgrades.engine, 0, 20),
          drift: clampInt(upgrades.drift, 0, 20),
          luck: clampInt(upgrades.luck, 0, 20),
          armor: clampInt(upgrades.armor, 0, 20)
        },
        updatedAt: new Date().toISOString()
      };
      db.profiles[guestId] = profile;
      saveDb(db);
      return sendJson(res, 200, { ok: true, profile });
    }
  }
  return sendJson(res, 404, { error: "Not found" });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    const requested = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
    const filePath = path.normalize(path.join(PUBLIC_DIR, requested));
    if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end("Forbidden"); }
    fs.readFile(filePath, (err, data) => {
      if (err) { res.writeHead(404, { "Content-Type":"text/plain" }); return res.end("Not found"); }
      res.writeHead(200, { "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream", "Cache-Control":"public, max-age=300" });
      res.end(data);
    });
  } catch (err) {
    sendJson(res, 400, { error: err.message || "Bad request" });
  }
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`Kart Chaos running at http://localhost:${PORT}`));
}
module.exports = server;
