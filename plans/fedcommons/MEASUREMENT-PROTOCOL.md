# FedCommons — Measurement, Attestation & Privacy Protocol v0.1

Status: proposed. Not a proof of bandwidth or production privacy protocol.

## Data flow

```mermaid
flowchart LR
    A[Media node A] <-->|HTTP media| B[Media node B]
    A <-->|HTTP media| C[Media node C]
    B <-->|HTTP media| C
    A --> M[Local aggregate counters]
    B --> M
    C --> M
    M --> V[Signed bilateral receipts / independent reviewers]
    V -->|Aggregate commitment and approvals| S[Soroban funding pool]
    D[Community contributors] -->|USDC funding| S
    S -->|Approved reimbursement| O[Operator wallets]
    S -->|Unused funds| D
```

Diagram is conceptual; each node retains its own counters. A shared central measurement service is not required.

## 1. Measurement boundaries

One deployment identifies one round. Usage period is `[start_at, usage_end)` using ledger-defined timestamps. Local agents synchronize clocks and record clock deviation for review; the chain does not certify off-chain timestamps. All fixture transfers finish well inside the window. Discard boundary-straddling or incomplete transfers rather than estimating them. Reports and reviews occur only from `usage_end` inclusive to `close_at` exclusive.

Use Node.js 22+ built-in HTTP server/client or Python standard library; three isolated processes or Docker containers with separate counters and Ed25519 keys. Controlled fixture endpoints accept only registered peers (mutual authenticated requests or isolated demo network and explicit peer keys). Do not trust public `X-Instance-ID` headers. Count actual successfully transferred media body bytes (no TLS, compression, headers or HTTP retries). Use uncompressed synthetic content, no partial ranges in v1. The sender counts completed successful responses, receiver counts complete 2xx media bodies; mismatches are rejected. No per-user requests. Both agents maintain pair-level counters, not per-request logs. Use persistent counters or fail closed on restart/reset; demo can restart only with a fresh deployment/round. Counter authenticity does not prove traffic usefulness.

Each directed provider-consumer pair yields one receipt for the round. No self-pairs. One MiB = 1,048,576 bytes. Sum eligible bytes per provider before rounding down to whole MiB; count each provider-to-consumer receipt once, never count the receiver's ingestion again. Do not pay twice for the same direction; opposite directions are independent. CPU, storage and local serving costs excluded. Production adapters may need careful instrumentation of media proxy/cache operations and peer attribution; do not imply generic Prometheus counters identify federation traffic.

## 2. Receipt format & signatures

Canonical UTF-8 ASCII line encoding (no JSON canonicalization ambiguity), exactly these lines in this order with LF, final LF included. Values are validated: identifiers canonical StrKey, network ID lowercase hex SHA-256 of the network passphrase, amounts canonical unsigned decimal without leading zeros except 0; no extra fields or whitespace.

```text
FEDCOMMONS-RECEIPT-V1
network_id=<64 hex characters>
contract_id=<C...>
provider=<registered G...>
consumer=<registered G...>
start_at=<decimal unix seconds>
usage_end=<decimal unix seconds>
body_bytes=<decimal>
```

Each peer signs the identical serialized bytes with its registered off-chain Ed25519 measurement key. Publish measurement public-key bindings to reviewers in a preagreed signed pilot roster; do not reuse wallet secrets in meter software. Reviewers verify both signatures, the roster, network/contract/window, uniqueness and the two local counters. Reject malformed payloads, role mismatch, self-pairs, missing counterpart signature, duplicate pair or count mismatch. Mismatch means no reimbursement for that receipt; do not silently average or take a minimum. If an operator report includes invalid receipts, reject that report (no in-place edits; use next round). Use bounded byte counters, no floating point. Persist verified receipts locally only as long as needed for review.

Report manifest: version, network ID, contract ID, operator, usage window, sorted receipt SHA-256 hashes (lexicographic lowercase hex; both signed receipt bundles retained privately for verification), total verified bytes, floor MiB, and a fresh 32-byte random salt. Use fixed line order/encoding analogous to receipt, count then one hash per line; canonical manifest format must be covered by shared test vectors before integration. `commitment = SHA-256(canonical_manifest_bytes)`. Salt must stay private along with manifest; hash is a commitment, not encryption or a ZKP. Each reviewer recomputes aggregate and hash before separately signing `approve_report(reviewer, operator, mib, commitment)`. The on-chain contract checks identity/quorum and exact report binding, not off-chain signatures or raw receipt data.

## 3. Pilot example

A delivers 4 MiB to B and 2 MiB to C; B delivers 3 MiB to A; C delivers 1 MiB to A. All four directed pairs are independently reconciled. A=6, B=3, C=1 MiB. Demo rate 1 test USDC/MiB is intentionally exaggerated to make tiny transfers visible; it is NOT a real-world hosting tariff. A 7.5 USDC budget allocates 4.5/2.25/0.75. If A claims 60 MiB but signed receipt evidence totals 6, reviewers refuse the report; the chain will pay zero unless the quorum is dishonest. Do not describe this as automatic detection of all fraud.

## 4. Privacy threat model

| Actor / threat | Mitigation | Remaining risk |
| --- | --- | --- |
| Public ledger observer | No user IDs, content, URLs, IPs, peer graph or per-request records on-chain | Operator/reviewer/contributor addresses, MiB, transaction values/times and approvals are public; low-traffic activity may be inferred. |
| Reviewer | Only peer-aggregate receipts; private channel; restricted access and retention | Reviewer learns provider-consumer relationships and totals; may collude or disclose. |
| Malicious operator | Bilateral signatures and cross-check; quorum; per-operator cap | Colluding peers or reviewers can fabricate matching traffic; spam can be real but useless. |
| Malicious dashboard/RPC | Pin network/contract/asset, inspect wallet transaction, verify receipt status from ledger | RPC sees requests/IP and can mislead reads or delay; wallet/endpoint trust remains. |
| Existing Fediverse instance | Finance adapter does not collect user identifiers | Normal server logs and federation metadata remain outside scope; no claim of platform-wide anonymity. |

Data minimization by design: no analytics trackers, no packet capture, no user-level metering, no raw logs or production data in repo/evidence. For the synthetic fixture, turn off request logging. Retain private aggregate manifests for a proposed 7-day dispute/debug window after close, then delete unless pilot operators agree otherwise; ledger records are permanent. Only synthetic fixtures may be published. No ZK in MVP. Later research: hide aggregate amounts with commitments/proofs, improve independent attestation, reduce peer-link leakage, and integrate FASP. A proof of correct arithmetic cannot establish the truth of the inputs.

## 5. Security acceptance

- Both peers produce identical signed totals for valid transfer; reviewer accepts exact manifest.
- Reject missing signature, forged signature, wrong key, wrong network/contract/window, duplicate directed pair, incomplete/mismatched bytes, tampered manifest and altered MiB.
- Test restart/reset behavior and no individual metadata in stored data or contract invocation XDR/events. Acknowledge public aggregate inference, do not claim differential privacy.
- Use only synthetic, consented lab traffic. No collection from public instances without operator consent.
