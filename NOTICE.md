# Hikaye Kitabı Atölyesi

İnternetsiz çalışan çocuk hikaye kitabı uygulaması. Tek dosya: `index.html`.

Fırça animasyonu ve Clawd karakteri şu açık kaynak projelerle yapıldı (hepsi dosyanın içine gömülüdür):

- [Claude Animation Base](https://github.com/JohnHeibel/ClaudeAnimationBase): MIT, © 2026 John Heibel (Clawd karakteri, fırça/kâğıt motoru)
- [p5.brush](https://github.com/acamposuribe/p5.brush): MIT, © Alejandro Campos Uribe
- [p5.js](https://p5js.org): LGPL-2.1
- Yazı tipleri (Baloo 2, Grandstander, Mali, Patrick Hand): SIL Open Font License

## ✨ Yapay Zeka ile Resim Yap (isteğe bağlı, internet ister)

Çizimden, görselden veya tariften masal resmi yapar. Uygulama `supabase/functions/ai-image` sunucu fonksiyonunu çağırır; o da [fal.ai](https://fal.ai) üzerindeki FLUX.1 Kontext modelini kullanır. fal.ai anahtarı yalnızca sunucuda (`FAL_KEY` gizli değeri) durur. Günlük sınır: kişi başı 15, toplam 200 resim (`AI_DAILY_LIMIT`, `AI_GLOBAL_LIMIT` ile değiştirilebilir). Yapılan resim kitabın içine kaydedilir, sonra internetsiz açılır.
