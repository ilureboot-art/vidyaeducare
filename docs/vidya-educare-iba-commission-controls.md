# IBA commission controls

The existing Paid and Free IBA defaults remain in Store Settings. An
administrator can set or clear an individual commission rate under
Admin → Users → Benefits. A valid individual rate takes precedence over
the applicable default, including a zero-percent override.

Under Admin → Store Settings → Associate Commissions, set the primary
share of a sale with two credited IBAs. The secondary gets the complementary
share. The default is 50/50 and the reset button restores that setting
when the form is saved. A sole credited IBA receives a 100% share.
This is a store-wide split and applies to subsequent purchases.

Weekly-policy sales record the selected share and the individual rate
override at purchase time. Without an individual override, the existing
weekly achievement rule supplies the rate. Payout calculation and
paid-sale reversal use the same captured sale inputs. Historical sales
without an override snapshot use their existing weekly rate and split.
The split determines the commission amount and leaves sales-count and
eligibility rules as they were.

## Controlled Phase 2 release

The release branch is based on the Education Only production revision
`962f4b8862c04742cf7f94b1e45157b337aec2d2`. It preserves the existing
matrimonial commission component of historical payouts. Instant
commissions retain legacy calculation precision and store the rate and
share as additive ledger fields. Weekly commissions retain paise rounding.

## Financial safety hardening

The separate snapshot compatibility branch changes payout readers and
reversal handling only. It leaves checkout and commission controls at
the Education Only production baseline. For a legacy sale the existing
weekly policy and legacy split fallback apply. For a new sale the presence
of the rate snapshot field distinguishes an intentional zero split.

The candidate routes rate and split changes through a role-checked server
endpoint. The account or store update and previous/new values are committed
with an immutable audit document keyed by operation ID. Updated rules
prevent browser clients from directly changing the commission fields.

Whole-sale reversals use a transaction and deterministic adjustment
document. A repeat request returns the existing outcome. Payment status
and sale reversal use transactional reads of shared documents, and a
reversed sale blocks approval or payment of its stale payout. This path
records a review adjustment for a paid payout and never debits a wallet.
Partial refunds are rejected for manual review until a partial refund
ledger and allocation policy are defined. Existing conflicting history
is flagged for finance review and left intact.

Before release, confirm the deployed named-database rules and the indexes
used by the live payout workload. Verify a snapshot-compatible rollback
build in production before introducing new sale snapshots. Coordinate any
later rules deployment and application rollout so the direct-write block
and server controls take effect together. Reconcile pending and settled
payouts using sanitized fixtures before authorizing any production change.
