// agent-core/bridge/bridge-client.js
//
// VERALIQ Avatar Köprüsü istemcisi (brain/ FastAPI sunucusu: Gemini beyni +
// ses + dudak-senkron klip motoru). bridge-avatar-provider.js (görüntü) ve
// bridge-brain-provider.js (beyin) AYNI WebSocket oturumunu paylaşır; bu yüzden
// bağlantı tek bir yerde, baseUrl başına tek örnek olarak tutulur.
//
// Protokol (sunucu tarafı: brain/app.py):
//   POST {base}/session            -> {session_id, token}      (Origin izin listesinde olmalı)
//   WS   {base}/ws/client?token=   -> ilk mesaj {type:'ready', engine_online}
//   istemci -> {type:'user_text', text} | {type:'interrupt'}
//   sunucu  -> {type:'sentence', idx, text} | {type:'blocked', reason, text} | {type:'done', text, ...}
//            | {type:'clip', idx, mime, bytes} + HEMEN ARDINDAN ikili mesaj (mp4)
//            | {type:'clip_error', idx} | {type:'engine_status', online}
//
// Sesli-only kuralı (CLAUDE.md): bu istemci yazılı sohbet / altyazı ARAYÜZÜ
// üretmez; metin sadece beyin ile avatar sağlayıcısı arasında iç sinyaldir.

const clients = new Map();

export function getBridgeClient(baseUrl) {
  const key = String(baseUrl || '').replace(/\/+$/, '');
  if (!key) throw new Error('bridge_not_configured');
  let c = clients.get(key);
  if (!c) { c = new BridgeClient(key); clients.set(key, c); }
  return c;
}

const OPEN_TIMEOUT_MS = 12000;
const MAX_USER_TEXT = 1000;

export class BridgeClient {
  constructor(baseUrl) {
    this.base = baseUrl;
    this.ws = null;
    this.engineOnline = false;
    this._handlers = {};
    this._clipMeta = null;
    this._opening = null;
  }

  get isOpen() { return !!this.ws && this.ws.readyState === 1; }

  /** @returns {() => void} abonelikten çıkış fonksiyonu */
  on(type, fn) {
    (this._handlers[type] = this._handlers[type] || new Set()).add(fn);
    return () => { const s = this._handlers[type]; if (s) s.delete(fn); };
  }

  _emit(type, payload) {
    const s = this._handlers[type];
    if (!s) return;
    for (const fn of Array.from(s)) { try { fn(payload); } catch (e) { /* bir dinleyici diğerini bozmasın */ } }
  }

  /** Oturum açar + WS bağlar; sunucudan 'ready' gelince çözülür. Zaten açıksa tekrar kullanır. */
  open() {
    if (this.isOpen) return Promise.resolve();
    if (this._opening) return this._opening;
    this._opening = this._open().finally(() => { this._opening = null; });
    return this._opening;
  }

  async _open() {
    const r = await fetch(this.base + '/session', { method: 'POST' });
    if (!r.ok) throw new Error('bridge_session_' + r.status);
    const { token } = await r.json();
    const wsUrl = this.base.replace(/^http/i, 'ws') + '/ws/client?token=' + encodeURIComponent(token);

    await new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(wsUrl);
      ws.binaryType = 'blob';
      const fail = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { ws.close(); } catch (e) {}
        reject(err);
      };
      const timer = setTimeout(() => fail(new Error('bridge_open_timeout')), OPEN_TIMEOUT_MS);
      ws.onmessage = (e) => {
        if (typeof e.data === 'string') {
          let m;
          try { m = JSON.parse(e.data); } catch (_) { return; }
          if (!m || typeof m !== 'object') return;
          if (m.type === 'ready' && !settled) {
            settled = true;
            clearTimeout(timer);
            this.ws = ws;
            this.engineOnline = !!m.engine_online;
            resolve();
          } else if (m.type === 'engine_status') {
            this.engineOnline = !!m.online;
          }
          if (m.type === 'clip') this._clipMeta = m;
          else this._emit(m.type, m);
          return;
        }
        // ikili mesaj = hemen önceki 'clip' üst verisinin mp4'ü
        const meta = this._clipMeta;
        this._clipMeta = null;
        if (meta) this._emit('clip', { idx: meta.idx, blob: new Blob([e.data], { type: meta.mime || 'video/mp4' }) });
      };
      ws.onerror = () => fail(new Error('bridge_ws_error'));
      ws.onclose = () => {
        if (!settled) { fail(new Error('bridge_ws_closed')); return; }
        if (this.ws === ws) { this.ws = null; this.engineOnline = false; this._emit('close', {}); }
      };
    });
  }

  /** Yeni bir konuşma turu başlatır (sunucu önceki turu zaten iptal eder). */
  sendUserText(text) {
    if (!this.isOpen) throw new Error('bridge_not_connected');
    const clean = String(text || '').slice(0, MAX_USER_TEXT);
    this._emit('turn', { text: clean }); // dinleyiciler eski turun kuyruğunu temizlesin
    this.ws.send(JSON.stringify({ type: 'user_text', text: clean }));
  }

  /** Söz kesme: sunucudaki turu ve motor işlerini iptal eder. */
  interrupt() {
    if (this.isOpen) { try { this.ws.send(JSON.stringify({ type: 'interrupt' })); } catch (e) {} }
  }

  close() {
    const ws = this.ws;
    this.ws = null;
    this.engineOnline = false;
    this._clipMeta = null;
    if (ws) { try { ws.close(1000); } catch (e) {} }
  }
}
