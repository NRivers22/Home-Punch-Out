// Test-drive version: everything is kept in this browser, on this device. Stands in for the online store the full app uses.
{
  const open = new Promise((ok, no) => { const q = indexedDB.open('home-punchout-trial', 1); q.onupgradeneeded = () => { q.result.createObjectStore('docs'); q.result.createObjectStore('files'); }; q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  const run = async (store, mode, f) => { const d = await open; return new Promise((ok, no) => { const t = d.transaction(store, mode), q = f(t.objectStore(store)); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no({ code: t.error?.name === 'QuotaExceededError' ? 'quota_exceeded' : 'unavailable' }); }); };
  const load = async store => { const [k, v] = await Promise.all([run(store, 'readonly', s => s.getAllKeys()), run(store, 'readonly', s => s.getAll())]); return new Map(k.map((x, i) => [x, v[i]])); };
  const urls = new Map(), sizes = new Map(), listeners = [];
  window.blobURL = id => urls.get(id) || '';
  const ready = (async () => { for (const [id, f] of await load('files')) { urls.set(id, URL.createObjectURL(new Blob([f.buf], { type: f.type }))); sizes.set(id, f.buf.byteLength); } return load('docs'); })();
  const snap = (docs, c) => ({ metadata: { fromCache: false }, docs: [...docs].filter(([p]) => p.slice(0, p.lastIndexOf('/')) === c).map(([p, d]) => ({ id: p.split('/').pop(), exists: true, data: () => structuredClone(d) })) });
  const write = async (path, data) => {
    const docs = await ready; if (data) { data = JSON.parse(JSON.stringify(data)); await run('docs', 'readwrite', s => s.put(data, path)); docs.set(path, data); } else { await run('docs', 'readwrite', s => s.delete(path)); docs.delete(path); }
    const c = path.slice(0, path.lastIndexOf('/')); for (const l of listeners) if (l.c === c) l.f(snap(docs, c));
  };
  const db = {
    doc: path => ({ set: d => write(path, d), delete: () => write(path, null), get: async () => { const d = (await ready).get(path); return { exists: !!d, data: () => d && structuredClone(d) }; } }),
    collection: c => ({ onSnapshot(f, bad) { const l = { c, f }; listeners.push(l); ready.then(docs => listeners.includes(l) && f(snap(docs, c)), e => bad?.(e)); return () => { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); }; } })
  };
  const assets = {
    async upload(b) { const id = crypto.randomUUID(), buf = await b.arrayBuffer(); await run('files', 'readwrite', s => s.put({ buf, type: b.type }, id)); urls.set(id, URL.createObjectURL(b)); sizes.set(id, buf.byteLength); return { id }; },
    async delete(id) { await run('files', 'readwrite', s => s.delete(id)); URL.revokeObjectURL(urls.get(id)); urls.delete(id); sizes.delete(id); },
    async list() { return { usage: { files: sizes.size, bytes: [...sizes.values()].reduce((a, b) => a + b, 0), maxFiles: 5000, maxBytes: 2 ** 30 } }; }
  };
  const phone = /iPhone|iPad|iPod|Android/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const downloads = {
    async save({ filename, data }) {
      const file = new File([data], filename, { type: data.type });
      if (phone && navigator.canShare?.({ files: [file] })) try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') throw { code: 'declined' }; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    }
  };
  window.claude = { use: async n => ({ db, assets, downloads })[n] || null };
  navigator.storage?.persist?.().catch(() => { });
}
