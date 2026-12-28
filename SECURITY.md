# Güvenlik

Bir açık bulursanız ayrıntıları proje sahibine özel bir kanaldan bildirin. Etkilenen sürümü veya commit'i, etkiyi ve hassas verileri çıkardığınız yeniden üretme adımlarını ekleyin. Erişim bilgilerini, oturum verilerini, SDP, ICE adaylarını ve IP adreslerini paylaşmayın veya depoya eklemeyin.

`pnpm check:secrets` sır kalıplarını yerelde tarar. `pnpm check:audit` bağımlılık güvenlik duyurularını denetler. `pnpm check:zero-cost` ürün yapılandırması ve bağımlılıkları için [ADR-0007](docs/adr/0007-zero-cost-guard.md) kurallarını uygular. Yayın öncesinde Workers Free hesap durumunu sahibi doğrular.
