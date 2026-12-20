# Dur interaction plan

## What should someone understand before they sign?

A sender should be able to answer three questions without connecting a wallet. How much can I send now? Where will the money be after signing? Can my guardian still intervene? A guardian arriving mid-transfer should see a real deadline and the effect of STOP. The original form presented the same layout for an empty amount, a direct send and a protected hold. It also described an empty or invalid amount as instant.

## Interaction sequence

| Moment | Behavior | Source of truth |
| --- | --- | --- |
| Open | Show the available amount and remaining instant allowance. Let the sender compare two editable example amounts without signing. | Contract balance and current window |
| Change amount | Move one USDC marker along a route from the vault. A direct preview reaches the destination. A protected preview pauses at the shield. Invalid values stay at the vault. Label the route as a preview. | Exact seven-decimal amount against current allowance |
| Review | Preserve amount and route. Replace the form with recipient, hold, balance delta and fee cap. Allow keyboard return. | Simulated transaction, unchanged XDR |
| Sign | Explain preparation, wallet approval and ledger wait separately. Never display a successful outcome based on a click. | Wallet response and RPC receipt |
| Wait | Give the guardian a moving hold timeline and remaining seconds. At maturity explain that the owner can release manually. Keep STOP available until settlement. | Ledger observations and transfer deadline |
| Stop | Reverse the route on a confirmed veto. Show the exact amount returned. A failed lookup must never be presented as a refund. | Terminal receipt and fresh vault state |

## Motion and accessibility

The threshold crossing is the focal interaction. The route uses a bounded transform, taking about 450 ms, that can be redirected while typing. Use 150 ms control feedback and 250 ms step changes. Avoid perpetual background animation. Update the countdown only while a hold or rotation is active. Never animate through invented balances. Respect reduced motion with immediate positions, text and color. Keep alerts readable without relying on movement or hue. No scroll choreography, sound or external motion runtime is needed.

## Acceptance

- Test the two roles at 320, 390, 720 and 1440 CSS pixels. Verify empty, instant, protected, zero, over-balance and repeated transitions, including keyboard and reduced-motion paths.
- Confirm examples fill the amount only, and disconnected users cannot submit.
- Run the browser rehearsal against Stellar Testnet. Check the queue, veto, restored balance, unchanged recipient, and transaction hashes. Inspect the recorded transitions.
- Keep the existing muted blue palette, readable controls, and simple wallet navigation. The design prototype is a visual reference only. Never copy generated balances into the application.
