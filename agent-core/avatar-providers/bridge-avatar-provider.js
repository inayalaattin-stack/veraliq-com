// agent-core/avatar-providers/bridge-avatar-provider.js
//
// "bridge" avatar sağlayıcısı — VERALIQ Avatar Köprüsü (brain/ sunucusu) ile
// konuşur: köprü cümleyi sese çevirir, Kaggle GPU'daki MuseTalk motoru dudak
// senkronlu mp4 klip üretir ve klipler cümle cümle buraya akar.
//
// Çalışma biçimi:
//   * Sabit "idle" videosu (assets/elif-bridge-idle.mp4) bir <canvas>'a çizilir,
//     canvas.captureStream() ile #agentVideo'ya bağlanır — Mock sağlayıcıyla
//     AYNI desen, yani index.html/widget-runtime.js'te hiçbir DOM değişikliği
//     gerekmez (küçültülmüş balon da aynı akışı kullanır).
//   * Gelen klipler idx sırasıyla oynatılır; oynarken canvas'a idle üzerine
//     bindirilir (kısa çapraz geçişle), bitince idle'a dönülür. Klibin sesi
//     klip elementinden gelir (canvas akışında ses izi yok).
//   * rendersOwnAudioFromText = true: orkestratör TTS çağırmaz, speak(null,
//     {text}) çağırır; speak() o turdaki tüm klipler bitince çözülür.
//   * Sesli-only kuralı (CLAUDE.md): altyazı/yazı arayüzü YOK.
//
// Beyin tarafı: llmProvider 'bridge' (bridge-brain-provider.js) ile birlikte
// kullanılmalı — konfigürasyon agent-core/config.js'te.
//
// Seçili değilse (varsayılan) bu dosya hiç yüklenmez.

import { AvatarProvider } from '../providers.js?v=3';
import { getBridgeClient } from '../bridge/bridge-client.js?v=1';

const IDLE_SRC = new URL('../../assets/elif-bridge-idle.mp4', import.meta.url).href;
const FADE = 0.35;               // kare başına çapraz geçiş hızı (0..1)
const FINISH_GRACE_MS = 350;     // son klipten sonra idle'a dönmeden önce kısa bekleme
const TURN_HARD_CAP_MS = 120000; // takılma durumunda speak() asla sonsuza kadar beklemesin

function playBounded(el) {
  return Promise.race([
    el.play().catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 1500)),
  ]);
}

export class BridgeAvatarProvider extends AvatarProvider {
  constructor(opts) {
    super();
    this.providesOwnPipeline = false;
    this.rendersOwnAudioFromText = true;
    this._base = (opts && opts.bridgeBaseUrl) || '';
    this._listeners = {};
    this._offs = [];
    this._bridge = null;
    this._raf = null;
    this._connected = false;
    this._resetTurn();
  }

  async init({ videoEl, bubbleVideoEl }) {
    this._videoEl = videoEl;
    this._bubbleVideoEl = bubbleVideoEl;
  }

  async connect() {
    if (!this._base) throw new Error('bridge_not_configured');
    this._bridge = getBridgeClient(this._base);
    await this._bridge.open();
    if (!this._bridge.engineOnline) {
      // Görüntü motoru (Kaggle GPU) bağlı değil: sessiz/yazılı yedeğe DÜŞME —
      // widget mevcut "kullanılamıyor / yeniden bağlanıyor" durumunu gösterir.
      this._bridge.close();
      throw new Error('bridge_engine_offline');
    }

    const idle = document.createElement('video');
    idle.muted = true;
    idle.loop = true;
    idle.playsInline = true;
    idle.preload = 'auto';
    idle.src = IDLE_SRC;
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('bridge_idle_timeout')), 10000);
      idle.onloadedmetadata = () => { clearTimeout(t); resolve(); };
      idle.onerror = () => { clearTimeout(t); reject(new Error('bridge_idle_error')); };
    }).catch((e) => { this._bridge.close(); throw e; });
    this._idle = idle;

    const talk = document.createElement('video');
    talk.playsInline = true;
    talk.preload = 'auto';
    this._talk = talk;

    const canvas = document.createElement('canvas');
    canvas.width = idle.videoWidth || 768;
    canvas.height = idle.videoHeight || 768;
    this._canvas = canvas;
    this._ctx = canvas.getContext('2d');
    this._mix = 0;
    this._talkOn = false;

    await playBounded(idle);
    this._drawFrame();
    const stream = canvas.captureStream(30);
    this._stream = stream;
    for (const el of [this._videoEl, this._bubbleVideoEl]) {
      if (!el) continue;
      el.muted = true; // canvas akışında ses izi yok; konuşma sesi klip elementinden çıkar
      el.srcObject = stream;
      await playBounded(el);
    }

    const b = this._bridge;
    this._offs = [
      b.on('turn', () => this._onTurn()),
      b.on('sentence', (m) => { this._turn.expected = Math.max(this._turn.expected, (m.idx | 0) + 1); }),
      b.on('blocked', () => { this._turn.expected = Math.max(this._turn.expected, 1); this._turn.done = true; this._pump(); }),
      b.on('done', () => { this._turn.done = true; this._pump(); }),
      b.on('clip', (m) => { this._queue.set(m.idx | 0, URL.createObjectURL(m.blob)); this._pump(); }),
      b.on('clip_error', (m) => { this._queue.set(m.idx | 0, null); this._pump(); }),
      b.on('engine_status', (m) => { if (!m.online) this._lost(); }),
      b.on('close', () => this._lost()),
    ];

    this._connected = true;
    this._startLoop();
    this._emit('live');
  }

  async disconnect() {
    this._connected = false;
    this._stopLoop();
    this._offs.forEach((off) => { try { off(); } catch (e) {} });
    this._offs = [];
    this._flushPlayback();
    this._finishTurn();
    if (this._bridge) { try { this._bridge.close(); } catch (e) {} }
    for (const el of [this._videoEl, this._bubbleVideoEl]) {
      if (el) { try { el.srcObject = null; } catch (e) {} }
    }
    if (this._idle) { try { this._idle.pause(); this._idle.removeAttribute('src'); this._idle.load(); } catch (e) {} }
    this._stream = null;
  }

  setEmotion() { /* klipler köprüde hazır üretiliyor; ifade ayarı yok */ }
  setListening() {}

  /** TTS yok: orkestratör speak(null, {text}) çağırır. Tur bitince (tüm klipler oynayınca) çözülür. */
  speak() {
    return new Promise((resolve) => {
      const timer = setTimeout(() => this._finishTurn(), TURN_HARD_CAP_MS);
      this._waiters.push(() => { clearTimeout(timer); resolve(); });
      this._pump();
    });
  }

  /** Söz kesme: eşzamanlı çalışmalı. */
  stopSpeaking() {
    if (this._bridge) this._bridge.interrupt();
    this._flushPlayback();
    this._finishTurn();
  }

  on(event, handler) {
    (this._listeners[event] = this._listeners[event] || []).push(handler);
  }

  _emit(event) {
    (this._listeners[event] || []).forEach((h) => { try { h(); } catch (e) {} });
  }

  _lost() {
    if (!this._connected) return;
    this._connected = false;
    this._flushPlayback();
    this._finishTurn();
    this._emit('lost');
  }

  // ---- tur durumu ve oynatma kuyruğu ----
  _resetTurn() {
    this._queue = new Map();   // idx -> blob URL | null (hata)
    this._next = 0;
    this._playing = false;
    this._turn = { expected: 0, done: false };
    this._waiters = this._waiters || [];
    if (this._finishTimer) { clearTimeout(this._finishTimer); this._finishTimer = null; }
  }

  _onTurn() {
    this._flushPlayback();
    this._finishTurn(); // önceki turdan kalan speak() bekleyenleri bırak
  }

  _flushPlayback() {
    for (const u of this._queue.values()) if (u) { try { URL.revokeObjectURL(u); } catch (e) {} }
    this._queue = new Map();
    this._next = 0;
    this._playing = false;
    this._turn = { expected: 0, done: false };
    if (this._finishTimer) { clearTimeout(this._finishTimer); this._finishTimer = null; }
    const talk = this._talk;
    if (talk) {
      talk.onended = talk.onerror = null;
      try { talk.pause(); talk.removeAttribute('src'); talk.load(); } catch (e) {}
    }
    this._talkOn = false;
  }

  _finishTurn() {
    const w = this._waiters;
    this._waiters = [];
    w.forEach((fn) => { try { fn(); } catch (e) {} });
  }

  _pump() {
    if (!this._connected || this._playing) return;
    const url = this._queue.get(this._next);
    if (url === undefined) {
      // sıradaki klip henüz yok: yüz idle'a dönsün (donmuş kare kalmasın)
      this._talkOn = false;
      // tur bittiyse ve beklenen tüm klipler tüketildiyse sonlandır
      if (this._turn.done && this._next >= this._turn.expected && !this._finishTimer) {
        this._finishTimer = setTimeout(() => {
          this._finishTimer = null;
          if (!this._playing && this._turn.done && this._next >= this._turn.expected) {
            this._talkOn = false;
            this._finishTurn();
          }
        }, FINISH_GRACE_MS);
      }
      return;
    }
    if (url === null) { this._queue.delete(this._next); this._next++; this._pump(); return; }

    this._playing = true;
    const talk = this._talk;
    const advance = () => {
      talk.onended = talk.onerror = null;
      try { URL.revokeObjectURL(url); } catch (e) {}
      this._queue.delete(this._next);
      this._next++;
      this._playing = false;
      this._pump();
    };
    talk.onended = advance;
    talk.onerror = advance;
    talk.src = url;
    talk.play().then(() => { this._talkOn = true; }).catch(() => advance());
  }

  // ---- canvas döngüsü: idle + (varsa) konuşma klibi ----
  _drawFrame() {
    const ctx = this._ctx, cv = this._canvas;
    if (!ctx) return;
    const idle = this._idle, talk = this._talk;
    if (idle && idle.readyState >= 2) ctx.drawImage(idle, 0, 0, cv.width, cv.height);
    const target = this._talkOn && talk && talk.readyState >= 2 ? 1 : 0;
    this._mix += (target - this._mix) * FADE;
    if (this._mix > 0.02 && talk && talk.readyState >= 2) {
      ctx.globalAlpha = Math.min(1, this._mix);
      ctx.drawImage(talk, 0, 0, cv.width, cv.height);
      ctx.globalAlpha = 1;
    }
  }

  _startLoop() {
    const loop = () => {
      this._drawFrame();
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }

  _stopLoop() {
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
  }
}
