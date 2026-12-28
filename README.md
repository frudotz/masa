<img src="assets/icon.svg" width="64" height="64" alt="">

# Masa

Tarayıcıda çalışan parti oyunları platformu.

## Hızlı başlangıç

Node sürümü [`.node-version`](.node-version) dosyasında, pnpm sürümü [`package.json`](package.json) içinde sabitlenir. Node 24 ve Corepack ile çalıştırın:

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm --filter @masa/web dev
```

```sh
corepack pnpm check
corepack pnpm test
corepack pnpm build
corepack pnpm check:bundle
corepack pnpm exec playwright install
corepack pnpm test:e2e
```

Corepack’in `pnpm` komut bağlantısı PATH’teyse aynı komutları `pnpm` ile doğrudan çalıştırabilirsiniz. Alt dizine yönelik statik derleme için `VITE_BASE=/masa/ corepack pnpm build` kullanın. [Katkı rehberi](CONTRIBUTING.md) tarayıcı testlerini ve CI ayarlarını açıklar.

## Sıfır işletim maliyeti

Aylık işletim maliyeti 0 TL olmalıdır. Ürün yalnız GitHub Pages, Cloudflare Pages veya Workers Static Assets üzerinde barındırılır. Sunucu tarafı Workers Free ve ücretsiz planda kullanılabilen Cloudflare servisleriyle sınırlıdır. Ücretli hizmet, zorunlu ücretli alan adı, TURN, SFU ve aşım ücreti yasaktır. Kota tükenirse ilgili özellik durur. Hesap ayarlarını ve yayına alma koşullarını [ADR-0007](docs/adr/0007-zero-cost-guard.md) tanımlar.

## Lisans

Masa, [GNU AGPL-3.0](LICENSE) ile lisanslanır (`AGPL-3.0-only`). Kopyalarda ve değiştirilmiş sürümlerde [NOTICE.md](NOTICE.md) dosyasındaki yazar atfı korunmalıdır. Değiştirilmiş bir sürümü ağ üzerinden sunanlar, kullanıcılarına kaynak kodunu da sunmalıdır. Üçüncü taraf bağımlılıklarının lisansları [üçüncü taraf bildirimlerinde](THIRD_PARTY_NOTICES.md) yer alır.
