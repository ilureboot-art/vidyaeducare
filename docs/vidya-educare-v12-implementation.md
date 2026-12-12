# Vidya Educare V12 integration mission
Status: development only; no production authorization.
Base academic commit: 04b3cf2519c574701c64509be7a517d41fa796e1.
Legal V8 branch diverges (10 ahead, 14 behind); reconcile IBA, refund, rules, store and academic changes before release. Preserve academic content branch and restricted question keys.

## Product policy
Annual MockArena INR 7700 + GST; six months INR 3850 + GST. Language tests remain free under existing policy. No MockArena monetary awards. AI Doubt Solver and AI Notes Generator each INR 750 + GST/month. Both free for first month with MockArena subscription. Proposed implementation: server-verified purchase, idempotent grant, calendar-month expiry, no automatic paid renewal, preserve existing paid AI entitlement; owner confirmation needed for repeat purchases, stacking and refund handling.

## QuizClash V11.5
Free registration and entry for registered paid/unpaid students, equal eligibility, no wallet debit or stake. Standards 4–10 separately, 2 events per standard/month June–March, 140/year. 15th and last calendar day, Asia/Kolkata, 19:00–19:15. 25 MCQs, 1 correct, zero otherwise, no negative, one attempt, strictly >80% merit. Combined media only after equivalence approval. Score then server completion time. Maximum five cash recipients per event. Rank shares 35,25,20,12,8 percent. Exact score/time ties affecting prize allocation require an approved tie-break before settlement; never exceed five recipients. Preserve historical finalized awards.
Independent question banks: 7000 bilingual scheduled variants + 1400 reserve.
## Finance
Voluntary independent IBA/external sponsors only; no student or subscription funding. Two cycles/month, cutoff 10:00, freeze 11:00, announcement 12:00 on event day. Late receipts next cycle. Verified tax-exclusive settled eligible receipts only. 80% prize, 20% gross platform share. Seven equal allocations; integer paise, deterministic remainder rule to be approved. Prior unallocated prize carry-forward not charged another 20%. No funds: noncash event if no carry-forward. No post-freeze reductions; reserve announced liabilities. Provisional results within 1h, objections within 24h, final verification within 48h, normal wallet credit within 72h of end. Holds for disputes, guardian, tax or verification. Server-only atomic idempotent settlement, immutable ledger and audit. No client balance writes. No prize funds used for entry or extra attempts.
## Mandatory gates
Actual sponsorship collection, IBA wallet deductions, cash prizes, cash wallet credit and monetary redemption remain OFF pending applicable legal classification, payment/wallet and tax review, security tests and explicit activation authorization. No marketing claims of live cash prizes. Preserve historical lawful liabilities and transaction history. No main merge, deployment, production DB writes or rules changes in this mission without separate approval.
## Work order
0 inventory and reconcile branches; 1 pricing and entitlement; 2 noncash academic recognition; 3 standard-wise free quiz server runtime; 4 sponsor portal and consent (disabled collection); 5 pool and allocation offline; 6 settlement emulator only; 7 academic content and UI; 8 security, regression, concurrency, migration and rollback; 9 controlled release approval.
Report actual commits, tests, blockers and remaining tasks; never infer completed runtime from policy docs.
