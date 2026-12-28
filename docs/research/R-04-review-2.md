# R-04 · İkinci bağımsız inceleme

**MEASURED** · 2026-12-28, `3dab59f8a6abcc3844d723231a48c3b7f391deed`, macOS 27.2.1 arm64, Python 3.9.6. `git cat-file -e HEAD:docs/research/R-04-resolution.md` başarılı. `cat -n` ile üç ADR, ilk inceleme, çözüm tablosu ve bir model karşılaştırıldı. L numaraları bu sürüme ait.
**ASSUMED** · Aşağıdaki durumlar, tasarım çıkarımları, öneriler ve kararlar bu etiketi taşır. CONFIRMED doğrudan metin çelişkisi veya gösterilen iz, PLAUSIBLE belirtilmemiş uygulama seçimine bağlı risk demektir.
**BLOCKED** · Ürün ve gerçek cihaz davranışı için bu pakette çalıştırılabilir istemci yok. Uzak DO deneyi kapsam dışı.

## Önceki bulgular

| Kimlik | Durum | ADR bölümü ve gerekçe |
|---|---|---|
| E1 | RESOLVED | 0003 Normal play 1–3. Aynı dönemde iki çelişkili tam belge için aynı dürüst koltuk iki farklı kayda oy vermeli. |
| E2 | RESOLVED | 0003 A seat leaves 4–6. Taban onayı yeni bir oyun revizyonu eklemiyor. |
| E3 | PARTLY | 0003 Normal play 2, A seat leaves 6 ve L23. Normal oy kalıcı, kurtarma imzası için aynı güvence açık değil (N1). |
| E4 | PARTLY | 0003 A seat leaves 3, 6. Kanıt DO’ya gidiyor. Çözüm tablosu L9’daki tam küme doğrulaması ve hangi dönemi açtığı açık yazılmalı (N1). |
| E5 | RESOLVED | 0003 Normal play 4. Tek imzalı bitiş istisnası kalktı. Geç belge ayrı bir konu (N2). |
| E6 | PARTLY | 0003 A seat leaves 1–3, 7. Misafir çıkışı ve 3→2 mümkün. Kısmi onaydan sonra dönüş belirsiz (N3). |
| E7 | PARTLY | 0003 Why the old host cannot continue. Söz yeni oyları keser. Sonradan tamamlanan eski belgeyi dışlamaz (N2). |
| A1 | RESOLVED | 0002 §1. DO imzalı kadro, ortak START ve tam kayıt özeti var. |
| A2 | PARTLY | 0002 §3. Zincir kalktı, katkı sırası sabit. Aynı k için yeniden başlatma çelişkili (N6). |
| A3 | PARTLY | 0002 §3. Dönüşte aynı gizli değer, ayrılıkta kalıcı çıkarma var. Yeni denemenin girdileri ayrılmamış (N6). |
| A4 | RESOLVED | 0002 §4. Gemi bilgisi tam yerleşime dahil, iki taraf da açıyor. |
| A5 | RESOLVED | 0002 §4. Hedefler tükenince de çift açılış ve süre sınırı var. |
| A6 | RESOLVED | 0002 §5. Doğrulanabilir karıştırma iddiası kaldırılmış. |
| A7 | RESOLVED | 0002 §5 ve Consequences. Tohum paylaşılmıyor, son ekran ve rövanş denetime dahil. |
| K1 | RESOLVED | 0004 Socket and peers, 0002 §1. Lobi kimliği maçın başlamasına bağlı değil. |
| K2 | RESOLVED | 0004 Socket and peers. Davet bilgisi eş kimliği için gerekmiyor. |
| K3 | RESOLVED | 0004 Join. Onayda tekrar denetim, tek rezervasyon ve aynı kanıtla sorgu var. |
| K4 | RESOLVED | 0004 Resume. Tek bilet, tek etkin bağlantı ve yarım kabulden dönüş tanımlı. |
| K5 | RESOLVED | 0004 Resume. Eşleşmeyen istek durumu değiştirmiyor. |

## 0003 · Tek sapmayla sınama

**ASSUMED** · A yetkili, P kesin önek, X ve Y farklı hamleler. Sabit kadroda sapma A’da da misafirde de olsa dürüst bir imzacı iki dalı imzalamaz. Her daralmada en az iki kişi kalır. İçlerinden en az biri dürüsttür ve eski tam belgenin gerektirdiği kendi oyunu dondurmadan önce kaydetmiştir. Bu koltuğun önekini koruyan tek bir tabanla tümevarım J3 ve J4’ü verir. Çıkarılanın tek başına gördüğü belge de bu oyu gerektirir.

**ASSUMED** · Aynı maçta iki rakip istekten ilki güncel dönemi aynı işlemde artırırsa ikincisi eski kalır. Bu okumada aynı dönem için iki GRANT bulamadım. Tam taban belgesi kesin sayılır, son durum eski kadroyla oynatılır ve terminal önek uzatılamazsa iki kazanan da bulamadım. Sonuçsuz ekran ikinci kazanan sayılmaz. Model bunları sınamıyor.

**MEASURED** · `python3 -B experiments/r04-epoch/unanimous_model.py full 50000 "$s"`, s=21,22, iki paralel süreç, 100.000 iz, iz başına en çok 120 adım. İki çalışmada da `violations={}`. Aşağıdaki ek denemeler aynı ortamda `python3 -B -` ile bellekte, dosya değişmeden yapıldı.

**MEASURED** · L24 öncesinde eski dönemin her tamamlanabilir belgesine aşağıdaki denetimi ekledim. `run(random.Random(seed*10**7+i),'full')`, i=0…49.999, iki paralel tohum 23 ve 24. Sırasıyla 91.429 ve 91.463 çağrıda koşul sağlandı, 100.000 izde ihlal yok. Çağrılar yinelenen oyları da içerir.

```python
if ep < e and certified(ep, log):
    for later in range(ep + 1, e + 1):
        assert base[later][:len(log)] == log
```

**MEASURED** · `run` için seçimleri sırayla veren yapay rastgelelik kaynağıyla dört kısa iz ve bir taban kaybı deneyi çalıştırdım.

| İz | Gözlem |
|---|---|
| ABCD’de ABC, X’i imzalar. D çıkar, geç oy verir. C çıkar. AB, Y’yi imzalar. | `full` iki tabanda da X’i tuttu, A kaldı, son kayıt XY. İki koltukta yeni devir yok. |
| A tek başına X önerir ve çıkar. BC aynı revizyonda Y’yi onaylar. | `full` Y’yi kabul etti. Dönemler arası çakışma aramadı. |
| Sapmış A, X ve Y önerir. B, X’i imzalar. C çıkar, A uç olarak Y’yi gösterir. C’ye X gecikmiştir. | `full` L59’da durdu. C’nin sıradaki oyu işlenmedi. |
| A, X önerir ve çıkar. BC boş tabanı açıp eski X’i imzalar. | Kasıtlı bozuk `no-freeze` bu izde geçti. L67 çalıştığında X henüz kesin değildi. Ek denetim bu durumda X’in boş tabanda olmadığını görür. |
| Sapmış A, X önerir. D çıkar, ABC tabanı X olur. B çıkar, AC kalır. | `full` geçti. Yalnız ikinci devirde L54 öncesi `tips={s: () for s in R}` ile tabanı unutturduğum kontrolde J4 **başarısız**. L67’yi kayıt alıp devam edecek şekilde çalıştırınca AC’nin Y oyu ile J3 de **başarısız**. |

## Revizyon 2 bulguları

### N1 · HIGH · PLAUSIBLE · 0003 A seat leaves 3–6, model L17, 50–67

Son deneyde A ilk tabanın tam belgesini yalnız B’ye ve DO’ya gösterebilir. C, X’i yalnız kurtarmada imzalamıştır. Normal oylarını saklayıp bu imzayı saklamazsa yeniden yüklemede P bildirir. A da P bildirirse çıkarılan B’nin gördüğü PX kaybolabilir. Bu, değiştirilmemiş modelde olmadı. Model her koltuğa önceki tabanı koşulsuz veriyor.

**Düzeltme** · Her imzacı eski yetkiliyi, önceki belgeyi, kuralları ve kendi önekini denetlesin. GRANT başına tek tabanı ve önekini göndermeden önce kalıcı yazsın. Sonraki uç en az bu taban olsun. DO güncel dönemi işlemde ilerletsin ve izleyen devirden önce aynı GRANT ve taban için tüm farklı üyelerin imzalarını doğrulasın. İlk açılış START olsun.

### N2 · MEDIUM · CONFIRMED · 0003 Normal play 3–4, L18–23, 30–31

ABCD’de X son hamle. ABC’nin oyları D’ye gecikir. Çıkarıldığını henüz bilmeyen D, GRANT sonrasında X’i imzalayıp tam belgeyi görür. ABC’den ek oy gerekmez. Sapmış A taban imzasını saklarsa B ve C zaman aşımında “sonuç yok” görürken dürüst D kazananı görür. Bu izde X dışında bir hamle kesinleşmez.

**Düzeltme** · Güvenceyi “eski belge yalnız taşınan önek içinde tamamlanabilir” diye sınırlandırın. Tam taban imzaları bekleyen hamleyi kesinleştirsin. Kanıtlı bitişi çıkarma, çakışma veya zaman aşımı silemesin. Kanıtı henüz görmeyen koltuğun ekranı geçici kalsın.

### N3 · MEDIUM · CONFIRMED · 0003 A seat leaves 1–3, L23, No migration

D düşer, B 30. saniyede kalıcı söz verir, C henüz vermeden D 40. saniyede döner. B eski dönemde imzalayamaz. 120 saniyelik geri dönüş artık koşulsuz sağlanamaz. Anlaşma süresi kopuşla başlarsa seçim açıldığı anda da biter.

**Düzeltme** · İlk 30 saniye bekleyin. DO ilk kalıcı sözden önce dönüş ile devri tek işlemde sıralasın. Devir başlarsa eski döneme dönüşü kapatıp ayrı 30 saniyelik uzlaşma süresini başlatsın. Hiçbiri olmazsa 120 saniyede kontrollü bitirin. İki kişide yalnız 120 saniye geçerli olsun.

### N4 · MEDIUM · CONFIRMED · 0003 A seat leaves 5, No migration L26

İkinci kısa izde A’nın gecikmiş X’i ile B’nin Y’si aynı revizyonda iki dürüst öneridir. Salt revizyon karşılaştırması yanlış hile kararı verir. **Düzeltme** · Çakışma için aynı START, dönem, yetkili ve revizyonda farklı kayıt özeti arayın.

### N5 · MEDIUM · CONFIRMED · 0003 Evidence, model L16–27, 48–67

L18 sapmış oyu daima mümkün sayıyor. Küresel `final` çıkarılanların görebileceği tamamlanabilir belgeleri de karşılaştırıyor, belirli alıcıların gördüğünü kaydetmiyor. L50 topluca donduruyor, L51–54 tek uç kümesi seçiyor, L59 tüm teslimatı kesiyor, L61–66 tabanı hemen kesin sayıyor. Ayrı onaylar, iki alıcıya farklı uçlar, eksik taban imzaları, yarışan GRANT’lar ve sonuçlar yok. L67 geç tamamlanmayı kaçırabiliyor.

**Düzeltme** · Yukarıdaki geç belge denetimini ekleyin. Çakışma sonrası da sıradaki teslimatları işleyin. Tek bir sabit izde taban imzalarını ve belge teslimini ayırıp çıkarılan B’nin gördüğünü kalanlarla karşılaştırın. J1 ve J7’yi ayrı test edin.

### N6 · HIGH · CONFIRMED · 0002 §3, 0003 A seat leaves 4–7

A, B’nin katkısını aldıktan sonra açmadan çıkar. Yeni yetkili B aynı k’yı yeniden başlatmalı ama ikinci katkı yasak ve önceki kayıt A’nın taahhüdünü taşıyor. Eski katkıyı kullanırsa B yeni gizli değeri katkıyı bilerek seçer. **Düzeltme** · Önce seçilen tabanda açılmış sonucu koruyun. Yalnız açılmamış k için yeni dönemle işaretli denemede önce yeni taahhüdü kesinleştirin, sonra kalan sabit sıradan farklı bir koltuğun tek taze katkısını alın. Aynı denemede dönüş eski girdileri korusun.

### N7 · HIGH · CONFIRMED · 0002 §4 L29–31

İki yerleşim de kurallı. B son isabete “ıska” der, sonra kazanma iddiasında bulunur. Tekrar oynatma yalanı bulur ama iki geçerli yerleşimde sonucun sayılması kuralı yanlış beyana ne olacağını söylemiyor. **Düzeltme** · Sonucu saymak için imzalı cevapların ve sıra akışının tekrar oynatmayla uyuşmasını da isteyin. İlk uyumsuzlukta yeniden hesaplanan hamleyle kanıtlanmış bitişi koruyun, yoksa sonuç vermeyin.

### N8 · MEDIUM · PLAUSIBLE · 0002 §1, 0004 Credentials L17, Resume L26–29

Oturum soket olarak tanımlanmış, anahtar oda oturumu başına üretiliyor. B normal dönüşte yeni nesil ve yeni anahtar alırsa START eski anahtarı bağlar. **Düzeltme** · Koltuğun oda anahtarını yeniden bağlantıda koruyun. Soket nesli yalnız bağlantıyı yenilesin. Anahtar kaybında devam eden maçta yerine başka anahtar kabul etmeyin.

## Kararlar · ASSUMED

- ADR-0002 · **ACCEPT WITH CHANGES** · N6, N7, N8
- ADR-0003 · **ACCEPT WITH CHANGES** · N1–N5
- ADR-0004 · **ACCEPT WITH CHANGES** · N8
