# Statik yayın hazırlığı

Bu belge yayın yapmaz. Üretim veya önizleme yayını için ayrıca sahibin açık onayı gerekir.

1. `git status` ile kaynakları ve onaylanan sürümü kontrol et. Node sürümünü `.node-version` ile eşleştir. `corepack pnpm install --frozen-lockfile`, `corepack pnpm check`, `corepack pnpm test`, `corepack pnpm build`, `corepack pnpm check:bundle` ve `corepack pnpm test:e2e` çalıştır.
2. Cloudflare hesabının Workers Free planında olduğunu her yayından önce panelde doğrula; farklı bir planda devam etme. ADR-0007'deki kapıyı uygula. SOURCED: [Cloudflare statik varlık ücretleri](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) (erişim 2026-12-28).
3. Cloudflare kök derlemesi için `VITE_BASE=/ corepack pnpm --filter @masa/web build` çalıştır. Statik varlık dizini `apps/web/dist`, yapılandırma `apps/web/pwa/wrangler.toml`. Yapılandırma tek sayfa geri dönüşü seçer. Functions veya Worker kodu ekleme. Yayınlama ancak ayrı onaydan sonra yapılır.
4. GitHub Pages için `VITE_BASE=/masa/ corepack pnpm --filter @masa/web build` çalıştır. `apps/web/dist` çıktısını Pages kaynağı olarak kullan. `404.html` aynı uygulama kabuğudur; yönlendirme veya sorguya davet taşıma yapmaz. Gerçek adresin depo adıyla uyuştuğunu kontrol et. SOURCED: [GitHub Pages özel 404 sayfası](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-custom-404-page-for-your-github-pages-site) (erişim 2026-12-28).
5. Her iki hedefte derin bağlantıyı, yenilemeyi, daveti ve çevrimdışı oyunu dene. Gizli davet içeriğini rapora veya günlüklere koyma. Geri alma için `rollback.md` dosyasını takip et.

Aynı yerel adreste ardışık derlemeleri sınamak için `corepack pnpm exec playwright test --config apps/web/pwa/playwright.config.ts` çalıştır. Kök ve `/masa/` derlemelerinde başlangıç sayfası, beş bot oyunu, kurallar, ayarlar, derin bağlantının çevrimdışı yenilenmesi, davet ve CSP bu pakette sınanır. Çevrimdışı oyun için ilk çevrimiçi ziyarette dosyaların indirilmesi gerekir. Veri tasarrufu açıkken oyun dosyaları arka planda indirilmez. Dosyaları henüz saklanmamış bir oyun, bağlantı varken sayfayı yeniden yüklemeyi önerir.

BLOCKED: Uzak yayın, gerçek cihazda PWA kurulumu ve üretim yanıt başlıkları bu görevde denenmedi. GitHub Pages özel HTTP başlıkları sunmadığından derleme CSP’yi HTML meta etiketiyle uygular.
