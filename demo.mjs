import {
  Asset,
  Horizon,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";

const horizonUrl = "https://horizon-testnet.stellar.org";
const horizon = new Horizon.Server(horizonUrl, { timeout: 20_000 });

async function createTestAccount() {
  // Anahtar çifti yerelde üretilir. Friendbot'a yalnızca açık adres gider.
  const keys = Keypair.random();
  const url = new URL("https://friendbot.stellar.org/");
  url.searchParams.set("addr", keys.publicKey());
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) {
    throw new Error(`Friendbot hesabı fonlayamadı (HTTP ${response.status}).`);
  }
  await response.arrayBuffer();
  return keys;
}

async function readXlmBalance(address) {
  const account = await horizon.loadAccount(address);
  return account.balances.find((entry) => entry.asset_type === "native").balance;
}

async function sendXlm(sender, destination, amount) {
  // Horizon'dan güncel sıra numarasını ve ağ ücretini alıyoruz.
  const [source, fee] = await Promise.all([
    horizon.loadAccount(sender.publicKey()),
    horizon.fetchBaseFee(),
  ]);

  const transaction = new TransactionBuilder(source, {
    fee: String(fee),
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(Operation.payment({ destination, asset: Asset.native(), amount }))
    .setTimeout(60)
    .build();

  // Özel anahtar bellekte kalır. Ağa imzalı işlem gönderilir.
  transaction.sign(sender);
  console.log(`İşlem kimliği: ${Buffer.from(transaction.hash()).toString("hex")}`);
  return horizon.submitTransaction(transaction);
}

async function main() {
  const amount = process.argv[2]?.replace(",", ".") ?? "1.25";
  if (!/^(?:0|[1-9]\d{0,2})(?:\.\d{1,7})?$/.test(amount) || Number(amount) <= 0) {
    throw new Error("0'dan büyük ve 1000'den küçük bir test XLM tutarı girin.");
  }

  console.log("Stellar Testnet üzerinde iki geçici hesap fonlanıyor…");
  const sender = await createTestAccount();
  const receiver = await createTestAccount();
  const destination = receiver.publicKey();
  console.log(`Gönderen: ${sender.publicKey()}`);
  console.log(`Alıcı:    ${destination}`);
  console.log(`Alıcının önceki bakiyesi: ${await readXlmBalance(destination)} XLM`);

  const receipt = await sendXlm(sender, destination, amount);
  console.log(`Ağ ${amount} XLM transferini kaydetti. Ledger: ${receipt.ledger}`);
  console.log(`Horizon kaydı: ${horizonUrl}/transactions/${receipt.hash}`);
  console.log(`Alıcının yeni bakiyesi: ${await readXlmBalance(destination)} XLM`);
}

main().catch((error) => {
  const codes = error.response?.data?.extras?.result_codes;
  console.error("Demo hatası:", codes ? JSON.stringify(codes) : error.message);
  process.exitCode = 1;
});
