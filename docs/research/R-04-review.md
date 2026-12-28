# R-04 bağımsız protokol ve güvenlik incelemesi

2026-12-28 · İncelenen sürüm `b6d1bcf9116aca00ed49c89b8b42a50a7af48013`

**ASSUMED — Karar gerekçesi.** Devir tasarımını bu haliyle uygulamayın. Aynı yetkili iki ayrı çoğunluk oluşturabiliyor. Dürüst istemcilerde de bekleyen bir hamle ile devir kaydının sırası çelişiyor. MVP için yarışta tek devir, tüm kalan oyuncuların doğruladığı ortak kayıt ve belirsizlikte kontrollü bitiş yeterli.

**MEASURED — Kapsam.** macOS 27.2.1 arm64, Python 3.9.6, tek yerel çalışma ağacı. `nl -ba` ile [0002](../adr/0002-authority-and-trust-model.md), [0003](../adr/0003-host-migration-and-epochs.md), [0004](../adr/0004-room-credentials-and-signaling-auth.md), [R](R-04-threat-model.md) ve [Plan](../MASTER_PLAN.md) §§4, 5, 8 ile ilgili kabul maddeleri incelendi. Konumlar bu sürümdeki satırlardır. Model komutları aşağıda.

**ASSUMED** etiketi tüm tasarım çıkarımları ve düzeltmeler için geçerlidir. **CONFIRMED** adımları verilen bir karşı örneği veya metindeki doğrudan çelişkiyi, **PLAUSIBLE** belirtilmemiş bir uygulama seçimine bağlı riski gösterir. **BLOCKED** ürün, gerçek tarayıcı/cihaz ve uzak DO testleri. Bu sürümde yalnızca tasarım ve ek model var, uzak çalışma kapsam dışı. **SOURCED** dış teknik bilgilerde bağlantıların erişim tarihi 2026-12-28.

## 0003 · Devir ve sonuç

### E1 · BLOCKER · CONFIRMED · Bir yetkili iki geçmişi kesinleştirebilir

0003 L17–22, 49–55, 81, R L58–59, 266, 274. Üç koltuktan A yetkili ve sıra A’da. A aynı öncekine bağlı iki farklı yasal hamleyi imzalar. B yalnız X’i, C yalnız Y’yi alır. X için A+B, Y için A+C imza verir. İkisi de kararlı, I4 yanlış. B ve C kurallara uydu. Yıldız ağda birbirlerinin kaydını görmeleri gerekmez. H-05’in anında uyuşmazlık uyarısı çıkmaz. Tek GRANT ve geçerli imzalar bunu dışlamaz.

**En küçük düzeltme.** Güven varsayımını yazın. Tek değiştirilmiş istemciye karşı MVP’de aynı konumda tek oy kuralını kalıcı yapın, hamleye tüm üyelerin, devre tüm kalanların imzasını isteyin. Çoğunluk korunursa I4/I10 iddiasını kalıcı kayıt tutan dürüst istemcilerle sınırlayın ve H-05’i iki kayıt karşılaştırılabildiğinde saptama olarak değiştirin.

### E2 · BLOCKER · CONFIRMED · OPEN ile I9 aynı anda uygulanamıyor

0003 L20–21, 35–41, 57, R L399–403, 416–423. A, B, C, D için son kararlı kayıt P. A, X’i önerip tek başına imzalar. D’nin süresi dolar. L41 uyarınca A yetkili kalır, yeni üyeler A, B, C olur. A ve B katılır, C’ye X ulaşmamıştır. En ileri taban P·X’tir. D’ye de X gönderilmemiştir. Eski çoğunluk artık üç imza toplayamaz. Önceki kaydın kesinleşmesi şartsa bu OPEN ilerleyemez. Modeldeki gibi eklenirse aynı A’nın P’den sonra iki kararsız kaydı olur. **MEASURED** Deney 1 bu eksik denetimi gösteriyor.

**En küçük düzeltme.** OPEN’ı oyun revizyonunu artırmayan, seçilen tam öneki yeni dönemde onaylayan ayrı bir kurtarma adımı yapın. Katılım kanıtını ve taban seçimini her imzacı doğrulasın. Onay tamamlanmadan yeni hamle yok. Yalnız yerelde kararlı görünen kayda dönmek de güvenli değil. Başka yerde yeterli imzası bulunan bir hamle silinebilir.

### E3 · HIGH · PLAUSIBLE · Kayıp oy geçmişi çoğunluk kesişimini boşa çıkarır

0003 L18, 33–39, 50–52, 82, 0004 L89–93, R L138. A+B, P·X’i onaylar. A ayrılır. B imza anahtarını korur ama ACK ile kalıcı yazma arasındaki kapanışta X’i kaybeder. B, C’deki kararlı P’yi yeniden onaylar. B+C şimdi P·OPEN üzerinde birleşebilir. Her iki çoğunlukta da B var, fakat X yok. **MEASURED** Deney 2’de I4 başarısız. Tüm depo silinirse eski anahtar da yoktur. O durumda sahibin izninin maç anahtarını nasıl geri getireceği tanımsızdır. Anahtar değişimine kendiliğinden izin verildiği varsayılmadı.

**MEASURED — Deney 2, dört koltuklu I10 izi.** ABCD’de X’i yalnız A ve B imzalar. B son kaydını kaybeder ve P’yi yeniden onaylar. Bu izde A’nın süresinin dolduğu ve B ile C’nin şüphe bildirdiği varsayıldı. BCD için gereken katılım ve çoğunluk 2’dir. B+C, P·OPEN’ı kesinleştirir. D yeni sözü vermeden gecikmiş X’i onayladığında eski ABCD’de A+B+D ile X ilk kez kararlı olur. Yeni tabanda X yoktur. I10 denetimi başarısız olur.

**En küçük düzeltme.** İmzayı göndermeden önce dönem sözü, kabul edilen tam önek veya kurtarılabilir kontrol noktası ve son oy birlikte kalıcılaşsın. JOIN bu durumun değişmez kopyasını taşısın. Eski bir kaydı yeniden onaylamak yeterli sayılmasın. Kanıtı veya anahtarı kaybolan koltuk bu maçta oy kullanmasın. Yeterli güvenilir katılım yoksa maçı bitirin. **SOURCED** [Lamport, §2.5](https://lamport.azurewebsites.net/pubs/paxos-simple.pdf) yanıt öncesi kalıcı kayıt gereğini açıklar.

### E4 · MEDIUM · PLAUSIBLE · DO’nun OPEN bilgisinin kanıtı eksik

0003 L22, 35–41, 58, R L381–385, 409–412, 424–425. Aşağıdaki örnek beş koltuklu genel kural içindir. ABCDE’de X’i ABC imzalamıştır. Üyelik BCDE, CDE, DE şeklinde küçülür. İkinci dönem açılmaz. Üçüncüye CDE katılır ama X’i içeren OPEN’ı yalnız C imzalar. DO yalnız yetkilinin beyanıyla üçüncü dönemi kararlı sayarsa DE için gereken sayı 3’ten 2’ye iner. D ve E, X’siz bir taban açar. Buna karşılık C ve D gerçekten imzalayıp rapor gecikirse DO hâlâ 3 ister. Bu ikinci durum yalnız ilerlemeyi engeller.

**En küçük düzeltme.** DO, farklı üyelerin aynı dönem ve taban için verdiği imzaları doğrulasın. Herhangi bir üye belgeyi tekrar verebilsin. Bilinen kararlı dönem yalnız ileri gitsin. GRANT içine karar anındaki `need`, üyelik geçmişinin özeti ve son kanıtın kimliği girsin. Daha eski rapor yeni kararı değiştirmesin. Geciken kanıtla reddedilen talep tekrar değerlendirilsin.

**ASSUMED — Sağlam kısım.** Yalnız küçülen iç içe kümelerde her eski üye kümesi için `|J| + qᵢ > |Mᵢ|` kesişimi sağlar. Bu, aynı koltuk kimliği ve korunmuş oy geçmişi gerektirir. İki ila dört koltukta eski eşik en çok 2’dir, yeni çoğunluk zaten en az 2’dir. **MEASURED** Deney 3’te kesişim kaybı yok.

### E5 · HIGH · CONFIRMED · I8 iki ayrı kesinleşme kuralı içeriyor

0003 L56, 60, 87–94, Plan L270, 288. A’nın son imzalı hamlesi matı kanıtlıyor. B’nin ACK’i yok. I8 sonucu hemen sayıyor, L94 ise B itiraz ettiğinde aynı maçı sonuçsuz kapatıyor. Daha genel olarak A aynı konumdan bir mat ve bir başka yasal hamle imzalarsa yalnız ikinci dal B’nin ACK’ini alabilir. O dalda B daha sonra mat ederse iki ayrı imzalı bitiş kanıtı vardır. İlk dalı yalnız imzalarla kesinleştirmek geri alınamaz bir karar vermez.

**En küçük düzeltme.** Sonucu yalnız tek kesinleşmiş önekten türetin. Son hamle yeterli onayı taşıyorsa ek GAME_OVER turu gerekmez. İtiraz, eski dönem mesajı veya zaman aşımı kesin sonucu değiştirmesin. Kanıtsız bitiş yerel ve geçici kalsın. İki kişide iki oy gerekir.

### E6 · HIGH · CONFIRMED · Üç kişide olağan ayrılık için geçiş eksik

0003 L26–43, 79–82, 87–88. A düştüğünde B+C iki şüpheyle B’yi seçip iki oyla açabilir. A hâlâ üyeyse süresi dolunca BC’ye küçülmek zorunlu. B sağlıklı, C tek başına iki şüphe sağlayamaz. B devri kendi istese bile L32’de seçilecek şüpheci bulunmayabilir. Aynı sorun ilk ayrılan sıradan bir misafir olduğunda da oluşur. Ayrıca ilk OPEN gecikirse 15 saniye sonra yeniden talep hakkı, A çevrimdışıyken C’ye eksik ikinci oyu sağlamaz.

**En küçük düzeltme.** Üyelik değişimi, gönüllü devir ve arıza seçimini ayırın. Süre dolumunda DO sağlıklı yetkiliyi koruyabilsin, gönüllü devirde hedef açıkça belirtilsin. Üçten ikiye geçişi ve ayrılanın sırasını oyun kuralına yazın. Süre sonunda geçerli geçiş yoksa kontrollü bitirin. İki koltuktan yeni devir başlatmayın.

### E7 · MEDIUM · CONFIRMED · GRANT verildiği anda eski çoğunluk durmuyor

0003 L26–34, 60, 64–69, R L107–109, 263–267. B ve C şüphe bildirir. DO kararı yoldayken B’nin A ile bağlantısı düzelir. Henüz söz vermeyen B, A’nın X hamlesini onaylayabilir. Yeni açılış X’i içerirse I10 korunur ama M-07’nin koşulsuz beklentisi tutmaz.

**En küçük düzeltme.** M-07’yi yeterli sayıda kalıcı JOIN sonrasına bağlayın. I12 için son güncel çoğunluk yanıtını ölçün, boşta imzalı canlılık yanıtı kullanın ve uyanışta tekrar doğrulayın. Şüphe kayıtlarına dönem ve geçerlilik süresi koyun.

**ASSUMED — Diğer kurallar.** DO tek işlemde güncel dönemi kontrol ederse I1, gizli oyunda yetkili değişikliği reddedilirse I7 tutarlı. Gizli oyunda kick, dağıtıcı değişimi başlatmamalı. I2–I6 için E1–E3 ve A1, I8–I12 için E2, E4–E7 ve A2–A3 geçerli.

## 0002 · İmzalar ve oyunlar

### A1 · HIGH · PLAUSIBLE · START içindeki anahtarların kaynağı ve imzalanan alanlar belirsiz

0002 L13–18, 35–37, 98, 0003 L19–22, 51–54, 0004 L56, 67–71, Plan L254–281. Yıldız ağda C’nin doğrudan gördüğü uç A’dır. B’nin anahtarını yalnız A’nın ilettiği START’tan öğrenirse C, B’ye hangi anahtarın ait olduğunu bağımsız doğrulayamaz. Yalnız `actionId` imzalayan bir ACK de aynı kimliği paylaşan iki ayrı öneriyi ayıramaz.

**En küçük düzeltme.** Her koltuk kendi doğrulanmış oturumunda anahtarını kaydetsin. DO’nun imzalı listesi anahtar özetlerini bağlasın. Herkes tek START özeti üzerinde anlaşsın. Sürümlü, kanonik imza girdisi türü, oda/maç, START özeti, dönem, koltuk, oturum nesli, sıra, eylem kimliği, beklenen revizyon, önceki özet ve yükü kapsasın. ACK tam kayıt özetini ve revizyonu, sonuç son öneki bağlasın. Sohbet için ayrı tür ve sıra kullanın. Geçmiş imzaları o dönemin listesiyle doğrulayın. Tekrarlı eylem denetimini dönem ve kontrol noktası boyunca koruyun. **ASSUMED — Sağlam kısım.** Yeni maçta gerçekten yeni ve doğrulanmış anahtarlar kullanılırsa eski imza yeni anahtarla geçmez. Maçlar arası başarılı tekrar gösterilmedi.

### A2 · MEDIUM · PLAUSIBLE · Zar katkısını kimin ne zaman vereceği belirsiz

0002 L34–39, R L90–94, 277–280, Plan L330. Yetkili A kendi turunda B’nin katkısını aldıktan sonra B’yi kopuk sayıp C’den de katkı isteyebilir. İki misafir aynı bağlantı listesini göremez. Ayrıca yeni yetkili ilk kez k’ncı zarda zincirini açarsa önceki doğrulama noktasına kaç adımda dönüleceği belirtilmemiş.

**En küçük düzeltme.** Başlangıçta zincir uzunluğu ve koltuk başına uç sabitlensin. Gizli sondan geriye doğru her önceki halka bir sonrakinin alan ayrımlı özeti olsun. İlk yayımlanan uç sıfırıncı halkadır. k’ncı açılıştan o koltuğun son doğrulanmış j’nci halkasına k−j adımla dönün. İleri yönde yayımlanacak değerleri önceden açmayın. Sınırı, tükenmeyi ve örnekleme tekrar sayacını tanımlayın. Atıcı, yetkili, tek katkıcı ve k ortak kayıtta önceden belirlensin. Yetkili atıyorsa önce kendi isteğini, ardından belirlenmiş diğer koltuk katkısını imzalasın. İkinci katkıyı reddedin.

### A3 · HIGH · CONFIRMED · Bekleyen zarda yetkili değiştirmek aynı atışı korumuyor

0002 L35–40, 0003 L38–39, 59, 87–88, R L93–94, 278–279. A katkıyı aldı ve sonucu gördü, açılışı yayımlamadan düştü. B’nin kendi zinciri aynı k ve katkıyla A’nın atışını yeniden üretmez. L40’ın yeniden attırması A’ya seçici iptal olanağı verir. İki kişide sıradaki yetkili zaten yoktur. Eski açılış seçilen tabanda bulunuyorsa yeniden atmak I11’i bozar. İlk açılış hiç kayda girmediyse son zincirde tek sonuç kalması mümkündür. Bu, iki kez denemeyi önlemez.

**En küçük düzeltme.** Katkıyı açılıştan önce kesinleştirin. Kurtarmada açılmış sonucu aynen devralın. Bekleyen isteği yalnız ilk yetkilinin aynı kanıtıyla kapatın. Yeni yetkili eski kanıtı doğrulayıp kendi döneminde kaydetsin. Süre dolarsa doğrulanmamış maçı bitirin. Aynı k için yeni kaynak veya katkı yok. Özellikle ilk katkıcı yeni yetkili olursa iki girdi de aynı kişinin kontrolüne geçmemeli. R-03 bu durumları ayrı denesin.

### A4 · MEDIUM · CONFIRMED · Hücre kanıtı gemi kaydını doğrulamıyor

0002 L47–52, 91–92, R L78–79, 275–276. **ASSUMED — Sağlam kısım.** Taze gizli tohum ve bağımsız hücre tuzlarıyla maç, koltuk ve hücreye bağlı isabet cevabı hemen denetlenebilir. Sonda tohumdan tuzlar ve her hücrenin iki olası değerinden doluluk bulunabilir. Ancak bitişik dolu hücrelerin hangi gemiye ait olduğu ve gemi kaydının ayrı tuzu bundan çıkmayabilir. Batış anında kaydı açmak en azından isabetlerin gruplamasını ve gemi türünü açıklayabilir. Daha önce vurulmamış hücre içeren hatalı bir kaydı açtıktan sonra sızıntı geri alınamaz.

**En küçük düzeltme.** Oyun kuralı izin veriyorsa batış bilgisini sona bırakın. Aksi halde gemi kaydına ayrı alan ve tuz, maç, koltuk, sabit gemi kimliği, tür ve sıralı hücreler bağlayın. Yalnız tümü vurulan kaydı açın. Sonda tüm kayıtları ve tuzları açıp birleşimi, ayrıklığı, kuralları ve batış zamanlarını doğrulayın. Ekran metni son açıklamayı ve anlık kontrolün sınırını söylesin.

### A5 · MEDIUM · CONFIRMED · Yalnız kazananın açıklaması oyunu kapatmıyor

0002 L52–61, R L241, 276. İki taraf da eksik gemi yerleştirdiyse tüm hücreler cevaplandığında beklenen isabet sayısına kimse ulaşmayabilir. Kazanan yoksa açıklama da yoktur. Kaybedenin kanıt borcu bulunmadığından H-07 her iki yerleşim için sağlanmaz.

**En küçük düzeltme.** Kazanma iddiası, teslim veya hedeflerin tükenmesi aynı doğrulama aşamasına girsin. Her iki taraf için aynı süre geçsin. İki geçerli yerleşimde kayıt sonucu geçerli, iki geçersizde sonuç yok. Tek geçersizde yalnız geçerli tarafın kurallarla kanıtlanmış kazanımı kabul edilsin. Eksik veya reddedilen açıklamada süre sonunda doğrulanmadı gösterin. Bunun kaybedene sonucu engelleme imkânı verdiğini belirtin.

### A6 · MEDIUM · PLAUSIBLE · Karıştırma denetimi tek bir dağıtımı tanımlamıyor

0002 L67–73, R L225, 273–274. **ASSUMED — Sağlam kısım.** Sabit kadro, ortak tek taahhüt, koltuk başına tek katkı, sabit sıra ve algoritma altında katkıları son gören dağıtıcı desteyi öğrenir, sırf bu yüzden ikinci bir deste seçemez. Metin sırayı sabitlemiyor. Dağıtıcı iki farklı sıralamayı da geçerli saydırabiliyorsa beğendiği dağıtımı seçebilir. İki misafirin katkılarını geliş veya koltuk sırasında değerlendiren iki istemci farklı desteler bulabilir. Ayrıca dağıtıcı beğenmediği dağıtımı iptal edip yeni maç açabilir. Yeniden başlatma sayacı bunu yalnız görünür kılar.

**En küçük düzeltme.** Denetim tutulursa kadroyu ve tek ortak taahhüdü katkıdan önce kilitleyin. İmzalı katkılar taahhüde bağlı ve koltuk sıralı olsun. Karıştırma sürümünü, tekrar karıştırma girdisini, dağıtım/çekiş sırasını ve alıcının saklayacağı imzalı teslim kanıtını belirleyin. Farklı kayıtları karşılaştırmadan H-05, gerçek teslimle karşılaştırmadan H-04 sağlanamaz. Açılış yoksa doğrulanmadı gösterin. Yeni dağıtım açık onay gerektirsin.

### A7 · HIGH · CONFIRMED · Kart denetimi diğer elleri açıklıyor

0002 L70–73, 87–90, 99–100, R L270–273, Plan L314–318, 355, 481, 513. Maç bitişinde tohum ve dağıtım sırası alan misafir diğer elleri yeniden hesaplayabilir. Hazır ekranı yalnız kurucunun erişimini bildiriyor. Gizlilik kontrolünün ağda açık kart kimliği araması bu açıklamayı kaçırır.

**En küçük düzeltme.** MVP’de son tohumu paylaşmayın. Güvenilen dağıtıcı, cihazın güvenli rastgelelik kaynağı, oyuncuya özel görünüm ve envanter testleri kalsın. Sonradan bağımsız karıştırma denetimi iddiasını kaldırın. H-01’de bitiş ve rövanş dahil başkasının elini yeniden oluşturmaya yetecek alanları da denetleyin.

## 0004 · Odaya giriş ve bağlantı kimliği

### K1 · HIGH · CONFIRMED · Lobide imzalanacak maç anahtarı henüz yok

0004 L65–74, 0002 L13–17, Plan L276–281. İki oyuncu lobide bağlanıp sonra oyun seçiyor. Bağlantı kimliği için maç ve o maçın anahtarı gerekiyor. Anahtarlar START sırasında oluşuyor. Beklemek lobiyi kilitler, kontrolü atlamak ilk bağlantıyı korumasız bırakır.

**SOURCED** [W3C WebRTC, yapılandırma](https://www.w3.org/TR/webrtc/#dom-rtcconfiguration-certificates) ve [RTCCertificate](https://www.w3.org/TR/webrtc/#rtccertificate-interface) uyarınca önceden üretilmiş tek sertifikanın parmak izleri okunabilir. Varsayılan sertifikalar bağlantı başına üretilir, yapılandırılmış sertifika kümesi sonradan değiştirilemez. [RFC 8842 §§3–5](https://www.rfc-editor.org/rfc/rfc8842.html#section-3) aynı sertifikanın başka bağlantıda da kullanılabildiğini açıklar. [RFC 8827 §7.4](https://www.rfc-editor.org/rfc/rfc8827.html#section-7.4) kimlik doğrulamasında tüm parmak izlerinin kapsamını ele alır.

**En küçük düzeltme.** Maçtan bağımsız oda anahtarını oturum kurulurken kaydedin. Tek sertifikayı önceden seçin veya yerel teklif/yanıt oluştuktan sonra fiilen sunulan algoritma ve parmak izi kümesini imzalayın. Oda, iki koltuk ve nesilleri, yön ve taze görüşme kimliği dahil olsun. Karşı taraf tam kümeyi eşleştirmeden uygulama verisi kabul etmesin. Aynı bağlantıda ICE yenilemesi tek başına yeni kimlik sağlamaz. Yeniden görüşmede kontrolü tekrarlayın, yeni bağlantıda eski izi varsaymayın. START maç anahtarlarını bu oda kimliklerine bağlasın.

### K2 · MEDIUM · CONFIRMED · Davet doğrulaması devir ve yenileme boyunca tanımsız

0004 L19, 30–36, 69–74, 80–90, R L61, 134–138, 256. Bağlantıyla gelen B, kodla gelen C yeni yetkili olunca C’den davet anahtarına dayalı kanıt bekler. C’de bu bilgi hiç olmadı. Benzer biçimde bağlantı yenilendiğinde eski oyuncuların yeni davet sırrı yoktur. B sayfayı yenilerse eski türetilmiş anahtarın saklanması da belirtilmemiştir.

**En küçük düzeltme.** Kanıt ilk davette sahibin kalıcı oda anahtarını sabitlesin. Daveti sahip cihazı oluştursun, hizmet yalnız katılım doğrulayıcısını alsın. Davet nesli, rol, oda ve anahtar aynı doğrulama girdisinde olsun. Yeniden bağlanmada sabitlenen anahtarı, devirde sahibin önceden imzaladığı halef listesini ve GRANT’ı kullanın. Sinyal hizmetine karşı güvence isteniyorsa aynı hizmetin tek başına imzaladığı kadro ve GRANT yeterli olmaz. Kimlik zinciri kayıpsa yeni davet isteyin. Rotasyon mevcut üyelerin kimliğini değiştirmesin. Kanıt konuğu sahibine doğrulamaz, ortak sır sahibi kişiler arasında ayrım yapmaz. Hizmet tek başına eski etiketi iletse bile taze bağlantı imzası gereken yerde bu yeterli değildir.

**SOURCED** [RFC 5869 §3.2](https://www.rfc-editor.org/rfc/rfc5869.html#section-3.2) farklı kullanım bağlamlarını, [RFC 2104 §2](https://www.rfc-editor.org/rfc/rfc2104.html#section-2) ortak anahtarla mesaj doğrulamayı tanımlar. **ASSUMED** Ayrı katılım ve eş doğrulama bağlamları yerinde. Aynı davetle yeniden gönderilebilen katılım kanıtı, iptale kadar davetle aynı gizlilikte tutulmalı.

### K3 · MEDIUM · PLAUSIBLE · Kapı onayı ve yeniden deneme aynı rezervasyona bağlı değil

0004 L24–36, 80–83, R L249–250, 300–301. Son boş yer için bir kapı onayı beklerken bağlantıyla gelen oyuncu oturur veya sahip odayı kilitler. Geç onayda yeniden kontrol ve onayın henüz soketi olmayan konuğa iletim yolu belirtilmemiş. Eski bir `joinId` için önbellekten yanıt vermek de koltuk iptalini atlayabilir.

**En küçük düzeltme.** Bekleme isteğini oda, başvuru, istemcinin geri dönüş doğrulayıcısı ve süreye bağlayın. Sınırlı durum sorgusu veya bekleyen HTTP yanıtı kullanın. Tek işlemde başvurunun geçerliliği, oda kilidi, kapasite, davet nesli ve izleyici kuralını denetleyip bir kez yer ayırın. Tekrar yalnız aynı kanıtla hâlâ geçerli aynı koltuğu döndürsün. Başvuru kimliği tek başına yetki vermesin. **ASSUMED** Kısa kodun yalnız kapıyı çalmaya yetmesi ve kabul öncesi eş verisi gönderilmemesi doğru sınır.

### K4 · HIGH · PLAUSIBLE · Aynı nesilde iki bilet ve yarım kalan bağlantı kabulü

0004 L21, 40–47, 53–63, 80, R L252, 257–259. İlk yanıt gecikir. Aynı istek ikinci kez geldiğinde nesil değişmeden yeni bilet çıkar. İkisi de farklı ve tek kullanımlı olabilir. Eski soketi kapatan kural yalnız daha yüksek nesli kapsar. İki bilet aynı nesil için yarışırsa kazanan tanımsızdır. Ayrıca bilet kaydının silinmesiyle soket kabulü arasında kapanış olabilir.

**SOURCED** [Cloudflare depolama işlemleri](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#transaction) ve [acceptWebSocket](https://developers.cloudflare.com/durable-objects/api/state/#acceptwebsocket) ayrı işlemler tarif ediyor. Birlikte geri alınmaları belgelenmiyor. [W3C Web Locks §2.2](https://www.w3.org/TR/web-locks/#lock-managers) kilit yöneticisini aynı depolama bölmesiyle sınırlar.

**En küçük düzeltme.** Her nesil için en fazla bir geçerli bilet ve bir etkin bağlantı kimliği tutun. Tekrarda bekleyen bileti geçersiz kılın. Kabulde oda, koltuk, güncel nesil, tekil kimlik, üyelik, son süre ve kullanılmamış olmayı tek işlemde doğrulayıp tüketin. Sonra soketi bağlayın. Yarım kalan kabul için yeni doğrulanmış istekle kurtarma sağlayın. Her mesajda etkin bağlantıyı denetleyin. İptal ve devirde eski biletleri de kapatın. S-04/S-10’a ters sırada iki yanıt ve işlem sonrası kapanışı ekleyin.

### K5 · MEDIUM · CONFIRMED · Gecikmiş bir tekrar çevrimdışı koltuğu donduruyor

0004 L40–49, R L133, 257–259. Birinci ve ikinci dönüş sırayla başarılı olur. İlk isteğin gecikmiş kopyası geldiğinde artık son geçişle eşleşmez. Koltuk çevrimdışıysa L47 sahibi devreye girmeye zorlar. İki sekme aynı başlangıçtan ayrı ardıllar seçtiğinde de kaybeden aynı dala girer.

**En küçük düzeltme.** Yerel kilit altında yarım işlemi tekrar kullanın. Başarıyı yalnız beklenen nesil için kalıcılaştırın. Geç veya tanınmayan istekleri genel hatayla ve sınırlı hızda reddedin. Yalnız doğrulanabilen yeniden kullanım için uyarı üretin. Eşleşmeyen her istek koltuğun durumunu değiştirmesin. **ASSUMED** Tek bekleyen işlem ve kayıp yanıt durumunda aynı çifti yeniden göndermek ikinci rotasyonu önler.

## Modelin sınırı ve tekrarlanabilir kontroller

**MEASURED — Kaynak karşılaştırması.** R L372–432’deki tek Python eki, 0003 L17–41 ile karşılaştırıldı.

| Kural | Ekte yapılan | Sonuca etkisi |
|---|---|---|
| `need` | L381–385, 408–412 yalnız alt kümeler seçiyor, bilinen dönemi GRANT anında donduruyor. L424–425 raporda tüm kararlı kayıtların en yüksek dönemini bir anda biliyor. | Formül uyuyor. Oyun önerileri ancak kararlı OPEN’dan sonra yapıldığı için tam modelde son kararlı hamlenin dönemi de kullanılabilir. Kısmi, hatalı veya sırasız raporlar sınanmıyor. |
| `promise` | L378–380, 405–407, 413–420 söz ve kayıt bellekte hiç kaybolmuyor. JOIN anındaki mesaj yerine açılış anında hâlâ aynı dönemde olanlar ve güncel kayıtları okunuyor. | Daha yüksek söz vermiş birinden gecikmiş JOIN gelmesi, kayıp yazma, gerçek çökme ve yeniden başlatma yok. 0003 L99’daki çökme iddiası bu kapsamı aşıyor. |
| Taban | L418–423 son dönem ve uzunluk, ardışık revizyonda satır 38 ile eşdeğer. Tek doğrusal yetkili eşit uzunlukta çelişki üretmiyor. | En ileri kayıt kararsız da olabilir. İmza, tamlık, geçmiş üyelik ve ortak kontrol noktası kanıtı yok. |
| OPEN ve iddialar | L386–407, 422–425 gönderim anında `opened` işaretleniyor. Öneri için ayrıca küresel `stable` aranıyor. I10 tüm gönderilmiş açılışlara bakıyor. I9 yalnız normal öneride sınanıyor. | I10 için daha erken kontrol var, I9 için bir yol eksik. I4 ve I10 denetleniyor. I1–I3 kısmen yapı gereği, I5–I8 ve I11–I12 test edilmiyor. Şüphe, saat, teslim garantisi ve ilerleme ölçülmüyor. İki kişide ve üç devirden sonra da GRANT üretilebiliyor. |

### Deney 1 · OPEN için kapı denetimi

**MEASURED** Her tohum ve sürüm için 50.000 iz, iz başına en çok 200 adım. İki paralel süreç. `check-open` yalnız L422 sonrasına denetim ekler. Ekteki diğer özel sürüm dallarına girmez. Sayılar ihlal görülen izlerdir.

| Tohum | Orijinal `full` | Kararsız tabana eklenen OPEN bulunan izler |
|---|---:|---:|
| 7 | 0 | 26.889 |
| 8 | 0 | 26.659 |

**ASSUMED** Bu sayıların gerçek maç sıklığına karşılığı yok. Başarısızlık I9’un tüm kayıtları kapsayan okumasına ait. Her izde aynı yetkilinin iki önerisi olduğu veya I4’ün bozulduğu sonucuna varılamaz. E2 aynı yetkilinin kaldığı ayrı tanıktır.

```sh
R=docs/research/R-04-threat-model.md
for s in 7 8; do
  (
    for mode in full check-open; do
      {
        sed -n '372,422p' "$R"
        if [ "$mode" = check-open ]; then
          echo "                    assert base in stable, 'I9 OPEN on unstable base'"
        fi
        sed -n '423,432p' "$R"
      } | python3 - "$mode" 50000 "$s" 200 | sed "s/^/seed=$s /"
    done
  ) &
done
wait
```

### Deney 2 · Tek kabul kaybı

**MEASURED** Üç ve dört koltukta birer kontrol ve birer kayıp olmak üzere dört belirlenmiş iz. Ekin ACK, I4 ve I10 denetimleri aynen kullanıldı. İki kalıcı kayıt kontrolü geçti. B son kaydını kaybedip eski kararlı kaydı tekrar imzalayınca üç koltukta `I4 stable logs diverge`, dört koltukta `I10 stale epoch committed outside new chain` ile iki iz başarısız oldu. Kayıp olayı eklendi, tarayıcı depolaması taklit edilmedi.

```sh
R=docs/research/R-04-threat-model.md
{
  sed -n '372,393p' "$R" | sed 's/n = rng.randint(2, 6)/n = int(rng)/'
  cat <<'PY'
    P = log[0]
    X = P + ((1, 1),)
    sent[1].append(X)
    for j in (0, 1):
        log[j] = X
        ack(1, X, j)
    if variant == 'lost':
        log[1] = P
        ack(1, P, 1)
    cfg[2] = cfg[1] if n == 3 else cfg[1] - {0}
    known_at[2] = 1
    holder[2] = 1
    cur[1] = cur[2] = 2
    J = [1, 2]
    assert len(J) == need(2)
    base = max((log[j] for j in J), key=lambda l: (l[-1][0], len(l)))
    O = base + ((2, 'open'),)
    opened.add(2)
    sent[2] = [O]
    for j in J:
        log[j] = O
        ack(2, O, j)
    if n == 4:
        assert O in stable and cur[3] == 1
        log[3] = X
        ack(1, X, 3)
for n in [3, 4]:
    for v in ['durable', 'lost']:
        try:
            run(n, v)
            print(n, v, 'OK')
        except AssertionError as err:
            print(n, v, err)
PY
} | python3 - trace 1 1 0
```

### Deney 3 · Ardışık küçülme

**MEASURED** Son bilinen kararlı üyelikten sonra bir ila üç geçiş, başlangıçta 3–6 koltuk, eşit veya küçülen üyelik, en az iki kalan. Her kabul edilebilir en küçük JOIN kümesi, kapsanan her eski dönemin her en küçük ACK çoğunluğuyla karşılaştırıldı. Sırasıyla 108, 1.200, 5.500 ve 58.470 çiftte sıfır ayrık çift. Bu tarama yalnız küme kesişimini denetler.

```sh
python3 - <<'PY'
from itertools import combinations
def q(n): return n//2+1
def walk(hist):
    global checks,miss,denied
    if len(hist)==4 or len(hist[-1])<3: return
    for n in range(2,len(hist[-1])+1):
        k=max([q(n)]+[len(m)-q(len(m))+1 for m in hist])
        for sub in combinations(hist[-1],n):
            if k>n:
                denied+=1
                continue
            for j in combinations(sub,k):
                for m in hist:
                    for a in combinations(m,q(len(m))):
                        checks+=1
                        miss+=set(j).isdisjoint(a)
            walk(hist+[sub])
for n in range(3,7):
    checks=miss=denied=0
    walk([tuple(range(n))])
    print(n,checks,miss,denied)
PY
```

## Önerilen en küçük MVP

**ASSUMED — Plan L270–290, 311–334, 410–437, 504–514.** Güvenilen DO, dürüst uygulama dağıtımı ve en çok bir kural dışı oyuncu varsayımıyla aşağıdaki sınırlar önerilir. Bunlar kabul testlerinin yerine geçmez.

- **Yarışta tek devir.** Sabit kadroda her hamle için tüm üyelerin aynı kayıt üzerindeki kalıcı oyunu isteyin. Yetkilinin imzalı önerisi kendi oyu olsun. Üç veya dört kişide yalnız yetkili düşünce girişleri dondurun. DO tek işlemle dönemi artırıp kalan tüm koltukları ve yeni yetkiliyi bağlasın. Kalanlar önce eski oyu kapatsın, son kabul ettikleri kayıtları değiş tokuş etsin. Aynı son revizyon ve kayıt özeti, tam imza kümesi, doğrulanmış oyun geçmişi ve önceden kabul edilmiş ayrılma kuralı varsa kalanların tamamı yeni dönemi imzalasın. Hiçbir eski karar bu imzacılardan bağımsız tamamlanamaz. Uyuşmazlıkta, çözülemeyen zarda veya ikinci kayıpta kontrollü bitirin. Eski yetkili bu maça oyla dönmesin. **Bedel.** En yavaş oyuncu beklenir. Bir kişi oyunu durdurabilir. Ardışık devir ve değişken üyelik yok.
- **Sonuç ve rastgelelik.** İki kişide ortak son kayıt, gizli oyunda aynı dağıtıcıyı bekleme ve süreli bitiş. Yarışta uzun zincir yerine atış başına tek taahhüt, sabit katkıcı, tek açılış ve süre sınırı. **Bedel.** Ek mesaj turu ve seçici iptalde maç kaybı.
- **Gizli oyunlar.** Filoda iki imzalı, ayrı tuzlu tam yerleşim taahhüdü ve yalnız iki oyuncu arasında önceden açıklanmış, geçici son doğrulama yeterli. Atışları tekrar oynatıp iki yerleşimi de denetleyin, özel veriyi dışa aktarmayın. Kartlarda A7’yi uygulayın. **Bedel.** Filo yalanı ancak sonda bulunur, yerleşimler sonda karşılıklı görünür. Kart dağıtıcısının elleri görmesi veya desteyi yönlendirmesi bağımsız doğrulanamaz.
- **Lobi.** DO’nun kimlik eşlemesine güveniliyorsa oda oturumuyla doğrulanmış sinyalleşme, güncel imzalı kadro ve START anahtar kaydı yeterli. Ayrı davet MAC’i ve özel parmak izi imzası çıkarılabilir. Davet ile kısa kod ayrımı, sahip onayı, Origin denetimi, kısa ömürlü tek kullanımlık bilet, rotasyon, oda sınırı, hız sınırları ve hassas alanların kayıtlardan çıkarılması kalsın. **Bedel.** Kötü niyetli sinyalleşmeye karşı bağlantıyla gelenin bağımsız kimlik güvencesi kalkar. T-16 ve S-07/S-08 vaatleri güncellenmeden bu seçenek kabul edilmemeli.

**ASSUMED — Kabul için.** P-04’te üç ve dört oyuncuyla gerçek başarılı devir, çakışan son oy, gecikmiş bildirim, iki taraflı kopma ve ikinci kayıpta güvenli bitiş gösterilsin. P-07’de iki ayrı START, yanlış maç, gecikmiş bilet, dönen eski soket, gizli oyunların son ekranı ve yeni maç sınırı sınansın. Yalnız duraklatıp bitirmek açık oyun devir kapısını karşılamaz. Plan §10.3 uyarınca yetki atlama veya gizli veri sızıntısı açık kalamaz.

## Kararlar

**ASSUMED** Bu kararlar tasarım incelemesine aittir.

| ADR | Karar | Önkoşul |
|---|---|---|
| 0002 | **ACCEPT WITH CHANGES** | Anahtar bağı, tek zar açılışı, iki taraflı filo doğrulaması ve kart gizliliği düzeltilmeli. |
| 0003 | **REJECT** | E1–E3 karşı örnekleri giderilmeli, tek sonuç ve çalışır üyelik geçişi yeniden sınanmalı. |
| 0004 | **ACCEPT WITH CHANGES** | Lobi kimliği maçtan ayrılmalı, davet sürekliliği ve tek etkin bağlantı kuralları tamamlanmalı. |
