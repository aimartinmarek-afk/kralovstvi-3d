/* P2P síť (WebRTC DataChannel) bez serveru – spojení se domluví výměnou krátkých kódů. */
const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] };

async function pack(obj) {
  const raw = new TextEncoder().encode(JSON.stringify(obj));
  let bytes = raw;
  if (typeof CompressionStream !== 'undefined') { const cs = new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))); bytes = new Uint8Array(await cs.arrayBuffer()); }
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return (typeof CompressionStream !== 'undefined' ? 'z' : 'r') + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function unpack(code) {
  code = code.trim(); const z = code[0] === 'z', b64 = code.slice(1).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64), bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  let raw = bytes;
  if (z) { const ds = new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))); raw = new Uint8Array(await ds.arrayBuffer()); }
  return JSON.parse(new TextDecoder().decode(raw));
}
const gathered = pc => new Promise(res => { if (pc.iceGatheringState === 'complete') return res(); const f = () => { if (pc.iceGatheringState === 'complete') { pc.removeEventListener('icegatheringstatechange', f); res(); } }; pc.addEventListener('icegatheringstatechange', f); setTimeout(res, 4000); });

export class Net {
  constructor() { this.pc = null; this.ch = null; this.open = false; this.role = null; this.handlers = []; this.onstate = () => { }; this.sent = 0; }
  on(fn) { this.handlers.push(fn); }
  _setup(ch) {
    this.ch = ch; ch.onopen = () => { this.open = true; this.onstate('open'); };
    ch.onclose = () => { this.open = false; this.onstate('closed'); };
    ch.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } for (const h of this.handlers) h(m); };
  }
  /* hostitel: vytvoří nabídku (kód pro hosta) */
  async host() {
    this.role = 'host'; const pc = this.pc = new RTCPeerConnection(ICE); this._setup(pc.createDataChannel('rts', { ordered: true }));
    pc.onconnectionstatechange = () => { if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) { this.open = false; this.onstate('closed'); } };
    await pc.setLocalDescription(await pc.createOffer()); await gathered(pc);
    return pack({ t: 'offer', sdp: pc.localDescription.sdp });
  }
  /* host: dokončí spojení odpovědí hosta */
  async finish(answerCode) { const a = await unpack(answerCode); if (a.t !== 'answer') throw new Error('To není odpověď'); await this.pc.setRemoteDescription({ type: 'answer', sdp: a.sdp }); }
  /* host (návštěvník): přijme nabídku a vrátí odpověď */
  async join(offerCode) {
    const o = await unpack(offerCode); if (o.t !== 'offer') throw new Error('To není nabídka'); this.role = 'guest';
    const pc = this.pc = new RTCPeerConnection(ICE); pc.ondatachannel = e => this._setup(e.channel);
    pc.onconnectionstatechange = () => { if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) { this.open = false; this.onstate('closed'); } };
    await pc.setRemoteDescription({ type: 'offer', sdp: o.sdp }); await pc.setLocalDescription(await pc.createAnswer()); await gathered(pc);
    return pack({ t: 'answer', sdp: pc.localDescription.sdp });
  }
  send(m) { if (this.open && this.ch.readyState === 'open') { this.ch.send(JSON.stringify(m)); this.sent++; } }
  close() { try { this.ch && this.ch.close(); this.pc && this.pc.close(); } catch { } this.open = false; }
}
