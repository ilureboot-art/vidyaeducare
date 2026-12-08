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

Production promotion is blocked. Existing store settings apply a client
write under Firestore authorization. The new split's range validation at
checkout falls back on malformed stored values, while configuration
writes still need authoritative validation and auditable changes.
Existing individual benefits writes and audit inserts are separate
operations. Server-side transactional configuration and audit coverage
is required before release.

A direct rollback to the current production revision can ignore an
override on a sale written by this candidate. Establish a verified
snapshot-aware rollback revision before enabling new sale snapshots.
Verify that baseline and candidate calculate the same payouts and
reversals for historical documents. Exercise simultaneous refund
requests and require an idempotent adjustment record. The existing
refund handler reads state before a batch write and uses an
automatically generated audit identifier, so it cannot ensure one
adjustment per sale under concurrent retry.

The branch changes neither Firestore rules nor indexes. Source review
found existing role-gated access for store configuration and benefits,
and no additional indexed queries in the checkout or payout diff.
Verify the deployed named database rules, live policy mode and index
inventory, and reconcile legacy checkout and payout fixtures before
production promotion. Do not execute live purchases, payouts, refunds
or migrations for acceptance testing.
