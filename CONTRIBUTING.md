# Katkı rehberi

İş paketinizin izinli yollarını ve kök [AGENTS.md](AGENTS.md) dosyasını izleyin. Faz 1 bağımlılıklarını tam sürümle sabitleyin ve kök pnpm lockfile'ını güncelleyin. Faz 0 deneylerini kendi npm paketlerinde tutun.

`pnpm check` tür, lint, biçim, bağımlılık yönü ve sıfır maliyet kontrollerini çalıştırır. `pnpm test` birim ve özellik testlerini, `pnpm build` statik uygulama ile Worker derlemelerini çalıştırır. Dahili kütüphaneler TypeScript kaynağını dışa aktarır ve paketlerin kendi tür kontrolleriyle doğrulanır. Biçimlendirme için `pnpm format` kullanın.

`pnpm test:e2e` web uygulamasını derler ve Chromium, Firefox ve WebKit testlerini başlatır. Tek motor için `--project firefox` gibi bir filtre kullanın. Linux'ta sistem bağımlılıkları da gerekiyorsa Playwright'ın `install --with-deps` komutunu kullanın. macOS'ta Firefox profil hatası görülürse [R-03 ekindeki](docs/research/R-03-addendum.md) geçici dizinleri kullanın:

```sh
browser_cache="$HOME/Library/Caches/ms-playwright"
corepack_cache="${COREPACK_HOME:-$HOME/.cache/node/corepack}"
browser_home="$(mktemp -d)"
PLAYWRIGHT_BROWSERS_PATH="$browser_cache" COREPACK_HOME="$corepack_cache" \
  HOME="$browser_home" CFFIXED_USER_HOME="$browser_home" corepack pnpm test:e2e
```

`pnpm check:bundle` Vite çıktısında statik giriş grafiğini ve oyuna özel JavaScript'i denetler. Dinamik katalog modüllerini `apps/web/src/catalog/`, oyun modüllerini `games/<oyun>/` altında tutun. `pnpm sbom:generate` CycloneDX dosyalarını `dist/sbom/` altına yazar.

## GitHub Actions ve maliyet

Depo 28 Aralık 2026'dan beri herkese açık. Herkese açık depolarda standart GitHub barındırmalı çalıştırıcılar ücretsizdir. Aşağıdaki kota notları depo yeniden özel yapılırsa geçerlidir. Böyle bir durumda önce `MASA_ACTIONS_ZERO_COST` değişkenini kaldırın. Büyük (larger) çalıştırıcılar her durumda yasaktır.

SOURCED (2026-12-28). Dahil işlem kotası GitHub hesabı düzeyinde paylaşılır ve fatura dönemi başında yenilenir. Geçerli ödeme yöntemi yoksa kota dolunca çalıştırmalar engellenir. Geçerli bir ödeme yöntemiyle aşım faturalanabilir. GitHub, durdurma etkin bir bütçe sınırına ulaşıldığında ek kullanımı engeller. Önbellek limitini dahil kotanın üzerine çıkarmayın. [GitHub Actions faturalandırması](https://docs.github.com/en/billing/concepts/product-billing/github-actions), [harcama bütçeleri](https://docs.github.com/en/billing/how-tos/set-up-budgets)

Depo sahibi, aşımın sağlayıcı tarafından engellendiğini ve önbellek limitinin dahil kota içinde olduğunu doğruladıktan sonra Actions depo değişkeni `MASA_ACTIONS_ZERO_COST` değerini `verified` yapar. İşler bu değerle başlar. Faturalandırma koşulları değiştiğinde doğrulamayı tekrar edin. [CI iş akışı](.github/workflows/ci.yml)
