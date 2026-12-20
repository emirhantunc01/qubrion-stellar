import {
  Keypair,
  Networks,
  StrKey,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { albedo } from "./albedo";
export type Provider = "Albedo" | "Varial";
import varial from "@stellar/varial-sdk";

async function requireWallet(): Promise<void> {
  const connection = await varial.isConnected();
  if (connection.error) throw new Error(connection.error.message);
  if (!connection.isConnected)
    throw new Error(
      "Varial is unavailable. Choose Albedo to continue without an extension.",
    );
}

async function requireTestnet(): Promise<void> {
  const network = await varial.getNetwork();
  if (network.error) throw new Error(network.error.message);
  if (network.networkPassphrase !== Networks.TESTNET) {
    throw new Error("Switch Varial to Stellar Testnet, then try again.");
  }
}

export async function connect(provider: Provider): Promise<string> {
  if (provider === "Albedo") {
    const { pubkey } = await albedo({
      intent: "public_key",
      token: crypto.randomUUID().replaceAll("-", ""),
    });
    if (!pubkey || !StrKey.isValidEd25519PublicKey(pubkey))
      throw new Error("Albedo did not return a Stellar account.");
    return pubkey;
  }
  await requireWallet();
  const access = await varial.requestAccess();
  if (access.error) throw new Error(access.error.message);
  const address = access.address || (await varial.getAddress()).address;
  if (!address || !StrKey.isValidEd25519PublicKey(address)) {
    throw new Error(
      "Varial did not return a Stellar account. Unlock it and connect again.",
    );
  }
  await requireTestnet();
  return address;
}

async function signVarial(xdr: string, expectedAddress: string) {
  await requireWallet();
  await requireTestnet();
  const account = await varial.getAddress();
  if (account.error) throw new Error(account.error.message);
  if (!account.address || account.address !== expectedAddress) {
    throw new Error(
      "Switch Varial to the account you connected with, then try again.",
    );
  }

  const response = await varial.signTransaction(xdr, {
    address: expectedAddress,
    networkPassphrase: Networks.TESTNET,
  });
  if (response.error) throw new Error(response.error.message);
  if (!response.signedTxXdr || response.signerAddress !== expectedAddress) {
    throw new Error(
      "Varial did not return a transaction signed by the connected account.",
    );
  }

  return response.signedTxXdr;
}
export async function sign(
  xdr: string,
  expectedAddress: string,
  provider: Provider,
): Promise<string> {
  const unsigned = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  const envelope =
    provider === "Albedo"
      ? (
          await albedo({
            intent: "tx",
            xdr,
            pubkey: expectedAddress,
            network: "testnet",
            submit: false,
          })
        ).signed_envelope_xdr
      : await signVarial(xdr, expectedAddress);
  if (!envelope)
    throw new Error("The wallet did not return a signed transaction.");
  const signed = TransactionBuilder.fromXDR(envelope, Networks.TESTNET);
  const hash = signed.hash();
  const unsignedHash = unsigned.hash();
  if (!hash.every((byte, index) => byte === unsignedHash[index])) {
    throw new Error("The wallet returned a different transaction.");
  }
  const signer = Keypair.fromPublicKey(expectedAddress);
  const hasSignature = signed.signatures.some((entry) =>
    signer.verify(hash, entry.signature),
  );
  if (!hasSignature)
    throw new Error(
      "The wallet did not sign the transaction for the connected Testnet account.",
    );
  return envelope;
}
