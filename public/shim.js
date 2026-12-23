// Provides the db and user objects the game expects, over a WebSocket.
(() => {
  const url = location.origin.replace(/^http/, 'ws'), waiting = new Map(), listeners = new Map();
  let ws, n = 0, queue = [];
  const send = m => ws && ws.readyState === 1 ? ws.send(JSON.stringify(m)) : queue.push(m);
  const snap = m => m.list
    ? { docs: m.list.map(d => ({ exists: true, data: () => d })) }
    : { exists: m.data !== null, data: () => m.data };
  function connect() {
    ws = new WebSocket(url);
    ws.onopen = () => {
      listeners.forEach((_, path) => ws.send(JSON.stringify({ op: 'sub', path })));
      queue.splice(0).forEach(send);
    };
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.voice) window.onVoice?.(m.voice);
      else if (m.n) { waiting.get(m.n)?.(m); waiting.delete(m.n); }
      else listeners.get(m.path)?.(snap(m));
    };
    ws.onclose = () => setTimeout(connect, 1500);
  }
  const ask = (op, path, data) => new Promise((ok, no) => {
    const id = ++n, timer = setTimeout(() => { waiting.delete(id); no(new Error('timeout')); }, 60000);
    waiting.set(id, m => { clearTimeout(timer); ok(m); });
    send({ op, path, data, n: id });
  });
  const ref = path => ({
    set: data => ask('set', path, data),
    get: () => ask('get', path).then(snap),
    onSnapshot(fn) {
      listeners.set(path, fn); send({ op: 'sub', path });
      return () => { listeners.delete(path); send({ op: 'unsub', path }); };
    }
  });
  let id = sessionStorage.getItem('ludo-id');
  if (!id) { id = Math.random().toString(36).slice(2, 14); sessionStorage.setItem('ludo-id', id); }
  connect();
  window.sendVoice = (path, data) => ws.readyState === 1 && (ws.send(JSON.stringify({ op: 'voice', path, data })), true);
  window.claude = { use: async name => name === 'db' ? { doc: ref, collection: ref } : { id: async () => id } };
})();
