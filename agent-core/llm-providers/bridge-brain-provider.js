// agent-core/llm-providers/bridge-brain-provider.js
//
// "bridge" beyin sağlayıcısı — VERALIQ Avatar Köprüsü'nün (brain/ sunucusu)
// beynini kullanır. Köprü tarafında Gemini cevabı cümle cümle üretir, canlı
// kur/hava/web verisi ve şirket verisi (company_data.txt) eklenir, bütçe ve
// kredi hesapları KODDA yapılır (LLM'e bırakılmaz) — Zero Trust AI kuralıyla
// uyumlu: bu sağlayıcı SQL/aksiyon üretmez, sadece konuşma metni döner.
//
// Konuşma sesi + görüntü, aynı köprü oturumu üzerinden bridge-avatar-provider.js
// tarafından oynatılır; bu sınıf yalnızca "kullanıcı metni -> cevap metni"
// sözleşmesini (providers.js LLMProvider) yerine getirir. Cevap, tüm cümleler
// üretilince ('done') döner; klipler zaten akmaya başlamış olur.

import { LLMProvider } from '../providers.js?v=3';
import { getBridgeClient } from '../bridge/bridge-client.js?v=1';

const RESPOND_TIMEOUT_MS = 60000;

export class BridgeBrainProvider extends LLMProvider {
  constructor(opts) {
    super();
    this._base = (opts && opts.bridgeBaseUrl) || '';
    this._seq = 0;
    this._cancelPrev = null;
  }

  async respond(userText) {
    const bridge = getBridgeClient(this._base);
    if (!bridge.isOpen) throw new Error('bridge_not_connected');

    // Önceki tur hâlâ bekliyorsa (üst üste konuşma) onu sessizce bırak: sunucu
    // zaten eski turu iptal ediyor; eskisi çözülmeden asılı kalır (hata değil).
    if (this._cancelPrev) this._cancelPrev();
    const mine = ++this._seq;

    return new Promise((resolve, reject) => {
      const parts = [];
      const offs = [];
      let timer = null;
      const cleanup = () => { offs.forEach((o) => { try { o(); } catch (e) {} }); if (timer) clearTimeout(timer); };
      const settle = (fn, val) => { cleanup(); if (this._seq === mine) this._cancelPrev = null; fn(val); };
      this._cancelPrev = cleanup;

      offs.push(bridge.on('sentence', (m) => { parts[m.idx | 0] = m.text; }));
      offs.push(bridge.on('blocked', (m) => settle(resolve, { replyText: String(m.text || ''), emotion: 'neutral', intent: null })));
      offs.push(bridge.on('done', (m) => settle(resolve, {
        replyText: String(m.text || parts.filter(Boolean).join(' ')),
        emotion: 'neutral',
        intent: null,
      })));
      offs.push(bridge.on('close', () => settle(reject, new Error('bridge_closed'))));
      timer = setTimeout(() => settle(reject, new Error('bridge_timeout')), RESPOND_TIMEOUT_MS);

      try { bridge.sendUserText(userText); } catch (e) { settle(reject, e); }
    });
  }
}
