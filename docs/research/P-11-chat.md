# P-11 · Özel oda sohbeti

2026-12-29 · Darwin arm64, Node 24.24.0, pnpm 11.29.1. MEASURED yerel testleri, ASSUMED tasarım kabullerini gösterir.

## Mimari ve güvenlik incelemesi için sözleşme

**ASSUMED** — ADR-0002 uyarınca oda hizmetine ve özel odadaki arkadaşlara güveniyoruz. Sohbet için ek olarak yıldızın merkezindeki oyuncunun mesajları doğru ilettiğini varsayıyoruz. Konuk, yalnızca kendi bağlantısının koltuk numarasıyla yazabilir. Merkez, göndereni bağlantıyla karşılaştırır. Diğer konuklar iletilen mesajı yalnızca merkezden kabul eder. Ad, alıcının oda listesinden gelir. Aynı görünen adı seçmek mümkündür. Dürüst olmayan merkez başka birinin adına yazabilir, metni değiştirebilir, tekrarlayabilir, saklayabilir ya da seçtiği kişilere iletebilir. Oyun imzaları sohbeti kapsamaz. Sohbet oyun kararı veya kanıtı sayılmaz.

**ASSUMED** — `Session.say(text)` yerel kabulü bildirir. Teslim onayı yoktur. `SessionOptions.onChat` bir `{seat, name, text}` veya ziyareti temizlemek için `null` alır. Ağ öğesi bir adet 03 baytı ve UTF-8 JSON biçiminde `[seat, text, [[seat, connection], …]]` taşır. Çevrimiçi üyeler koltuk sırasındadır. Alıcı tam eşleşme arar. Üyelik değişirken mesaj kaybolabilir. Geçmiş aktarımı ve tekrar gönderim yoktur. Oyun öğeleri önce işlenir. Sohbet hiçbir maç kaydına, sertifikaya ya da hizmet günlüğüne girmez.

**MEASURED** — `corepack pnpm exec vitest run packages/network/src/chat.test.ts apps/web/src/lib/connection/chat.test.ts` ile dört test. Sınırlar koltuk başına kayan 10 saniyede dört mesaj, 200 Unicode kod noktası, öğe başına 1100 bayt ve sayfada son 100 mesaj. Denetim ve çift yönlü yazı denetim karakterleri ayıklanır. Susturma yalnızca o sayfada sonraki mesajları gizler. Ayarlardan kapatma geçmişi siler. Merkezde bu iki seçim de diğer oyuncular arasındaki iletimi sürdürür.

## Aktarıcı ve kota

**ASSUMED** — ADR-0006 ve ADR-0007 bütçeleri korunur. Doğrudan bağlantıda sunucu trafiği eklenmez. Aktarıcıda her hedef için en çok sekiz öğe bekler. Hazır oyun paketine yalnızca boş alana sığan tam öğeler eklenir. Boşta 450 ms sonra tarayıcı bir grup gönderebilir. Oyun gönderimi araya girerse grup düşebilir. Aktarım başına en çok on ayrı grup sonrasında yalnızca boş alana ekleme sürer. Böylece oyunun dakikadaki 120 gönderim hakkından düşülmez. Paylaşılan ağın fiziksel gecikmesi için garanti yoktur.

**ASSUMED** — İstemciden odaya giden mevcut ikili çerçevede gönderen yer tutucusu 254 ayrı grubu, 255 normal trafiği belirtir. Hizmet alıcıya gerçek koltuğu yazar. 254 yalnızca etkin kirada iletilir. Kira açamaz, yenileyemez, oyunun 300 hakkını tüketemez. Oda ömründe 40 ayrı grup için ilk oda bloğunun üç yedek DO isteğinden ikisi ayrılır. Oda yalnızca mevcut trafik sayaçlarında kalan hakkı tutar. Metin, yeni satır, zamanlayıcı veya yeni uç nokta yoktur. Sınır üstü denemeler mevcut reddedilen paket bütçesinden düşer. Değiştirilmiş bir istemci şifreli bir paketi normal trafik gibi işaretleyebilir. Hizmet içeriğe bakmaz ve mevcut kötüye kullanım sınırları geçerlidir. Eski hizmet 254 değerini reddeder. Sürüm geçişinde önce hizmetin bu işareti anlaması gerekir.

**MEASURED** — `node experiments/r06-cost/model.mjs` bir çalıştırmada 40 ek giriş için 2 DO isteği, 0 ek HTTP, 0 ek satır ve 0 ek kira hesapladı. **ASSUMED** 50 ms/olay ile 2 saniye oda bütçesi içinde. **MEASURED** — `corepack pnpm exec vitest run workers/signaling/src/relay.test.ts -t "idle batches"` yerel workerd üzerinde bir odada 300 normal çerçeve, boşta gönderimler ve uyku sonrası tek kira. **BLOCKED** — Gerçek sağlayıcı aktif süresi ve fiziksel telefon testi için uzak ortam ve cihaz kullanılmadı.

## Tek cihazda Yakala!

**ASSUMED** — Klasik kuralda kartını duyurmayan oyuncu dışındaki her etkin oyuncu bir sonraki normal hamleden önce yakalayabilir. Tek cihazda devir sırasında el gizlidir ve etkin bir görüntüleyen yoktur. Düğmeye kimin bastığını belirleyemeyiz. Cihazı elinde tutan kişi başkası adına davranabilir ve herkes aynı anda düğmeye erişemez. Bu nedenle devir ekranına koltuk seçimi eklemedik. Yerel oyunda eli açılan oyuncu yakalayabilir. Çevrimiçi oyuncular kendi koltuklarından sıra dışı yakalayabilir. Kural paketi değişmedi.
