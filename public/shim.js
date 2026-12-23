// Provides the db and user objects the game expects, over a WebSocket that reconnects itself.
(() => {
  const url = location.origin.replace(/^http/, 'ws'), waiting = new Map(), listeners = new Map();
  let ws, n = 0, queue = [], here = '', heard = Date.now();
  const open = () => ws && ws.readyState === 1;
  const post = m => ws.send(JSON.stringify(m));
  const send = m => open() ? post(m) : queue.push(m);
  const snap = m => m.list
    ? { docs: m.list.map(d => ({ exists: true, data: () => d })) }
    : { exists: m.data !== null, data: () => m.data };
  let id = sessionStorage.getItem('ludo-id');
  if (!id) { id = Math.random().toString(36).slice(2, 14); sessionStorage.setItem('ludo-id', id); }
  function drop() {
    if (!ws) return;
    ws.onopen = ws.onmessage = ws.onclose = null;
    try { ws.close(); } catch {}
    ws = null;
    waiting.forEach(w => w.no(new Error('disconnected'))); waiting.clear();
    window.onLink?.(false);
    setTimeout(connect, 1500);
  }
  function connect() {
    ws = new WebSocket(url); heard = Date.now();
    ws.onopen = () => {
      heard = Date.now(); window.onLink?.(true);
      listeners.forEach((_, path) => post({ op: 'sub', path }));
      if (here) post({ op: 'hello', path: here, id });
      queue.splice(0).forEach(post);
    };
    ws.onmessage = e => {
      heard = Date.now();
      const m = JSON.parse(e.data);
      if (m.voice) window.onVoice?.(m.voice);
      else if (m.presence) window.onPresence?.(m.presence);
      else if (m.n) { waiting.get(m.n)?.ok(m); waiting.delete(m.n); }
      else if (m.path) listeners.get(m.path)?.(snap(m));
    };
    ws.onclose = drop;
  }
  // the server sends a heartbeat every 5 s, so a long silence means the link is dead
  setInterval(() => { if (ws && Date.now() - heard > 14000) drop(); }, 2000);
  const ask = (op, path, data) => new Promise((ok, no) => {
    // never hold back a write while offline: it would overwrite newer moves later
    if (op === 'set' && !open()) return no(new Error('disconnected'));
    const key = ++n; waiting.set(key, { ok, no });
    send({ op, path, data, n: key });
  });
  const ref = path => ({
    set: data => ask('set', path, data),
    get: () => ask('get', path).then(snap),
    onSnapshot(fn) {
      listeners.set(path, fn); if (open()) post({ op: 'sub', path });
      return () => { listeners.delete(path); if (open()) post({ op: 'unsub', path }); };
    }
  });
  window.sendVoice = (path, data) => open() && (post({ op: 'voice', path, data }), true);
  window.presence = path => { here = path; if (open()) post({ op: 'hello', path, id }); };
  window.useId = old => { id = old; sessionStorage.setItem('ludo-id', old); if (here) window.presence(here); };
  connect();
  window.claude = { use: async name => name === 'db' ? { doc: ref, collection: ref } : { id: async () => id } };
})();
