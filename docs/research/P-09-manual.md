# P-09 · Sunucusuz manuel bağlantı

**MEASURED · ortam.** 2026-12-28, tek macOS 27.2.1 (26B131) arm64 cihaz, Node 24.24.0, pnpm 11.29.1, Playwright 1.66.1, headless Firefox 162.0.1 ve Chromium 161.0.8219.4. Firefox için macOS profil dizinleri hazırlandı. Varsayılan deneyde WebRTC tercihlerine dokunulmadı. Bir tarayıcı çalışırken diğeri kapalıydı. Her hücrede yeni eş bağlantıları, aynı tarayıcı içinde paralel çalıştı.

## Gecikme deneyi

**MEASURED.** `node packages/network/browser/manual-delay.mjs` komutu STUN kapalıyken, `--stun` eki STUN açıkken çalıştırıldı. Misafirin ICE toplaması bitince başlayan süreyi, kurucunun yanıtı uygulamasından hemen önce ölçtük. Adayları bekletme yönteminde misafir uzak SDP'yi adaylar ve aday bitiş işareti olmadan uyguladı. Kurucu yanıtı girdikten sonra misafir adayları ekledi. Başarı, ICE durumundan bağımsız olarak veri kanalından bir mesajın ulaşmasını gerektirdi. Başarı için yanıt uygulandıktan sonra 12 saniye beklendi.

| Ayar ve yöntem | Firefox | Chromium |
| --- | --- | --- |
| STUN kapalı, 120 sn, adaylar bekletildi | 0/3 bağlandı, 3/3 yanıt öncesi `failed` | 0/3 bağlandı, 0/3 `failed` |
| STUN kapalı, 120 sn, adaylar baştan eklendi | 0/1 bağlandı, 1/1 yanıt öncesi `failed` | 0/1 bağlandı, 0/1 `failed` |
| STUN açık, 120 sn, adaylar bekletildi | 0/3 bağlandı, 3/3 yanıt öncesi `failed` | 3/3 bağlandı, 0/3 `failed` |
| STUN açık, 120 sn, adaylar baştan eklendi | 0/1 bağlandı, 1/1 yanıt öncesi `failed` | 0/1 bağlandı, 0/1 `failed` |

**MEASURED.** STUN kapalı uzun denemede bekletilen üç Firefox misafiri, koşu başlangıcından 5.035–5.036 sn sonra `failed` oldu. Yanıt 120.000–120.001 sn sonra uygulandı. Chromium’da yanıt 120.009–120.010 sn sonra uygulandı ve üç misafirin ICE durumu ölçüm boyunca `new` kaldı. İlk Firefox çalıştırmasının üç ek bekletme koşusu da başarısız oldu. O oturumun Chromium aşaması macOS profil temizleme hatası yüzünden çalışmadı. Yeniden çalıştırmada profil temizleme hatası ölçümü kesmedi. STUN açıkken adayları bekletilen üç Firefox misafiri koşu başlangıcından 5.044–5.045 sn sonra `failed` oldu. Üç Chromium misafiri, 120.010 sn gecikmenin ardından `failed` durumuna geçmeden veri aktardı.

**MEASURED · hızlı karşılaştırma.** Aynı komuta `--quick` ile yaklaşık 100 ms gecikme verildi. Her tarayıcı ve hücre için üçer bağımsız eş bağlantısı denendi.

| Ayar ve yöntem | Firefox | Chromium |
| --- | --- | --- |
| Varsayılan, STUN kapalı, adaylar baştan eklendi | 0/3 bağlandı | 0/3 bağlandı |
| Varsayılan, STUN kapalı, adaylar bekletildi | 0/3 bağlandı | 0/3 bağlandı |
| Varsayılan, STUN açık, adaylar baştan eklendi | 0/3 bağlandı | 0/3 bağlandı |
| Varsayılan, STUN açık, adaylar bekletildi | 3/3 bağlandı | 3/3 bağlandı |
| Laboratuvar ayarları, STUN kapalı, adaylar baştan eklendi | 3/3 bağlandı | 3/3 bağlandı |
| Laboratuvar ayarları, STUN kapalı, adaylar bekletildi | 3/3 bağlandı | 3/3 bağlandı |

**ASSUMED · ürün kararı.** Mod deneysel. Misafir kurucunun yanıtı girdiğini öğrendiğinde adayları serbest bırakır. Bu, ikinci bir kod alışverişi gerektirmez. STUN isteğe bağlı ve varsayılan olarak kapalıdır.

## Eş kimliği ve maç

**ASSUMED · ADR-0008 yorumu.** Doğrudan WebRTC bağlantısının kimliği, özel olarak paylaşılan kodda yer alan DTLS parmak izinden gelir. Açılan bağlantıda misafir, imza anahtarını kurucuya bildirir. Kurucu, ayrı bir anahtarla kadroyu imzalar. Misafir bu kadro anahtarını ve kurucunun oyuncu anahtarını kendi bağlantısından öğrenir. Her misafir aynı kadroyu, oyunu ve ayarları görüp aynı START'a imza verir. Kurucu, üç veya dört kişilik masada diğer misafir anahtarlarına kefildir. Oyun, P-04 `Match` ve mevcut START sertifikası ile açılır. START'a hazırlık ve geçici bağlantı durumu yalnızca doğrudan kanalda iletilir. Maç yeni epoch kabul etmez. Kalıcı bağlantı kaybında masa kapanır ve bilinen sertifikalı sonuç korunur.

**ASSUMED · kod ve API.** `MASA1.` kodu sıkıştırılmış ikili alanlar, CRC-32 ve değiş tokuş kimliği taşır. Gelen SDP, izin verilen alanlardan yeniden kurulur. Kod sınırı 2.400 ASCII karakter, aday sınırı 16, davet ömrü 15 dakika. Davet ve yanıt kodları kalıcı depoya yazılmaz. Yerel maç kayıtları P-04 deposunu kullanır. `ManualSession`, yapılandırma ve durum tipleri, hata kodları ve deneysel bayrak `@masa/network` üzerinden dışarı açılır. Arayüz sözleşmesi `packages/network/src/manual/README.md` dosyasındadır.

## Ürün testi ve QR boyutu

**MEASURED.** `corepack pnpm test:e2e packages/network/browser/manual.spec.ts --workers=1 --reporter=list,json`. Aynı Mac ve tarayıcı sürümleri, R-02 laboratuvar ayarları, STUN kapalı. Chromium ve Firefox'ta 2, 3 ve 4 koltuklu altı maç sonuçlandı. Her iki tarayıcıda birer dört kişilik maçta, bir misafirin sekmesi kapanınca kurucu ve kalan misafirler yarıda kalma durumuna geçti. Sekiz test geçti, dört Playwright WebKit testi atlandı. Sayfalar yüklendikten sonra sekiz test boyunca 0 HTTP isteği ve 0 WebSocket bağlantısı gözlendi. Bağlantıyı uygulama, kodu ikinci kez girme, kendi daveti ve başka koltuğun yanıtı da aynı testlerde kontrol edildi.

**MEASURED.** Sonuçlanan altı maçın 24 ASCII davet/yanıt kodu. Chromium 164–165 bayt (12), Firefox 257 bayt (12). **SOURCED.** Bu boyutlar tek QR'a sığar. Bayt modunda ve M hata düzeltmesinde Chromium örnekleri sürüm 9'a, Firefox örnekleri sürüm 12'ye sığar. Tabloya erişim 2026-12-28. [DENSO WAVE kapasite tablosu](https://www.denso-wave.com/fsys/en/adcd/download/category/catalog/autoid_products/2022_05.pdf#page=45)

**BLOCKED.** Fiziksel iPhone/Android, stok tarayıcılarla iki ayrı fiziksel cihazda Wi-Fi ve farklı ağlar, QR tarama başarı oranı ve telefon ekranı boyutları bu çalışma ortamında ölçülemedi. Playwright WebKit, R-08'de aday toplayamadığı için P-09 maç testlerinde atlanır.

## Son doğrulama

**MEASURED · 2026-12-29, aynı Mac, `972a8ef`.** `corepack pnpm install --frozen-lockfile`, `corepack pnpm check`, `./scripts/check-zero-cost`, `corepack pnpm test`, `corepack pnpm build` ve `corepack pnpm check:bundle` geçti. Vitest 759 geçti, 1 atlandı.

**MEASURED · tam tarayıcı paketi.** İlk `corepack pnpm test:e2e --workers=1` koşusunda 68 geçti, 11 atlandı ve 17 Firefox testi “Could not find profile folder” hatasıyla başarısız oldu. Son koşu aynı komutu geçici bir `--config` ile çalıştırdı. Bu yapılandırma yalnızca yerel önizleme portunu ve Firefox başlatma ortamındaki `HOME` ile `CFFIXED_USER_HOME` değerlerini değiştirdi. Tek işçide 85 geçti, 11 atlandı ve 0 başarısız oldu. Sekiz P-09 testi geçti, dört Playwright WebKit P-09 testi atlandı.
