---
name: evaluate-hackathon-ideas
description: "Evaluate and rank Build Your Bridge hackathon plans, pitches, notes, or PDFs when choosing a Stellar/Soroban idea or deciding whether to proceed. Skip for implementation, general brainstorming, or unrelated competitions."
metadata:
  short-description: "Rank Build Your Bridge ideas against a 100-point rubric"
---

# Evaluate Hackathon Ideas

## Establish comparable evidence

Use the requested shortlist. For a repository-wide comparison, read every `plans/*/IMPLEMENTATION-PLAN.md` (skip `plans/TEMPLATE.md`) and include any pitches, notes, or PDFs the user supplied. Combine sources describing the same idea. Identify unreadable inputs and how they limit the ranking. Take deadlines, track rules, and sponsor requirements from `HACKATHON-NOTLARI.md`, and re-check any that change a score against the official Stellar Passport and Rise In pages.

Before consulting `README.md`, `src/`, or `plans/*/AGENT-CHAT.md`, which record a prior selection, summarize each candidate's user, problem, promised outcome, contract guarantee, and critical dependency. Treat endorsements and prototypes as hypotheses to stress-test. Award zero points for incumbency, code volume, document polish, or prior selection. A reproducible prototype result may support only the criterion it actually tests. Apply the same evidence standard to a one-paragraph pitch: brevity earns neither a penalty nor leniency.

## Score each idea out of 100

Award whole points directly up to each cap and sum once. Use zero for an absent or contradicted case, half the cap rounded down for a specific but materially incomplete case, and full credit when evidence meets the criterion. Give a one-line reason for any other value. Cite the plan section, PDF page, user statement, or test artifact behind consequential scores. Label assumptions and unverified claims.

| Criterion | Cap | What earns credit |
| --- | ---: | --- |
| Real user problem and 5-second clarity | 20 | A listener can name the user, the costly failure they face today, and the improvement in one sentence. Look for evidence the problem occurs. |
| True Soroban necessity and cryptographic invariant | 20 | State who can authorize which state change and what the ledger guarantees even if the operator misbehaves. Ask what guarantee disappears if a server replaces the contract. A Web2 wrapper or static JSON linter earns zero here if the guarantee survives intact. |
| Execution certainty before the deadline | 20 | Trace the critical path against the time left before the official December 20, 2026 deadline, treating December 19 as the internal freeze. The submission hour and time zone are unpublished, so do not rely on the December 23 date shown on one Rise In card. Discount dependencies on local CPI or inflation oracles, unproven ZK circuits, and CAPTCHA-protected or gated APIs until a relevant end-to-end check succeeds. Credit a smaller scope only if it still delivers the promised outcome. |
| Hackathon track and jury fit | 15 | Map the demo to a published Payments & Remittances or Builder Tools criterion, or a verified sponsor API opportunity. Check official rules and sponsor evidence. The sponsored Stellar Payments pool requires a working Fystack or Gaian API integration. Credit the multi-tool bonus (two or more of Passport, Reflector, Trustless Work, Passkey Kit, and Stellar ZK) only when each tool is essential to the demo. Compare the closest open-source alternative, such as `trustlesswork-viewer` where relevant, and identify a user-visible difference. |
| 30-second live demo punch and reproducibility | 15 | Specify the opening state, one user action, and visible proof of the outcome within 30 seconds. Identify what a judge needs to repeat it from a fresh setup. |
| 48-hour testnet Go/No-Go rigor | 10 | Score the quality of the proposed test. Require a positive control, an invalid action, a wrong-signer attempt, and evidence of rollback. Give the starting state, expected results, and proof another person can inspect. This scores the test design only; the Go gate requires executed results. |

## Audit failure paths

For every idea, mark each item **verified**, **open**, or **inapplicable**, with a short reason. Use *verified* when evidence shows the failure is handled. Carry each open issue into the criterion or gate it affects.

- A required oracle is missing or its value, provenance, freshness, or attestation cannot be verified.
- Griefing or denial of service can lock funds or prevent legitimate completion.
- A missing recipient trustline can strand a payment or advance its status incorrectly.
- Time-sensitive decisions rely on the local clock or diverge from ledger time at a boundary.
- A payment or event can be replayed, counted twice, or matched to the wrong reference.
- A substituted URL or configuration can silently change the network, contract, asset, or evidence a judge sees.
- Missing non-goals leave the team unable to say what it can cut and still deliver the critical path.

## Return the decision

Write the report in the user's language. Keep criterion names, identifiers, addresses, and commands unchanged.

1. **Comparison scorecard.** Show one row per idea, all six scores with their caps, and the total out of 100. Resolve a tie using the clearest evidence of delivery before the deadline. If evidence is still tied, label the choice provisional and name the test that would settle it.
2. **Per-idea breakdown.** Give the strongest asset, fatal flaw or largest risk, audit findings, and one exact 48-hour verification test. Specify the network, actors, setup, actions, and pass/fail observations. For rejected actions, compare relevant contract state and application asset balances before and after to prove rollback, accounting for fees. For applicable asset flows, use QTEST for repeatable automated runs and the official Circle Testnet USDC SAC for final acceptance. Its faucet is rate-limited and CAPTCHA-protected, so the user must fund those accounts manually. Verify network and asset identifiers against authoritative sources and retain transaction hashes or ledger evidence.
3. **Winner, one fallback, and a binary gate.** Name the highest-ranked idea and one alternative, with the condition for switching. For a single candidate, report that no fallback was supplied. State **Go** when evidence shows the winner's critical dependency, invariant, and required testnet checks pass within 48 hours and before the submission deadline. Otherwise state **No-Go**, identify the failed or unverified condition, and say what evidence could change the verdict. A winner can receive No-Go.
4. **Top two upgrades.** Give exactly two concrete changes to the winner, ordered by impact. Tie each to a scored weakness and a result the team can demonstrate before the deadline.
