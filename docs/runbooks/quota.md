# Günlük kota dolunca ne olur, ne yapılır

Kısa cevap: çoğunlukla **hiçbir şey yapma, 00:00 UTC'yi bekle** (Türkiye saatiyle 03:00). Kota o
anda kendiliğinden yenilenir. Hiçbir durumda ücretli plana geçme. Kararın gerekçesi:
[ADR-0007](../adr/0007-zero-cost-guard.md).

Etiketler: MEASURED = yerel workerd ve Chromium'da denendi (`tests/security`), SOURCED = resmî belge,
BLOCKED = gerçek Cloudflare hesabı olmadan denenemedi.

## Her durumda çalışmaya devam edenler

MEASURED, aşağıdaki bütün durumlarda:

- Sitenin kendisi, botlarla oyun ve aynı cihazda oyun. Bunlar oda servisine hiç istek atmaz.
  Statik dosyalar Cloudflare'de kotadan düşmez (SOURCED: ADR-0007), yani site 1027 sırasında da
  açılır; gerçek hesapta denenmesi BLOCKED.
- Doğrudan bağlantıyla süren maçlar, sonuca kadar.

Duranlar: yeni oda, odaya giriş ve (kotası dolduysa) aktarmalı maç. Aktarmalı maç durur; kaybolmaz.

## Ne görürsün

| Oyuncunun gördüğü | Neden | Ne yaparsın |
|---|---|---|
| "Bugünlük online kota doldu. Saat 03:00 olunca açılır…" | Bizim oda bütçemiz doldu ya da Cloudflare günlük sınırı bildirdi (1027) | Bekle |
| Masada "Bugünlük online kota doldu", oyuncular "yalnız aktarma" kullanıyor ya da doğrudan bağlanamıyor | Yalnız aktarma bütçesi doldu | Bekle. Oyuncular "yalnız aktarma" ayarını kapatırsa doğrudan bağlanmayı deneyebilir; o zaman ağ adresleri birbirine görünür |
| "Oda servisi şu an cevap veremiyor. Biraz sonra dene." | Durable Object hata veriyor: ya onun günlük sınırı doldu ya da geçici arıza var | 10 dakika sonra bir kez dene. Sürerse 00:00 UTC'yi bekle |
| "Oda servisine ulaşılamadı. İnternetin çalışıyorsa bugünkü sınır dolmuş olabilir…" | Servis ya da internet yok. **Günlük sınır da böyle görünebilir**, aşağıya bak | Aşağıdaki üç adım |

### "Ulaşılamadı" yazıyorsa

Site ile oda servisi farklı adreslerdeyse, tarayıcı Cloudflare'in 1027 cevabını sayfadan
gizleyebilir. O zaman sayfa kotanın dolduğunu bilemez. (MEASURED: CORS başlığı olmayan bir 1027
cevabında bu yazı çıkıyor. BLOCKED: gerçek 1027 cevabında bu başlığın olup olmadığı.)

1. Tarayıcıda oda servisinin `/v1/health` adresini **bir kez** aç.
2. `error code: 1027` yazıyorsa günlük sınır dolmuştur: 00:00 UTC'yi bekle.
3. `{"ok":true,…}` yazıyorsa servis ayakta: sorun oyuncunun internetinde ya da `ALLOWED_ORIGINS`
   ayarındadır. Hiç açılmıyorsa Cloudflare durum sayfasına bak.

## Ne yapmalı

1. Bekle. Bütün günlük sınırlar 00:00 UTC'de sıfırlanır (SOURCED: ADR-0007'deki bağlantılar).
2. Aynı Cloudflare hesabındaki **başka projelere** bak. Kota hesabın tamamına aittir; başka bir
   proje de doldurmuş olabilir.
3. Üst üste birkaç gün doluyorsa sebebini ayır:
   - Başka proje dolduruyorsa `ACCOUNT_SHARE` değerini **düşür**. Bizim sayacımız daha erken durur ve
     oyuncular hata yerine doğru yazıyı ve saati görür.
   - Aktarma dolduruyorsa `RELAY = "off"` yap. Doğrudan maçlar ve odalar sürer; aktarma gereken
     maçlar başlamaz ve nedeni yazılır.
   - Oda sayısı beklenmedik biçimde yüksekse bir saldırı olabilir. Sonuç kesintidir, fatura değil.
4. Bu iki ayar `workers/signaling/wrangler.toml` içindedir ve yeni bir yayın ister. Yayın yalnız
   sahibin onayıyla ve hesabın hâlâ **Workers Free** olduğu görüldükten sonra yapılır.

## Ne yapmamalı

- **Workers Paid'i açma, ödeme yöntemi ekleme.** Panel bunu önerse de. Bugün bizi faturadan koruyan
  tek şey ücretsiz plandır; Paid hesap bazında açılır ve sınır aşımı faturalanabilir.
- TURN/SFU servisi, sunucu, ücretli veritabanı ya da alan adı satın alma.
- Kotayı aşmak için ikinci hesap açma.
- `ACCOUNT_SHARE` değerini "daha çok oda olsun" diye yükseltme. Gerçek sınır değişmez; yalnız hata
  daha geç ve daha açıklamasız gelir.
- Budget nesnesini silme ya da elle sıfırlama. Sayı bilinmiyorsa servis zaten yeni oda açmaz.
- Sayfayı ya da `/v1/health` adresini sürekli yenileme, izleme servisi bağlama. Her istek kotadan
  düşer.

## Kota doluyken istemciler ne kadar istek atar

MEASURED, `tests/security/quota.test.ts`, yerel workerd, macOS, her durumda 2 oyuncu, 15 saatlik
sahte saat, bir koşu:

| Durum | Sayfa başına en çok istek |
|---|---:|
| 1027 okunabiliyor | 1; sıfırlanmadan önce "Yeniden dene"ye basmak istek atmaz |
| 1027 okunamıyor, servis yok ya da Durable Object hatası | ilk saatte 11, sonraki 14 saatte 0; elle her deneme 1 |
| Oda bütçesi kapalı, eski oda sürüyor | ilk saatte 1, sonraki 14 saatte iki oyuncu toplam 2 |
| Yeni oda isteği | basış başına 1 |
| Aktarma bütçesi kapalı, aktarmalı maç | iki oyuncu toplam 20 mesaj, sonra 0 |

Tablo sınırdır: test bu sayıları aşarsa kırılır.

## Tatbikatı yinelemek

Gerçek servise dokunmaz, yayın gerektirmez:

```sh
corepack pnpm exec vitest run tests/security/quota.test.ts
corepack pnpm --filter @masa/web build
corepack pnpm exec playwright test tests/security/quota.spec.ts --project=chromium
```
