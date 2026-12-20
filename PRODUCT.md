# Dur

## Platform
Web. Two hash routes share one Stellar Testnet vault. The app runs in a desktop browser with Varial, in two separate browser profiles during the demo, and on narrow screens for viewing.

## Users
Family members sending USDC, a trusted guardian, experienced DeFi users inspecting on-chain actions and judges watching a short live demonstration.

## Product purpose
Show whether a transfer will settle immediately or enter a hold before the owner signs. Let a guardian veto a pending transfer without ever receiving or redirecting the funds.

## Operating constraints
Show the actual network, asset, vault, balances and ledger time. Keep read access wallet-free. All state changes require a signature from the configured role. The Testnet policy uses a 45-second hold, a 60-second allowance window and a 120-second guardian rotation delay. The contract remains the source of truth.

## Design commitments
Use a blockchain wallet interface. Keep amount, destination and protection policy adjacent. Preserve English interface copy. Give the guardian an unmistakable stop action. Support keyboard navigation, reduced motion and legible full addresses on demand.
