// Serves the game and relays room data. Rooms live in memory only.
const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');
const FILES = { '/': ['index.html', 'text/html'], '/shim.js': ['shim.js', 'text/javascript'] };
const server = http.createServer((req, res) => {
  const f = FILES[req.url.split('?')[0]];
  if (!f) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': f[1] + '; charset=utf-8' });
  fs.createReadStream(path.join(__dirname, 'public', f[0])).pipe(res);
});
const docs = new Map(), subs = new Map(); // path -> data, path -> Set of sockets
const VALID = /^rooms\/[A-Z0-9]{5}(\/players(\/[a-z0-9]{1,24})?)?$/;
const read = p => p.split('/').length % 2
  ? { list: [...docs].filter(([k]) => k.startsWith(p + '/')).map(([, v]) => v) }
  : { data: docs.get(p) ?? null };
const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
const notify = p => subs.get(p)?.forEach(ws => send(ws, { path: p, ...read(p) }));
const wss = new WebSocketServer({ server, maxPayload: 400 * 1024 });
// who is connected to each room
const announce = room => {
  if (!room) return;
  const here = [...wss.clients].filter(c => c.room === room && c.readyState === 1);
  here.forEach(c => send(c, { presence: here.map(x => x.pid) }));
};
setInterval(() => wss.clients.forEach(ws => {
  if (!ws.alive) return ws.terminate();
  ws.alive = false; ws.ping(); send(ws, { hb: 1 });
}), 5000);
wss.on('connection', ws => {
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m?.op === 'hello') {
      const old = ws.room;
      ws.room = VALID.test(m.path) ? m.path : ''; ws.pid = String(m.id).slice(0, 24);
      announce(old); if (ws.room !== old) announce(ws.room);
      return;
    }
    if (!m || typeof m.path !== 'string' || !VALID.test(m.path)) return;
    if (m.op === 'voice') { // relayed to the others in the room, never stored
      const d = m.data, now = Date.now();
      if (!subs.get(m.path)?.has(ws) || now - (ws.lastVoice || 0) < 1500) return;
      if (typeof d?.audio !== 'string' || !/^audio\//.test(d.type)) return;
      ws.lastVoice = now;
      subs.get(m.path).forEach(o => o !== ws && send(o, { path: m.path, voice: d }));
      return;
    }
    if (raw.length > 16 * 1024) return;
    if (m.op === 'get') send(ws, { n: m.n, ...read(m.path) });
    if (m.op === 'set' && m.path.split('/').length % 2 === 0) {
      if (!docs.has(m.path) && docs.size >= 5000) docs.delete(docs.keys().next().value);
      docs.set(m.path, m.data);
      send(ws, { n: m.n });
      notify(m.path); notify(m.path.slice(0, m.path.lastIndexOf('/')));
    }
    if (m.op === 'sub') {
      if (!subs.has(m.path)) subs.set(m.path, new Set());
      subs.get(m.path).add(ws);
      const r = read(m.path);
      if (r.data !== null) send(ws, { path: m.path, ...r });
    }
    if (m.op === 'unsub') subs.get(m.path)?.delete(ws);
  });
  ws.on('close', () => { subs.forEach(s => s.delete(ws)); announce(ws.room); });
});
server.listen(process.env.PORT || 3000, () => console.log('Ludo running on port ' + server.address().port));
