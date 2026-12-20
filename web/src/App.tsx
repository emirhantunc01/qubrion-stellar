import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  LoaderCircle,
  CircleAlert,
  ChevronDown,
  CircleCheck,
  Clock3,
  Hand,
  ShieldCheck,
  Wallet,
  Globe,
  X,
  Zap,
  ArrowRight,
  Pencil,
  ArrowLeft,
  Shield,
} from "lucide-react";
import { HoldTime, GuardianPractice, type Mode } from "./TransferFlow";
import { Vault } from "./Vault";
import { Coin, Stellar, Identicon } from "./Marks";
import {
  prepareReview,
  findPersonal,
  createPersonal,
  deposit,
  walletFunds,
  waitForWalletFunds,
  activate,
  enableUsdc,
  type TransactionReview,
  loadVault,
  receipt,
  submit,
  checkRecipient,
  sendArgs,
  addressArgs,
  idArgs,
} from "./stellar";
import { connect, sign, type Provider } from "./wallet";

const params = new URLSearchParams(location.search);
const demoVault: string = import.meta.env.VITE_VAULT;
const demoRecipient = import.meta.env.VITE_RECIPIENT;
const short = (s: string) =>
  s.length > 13 ? s.slice(0, 5) + "…" + s.slice(-5) : s;
const scale = 10000000n;
function money(n: bigint) {
  return (
    String(n / scale) +
    "." +
    String(n % scale)
      .padStart(7, "0")
      .replace(/0+$/, "")
      .padEnd(2, "0")
  );
}
function parse(value: string) {
  const normalized = value.replace(",", ".");
  if (!/^(?:\d{1,12}(?:\.\d{0,7})?|\.\d{1,7})$/.test(normalized)) return 0n;
  const [a, b = ""] = normalized.split(".");
  return BigInt(a) * scale + BigInt(b.padEnd(7, "0"));
}
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Request failed. Try again.";
type Snapshot = Awaited<ReturnType<typeof loadVault>>;
export function App() {
  const [vault, setVault] = useState(params.get("vault") || demoVault);
  const [signSummary, setSignSummary] = useState("");
  const [funds, setFunds] = useState<Awaited<ReturnType<typeof walletFunds>>>();
  const [depositOpen, setDepositOpen] = useState(false);
  const [depositText, setDepositText] = useState("");
  const [guardianInput, setGuardianInput] = useState("");
  const [copied, setCopied] = useState("");
  const [guardian, role] = useState(location.hash === "#/guardian");
  const [snapshot, update] = useState<Snapshot>();
  const [offline, fail] = useState("");
  const chooser = useRef<HTMLDialogElement>(null);
  const approval = useRef<HTMLDialogElement>(null);
  const signAction = useRef<(() => void) | null>(null);
  const [provider, setProvider] = useState<Provider>("Albedo");
  const [key, setKey] = useState("");
  const [busy, wait] = useState("");
  const [error, warn] = useState("");
  const [hash, confirmed] = useState("");
  const [recipient, to] = useState<string>(
    params.has("vault") ? "" : demoRecipient,
  );
  const [value, amount] = useState(params.has("vault") ? "" : "1.20");
  const [next, nominate] = useState("");
  const [editing, edit] = useState(false);
  const [practice, setPractice] = useState<Mode>("idle");
  const [review, stage] = useState<
    TransactionReview & { queued: boolean; available: bigint }
  >();
  const version = useRef(0);
  const session = useRef(0);
  const vetoReported = useRef(false);
  const previous = useRef<bigint[]>([]);
  const [result, report] = useState("");
  const [sentInstant, setSentInstant] = useState(false);
  const [returned, setReturned] = useState(false);
  const reviewTitle = useRef<HTMLHeadingElement>(null);
  const amountInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (review) reviewTitle.current?.focus();
  }, [review]);
  const refresh = useCallback(async () => {
    if (!vault) return;
    const request = ++version.current;
    try {
      const data = await loadVault(vault).catch(async () => {
        await new Promise((resolve) => setTimeout(resolve, 350));
        return loadVault(vault);
      });
      if (request !== version.current) return;
      const closed = previous.current.filter(
        (id) => !data.state.active_ids.includes(id),
      );
      // Keep closed IDs until their receipts arrive. A concurrent refresh may supersede this request.
      previous.current = [...data.state.active_ids, ...closed];
      update(data);
      fail("");
      if (closed.length) {
        const records = await Promise.allSettled(
          closed.map((id) => receipt(vault, id)),
        );
        const notes = records.map((r, i) =>
          r.status === "rejected"
            ? "Transfer #" + closed[i] + " closed"
            : r.value.status[0] === "Vetoed"
              ? "Guardian stopped " +
                money(r.value.amount) +
                " USDC. Funds returned to the vault."
              : "Transfer #" + closed[i] + " · " + r.value.status[0],
        );
        if (request === version.current) {
          previous.current = [
            ...data.state.active_ids,
            ...closed.filter((_, i) => records[i].status === "rejected"),
          ];
          const vetoed = records.some(
            (r) => r.status === "fulfilled" && r.value.status[0] === "Vetoed",
          );
          if (vetoed) vetoReported.current = true;
          setReturned(vetoed);
          report(notes.join(" "));
        }
      }
    } catch (e) {
      if (request === version.current) fail(message(e));
    }
  }, [vault]);
  useEffect(() => {
    let active = true;
    let timer: number;
    async function poll() {
      await refresh();
      if (active)
        timer = window.setTimeout(poll, previous.current.length ? 1800 : 3500);
    }
    function route() {
      ++session.current;
      ++version.current;
      setReturned(false);
      approval.current?.close("cancel");
      chooser.current?.close();
      setDepositOpen(false);
      stage(undefined);
      report("");
      setPractice("idle");
      role(location.hash === "#/guardian");
      warn("");
      confirmed("");
    }
    window.addEventListener("hashchange", route);
    void poll();
    return () => {
      active = false;
      ++version.current;
      clearTimeout(timer);
      window.removeEventListener("hashchange", route);
    };
  }, [refresh]);
  const s = snapshot?.state;
  const required = guardian ? s?.guardian : s?.owner;
  const allowed = !!key && key === required && !busy && !offline;
  const n = parse(value);
  const hold = !!s && n > s.remaining_instant_allowance;
  const mode: Mode = !value
    ? "idle"
    : !n || !s || n > s.available
      ? "invalid"
      : hold
        ? "protected"
        : "instant";
  const available = s?.available ?? 0n;
  const limit = s?.remaining_instant_allowance ?? 0n;
  const instantExample = [available, limit, scale / 2n].reduce((a, b) =>
    a < b ? a : b,
  );
  const protectedExample =
    available <= limit
      ? 0n
      : available < limit + scale / 5n
        ? available
        : limit + scale / 5n;
  function draft(text: string) {
    amount(text);
    warn("");
    report("");
    confirmed("");
  }
  const change = s?.pending_guardian_change;
  const [elapsed, setElapsed] = useState(0);
  const ledger = s?.ledger_timestamp;
  useEffect(() => {
    setElapsed(0);
    if (!snapshot?.transfers.length && !change) return;
    const observed = performance.now();
    const timer = setInterval(
      () => setElapsed(Math.floor((performance.now() - observed) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [ledger, snapshot?.transfers.length, change?.id]);
  function countdown(end: bigint) {
    const remaining = end - s!.ledger_timestamp;
    if (remaining <= 0n) return "Ready";
    const estimate = remaining - BigInt(elapsed);
    return estimate > 0n ? String(estimate) + "s left" : "Checking ledger…";
  }
  async function run(task: () => Promise<void>) {
    if (busy) return;
    const sessionId = session.current;
    vetoReported.current = false;
    warn("");
    confirmed("");
    setSentInstant(false);
    setReturned(false);
    report("");
    setSignSummary("");
    wait("Connecting…");
    try {
      await task();
    } catch (e) {
      if (sessionId === session.current) warn(message(e));
    } finally {
      wait("");
    }
  }
  function login() {
    stage(undefined);
    warn("");
    chooser.current?.showModal();
  }
  function switchVault(id: string) {
    ++session.current;
    approval.current?.close("cancel");
    ++version.current;
    previous.current = [];
    if (vault !== id) update(undefined);
    setVault(id);
    fail("");
    stage(undefined);
    to("");
    amount("");
    setGuardianInput("");
    nominate("");
    setDepositText("");
    setDepositOpen(false);
    setPractice("idle");
    setCopied("");
    report("");
    setReturned(false);
    const url = new URL(location.href);
    if (id && id !== demoVault) url.searchParams.set("vault", id);
    else url.searchParams.delete("vault");
    url.hash = "#/";
    history.replaceState(null, "", url);
    role(false);
  }
  async function myVault(account: string) {
    const sessionId = session.current;
    wait("Looking up your vault…");
    const [id, nextFunds] = await Promise.all([
      findPersonal(account),
      walletFunds(account),
    ]);
    if (sessionId !== session.current) return;
    switchVault(id || "");
    setFunds(nextFunds);
  }
  function refreshFunds() {
    void run(async () => {
      setFunds(await walletFunds(key));
      if (vault) await refresh();
    });
  }
  function walletAction(
    action: "activate" | "trust" | "claim" | "create" | "deposit",
  ) {
    if (!key || busy) return;
    const sessionId = session.current;
    const authorizeWithDialog = signerFor(sessionId);
    void run(async () => {
      wait("Checking Stellar Testnet…");
      if (action === "activate") {
        wait("Requesting test XLM…");
        await activate(key);
        const synced = await waitForWalletFunds(key, (f) => f.active);
        if (sessionId !== session.current) return;
        setFunds(synced ?? undefined);
        if (!synced)
          report("Test XLM requested. Select Check wallet once Testnet updates.");
      } else if (action === "claim") {
        const priorAvailable = funds?.trusted ? funds.available : 0n;
        if (!funds?.trusted) {
          setSignSummary(
            "Enable USDC once. Dur will then send 5 test USDC to this wallet.",
          );
          confirmed(await enableUsdc(key, authorizeWithDialog));
          const trusted = await waitForWalletFunds(key, (f) => f.trusted);
          if (sessionId !== session.current) return;
          setFunds(trusted ?? undefined);
          if (!trusted)
            throw Error(
              "USDC is enabled, but Testnet indexing is delayed. Select Check wallet in a moment, then request 5 test USDC.",
            );
        }
        wait("Requesting 5 test USDC…");
        const response = await fetch("/api/test-usdc", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ address: key }),
          signal: AbortSignal.timeout(55000),
        });
        const data = await response.json().catch(() => null);
        if (sessionId !== session.current) return;
        if (!response.ok || !data?.hash)
          throw Error(
            data?.error ||
              "Test USDC unavailable. Refresh your balance and try again.",
          );
        confirmed(data.hash);
        const updated = await waitForWalletFunds(
          key,
          (f) => f.trusted && f.available > priorAvailable,
        );
        if (sessionId !== session.current) return;
        setFunds(updated ?? undefined);
        report(
          updated
            ? "5 test USDC sent to your wallet."
            : "5 test USDC sent. Select Check wallet to load your updated balance.",
        );
      } else if (action === "trust") {
        setSignSummary("Enable Circle USDC on your Testnet wallet.");
        confirmed(await enableUsdc(key, authorizeWithDialog));
        const synced = await waitForWalletFunds(key, (f) => f.trusted);
        if (sessionId !== session.current) return;
        setFunds(synced ?? undefined);
        if (!synced)
          report("USDC enabled. Select Check wallet once Testnet updates.");
      } else if (action === "create") {
        const found = await findPersonal(key);
        if (sessionId !== session.current) return;
        if (found) {
          switchVault(found);
          return;
        }
        setSignSummary(
          "Create your personal vault. Guardian · " + guardianInput,
        );
        const created = await createPersonal(
          key,
          guardianInput,
          authorizeWithDialog,
        );
        if (sessionId !== session.current) return;
        confirmed(created.hash);
        switchVault(created.id);
        setDepositOpen(true);
        setFunds(await walletFunds(key));
      } else {
        const priorAvailable = funds?.available;
        setSignSummary(
          "Deposit " + money(parse(depositText)) + " USDC into " + vault,
        );
        const hash = await deposit(
          vault,
          key,
          parse(depositText),
          authorizeWithDialog,
        );
        if (sessionId !== session.current) return;
        confirmed(hash);
        setDepositText("");
        await refresh();
        const updated = await waitForWalletFunds(
          key,
          (f) =>
            f.trusted &&
            priorAvailable !== undefined &&
            f.available !== priorAvailable,
        );
        if (sessionId !== session.current) return;
        setFunds(updated ?? undefined);
        report(
          updated
            ? "USDC deposited into your vault."
            : "USDC deposited into your vault. Select Check wallet to refresh your wallet balance.",
        );
      }
    });
  }
  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setTimeout(() => setCopied(""), 2300);
    } catch {
      warn("Copy the address or link shown below.");
    }
  }
  function choose(wallet: Provider) {
    chooser.current?.close();
    const sessionId = session.current;
    void run(async () => {
      const account = await connect(wallet);
      if (sessionId !== session.current) return;
      setProvider(wallet);
      setKey(account);
      setFunds(undefined);
      setDepositOpen(false);
      setGuardianInput("");
      setDepositText("");
      stage(undefined);
      amount("");
      to(vault === demoVault && s?.owner === account ? demoRecipient : "");
      setPractice("idle");
      if (
        !guardian &&
        (!vault || (vault === demoVault && s?.owner !== account))
      )
        await myVault(account);
      else setFunds(await walletFunds(account));
    });
  }
  async function authorizeDirect(xdr: string) {
    const sessionId = session.current;
    wait("Confirm in " + provider + "…");
    const signed = await sign(xdr, key, provider);
    if (sessionId !== session.current) throw Error("Signing cancelled.");
    wait("Waiting for Stellar…");
    return signed;
  }
  function signerFor(sessionId: number) {
    function checkSession() {
      if (sessionId !== session.current) throw Error("Signing cancelled.");
    }
    return async function authorizeWithDialog(xdr: string) {
      checkSession();
      if (provider !== "Albedo") {
        wait("Confirm in " + provider + "…");
        const signed = await sign(xdr, key, provider);
        checkSession();
        wait("Waiting for Stellar…");
        return signed;
      }
      // RPC preparation can outlast the browser's transient user activation.
      return new Promise<string>((resolve, reject) => {
        const modal = approval.current!;
        modal.returnValue = "cancel";
        modal.onclose = () => {
          if (signAction.current) reject(new Error("Signing cancelled."));
          signAction.current = null;
        };
        signAction.current = () => {
          signAction.current = null;
          wait("Confirm in Albedo…");
          sign(xdr, key, provider).then(resolve, reject);
        };
        wait("Ready to sign…");
        modal.showModal();
      }).then((signed) => {
        checkSession();
        wait("Waiting for Stellar…");
        return signed;
      });
    };
  }
  function act(method: string, args: () => ReturnType<typeof idArgs>) {
    if (!allowed) return;
    const sessionId = session.current;
    const authorizeWithDialog = signerFor(sessionId);
    stage(undefined);
    void run(async () => {
      wait("Checking transaction…");
      const tx = await submit(vault, key, method, args(), authorizeWithDialog);
      if (sessionId !== session.current) return;
      confirmed(tx);
      if (method === "propose_guardian") nominate("");
      await refresh();
      if (
        sessionId === session.current &&
        method === "veto_transfer" &&
        !vetoReported.current
      ) {
        setReturned(true);
        report("Guardian stopped the transfer. Funds returned to the vault.");
      }
    });
  }
  function preview() {
    if (!allowed || !s || !n || n > s.available) return;
    const sessionId = session.current;
    void run(async () => {
      wait("Checking recipient and fee…");
      if (recipient === vault) throw Error("Choose a different recipient.");
      await checkRecipient(recipient, n);
      if (sessionId !== session.current) return;
      const tx = await prepareReview(
        vault,
        key,
        "send",
        sendArgs(recipient, n, hold),
      );
      const mode = Array.isArray(tx.outcome) ? tx.outcome[0] : null;
      if (mode !== (hold ? "Queued" : "Instant"))
        throw Error("The allowance changed. Check the transfer again.");
      if (sessionId === session.current && location.hash !== "#/guardian")
        stage({ ...tx, queued: hold, available: s.available });
    });
  }
  function confirmSend() {
    if (!review || !allowed) return;
    const sessionId = session.current;
    void run(async () => {
      try {
        const tx = await review.confirm(authorizeDirect);
        if (sessionId !== session.current) return;
        confirmed(tx);
        if (review.queued && Array.isArray(review.outcome)) {
          const id = review.outcome[1];
          if (typeof id === "bigint" && !previous.current.includes(id))
            previous.current = [...previous.current, id];
        }
        setSentInstant(!review.queued);
        amount("");
        await refresh();
      } finally {
        stage(undefined);
      }
    });
  }
  const pending = snapshot?.transfers.length ?? 0;
  useEffect(() => {
    if (!returned || !pending) return;
    const timer = window.setTimeout(() => setReturned(false), 2400);
    return () => clearTimeout(timer);
  }, [returned, pending, result]);
  const sceneMode =
    returned && result
      ? "returned"
      : guardian
        ? pending
          ? "protected"
          : key
            ? "idle"
            : practice
        : sentInstant && hash && !value
          ? "instant"
          : pending && !value
            ? "protected"
            : mode;
  useEffect(() => {
    if (
      guardian &&
      (practice !== "idle" || sceneMode === "returned") &&
      matchMedia("(max-width: 850px)").matches
    ) {
      document
        .querySelector(".visual")
        ?.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, [guardian, practice, sceneMode]);
  const own = !!key && s?.owner === key;
  const share =
    location.origin + location.pathname + "?vault=" + vault + "#/guardian";
  const creating = !!key && !vault;
  const funding = own && depositOpen && !guardian;
  const walletInfo = key && (
    <div className="wallet-info">
      <div className="row">
        <b>Your Testnet address</b>
        <button onClick={() => copyText(key)}>
          {copied === key ? "Copied" : "Copy"}
        </button>
      </div>
      <code data-testid="account-address">{key}</code>
      {!funds ? (
        <button onClick={refreshFunds} disabled={!!busy}>
          Check wallet
        </button>
      ) : !funds.active ? (
        <>
          <p>
            Activate this account with free Stellar Testnet XLM to pay network
            fees.
          </p>
          <button
            data-testid="activate"
            disabled={!!busy}
            onClick={() => walletAction("activate")}
          >
            Get test XLM <ArrowRight size={18} />
          </button>
        </>
      ) : (
        <div className="row">
          <span>Wallet · {money(funds.available)} USDC</span>
          <button disabled={!!busy} onClick={refreshFunds}>
            Refresh
          </button>
        </div>
      )}
      {funds?.active && (
        <div className="faucet">
          <button
            data-testid="claim-usdc"
            disabled={!!busy}
            onClick={() => walletAction("claim")}
          >
            {busy === "Requesting 5 test USDC…"
              ? "Requesting USDC…"
              : "Get 5 test USDC"}{" "}
            <ArrowRight size={17} />
          </button>
          <small>
            Once per wallet every 24 hours.
            {!funds.trusted ? " First time? Approve USDC in your wallet." : ""}
          </small>
        </div>
      )}
    </div>
  );
  const transfers =
    snapshot &&
    s &&
    snapshot.transfers.map((t) => (
      <article key={String(t.id)}>
        <div className="row">
          <strong>{money(t.amount)} USDC</strong>
          <span>
            <Clock3 size={16} />
            {countdown(t.execute_after)}
          </span>
        </div>
        <HoldTime
          end={t.execute_after}
          created={t.created_at}
          ledger={s.ledger_timestamp}
          elapsed={elapsed}
        />
        <code>To {t.recipient}</code>
        {guardian ? (
          <button
            className="stop"
            data-testid="stop"
            disabled={!allowed}
            onClick={() => act("veto_transfer", () => idArgs(t.id))}
          >
            <Hand /> STOP TRANSFER
          </button>
        ) : (
          <div className="row">
            <button
              disabled={!allowed}
              onClick={() => act("cancel_transfer", () => idArgs(t.id))}
            >
              Cancel
            </button>
            <button
              disabled={!allowed || t.execute_after > s.ledger_timestamp}
              onClick={() => act("execute_transfer", () => idArgs(t.id))}
            >
              Execute
            </button>
          </div>
        )}
      </article>
    ));
  return (
    <div className="app">
      <dialog ref={chooser} aria-labelledby="wallet-title">
        <div className="row">
          <h2 id="wallet-title">{key ? "Switch wallet" : "Connect wallet"}</h2>
          <button
            aria-label="Close wallet options"
            onClick={() => chooser.current?.close()}
          >
            <X />
          </button>
        </div>
        <p>
          Stellar Testnet · Only the vault owner or guardian can approve their
          own actions.
        </p>
        <button
          className="provider"
          data-testid="albedo"
          onClick={() => choose("Albedo")}
        >
          <Globe />
          <span>
            Albedo<small>Open in browser · No extension needed</small>
          </span>
          <ArrowRight />
        </button>
        <button
          className="provider"
          data-testid="varial"
          onClick={() => choose("Varial")}
        >
          <Wallet />
          <span>
            Varial<small>Use the browser extension</small>
          </span>
          <ArrowRight />
        </button>
        {key && (
          <button
            onClick={() => {
              setKey("");
              setFunds(undefined);
              setDepositOpen(false);
              if (!vault) switchVault(demoVault);
              chooser.current?.close();
            }}
          >
            Disconnect {provider}
          </button>
        )}
      </dialog>
      <dialog ref={approval} aria-label="Confirm signing">
        <form method="dialog">
          <h2>Sign with Albedo</h2>
          {signSummary && <p className="sign-summary">{signSummary}</p>}
          <p>
            Review this Stellar Testnet transaction in your wallet before
            signing.
          </p>
          <button
            className="primary"
            value="sign"
            onClick={() => signAction.current?.()}
          >
            Open Albedo <ArrowRight />
          </button>
          <button value="cancel">Cancel</button>
        </form>
      </dialog>
      <header>
        <div className="brand">
          <img src="./dur.svg" alt="" width={30} />
          Dur
        </div>
        <nav>
          <a href="#/" aria-current={!guardian}>
            Wallet
          </a>
          <a href="#/guardian" aria-current={guardian}>
            Guardian
          </a>
        </nav>
        <span className="network">
          <Stellar /> Stellar Testnet
        </span>
        <button
          className="wallet"
          data-testid="connect"
          disabled={!!busy}
          title={key || "Choose a wallet"}
          onClick={login}
        >
          {key ? <Identicon address={key} /> : <Wallet size={17} />}
          {key ? short(key) : "Connect wallet"} <ChevronDown size={18} />
        </button>
      </header>
      <div className="workspace">
        <div className="visual">
          <div className="funds">
            {creating
              ? "Wallet balance"
              : vault === demoVault
                ? "Demo vault balance"
                : "Available balance"}
            <strong>
              <span data-testid="available">
                {creating && funds
                  ? money(funds.available)
                  : s
                    ? money(s.available)
                    : "—"}
              </span>{" "}
              USDC
            </strong>
            <span hidden={creating}>
              <span data-testid="locked">{s ? money(s.locked) : "—"}</span>{" "}
              locked
            </span>
          </div>
          <Vault mode={sceneMode} />
        </div>
        <main className={guardian ? "guardian" : ""}>
          {change && (
            <aside>
              Guardian change pending · <code>{change.new_guardian}</code> ·{" "}
              {countdown(change.effective_after)}. The current guardian can
              still stop transfers until the owner applies this change.
            </aside>
          )}
          <div aria-live="polite">
            {offline && (
              <aside>Live data unavailable. {offline} Retrying…</aside>
            )}
            {vault && !s && !offline && <p>Reading the vault from Stellar…</p>}
            {key && required && key !== required && (
              <aside>
                Viewing another vault. Connect {short(required)} for{" "}
                {guardian ? "guardian" : "owner"} actions.
              </aside>
            )}
            {error && <aside>{error}</aside>}
            {busy && (
              <div className="notice">
                <LoaderCircle className="busy-icon" size={17} />
                {busy}
              </div>
            )}
            {!busy && result && (
              <div className="flow-receipt">
                <CircleCheck size={16} /> {result}
              </div>
            )}
            {!busy && hash && (
              <a
                className="notice"
                href={"https://stellar.expert/explorer/testnet/tx/" + hash}
                target="_blank"
                rel="noreferrer"
              >
                <CircleCheck size={16} /> Transaction · {short(hash)} ↗
              </a>
            )}
          </div>

          {key && !review && (
            <div className="personal">
              {!own && !creating && !(guardian && s?.guardian === key) && (
                <button
                  className="open-personal"
                  data-testid="my-vault"
                  disabled={!!busy}
                  onClick={() => void run(() => myVault(key))}
                >
                  My vault <ArrowRight />
                </button>
              )}
              {own && !guardian && (
                <div className="row owner-tools">
                  <b>My vault · {short(vault)}</b>
                  <button
                    data-testid="deposit-toggle"
                    disabled={!!busy}
                    onClick={() => {
                      setDepositOpen(!depositOpen);
                      if (!depositOpen) {
                        draft("");
                        refreshFunds();
                      }
                    }}
                  >
                    {depositOpen ? "Send USDC" : "Deposit USDC"}{" "}
                    <ArrowRight size={17} />
                  </button>
                </div>
              )}
              {creating && guardian ? (
                <section>
                  <h1>Guardian</h1>
                  <p>
                    Ask the owner for their Guardian link to view transfer
                    alerts.
                  </p>
                  {walletInfo}
                </section>
              ) : (
                creating && (
                  <section>
                    <h1>Create your vault</h1>
                    {walletInfo}
                    <label>
                      Guardian address
                      <input
                        data-testid="guardian-address"
                        autoComplete="off"
                        spellCheck={false}
                        placeholder="Stellar address · G…"
                        disabled={!!busy}
                        value={guardianInput}
                        onChange={(e) =>
                          setGuardianInput(e.target.value.trim())
                        }
                      />
                    </label>
                    {guardianInput && <code>{guardianInput}</code>}
                    <p>
                      Your guardian can stop transfers but cannot withdraw
                      funds. Check their address and make sure they activate it
                      on Testnet.
                    </p>
                    <div className="policy">
                      1 USDC instant allowance per minute · 45s hold above it ·
                      2 min to change guardian
                    </div>
                    <button
                      className="primary"
                      data-testid="create-vault"
                      disabled={!!busy || !funds?.active || !guardianInput}
                      onClick={() => walletAction("create")}
                    >
                      Create vault <ArrowRight />
                    </button>
                  </section>
                )
              )}
              {funding && (
                <section>
                  <h1>Deposit USDC</h1>
                  {walletInfo}
                  {funds?.active &&
                    (!funds.trusted ? (
                      <>
                        <p>
                          Already have a source of test funds? Enable USDC
                          without requesting tokens.
                        </p>
                        <button
                          data-testid="enable-usdc"
                          className="primary"
                          disabled={!!busy}
                          onClick={() => walletAction("trust")}
                        >
                          Enable USDC only <ArrowRight />
                        </button>
                      </>
                    ) : (
                      <>
                        <label>
                          Amount in USDC
                          <input
                            data-testid="deposit-amount"
                            placeholder="0.00"
                            inputMode="decimal"
                            disabled={!!busy}
                            value={depositText}
                            onChange={(e) =>
                              setDepositText(e.target.value.trim())
                            }
                          />
                        </label>
                        {depositText &&
                          (!parse(depositText) ||
                            parse(depositText) > funds.available) && (
                            <p role="alert">
                              Enter an amount within your wallet balance, up to
                              7 decimal places.
                            </p>
                          )}
                        <button
                          className="primary"
                          data-testid="deposit"
                          disabled={
                            !allowed ||
                            !parse(depositText) ||
                            parse(depositText) > funds.available
                          }
                          onClick={() => walletAction("deposit")}
                        >
                          Deposit into vault <ArrowRight />
                        </button>
                      </>
                    ))}
                </section>
              )}
              {own && !guardian && (
                <details className="share">
                  <summary>
                    Guardian link <ChevronDown />
                  </summary>
                  <p>
                    Share this link with {short(s.guardian)} to open alerts for
                    this vault.
                  </p>
                  <code data-testid="guardian-link">{share}</code>
                  <button onClick={() => copyText(share)}>
                    {copied === share ? "Copied" : "Copy guardian link"}
                  </button>
                </details>
              )}
              {!creating && !funding && (
                <details open={funds?.active === false}>
                  <summary>
                    Wallet address & balance <ChevronDown />
                  </summary>
                  {walletInfo}
                </details>
              )}
            </div>
          )}
          {!key && !guardian && (
            <button className="start-vault" onClick={login} disabled={!!busy}>
              Connect to create or open your vault <ArrowRight size={17} />
            </button>
          )}
          {s && snapshot && !funding && (
            <>
              {!guardian && (
                <section className="sheet">
                  {review ? (
                    <div data-testid="review">
                      <h1 tabIndex={-1} ref={reviewTitle}>
                        <button
                          className="icon"
                          aria-label="Back to transfer"
                          disabled={!!busy}
                          onClick={() => {
                            stage(undefined);
                            requestAnimationFrame(() =>
                              amountInput.current?.focus(),
                            );
                          }}
                        >
                          <ArrowLeft />
                        </button>
                        Review transfer
                      </h1>
                      <div className="total">
                        <Coin />
                        {money(n)} USDC
                      </div>
                      <div className="destination">
                        To <code>{recipient}</code>
                      </div>
                      <dl>
                        <dt>Network</dt>
                        <dd>Stellar Testnet</dd>
                        <dt>Recipient gets now</dt>
                        <dd>{money(review.queued ? 0n : n)} USDC</dd>
                        <dt>New hold</dt>
                        <dd>{money(review.queued ? n : 0n)} USDC</dd>
                        <dt>Available after</dt>
                        <dd>{money(review.available - n)} USDC</dd>
                        <dt>Network fee cap</dt>
                        <dd>{money(review.fee)} XLM</dd>
                      </dl>
                      <p>
                        {review.queued
                          ? "Your guardian can stop this transfer. You can release it manually after " +
                            s.transfer_delay +
                            " seconds."
                          : "This sends funds immediately. Your guardian cannot stop it."}
                      </p>
                      <button
                        className="primary"
                        data-testid="confirm"
                        disabled={!allowed}
                        onClick={confirmSend}
                      >
                        {review.queued
                          ? "Sign protected transfer"
                          : "Sign instant transfer"}
                      </button>
                    </div>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        preview();
                      }}
                    >
                      <h1>Send USDC</h1>
                      <label className="recipient">
                        To
                        <Identicon address={recipient} />
                        <span className="address">
                          {!editing && recipient && (
                            <strong>{short(recipient)}</strong>
                          )}
                          <input
                            data-testid="recipient"
                            aria-label="Recipient address"
                            disabled={!!busy}
                            placeholder="Stellar address"
                            required
                            value={recipient}
                            onChange={(e) => to(e.target.value.trim())}
                            onFocus={(e) => {
                              edit(true);
                              e.target.select();
                            }}
                            onBlur={() => edit(false)}
                          />
                        </span>
                        <Pencil size={17} />
                      </label>
                      <div className="entry">
                        <div className="coin">
                          <Coin /> USDC
                        </div>
                        <input
                          className="amount"
                          ref={amountInput}
                          data-testid="amount"
                          disabled={!!busy}
                          aria-label="USDC amount"
                          inputMode="decimal"
                          placeholder="0.00"
                          value={value}
                          maxLength={20}
                          style={
                            value.length > 4
                              ? {
                                  fontSize: `clamp(14px, min(${16 / value.length}rem,${59 / value.length}vw),3rem)`,
                                }
                              : undefined
                          }
                          onChange={(e) => draft(e.target.value)}
                        />
                      </div>
                      <div className="balance">
                        <span>{money(limit)} USDC instant allowance</span>
                        <button
                          type="button"
                          disabled={!!busy}
                          onClick={() => draft(money(s.available))}
                        >
                          Max
                        </button>
                      </div>

                      <div
                        className="preview"
                        data-testid="preview"
                        data-mode={mode}
                        aria-live="polite"
                        aria-atomic="true"
                      >
                        {mode === "invalid" ? (
                          <CircleAlert />
                        ) : mode === "instant" ? (
                          <Zap />
                        ) : (
                          <ShieldCheck />
                        )}
                        <div>
                          <div className="row">
                            <b key={mode}>
                              {mode === "idle"
                                ? "Transfer preview"
                                : mode === "invalid"
                                  ? "Check amount"
                                  : hold
                                    ? "Protected transfer"
                                    : "Instant transfer"}
                            </b>
                            {mode !== "invalid" && (
                              <span>
                                {mode === "protected"
                                  ? String(s.transfer_delay) + "s hold"
                                  : money(limit) + " instant left"}
                              </span>
                            )}
                          </div>
                          <p>
                            {mode === "idle"
                              ? "Choose an amount to preview where it goes."
                              : mode === "invalid"
                                ? !n
                                  ? "Enter a positive amount with up to 7 decimals."
                                  : "Insufficient available balance."
                                : hold
                                  ? "Your guardian can stop this transfer before release."
                                  : "Preview · " +
                                    money(n) +
                                    " USDC goes directly to the recipient. No veto."}
                          </p>
                        </div>
                      </div>
                      {!key ? (
                        <button
                          type="button"
                          className="primary"
                          data-testid="connect-main"
                          onClick={login}
                          disabled={!!busy}
                        >
                          Connect wallet <ArrowRight />
                        </button>
                      ) : (
                        <button
                          className="primary"
                          data-testid="send"
                          disabled={
                            !allowed || !n || n > s.available || !recipient
                          }
                        >
                          Review transfer <ArrowRight />
                        </button>
                      )}
                    </form>
                  )}
                </section>
              )}
              {guardian && (
                <section className="sheet">
                  <h1>
                    <ShieldCheck />
                    Transfer alerts
                  </h1>
                  <p>
                    You can STOP a transfer and return funds to the owner’s
                    vault. You can never withdraw or redirect funds.
                  </p>
                  {!pending && (
                    <div
                      className={
                        "empty" +
                        (practice !== "idle" && !key ? " practicing" : "")
                      }
                    >
                      <Shield size={34} />
                      <h2>No pending transfers</h2>
                      <p>New protected transfers will appear here.</p>
                      {!key && (
                        <GuardianPractice
                          step={practice}
                          setStep={setPractice}
                        />
                      )}
                    </div>
                  )}
                  {transfers}

                  {!key && (
                    <button
                      className="primary"
                      disabled={!!busy}
                      onClick={login}
                    >
                      Connect guardian wallet
                    </button>
                  )}
                </section>
              )}
              {!guardian && (
                <>
                  <details
                    className="queue"
                    key={pending ? "active" : "empty"}
                    open={!!pending}
                  >
                    <summary>
                      <Clock3 size={20} />
                      Pending transfers
                      <span>{pending}</span>
                      <ChevronDown size={17} />
                    </summary>
                    {!pending && <p>Nothing on hold.</p>}
                    {transfers}
                  </details>
                  <details>
                    <summary>
                      <Shield size={20} /> Family guardian{" "}
                      <span>{short(s.guardian)}</span>
                      <ChevronDown size={16} />
                    </summary>
                    <code>{s.guardian}</code>
                    {change ? (
                      <div className="row">
                        <button
                          disabled={!allowed}
                          onClick={() =>
                            act("cancel_guardian_change", () =>
                              idArgs(change.id),
                            )
                          }
                        >
                          Cancel change
                        </button>
                        <button
                          disabled={
                            !allowed ||
                            s.ledger_timestamp < change.effective_after
                          }
                          onClick={() =>
                            act("apply_guardian_change", () =>
                              idArgs(change.id),
                            )
                          }
                        >
                          Apply change
                        </button>
                      </div>
                    ) : (
                      <>
                        <label>
                          New guardian · {String(s.rotation_delay)}s delay
                          <input
                            value={next}
                            onChange={(e) => nominate(e.target.value.trim())}
                            placeholder="Stellar address · G…"
                          />
                        </label>
                        <button
                          disabled={!allowed || !next}
                          onClick={() =>
                            act("propose_guardian", () => addressArgs(next))
                          }
                        >
                          Propose change
                        </button>
                      </>
                    )}
                  </details>
                </>
              )}
              {guardian && (
                <div className="row identity">
                  Owner <span>{short(s.owner)}</span>
                </div>
              )}
              {!guardian && !review && (
                <details className="examples">
                  <summary>
                    <Zap />
                    Try an amount <ChevronDown />
                  </summary>
                  <div className="presets" aria-label="Preview amounts">
                    {instantExample > 0n && (
                      <button
                        type="button"
                        data-testid="try-instant"
                        aria-pressed={n === instantExample}
                        disabled={!!busy}
                        onClick={() => draft(money(instantExample))}
                      >
                        <Zap size={15} />
                        {money(instantExample)}
                      </button>
                    )}
                    {protectedExample > 0n && (
                      <button
                        type="button"
                        data-testid="try-protected"
                        aria-pressed={n === protectedExample}
                        disabled={!!busy}
                        onClick={() => draft(money(protectedExample))}
                      >
                        <ShieldCheck size={15} />
                        {money(protectedExample)}
                      </button>
                    )}
                  </div>
                  <p>
                    The instant allowance resets every {String(s.window_secs)}{" "}
                    seconds. Larger payments require manual release.
                  </p>
                </details>
              )}
              <footer>
                <a
                  href={
                    "https://stellar.expert/explorer/testnet/contract/" + vault
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  Vault {short(vault)} <ArrowUpRight size={15} />
                </a>
                <span className="live-ledger">
                  {!offline && (
                    <i key={String(s.ledger_timestamp)} aria-hidden="true" />
                  )}
                  Ledger{" "}
                  {new Date(Number(s.ledger_timestamp) * 1000)
                    .toISOString()
                    .slice(11, 19)}{" "}
                  UTC
                </span>
              </footer>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
