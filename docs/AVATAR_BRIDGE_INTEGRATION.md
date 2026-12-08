# VERALIQ Avatar Köprüsü — Siteye Entegrasyon (2026-12-09)

Elif Kaya'nın yeni "köprü" modu: Gemini beyni + ses + Kaggle GPU'da MuseTalk dudak
senkronu (PC'deki `brain/` sunucusu, Cloudflare tüneli arkasında). Varsayılan avatar
**değişmedi**; köprü yalnızca `https://veraliq.com/?avatar=bridge` ile açılır.

## Eklenen / değişen dosyalar
- `agent-core/bridge/bridge-client.js` — ortak WS oturumu (POST /session + /ws/client).
- `agent-core/avatar-providers/bridge-avatar-provider.js` — idle videoyu canvas'a çizer, gelen klipleri sırayla oynatır (`#agentVideo` DOM'u değişmedi).
- `agent-core/llm-providers/bridge-brain-provider.js` — köprü beynini LLMProvider sözleşmesine bağlar.
- `agent-core/config.js` — `bridge` yükleyicileri + `bridgeBaseUrl`.
- `agent-core/widget.js` — `?avatar=bridge` bayrağı (adres URL'den alınmaz, config'ten gelir).
- `assets/elif-bridge-idle.mp4` — bekleme videosu (köprüdeki `idle_F.mp4` ile aynı olmalı).
- `_headers` — CSP `connect-src`'ye köprü origin'i (https + wss).

Sesli-only kuralı korundu: yazı kutusu / altyazı yok; mikrofon + tarayıcı STT.

## Yayın adımları (sen yaparsın)
1. `brain/.env` içinde `ALLOWED_ORIGINS` şunları içermeli: `https://veraliq.com,https://www.veraliq.com` (şu an zaten kabul ediliyor — test edildi).
2. Köprü + tünel + Kaggle motoru çalışırken: `git add -A; git commit; git push` (Cloudflare Pages otomatik deploy).
3. Test: `https://veraliq.com/?avatar=bridge` → "Görüşmeyi Başlat" → onay → "Görüşmeye Katıl".

## Bilinen sınırlar (dürüst durum)
- Tünel adresi kalıcı: `https://avatar.veraliq.com` (Cloudflare adlı tüneli `veraliq-avatar`). PC'de çalışmalı: `cloudflared tunnel --no-autoupdate run --url http://localhost:8000 veraliq-avatar`. PC kapanır / tünel durursa avatar kapalıdır; adres aynı kalır.
- Ses şu an **edge-tts** (robotik, test için). Gemini Sulafat sesi ücretli anahtar ister.
- Kaggle oturumu eninde sonunda kapanır; motor kapalıyken widget "kullanılamıyor / yeniden bağlanıyor" gösterir (yazılı yedek yok).
- Açılış selamı yok: Elif, ziyaretçi konuşana kadar susar.
- `company_data.txt` hâlâ örnek şablon; gerçek şirket verisi girilmeli.
- InsightFace/LivePortrait lisansı ticari kullanıma uygun değil (PoC); KVKK/aydınlatma metni gözden geçirilmeli (ses → tarayıcı STT/Google, metin → Gemini).
- Test edilen: yerel sitede (localhost:8080) gerçek köprü + Kaggle motoru ile tam tur (düşünme → konuşma → dinleme) ve söz kesme; STT sahte olarak taklit edildi (gerçek mikrofon denenmedi). Canlı veraliq.com üzerinde denenmedi.
