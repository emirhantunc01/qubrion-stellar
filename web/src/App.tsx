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
const vault = params.get("vault") || import.meta.env.VITE_VAULT;
const demoRecipient = import.meta.env.VITE_RECIPIENT;
const short = (s: string) => s.slice(0, 5) + "…" + s.slice(-5);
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
  if (!/^\d{1,12}(\.\d{0,7})?$/.test(value)) return 0n;
  const [a, b = ""] = value.split(".");
  return BigInt(a) * scale + BigInt(b.padEnd(7, "0"));
}
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Request failed. Try again.";
type Snapshot = Awaited<ReturnType<typeof loadVault>>;
export function App() {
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
      previous.current = data.state.active_ids;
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
          setReturned(
            records.some(
              (r) => r.status === "fulfilled" && r.value.status[0] === "Vetoed",
            ),
          );
          report(notes.join(" "));
        }
      } else if (data.transfers.length) report("");
    } catch (e) {
      if (request === version.current) fail(message(e));
    }
  }, []);
  useEffect(() => {
    let active = true;
    let timer: number;
    async function poll() {
      await refresh();
      if (active)
        timer = window.setTimeout(poll, previous.current.length ? 1800 : 3500);
    }
    function route() {
      approval.current?.close("cancel");
      chooser.current?.close();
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
    warn("");
    confirmed("");
    setSentInstant(false);
    report("");
    wait("Connecting…");
    try {
      await task();
    } catch (e) {
      warn(message(e));
    } finally {
      wait("");
    }
  }
  function login() {
    stage(undefined);
    warn("");
    chooser.current?.showModal();
  }
  function choose(wallet: Provider) {
    chooser.current?.close();
    void run(async () => {
      const account = await connect(wallet);
      setProvider(wallet);
      setKey(account);
      setPractice("idle");
    });
  }
  async function authorize(xdr: string) {
    if (provider === "Albedo" && !review) {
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
        wait("Waiting for Stellar…");
        return signed;
      });
    }
    wait("Confirm in " + provider + "…");
    const signed = await sign(xdr, key, provider);
    wait("Waiting for Stellar…");
    return signed;
  }
  function act(method: string, args: () => ReturnType<typeof idArgs>) {
    if (!allowed) return;
    stage(undefined);
    void run(async () => {
      wait("Checking transaction…");
      const tx = await submit(vault, key, method, args(), authorize);
      confirmed(tx);
      if (method === "propose_guardian") nominate("");
      await refresh();
    });
  }
  function preview() {
    if (!allowed || !s || !n || n > s.available) return;
    void run(async () => {
      wait("Checking recipient and fee…");
      if (recipient === s.owner || recipient === vault)
        throw Error("Choose a different recipient.");
      await checkRecipient(recipient, n);
      const tx = await prepareReview(
        vault,
        key,
        "send",
        sendArgs(recipient, n, hold),
      );
      const mode = Array.isArray(tx.outcome) ? tx.outcome[0] : null;
      if (mode !== (hold ? "Queued" : "Instant"))
        throw Error("The allowance changed. Check the transfer again.");
      if (location.hash !== "#/guardian")
        stage({ ...tx, queued: hold, available: s.available });
    });
  }
  function confirmSend() {
    if (!review || !allowed) return;
    void run(async () => {
      try {
        const tx = await review.confirm(authorize);
        confirmed(tx);
        setSentInstant(!review.queued);
        amount("");
        await refresh();
      } finally {
        stage(undefined);
      }
    });
  }
  const pending = snapshot?.transfers.length ?? 0;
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
            Available balance
            <strong>
              <span data-testid="available">
                {s ? money(s.available) : "—"}
              </span>{" "}
              USDC
            </strong>
            <span>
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
            {!s && !offline && <p>Reading the vault from Stellar…</p>}
            {key && required && key !== required && (
              <aside>Read only. Reconnect with {short(required)}.</aside>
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

          {s && snapshot && (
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
