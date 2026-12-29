# G-09 · Which Mahjong for Masa

Four-player Mahjong with a wall, claims and scored hands. Not tile-matching solitaire. Written 2026-12-29. The rules contract for the recommendation is [docs/rules/mahjong.md](../rules/mahjong.md).

## Karar özeti (1 dakika)

**Öneri: sade Hong Kong usulü** (136 taş, çiçeksiz, en az 3 faan, doğu turu).

|                              | Hong Kong                        | Riichi (Japon)                   | Çin resmî kuralları                                    |
| ---------------------------- | -------------------------------- | -------------------------------- | ------------------------------------------------------ |
| Puan kalıbı                  | sözleşmemizde 26                 | 41 (yaku + yakuman), ayrıca dora | 81                                                     |
| Kazanmak için en az          | 3 faan (odada 1 veya 0)          | 1 yaku                           | 8 puan                                                 |
| Ek öğrenilecek kural         | az                               | furiten, riichi, dora, fu        | kalıpların birlikte sayılma kuralları                  |
| Taş                          | 136 (çiçekli 144)                | 136                              | 144                                                    |
| Bir maç                      | 4+ el, yaklaşık 20–40 dk (tahmin) | 8+ el, turnuvada 90 dk           | 16 el, resmî kitapta en çok 150 dk                     |
| Telefonda yeni oyuncu için   | en kolay                         | zor                              | en zor                                                 |

Neden: kural ve kalıp sayısı açık farkla en az, puan hesabı telefonda bir satırda gösterilebiliyor, birbirinden bağımsız kaynaklar temel kurallarda uyuşuyor ve kısa maç oda aktarma (relay) kotasına sığıyor. Riichi'yi bilen oyuncu (anime ve çevrimiçi oyunlardan) bunu eksik bulabilir. Bu ihtimalin büyüklüğü ölçülmedi.

Açık sorular [en altta](#sahibe-sorular).

## Claims and evidence

### Rules and scoring patterns

- **SOURCED** (HK A–G below) Four sets and a pair, chow only from the previous player, pong/kong from anybody, a win beats both. Hands score in faan and most tables require three. Listed patterns differ between tables: the two fullest tables read have about two to three dozen rows.
- **SOURCED** (E1, W1) Riichi needs at least one yaku, has a furiten ban on winning from a discard, a riichi declaration, dora indicators, minipoints (fu) and payments at an exhaustive draw. **MEASURED** by counting the headings of E1 section 4.2: 29 ordinary yaku (the three value-triplet kinds counted separately) and 12 yakuman. Sample: one rulebook.
- **SOURCED** (M1, M2, W3) Chinese Official (MCR) has 81 patterns and needs 8 points without flowers.

### Match length

- **SOURCED** (E1, W1) A riichi game is an east and a south round. Both rulebooks time a tournament session at 90 minutes.
- **SOURCED** (M1, M2) An MCR game is four rounds, 16 hands. M1 limits a session to 150 minutes.
- **SOURCED** (B, E) A full HK game is four rounds, at least 16 hands. Tables also play one round. B gives 45–90 minutes.
- **ASSUMED** One HK east round takes 20–40 minutes on phones (four or more hands of 5–10 minutes). Not measured.

### Familiarity in Türkiye

- **BLOCKED** No source on how many people in Türkiye know any of the three. Searches in Turkish and English found no Turkish club or association. The European association lists 22 national members (W4). Its own member page could not be reached, so whether Türkiye is one is not confirmed.
- **ASSUMED** Most people here know the word from the solitaire puzzle. The table game is new to them. Okey players already know draw, discard, runs and groups, which helps every variant equally. The room must say that this is not the solitaire puzzle.

### Tile set

- **SOURCED** (E1) Riichi uses 136 tiles, no flowers. The European rules use no red fives.
- **SOURCED** (M1) MCR uses 144 tiles.
- **SOURCED** (A, B, E, F) HK uses 144 tiles with flowers and seasons. (D, G) Flowers can be left out, and D says many tables do.

### Interruptions and what they cost online

Every variant stops after every discard: any of three players may take it. That is the hard part of a networked game, and it is the same in all three.

- **SOURCED** (E1) Riichi: a win may be called until the next player discards, a pung or kong until they draw. Several players may win. Declaring riichi and missing a win change what a player may claim later.
- **SOURCED** (M1) MCR: pung and kong must be called within 3 seconds. One winner, the nearest.
- **SOURCED** (A, D, E, G, H) HK: claims before the next draw, no lasting consequences of passing.
- **ASSUMED** (design) With a trusted dealer no claim needs to be public. The dealer knows every hand, waits only for seats that can claim and reveals only the claim that wins. HK adds no hidden state such as furiten, so this stays small. The contract sets out the timing leak that remains.

## What the recommendation costs

- **ASSUMED** An east round fully relayed with four people: about 5,800 frames, 20 of a room's 40 leases. A long one with 8 hands: at most about 11,700 frames, 39 leases. A full four-round game does not fit and is not offered. Calculation in the contract.

## Sources

All accessed 2026-12-29. Hong Kong:

- A · [Wikipedia, Hong Kong scoring rules](https://en.wikipedia.org/wiki/Hong_Kong_mahjong_scoring_rules)
- B · [TheRuleBook](https://therulebook.com/board-games/hong-kong-mahjong/)
- C · [Mahjong 4 Friends guide](https://mahjong4friends.com/guides/hong-kong-old-style-mahjong-guide)
- D · [mahjonggame.hk, faan table](https://www.mahjonggame.hk/learn/hk-mahjong/scoring)
- E · [Table Mahjong rules](https://tablemahjong.com/mahjong-rules/)
- F · [PlayFaceToFace rules](https://www.playfacetoface.com/hong-kong-mahjong-rules)
- G · [Daniel Chung, home rules](https://danielchung.design/mahjong)
- H · [Mahjong House, how to play](https://mahjonghouse.app/how-to-play)
- I · [Mahjong Time, HK rules](https://mahjongtime.com/Hong-Kong-Mahjong-Rules-4.html)

Riichi:

- E1 · [European Mahjong Association riichi rules, 2025](http://mahjong-europe.org/portal/images/docs/Riichi-rules-2025-EN.pdf)
- W1 · [World Riichi Championship rules, 2022](https://static1.squarespace.com/static/634a7884c297a25f06589b79/t/636136c78306ca6579c03fd0/1667315409318/WRC_Rules_2022_20220708_site.pdf)

Chinese Official and general:

- M1 · [Mahjong Competition Rules, 2006 book](https://mahjong.dk/hubfs/Mahjong%20documents/MCR/MCR_Rulebook_2006.pdf)
- M2 · [MJ Lab, guobiao](https://mjlab.app/en/docs/guobiao)
- W3 · [Wikipedia, Mahjong](https://en.wikipedia.org/wiki/Mahjong)
- W4 · [Wikipedia, European Mahjong Association](https://en.wikipedia.org/wiki/European_Mahjong_Association)

## Sahibe sorular

1. **Varyant:** Hong Kong uygun mu? (Öneri: evet.)
2. **En az faan:** varsayılan geleneksel 3 mü, yeni başlayanlar için 1 mi? (Öneri: 3, odada 1 ve 0 seçilebilir. 3'te berabere biten el çoğalır. Oranı ölçülmedi.)
3. **El sınırı:** kurucu elde kaldıkça tur uzar. Relay kotasına sığması için doğu turunu en çok 8 elde bitirebilir miyiz? Bu kuralı hiçbir kaynakta bulmadık, bizim sınırımız olur.
4. **Alma süresi:** her atıştan sonra en az 3 saniye beklenir (kimin alabileceği anlaşılmasın diye), alabilecek oyuncuya en çok 10 saniye tanınır. Uygun mu?
5. **Taş yüzleri ve Türkçe adlar** sözleşmedeki gibi olsun mu? Kod yazılmadan önce görselle onayınız alınacak.
