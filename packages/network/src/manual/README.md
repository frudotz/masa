# Manuel bağlantı · arayüz sözleşmesi

**ASSUMED · ürün metni.** Kullanıcı “Manuel bağlantı (deneysel)” seçeneğini kendisi açar. Kod oluşturmadan önce şu bilgileri gösterin.

> Sunucusuz bağlantı her ağda çalışmaz. Aynı Wi-Fi ağında bile bağlantı kurulamayabilir. Adres keşfi (STUN) kapalıyken denemelerimizde varsayılan ayarlı tarayıcılar bağlanamadı. Bu modda aktarma sunucusu yoktur. İki sayfayı da açık tutun ve yanıtı gecikmeden girin. Bazı tarayıcılarda yanıt için yalnızca birkaç saniyeniz olabilir. Bağlanamazsanız oda koduyla oynamayı deneyin.
>
> Kodlar ağ adreslerinizi ve bağlantı bilgilerinizi içerir. Her kodu yalnızca bağlanacağınız oyuncuya özel olarak gönderin. Bağlantı kalıcı olarak kesilirse veya sayfa yenilenirse yeni bir maç için yeni kodlar paylaşmanız gerekir.

Gizlilik için kodu ve QR’ı yalnızca arayüz belleğinde tutun. URL, depolama, analitik, konsol veya hata raporuna yazmayın. Metni her zaman verin. QR sığarsa yerel olarak üretin ve taramayı da yerel yapın. STUN kapalı başlar. Açma seçeneği bu uyarıyla aynı ekranda durur. Açıkça seçilirse Cloudflare STUN’a adres keşfi için istek gider. Her iki oyuncu bu seçeneği kendi sayfasında kullanabilir.

**ASSUMED · P-09 API.** `@masa/network` üzerinden `ManualSession`, `ManualError` ve `MANUAL_EXPERIMENTAL` kullanılır.

1. Kurucu `ManualSession.host(options, size)` ile 2–4 kişilik masa açar. Her misafir için `invite(seat)` ile ayrı davet üretir. Kurucu koltuğu 0, misafir koltukları 1’den başlar.
2. Misafir `ManualSession.guest(options, invite)` çağrısından `{ session, answer }` alır. Yanıtı kurucuya gönderir. Kurucu `acceptAnswer(seat, answer)` çağrısı yapar. Başarı, tarayıcının kodu uyguladığını gösterir. Misafir, kurucunun yanıtı girdiğini öğrendiğinde “Kurucu yanıtı girdi” düğmesiyle `confirmAnswerEntered()` çağırır. Kurucu tarafı bunu davetin süresi dolana kadar bekler, misafir tarafı düğmeden sonra 20 saniye dener. Tarayıcı bu adımda kurucunun ICE adaylarını kullanmaya başlar. Bağlantı durumu anlık görüntüden okunur.
3. `getSnapshot()` ve `subscribe(listener)` ile durum izlenir. Bağlantı `preparing`, `awaiting-answer`, `awaiting-confirmation`, `connecting`, `connected`, `interrupted` veya `ended` olur. Kurucuda boş koltuk `empty` görünür. Kurucu, bütün koltuklar `connected` ve `identified` olunca `start(terms)` çağırabilir.
4. Misafir `offer` içindeki oyun ve ayarları görüp `acceptStart()` ile onaylar. Gizli bilgili oyunlar için ADR-0002’deki oyuna özel metni bu onaydan önce gösterin. `waitingForVotes` açıkken imzalar bekleniyor. `status: playing` olduğunda `act(payload)` kullanılabilir. `close()` sayfayı veya akışı terk ederken çağrılır.
5. `paused` durumunda hamleleri kapatın ve kısa kesintinin düzelmesini bekleyin. Maç kalıcı bağlantı kaybıyla `ended` olursa mevcut sertifikalı sonucu koruyun. Sonuç yoksa maç yarıda kalmıştır. Yeni değiş tokuş yeni maç açar. Geç katılım, rövanş, aktarma, kurucu değişimi ve oyuncu çıkararak aynı maça devam bu API’de yoktur. Üç veya dört kişide kurucu, misafirlerin anahtarlarını diğer oyunculara bildirir.

**ASSUMED · hata metinleri.** Geçici kod hatası `ManualError.code` olarak gelir. Bağlantı veya maç sona ererse `links[].error` ve `end` alanını okuyun.

| Kod                                                                            | Arayüz metni                                                                         |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `invalid-code`, `truncated-code`, `checksum`                                   | Kod eksik veya bozulmuş. Kodu yeniden kopyalayın.                                    |
| `wrapped-code`                                                                 | Kod satırlara bölünmüş. Kodun tamamını tek satır olarak kopyalayın.                  |
| `code-too-large`, `too-many-candidates`, `unsupported-description`             | Bu ağ veya tarayıcı için bağlantı kodu oluşturulamadı.                               |
| `unsupported-version`                                                          | Kod bu sürümle uyumlu değil. İkiniz de sayfayı yenileyip yeni davet oluşturun.       |
| `own-code`                                                                     | Kendi davetinizi girdiniz. Diğer oyuncunun gönderdiği kodu kullanın.                 |
| `expected-offer`, `expected-answer`                                            | Bu adımda davet / yanıt kodu gerekiyor.                                              |
| `foreign-code`                                                                 | Bu yanıt başka bir davete ait. İlgili koltuğu ve daveti kontrol edin.                |
| `code-used`                                                                    | Bu kod daha önce kullanıldı. Yeni bağlantı için yeni davet oluşturun.                |
| `code-expired`                                                                 | Davetin süresi doldu veya cihaz saatleri uyuşmuyor. Yeni davet oluşturun.            |
| `no-candidates`, `gathering-timeout`, `connection-timeout`, `browser-rejected` | Bu ağda doğrudan bağlantı kurulamadı. Yeni kodlarla veya oda koduyla tekrar deneyin. |
| `connection-lost`, `invalid-message`                                           | Bağlantı sona erdi. Yeni maç için yeni kodlar paylaşın.                              |
| `start-timeout`, `start-failed`                                                | Oyun başlatılamadı. Yeni davetlerle tekrar deneyin.                                  |
| `invalid-state`, `closed`                                                      | Bağlantı bu adımda kullanılamıyor.                                                   |
