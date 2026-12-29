# Geri alma

1. Sahip yayın için açık onay vermeden uzaktaki sürümü değiştirme. Hatanın kapsamını ve çalışan maçları değerlendir; maç sırasında sekmeleri yeniden yüklemeye zorlama.
2. Son doğrulanmış kaynak sürümünü ayrı bir çalışma alanında hazırla. Hedefin önceki `VITE_BASE` değeriyle derle, kontrolleri ve çevrimdışı testleri çalıştır. Aynı kapsamda çalışan eski sekmeler kapanana kadar normal güncelleme bekler. Çevrimiçi yeni ziyaret, yayınlanan kabuğu ağdan alır.
3. Sahip onayından sonra doğrulanmış çıktının tamamını birlikte yayınla. Sunucu izin veriyorsa henüz indirilmemiş oyun dosyalarına erişim için önceki sürümün karma adlı dosyalarını da tut. Yeni başlangıçta açılışı ve çevrimdışı oyunu kontrol et.
4. Servis çalışanını kapatmak gerekirse `VITE_PWA_KILL=1` ile aynı hedef için derle ve onay sonrası yayınla. Kapatma çalışanı açık sekmeler varken etkinleşir, yalnızca bu uygulamanın aynı taban yolundaki önbelleklerini siler ve kaydını kaldırır. Maç sekmesi kendiliğinden yeniden yüklenmez. Çevrimdışı cihazlar bunu bağlanana kadar alamaz.

MEASURED: `corepack pnpm exec playwright test --config apps/web/pwa/playwright.config.ts` ile macOS arm64 üzerinde iki taban yolunda yerel derlemeler sırayla sunuldu. Başlangıçta hata veren sürümden site verilerini silmeden çıkış, açık maçta normal güncelleme ve kapatma sırasında kapsam dışındaki önbelleklerin korunması her tarayıcı ve taban yolu için ayrı bir senaryoyla sınandı.

BLOCKED: Bu kurtarma adımları gerçek cihazda veya uzak yayın ortamında denenmedi.
