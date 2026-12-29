import { draw, keyOf } from './engine.mjs';

export class Ledger {
  seen = new Set();
  db = null;
  constructor(onError) { this.onError=onError; }

  async open() {
    try {
      this.db = await new Promise((resolve,reject) => {
        const req = indexedDB.open('zyf-idea-machine',1);
        req.onupgradeneeded = () => req.result.createObjectStore('spins');
        req.onsuccess = () => resolve(req.result);
        req.onblocked = req.onerror = () => reject(req.error);
      });
      this.db.onversionchange = () => this.db.close();
      this.seen = new Set(await this.run('getAllKeys'));
      if (typeof BroadcastChannel!=='undefined') {
        this.channel = new BroadcastChannel('zyf-spin-log');
        this.channel.onmessage = e => e.data===null ? this.seen.clear() : this.seen.add(e.data);
      }
    } catch { this.fallback(); }
    return this;
  }
  fallback() { this.db?.close(); this.db=null; this.onError(); }
  run(op,...args) {
    return new Promise((resolve,reject) => {
      const tx=this.db.transaction('spins',op==='getAllKeys' ? 'readonly':'readwrite');
      const request=tx.objectStore('spins')[op](...args);
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error);
    });
  }
  async spin(pools,frozen,prior,level) {
    for (;;) {
      const tuple=draw(pools,frozen,prior,level,this.seen);
      if (!tuple) return null;
      const key=keyOf(tuple);
      this.seen.add(key);
      if (this.db) {
        try { await this.run('add',1,key); }
        catch (err) {
          // A second tab may have won this tuple while we were drawing.
          if (err?.name==='ConstraintError') continue;
          this.fallback();
        }
      }
      this.channel?.postMessage(key);
      return tuple;
    }
  }
  async reset() {
    if (this.db) {
      try { await this.run('clear'); } catch { this.fallback(); }
    }
    this.seen.clear();
    this.channel?.postMessage(null);
  }
}
