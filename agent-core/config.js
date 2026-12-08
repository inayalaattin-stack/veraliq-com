// agent-core/config.js
//
// SINGLE SOURCE OF TRUTH for "which model runs the Digital Human Engine".
// This is the file the spec means by "avatarProvider = 'quicktalk' şeklinde
// config üzerinden değiştirilebilsin" — change a string here, nothing else.
//
// Providers are loaded via dynamic import() so an unused provider's code
// (in particular anam-avatar-provider.js) is never fetched/parsed unless
// something actually selects it — this is what keeps Anam truly OUT of the
// default production path rather than just "unused but still shipped".

export const AGENT_PROVIDER_CONFIG = {
  // 'anam' (kept live on purpose — see note below) | 'mock' (no GPU, always available, for local dev/testing only) | 'quicktalk' | 'musetalk' | 'spatius'
  //
  // GEÇİCİ GERİ ALMA (2026-09-06, canlı bug raporu üzerine): 'spatius'
  // hesabının ücretsiz kredisi tükendi (bkz. free-tier-guard.js'teki
  // "GERÇEK CANLI BUG (2026-09-06)" notu ve widget-runtime.js'in
  // enableTextModeFallback()'ı) — controller.onError HER bağlantı
  // denemesinde "insufficient credits" verip refusePaymentPrompt() ile
  // provider'ı bloke ediyor. Sonuç: index.html + admin.html + portal.html
  // (üçü de AYNI avatar/TTS config'ini paylaşıyor) HİÇBİR ziyaretçide sesli/
  // görüntülü Elif Kaya'yı gösteremiyor, hepsi otomatik metin-moduna
  // düşüyor — ki bu da İmparator'ın "sesli ve yazılı konuşamıyor, tüm
  // ekranlarda aynı cevapları veriyor" şikayetinin kök nedeni budur (metin
  // modunun kendisi çalışıyor, ama önce ~1.5-8sn'lik başarısız Spatius
  // deneme + "Yeniden bağlanıyor" döngüsünden geçiyor, ayrıca hiç ses
  // çıkmıyor). PAYMENTS_ENABLED=false kuralı gereği bu otomatik olarak
  // ödemeye geçilemez (bkz. avatar-pool/free-tier-guard.js başlığı) — kredi
  // Spatius panelinden (app.spatius.ai) manuel yenilenene/yükseltilene ya da
  // self-hosted MuseTalk/QuickTalk (bkz. docs/SELF_HOSTED_DEPLOYMENT.md)
  // hazır olana kadar avatarProvider GEÇİCİ olarak 'mock' + ttsProvider
  // 'webspeech'e alındı: ikisi de ücretsiz, hesap/kota gerektirmiyor, GERÇEK
  // sesli konuşma üretiyor (tarayıcı native TTS) — Spatius'un "insan gibi"
  // görselinden daha kaba/karikatürize ama ÇALIŞIYOR ve anında bağlanıyor
  // (başarısız deneme/bekleme yok). Spatius kredisi geri geldiğinde bu iki
  // satırı 'spatius' / 'googleTranslate'e geri almak yeterli — kod tarafında
  // başka hiçbir değişiklik gerekmiyor (bkz. dosya başındaki "SINGLE SOURCE
  // OF TRUTH" notu).
  //
  // Kept on 'anam' deliberately: the new provider-agnostic pipeline below is
  // merged and ready, but the only zero-GPU avatar available today (Mock)
  // was judged not acceptable for real visitors (too crude/cartoonish for a
  // live site). Anam stays the production avatar until a real photoreal
  // self-hosted avatar (QuickTalk/MuseTalk on a GPU host) is ready to swap
  // in — at that point this one line is the only change needed.
  // 'spatius' PRODUCTION'A ALINDI (2026-08-25, Imparator onayi: "elif kaya
  // yayina al"). Persona: Elif Kaya (gorsel olarak Spatius'un "Clara" kutuphane
  // avatari). Turkce ses kalitesi henuz "gercek insan gibi" seviyesinde degil
  // (bkz. google-translate-tts-provider.js basindaki risk notlari) — Imparator
  // bunu bilerek "simdilik turkce destegi koymayalim, sonra dusunecegim" dedi;
  // yani ses su an ROBOTIK/KLASIK kalitede calisiyor, sessiz DEGIL. Daha iyi
  // bir ucretsiz/GPU'suz Turkce TTS bulununca burada sadece ttsProvider
  // degisecek, avatarProvider ayni kalacak.
  // 2026-09-06 itibariyle Spatius kredisi tükendiği için YUKARIDAKI GEÇİCİ
  // GERİ ALMA notuna bakın — bu iki satır şu an 'mock' / 'webspeech'.
  avatarProvider: 'spatius',
  // 'googleTranslate' ZORUNLU eşleşme: 'spatius' provider'i speak() icinde
  // gercek bir audioBuffer bekliyor (yoksa throw ediyor) ve orchestrator.js
  // bu hatayi sessizce yutuyor — yani 'webspeech' ile birlikte kullanilirsa
  // Elif Kaya gorunur ama HICBIR SES CIKMAZ (sessiz/bozuk production). Bu
  // yuzden 'spatius' secili oldugu surece ttsProvider da 'googleTranslate'
  // olmali. Kalite notu: klasik/robotik (insan gibi degil) — bkz.
  // google-translate-tts-provider.js basindaki 4 maddelik risk notu.
  // (avatarProvider 'mock' olduğu sürece bu kısıtlama uygulanmaz —
  // MockAvatarProvider herhangi bir TTS ile çalışır, bkz. yukarıdaki GEÇİCİ
  // GERİ ALMA notu.)
  ttsProvider: 'googleTranslate',
  // 'webspeech' (default today — free, browser-native) | 'whisper'
  sttProvider: 'webspeech',
  // 'faq' (default today — free, deterministic, no API key) | 'openai' | 'anthropic'
  llmProvider: 'faq',

  // When a self-hosted GPU service is selected (chatterbox/whisper/quicktalk/musetalk),
  // this is the base URL of YOUR server (see docs/SELF_HOSTED_DEPLOYMENT.md).
  // Left blank on purpose — filling this in is a deploy-time decision, never a
  // hard-coded secret, and nothing in this repo should silently point at a
  // stranger's server if it's left empty.
  selfHostedBaseUrl: '',

  // Separate from selfHostedBaseUrl on purpose: the LLM proxy (worker-llm/,
  // holding ANTHROPIC_API_KEY/OPENAI_API_KEY server-side — see
  // anthropic-provider.js's header comment) is a small Cloudflare Worker,
  // not your GPU machine. Using one shared URL for both would break the
  // moment avatar/tts/stt point at a GPU server while llm points at Claude.
  llmBaseUrl: '',

  // 'bridge' avatar + 'bridge' llm sağlayıcılarının konuştuğu VERALIQ Avatar
  // Köprüsü'nün (brain/ sunucusu) https adresi — bkz. docs/AVATAR_BRIDGE_INTEGRATION.md.
  // Varsayılan sağlayıcılar DEĞİŞMEDİ; 'bridge' yalnızca index.html'e
  // `?avatar=bridge` ile girildiğinde seçilir (bkz. widget.js). Bu adresi
  // doldurmak, _headers'taki CSP connect-src'ye AYNI origin'i (https:// ve
  // wss://) eklemeyi gerektirir, yoksa tarayıcı bağlantıyı sessizce engeller.
  bridgeBaseUrl: 'https://avatar.veraliq.com',
};

const LOADERS = {
  avatar: {
    mock: () => import('./avatar-providers/mock-avatar-provider.js?v=3').then((m) => m.MockAvatarProvider),
    quicktalk: () => import('./avatar-providers/quicktalk-avatar-provider.js?v=3').then((m) => m.QuickTalkAvatarProvider),
    musetalk: () => import('./avatar-providers/musetalk-avatar-provider.js?v=3').then((m) => m.MuseTalkAvatarProvider),
    anam: () => import('./avatar-providers/anam-avatar-provider.js?v=3').then((m) => m.AnamAvatarProvider),
    // Ücretsiz Avatar Havuzu — 1. sağlayıcı (Elif Kaya persona'sı, Spatius'un
    // "Clara" adlı kütüphane avatarını kullanıyor). Bkz. dosyanın
    // başındaki durum notu: production'a bağlanması için önce Spatius
    // hesabı + avatar-id + session-token worker'ı gerekiyor.
    spatius: () => import('./avatar-providers/spatius-avatar-provider.js?v=4').then((m) => m.SpatiusAvatarProvider),
    // VERALIQ Avatar Köprüsü (Gemini beyni + ses + MuseTalk dudak senkronu).
    // llmProvider 'bridge' ile BİRLİKTE seçilmeli (aynı oturumu paylaşırlar).
    bridge: () => import('./avatar-providers/bridge-avatar-provider.js?v=1').then((m) => m.BridgeAvatarProvider),
  },
  tts: {
    webspeech: () => import('./tts-providers/webspeech-tts-provider.js?v=3').then((m) => m.WebSpeechTTSProvider),
    chatterbox: () => import('./tts-providers/chatterbox-tts-provider.js?v=3').then((m) => m.ChatterboxTTSProvider),
    googleTranslate: () => import('./tts-providers/google-translate-tts-provider.js?v=4').then((m) => m.GoogleTranslateTTSProvider),
  },
  stt: {
    webspeech: () => import('./stt-providers/webspeech-stt-provider.js?v=3').then((m) => m.WebSpeechSTTProvider),
    whisper: () => import('./stt-providers/whisper-stt-provider.js?v=3').then((m) => m.WhisperSTTProvider),
  },
  llm: {
    faq: () => import('./llm-providers/faq-sales-brain-provider.js?v=3').then((m) => m.FaqSalesBrainProvider),
    openai: () => import('./llm-providers/openai-provider.js?v=3').then((m) => m.OpenAIProvider),
    anthropic: () => import('./llm-providers/anthropic-provider.js?v=3').then((m) => m.AnthropicProvider),
    // Avatar Köprüsü'nün beyni (cümle akışı; konuşma sesi/görüntüsü 'bridge' avatar'dan).
    bridge: () => import('./llm-providers/bridge-brain-provider.js?v=1').then((m) => m.BridgeBrainProvider),
    // "VERALIQ Admin AI" (admin.html) — platform-genelinde, salt-okunur,
    // deterministik worker-portal sorguları. Bkz. admin-widget.js.
    adminAssistant: () => import('./llm-providers/admin-assistant-brain-provider.js?v=3').then((m) => m.AdminAssistantBrainProvider),
    // "Şirket Yönetim Asistanı" (portal.html) — şirkete özel (JWT ile
    // tenant-izole), deterministik worker-portal sorguları. Bkz. portal-widget.js.
    companyAssistant: () => import('./llm-providers/company-assistant-brain-provider.js?v=3').then((m) => m.CompanyAssistantBrainProvider),
  },
};

/**
 * Instantiates the four providers named in `config` (defaults to
 * AGENT_PROVIDER_CONFIG). Each provider class is dynamically imported so
 * switching providers never pulls in code for the ones you didn't pick.
 * @param {Partial<typeof AGENT_PROVIDER_CONFIG>} [overrides]
 */
export async function createProviders(overrides) {
  const cfg = Object.assign({}, AGENT_PROVIDER_CONFIG, overrides || {});

  const avatarLoader = LOADERS.avatar[cfg.avatarProvider];
  const ttsLoader = LOADERS.tts[cfg.ttsProvider];
  const sttLoader = LOADERS.stt[cfg.sttProvider];
  const llmLoader = LOADERS.llm[cfg.llmProvider];

  if (!avatarLoader) throw new Error('Unknown avatarProvider: ' + cfg.avatarProvider);
  if (!ttsLoader) throw new Error('Unknown ttsProvider: ' + cfg.ttsProvider);
  if (!sttLoader) throw new Error('Unknown sttProvider: ' + cfg.sttProvider);
  if (!llmLoader) throw new Error('Unknown llmProvider: ' + cfg.llmProvider);

  const [AvatarCls, TTSCls, STTCls, LLMCls] = await Promise.all([
    avatarLoader(), ttsLoader(), sttLoader(), llmLoader(),
  ]);

  return {
    avatar: new AvatarCls({ baseUrl: cfg.selfHostedBaseUrl, bridgeBaseUrl: cfg.bridgeBaseUrl }),
    tts: new TTSCls({ baseUrl: cfg.selfHostedBaseUrl }),
    stt: new STTCls({ baseUrl: cfg.selfHostedBaseUrl }),
    llm: new LLMCls({ baseUrl: cfg.llmBaseUrl, bridgeBaseUrl: cfg.bridgeBaseUrl }),
    config: cfg,
  };
}
