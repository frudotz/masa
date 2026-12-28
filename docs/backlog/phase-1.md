# Faz 1 uygulama planı

**Bağlayıcı:** aylık maliyet 0 (şartname bölüm 0, ADR-0007). Her pakette ek kabul ölçütü: yeni sunucu isteği, mesajı ve satırı ölçülüp R-06 modeline işlenir; ücretli veya aşımda fatura üretebilen bağımlılık yoktur.

Proje sahibi 28 Aralık 2026'da bu kısıtlarla devam talimatı verdi. Sıra bağımlılığa göredir, takvim taahhüdü yoktur. Her paket ayrı worktree ve dalda; yazan ile inceleyen farklı model.

## Dalgalar

| Dalga | Paketler | Bitiş ölçütü |
|---|---|---|
| 1 | P-01, R-07, R-08; onay gelince G1 | Tek komutla build/test; relay ve manuel mod ölçülmüş; gerçek ağda bağlantı oranı |
| 2 | P-02, ardından paralel P-03 ve P-05 | Sözleşme donmuş; oda servisi ve arayüz birbirinden bağımsız çalışıyor |
| 3 | P-04, ardından paralel P-06 ve P-09 | Test oyunu doğrudan, relay, manuel ve yerel modda baştan sona |
| 4 | Paralel P-07 ve P-08 | Güvenlik testleri ve iki barındırma derlemesi yeşil |
| Kapı | Dikey demo | 2, 3 ve 4 kişi, gerçek cihaz, yeniden bağlanma, rövanş |

G1, P-02 ile aynı anda da yürüyebilir. G1 beklenen relay oranını verir; relay'in yapılıp yapılmayacağını değil.

## İş paketleri

```yaml
- id: P-01
  title: Monorepo, CI, kurallar
  depends_on: []
  allowed_paths: [package.json, pnpm-workspace.yaml, tsconfig*, .github/workflows, AGENTS.md, README.md, SECURITY.md, CONTRIBUTING.md, THIRD_PARTY_NOTICES.md]
  inputs: [ADR-0001]
  acceptance:
    - pnpm install --frozen-lockfile && pnpm check && pnpm test && pnpm build temiz makinede geçer
    - TypeScript 6.0.3 sabit; bağımlılık yönü kuralı lint ile zorunlu
    - CI Chromium, Firefox ve WebKit'i ayrı paralel işlerde koşar; lisans, sır ve bundle bütçesi denetimi var
  suggested_agent: Codex
- id: R-07
  title: WebSocket Relay ve bütçe koruması denemesi
  depends_on: []
  allowed_paths: [experiments/r07-relay, docs/research/R-07-relay.md]
  inputs: [ADR-0006, ADR-0007, R-02 worker]
  acceptance:
    - Mesaj başına 0 satır yazma, hibernation sonrası sayaç korunur
    - Mesaj, aktif süre ve kira maliyeti ölçülür; bütçe eşikleri ve kota dolması denenir
  suggested_agent: Codex
- id: R-08
  title: Manuel offer/answer denemesi
  depends_on: []
  allowed_paths: [experiments/r08-manual, docs/research/R-08-manual.md]
  inputs: [ADR-0008, R-02 link kodu]
  acceptance:
    - Sunucusuz bağlantı, kod boyutu, QR uygunluğu ve gecikmeli yanıt sınırı ölçülür
  suggested_agent: Codex
- id: G1
  title: Gerçek ağ bağlantı testi
  depends_on: [sahip onayı]
  allowed_paths: [experiments/g1-real-network, docs/qa]
  inputs: [ADR-0006, R-02 kodu ve elle test adımları]
  out_of_scope: [ürün kodu, ücretli hizmet]
  acceptance:
    - Aynı Wi-Fi, ev-hücresel ve iPhone Safari için en az 30'ar oda; tarayıcı ayarları varsayılan
    - Raporda yalnız başarı oranı, süre ve aday türü; adres yok
    - Beklenen relay oranı R-06 modeline yazılır
  suggested_agent: Codex hazırlar, cihazları proje sahibi kullanır
- id: P-02
  title: Game SDK, motor ve protokol
  depends_on: [P-01]
  allowed_paths: [packages/game-sdk, packages/game-engine, packages/protocol, packages/test-fixtures]
  inputs: [ADR-0002, ADR-0003, ADR-0005, R-05 kodu]
  acceptance:
    - Sürümlü şemalar; her mesaj türü için geçerli ve geçersiz örnek
    - İmzalı girdi, oy ve onay belgesi kodeki; üç motorda aynı bayt ve özet
    - R-05'in sekiz özelliği ve J1-J7, özellik başına en az 1.000 koşu
    - Makbuzların maç boyunca büyümesi sınırlanmış
  suggested_agent: Codex; bağımsız inceleme Claude
- id: P-03
  title: Oda servisi
  depends_on: [P-02]
  allowed_paths: [workers/signaling]
  inputs: [ADR-0004, ADR-0006, ADR-0007, R-02 worker, R-07]
  out_of_scope: [uzak deploy]
  acceptance:
    - S-01..S-06, S-09..S-11, M-09, A-01, A-02 yerel workerd üzerinde geçer
    - Gerçek eviction sonrası oda, koltuk ve dönem korunur
    - Üye çıkarmada önce geri dönüş yolu kalıcı olarak kapanır, sonra koltuklara onay izni gider; ters sıra bir koltuğu kilitler (P-02 incelemesi M2)
    - Çıkarma sürerken oda durumu yeniden bağlanana ve henüz onaylamamış koltuğun iletisine yanıt olarak yeniden gönderilir (zamanlayıcı yok); bütün GRANT ve BASE belgeleri oda bitene kadar saklanır
    - Katılan her istemci güncel maç kimliğini odadan alır; oda kimliği büyük harfli base32, en çok 24 karakter
    - Dört kota (Worker isteği, DO isteği, DO aktif süresi, yazılan satır) ayrı ölçülür; R-06 tablosu güncellenir
    - Budget DO %70/85/95 eşiklerini ve sayaç bilinmiyorsa kapalı kalmayı uygular
    - CI, izin listesi dışındaki binding ve ücretli ayarı reddeder
  suggested_agent: Codex; bağımsız inceleme Claude
- id: P-05
  title: Arayüz kabuğu ve tasarım sistemi
  depends_on: [P-01]
  allowed_paths: [apps/web, packages/ui, packages/i18n]
  inputs: [ADR-0001, R-03 kodu ve ekranları]
  acceptance:
    - Katalog, lobi, masa, sonuç, ayarlar ve hata ekranları; TR ve EN
    - 320-1920 px taşma yok, axe 0 ihlal, bütün akış klavyeyle tamamlanır
    - İlk sayfa JS 180 KiB gzip altında
  suggested_agent: Antigravity Gemini
- id: P-10
  title: Görsel kimlik ve oyun teması
  depends_on: [P-05]
  allowed_paths: [apps/web, packages/ui, packages/i18n]
  inputs: [proje sahibinin 28 Aralık 2026 isteği, P-05 ekranları]
  neden: Arayüz çalışıyor ama yapay zekâ üretimi bir yönetim paneli gibi duruyor; oyun masası hissi yok
  acceptance:
    - Önce birbirinden gerçekten farklı üç yön, katalog ve masa ekranı olarak; proje sahibi birini seçer, sonra bütün ekranlara uygulanır
    - Ek istek (28 Aralık 2026): genel sayfaların kendi teması olur; her oyunun tasarımı o oyunun yapısından gelir, tek kaplama bütün oyunlara giydirilmez; insanların gerçekten oyun oynadığı siteler incelenir ama kopyalanmaz; tahtalar bilinen klasik hâlindedir
    - Kaçınılacaklar: her şeyi aynı yuvarlak kartlara koymak, rozet ve bilgi kutusu yığını, tek vurgu renkli koyu panel, mor degrade, geliştirici diliyle yazılmış metin
    - Her oyunun kendi sahnesi, malzemesi ve parçaları var; katalogda oyunun kendisi görünür, simge ve etiket listesi değil
    - Özgün çizimler kod veya SVG ile; ticari oyunlardan ad, tahta, kart tasarımı yok; dış istek yok; yazı tipi gömülüyse lisansı açık
    - P-05 ölçütleri korunur (axe 0, klavye, 320-1920 px, azaltılmış hareket, 180 KiB)
  suggested_agent: Antigravity Gemini; yön seçimi proje sahibinin
- id: P-04
  title: Taşıma ve kurtarma
  depends_on: [P-02, P-03, G1]
  allowed_paths: [packages/network, packages/lobby]
  inputs: [ADR-0003, ADR-0006]
  acceptance:
    - Önce duraklat ve geri dön, en son üye değişimi (ADR-0003)
    - Yinelenen eylem tek etki; eski dönem oyu reddedilir; ikinci kayıpta kontrollü bitiş
    - Doğrudan kurulamazsa kota kontrollü WebSocket Relay; kapalıysa neden ve seçenekler gösterilir
    - Sunucu kotası dolmuşken süren doğrudan maç tamamlanır
  suggested_agent: Codex; bağımsız inceleme Claude
- id: P-06
  title: Yerel ve çevrimiçi oyun çalışma zamanı
  depends_on: [P-04, P-05]
  allowed_paths: [apps/web/src/runtime, packages/storage, packages/bot-sdk, games/_demo]
  acceptance:
    - Aynı test oyunu hotseat, bot ve çevrimiçi modda aynı motorla çalışır
    - Zar sırrı, sonucu içeren taslak kalıcı yazıldıktan sonra açılır (ADR-0002 madde 3); yeniden başlatmalı test bunu gösterir
    - race-board `remove-seat` girdisinin kanıtı yalnızca doğrulanmış GRANT'tan gelir ve her koltuk bunu denetler; sahte kanıtla koltuk çıkarma reddedilir
    - Kızma Birader dört kişide yaklaşık 450 zar turu ister (botlarla ölçüldü); relay iletisi maç başına ölçülür, `experiments/r06-cost/model.mjs` güncellenir, sonraki zarın taahhüdü önceki iletiye eklenerek azaltılması denenir
    - Renk Kartları'nda dağıtan cihaz `players` listesinde ilk sıradadır ve oyuna da ilk başlar; rövanşta başlayanı değiştirmek için ikisi ayrılır
    - Hesap (P-04): dört kişilik, tamamı relay üzerinden bir Kızma Birader 17-20 kira harcar; 40 kira aynı odada yaklaşık iki maça yeter. Zar mesajları azaltılır ya da oda `used-up` olmadan yeni oda önerilir
    - Ekran `match.stalled` alanıyla kimin beklendiğini gösterir: yeniden dene, çıkar (kurucu), ayrıl
    - Rövanşta ilk oturan değişir; üç kişilik Kızma Birader'de ilk koltuk botlarla %37 kazanıyor
    - fleet: her cihaz kendi kopyasını yürütür; yerleşim ve tuz taahhüt imzalanmadan önce yalnızca kendi cihazına yazılır, girdi ve motor özetleri karşıya gitmez, ortak karşılaştırma izleyici görünümüyle yapılır
    - fleet: açılışın taahhüde uyduğu bilgisi her cihazda `opens` ile hesaplanır, kurucunun sözü alınmaz; 120 sn sınırını oda doğrular; `FLEET_*` mesajları ile imzalı `ACTION` arasından tek yol seçilir
    - fleet görünümü önce `matchOf` ile açılır; uzun görünümler relay'de tek alıcıya ayrı çerçeveyle gider; ekranda ve `packages/i18n` içinde ad "Amiral Battı", yarış oyununda "Kızma Birader" olur
    - Ekran, sonucu `verdict` alanından gösterir; "sonuç yok" ile "doğrulanamadı" ayrı yazılır
    - İki bağlamda oda, tam maç, rövanş, oyun değiştirme; yenileme sonrası aynı koltuk
  suggested_agent: Codex veya Antigravity
- id: P-06b
  title: Kart maçının kopan misafirsiz sürmesi
  depends_on: [P-06]
  neden: Bugün gizli bilgili oyunda oda bir üyeyi çıkaramıyor; altı kişilik kart maçı tek telefonun kapanmasıyla sonuçsuz bitiyor
  acceptance:
    - Dağıtan aynı kaldığı sürece, kalanların ortak onayıyla misafir çıkarılır, kartları kapalı biçimde desteye döner, maç sürer
    - Dağıtan koparsa kural değişmez (ADR-0003); epoch model testleri iki durumu da kapsar
- id: P-09
  title: Manuel bağlantı modu
  depends_on: [P-04, P-05]
  allowed_paths: [packages/network/src/manual, apps/web/src/manual]
  inputs: [ADR-0008, R-08, R-08-addendum]
  acceptance:
    - Önce kanıt: varsayılan ayarlı Firefox'ta misafir, yanıt 120 sn geç girilse de `failed` olmadan bağlanır (adayları bekletme yöntemi); olmazsa mod deneysel kalır
    - Signaling sunucusuna istek yapmadan iki kişilik tam maç; 3-4 kişi yıldız düzeni
    - NAT ve tarayıcı sınırları bağlanmadan önce ekranda; kod loglanmaz ve saklanmaz
  suggested_agent: Codex
- id: P-07
  title: Güvenlik sıkılaştırma ve gözlem
  depends_on: [P-03, P-04]
  allowed_paths: [tests/security, docs/runbooks, packages/protocol/limits]
  inputs: [R-04 test listesi, R-04-resolution]
  acceptance:
    - Geçerli kalan H, R, X, D, P ve C testleri geçer; gerçek hesap isteyenler BLOCKED yazılır
    - Kuruculuğu devreden koltuğun kuruculukta biriken puanı, misafir payına sayılmaz (P-03 incelemesinden kalan küçük iş; workers/signaling dahil)
    - Kota dolması tatbikatı: 1027 ve DO hatasında doğrudan maç, yerel oyun, bot ve site çalışır
    - Rakip eli ağ, depolama, DOM, bitiş ve rövanş ekranında yeniden kurulamaz
  suggested_agent: Claude; bağımsız inceleme Codex
- id: P-08
  title: Statik derlemeler ve PWA
  depends_on: [P-05, P-06]
  allowed_paths: [apps/web/pwa, apps/web/vite.config.ts, docs/runbooks]
  out_of_scope: [üretim yayını]
  acceptance:
    - Kök ve /masa/ derlemesinde derin link, yenileme, davet ve çevrimdışı açılış
    - Maç sırasında zorunlu güncelleme yok; geri alma adımı denenmiş
  suggested_agent: Antigravity Gemini
```

## Ajan kullanımı
- Codex: ağ, motor, oda servisi. Antigravity: arayüz ve PWA. Claude: orkestrasyon ve kritik inceleme.
- EVREN ve yerel model: çeviri anahtarları, test verisi, kısa dokümanlar. Copilot kapalı.
- Aynı anda en çok üç yazan ajan; `packages/protocol` ve `packages/game-sdk` dosyalarını yalnız P-02 sahibi değiştirir.
