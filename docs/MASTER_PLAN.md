# P2P Parti Oyunları Platformu — Master Proje Planı

**Sürüm:** 1.1 — 28 Aralık 2026 (bağlayıcı sıfır maliyet kısıtı eklendi)  
**Hazırlanma amacı:** T3 Code orkestrasyonu için teknik şartname, ürün tasarımı ve görev yürütme sözleşmesi.  
**Proje sahibi:** Arda Karabacak (frudotz)  
**Durum:** Önerilen başlangıç mimarisi; Faz 0 ile ölçülüp doğrulanacak.  
**Proje adı:** Henüz belirlenmedi. Kodda geçici olarak `party-platform` kullan.

> Bu doküman ana orkestratöre verilecek tek kaynak niteliğindedir. Bölüm 1’deki görev sözleşmesi uygulanmalı, teknik varsayımlar test edilmeli, kalan belirsizlikler ADR veya karar kaydı olarak tutulmalıdır. Burada bir teknolojiye verilen öncelik, ölçümle doğrulanmadan kesin performans garantisi değildir.

## 0. Bağlayıcı kısıt: sıfır işletim maliyeti

Proje sahibinin 28 Aralık 2026 tarihli talimatı. **Bu bölüm belgenin geri kalanından üstündür**; ücretli hizmetlerin ileride değerlendirilebileceğini söyleyen her ifade geçersizdir.

- Aylık işletim maliyeti kesin olarak 0 TL'dir. Bu bir hedef değil, değiştirilemez gereksinimdir.
- Barındırma: GitHub Pages, Cloudflare Pages veya Workers Static Assets. Backend: yalnız Workers Free ve ücretsiz planda kullanılabilen Cloudflare servisleri.
- Yasak: Workers Paid; ücretli TURN, SFU, VPS, veritabanı, SaaS veya API; ödeme yöntemi isteyip aşımda fatura üretebilen her hizmet; otomatik plan yükseltme; kullanıma bağlı ücretlendirme.
- Zorunlu olamaz: ücretli alan adı, sürekli açık kişisel cihaz, TURN.
- Mimari: P2P-first, local-first, static-first, serverless. Kurallar, fizik, botlar, görselleştirme ve durum işleme tarayıcıda çalışır.
- Cloudflare yalnız şunları yapar: oda oluşturma ve katılım, WebRTC signaling, oturum doğrulama, en az oda metadata'sı, P2P kurulamadığında kota kontrollü WebSocket Relay.
- Relay ücretsiz kotada güvenle sürdürülemiyorsa geçici olarak kapanır. Signaling sunucusu gerektirmeyen manuel SDP/ICE modu da geliştirilir ve sınırları kullanıcıya açıkça yazılır.
- Kullanıcı veya trafik artışı hiçbir koşulda maliyet doğurmaz. Kota dolarken yeni oda ve relay kısılır; doğrudan P2P maçlar, yerel oyun, botlar ve statik site mümkün olduğunca çalışır. Yetersizlikte ücretli plan değil, optimizasyon, özellik kısıtı veya kontrollü kesinti seçilir.
- Aynı Cloudflare hesabındaki diğer projelerin kotayı paylaştığı varsayılır. Uygulama sayaçları tek başına fatura güvencesi sayılmaz; güvence sağlayıcının ücretsiz plan sınırıdır.

Uygulama: ADR-0006, ADR-0007, ADR-0008.

## İçindekiler

1. Orkestrasyon talimatı ve hedefler
2. Ürün kapsamı, kullanıcı deneyimi ve oyun portföyü
3. Teknik mimari ve depo yapısı
4. Ağ protokolü, oda yaşam döngüsü ve bağlantı kurtarma
5. Oyun SDK’sı, otorite modeli ve gizli bilgi
6. Oyunlara özgü geliştirme gereksinimleri
7. Arayüz, mobil uyumluluk ve erişilebilirlik
8. Güvenlik, gizlilik ve hile modeli
9. Cloudflare / GitHub Pages dağıtım ve maliyet kontrolü
10. Test, performans ve kabul kriterleri
11. Fazlar, iş paketleri ve bağımlılıklar
12. T3 Code organizasyonu, model politikası ve çalışma kuralları
13. Risk kaydı, karar kapıları ve teslimat
14. Resmî teknik kaynaklar

---

## 1. Orkestrasyon talimatı ve hedefler

### 1.1 Ana görev

Sen, açık kaynaklı ve tarayıcı tabanlı bir çok oyunculu masa/parti oyunu platformunun baş mimarı ve orkestratörüsün. Projeyi yalnızca bir tasarım konsepti olarak bırakma. Araştır, prototiple, ölç, güvenli mimariyi seç, bağımsız iş paketlerine ayır, geliştir, test et ve belgelenmiş bir şekilde teslim et. Yönettiğin ajanlar bu dosyayı ürün ve teknik kapsam sözleşmesi olarak kullanmalı.

- Platform Windows, macOS, Linux, Android ve iOS üzerinde modern tarayıcılardan oynanabilir olmalı; mobil ve masaüstü arayüzler aynı oyun durumunu kullanmalı.
- Oyunlar mümkün olduğunca doğrudan WebRTC P2P veri kanalları üzerinden iletişim kurmalı.
- Statik frontend Cloudflare Pages ve GitHub Pages ile uyumlu kalmalı. Oda/signaling hizmeti ayrı ve taşınabilir olmalı.
- Zorunlu hesap, ücretli VPS, sürekli çalışan kişisel bilgisayar veya sürekli çalışan Mac mini gerektirmemeli.
- Ücretsiz kota içinde çalışacak şekilde tasarla; ücretsiz kotayı aşmama ve otomatik ödeme engelleme mekanizmaları tasarımın parçası olmalı.
- Oyuncu tek bağlantıdan misafir olarak girip oda içinde farklı oyunlara geçebilmeli.
- Oyun kuralları UI ve ağ katmanından bağımsız, sürümlü, test edilebilir modüller olmalı.
- Bütün oyunlar için bot/yerel mod mümkün olduğu ölçüde desteklenmeli; desteklenmeyen modlar katalogda doğru gösterilmeli.
- Özgün görsel kimlik kullan. Tescilli oyunların ticari isimlerini, hazır tahtalarını, kart tasarımlarını, soru bankalarını, metinlerini veya grafiklerini kopyalama. Geleneksel oyunların genel kurallarını ve özgün tasarlanmış aynı türdeki oyunları tercih et.
- Kullanıcı deneyiminde reklam, takipçi/analitik SDK’sı, hesabı zorunlu kılma veya karanlık desenler başlangıçta bulunmasın.

### 1.2 Başlangıç kararları ve yetki

| Konu | Varsayılan karar |
|---|---|
| Depo | Tek Git monorepo; varsa mevcut proje korunur, yoksa yerel çalışma alanında başlanır |
| Uygulama | TypeScript + Svelte + Vite, statik SPA |
| Oyun ağı | WebRTC DataChannel; ayrı WebSocket signaling |
| Asıl hedef | Hesapsız, özel arkadaş odaları, P2P-first |
| Otorite | Açık bilgi oyunlarında doğrulanabilir host; gizli bilgi oyunlarında açıkça belirtilen güvenilir dağıtıcı veya sunucu otoritesi |
| Veri tabanı | MVP’de hesap DB’si yok; oda metadata’sı için SQLite Durable Object |
| Ücretli servis | Yasak (bölüm 0) |
| Marka / lisans | Geçici isim; kod lisansı önerisi MIT veya Apache-2.0, nihai seçim proje sahibine ait |
| Dağıtım | Yerel ve önizleme otomatik olabilir; herkese açık üretim yayını açık onay gerektirir |

Bu kararların teknik alternatifi varsa kısa ADR yaz, PoC sonucu ile öner. Kullanıcının isteğini değiştiren, harcama doğuran, veri toplayan veya geri dönüşü zor kararları sessizce uygulama. Normal geliştirmede her küçük komut için onay isteme; mevcut güvenlik/izin kurallarını aşma.

### 1.3 MVP ve kapsam dışı

**MVP:** Katalog, özel oda, misafir kimliği, oda kodu/link, hazır olma, 2–4 oyuncu, oyun seçimi, yeniden bağlanma, temel yazılı sohbet, yerel oynama, Kızma Birader türü özgün yarış oyunu, dama, satranç, Amiral Battı türü özgün filo oyunu ve özgün renk/sayı kart oyunu. İlk sürümde her oyunun kapsamı kurallar dokümanında kilitlenir.

**Sonraki sürümler:** Tavla, klasik Okey, 101, Mahjong, bilardo, özgün bilgi/fetih ve emlak/ticaret oyunları; arkadaş grubu kupaları; sesli sohbet; açık oda eşleştirmesi.

**Başlangıçta yok:** Gerçek para, ödül/çekiliş sistemi, global rekabetçi sıralama, ücretli mağaza, kullanıcı üretimli herkese açık içerik, yerel cihazda barındırılan zorunlu sunucu, mikroservis şişkinliği, zorunlu OAuth.

---

## 2. Ürün kapsamı ve oyun portföyü

### 2.1 Kullanıcı akışı

1. Ana sayfadan bir oyun seç veya doğrudan davet linkini aç.
2. Takma ad ve isteğe bağlı yerel avatar seç; oda kur veya odaya katıl.
3. Oda kodunu/linkini kopyala, mobilde QR göster; oyuncular hazır olsun.
4. Host oyun kuralı ve modunu seçsin; bütün katılımcılar aynı `gameId`, `rulesVersion` ve ayarları onaylasın.
5. Bağlantı kurulumu sırasında kısa ve anlaşılır durum göstergesi göster: bekleniyor / doğrudan / aktarım / bağlanamadı.
6. Oyun başlayınca sadece gerekli masa ve kontroller görünsün. Oyun sırasında sohbet gizlenebilir.
7. Bağlantı kesilirse uygun modda duraklat, geri dönme hakkı ver, gerekiyorsa güvenli host devri uygula.
8. Sonuç ekranında rövanş, oyun değiştir veya odayı terk et. Misafir oturumu silinmediyse aynı koltuk geri alınabilsin.

### 2.2 Katalog ve geliştirme kapsamı

| ID (geçici) | Oyun | Oyuncu | Ağ sınıfı | Faz |
|---|---|---:|---|---|
| race-board | Özgün zar/piyon yarış oyunu (Kızma Birader türü) | 2–4 | Açık bilgi / tur | 2 |
| checkers | Türk daması veya uluslararası dama; sürüm ayrı | 2 | Açık bilgi / tur | 2 |
| chess | Standart satranç | 2 | Açık bilgi / tur | 2 |
| fleet | Özgün gizli filo/ızgara tahmin oyunu | 2 | Gizli bilgi / tur | 2 |
| color-cards | Özgün renk/sayı ve aksiyon kart oyunu | 2–6 | Gizli bilgi / tur | 2 |
| backgammon | Tavla | 2 | Açık bilgi / zar | 3 |
| okey | Klasik Okey | 4 | Gizli bilgi / taş | 3 |
| okey-101 | 101 Okey | 4 | Gizli bilgi / taş | 3 |
| mahjong | Mahjong; tek tanımlı varyant | 4 | Gizli bilgi / taş | 3 |
| trick-cards | Batak/Pişti gibi geleneksel modüller | 2–4 | Gizli bilgi / kart | 3 |
| pool | 8-top bilardo, özgün masa/grafik | 2 | Fizik + tur | 4 |
| trivia-territory | Özgün bilgi ve bölge hakimiyeti oyunu | 2–6 | Tur / süre / gizli cevap | 4 |
| trade-city | Özgün şehir ekonomisi ve mülk/ticaret oyunu | 2–6 | Tur / ekonomi | 4 |
| draw-guess | Çiz ve tahmin et | 3–12 | Çizim akışı / süre | 5 |
| social-deduction | Özgün sosyal çıkarım oyunu | 5–12 | Gizli rol / süre | 5 |

Sonradan: Mangala, Reversi türü disk çevirme, Domino, Dokuz Taş, kelime türetme, isim-şehir, mini golf, masa hokeyi. Bunlar taahhüt edilen MVP değildir.

### 2.3 Oyunların özgünlüğü

- Renk kart oyunu için farklı deste yapısı, aksiyon kombinasyonları, puanlama ve görseller tasarla; mevcut markalı oyunun tam kural/deste kombinasyonunu kullanma.
- Bilgi/fetih için özgün harita veya soyut bölge grafiği, farklı risk/ödül mekanizması ve lisanslı/özgün soru bankası oluştur.
- Emlak/ticaret için özgün şehir planı, kategori ve ekonomik olaylar; örneğin açık artırma, kaynak yönetimi, ortak yatırımlar veya modüler harita. Mevcut ticari tahtanın dizilimini, özel karelerini, isimlerini, kartlarını ve ekonomisini kopyalama.
- Geleneksel oyun varyantları için kaynakları araştır, tek bir kurallar tanımı seç, farklı ev kurallarını ayrı seçenekler olarak sürümle.
- Bütün üçüncü taraf varlıkları ve kütüphaneleri `THIRD_PARTY_NOTICES.md` ve SBOM'a kaydet. Hakları belirsiz görsel, font veya müzik kullanma.

---

## 3. Teknik mimari

### 3.1 Katmanlar

```mermaid
flowchart TD
  CDN[CF Pages / GitHub Pages: statik frontend]
  W[Cloudflare Worker: oda API ve signaling]
  D[Room Durable Object: üyelik ve otorite epoch]
  T[Ücretsiz STUN: NAT adresi keşfi]
  A[Tarayıcı A: host veya oyuncu]
  B[Tarayıcı B: oyuncu]
  C[Tarayıcı C: oyuncu]
  CDN --> A
  CDN --> B
  CDN --> C
  A <-. WSS .-> W
  B <-. WSS .-> W
  C <-. WSS .-> W
  W <--> D
  A <== DataChannel ==> B
  A <== DataChannel ==> C
  A <-. ICE .-> T
  B <-. ICE .-> T
  C <-. ICE .-> T
```

**Kontrol düzlemi:** HTTPS + WSS; üyelik, seat lease, presence, SDP/ICE yönlendirme, davet, oturum yetkilendirme, geçerli host epoch.  
**Oyun düzlemi:** WebRTC DataChannel üzerinden hamle, durum, ACK, anlık olaylar; normal doğrudan bağlantıda Worker oyun paketlerini taşımaz.  
**Aktarım:** Doğrudan yol kurulamazsa kota sınırlı WebSocket Relay (ADR-0006). Relay kapalıysa veya kota yoksa kullanıcıya gerçek hata, tekrar deneme, manuel bağlantı ve yerel oyun sun. TURN kullanılmaz.  
**Yerel düzlem:** Aynı Game SDK ile LocalTransport; İnternet olmadan bot/hotseat mümkün olan oyunlar.

Salt statik GitHub Pages tek başına otomatik oda keşfi/backendi sağlayamaz. Signaling ayrı Worker URL’sine bağlanır; alternatif olarak kullanıcıların SDP offer/answer ve ICE bilgilerini manuel taşıdığı ileri düzey mod araştırılabilir. Manuel mod genel ağlar arasında TURN olmadan çalışmayı garanti etmez.

### 3.2 Teknoloji seçimleri

| Alan | Öneri ve koşul |
|---|---|
| Dil / monorepo | TypeScript strict; pnpm workspaces; gerekmedikçe Nx/Turborepo yok |
| UI | Svelte 5 + Vite; CSS değişkenleri ve tasarım tokenları; Tailwind isteğe bağlı |
| Görselleştirme | Çoğu sıraya dayalı oyun DOM/CSS/SVG; ağır grafik/PixiJS sadece gerektiğinde |
| Fizik | Bilardo için Rapier 2D WASM veya özel hafif deterministik motor; benchmark ile karar |
| Ağ | Tarayıcı native WebRTC; signaling adapter; Worker + SQLite Durable Object |
| Şema | Zod, Valibot veya benzer doğrulayıcı; tek shared protocol kaynağı |
| Depolama | IndexedDB, gerektiğinde native API wrapper; localStorage yalnız hassas olmayan tercihler |
| Bot | Saf TypeScript; pahalı hesap Web Worker'a; gerekirse lisansı uygun WASM |
| Test | Vitest, property-based test (fast-check aday), Playwright, gerçek telefon |
| CI/CD | GitHub Actions, Wrangler, lockfile ve sabitlenmiş sürüm/commit |
| PWA | Manifest, service worker, yalnız statik varlık cache; online modu offline sanma |
| Gözlem | Opt-in anonim metrikler veya yerel debug paneli; PII/log minimizasyonu |

Faz 0'da aday paketlerin güncel durumu, boyutu, bakımı, lisansı ve browser desteği kanıtlanmalı. Sürümleri şu dokümandan tahmin etme; doğrula, dependency lock oluştur. Rust/WASM sadece ölçülen gereksinim varsa eklenmeli; bütün platformu WASM'a taşımak amaç değildir.

### 3.3 Depo yapısı

```text
party-platform/
  apps/
    web/                     # statik SPA/PWA, katalog ve oda UI
  workers/
    signaling/               # ayrı Worker, Room Durable Object
    authority/               # opsiyonel ileri faz; güvenilir oyun otoritesi
  packages/
    game-sdk/                # saf TypeScript sözleşmeleri
    game-engine/             # reducer, replay, clock, state hash, rng
    protocol/                # mesaj şemaları, sürümleme, hata kodları
    network/                 # WebRTC, LocalTransport, relay adapter
    lobby/                   # oda state machine ve istemci
    ui/                      # tasarım tokenları ve ortak bileşenler
    storage/                 # IndexedDB / cache / migrations
    bot-sdk/                 # bot interface ve worker adapter
    physics/                 # yalnız ihtiyaç duyan modüller
    i18n/                    # TR + EN, key doğrulaması
    test-fixtures/           # ortak deterministik senaryolar
  games/
    race-board/
    checkers/
    chess/
    fleet/
    color-cards/
    backgammon/
    okey/
    okey-101/
    mahjong/
    pool/
    trivia-territory/
    trade-city/
  docs/
    adr/                     # ADR-0001...
    research/                # kaynak ve ölçümler
    games/                   # kurallar, varyantlar, threat model
    protocol/                # sözleşme ve uyumluluk
    runbooks/                # test, deploy, incident ve rollback
    qa/                      # cihaz ve bağlantı test raporları
  .github/workflows/
  AGENTS.md
  README.md
  SECURITY.md
  CONTRIBUTING.md
  THIRD_PARTY_NOTICES.md
```

Bağımlılık yönü: oyun modülleri SDK'ya, UI SDK'nın public view'ına, network protokole bağımlı. SDK hiçbir framework, Cloudflare SDK'sı, DOM veya network bağımlılığı içermez. Oyunlar birbirinin internal dosyalarını import etmez. API/IDL değişiklikleri mimar ve güvenlik incelemesinden geçer. Oyun manifestleri statik ve lazy import edilebilir; runtime arbitrary JavaScript eklentisi yok.

### 3.4 Oyun manifesti ve katalog sözleşmesi

Her manifest: gameId, displayNameKey, descriptionKey, version, rulesVersion, minPlayers, maxPlayers, supportedModes, hiddenInformation, turnModel, migrationPolicy, orientationPreference, assetBudget, moduleLoader. Katalog manifestten üretilir. Desteklenmeyen late join, bot ya da hotseat modunu UI'da aktif gösterme.

---

## 4. Ağ protokolü ve oda yaşam döngüsü

### 4.1 Topoloji

- 2–8 oyunculuk sıraya dayalı odalarda host-star: her oyuncu host ile bağlantı kurar, host yalnız geçerli olayları fan-out eder. Host bant genişliği ve güven modeli açıkça belgelenir.
- İki oyuncuda tek DataChannel bağlantısı yeterli. Full mesh N(N−1)/2 bağlantı gerektirir; varsayılan yapma. Host-star N−1 bağlantı gerektirir. Mesh sadece ayrı PoC ve fayda varsa (örn. küçük ses grubu) aç.
- 8–12 kişilik sosyal oyunlar ileri fazda; daha büyük oda için relay/sunucu otoritesi ayrı ölçek testi ister.
- Reliable ordered kanal: hamle, onay, kontrol, kritik snapshot.
- Unordered ve kısmi güvenilir kanal: çizim/önizleme/hareket gibi kaybolabilir veri; final çizim veya fizik sonucu güvenilir kanalda kesinleştirilir.
- Kanallara message size cap, chunk reassembly cap, `bufferedAmount` backpressure, queue timeout ve slow-peer politikası koy. Başlangıç hedefi normal hamle ≤4 KiB, frame ≤16 KiB; gerçek negotiated maximum altında kal.
- ICE/STUN URL’lerini konfigürasyondan al, host adaylarını/logları ölçüm amacıyla saklama. ICE restart, perfect negotiation, glare önleme ve bounded exponential backoff + jitter.

### 4.2 Oda API taslağı

| İşlem | Endpoint | Davranış |
|---|---|---|
| Oda oluştur | POST /v1/rooms | Rastgele roomId, okunabilir kısa kod, invite token; host koltuğu |
| Katıl | POST /v1/rooms/:code/join | Invite veya oda şifresi, rate limit, üyelik kontrolü |
| Bağlan | WSS /v1/session | Kısa ömürlü tek kullanımlık ticket; Origin/üyelik doğrulama |
| Relay | WSS oturumu içinde | Yetkili aktif oturum, bütçe kirası, mesaj sınırı (ADR-0007) |
| Geri dön | POST /v1/resume | Rotasyonlu resume capability ile koltuk geri alma |
| Ayrıl | POST /v1/leave | Lease iptal veya gönüllü host devri |
| Sağlık | GET /health | Sürüm + hazır olma; secret/oda bilgileri yok |

API taslağıdır; Faz 1'de OpenAPI/JSON Schema ve auth kararları yazılmadan kesin kabul edilmez. Kısa kod tek başına gizli oda için güvenlik sırrı olmasın. 128 bit veya üstü yüksek entropili invite/session token kullan. Linkte mümkünse fragment ile capability taşı, ilk API çağrısında POST body ile gönder ve adres çubuğundan temizle. Loglarda query/token/SDP/ICE/redaction zorunlu. WebSocket ticket tek kullanımlı ve kısa ömürlü; gerekiyorsa ilk mesajda kimlik doğrulama ile katı süre/payload sınırı. Browser WebSocket'in özel Authorization header kısıtını tasarıma dahil et.

### 4.3 Mesaj zarfı

```ts
type Envelope = {
  protocolVersion: number
  roomId: string
  matchId: string
  epoch: number
  senderId: string
  messageId: string
  seq: number
  kind: string
  payload: unknown
}
```

İstekler için `expectedRevision`, onaylar için `actionId`, commit için `revision`, `stateHash`, opsiyonel minimal hata kodu. `senderId` pakette yazdığı için güvenilir değildir; bağlantının doğrulanmış kimliğinden eşleştir. Her hamle idempotent, monotonic revision, yetkili epoch ve legal move doğrulamasından geçer. Bilinmeyen sürüm/mesaj reddedilir. Eski epoch'tan gelen hamle/finalizasyon kabul edilmez.

Mesaj türleri: HELLO, ROSTER, READY, GAME_CONFIG, START, OFFER, ANSWER, ICE, ACTION_PROPOSE, ACTION_COMMIT, ACTION_REJECT, ACK, SNAPSHOT_REQUEST, SNAPSHOT, PRESENCE, HOST_TRANSFER, RESUME, GAME_OVER, CHAT, PAUSE. Signaling mesajları ile oyun mesajlarını ayrı allowlist'te tut. Oyun mesajları default olarak signaling'den geçmez.

### 4.4 Durum makineleri

Oda: CREATED → LOBBY → NEGOTIATING → PLAYING → PAUSED/RECONNECTING → PLAYING → FINISHED → LOBBY veya CLOSED.  
Koltuk: RESERVED → CONNECTED → READY → IN_GAME → DISCONNECTED → RESUMED veya EXPIRED.  
Bağlantı: NEW → SIGNALING → ICE_CHECKING → DIRECT/RELAYED → DEGRADED → RECONNECTING → FAILED/CLOSED.

- Oyun başlamadan bütün zorunlu oyuncular hazır ve aynı rulesVersion ile uyumlu.
- Yeni oyun yeni matchId, revision=0 ve farklı RNG bağlamı kullanır; önceki mesajların replay'i geçmez.
- MVP özel odalarda oda açıkken bile geç katılım yalnız seyirci olarak, izinliyse. Gizli bilgi seyirciye aktarılmaz.
- Oda ve lease TTL config ile belirlenir (başlangıç: 30 dk boş oda, 2 dk geri dönme süresi; gerçek kullanım ve maliyet ölçümüyle ayarlanır).
- Oyun sırasında signaling koparsa mevcut P2P kanal çalışabiliyorsa oyun devam edebilir; yetki devri için signaling gerekir. Eski host geri döndüğünde epoch kontrolü yapılır; split-brain önlenir.

### 4.5 Host migration ve yeniden bağlanma

Açık bilgi modunda host ayrılırsa önce input'u dondur. Son ortak kabul edilmiş revision/hash üzerinde kalan oyuncuları uzlaştır. Durable Object atomik bir lease/epoch değişimi ile tek yeni host seçsin. Yeni host snapshot + event log doğrular, tüm oyuncularla bağlantı kurar; onay sonrası devam et. Oda sahibi (moderasyon) ve oyun otoritesi (state) ayrı roller. Çatışmalı state varsa rollback yalnız ortak checkpoint'e; güvenli checkpoint yoksa kontrollü bitir. Signaling yokken otomatik ayrı host seçip iki oyunu yürütme.

Gizli bilgi modunda host'un tüm deste/elleri bildiği bir trust-host yöntemi, host devri ile güvenli biçimde tüm sırları yeni bir oyuncuya aktarmayı garanti edemez. MVP'de gizli bilgi otoritesi koparsa kısa süre duraklat; aynı otorite geri gelmezse maçı sonlandır veya başlangıçta seçilmiş bağımsız güvenilir otorite ile kurtar. İleri fazda çok taraflı kriptografi ancak uzman incelemesi ve PoC ile; sahte güvenlik iddiası yok.

---

## 5. Game SDK, otorite ve kayıt modeli

### 5.1 Saf ve deterministik çekirdek

```ts
interface GameModule<State, Action, View, Config> {
  manifest: GameManifest
  create(config: Config, context: InitContext): State
  validate(state: State, action: Action, ctx: ActionContext): Validation
  reduce(state: State, event: ValidatedEvent): State
  project(state: State, viewer: Viewer): View
  result(state: State): GameResult | null
  serialize(state: State): Uint8Array
  deserialize(data: Uint8Array): State
}
```

Bu, ortak interface ADR'si için taslak; türleri, hata sözleşmesini, public/private state ayrımını Faz 1'de tamamla. `create` ve `reduce` sistem saati, Math.random, DOM, network veya implicit global state kullanmaz. Zaman ve random input otoriteden tipli olay olarak gelir. Canonical serialization ve hash formatı sürümlenir. Float kullanımı gerekiyorsa belirli kuantizasyon ve fizik stratejisi tanımla.

- Hamleler sadece intent'tir; UI sonucu kendisi uydurmaz. Otorite legal move ve sıra doğrular.
- `project` varsayılan deny yaklaşımıyla oyuncuya özel görünüm üretir; UI, renderer, bot ve spectating code gerçek private state'i alamaz.
- Açık bilgi: bütün oyuncular committed event'leri bağımsız replay ve doğrulama yapabilir.
- Gizli bilgi: tam state sadece seçilen dağıtıcı/otoriteye; her istemci sadece kendi elini ve public state'i alır. Herkese full snapshot yayınlayıp CSS ile gizleme kesinlikle yasak.
- Public state hash, özel el/deste verisi için doğrudan düşük entropili tahmin edilebilir hash değildir. Gizli commitment gerekiyorsa salt/nonce ve protokol tanımı şart.
- Event log periyodik checkpoint + son olaylar şeklinde sınırlandırılır. Local replay yalnız ilgili oyuncunun izinli bakış açısını saklar. Sırları içeren loglar export edilmez.

### 5.2 Otorite seçim tablosu

| Mod | Güven | Kullanım |
|---|---|---|
| LocalAuthority | Tek cihaz | Bot/hotseat; gizli el için ekran devri |
| PeerAuthority | Host kuralları uygular, açık bilgi doğrulanabilir | Arkadaş odası, satranç, tavla |
| TrustedDealer | Ev sahibi veya bağımsız servis tam gizli state'i bilir | Okey/kart; güven sınırı kullanıcıya gösterilir |
| ServerAuthority | Bağımsız Worker/DO kuralları yürütür | Güvenilmeyen oyuncular, ileride rekabetçi mod |
| Cryptographic multi-party | Araştırma konusu, MVP dışı | Güvenilir dağıtıcısız gizli bilgi ancak kanıtla |

Commit-reveal ortak zar/seed üretiminde tek oyuncunun sonucu seçmesini zorlaştırır: domain-separated commit, nonce, reveal deadline, abort politikası, sıra sabitleme, transcript. Son açıklayan oyuncunun sonuç aleyhine çıkınca oyunu iptal etmesi (selective abort) hâlâ mümkündür. Ayrıca ortak açık seed, kart destesini herkesin bilmesine neden olabilir; gizli deste için kullanma. Dağıtıcının CSPRNG ile karıştırması güvenilir dağıtıcı varsayımını ortadan kaldırmaz. Hile önleme ve RNG iddiaları güven modeline göre yazılır.

### 5.3 Saat ve botlar

Otorite deadline ve geçerli süreyi yönetir; istemci sadece kalan zamanı tahmin eder. Saat senkronizasyonu, gecikme toleransı, ağ kopması ve pause politikası kurallarda açık olur. Botlar View üzerinden aynı action API'sini kullanır; rakibin elini görmez. Bot hesaplaması UI thread'i bloklamamalı; Web Worker, timeout, seeded test ve zorluk seviyesi. Ağ kopan kişiyi botla değiştirme yalnız oda başında onaylanan kurallarda. Rekabetçi mod ayrı güvenlik kararına bağlı.

## 6. Oyunlara özgü geliştirme gereksinimleri

Her oyun için `docs/games/<id>.md` dosyası oluştur: varyant, özgünlük ve kaynak, oyuncu sayısı, başlangıç durumu, legal actions, sıra/alarm kuralları, bitiş/beraberlik, public/private alanlar, bot, yeniden bağlanma, test vektörleri, UI wireframe, erişilebilirlik. Kural metinleri kendi kelimelerimizle yazılır. Tüm test vektörleri koddan bağımsız beklenen sonuç içermeli.

### 6.1 Zar/piyon yarışı ve dama

- Yarış: özgün geometrik tahta ve hareket/etkileşim sistemi, zar/seed doğrulama, güvenli alanlar, çarpışmalar, bitiş sınırı, geçersiz hamle, oyundan ayrılma. 2–4 oyuncu ve botlarla tam maç bitmeli.
- Dama: Türk daması veya seçilen diğer varyant; hareket yönleri, zorunlu alma, zincir alma, terfi, beraberlik ve kazanma durumları. Varyantlar birbirine karıştırılmasın.
- Klavye ile hücre seçimi, renk dışında semboller, mobilde yanlış hedefe dokunmayı azaltan seçim/iptal.

### 6.2 Satranç ve filo oyunu

- Satranç: yasal hareket, şah/şah mat, pat, rok, en passant, terfi, tekrar ve elli hamle gibi bitiş kuralları; zaman kontrolü. Açık kaynak kural motoru araştır (`chess.js` aday; lisansı ve güncelliği teyit et). Motor/AI gerekiyorsa ayrı indirilen worker; lisans koşullarını kontrol et.
- Filo: özgün grid/filo teması, yerleştirme, doğrulama, isabet/ıskalama, sıra, bitiş ve teslim. Rakip yerleşimini ilk snapshot'ta verme; gerekirse kurulum commitment + oyun sonrası doğrulama ile manipülasyon tespitini araştır. Bu, tüm yalan yanıtları oyun sırasında otomatik engellemez.

### 6.3 Renk kartları ve kart oyunları

- Özgün renk/sayı kart oyunu için tasarımcı ayrı bir GDD üretir. Kart türleri, deste dağılımı, eylem kombinasyonları, tur/çekme kuralları ve skor sistemi ürün sahibi tarafından onaylanır.
- Otorite karıştırma/dağıtma/çekme/atılan kart doğrulaması, deste tükenmesi ve yeniden karıştırmayı yönetir.
- Test: her kartın unique kimliği, toplam kart envanteri korunur, iki elde aynı kart yok, rakibin kart içeriği ağ/log/cache/DOM'da bulunmaz.
- Batak/Pişti varyantları için koz, ihale, taş/kart alma ve puanlama ayrı kural modülleridir.

### 6.4 Tavla, Okey, 101 ve Mahjong

- Tavla: geçerli zar kullanım sırası, çift zar, kırık taş, toplama ve hamle zorunlulukları. Başlangıç varyantında ekstra turnuva kuralları opsiyonel. Zar tekrarlanamaz/rollback ile seçilemez.
- Klasik Okey: dizilim ve grup doğrulama, gösterge/okey/sahte okey kuralları, dağıtım, çekme/atma, bitiş ve puanlama. Çift bitiş gibi seçenekler açık rulesVersion.
- 101: açma eşiği, seri/grup, çift açma seçeneği, işleme, okey değişimi ve ceza hesabının seçilmiş geleneksel varyantı; edge-case matrisi ve örnek eller.
- Mahjong: önce tek varyantı seç (örn. Riichi ya da sade Hong Kong yaklaşımı; Faz 3 kararı). Duvar, açık set, sıra dışı claim önceliği, beraberlik, el geçerliliği ve skor kuralı. Farklı varyantları tek skor tablosunda birleştirme.
- Taş oyunlarında drag-and-drop yanında tap-to-select alternatif, büyük taşlar, otomatik/manuel diz, yatay/dikey telefon, cihaz içi düzen (başka oyunculara gönderilmez). Hiçbir gizli taş yanlış oyuncuya verilemez.

### 6.5 Bilardo

Bilardo diğerlerinden farklı bir simülasyon problemidir. Basit 2D 8-top ile başla; orijinal geometrik masa, bant, cepler, toplar ve fizik parametreleri. Önce vuruş, sürtünme, çarpışma, cep tespiti, fauller ve sıra kuralları. Yeni kural ve varyantlar sonra eklenir.

Seçenek A: otorite vuruşu simüle eder, doğrulanmış son durumu ve gerektiğinde düşük frekanslı snapshot yayımlar; diğer oyuncular interpolasyon ile animasyonu oynatır. Seçenek B: ortak fixed timestep ve deterministik kuantize simülasyon (platformlar arası eşitlik kanıtlanmalı). İkisini PoC ile karşılaştır; varsayılan A, çünkü farklı tarayıcıların float/physics çıktıları birebir eşit olmayabilir. İstemci `SHOT_INTENT` ile açı, güç, varsa efekt gönderir; fizik state'ini keyfi değiştiremez. Otorite vuruşu bir kez kabul eder ve bitiş snapshot'ını commit eder. Aiming preview kayıplı kanal, kesin vuruş reliable. 30–60 FPS görsel hedefi, simulation timestep ayrı; mobil düşük kalite modu. Oyun arka plandayken gereksiz render durur.

### 6.6 Bilgi ve bölge hakimiyeti

Özgün oyun: oyuncular soyut haritada komşu bölgeler, kaynak ve bilgi sorularıyla kontrol kurar. Özgün strateji katmanı (örn. risk/ödül, keşif ve savunma kaynakları) ve süre kuralları GDD'de tanımlanır. Soru paketi: id, dil, konu, seviye, seçenekler, doğrulanmış cevap, açıklama, kaynak ve kullanım lisansı, son inceleme tarihi. Güncel bilgi soruları geçerlilik süresine sahip olmalı. Çoktan seçmeli benzer seçenekler ve hata raporlama mekanizması. Doğru cevapları soru paketiyle istemciye göndermek hileye açıktır; güvenilmeyen odada soruyu/cevabı bağımsız otorite yönetir. Arkadaş modunda güven varsayımı gösterilir. MVP'de AI ile canlı soru üretmek zorunlu değil, doğrulanmış yerel paket tercih edilir.

### 6.7 Şehir ekonomisi ve emlak/ticaret

Özgün mekanikler önerisi: modüler şehir bölgeleri, açık artırma, talep/arz, kira yerine yatırım getirisi ve etkinlik döngüsü, sınırlı kaynak, ortak yatırım/ittifak. Kopya marka kartları, tahta düzeni, özel kareler veya metinler yok. Kısa maç (15–25 dakika hedefi), oyuncu sırası, teklif kabul mekanizması, envanter/para conservation, borç ve bitiş. Eşzamanlı teklif yarışını otorite seri hale getirir, geçersiz alışverişi atomik reddeder. Tüm para yalnızca oyun içi sanal puandır; gerçek paraya dönüşüm yok. Bot ekonomisi ve uzun maç simülasyonu ile deadlock, erken runaway leader ve dominant stratejiler tespit edilir.

---

## 7. UI/UX ve cihaz uyumluluğu

### 7.1 Görsel yön

Özgün koyu-antrasit temel, sade tipografi, oyuncu avatarları ve oyunlara özgü renkler. Masaüstünde katalog kartları, oda paneli ve büyük oyun alanı; mobilde tek kolon, bottom sheet ve erişilebilir oyun kontrolleri. Gereksiz rozet, açıklamalar, hareketli arka plan, bağımlı dekorasyon yok. Varsayılan oyun görselleri özgün, mümkünse hafif raster/vektör dosyaları. Tasarım kaydı ve lisans bilgisi saklanır.

### 7.2 Ekranlar

- Ana sayfa: oyun kataloğu, arama, oyuncu sayısı filtresi, yerel/online göstergesi, Oda kur/Katıl.
- Özel oda: kod, link/QR, oyuncular, koltuklar, seçili oyun ve varyant, hazır ol, bağlantı kalitesi, oda sahibi yetkileri.
- Oyun ekranı: masa/saha, sıra, skor ve aksiyonlar; seyirci/sohbet ayarları. Masaüstü ve mobilde farklı layout fakat aynı state.
- Sonuç: skor, rövanş, oyun değiştir, odaya dön.
- Ayarlar: dil (TR/EN), tema (açık/koyu/AMOLED), ses, azaltılmış hareket, gizlilik/relay tercihi.
- Hata ekranları: oda yok, dolu, sürüm uyuşmuyor, bağlantı kurulamadı, host kaybı, offline.
- Yerel mod: bot/hotseat, ilk yüklemeden sonra mümkün olan oyunlar internetsiz; gizli oyunlarda ekran devri uyarısı.

### 7.3 Responsive gereksinimler

CSS grid/flex, container queries uygun olduğunda, 320–1920+ CSS px. Safe-area-inset, dinamik viewport birimleri, iOS klavye, Android browser chrome, tablet yatay/dikey, touch pointer cancellation, scroll/overscroll. Masa ölçeği küçük ekranlarda okunamayacak kadar küçülmemeli; uygun pan ve zoom yalnız gerektiğinde. İdeal minimum 44×44 CSS px dokunma alanları, kontrast ve focus-visible, renk körlüğü için şekil/etiket, ekran okuyucuya hamle bildirimleri ve reduced motion. Bütün ana akışlar klavye ve dokunma ile tamamlanmalı. WCAG 2.2 AA hedefi, otomatik araç + manuel denetimle.

### 7.4 PWA ve önbellek

Manifest ve platforma uygun ikonlar, statik shell cache, lazy game asset cache, sürüm uyumlu update. Oyun ortasında service worker zorla yenilemez; güncelleme lobide önerilir. API, secret, ticket, manuel bağlantı kodu, özel el veya dinamik room response cache edilmez. Offline katalog ve yerel oyun çevrimiçi oyun davranışını taklit etmez. iOS Safari/PWA arka plan askıya alma koşullarında sürekli bağlantı garantisi verme.

---

## 8. Güvenlik, gizlilik ve hile modeli

### 8.1 Tehdit envanteri ve kontroller

| Tehdit | Kontrol / sınır |
|---|---|
| Room code tahmini ve enumerasyon | Yüksek entropili invite, kısa kod rate limit, generic hata, TTL |
| Oda dışından signaling | WSS Origin kontrolü, ticket/member eşleştirme, sadece aynı odaya mesaj |
| Kimlik sahteciliği | Server-issued session capability, seat lease, bağlantı kimliği ile doğrulama |
| Replay / duplicate / split brain | matchId, unique actionId, sequence, revision, epoch, atomik lease |
| Gizli state sızıntısı | Per-viewer projection, private logs off, data channel routing ve adversarial test |
| Manipüle edilmiş host | Açık oyunlarda replay/checkpoint; gizli oyunlarda güven sınırını açıkla veya bağımsız authority |
| Zar / shuffle manipülasyonu | Verifiable randomness uygun yerde; CSPRNG trusted dealer; selective abort sınırı |
| XSS, chat injection | Text-only chat, HTML sanitize, CSP, escaped output, izinli asset origin |
| CSRF / token sızıntısı | Origin ve CORS allowlist; cookie kullanılıyorsa CSRF; no-referrer; URL temizleme |
| Payload flood, CPU/memory DoS | Şema, byte/count/depth, timeouts, bounded queues, rate limits |
| Relay kötüye kullanımı | Yalnız oda üyesi, oda başına mesaj kirası, boyut ve hız sınırı, günlük bütçe, kapatma anahtarı |
| IP gizliliği | Doğrudan P2P'de peer ağ metadata'sı görülebilir; kota izin verirse yalnız relay seçeneği, SDP/log minimizasyonu |
| Paket/CI supply chain | Lockfile, pin, dep audit, SBOM, secret scanning, least-privilege Actions |
| Oda sahibi abuse | Kick/lock; kullanıcıya açıklanmış kurallar; ileride block/report; IP ban tek çözüm değil |

CSP varsayılan olarak self; connect-src yalnız bilinen API ve gerekiyorsa doğrulanmış endpoint; inline script ve eval ihtiyacını azalt. GitHub Pages özel response header esnekliğinin sınırlı olabileceğini doğrula; yalnız meta CSP'nin sağlayamadığı başlıkları belgeleyip production için CF Pages tercih et. HTTPS/WSS şart; WebRTC DTLS şifrelemesi transport güvenliği sağlar, uçların dürüstlüğünü veya kişinin gerçek kimliğini kanıtlamaz.

### 8.2 Privacy-by-design

Misafir adı/yerel avatar dışında zorunlu kişisel bilgi yok. Hesap yoksa kalıcı kullanıcı profili merkezi DB'de tutulmaz. Oda metadata minimum (id, üyelik, lease, TTL, roller). IP/SDP/ICE adresi, chat ve gizli hamleler default telemetry'de yok. Yerel depoda tercih/replay için silme butonu; paylaşılabilir replay eylemi açık onaylı. Gizlilik bildirimi P2P IP görünürlüğünü, üçüncü taraf relay'i ve servis sağlayıcı loglarını anlatmalı. Açık oda ve kullanıcı raporları başlamadan moderasyon/gizlilik gereksinimleri ayrıca netleşsin. Gerçek para yok.

### 8.3 Güvenli geliştirme

Secret yalnız secret store veya gitignored local env. `.env.example` sahte değer içerir. Frontend build variable'ları public kabul edilir. Credential'ları prompt'a veya log'a dökme. Dev/preview/prod ayrı binding ve API. Bağımlılık taraması ve threat model her phase gate'te güncellenir; HIGH/CRITICAL açık varsa release engellenir veya belgeli risk onayı gerekir. Üretim hesabında ücretli özellik, limitsiz relay ve kalıcı kayıt açma yetkisi yok.

---

## 9. Dağıtım ve maliyet modeli

### 9.1 Statik barındırma: Workers Static Assets, Cloudflare Pages veya GitHub Pages

- Vite static build `dist/`; GitHub project Pages için base path desteği ve hash routing veya doğrulanmış 404 fallback. CF Pages için root path ve SPA fallback. Her ikisinde doğrudan link, refresh, davet ve asset yolları test edilir.
- Signaling Worker ayrı deploy edilir; Pages projesi içinde Durable Object sınıfı deploy edilmez. Pages Function gerekirse ayrı Worker'a binding yapabilir. GitHub Pages aynı API'ye cross-origin allowlist ile ulaşır.
- `PUBLIC_SIGNALING_URL`, `PUBLIC_APP_ORIGIN`, public feature flags; Worker anahtarları yalnız Worker secrets.
- GitHub Pages koşulları ile ticari kullanım sınırları doğrulanmalı; ileride ticari hizmet gerekiyorsa CF tarafı ve şartlar yeniden değerlendirilir.
- Worker/DO WebSocket Hibernation API: session attachments + minimum persisted room metadata, idle duration azaltma, alarm TTL cleanup, gereksiz per-second server heartbeat yok. Hibernation sonrası state reconstruction zorunlu test.
- Yerelde signaling adapter, Wrangler dev ve network integration; staging için ayrı DO namespace. Alternatif self-host signaling için adapter interface + dokümante protokol; production V1'de ayrı Node server zorunlu değil.

### 9.2 Kota ve parasal risk

28 Aralık 2026 araştırma referansları: Cloudflare Pages statik asset istekleri Function çalışmadığı zaman ücretsiz/sınırsız olarak açıklanıyor; Workers Free günlük 100.000 istek kotası bildiriliyor. Durable Objects Free için SQLite backend kullanılabilir; DO istek, duration ve storage limitleri ayrıca ölçülür. Realtime TURN FAQ 1.000 GB aylık ortak SFU/TURN ücretsiz egress ve aşımda 0,05 USD/GB bildiriyor. Hesap uygunluğu, ödeme şartları, her kota ve mesaj muhasebesi deployment gününde resmî dokümanlardan tekrar onaylanmalı. Kotaların var olması sıfır faturayı garanti etmez.

Ölçülecek:
- Oda başına create/join/ICE/signaling/reconnect çağrıları; inbound WebSocket mesaj sayısı ve sağlayıcının billing dönüşümü.
- DO active duration, storage read/write ve alarm çağrıları; aktif oda sayısı ile çarpım.
- Relay mesaj sayısı, aktif süresi ve bağlantı oranı ve sesli sohbet dahil değilken/dahilken ayrı ölçüm.
- CDN request değil Function invocation sayısı; statik route'ları Function scope dışında bırak.
- 70/85/95% kota alarmı/önlemi; yüksek eşikte yeni room ve relay kirası kontrollü kısıtlanır (mevcut oyunlara öncelik).
- Sağlayıcının gerçek hard cap, bütçe alarmı ve yetki modelini doğrula. Uygulama içi sayaç ve kill switch gerçek provider hard cap yerine geçmez. Sıfır harcama sağlayıcı planıyla garanti edilemeyen hiçbir hizmet kullanılmaz.

Tahmini kapasiteyi test olmadan uydurma. Formül: günlük oda ≈ kullanılabilir istek kotası / ölçülen ortalama oda maliyeti; DO duration/storage ve relay bütçesinden gelen en düşük sınır geçerli. Relay formülü: günlük relay bütçesi (mesaj) / (hamle başına mesaj × hamle). Aylık bütçe tahmini, worst-case ve rate limit raporu hazırlanır. Senaryo: 10 / 100 / 1.000 eşzamanlı oda; yüksek ölçek gerçek hesap üzerinde izin olmadan yük testi yapılmaz, yerel/mock ve örneklemle simüle edilir.

### 9.3 CI/CD

PR: format, lint, typecheck, unit, property, integration, production build, bundle budget, license/security scan, Playwright smoke. Main merge sonrası immutable artifact (commit SHA), preview deploy yalnız yetki varsa. Production onaylı environment, minimum scope token, ayrı secret'lar; rollback önceki frontend/Worker artifact ve uyumlu protocol. DO schema migration backward compatible; yeni protokol eski client ile desteklenmiyorsa oda başlatma bloklanır, devam eden oda zorla kırılmaz. PWA cache invalidation ve rollback test edilir. Fork PR'da production secrets açılmaz.

---

## 10. Test, ölçüm ve kabul kriterleri

### 10.1 Asgari test stratejisi

- **Unit:** her oyunun legal/illegal hamleleri, başlangıç, bitiş, varyant, state projection ve invalid action.
- **Property/fuzz:** envanter korunması, invalid move state'i değiştirmemeli, duplicate komut tek etki, aynı event+seed aynı state, sıralama/round invariants. Başlangıç hedefi kritik invariant başına ≥1.000 üretilen senaryo; fail seed kaydet.
- **Integration:** offer/answer, ICE candidate sırası, timeout, duplicate SDP, two joins, full room, host lease yarışması, DO hibernation, TTL, token expiry, rate limit.
- **E2E:** iki ayrı browser context ile oda oluştur, link aç, tam oyun, rövanş ve oyun değiştir. 4 oyunculu gizli bilgi senaryosu. Chrome, Firefox, WebKit; Android Chrome ve iOS Safari gerçek cihaz doğrulaması (emülasyon gerçek cihaz kanıtı sayılmaz).
- **Fault injection:** Wi-Fi→hücresel, bağlantı kesme/yeniden kurma, CGNAT, WPA/kurumsal proxy benzeri kısıt, relay-only, manuel mod, kota dolması, IPv4/IPv6 ve mixed, packet loss/jitter, sekme arka planı, host refresh/close.
- **Security:** spoofed sender, invalid epoch, private room bypass, expired token, oversized JSON, chat XSS, malformed SDP/ICE, relay flood, gizli kart/taşların ağ frame ve storage/log içinde bulunmaması. Yalnız kendi test ortamında.
- **UI/Accessibility:** 320/360/390/768/1024/1440/1920 px, landscape, zoom %200, klavye, touch, screen reader, reduced motion, TR uzun metinler.
- **Soak:** en az 1 saat aktif tur oyunları, 30 dk fizik, yeniden bağlanma tekrarları; heap büyümesi, orphan peer connection ve event listener temizliği.
- **Build:** GitHub Pages subpath ve Cloudflare root path, PWA offline bootstrap, update sırasında match bozulmaması.

### 10.2 Başlangıç performans bütçesi (hedef, ölçüm sonucu değil)

| Metrik | İlk hedef / ölçüm koşulu |
|---|---|
| İlk route JS | ≤180 KiB gzip, oyun motorları hariç; build raporu |
| Katalog + ortak kritik asset | ≤350 KiB compressed, font ve görsel ayrı rapor |
| Sıraya dayalı oyun chunk | ≤150 KiB gzip hedef; satranç motoru gibi opsiyonel ağır modül ayrı |
| LCP | ≤2,5 sn hedef, seçilmiş orta sınıf mobil + tanımlı ağ profili |
| INP | ≤200 ms hedef, uygun ölçüm aracı ve etkileşim örnekleri |
| Oda kurulumu | p95 ≤5 sn hedef; doğrudan/relay ve NAT koşulları ayrı rapor |
| Hamle yansıması | aynı bölge p95 ≤250 ms hedef, RTT ve transport türü ayrı |
| Reconnect | desteklenen normal ağ geçişlerinde p95 ≤10 sn hedef |
| Bilardo render | hedef masaüstü 60 FPS, orta seviye mobil 30+ FPS; p95 frame time |
| Idle | turn-based oyun hareketsizken sürekli render loop yok; CPU/heap baseline ölç |
| Maç sonrası | peer, timer, worker ve subscription temiz; retained heap trendi rapor |

Yüzdelik raporlar sample size ve test ortamını içerir. Her ilgili performans hedefi P0 PoC ve P1 baseline ile ölçülür; aşım varsa optimizasyon issue ve gerekçeli ADR. Gerçek saha metrikleri yoksa lab sonucu diye etiketle.

### 10.3 Release gate

- Tüm MVP oyunları kurallar dokümanındaki senaryolarla baştan sona en az iki bağımsız istemcide bitirildi.
- CI yeşil, kritik kuralların boundary testleri var, game/network core branch coverage başlangıç hedefi ≥80%; coverage tek başına yeterli değil.
- Doğrudan, relay ve manuel mod kanıtlandı veya sınırı UI'da doğru bildiriliyor. Kota dolduğunda doğrudan maç, yerel oyun, bot ve statik site çalışmaya devam ediyor.
- Sıfır maliyet kapısı (ADR-0007) geçti: hesap Workers Free, ödeme gerektiren hizmet bağlı değil.
- Public state host migration testinde tek epoch, duplicate/rollback hatası yok.
- Gizli oyun host kaybı için açık pause/abort veya test edilmiş trusted authority.
- iOS/Android gerçek cihaz sonucu raporlanmış; erişim yoksa BLOCKED, emülasyonla sahte PASS yok.
- Artifact, commit SHA, config, rollback adımı, kaynak/lisans listesi, test logu ve bilinen sınırlamalar teslim edilmiş.
- Hiçbir kritiklikte gizli bilgi sızıntısı veya uzak yetki bypass yok. Risk onayı olmadan HIGH/CRITICAL bulgu açık değil.
- Ücretli servis yasaktır. Production yayın, repo görünürlüğü değişikliği ve yeni secret kullanımı yetkili onayla.

---

## 11. Fazlar ve iş paketleri

İş paketleri tahmini takvim yerine bağımlılık ve kabul kriteriyle ilerler. Orkestratör her faz sonrası GO / CONDITIONAL GO / HOLD / NO-GO raporu üretir.

| ID | İş | Bağımlılık | Çıktı / kabul |
|---|---|---|---|
| R-01 | Hosting, quota ve lisans araştırması | — | Kaynak, sürüm/tarih, cost risk |
| R-02 | WebRTC/ICE PoC | — | 2–4 peer, direct/relay, disconnect ve browser matrisi |
| R-03 | UI/framework bundle PoC | — | Svelte/Vite, mobil baseline, routing |
| R-04 | Trust ve threat model | — | Açık/gizli otorite, migration sınırı, ADR |
| R-05 | Game engine PoC | — | Saf reducer, event replay, view projection, deterministic tests |
| R-06 | Cost model ve decision gate | R-01, R-02 | Ölçüm tablosu, ücretsiz çalışma şartları |
| P-01 | Monorepo, CI, AGENTS.md | R-03 | Tek komut build/test, lockfile |
| P-02 | SDK + protocol | R-04,R-05,P-01 | Versioned schema, tests, fixtures |
| P-03 | Room DO + signaling | R-02,P-02 | Membership, TTL, WSS hibernation |
| P-04 | Transport + recovery | P-02,P-03 | Direct, WebSocket Relay, reconnect, epoch |
| P-09 | Manuel bağlantı modu | P-02,P-05 | Sunucusuz offer/answer, QR/metin, sınırların UI'da gösterimi |
| P-05 | UI shell ve design system | P-01,R-03 | Responsive katalog/lobi, i18n |
| P-06 | Local/online game runtime | P-02,P-04,P-05 | Ortak action pipeline, offline transport |
| P-07 | Security hardening + observability | P-03,P-04 | Threat tests, limits, redaction |
| P-08 | Static builds / PWA staging | P-05,P-06 | CF/GH build, no forced update |
| G-01 | Zar/piyon yarış oyunu | P-02,P-06 | GDD, UI, bot, full-match test |
| G-02 | Dama | P-02,P-06 | Varyant, kurallar, full-match test |
| G-03 | Satranç | P-02,P-06 | Legal moves, clock, full-match test |
| G-04 | Filo oyunu | P-02,P-06,P-07 | Private view ve secrecy tests |
| G-05 | Renk kartları | P-02,P-06,P-07 | Özgün GDD + özel el test |
| Q-01 | MVP bağımsız QA | G-01…05,P-08 | E2E, gerçek cihaz, security gate |
| G-06 | Tavla | Q-01 | Zar ve replay, rules tests |
| G-07 | Okey | Q-01 | Gizli taş, envanter ve bitiş |
| G-08 | 101 Okey | G-07 | Ayrı kurallar, case matrix |
| G-09 | Mahjong | Q-01 | Tek varyant, claim ve skor |
| G-10 | Geleneksel kartlar | Q-01 | Ayrı trick/score modülleri |
| A-01 | Bilardo physics PoC | Q-01 | Determinism / snapshot ölçümü |
| A-02 | Bilardo modülü | A-01 | Fizik, 8-top kuralı, recovery |
| A-03 | Özgün bilgi/fetih | Q-01 | Özgün veri lisansı + zaman modeli |
| A-04 | Özgün şehir ekonomisi | Q-01 | GDD, atomik ekonomi, bot simulation |
| E-01 | Açık oda / moderasyon | Q-01 | Abuse controls, privacy decision |
| E-02 | Sesli sohbet araştırması | Q-01 | P2P/SFU, bant genişliği ve güvenlik |
| E-03 | SDK / topluluk ekosistemi | P-02,Q-01 | Build-time plugin docs, review |
| E-04 | Çizim, sosyal çıkarım ve turnuvalar | Q-01 | Özgün GDD, ölçek ve gizlilik |

**Faz 0 — R-01…06:** Araştırma, PoC ve ölçüm. Kod yalnız deneysel branch'te; üretim altyapısı veya ücretli servis açılmaz. Sonuç ADR'ler, benchmark, risk, GO kararı.  
**Faz 1 — P-01…09:** Platform, game SDK, network, lobi, tasarım ve test temeli. Basit test oyunu ile 2–4 kişi doğrula.  
**Faz 2 — G-01…05 + Q-01:** MVP; oyunlar ayrı modüller, paralel geliştirilebilir. QA gate.  
**Faz 3 — G-06…10:** Geleneksel oyunlar ve taş/kart kuralları.  
**Faz 4 — A-01…04:** Gelişmiş fizik, trivia ve ekonomik strateji.  
**Faz 5 — E-01…04:** Sosyal özellikler, seçenekler, oyun kataloğu, topluluk. Hesap ve global sıralama ancak yeni ürün/güvenlik kararıyla.

Önemli: Bir fazın bütün oyunları aynı anda yüklenmeyecek. Her modül kendi chunk'ı, manifesti, testleri ve bağımsız PR ile. Oyunların tümü bitene kadar platform altyapısını bekletme; dikey demo ile erken doğrula.

---

## 12. T3 Code orkestrasyonu ve çalışma kuralları

### 12.1 Rol dağılımı

| Rol | Sorumluluk | Yazma alanı |
|---|---|---|
| Ana orkestratör / mimar | Karar, bağımlılık, iş bölümü, ADR, review ve faz gate | docs/adr, ortak sözleşmeler |
| Araştırma ajanı | Resmî docs, lisans, aday karşılaştırma, PoC raporu | docs/research, deneysel worktree |
| Network mühendisi | ICE, signaling, DO, transport, reconnect | workers/signaling, packages/network |
| Oyun motoru mühendisi | SDK, reducer, state, RNG, replay | packages/game-sdk, game-engine |
| UI/UX mühendisi | Erişilebilir tasarım, responsive, lobi | apps/web, packages/ui/i18n |
| Oyun geliştiricileri | Bir veya birkaç bağımsız oyun modülü | games/<assigned-id>, tests/docs |
| Güvenlik ajanı | Threat model, trust review, secret ve injection test | security docs, test PR |
| QA ajanı | E2E, gerçek cihaz matrisi, performans ve regresyon | QA fixtures, reports |
| Release/DevOps | CI, staging, cache, build, rollback | workflows, deployment docs |

Roller aynı sağlayıcı veya farklı ajanlara verilebilir. Bir ajanın kendi PR'ını tek başına onaylamaması tercih edilir. T3 Code'da mevcut gerçek ajan/provider isimlerini ve araç yetkilerini keşfet, olmayan araç veya entegrasyonu varmış gibi kullanma.

### 12.2 Model ve kota politikası (kullanıcı alışkanlıklarına göre öneri)

- Antigravity/Gemini: araştırma, UI ve bağımsız oyun modüllerinde uygun mevcut modelle öncelikli aday; yalnız gerçekten erişimi olan yapılandırılmış provider.
- Codex: kritik TypeScript/network/SDK, test harness, zor bug ve integration review için ana aday.
- EVREN API: basit doküman, test fixture, i18n, küçük bağımsız işler, kod inceleme ön taraması; karmaşık güvenlik kararı güçlü modelle doğrulanır.
- Claude: gerektiğinde mimari/kripto/çapraz review, Codex/Gemini kapasitesi düştüğünde yedek; gereksiz ana yük bindirme.
- Yerel modeller, DeepSeek/Inkling yalnız uygun iş, donanım ve kalite ihtiyacı varsa. Copilot varsayılan devre dışı.
- Bu sıralama önceki çalışma tercihlerine dayalıdır, güncel kota veya erişim doğrulanmış sayılmaz. Rate limit, timeout, quota exhaustion ise işi checkpoint'le, sıraya al ve yetkili başka sağlayıcıya taşı; hesap/kota kurallarını aşma. Ücretli sağlayıcıyı onaysız satın alma.
- Alt ajan sayısı mevcut T3 kapasitesi ve worktree çakışması ile sınırlı olmalı. İlk paralellik: araştırma + network PoC + UI + SDK; sözleşme olmadan oyun geliştiricilerini ortak çekirdeğe yazdırma.

### 12.3 İş paketi şablonu

Her issue / ajan görevi şu alanları içersin:

```yaml
id: P-04
title: WebRTC transport ve reconnect
objective: Doğrudan peer bağlantısını kur ve kopunca güvenli kurtar
depends_on: [P-02, P-03]
allowed_paths: [packages/network, docs/protocol, tests/network]
inputs: [ilgili ADR, protocol schema, fixture]
out_of_scope: [oyun kuralları, üretim deploy, ücretli servis]
acceptance:
  - iki browser context ile bağlantı kurulur
  - duplicate action tek commit edilir
  - reconnect sırasında eski epoch kabul edilmez
artifacts: [PR, test logu, ölçüm raporu, bilinen riskler]
status: ready
```

### 12.4 Git çalışma disiplini

- İlk adım: mevcut repo, branch, dirty tree, AGENTS.md, izinler, toolchain, env ve provider envanterini gözden geçir. Kullanıcı değişikliklerini revert etme, bozuk dizini temizleme bahanesiyle dosya silme.
- Bağımsız worktree/branch: `feat/P-03-signaling`, `feat/G-02-checkers`, `research/R-02-webrtc`. Aynı dosyayı iki ajan eşzamanlı değiştirmesin.
- Shared SDK contract merge edildiğinde modül ekipleri rebase/uyumluluk test yapar; izinsiz breaking değişiklik yok.
- PR küçük ve izlenebilir. Açıklama: amaç, değişen alanlar, test komutları/sonuçları, performans etkisi, güvenlik etkisi, bilinen sorunlar, rollback.
- Main protected, testler ve en az bağımsız review. Yanlış veya eski test sonuçlarını yeniden kullanma. Push/PR/merge/deploy/visibility değişiklikleri mevcut repo yetkileri ve kullanıcı talimatlarına uygun; kritik işlem onayı.
- Otomatik merge yalnız kullanıcı tarafından önceden yetkilendirilmiş düşük riskli işler. Network auth, RNG, secret, dependency major upgrade ve production değişikliği kritik.
- Güncellenebilir `docs/STATUS.md`: active work, blocker, decision, next step, commit ve gerçek test kanıtı. `docs/DECISIONS.md`: karar, alternatif, ölçüm, tarih, owner.
- AGENTS.md içinde kod standardı, test komutları, allowed scopes, lisans, privacy ve release gate yer alsın. Her ajan orijinal kuralları korusun.

### 12.5 İlk oturumda uygulanacak sıra

1. Repo/toolchain/T3 provider envanteri, varsa mevcut dosyaları koru.
2. Bu şartnameyi `docs/MASTER_PLAN.md` olarak yerleştir; temel iş paketlerini issue veya yerel backlog olarak kaydet.
3. Faz 0 araştırma ajanlarına R-01, R-03 ve R-04; PoC ajanlarına R-02 ve R-05 dağıt. Çakışmayan worktree kullan.
4. Resmî kaynak listesi ve test matrisiyle araştırma çıktılarını birleştir. Önce protokol, trust, deployment ve maliyet ADR'lerini yaz.
5. Yerel veya yetkilendirilmiş izole staging PoC çalıştır. Gerçek cihaz erişimi yoksa bunu açık BLOCKED olarak kaydet. Yetkisiz deployment veya harcama yapma.
6. Sonuç raporunda GO/HOLD, alternatif mimari, ölçüm limitleri, güvenlik riskleri ve faz 1 planı. Ürün sahibinden yalnız önemli belirsizlikler için karar iste (marka/lisans, public deploy, kuralların özgün GDD'si).
7. Onaylanmış kapsamında MVP'ye ilerle; her faz kapanışında gate ve kanıt sun.

### 12.6 Tamamlandı tanımı

Bir iş ancak gerçek kod/şartname, test veya ölçüm, gerekli docs, bağımsız review ve commit/PR mevcutsa tamamlandı. Ajanın "yaptım" demesi kanıt değildir. Plan-only veya mock sonuçlar açıkça etiketlenir. Blocker'ı gizleme. Gereksiz tekrar araştırma ve paralel token tüketimini önle; mevcut raporları reuse et. Kullanıcıya sunulacak nihai rapor Türkçe; kod, identifier ve teknik ADR tercihen İngilizce, yorumlar tutarlı.

---

## 13. Risk kaydı ve karar kapıları

| Risk | Etki | Azaltma / gate |
|---|---|---|
| CGNAT/kurumsal ağ direct P2P engeli | Oyun başlamaz | G1 gerçek ağ testi, WebSocket Relay, manuel mod, gerçek bağlantı türünü göster |
| Host gizli bilgiyi görür/kopar | Hile / maç kaybı | R-04 güven modeli; rekabetçi claim yok; güvenilir authority seçimi |
| iOS arka plan askısı | Kopma | Resume, pause, gerçek iPhone testi |
| Cloudflare quota veya ücret | Hizmet kesilir/fatura | Yalnız ücretsiz plan; ADR-0007 deploy kapısı ve bütçe |
| Oyun kurallarının tartışmalı varyantı | Hatalı sonuç | Sürümleme, örnek eller, uzman kullanıcı review |
| Fizik determinism farkı | Desync | A-01 ölçümü, authoritative snapshot |
| Bundle/asset büyümesi | Mobil düşük performans | Lazy load, budget, build regression |
| Marka/varlık lisansı | Yayın riski | Özgün GDD, asset provenance, no copying |
| Ajanlar ortak sözleşmeyi bozar | Merge çatışması | Contract ownership, worktrees, CI |
| WebRTC IP gizliliği | Peer adres görünürlüğü | Notice, relay-only, log redaction |
| Üçüncü taraf altyapı bağımlılığı | Servis kapanması | Transport/signaling adapter, self-host docs |
| Açık oda kötüye kullanım | Moderasyon yükü | Özel oda önce, public feature flag |
| Arka planda eski PWA sürümü | Protocol mismatch | Negotiation, update lobby, sürüm uyumluluğu |

### 13.1 Beklenen rapor formatı

Her faz raporu: kapsam, kaynaklar, test ortamı/cihaz, commit, komutlar, pass/fail/blocked, sayısal sonuç ve sample size, açık risk, seçenekler, önerilen karar, sonraki görevler. Tek sayfalık yönetici özeti + ayrıntılı kanıt dosyası. Faz 0 sonucunda mimariyi otomatik kesinleştirme; user-review için ADR kararlarını listele. Proje tesliminde README quickstart, yerel dev, Cloudflare Worker/Pages deploy, GitHub Pages deploy, env şablonu, güvenlik bildirimi, katkı rehberi, lisans ve test matrisi.

### 13.2 Kullanıcıdan henüz alınmayan kararlar

- Nihai proje ismi, logo, domain ve açık kaynak lisansı.
- Production deployment izni. (Harcama kararı kapandı: bütçe 0.)
- MVP'de tercih edilen Türk daması varyantı, kart oyunu özgün GDD, oda başına oyuncu limiti ve trusted dealer UX.
- Daha sonraki Mahjong varyantı, trivia içerik stratejisi, emlak ekonomisi konsepti ve açık oda/hesap sistemi.
- Gerçek cihaz test erişimi. Kullanıcının Windows/mobil/Apple cihazları varsa yalnız yetkilendirilmiş test akışıyla kullan.

Bu kararları araştırmanın ön koşulu yapmadan, değiştirilebilir varsayımlarla Faz 0'ı ilerlet. Kritik karar kapısında net seçenek sun.

---

## 14. Resmî teknik kaynaklar

Aşağıdaki bağlantılar araştırma başlangıç noktalarıdır. 28 Aralık 2026 tarihinde Cloudflare Pages bindings, TURN FAQ/pricing, DO WebSocket ve MDN DataChannel/ICE belgelerindeki temel noktalar kontrol edilmiştir. Diğer bağlantılardaki güncel sürüm, lisans ve limit ayrıntıları Faz 0'da yeniden doğrulanmalıdır.

1. GitHub Pages statik hosting: https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages
2. GitHub Pages kullanım limitleri: https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
3. Cloudflare Pages Functions pricing: https://developers.cloudflare.com/pages/functions/pricing/
4. Cloudflare Pages bindings (ayrı Durable Object Worker): https://developers.cloudflare.com/pages/functions/bindings/
5. Cloudflare Workers pricing: https://developers.cloudflare.com/workers/platform/pricing/
6. Durable Objects pricing: https://developers.cloudflare.com/durable-objects/platform/pricing/
7. Durable Objects WebSockets ve hibernation: https://developers.cloudflare.com/durable-objects/best-practices/websockets/
8. Realtime TURN service: https://developers.cloudflare.com/realtime/turn/
9. TURN FAQ ve billing: https://developers.cloudflare.com/realtime/turn/faq/
10. Realtime ortak SFU/TURN fiyatlandırması: https://developers.cloudflare.com/realtime/sfu/platform/pricing/
11. WebRTC peer connections ve signaling: https://webrtc.org/getting-started/peer-connections
12. MDN WebRTC protokolleri: https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Protocols
13. MDN DataChannel güvenlik ve buffering: https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Using_data_channels
14. MDN WebRTC session lifetime ve ICE restart: https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Session_lifetime
15. MDN perfect negotiation pattern: https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Perfect_negotiation
16. Svelte: https://svelte.dev/docs
17. Vite: https://vite.dev/guide/
18. Playwright: https://playwright.dev/docs/intro
19. Vitest: https://vitest.dev/guide/
20. OWASP WebSocket Security: https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html
21. WCAG 2.2: https://www.w3.org/TR/WCAG22/
22. Rapier (aday fizik motoru): https://rapier.rs/docs/

---

## T3 Code'a ilk mesaj olarak verilecek talimat

> Ekli master proje planını baştan sona oku. Bu projeyi ana orkestratör olarak üstlen. Önce mevcut çalışma alanı, repo, izinler ve sağlayıcıları keşfet. Planın gereksinimlerini koru, iş paketlerini bağımlılıklarına göre yaz, mevcut ajanlar arasında çakışmayan worktree'lerle dağıt. Faz 0 araştırma ve ölçümünden başla; yalnızca izinli yerel/izole ortamda PoC yap. Kritik ağ ve güvenlik kararlarını güçlü modellerle bağımsız incelet. Ücretli servis açma, gizli veri paylaşma, kullanıcı dosyalarını silme, üretime yayın veya public repo değişikliği yapma. Sonuçları gerçek test kanıtları, ADR kayıtları, risk tablosu, commit ve GO/HOLD önerisiyle raporla. Doğrulanan mimari ile faz 1 çalışmalarına yetkili kapsam içinde devam etmek üzere somut backlog hazırla. Oyunlar ve platform ayrı modüller olarak ilerlemeli; ticari oyunların birebir kopyası yerine özgün muadiller tasarlanmalı. Gereksiz onay soruları ve tekrar araştırmadan kaçın; yalnız maddi risk, izin eksikliği veya geri dönüşü zor karar varsa proje sahibine sor. Her faz gate'inde kabul kriterlerini kanıtla.
