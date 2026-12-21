# FedCommons — Problem evidence, alternatives & eligibility

Reviewed 2026-12-11. This is a source-based problem statement, not evidence of user adoption, operator willingness to pay or global novelty.

## Documented problem

- [Mastodon, A nudge to fund our future (2025-07-23)](https://blog.joinmastodon.org/2025/07/a-nudge-to-fund-our-future/): the project identifies resources needed for operating, moderation and development, and aims to support an independent social web via many small donations.
- [GFSC, Why we discontinued our Mastodon server (2026-06-23)](https://gfsc.community/why-we-discontinued-our-mastodon-server/): an actual community organization reports insufficient funding, hosting and maintenance burden; moderation and safety were also significant. This supports the problem, not a claim that bandwidth reimbursement alone would have kept the server alive.
- [Mastodon, Sovereign Tech Agency funding (2026-04-14)](https://blog.joinmastodon.org/2026/04/sovereign-tech-agency-funding/): identifies duplicated remote media storage and recurring storage/bandwidth cost; plans shared media storage/processing via FASP.
- [Bonfire, Building shared infrastructure for the Fediverse](https://bonfirenetworks.org/posts/building-shared-infrastructure-for-the-fediverse/): describes collaboration on shared media storage and automated content detection via FASP. Technical resource sharing and financing can complement one another.
- [W3C ActivityPub recommendation](https://www.w3.org/TR/activitypub/): standard background for server-to-server federation. FedCommons does not modify this standard.

## Closest alternatives and differentiation

| Alternative | Existing function | FedCommons hypothesis / gap to verify |
| --- | --- | --- |
| Mastodon donations / community funding | Voluntary support of organizations/instances | Constrained cross-instance allocation tied to approved aggregate media delivery; not another donation button. |
| [FASP specifications](https://github.com/mastodon/fediverse_auxiliary_service_provider_specifications) | Shared auxiliary service interfaces | An optional reimbursement layer for operators; no claim that FASP lacks all financial mechanisms. Review latest media spec before real integration. |
| [FediPay](https://fedipay.net/) / [FediForum 2026 submissions](https://fediforum.org/2026-03-growing-open-social-web/submissions/) | Existing privacy-oriented funding ideas including usage-based allocation, with FediPay/FediPass separated in a prototype proposal | Focus instead on bilateral provider/consumer aggregate traffic receipts, a capped community treasury and on-chain non-redirectable settlement. User-level usage tracking is not part of MVP. Do not claim uniqueness without deeper code/literature review. |
| Conventional shared hosting / grant reimbursement | Reduces costs or reimburses operators via centralized accounting | Same economic purpose possible without blockchain; Soroban adds transparent immutable spending restrictions for a multi-party pool. |

Before claiming product-market fit, ask at least two independent operators: what costs matter; whether bandwidth is actually metered or bundled; what evidence they could share; whether they would trust the reviewer model; whether the cap and rate are fair; and whether crypto settlement is useful. Record consented, anonymized notes; no invented interviews. A real cost benchmark and willingness to adopt remain open. Long-term research: small-instance fairness, anti-collusion, production ActivityPub metering and FASP integration.

## Hackathon rules & repository policy

- [Rise In official event](https://www.risein.com/programs/build-your-bridge-hackathon): detailed timeline gives build period Dec 8–20, submission Dec 20, judging Dec 21–29, Demo Day Dec 30. Header card conflicts (Dec 23 end, registration Dec 21); use Dec 20 submission and internal Dec 19 freeze, confirm exact time zone/hour with organizer. Official tracks: Payments & Remittances, DeFi & Savings, Open / Builder Tools. Working demo, clear README/run instructions/tools, real user problem. Every member needs own Stellar Passport builder profile with linked GitHub; public repo must be linked on Passport.
- [Stellar Passport resources](https://demo.stellarpassport.xyz/hackathons/build-your-bridge-hackathon?tab=resources): direct page inaccessible in this review. Repo's [HACKATHON-NOTLARI.md](../../HACKATHON-NOTLARI.md) documents Dec 8 review: 1–5 team members, sponsor prize requires Fystack or Gaian API, bonus for combining two or more of listed ecosystem tools. Treat those details as team notes; reconfirm directly before relying on eligibility or bonus. No sponsor entry or bonus in MVP.
- [Root README](../../README.md), [template](../TEMPLATE.md), [Dur reference plan](../dur/IMPLEMENTATION-PLAN.md), [evaluation rubric](../../.agents/skills/evaluate-hackathon-ideas/SKILL.md): English plans, own `idea/<slug>` or `plan/<slug>` branch, no edits to Dur source or fallback, exact invariants, 48h gate, two-screen demo and 30s live script. The rubric covers problem clarity (20), Soroban necessity (20), execution (20), track fit (15), demo (15), spike rigor (10). This package proposes a candidate, not an independent comparison or a verified score. Team can run `$evaluate-hackathon-ideas` on all candidates separately.

## Engineering references

- [Stellar smart contracts overview](https://developers.stellar.org/docs/build/smart-contracts/overview)
- [Stellar developer documentation](https://developers.stellar.org/docs)
- [Soroban examples](https://github.com/stellar/soroban-examples)
- [Circle USDC contract addresses](https://developers.circle.com/stablecoins/usdc-contract-addresses) and [testnet faucet](https://faucet.circle.com/)
- [Stellar ZK](https://developers.stellar.org/docs/build/apps/zk) — future research only; not a substitute for trusted measurement inputs.

Version pins, expected SAC ID and wallet naming are taken from repo baseline. They are not independently executed or tested here. Verify runtime availability, SDK calls and network IDs during spike. No mainnet activity.
