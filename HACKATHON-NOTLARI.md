# Build Your Bridge Hackathon notları

8 Aralık 2026’da Stellar Passport’un **Resources** sekmesindeki 11 bağlantı tek tek kontrol edildi. Aşağıdaki proje notları, bu depodaki [Stellar Testnet demosu](./README.md) ve README’deki ödeme bağlantısı fikri üzerinden yazıldı. [Stellar Passport kaynak listesi](https://demo.stellarpassport.xyz/hackathons/build-your-bridge-hackathon?tab=resources)

## Teslim ve kategori koşulları

- **Teslim 20 Aralık 2026.** Geliştirme 8–20 Aralık, jüri değerlendirmesi 21–29 Aralık, Demo Day ve kazananların açıklanması 30 Aralık. Ayrıntılı takvim iki organizatör sayfasında da aynı. Rise In sayfasının üst kartında ayrıca 23 Aralık bitiş tarihi görünüyor. Teslimin saati ve saat dilimi incelenen takvimlerde belirtilmiyor. [Stellar Passport](https://demo.stellarpassport.xyz/hackathons/build-your-bridge-hackathon?tab=resources) · [Rise In](https://www.risein.com/programs/build-your-bridge-hackathon)
- **Uygunluk.** Takım 1–5 kişiden oluşabilir. Her üyenin GitHub hesabı bağlı kendi Stellar Passport builder profili bulunmalı. Proje deposu herkese açık olmalı ve Stellar Passport’a bağlanmalı. Organizatörler çalışan bir demo, kurulum ve kullanılan Stellar araçlarını açıklayan bir README ve gerçek bir kullanıcı problemi arıyor. [Stellar Passport](https://demo.stellarpassport.xyz/hackathons/build-your-bridge-hackathon?tab=resources)
- **Projenin doğal kategorisi Payments & Remittances.** Genel Build Your Bridge ödül havuzu 1.100 USD, sponsorlu Stellar Payments havuzu 400 USD. Sponsorlu kategori en az bir **Fystack veya Gaian API entegrasyonu** istiyor. Passport, Reflector, Trustless Work, Passkey Kit ve Stellar ZK araçlarından ikisini veya daha fazlasını birleştiren projelere bonus belirtiyor. [Stellar Passport](https://demo.stellarpassport.xyz/hackathons/build-your-bridge-hackathon?tab=resources) · [Rise In](https://www.risein.com/programs/build-your-bridge-hackathon)

## Kaynaklar

### 1. Stellar Docs

Hesaplar, işlemler, operasyonlar, ücretler, varlıklar ve ağlar için ana başvuru. `demo.mjs`, Friendbot ile fonlanan iki geçici hesap arasında klasik bir `Operation.payment` yapıyor. Ödeme bağlantısı akışında aynı işlem modeli, faturadan gelen alıcı ve tutarla kullanılabilir. Demo Horizon Testnet kullanıyor. Stellar Docs, Horizon’u kullanım ömrünün sonuna yaklaşan bir API olarak listeliyor ve RPC ile diğer veri seçeneklerini gösteriyor. [Stellar Developer Docs](https://developers.stellar.org/docs)

### 2. Soroban Smart Contracts

Soroban sözleşmeleri Rust ile yazılıp Wasm olarak dağıtılıyor. SDK ve CLI yerel test, derleme ve dağıtımı destekliyor. Mevcut XLM transferi klasik Stellar işlemi. Teslimat onayı gibi kurallar fonların serbest bırakılmasını belirleyecekse sözleşme katmanı anlamlı hale gelir. [Soroban Overview](https://developers.stellar.org/docs/build/smart-contracts/overview)

### 3. Reflector

Stellar sözleşmelerine SEP-40 üzerinden fiyat verisi sunan oracle. Fiyat, sözleşmenin `decimals()` hassasiyetiyle ölçeklenmiş bir tamsayı. Varsayılan fiyat güncelleme aralığı beş dakika ve sözleşme fiyatın zaman damgasını kontrol etmeli. Fatura fiat cinsinden düzenlenip XLM ile ödeniyorsa kur hesabında kullanılabilir. Varlık çiftinin ilgili ağdaki feed’de yer aldığını ayrıca kontrol etmek gerekir. [Reflector Docs](https://reflector.network/docs)

### 4. Trustless Work

Soroban üzerinde, SaaS’ın fonları kendi hesabında tutmasını gerektirmeyen stablecoin escrow altyapısı. Akış escrow oluşturma, fonlama, teslimat güncellemesi, onay, ödeme ve gerektiğinde uyuşmazlık çözümünü kapsıyor. **Single Release** tüm onaylardan sonra tek ödeme yapıyor. **Multi Release** onaylanan her aşama için ayrı ödeme yapabiliyor. REST yazma uçlarının çoğu cüzdanın imzalaması gereken imzasız XDR döndürüyor. Ajans işi için, müşteri fonu baştan yatıracak ve her teslimatta ayrı ödeme yapılacaksa Multi Release doğrudan bu ihtiyaca karşılık geliyor. [Trustless Work](https://docs.trustlesswork.com/) · [Escrow Lifecycle](https://docs.trustlesswork.com/trustless-work/introduction/technology-overview/escrow-lifecycle) · [REST API](https://docs.trustlesswork.com/trustless-work/api-rest/introduction)

### 5. Passkey Kit / Smart Wallets

WebAuthn passkey ile Soroban akıllı cüzdanı oluşturma, bağlanma ve imzalama için TypeScript SDK. Tarayıcı tarafı cüzdan ve imza akışını yönetiyor. Sunucu tarafındaki `PasskeyServer`, relayer ile işlem gönderimini ve ücret sponsorluğunu sağlıyor. Ödeme sayfasında ayrı bir cüzdan kurma adımını azaltabilir. Hackathon bağlantısındaki `kalepail/passkey-kit` arşivlenmiş. Güncel README `stellar/passkey-kit` deposunda. [Hackathon bağlantısı](https://github.com/kalepail/passkey-kit) · [Güncel depo](https://github.com/stellar/passkey-kit)

### 6. ZK on Stellar

Soroban, BN254 ve Poseidon/Poseidon2 işlemleri için yerleşik fonksiyonlar sunuyor. Örneğin Noir veya Risc0 ile kanıt üretip Stellar üzerinde bir doğrulayıcı sözleşme çalıştırmak gerekiyor. İlk ödeme demosundaki alıcı, tutar ve işlem eşleştirmesi için bu katmana ihtiyaç görünmüyor. Özel bir bilginin içeriğini göstermeden koşul doğrulama ihtiyacı doğarsa yeniden değerlendirilebilir. [ZK Proofs on Stellar](https://developers.stellar.org/docs/build/apps/zk)

### 7. Fystack Docs

REST API ve SDK ile MPC cüzdanı, transfer, işlem politikası, çoklu onay ve webhook yönetimi sağlıyor. Pay API, `POST /checkouts` ile ödeme oturumu ve barındırılan bir ödeme URL’si üretiyor. İncelenen Checkout örneklerinde ve yayımlanan genel Networks tablosunda Stellar görünmüyor. Organizatör ise Fystack’i Stellar üzerinde XLM ve USDC cüzdanları için listeliyor. Sponsorlu kategoriye Fystack üzerinden girilecekse çalışma alanındaki Stellar ağı, varlığı ve seçilen API’nin desteği ilk entegrasyon denemesinde doğrulanmalı. [Fystack Docs](https://docs.fystack.io/) · [Checkout](https://docs.fystack.io/checkout) · [Networks](https://docs.fystack.io/networks) · [Stellar Passport](https://demo.stellarpassport.xyz/hackathons/build-your-bridge-hackathon?tab=resources)

### 8. Gaian API Docs

API v2, kullanıcı ve kimlik doğrulama işlemleri ile kriptodan yerel para birimine ödemeleri tek ağ geçidinde topluyor. İstekler HMAC ile imzalanıyor. Ödeme akışı tek kullanımlık teklif, sipariş, doğrulama ve durum sorgulamasından oluşuyor. Kılavuzda Vietnam VietQR için sandbox test verisi var. Ajansın yerel QR veya banka ödemesine ihtiyacı varsa ilgili ülke ve ödeme yönteminin kapsamı doğrulanmalı. Vietnam örneği Türkiye kapsamını doğrulamıyor. [Gaian API v2](https://developer.gaian.network/v2/introduction)

### 9. Gaian Self-Serve Onboarding

Client Admin portalı API anahtarlarını oluşturma ve yenileme, webhook uçlarını kaydetme ve teslimatları izleme işlerini kapsıyor. Projede HMAC imzası sunucu tarafında üretilebilir. Sipariş durumu için webhook ile durum sorgulaması birbirini tamamlayabilir. [Gaian Self-Serve Overview](https://developer.gaian.network/self-serve/overview)

### 10. Caatinga Docs

**Kaynak durumu.** `caatinga.xyz/docs/` Chrome’da DNS hatası verdi ve web üzerinden de erişilemedi. Stellar’ın geliştirici dizinine göre Caatinga (`ctg`), Soroban sözleşmeleri için başlatma, derleme, dağıtım ve çağırma akışını, çoklu sözleşme dağıtım grafiğini ve üretilen TypeScript bağlayıcılarını yönetiyor. `caatinga.artifacts.json` dağıtılan sözleşme kimliklerini takip etmek için kullanılıyor. Kendi Soroban sözleşmesini geliştirecek bir sürüme uygun. [Hackathon bağlantısı](https://caatinga.xyz/docs/) · [Stellar Skills](https://skills.stellar.org/)

### 11. Cavos Docs

**Kaynak durumu.** Chrome’da DNS hatası verdi. Resmî doküman ana sayfası ve SDK deposu web üzerinden okunabildi. `@cavos/kit`, sosyal giriş ve e-posta kodu ile uygulamaya gömülü, kullanıcının kontrolündeki klasik Stellar `G…` hesabı sunuyor. SDK Stellar hesap aktivasyonu, trustline açma, ödeme ve dışarıdan hazırlanmış XDR imzalamayı belgeliyor. `signXdr`, Trustless Work ile kurulabilecek bağlantı noktası. Passkey Kit, cüzdan onboarding’i için Soroban `C…` hesap modelini kullanıyor. [Cavos Docs](https://docs.cavos.xyz/) · [Cavos SDK ve Stellar Quickstart](https://github.com/cavos-labs/kit#quickstart--stellar)

## Ödeme bağlantısı demosuna uygulama

1. Ajans bir proje için alıcı adresi, ağ, varlık ve tutarı içeren bir ödeme bağlantısı oluşturur. Aynı adrese benzer tutarlarda gelen ödemeleri eşleştirmek için bağlantıya benzersiz bir ödeme referansı eklenebilir.
2. Müşteri işlem koşullarını görür ve Testnet işlemini kendi cüzdanında imzalar. [Mevcut demo](./demo.mjs) işlem oluşturma, gönderme ve hash gösterme adımlarını örnekliyor.
3. Uygulama başarılı işlemde beklenen ağı, alıcıyı, tutarı, varlığı ve kullanılan ödeme referansını doğrular. USDC seçilirse varlık koduyla birlikte ihraççı adresi de eşleştirilir. Tek bir işlem operasyonu yalnızca bir kez tahsilata işlenir ve kayıtta işlem hash’i gösterilir. [Stellar hesapları ve ödeme kayıtları](https://developers.stellar.org/docs/data/apis/horizon/api-reference/resources/accounts?javascript=false)
4. Proje teslimatına göre ödeme serbest bırakılacaksa Trustless Work, fatura anında fiat/XLM dönüşümü gerekiyorsa Reflector, gömülü imza gerekiyorsa Passkey Kit veya Cavos değerlendirilebilir. Sponsorlu başvuruda Fystack veya Gaian seçimi, demoda çalıştırılabilen sağlayıcı akışına bağlanmalı.
