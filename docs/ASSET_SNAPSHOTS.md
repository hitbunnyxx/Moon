# Finance asset snapshots

Asset history uses the existing Finance repository and AsyncStorage under `moon.finance.asset-snapshots.v1`. The monthly v2 store, obligations, fund plans, chat routing and planning logic remain unchanged. Amounts use integer CNY cents and fund codes remain strings.

The latest asset card uses existing Finance styles and displays the observation date, total book assets, category balances, fund holdings, and the mixed-bank-card warning. It is explicitly independent of the selected monthly budget. Earmarked amounts and spendable cash remain null, never estimated from the bank balance or fund plans.

Private handoffs use `exp+moon://finance-assets?payload=<URI-encoded JSON>` with an `AssetSnapshotInput` object. Only this exact route is handled. The app validates the payload, previews its date and total in a native confirmation dialog, then checks stored history before writing. There is no automatic import from environment variables or the update bundle. Never include a personal payload in source control or a published update.

Same date and balances are a no-op even with a different ID or fund ordering. Reusing an ID with different content fails. Corrections use a new ID and append a revision, preserving earlier snapshots. Latest observation date, then recording time, selects the displayed record. Invalid or unreadable storage is never overwritten. Concurrent imports serialize their read/check/write operations.

Delivery: publish the generic Android update using the existing `preview` environment and channel, preserving its Supabase configuration. After the app loads the update, open the private handoff only on the owner's phone and confirm import. Verify the asset card, restart, and repeat the handoff to confirm persistence and deduplication. Do not uninstall or clear app data. The snapshot date is the observation date, not the delivery date.
