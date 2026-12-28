# Faz 0 raporu: GO/HOLD değerlendirmesi

28 Aralık 2026 · dal `phase-0/integration` (yalnız yerel) · ortam: tek Mac (Apple M6, macOS 27.2), Node 24.24.0

> **Güncelleme, 28 Aralık 2026:** Proje sahibi aylık maliyeti kesin 0 olarak bağladı. TURN tamamen kapsam dışı, yerine kota kontrollü WebSocket Relay ve manuel bağlantı modu geldi (ADR-0006, 0007, 0008). Aşağıdaki TURN ifadeleri tarihsel kayıttır.

## Karar: CONDITIONAL GO

Faz 1'e başlanabilir. Motor, arayüz, oda servisi ve sıfır maliyetli temel yerelde doğrulandı. **Varsayılan tarayıcı ayarlarıyla doğrudan P2P kanıtlanmadı.** Bu yüzden gerçek ağ testi (G1), taşıma katmanı (P-04) kesinleşmeden yapılmalı.

| Alan | Karar | Dayanak |
|---|---|---|
| Arayüz ve paketleme | GO | 15/15 test, üç motor; ilk sayfa JS 29,8 KiB (bütçe 180) |
| Oyun motoru | GO | 22 test, 8 özellik x 1.000 koşu, dört ortamda aynı özet |
| Oda servisi ve kurtarma | GO, yerel kanıt | 6/6 test; 64/64 kurtarma denemesi |
| Güven ve devir tasarımı | Koşullu GO | İki bağımsız inceleme; ilk tasarım reddedildi, yenisi modelde 400.000 koşuda ihlalsiz. Kod henüz yok |
| Ücretsiz çalışma | GO, TURN kapalı | Kota dolunca fatura değil hata |
| Doğrudan P2P | **HOLD, G1'e kadar** | Varsayılan ayarlarla Chrome 3/19, Firefox 0/3 |
| Herkese açık yayın | HOLD | İzin, alan adı ve Faz 2 sonu denetimi gerekir |

## Ölçümler

| Ölçüm | Sonuç | Örneklem ve sınır |
|---|---|---|
| Kanal açılışı p95 | doğrudan 16,8 ms, aktarma 148,2 ms | 60'ar bağlantı, aynı makine; internet tahmini değildir |
| Sayfa yenileyip dönme p95 | 48,9 / 188,9 ms | 30'ar oda, aynı makine |
| Kurucu kaybı sonrası devam p95 | 37,5 / 167,7 ms | 30'ar oda; oyun durumu uzlaşması dahil değil |
| Tarayıcı matrisi | 19/32 PASS, 13 FAIL | FAIL: varsayılan Chromium ve Firefox, WebKit doğrudan |
| Motor | 47.357 hamle/sn; en büyük hamle 276 B | tek makine, ağ hariç |
| LCP p95 / etkileşim p95 | 836 ms / 24 ms | n=12 / 15, yavaşlatılmış laboratuvar |
| Günlük oda kapasitesi | ölçülen 3.225, planlanan 1.075 | 4 kişi, üç kat pay; aktif süre ölçülmedi |

## Şartnameye göre önerilen değişiklikler

1. Cloudflare Pages yerine Workers statik barındırma. Cloudflare yeni projelere bunu öneriyor.
2. TypeScript 7 yerine 6.0.3.
3. Olaylar da oyuncuya göre filtrelenir. Şartnamedeki taslak yalnız durumu filtreliyordu.
4. Hamle, masadaki herkes imzalayınca kesinleşir. Tek başına "atomik lease" iki ayrı oyunu engellemiyor.
5. Kurucu devri yalnız 3 veya 4 kişilik açık oyunda. MVP'de bu yalnız yarış oyunu.
6. Filo oyununda dağıtıcı yok, çünkü dağıtıcı rakip olurdu.
7. Kısa kod yalnız kapıyı çalar, kurucu kabul eder.

## Açık riskler

| Risk | Önem | Durum |
|---|---|---|
| Aynı Wi-Fi'da veya farklı ağlarda doğrudan bağlantı kurulamaması | YÜKSEK | G1 ölçecek; aktarma arayüzü hazır tutulacak |
| Tek saldırganın günlük kotayı bitirmesi | YÜKSEK | Kodla çözülemiyor; para değil kesinti riski. Kendi alan adı azaltır |
| TURN'de kesin harcama tavanı yok | YÜKSEK | Kapalı |
| iOS arka plan askısı, gerçek Safari | ORTA | BLOCKED, cihaz gerekli |
| Kurucunun renk kartlarında elleri görmesi | ORTA | Önlenemez, ekranda yazılacak |
| Tek oyuncunun maçı durdurabilmesi | ORTA | Bilinçli bedel |
| DO aktif süresi | ORTA | P-03 ölçecek |

## BLOCKED
Gerçek telefon, CGNAT, Wi-Fi'dan hücresele geçiş, ekran okuyucular; iOS Simulator (cihaz aracı simülatör listelemedi); Android emülatörü (SDK yok); gerçek Cloudflare hesabı isteyen kota, WAF ve TURN denemeleri.

## Kanıtı yeniden üretme
```sh
(cd experiments/r02-webrtc && npm ci && npm test)     # npm run bench 13 bilinen FAIL nedeniyle 1 döner
(cd experiments/r05-engine && npm ci && npm test && npm run test:mutation && npm run browser:install && npm run test:browsers)
(cd experiments/r03-ui && npm ci && npm run check && npm run build && npx playwright test)   # Firefox için R-03-addendum
python3 experiments/r04-epoch/unanimous_model.py full 100000 1
node experiments/r06-cost/model.mjs
```
Orkestratör bunların hepsini yeniden çalıştırdı. R-02 benchmark'ı ve R-03 LCP ölçümü tekrarlanmadı, ajan ölçümüdür.

## Belgeler
Kararlar: `docs/DECISIONS.md`, `docs/adr/0001`–`0006`. Araştırma: `docs/research/`. Faz 1: `docs/backlog/phase-1.md`.

## Proje sahibinden beklenen kararlar
1. ADR'lerin ve Faz 1'in onayı.
2. G1 için geçici test bağlantısı ve cihazlar.
3. Lisans: Apache-2.0 veya MIT.
4. Renk kartlarında kurucuya güven modeli.

Sonraya kalabilir: ad ve alan adı, TURN, dama varyantı, renk kartları tasarımı ve oyuncu sınırı (P-02'yi engellemez).
