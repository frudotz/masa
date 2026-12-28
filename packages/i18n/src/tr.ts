export const tr = {
  appName: 'masa',
  skipToContent: 'İçeriğe geç',

  actionClose: 'Kapat',
  actionCancel: 'Vazgeç',
  actionRetry: 'Yeniden dene',
  actionHome: 'Ana sayfa',
  actionBack: 'Geri dön',

  // Home
  homeTitle: 'masa, arkadaşlarla oyun',
  homeLead: 'Oyunu seç, linki yolla, başlayın.',
  homeCodeLabel: 'Oda kodu',
  homeCodeEnter: 'Gir',
  homeCodeError: 'Oda kodu 8 harf ve rakamdan oluşur.',
  homeBackToRoom: 'Odana dön',
  homeGamesLabel: 'Oyunlar',
  homeLanguage: 'English',
  footerOwner: 'Masa, frudotz',
  navRules: 'Nasıl oynanır?',
  navSettings: 'Ayarlar',
  navAbout: 'Lisans',
  navOwnTable: 'Kendi masanı kur',
  navSource: 'Kaynak kodu',

  gameRaceBoardName: 'Kızma Birader',
  gameCheckersName: 'Dama',
  gameChessName: 'Satranç',
  gameFleetName: 'Amiral Battı',
  gameColorCardsName: 'Renkli Kartlar',
  playersRange: '{min}–{max} kişi',
  playersExact: '{count} kişi',

  // Trust texts, wording fixed by ADR-0002
  noticeCardHostBody:
    'Kartları oda kurucusunun cihazı dağıtır. Kurucu isterse herkesin elini görebilir.',
  noticeFleetBody:
    'Filonun yeri maç bitene kadar cihazında kalır. Maç sonunda iki yerleşim karşılaştırılır.',

  // Room
  roomTitle: 'Oda {code}',
  roomCodeLabel: 'Oda kodu',
  roomChangeGame: 'Değiştir',
  roomChangeGameTitle: 'Hangi oyun?',
  roomCopyLink: 'Linki kopyala',
  roomCopied: 'Kopyalandı',
  roomShare: 'Paylaş',
  roomLinkCopied: 'Link kopyalandı.',
  roomCopyFailed: 'Kopyalanamadı. Kodu elle yazıp yolla.',
  roomSeatYou: '{name} (sen)',
  roomSeatEmpty: 'boş',
  roomSeatBot: 'bot',
  roomSeatNotReady: 'hazır değil',
  roomSeatAway: 'bağlantısı koptu',
  roomTableLabel: 'Masa: {people}',
  roomSeatOpen: 'boş sandalye',
  roomAddBot: 'Bot ekle',
  roomRemoveBot: 'Botu kaldır',
  roomSameDevice: 'Aynı cihazda oynayın',
  roomSecondPlayer: '{number}. oyuncu',
  roomReady: 'Hazırım',
  roomUnready: 'Hazır değilim',
  roomWaitHost: 'Kurucu başlatınca oyun açılacak.',
  roomStart: 'Başla',
  roomStartWith: '{count} kişiyle başla',
  roomTableComing: 'Bu oyunun masası hazırlanıyor',
  roomNeedOne: 'Bir kişi daha gerek',
  roomNeedReady: 'Herkes hazır olunca başlar',
  roomLeave: 'Odadan çık',
  roomKnock: '{player} kapıda.',
  roomLetIn: 'Buyur et',
  roomTurnAway: 'Alma',
  roomSatDown: '{player} oturdu.',

  // In front of the door
  doorTitle: '{game} masasına çağrıldın',
  doorTitleCode: 'Odaya giriyorsun',
  doorNameLabel: 'Adın',
  doorKnock: 'Kapıyı çal',
  doorWaiting: 'Kapıyı çaldın. İçeriden biri seni alınca oturacaksın.',
  doorRefusedTitle: 'Bu masaya alınmadın',
  doorRefusedBody: 'Kurucu seni içeri almadı. Kendi masanı kurabilirsin.',
  doorInviteSafe: 'Davetin alındı, linkteki anahtar adres çubuğundan silindi.',

  // Connection, in the words of a player
  connDirectLabel: 'Doğrudan bağlısınız',
  connRelayLabel: 'Aktarma ile bağlısınız',
  connRelayDetail:
    'Cihazlarınız birbirini doğrudan bulamadı. Oyun sunucudan geçiyor, biraz gecikebilir.',
  connManualLabel: 'Kod değiş tokuşu',
  connLocalLabel: 'Bu cihazda',
  connReconnectingLabel: 'Bağlantı yeniden kuruluyor',
  connReconnectingDetail: 'Yerin ve son hamleler duruyor, biraz bekle.',
  connPausedLabel: '{player|i} bekliyoruz',
  connPausedDetail:
    'Bağlantısı koptu, oyun duraklatıldı. Dönmezse maçı bitirebilirsin.',
  connPausedSomeone: 'Bir oyuncuyu bekliyoruz',
  connQuotaLabel: 'Bugünlük online kota doldu',
  connQuotaDetail:
    'Yeni oda ve aktarma yarına kadar kapalı ({time}). Süren doğrudan maçlar, aynı cihazda oyun ve botlar çalışıyor. Ücret çıkmaz.',
  connRelayDisabledLabel: 'Aktarma şu an kapalı',
  connRelayDisabledDetail:
    'Doğrudan bağlanamayan oyuncular için aktarma kapalı. Yeniden dene, kod değiş tokuşuyla bağlan ya da aynı cihazda oynayın.',
  connEndMatch: 'Maçı bitir',
  connUseManual: 'Kodla bağlan',
  connStalledLabel: '{player|in} hamlesi gelmiyor',
  connStalledDetail: 'Yeniden iste, oyuncuyu çıkar ya da masadan kalk.',
  connStalledRemove: 'Oyuncuyu çıkar',

  // Manual connection, wording of the first sentence fixed by ADR-0008
  manualTitle: 'Sunucusuz bağlan',
  manualLimitWarning:
    'Sunucusuz bağlantı her ağda çalışmaz. Bağlanamazsanız oda koduyla oynamayı deneyin.',
  manualSecurityNote:
    'Kodda ağ adresin var. Yalnızca birlikte oynayacağın kişiye yolla; bir kez kullanılır, saklanmaz.',
  manualConstraints:
    'Bağlanana kadar iki taraf da sayfayı açık tutsun. Sayfa yenilenirse baştan başlarsınız.',
  manualCreateOffer: 'Kod üret',
  manualOfferLabel: '1. Bu kodu arkadaşına yolla',
  manualAnswerLabel: '2. Ondan gelen kodu yapıştır',
  manualApplyAnswer: 'Bağlan',
  manualAnswerError: 'Bu kod eksik görünüyor. Tamamını yapıştır.',
  manualConnected: 'Bağlandınız.',

  // Trial room, only while the connection behind the shell is a stand-in
  demoNote:
    'Online oyun henüz bağlı değil: buradaki oda ve kişiler deneme, rakipleri bot oynatıyor.',
  demoStateLabel: 'Deneme durumu',
  demoKnock: 'Kapıda biri var',
  demoStalled: 'Hamle gelmiyor',
  demoDoorWaiting: 'Kapıda bekliyorum',
  demoDoorRefused: 'İçeri alınmadım',

  // Table
  tableMenu: 'Menü',
  tableLoading: 'Oyun açılıyor…',
  tableLoadError: 'Oyun açılamadı.',
  tableResume: 'Oyuna devam',
  tableResign: 'Pes et',
  tableResignTitle: 'Pes ediyor musun?',
  tableResignBody: 'Bu maçı kaybetmiş sayılırsın.',
  tableOfferDraw: 'Beraberlik öner',
  tableDrawOffered: 'Beraberlik önerdin.',
  tableLeave: 'Masadan kalk',
  tableLeaveTitle: 'Masadan kalkıyor musun?',
  tableLeaveBody: 'Maç senin için biter ve odadan çıkarsın.',
  tableActionRefused: 'Bu şimdi oynanamıyor.',
  tableSound: 'Ses',
  tableReducedMotion: 'Hareketleri azalt',
  turnYou: 'Sıra sende',
  turnOf: 'Sıra {player|de}',

  // End of the match
  endWon: '{player} kazandı',
  endWonYou: 'Kazandın',
  endShared: '{players} birlikte kazandı',
  endDraw: 'Berabere',
  endNoResult: 'Sonuç yok',
  endEarly: 'Maç yarıda bitti',
  endAgain: 'Bir daha',
  endOtherGame: 'Başka oyun',
  endBoardLabel: 'Son durum',
  endEmptyTitle: 'Bitmiş bir maç yok',
  endEmptyBody: 'Bir oyun seçip başlayabilirsin.',
  endTonight: 'Bu akşam',
  endTonightLabel: 'Bu akşam kazanılan maçlar: {list}',

  // Settings
  settingsTitle: 'Ayarlar',
  settingsNickname: 'Adın',
  settingsNicknameHint: 'Masada bu ad görünür.',
  settingsLanguage: 'Dil',
  settingsLanguageTr: 'Türkçe',
  settingsLanguageEn: 'English',
  settingsReducedMotionHint:
    'Taşlar ve zar kaymadan yerine geçer. Başta cihazının ayarı geçerlidir.',
  settingsSoundHint: 'Zar, taş ve kart sesleri. Başta kapalıdır.',
  settingsRelay: 'Doğrudan bağlanamazsam aktarma kullan',
  settingsRelayHint:
    'Doğrudan bağlantıda oyuncuların cihazları birbirinin ağ adresini görür. Aktarma günlük kotayla sınırlıdır.',
  settingsStored: 'Ayarların yalnızca bu tarayıcıda durur (IndexedDB).',
  settingsStoredMemory:
    'Bu tarayıcı saklamaya izin vermiyor. Ayarların yalnızca bellekte, sayfa kapanınca silinir.',
  settingsReset: 'Ayarları sıfırla',
  settingsResetTitle: 'Ayarlar sıfırlansın mı?',
  settingsResetBody: 'Adın, dil, ses ve hareket ayarı ilk hâline döner.',
  settingsResetDone: 'Ayarlar ilk hâline döndü.',

  // Licence page; the first two lines are the attribution of NOTICE.md
  aboutTitle: 'Lisans ve kaynak kodu',
  aboutCopyrightLine: 'Masa, Copyright (C) 2026 frudotz',
  aboutAttributionLine: 'Based on Masa by frudotz',
  aboutLicenceBody:
    'Masa özgür yazılımdır. GNU Affero Genel Kamu Lisansı sürüm 3 (GNU AGPL-3.0) ve ek bir atıf koşuluyla dağıtılır. Değiştirilmiş bir sürümü ağ üzerinden kullanan herkes onun kaynak kodunu alabilir.',
  aboutWarrantyBody:
    'Program yararlı olacağı umuduyla, HİÇBİR GARANTİ OLMAKSIZIN dağıtılır; satılabilirlik ya da belirli bir amaca uygunluk garantisi de yoktur.',
  aboutSourceHeading: 'Kaynak kodu',
  aboutPrivacyHeading: 'Gizlilik',
  aboutPrivacyBody:
    'Hesap, reklam ve takip yok. Ayarların cihazında kalır. Davet linkindeki anahtar sunucuya gitmez, okununca adres çubuğundan silinir.',
  aboutFontsHeading: 'Yazı tipleri',
  aboutFontsBody:
    'Asap (Omnibus-Type) ve Patrick Hand (Patrick Wagesreiter), SIL Open Font License 1.1.',

  // Errors
  errorRoomNotFoundTitle: 'Böyle bir oda yok',
  errorRoomNotFoundBody:
    'Oda kapanmış olabilir ya da kod yanlış yazılmıştır. Arkadaşından linki yeniden iste.',
  errorRoomFullTitle: 'Masa dolu',
  errorRoomFullBody: 'Bütün sandalyelerde biri var. Kendi masanı kurabilirsin.',
  errorVersionMismatchTitle: 'Sürümler farklı',
  errorVersionMismatchBody:
    'Odadakiler sayfanın başka bir sürümünü kullanıyor. Hepiniz sayfayı yenileyin.',
  errorConnectionFailedTitle: 'Bağlanılamadı',
  errorConnectionFailedBody:
    'Ne doğrudan ne de aktarma ile bağlanılabildi. Yeniden dene, kodla bağlan ya da aynı cihazda oyna.',
  errorHostLostTitle: 'Oda kapandı',
  errorHostLostBody:
    'Kurucunun bağlantısı koptu ve dönmedi. Maç burada bitti, kazanan yok.',
  errorQuotaExhaustedTitle: 'Bugünlük online kota doldu',
  errorQuotaExhaustedBody:
    'Yeni oda ve aktarma 00:00 UTC olunca yeniden açılır. Aynı cihazda ve botlarla oynayabilirsin. Ücret çıkmaz.',
  errorOfflineTitle: 'İnternet yok',
  errorOfflineBody:
    'Online oda için bağlantı gerekiyor. Botlarla ya da aynı cihazda oynayabilirsin.',
  errorNotFoundTitle: 'Bu sayfa yok',
  errorNotFoundBody: 'Adres yanlış yazılmış olabilir.',
  errorPlayHere: 'Bu cihazda oyna',

  // Kızma Birader
  raceBoard: 'Kızma Birader tahtası',
  raceRoll: 'Zarı at',
  raceDie: 'Zar: {value}',
  raceRollNow: 'Zarı at.',
  raceRollAgain: '6 attın, bir daha at.',
  raceTriesLeft: 'Çıkmak için 6 gerek, {count} hakkın var.',
  racePick: '{value} geldi. Bir piyon seç.',
  racePickHit: '{value} geldi. {player|in} piyonunu yiyebilirsin.',
  raceStuck: '{value} geldi, oynayacak piyonun yok.',
  raceThirdSix: 'Üçüncü 6 oynanmaz, sıra geçti.',
  raceRolled: '{player} {value} attı',
  raceHit: '{player}, {other|in} piyonunu yedi',
  raceHome: '{player} bir piyonunu eve soktu',
  raceLeft: '{player} çekildi',
  raceMovePawn: 'Piyonu {value} ilerlet',
  raceEnterPawn: 'Yeni piyon çıkar',
  raceMoveHits: '{move}, {player|in} piyonunu ye',
  raceAtHome: '{player}: {count} piyon evde',
  raceEndFinished: 'Dört piyonunu da eve soktu.',
  raceEndLastPlayer: 'Masada başka oyuncu kalmadı.',
  raceEndRoundLimit: 'Tur sınırı doldu, en çok yol alan kazandı.',

  // Shared by the two board games
  boardPickUp: '{piece} {square}',
  boardMoveTo: '{square} karesine oyna',
  boardCaptureOn: '{square} karesinde al',
  boardPlayed: '{player} {from}–{to} oynadı.',
  boardTaken: '{player} {count} taş aldı',
  boardDrawOffered: '{player} beraberlik öneriyor.',
  boardDrawAccept: 'Kabul et',
  boardDrawHint: 'Oynarsan teklif düşer.',
  boardDrawMine: 'Beraberlik önerdin.',
  endByResignation: '{other} pes etti.',
  endByAgreement: 'Beraberlikte anlaştınız.',
  endByThreefold: 'Aynı konum üç kez oluştu.',

  // Dama
  checkersBoard: 'Dama tahtası',
  checkersMan: 'taş',
  checkersKing: 'dama',
  checkersMustTake: 'Taş almak zorunlu.',
  checkersMustTakeMany:
    '{count} taş birden alıyorsun. Damada en çok taşı almak zorunlu.',
  checkersEndNoMoves: '{other|in} oynayacak hamlesi kalmadı.',
  checkersEndOneEach: 'İki tarafta da birer taş kaldı.',
  checkersEndNoProgress: 'Uzun süre taş alınmadı, ilerlenmedi.',

  // Satranç
  chessBoard: 'Satranç tahtası',
  chessPawn: 'piyon',
  chessKnight: 'at',
  chessBishop: 'fil',
  chessRook: 'kale',
  chessQueen: 'vezir',
  chessKing: 'şah',
  /* First letters used in the move list, in the order knight, bishop, rook, queen, king. */
  chessLetters: 'AFKVŞ',
  chessCheck: 'Şah!',
  chessMoves: 'Hamleler',
  chessPromote: 'Piyon ne olsun?',
  chessClaimDraw: 'Beraberlik iste',
  chessCanClaim: 'Bu konumda beraberlik isteyebilirsin.',
  chessTaken: 'Alınan: {pieces}',
  chessEndCheckmate: 'Şah mat.',
  chessEndStalemate: 'Pat: oynayacak hamle yok, şah da çekilmiyor.',
  chessEndMaterial: 'Kalan taşlarla mat edilemez.',
  chessEndFivefold: 'Aynı konum beş kez oluştu.',
  chessEndSeventyFive: '75 hamledir taş alınmadı, piyon sürülmedi.',
  chessEndFifty: '50 hamledir taş alınmadı, piyon sürülmedi.',
  chessEndBareKing: '{other|in} elinde yalnız şah vardı.',
} as const;
