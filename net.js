/* Online hra: PeerJS (WebRTC). Hostitel má hvězdu spojení se všemi hráči; kód místnosti má 4 znaky. */
import Peer from 'peerjs';
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', PREFIX = 'kral3d-';
const rcode = () => Array.from({ length: 4 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join('');

export class Net {
  constructor() { this.peer = null; this.conns = []; this.conn = null; this.role = null; this.handlers = []; this.onstate = () => { }; this.sent = 0; this.max = 5; }
  get open() { return this.conns.some(c => c.open); }
  get id() { return this.peer ? this.peer.id : null; }
  on(fn) { this.handlers.push(fn); }
  _conn(c) {
    this.conns.push(c);
    c.on('open', () => { this.onstate('open', c); });
    const gone = () => { const i = this.conns.indexOf(c); if (i >= 0) { this.conns.splice(i, 1); this.onstate('closed', c); } };
    c.on('close', gone); c.on('error', gone);
    c.on('data', d => { let m = d; if (typeof d === 'string') { try { m = JSON.parse(d); } catch { return; } } for (const h of this.handlers) h(m, c); });
  }
  /* hostitel: vrátí 4znakový kód místnosti */
  host() {
    this.role = 'host';
    return new Promise((res, rej) => {
      const tryOne = n => {
        const code = rcode(), p = new Peer(PREFIX + code);
        p.on('open', () => { this.peer = p; this.code = code; p.on('connection', c => { if (this.conns.length >= this.max) { c.on('open', () => { c.send(JSON.stringify({ t: 'full' })); setTimeout(() => c.close(), 300); }); return; } this._conn(c); }); res(code); });
        p.on('error', e => { if (e.type === 'unavailable-id' && n < 6) { p.destroy(); tryOne(n + 1); } else rej(new Error(e.type === 'network' || e.type === 'server-error' ? 'Zprostředkovací server není dostupný' : e.type)); });
      };
      tryOne(0);
    });
  }
  join(code) {
    this.role = 'guest'; code = String(code).trim().toUpperCase(); this.code = code;
    return new Promise((res, rej) => {
      const p = new Peer(); this.peer = p; let done = false; const to = setTimeout(() => { if (!done) { done = true; rej(new Error('Připojení vypršelo – zkontrolujte kód')); } }, 15000);
      p.on('open', () => { const c = p.connect(PREFIX + code, { reliable: true }); this.conn = c; this._conn(c); c.on('open', () => { if (!done) { done = true; clearTimeout(to); res(); } }); });
      p.on('error', e => { if (!done) { done = true; clearTimeout(to); rej(new Error(e.type === 'peer-unavailable' ? 'Místnost s tímto kódem neexistuje' : e.type)); } });
    });
  }
  /* to: konkrétní spojení, jinak všem */
  send(m, to) { const s = JSON.stringify(m); for (const c of (to ? [to] : this.conns)) if (c.open) { c.send(s); this.sent++; } }
  close() { try { this.conns.forEach(c => c.close()); this.peer && this.peer.destroy(); } catch { } this.conns = []; }
}
