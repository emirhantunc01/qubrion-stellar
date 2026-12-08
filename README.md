# Stellar Testnet ödeme demosu

Bu komut satırı uygulaması iki geçici Stellar hesabı açar, Friendbot ile fonlar ve aralarında test XLM’i gönderir. Alıcının önceki ve sonraki bakiyelerini, işlem kimliğini ve Horizon kaydını gösterir.

## Çalıştırma

Node.js 22 veya üzeri ve internet erişimi gerekir. Proje klasöründe çalıştırın.

```powershell
npm ci
npm run demo
npm run demo -- 2.50
```

Varsayılan tutar 1,25 test XLM’dir. Her çalıştırma yeni hesaplar üretir. Ağ Testnet olduğu için gerçek para kullanılmaz. Test anahtarları bellekte tutulur ve program kapanınca kaybolur.

## Kodu okuma sırası

1. [`createTestAccount`](./demo.mjs) → `Keypair.random()` açık adres ve özel anahtar üretir. Friendbot açık adresi fonlayarak hesabı Testnet'te oluşturur.
2. `sendXlm` → `loadAccount` gönderenin güncel sıra numarasını getirir. `TransactionBuilder` bir `Operation.payment` içeren işlem oluşturur. `Asset.native()` bu ödemenin XLM olduğunu belirtir.
3. `transaction.sign(sender)` → Gönderen, işlemi özel anahtarıyla yerelde imzalar.
4. `submitTransaction` → İmzalı işlem Horizon üzerinden ağa gönderilir. Başarılı yanıt, işlemin kimliğini ve kaydedildiği ledger numarasını içerir.
5. `readXlmBalance` → Horizon’dan alıcının hesabı tekrar okunur ve XLM bakiyesi gösterilir.

İlk denemede tutarı değiştirip alıcının bakiyesine etkisini izle. Ödeme bağlantısı projesinde aynı işlem, sabit bir demo alıcısı yerine faturadaki alıcı ve tutarla oluşturulabilir. Bir web uygulamasında gönderen işlemi kendi cüzdanında imzalar.

[Stellar geliştirici dokümantasyonu](https://developers.stellar.org/)
