# IBA production cutover

## Deployment gates

- Freeze commission configuration in the compatibility release. Confirm that
  store and user settings omit protected commission fields when saving
  unrelated changes. The same freeze applies after an application rollback.
- Verify referral checkout and enrollment, wallet reservations and historical
  commission calculations in a named-database emulator. Verify that both
  applications can run under the hardened rules. Retain the production rules
  revision and compare its text against the expected baseline.
- Deploy and independently smoke-test the compatibility application first.
  Record its exact commit and build ID before applying any rules changes.
- Publish only the hardened rules for project `vidyaeducare` and database
  `vidyaeducaredatabase`. The checked-in Firebase configuration lists only
  that named database. The scoped command in an authenticated runner is
  `firebase deploy --project vidyaeducare --only firestore:rules --config firebase.json`.
  Review the configuration first. Firebase App Hosting does not publish these
  rules as part of the application rollout. Verify rules publication access
  and the named database release before proceeding. Keep commission controls
  frozen while propagation is pending.
- Verify the published named-database rules match the vetted file and reject
  protected direct writes in rehearsed tests. Deploy the hardened application
  through main only after the rule change is active. Smoke-test admin reads and
  finance queue access, with no live writes or transactions.

## Rollback

Roll back App Hosting to the verified compatibility build. Its payout reader
understands captured terms and its commission controls remain read-only under
the hardened rules. Preserve the hardened rules by default. Revoking them
would reopen legacy direct-write paths and requires a separate incident review,
an explicit commission-write freeze, and authorization. If a rules rollback
is necessary, publish the retained previous rules revision only to
`vidyaeducaredatabase` and verify its active text before reopening operations.

## Refund review

Finance admins use Payment Reports → Partial refund review with an original
verified wallet purchase transaction ID. Requests and reviews produce audit
records without changing balances, sales or payouts. Pending and approved
requests reserve capacity against the original payment. Rejected requests
release that capacity. An existing linked refund requires manual reconciliation.
Processed is reserved for a future authorized execution flow. Historical
commission credits without a purchase reference remain unlinked.
