# Q-01 Bağımsız kalite testi raporu

Test eden bu kodu yazmadı. Kendi Playwright betiklerimle (repo testleri kullanılmadı)
kurulu ürünü ve yerel oda servisini oynadım. Ekran görüntüleri repo dışında saklanıyor,
raporda yol yok.

Ortam: macOS, Playwright 1.66.1, Chromium ve WebKit, yerel önizleme (port 4381) ve
yerel oda servisi. Firefox atlandı. Süreler ve sayılar ölçüldü, uydurulmadı.

## Ne denendi

| Alan | Tarayıcı | Boyut | Sayı |
| --- | --- | --- | --- |
| Botlara karşı sonuna kadar oyun | Chromium | 1280x800 | 6 oyun, 6 maç bitti |
| Botlara karşı sonuna kadar oyun | Chromium | 390x844 | 6 oyun, 6 maç bitti |
| Botlara karşı sonuna kadar oyun | WebKit | 1280x800 | 6 oyun, 6 maç bitti |
| Botlara karşı sonuna kadar oyun | WebKit | 390x844 | 3 oyun, 3 maç bitti |
| Aynı cihazda iki kişi | Chromium | 1280x800 | 4 oyun bitti |
| Çevrimiçi 2 kişi (davet linki) | Chromium, WebKit | 1280x800, 390x844 | lobiden maça, sohbet, iki tarafta da yeniden yükleme |
| Çevrimiçi kod + kapı çalma + onay | Chromium | 1280x800 | 1 katılım, 1 maç |
| Misafir ayrıldı / kurucu ayrıldı | Chromium | 1280x800 | 2 senaryo, son hâli görüldü |
| Rövanş, başka oyun, oda kilidi, oyun değiştirme | Chromium | 1280x800 | hepsi denendi |
| Çevrimiçi 3 kişi | Chromium | 1280x800, 390x844 | Kızma Birader ve Renkli Kartlar |
| Sayfalar: ana, ayarlar, kurallar, lisans | Chromium, WebKit | 1280x800 | 4 sayfa + yanlış adresler |
| Klavye, %200 metin, 320 px, koyu tema, azaltılmış hareket, İngilizce | Chromium | çeşitli | aşağıda |
| Çevrimdışı (bir kez çevrimiçi aç, sonra çevrimdışı oyna) | Chromium, WebKit | 1280x800 | 2 tarayıcı, Dama |
| Kural dışı hamle denemeleri | Chromium | 1280x800 | her oyun, 2 tur |

MEASURED: bot maçlarının hepsinde sonuç ekranı görüldü ve kazanan yazısı o oyunun
bitiş koşuluyla uyumluydu (ör. satrançta "Şah mat", tavlada mars açıklaması, Amiral
Battı'da doğrulama yazısı). Kural dışı hamle turlarında yasa dışı hamle kabul edilmedi:
satrançta e2 piyonuna yalnız e3/e4 hedefi çıktı, zar atmadan önce piyon tıklamak hiçbir
şey yapmadı, Amiral Battı'da atılan kare bir daha sunulmadı, Renkli Kartlar'da uygun
kart varken kart çekmek kuraldaki gibi serbestti. MEASURED: çevrimiçi sohbet iki yöne
de gitti, susturma çalıştı (susturulan mesaj görünmedi, sesi açınca geri geldi), iki
taraf da maç ortasında sayfayı yenileyip maça döndü, pes edince iki tarafta da doğru
sonuç ekranı çıktı, rövanş baştan sona çalıştı, misafir ya da kurucu ayrılınca önce
bekleme yazısı çıktı, süre dolunca "Sonuç yok" ekranı geldi, kilitli/o olmayan odaya
giriş reddedildi.

## Bulgular

Engelleyici bulgu çıkmadı.

### Önemli

**Yanlış oyun adresi Kızma Birader açıyor.**
Adımlar: `/play/boyle-oyun-yok` adresine git (ayrıca `/play/checker` denendi).
Beklenen: `/play/CHESS` ve `/play/` adreslerinde olduğu gibi "Bu sayfa yok" yazısı.
Gerçek: sayfa başlığı ve ekranı Kızma Birader lobisi oldu, yanlış adres hiç söylenmedi.
Tekrar: 3 adreste, 2 ayrı çalıştırmada görüldü. MEASURED.
Muhtemel kaynak: `apps/web/src/lib/router/router.ts` oyun adresi ayrıştırması ve
`apps/web/src/catalog/games.ts` oyun listesi.

### Küçük

**WebKit'te her oyun oturumunda CSP stil hatası.**
Adımlar: WebKit ile bir bot maçı aç.
Beklenen: konsol hatasız.
Gerçek: "Refused to apply a stylesheet ... style-src" hatası oturum başına 2 kez;
ekranlar yine de düzgün görünüyordu. Tekrar: 9 WebKit maçının hepsinde. MEASURED.
Muhtemel kaynak: `apps/web/src/lib/connection/service.ts` içindeki CSP
(`style-src 'self'`) ile bileşenlerin eklediği satır içi stiller.

**320 px'te ana sayfadaki resimler sol kenardan kırpılıyor.**
Adımlar: 320x844 boyutunda ana sayfayı aç.
Beklenen: resimler tam görünsün.
Gerçek: oyun resimleri sol kenardan yaklaşık 24 px kesik görünüyor.
Tekrar: 320 px ve 320 px + %200 ayarlarında, 2 kez ölçüldü. MEASURED.
Muhtemel kaynak: ana sayfa kartları ve `apps/web/src/art` altındaki resim düzeni.

**İngilizce modda iki oyun adı Türkçe kalıyor.**
Adımlar: İngilizceye geç, ana sayfa ve kurallar sayfasına bak.
Beklenen: bütün oyun adları İngilizce olsun.
Gerçek: öteki dört oyun çevrilmişken "Kızma Birader" ve "Tavla" Türkçe kaldı.
Tekrar: iki sayfada görüldü. MEASURED.
Muhtemel kaynak: `apps/web/src/lib/i18n.ts` oyun adları.

**"İçeriğe geç" odağı görünmez.**
Adımlar: klavyeyle ilk sekmeye gelip Enter'a bas.
Beklenen: odağın yeri belli olsun.
Gerçek: bütün düğmelerde belirgin odak çerçevesi varken ana bölüme geçince çerçeve yok.
Tekrar: 2 kez ölçüldü. MEASURED.
Muhtemel kaynak: uygulama kabuğunda ana bölümün odak stili.

## Doğrulanamadı

- BLOCKED: gerçek telefonlar ve gerçek ağ. Bütün çevrimiçi testler aynı bilgisayarda,
  yerel sunucuyla yapıldı. WebKit mobilde Kızma Birader, Amiral Battı ve Tavla bot
  maçları süre yüzünden oynanmadı.
- ASSUMED: %200 metin CSS yakınlaştırması ve kök yazı boyutu büyütmeyle denendi; gerçek
  tarayıcı yakınlaştırması değildir. Bu yöntemde Dama tahtasının yatay taşması görüldü
  ama gerçek yakınlaştırmayla doğrulanamadı.
- Renkli Kartlar'da üst üste binen kartların ortasına dokununca dokunuş üstteki karta
  gidiyor; kartın görünen kenar şeridine dokunmak ve ikinci dokunuş çalışıyor. Kusur
  sayılmadı.
- WebKit çevrimdışı denemesinde tek seferlik bir kaynak hatası görüldü, ikincide çıkmadı.
- Rok, en passant ve terfi gibi özel satranç durumları ayrıca üretilip denenmedi.
- Sesler hoparlörle dinlenmedi; yalnız düğmenin kapalı başladığı görüldü.

## Değerlendirme (orkestratör, 2026-12-29)

- Yanlış oyun adresi: düzeltildi, `shell.spec.ts` içinde testi var.
- WebKit CSP hatası: ürün hatası değil. MEASURED: konsol, Playwright ekran görüntüsü alana kadar boş; stili Playwright ekliyor.
- 320 px resimleri: masanın kenarından taşma onaylanmış tasarımın parçası (390 px'te de öyle). Aynı ekranda son tahtanın yazar adına bindiği görüldü ve düzeltildi.
- İngilizcede Tavla artık "Backgammon". "Kızma Birader" özel ad olarak kalıyor.
- "İçeriğe geç" sonrası ana bölümde çerçeve olmaması bilinçli; sonraki sekme ilk düğmeye gider.
