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

Validation covers default and configurable splits, individual and zero
overrides, immediate commissions, weekly sale snapshots, and the separate
subscription referral bonus. This change is confined to the development
branch. The remaining acceptance and production authorization gates are
listed in the [RC2 manifest](vidya-educare-rc2-acceptance.md).
