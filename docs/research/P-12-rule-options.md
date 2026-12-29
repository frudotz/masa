# P-12: rule options on the room creation screen

Question: which verified house-rule differences may a player choose when creating a room? A candidate needs two
independent sources per form and real table use. Batak is out of scope. 101 Okey refers to branch `feat/G-08-okey-101-rules`.

## Method and limits

- **SOURCED** marks what a page says, accessed 2026-12-29 and read as page text or an extraction of it (not only a
  search snippet). Codes in brackets are listed under Sources. No official rulebook exists for most of these games.
- **ASSUMED** marks judgements: which form is more common, match length and cost. No survey of players was found.
  "High/medium/low" is our confidence in the proposed default, not a measurement.
- Cost (ASSUMED, from reading `games/<id>/src`): **S** rules, tests and label; **M** new state or flow, plus bot and
  table UI; **L** changes seats, teams, timing or the protocol.
- One-time cost before any option, **M**: today the runtime passes only `players` and `first` to a game
  (`apps/web/src/runtime/rules.ts`). Options must travel from the room screen through the signed match start to the
  authority, saved games and guest checks. This is a protocol change and needs architecture and security review.

## Proposal

| Game | Question (TR / EN) | Choices, **default** first | Confidence | Cost |
| --- | --- | --- | --- | --- |
| Pişti | Kaçta bitsin? / Play to? | **101**, 151 | medium | S |
| Okey | Kaç puanla başlansın? / Starting points? | **20**, 10 (kısa / short) | high | S |
| Okey | Renkli oynansın mı? / Colour doubling? | **Hayır / No**, Evet / Yes | low | S |
| 101 Okey | Katlamalı mı? / Rising opening? | **Katlamasız / Fixed**, Katlamalı / Rising | low | M |
| 101 Okey | Kaç el? / How many hands? | **9**, 5, 3 | low | S |
| 101 Okey | Eşli mi? / Partners? (later) | **Tekli / Solo**, Eşli / Partners | low | L |
| Tavla | Kaçta bitsin? / Match to? | **3**, 5 | low | M |
| Tavla | Katmerli mars 3 sayılsın mı? / Triple mars? | **Hayır / No**, Evet / Yes | medium | S |
| Kızma Birader | Başta üç zar hakkı? / Three tries to get a six? | **Var / Yes**, Yok / No | medium | S |
| Kızma Birader | Taş kırana yeni zar? / Roll again after a hit? | **Hayır / No**, Evet / Yes | medium | S |
| Kızma Birader | İki piyon kale olsun mu? / Two pawns block? | **Hayır / No**, Evet / Yes | medium | M |
| Amiral Battı | Vuran tekrar atsın mı? / Shoot again after a hit? | **Evet / Yes**, Hayır / No | low | M |
| Renk kartları | +2 üstüne +2 olur mu? / Stack draw cards? | **Hayır / No**, Evet / Yes | low | M |
| Renk kartları | Aynı kart araya atılır mı? / Jump in? | **Hayır / No**, Evet / Yes | medium | L |
| Satranç | Süre olsun mu? / Clock? | **Süresiz / None**, 5 dk, 15 dk + 10 sn | low | L |
| Dama | none | — | — | — |

Defaults that differ from today: Pişti (now 151), Tavla (now one game), Amiral Battı (now one shot per turn).

## Pişti

- **Target.** 101: first side to reach it at a hand's end wins [P2, P3, P4]. 151: same with 151 [P1, P3, P4].
  101 is named as the home or Turkish usual figure [P4, P2, TR Wikipedia in `docs/rules/pisti.md`], so it is the
  default. 101 needs about two thirds of the hands of 151 (ASSUMED from the measured median of 10 hands at 151).
- Pairs or singles is already decided by two or four seats: no question needed.
- **Rejected:** no pişti on the last card (only [P1] and a page that cites it); card-majority tie rules (one source
  per form); four players each for themselves (only Pagat); ten-point variants of the jack pişti (unverified).

## Okey

- **Starting points.** 20: a lost hand subtracts until someone reaches zero [O1, O2, O3]. 10: the same as a short
  game [O1, O4]. 20 is called the usual figure [O2]. 10 roughly halves the 9 hands measured at 20 (ASSUMED).
  Sites also offer 6 to 16 or 30 to 50; no two agree, so those are left out.
- **Colour (renkli).** Plain: every hand counts once [O6, O8]. Colour: when the indicator is red or black, all
  finish penalties double; yellow or blue do not [O5, O6, O7, O8]. Common in sites' settings; how many tables use
  it is unknown. It shortens the match, perhaps by about a quarter (ASSUMED). Cost S: a factor at scoring.
- **Rejected:** partners (one page read, [O6]); indicator counting as a pair (one source); switching the
  indicator bonus off (no two sources for a table without it); different multipliers per colour (forum only).

## 101 Okey

- **Opening.** Fixed: every first opening needs 101 or five pairs [K1, K3]. Rising: each later opener must
  beat the previous opening by at least one, pairs by one more pair [K1, K3, K4, K5]. Which is more common is
  unknown; one site's online room has rising off by default [K4]. Rising makes more hands end without a winner, so
  hands last longer (ASSUMED). Cost M: a moving threshold in state, rules, bot and UI. Whether partners raise the
  bar for each other differs between sources; if partners arrive, decide that then (ASSUMED: they do not).
- **Hands.** 3 [K5, K7], 5 [K5, K6], 9 [K6, K7]; then lowest total wins. 9 is a normal match in [K7]; other pages
  suggest other defaults, so confidence is low. Length scales with the number. `hands` already exists: S.
- **Partners.** Solo: four own totals [K1, K3]. Partners: opposite seats add their totals [K2, K4, K5, K8].
  Very common in online rooms, but scoring details for the finisher's partner need their own rules work: L.
- **Not proposed, but sourced:** turning move fines off (cezasız): [K4, K8, K9]; fines on [K1, K2]. S. It is the
  first candidate if one of the three above is dropped. Rejected: finishing by total score of 1000 (one source).

## Tavla

- **Length.** 3 points: several games, first to 3, mars counts 2 [T1, T2, T3]. 5 points: the same to 5
  [T2, T3, T4]. Which is usual is weakly known; players agree beforehand. About 2 to 3 games at 3 and 4 at 5
  (ASSUMED). Cost M: the module ends after one game today. Who starts the next game needs a rule first.
  A single game stays a popular casual form (ASSUMED) but only [T4] was read for it; offering it needs a second.
- **Triple mars.** No: any mars is 2 [T5, T6]. Yes: 3 when the loser has borne off nothing and still has a checker
  on the bar or in the winner's home [T7, T8, T9]. [T7] is a modern tournament with a cube, so the traditional
  default stays 2. It only matters in matches; slightly shorter ones (ASSUMED). S.
- **Rejected:** first to 7 (only snippets), doubling cube (modern form, a different game feel), "donkey mars"
  and other extra mars kinds. Köy tavlası, gülbahar and similar belong as separate games and were not researched.

## Kızma Birader

- **Three tries.** Yes: with no pawn out, roll up to three times for a six [B1, B2, B3 by agreement]. No: one roll
  per turn; [B2] and [B3] describe the three tries as something players opt into. Off makes the opening much longer
  (ASSUMED). The code already does "yes": S.
- **Extra roll after a hit.** No [B1, B4 silent on it; B3 limits it to some tournament tables]. Yes: the hitter
  rolls again [B3, B5]. Minority form. Slightly shorter matches (ASSUMED). S.
- **Blocks.** No: two own pawns never share a cell [B1, B6]. Yes: two own pawns form a block that rivals cannot
  hit or pass [B2, B3]. Longer matches (ASSUMED). M: movement, bot and drawing of two pawns on a cell.
- Entering only on a six and the extra roll on a six are the same everywhere read: no question.
- **Rejected:** leaving on one or six (no source found); safe start cell (one Turkish source).
  Compulsory hitting has two sources ([B3], [B7]) but both call it only a possible house rule: not proposed.

## Amiral Battı

- **After a hit.** Shoot again until a miss [F1, F2, F3]. One shot per turn whatever the answer [F4, F5].
  Turkish pages lean to shooting again; [F4] calls it a house rule, hence low confidence. Match length in shots is
  similar, with fewer hand-overs (ASSUMED). M: turn order then depends on the rival's answer, which is only checked
  at the end; the end-of-round rule, entry bound, bot and verdict need review.
- **Rejected:** ships touching. The "may not touch at all" form has [F3] and the current rules' corner-touching
  form has none; "touching allowed" rests on [F4] alone. Keep today's rule and source it separately.
  Fleet sizes differ too (10 ships or 5), but changing the fleet is a larger design question, not proposed.

## Renk kartları

- **Stacking.** No: the victim draws and loses the turn [C1, C2, C3]. Yes: answer a draw two with a draw two (a
  wild four with a wild four) and pass the sum on [C1, C2, C3, C4]. Very widespread as a house rule, but whether
  it beats the plain form is unknown; default stays off. Length changes little (ASSUMED). Cost M: pending-penalty
  state, bot, UI and new bounds. Mixing the two card types is not offered.
- **Jump in.** No: not part of the printed rules [C1, C2]. Yes: a player holding the identical card may play it out of turn and play continues
  from them [C1, C2]. Shorter matches (ASSUMED). L: out-of-turn plays race each other in the shared log.
- **Rejected:** draw until playable (one catalogue of variants; other pages give one card only).

## Satranç and Dama

- **Clock.** None: untimed play (current; official games use clocks [S1], friendly play often does not, ASSUMED).
  5 minutes each [S2, S4], or 15 minutes plus 10 seconds a move [S2, S4]; flag fall loses. Ten minutes is the
  most played online [S3], but only one publisher was read for it, so it is left out. Caps thinking time at
  10 minutes a match, or about 30 to 50 with the added seconds (ASSUMED). L: game modules may not read time,
  and peers need an agreed, tamper-resistant time source.
- **Dama: no option.** A lone king beating a lone man appears in [D1, D2], a draw in [D3, D4], but the winning
  forms are described differently and look rare. No two sources were found for penalising a missed capture.

## Sources (all accessed 2026-12-29)

- P1 https://www.pagat.com/fishing/pishti.html
- P2 https://beralgames.com/rehber/pisti-kurallari/ · P3 https://www.miniokey.com/nasil-oynanir/pisti
- P4 https://kuralatlas.com.tr/oyunlar/pisti/
- O1 https://bs.fyi/tr/okey/rules · O2 https://www.oyunkutuphanesi.com/oyun/okey
- O3 https://www.okeyy.net/okey-kurallari-klasik · O4 https://www.rekoroyun.com/okey.html
- O5 https://www.okeykaragul.com.tr/renkli-okey-nasil-oynanir.html · O6 https://www.kahveoyun.com/nasiloynanir.html
- O7 https://aylak.com/yardim/okey · O8 https://www.miniokey.com/nasil-oynanir/okey
- K1 https://101kurallari.com/ · K2 https://okey101cetele.com/blog/101-okey-kurallari-kitabi
- K3 https://yuzbirelit.com/nasil-oynanir.html · K4 https://www.rekoroyun.com/101-okey.html
- K5 https://segames.com.tr/101-okey-kurallari/ · K6 https://www.altinstar.com/okey-nasil-oynanir/okey-101-kurallar
- K7 https://zipi.games/tr/kurallar/okey-101/ · K8 https://github.com/kutayxcool/okey101-game/releases/tag/v1.3.0
- K9 https://www.okeyy.net/cezali-okey-kurallari
- T1 https://zeka.ozarik.org/oyun/tavla/ · T2 https://com.com.tr/tavla/kurallar · T3 https://zipi.games/tr/oyun/tavla/
- T4 https://www.rekoroyun.com/tavla.html · T5 https://www.bkgm.com/variants/Tavla.html
- T6 https://www.wbfturkey.com/doc/etkinlik/kusadasi1/kurallarkus1eng.htm
- T7 https://www.wbfturkey.com/doc/etkinlik/ist2012mt/kurallarist2012mt.htm
- T8 https://www.altinstar.com/okey-nasil-oynanir/tavla-nasil-oynanir · T9 https://nardyunion.com/tr/learn/tavla-kurallari
- B1 https://www.hurriyet.com.tr/aile/kizma-birader-nasil-oynanir-oyunun-kurallari-nelerdir-kizma-birader-kac-kisiyle-oynanir-41900704
- B2 https://www.mynet.com/kizma-birader-nasil-oynanir-kurallari-nedir-190101216360 · B3 https://oyna.lol/kizma-birader/
- B4 http://www.iyimiboyle.com/kizma-birader-oyun-kurallari.html · B5 https://zeka.ozarik.org/oyun/kizmabirader/
- B6 https://tr.wikipedia.org/wiki/K%C4%B1zma_birader (as recorded in `docs/rules/race-board.md`)
- B7 https://www.tgrthaber.com/aktuel/kizma-birader-nedir-nasil-oynanir-kizma-birader-oyunu-kurallari-3207593
- F1 https://www.mynet.com/amiral-batti-nasil-oynanir-kurallari-nedir-190101215814
- F2 https://zeka.ozarik.org/oyun/amiralbatti/ · F3 https://www.rekoroyun.com/amiral-batti.html
- F4 https://oyunkurallari.org/masa-oyunlari/amiral-batti-oyunu-nasil-oynanir/
- F5 https://en.wikipedia.org/wiki/Battleship_(game)
- C1 https://en.wikipedia.org/wiki/Uno_(card_game) · C2 https://oyunkurallari.org/kart-oyunlari/uno-oyunu-nasil-oynanir/
- C3 https://www.turkgun.com/faydali-bilgiler/uno-oyun-kurallari-mi-degisti-2026-uno-kurallari-neler-nasil-oynanir/369099
- C4 https://www.zovovo.com/uno-nasil-oynanir/
- S1 https://handbook.fide.com/chapter/E012023 · S2 https://www.chess.com/terms/chess-time-controls
- S3 https://www.chess.com/article/view/time-controls-and-game-results-on-chess-com
- S4 https://worldchess.com/chess-terms/chess-time-controls
- D1 https://en.wikipedia.org/wiki/Turkish_draughts · D3 https://www.ludoteka.com/games/turkish-draughts/rules
- D2 https://mindsports.nl/index.php/on-the-evolution-of-draughts-variants/draughts-variants/502-dama-turkish-draughts
- D4 https://turkdamasi.org.tr/wp-content/uploads/2022/11/Turkish_Checkers_Rules_Tudaf.pdf (as in `docs/rules/checkers.md`)
