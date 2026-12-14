/* Browser-only replacement for the Claude Artifact host services.
 * All project records stay in this browser. No server, token, or network sync.
 * Original editor and character studio are not rewritten by this adapter.
 */
(function (root) {
  'use strict';
  const NAME = 'storystudio-r68-v83';
  const STORE = 'records';
  const FORMAT = 'storystudio.browser-backup/1';
  const listeners = new Set();
  const bus = typeof BroadcastChannel === 'function' ? new BroadcastChannel(NAME) : null;
  let opened;
  const copy = value => structuredClone(value);
  const validPath = (p, kind) => {
    if (typeof p !== 'string' || p.length > 500 || !p.split('/').every(s => /^[A-Za-z0-9_.~:@+-]+$/.test(s) && s !== '.' && s !== '..')) throw Error('Invalid record path');
    if ((p.split('/').length % 2 === 0) !== (kind === 'doc')) throw Error('Invalid ' + kind + ' path');
    if (!/^(projects|presets|art|assets|stories|scenes|shots|bible|limits|project)(\/|$)/.test(p)) throw Error('Unsupported record collection');
    return p;
  };
  function open() {
    if (!opened) opened = new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, {keyPath: 'path'});
      req.onsuccess = () => { const db = req.result; db.onversionchange = () => { db.close(); opened = null; }; resolve(db); };
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(Error('Close other StoryStudio tabs and retry'));
    }).catch(e => { opened = null; throw e; });
    return opened;
  }
  async function tx(mode, work) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode), s = t.objectStore(STORE); let result, error;
      t.oncomplete = () => resolve(result);
      t.onabort = () => reject(error || t.error || Error('Database transaction aborted'));
      t.onerror = () => { error = error || t.error; };
      const fail = e => { error = e; try { t.abort(); } catch (_) { reject(e); } };
      try { work(s, value => { result = value; }, fail); } catch (e) { fail(e); }
    });
  }
  const get = p => tx('readonly', (s, done) => { const r = s.get(p); r.onsuccess = () => done(r.result); });
  const all = () => tx('readonly', (s, done) => { const r = s.getAll(); r.onsuccess = () => done(r.result); });
  const view = (p, r) => ({id: p.split('/').pop(), exists: !!r, data: () => r ? copy(r.data) : undefined});
  async function collectionView(p) {
    const prefix = p + '/';
    const rows = (await tx('readonly', (s, done) => { const r=s.getAll(IDBKeyRange.bound(prefix,prefix+'\uffff'));r.onsuccess=()=>done(r.result); })).filter(r => r.path.startsWith(prefix) && !r.path.slice(prefix.length).includes('/'));
    return {docs: rows.map(r => view(r.path, r))};
  }
  function notify() { for (const l of [...listeners]) l(); }
  function changed() { notify(); if (bus) bus.postMessage('changed'); }
  if (bus) bus.onmessage = notify;
  function watch(read, next, error) {
    let active = true, rev = 0;
    const refresh = () => { const n = ++rev; Promise.resolve().then(read).then(v => { if (active && n === rev) next(v); }).catch(e => { if (active && n === rev && typeof error === 'function') error(e); }); };
    listeners.add(refresh); refresh();
    return () => { active = false; listeners.delete(refresh); };
  }
  function doc(p) {
    validPath(p, 'doc');
    return {
      get: async () => view(p, await get(p)),
      onSnapshot: (next, error) => watch(async () => view(p, await get(p)), next, error),
      set: async data => { await tx('readwrite', (s, done) => { s.put({path: p, data: copy(data)}); done(true); }); changed(); },
      update: async data => { await tx('readwrite', (s, done, fail) => { const r = s.get(p); r.onsuccess = () => { try { if (!r.result) throw Error('Record not found: ' + p); s.put({...r.result,path: p, data: {...r.result.data, ...copy(data)}}); done(true); } catch (e) { fail(e); } }; }); changed(); },
      delete: async () => { await tx('readwrite', (s, done) => { s.delete(p); done(true); }); changed(); }
    };
  }
  const db = {doc, collection: p => { validPath(p, 'collection'); return {get: () => collectionView(p), onSnapshot: (next, error) => watch(() => collectionView(p), next, error)}; }};
  const downloads = {save: async ({filename, data}) => {
    const blob = data instanceof Blob ? data : new Blob([data], {type: 'application/octet-stream'});
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = String(filename || 'story.json').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_');
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  }};
  const assets = {
    upload: async file => {
      if (!(file instanceof Blob) || !/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 10 * 1024 * 1024) throw Error('Only PNG, JPEG or WEBP images up to 10 MB');
      const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
      const id = crypto.randomUUID();
      const data = {id, url, sizeBytes: file.size, contentType: file.type}; await doc('assets/' + id).set(data); return data;
    },
    delete: async id => doc('assets/' + id).delete()
  };
  async function exportBackup() { return {format: FORMAT, createdAt: new Date().toISOString(), records: await all()}; }
  async function importBackup(data) {
    if (!data || data.format !== FORMAT || !Array.isArray(data.records) || data.records.length > 50000) throw Error('Invalid StoryStudio backup');
    const seen = new Set();
    for (const r of data.records) {
      if (!r || !r.data || typeof r.data !== 'object' || Array.isArray(r.data)) throw Error('Invalid backup record');
      validPath(r.path, 'doc'); if (seen.has(r.path)) throw Error('Duplicate backup record'); seen.add(r.path);
    }
    await tx('readwrite', (s, done, fail) => {
      const r = s.getAllKeys(); r.onsuccess = () => { try {
        const current = new Set(r.result); if (data.records.some(x => current.has(x.path))) throw Error('Backup conflicts with existing records; no records were overwritten');
        for (const x of data.records) s.add(copy(x)); done(true);
      } catch (e) { fail(e); } };
    }); changed(); return data.records.length;
  }
  const user = {can: async permission => permission === 'data.write'};
  const services = {db, downloads, assets, user};
  if (!root.claude) root.claude = {use: async service => { if (!Object.hasOwn(services, service)) throw Error('Unsupported Artifact service'); if (service === 'db') { try { await open(); } catch (e) { const warn=()=>{const w=document.createElement('div');w.textContent='StoryStudio: database unavailable; changes are not persistent. Do not edit production data.';w.style.cssText='padding:12px;background:#a3403a;color:white';document.body.prepend(w);};if(document.body)warn();else document.addEventListener('DOMContentLoaded',warn,{once:true}); throw e; } } return services[service]; }};
  root.StoryStudioBrowserBackup = Object.freeze({exportBackup, importBackup, save: downloads.save});
})(window);
