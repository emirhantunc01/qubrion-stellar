# Dur wallet

The central task is to decide whether a USDC transfer should be signed. Use one centered sheet on a muted blue-gray ground. The same shell and typography serve both roles. The Guardian view gives the pending transfer and its STOP action the space the owner uses to compose a payment.

## Visual system

Use locally bundled Geist with tabular figures. Set text in deep slate on cool off-white. Use denim blue for the primary action and selected route. Keep red for a guardian veto. The folded shield identifies Dur, the Stellar symbol identifies the network, and address-derived marks help distinguish accounts. Always show the full destination again before signing.

## Interaction

Keep balance and Max together under the amount. Preview the allowance or hold in plain language. Review a simulated transfer on a separate step with the exact destination, USDC effects and XLM fee cap. Keep technical proof available through explorer links. Estimate remaining time between ledger observations, but use ledger time for authorization. Show a final receipt after the queue changes.

The sheet is at most 516 CSS pixels wide. On narrow screens place navigation below the network and wallet controls. Preserve access to all roles and guardian management without horizontal scrolling. Respect reduced motion.

## Motion

Use a dashed route for drafts and a solid timeline for a submitted hold. Preserve actual asset values while the token travels. Reserve the reverse movement for an explicit practice action or a verified veto. The ledger indicator responds to new close times. Keep every outcome readable with motion reduced. See the [interaction plan](./plans/dur/MOTION-UX.md).
