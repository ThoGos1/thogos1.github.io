// Promise-based wrapper around the Python worker.
export class Kernel {
  constructor(onStatus) { this.onStatus = onStatus; this.files = new Map(); this.start(); }
  start() {
    this.pending = new Map(); this.seq = 0; this.ready = false;
    this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    this.onStatus('loading', 'Loading Python…');
    this.worker.onmessage = ({ data: m }) => {
      if (m.type === 'status') this.onStatus(this.ready ? 'busy' : 'loading', m.text);
      else if (m.type === 'ready') { this.ready = true; this.onStatus(this.pending.size ? 'busy' : 'ready', this.pending.size ? 'Running' : 'Python ready'); }
      else if (m.type === 'fatal') { this.onStatus('error', 'Python couldn’t load. Check your connection, then restart.'); this.pending.forEach(p => p.reject(new Error(m.text))); this.pending.clear(); }
      else if (m.type === 'out') this.pending.get(m.id)?.onOut?.(m.item);
      else if (m.type === 'done') {
        const p = this.pending.get(m.id); this.pending.delete(m.id);
        if (this.ready && !this.pending.size) this.onStatus('ready', 'Python ready');
        if (p) m.error ? p.reject(new Error(m.error)) : p.resolve(m.result);
      }
    };
    this.worker.onerror = e => this.onStatus('error', e.message || 'Python stopped');
    for (const [name, data] of this.files) this.send('file', { name, data });
  }
  send(type, body = {}, onOut) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onOut });
      if (this.ready && type === 'run') this.onStatus('busy', 'Running');
      if (type === 'run' && /\bdsolve\(/.test(body.code)) setTimeout(() => { if (this.pending.has(id)) this.onStatus('busy', 'Still looking for a formula. You can press Stop and use ndsolve or odeplot instead, which need no formula'); }, 8000);
      this.worker.postMessage({ ...body, type, id });
    });
  }
  addFile(name, data) { this.files.set(name, data); return this.send('file', { name, data }); }
  removeFile(name) { this.files.delete(name); return this.send('unfile', { name }); }
  // The only way to interrupt a long computation is to start Python afresh.
  restart() {
    this.worker.terminate();
    this.pending.forEach(p => p.reject(new Error('stopped')));
    this.start();
  }
}
