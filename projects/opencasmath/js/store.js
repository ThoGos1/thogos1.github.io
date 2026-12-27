// Work lasts as long as its browser tab: it survives a refresh, and is gone once the tab is closed.
// The data sits in IndexedDB under a key that only this tab knows (sessionStorage), and whatever
// closed tabs left behind is deleted.
const open = new Promise((ok, no) => {
  const r = indexedDB.open('opencadmath', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
open.catch(() => {});
const tx = async (mode, f) => { const s = (await open).transaction('kv', mode).objectStore('kv'), r = f(s); return new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
const fresh = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const lockName = t => `opencadmath-${t}`;

let previous = null; try { previous = sessionStorage.getItem('opencadmath'); } catch { /* storage is blocked */ }
let token = previous || fresh();
// Each open tab holds a lock with its name, which is how the others know it is still there.
const hold = (t, patient) => new Promise(ok => {
  if (!navigator.locks) { ok(true); return; }
  const give = new AbortController(), timer = patient || setTimeout(() => give.abort(), 600);
  navigator.locks.request(lockName(t), { signal: give.signal }, () => { clearTimeout(timer); ok(true); return new Promise(() => {}); }).catch(() => ok(false));
});
const ready = (async () => {
  if (!await hold(token)) { token = fresh(); await hold(token, true); } // a duplicated tab: carry on separately from the original. Nobody else has this name, so wait however long it takes: without a lock, other tabs would delete its work
  try { sessionStorage.setItem('opencadmath', token); } catch { /* storage is blocked */ }
  setTimeout(() => sweep().catch(() => {}), 1000); setTimeout(() => sweep().catch(() => {}), 15000);
})();
async function sweep() {
  const held = navigator.locks ? new Set((await navigator.locks.query()).held.map(l => l.name)) : null;
  for (const key of await tx('readonly', s => s.getAllKeys())) {
    const m = /^tab:(\w+):(\w+)$/.exec(key); if (!m || m[2] === token || m[2] === previous) continue;
    const { time } = await tx('readonly', s => s.get(key)) || {};
    if (held ? !held.has(lockName(m[2])) && Date.now() - time > 10000 : Date.now() - time > 864e5) await tx('readwrite', s => s.delete(key)); // ten seconds: it may only be refreshing
  }
}
export const load = async key => { if (!previous) return undefined; await ready; return (await tx('readonly', s => s.get(`tab:${key}:${previous}`)))?.value; };
export const save = (key, value) => tx('readwrite', s => s.put({ time: Date.now(), value }, `tab:${key}:${token}`));
