# Geri alma

1. Sahip yayın için açık onay vermeden uzaktaki sürümü değiştirme. Hatanın kapsamını ve çalışan maçları değerlendir; maç sırasında sekmeleri yeniden yüklemeye zorlama.
2. Son doğrulanmış kaynak sürümünü ayrı bir çalışma alanında hazırla. Hedefin önceki `VITE_BASE` değeriyle derle, kontrolleri ve çevrimdışı testleri çalıştır. Aynı yolu kullanan yeni servis çalışanı, etkin sekmeler kapanana kadar bekler.
3. Sahip onayından sonra doğrulanmış çıktının tamamını birlikte yayınla; eski karma adlı dosyaları hâlâ açık sekmeler için tut. Yeni başlangıçta açılışı ve çevrimdışı oyunu kontrol et.
4. Servis çalışanını kapatmak gerekirse `VITE_PWA_KILL=1` ile aynı hedef için derle ve onay sonrası yayınla. Kapatma çalışanı önceki sürümün kontrol ettiği sekmeler kapanınca etkinleşir, kendi kapsamının önbelleklerini siler ve kaydını kaldırır. Çevrimdışı cihazlar bunu bağlanana kadar alamaz.

BLOCKED: Bozuk sürümden iyi sürüme geçiş ve kapatma anahtarı henüz uçtan uca doğrulanmadı. Bu adımları doğrulanmış kurtarma olarak kabul etme.
