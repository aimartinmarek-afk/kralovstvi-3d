/* Online hra: PeerJS (WebRTC) – hostitel dostane 4znakový kód, host ho zadá. */
import Peer from 'peerjs';
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', PREFIX = 'kral3d-';
const rcode = () => Array.from({ length: 4 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join('');

export class Net {
  constructor() { this.peer = null; this.conn = null; this.open = false; this.role = null; this.handlers = []; this.onstate = () => { }; this.sent = 0; }
  on(fn) { this.handlers.push(fn); }
  _conn(c) {
    this.conn = c; c.on('open', () => { this.open = true; this.onstate('open'); });
    c.on('close', () => { this.open = false; this.onstate('closed'); }); c.on('error', () => { this.open = false; this.onstate('closed'); });
    c.on('data', d => { let m = d; if (typeof d === 'string') { try { m = JSON.parse(d); } catch { return; } } for (const h of this.handlers) h(m); });
  }
  /* hostitel: vrátí 4znakový kód (Promise) */
  host() {
    this.role = 'host';
    return new Promise((res, rej) => {
      const tryOne = n => {
        const code = rcode(), p = new Peer(PREFIX + code);
        p.on('open', () => { this.peer = p; p.on('connection', c => { if (this.conn && this.open) { c.close(); return; } this._conn(c); }); res(code); });
        p.on('error', e => { if (e.type === 'unavailable-id' && n < 6) { p.destroy(); tryOne(n + 1); } else rej(new Error(e.type === 'network' || e.type === 'server-error' ? 'Zprostředkovací server není dostupný' : e.type)); });
      };
      tryOne(0);
    });
  }
  /* host: připojí se ke kódu */
  join(code) {
    this.role = 'guest'; code = String(code).trim().toUpperCase();
    return new Promise((res, rej) => {
      const p = new Peer(); this.peer = p; let done = false; const to = setTimeout(() => { if (!done) { done = true; rej(new Error('Připojení vypršelo – zkontrolujte kód')); } }, 15000);
      p.on('open', () => { const c = p.connect(PREFIX + code, { reliable: true }); this._conn(c); c.on('open', () => { if (!done) { done = true; clearTimeout(to); res(); } }); });
      p.on('error', e => { if (!done) { done = true; clearTimeout(to); rej(new Error(e.type === 'peer-unavailable' ? 'Hra s tímto kódem neexistuje' : e.type)); } });
    });
  }
  send(m) { if (this.open && this.conn) { this.conn.send(JSON.stringify(m)); this.sent++; } }
  close() { try { this.conn && this.conn.close(); this.peer && this.peer.destroy(); } catch { } this.open = false; }
}
