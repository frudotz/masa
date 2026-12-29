# Yayın

Yalnızca sahibin açık onayından sonra uygulanır. Hedef: iki ücretsiz Cloudflare Worker, tek hesap, `*.workers.dev`.

| Parça | Yapılandırma | Adres |
|---|---|---|
| Site, yalnız statik dosya | `apps/web/pwa/wrangler.toml`, ad `masa` | `https://masa.<hesap>.workers.dev` |
| Oda servisi | `workers/signaling/wrangler.toml`, ad `masa-signaling` | `https://masa-signaling.<hesap>.workers.dev` |

Neden GitHub Pages değil: orada site, aynı sahibin bütün Pages projeleriyle tek adresi (origin) paylaşır ve yanıt başlığı gönderemez. İki Worker ayrı durur, oda servisinin kotası bitse de site ve botlu oyunlar açılır.

## Önce

1. `main` dalında temiz bir kopya, bütün CI işleri yeşil. `git rev-parse HEAD` sürüm notuna yazılır.
2. Sahip, Cloudflare panelinde **Workers & Pages → Plans** altında **Free** yazdığını görür (ADR-0007 kapısı). Paid ise dur.
3. `./scripts/check-zero-cost` geçer.
4. Wrangler depoya eklenmez, sabit sürümle çalışır. `export WRANGLER_SEND_METRICS=false`, `W="npx --yes wrangler@4.177.0"`.
5. Sahip `$W login` ile tarayıcıda giriş yapar, sonra `$W whoami` doğru hesabı gösterir. İlk kez kullanılıyorsa panel bir `workers.dev` alt adı seçtirir.

## Yayınla

```sh
SITE=https://masa.<hesap>.workers.dev
ROOMS=https://masa-signaling.<hesap>.workers.dev
$W deploy --dry-run --config workers/signaling/wrangler.toml --var ALLOWED_ORIGINS:$SITE
$W deploy --config workers/signaling/wrangler.toml --var ALLOWED_ORIGINS:$SITE
curl -s $ROOMS/v1/health            # {"ok":true,...}
VITE_BASE=/ VITE_ROOM_SERVICE=$ROOMS corepack pnpm --filter @masa/web build
corepack pnpm check:bundle
$W deploy --config apps/web/pwa/wrangler.toml
node scripts/smoke.mjs $SITE        # başlıklar, oda, davet, başlayan maç
```

`--var` unutulursa servis siteyi 403 ile reddeder ve odalar açılmaz, başka bir zarar olmaz. Oda servisi önce, site sonra yayınlanır. Geri almada sıra tersidir: `rollback.md`.

## Sonra

1. Panelde iki Worker'ın dışında bir şey oluşmadığına ve planın hâlâ Free olduğuna bak.
2. İki gerçek telefonla dene: biri Wi-Fi'da, biri mobil veride. Davet, maç, sayfa yenileme, uygulamadan çıkıp dönme, ana ekrana ekleme, uçak modunda bota karşı oyun.
3. Sonucu `docs/STATUS.md` dosyasına MEASURED ya da BLOCKED etiketiyle yaz. Davet linki ve adres yazma.

## Kapatma

`$W delete --config workers/signaling/wrangler.toml` odaları kapatır, site botlarla çalışmayı sürdürür. `$W delete --config apps/web/pwa/wrangler.toml` siteyi kaldırır.

## Prova

MEASURED 2026-12-29, macOS arm64, wrangler 4.177.0: iki `--dry-run` geçti. `wrangler dev --local` ile iki ayrı adreste `scripts/smoke.mjs` başlıkları, odayı, davetle girişi ve başlayan maçı bir kez doğruladı. Girişte ve uzakta hiçbir şey çalıştırılmadı.

BLOCKED: Uzak yayın, gerçek cihaz, gerçek kota ve platformun istek sınırlayıcısı ilk yayına kadar denenemez.
