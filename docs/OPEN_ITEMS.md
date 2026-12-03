# KAPOTAB Open Business and Technical Questions

Status labels: **Confirmed in supplied specification**, **Needs confirmation**, or **Technical review**.

## Needs confirmation before implementing affected behavior
- [x] Partial loan payment: allocate payments in this order: outstanding penalties first, then interest, then principal. A partial payment does not reduce the fixed daily penalty; the 50 HTG/day penalty continues until that overdue installment's interest and principal are fully paid.
- [x] Savings interest rate: `0.3% monthly` (multiplier `0.003`), confirmed by the project owner on 2026-10-27. This replaces the original `0.003%` figure in the supplied specification; update the specification/schema proposal when preparing the approved revision.
- [x] Savings interest timing: eligibility is checked using the month-end balance only (owner-confirmed 2026-10-27), replacing the original throughout-the-month minimum-balance requirement. The posting date is configurable by an administrator (owner-confirmed 2026-10-27). At the month-end eligibility cutoff, the account must be active and unfrozen; a temporary freeze earlier in the month does not disqualify it if it is unfrozen at the cutoff (owner-confirmed 2026-10-27). The SQL's day-28 default is not confirmed.
- [x] Loan policy: a member may have multiple active loans, but each additional loan while another remains active requires supervisor approval.
- [x] Account numbering model: use both a unique member number and a separate unique account number for each savings account; one member may have multiple savings accounts. The administrator should be able to configure identifier formats, while the system generates identifiers automatically and enforces uniqueness (owner-confirmed 2026-10-27). Exact format patterns and numbering details are deferred until the owner recovers the relevant information; do not invent a format.
- [x] Cheques and bank transfers/deposits: accept third-party bank cheques and deposits/transfers originating from other bank accounts as pending/unconfirmed until an authorized staff member verifies with the bank and explicitly confirms clearance. Do not treat pending items as cleared cash or finalized funds. Record who verified/confirmed clearance and when; retain an auditable status history. If an item fails or is returned, mark it failed/returned and retain the full history; an authorized staff member must review and correct any affected financial records rather than deleting the item or silently erasing its effects. Clearance authority: supervisor approval is required, and an administrator can explicitly configure which staff members are authorized to perform bank verification/clearance confirmation. The configured staff member records the verification; supervisor authorization remains required before clearance is finalized. If the same person can hold both permissions, separation-of-duties enforcement needs a further decision.
- [x] Approval policy design: support administrator-configurable approval thresholds by transaction type (including large cash withdrawals, deposits, and loan disbursements), with designated approval roles. Exact threshold amounts and role assignments remain to be configured from the cooperative's policy; do not invent amounts. Preserve the already-confirmed 25,000 HTG co-holder threshold, primary-holder contact, and supervisor approval requirement. Owner confirmed this configurable design on 2026-10-27; exact limits are deferred until existing procedures are recovered.
- [ ] Call list: confirm assignment behavior, contact outcomes, promise-to-pay follow-up, escalation timing, and how an expired promise interacts with the stated daily late penalty.
- [ ] Payroll: confirm calculation rules, deductions, pay frequency, which employees have member accounts, and permissions.
- [ ] Reversals: confirm which transaction types can be reversed, required reasons, and whether a second approver is needed; the specification requires supervisor/admin authorization but does not define the complete workflow.

## Technical review
- [x] High-level SQL review completed in `docs/SCHEMA_REVIEW.md`; resolve its findings before adopting or applying the draft.
- [ ] Reconcile the schema footer's enum count with the 16 enum declarations and clarify the member/account identifier model.
- [ ] Confirm audit log immutability is enforced beyond application convention (database permissions/triggers as appropriate).
- [ ] Review money precision, rounding policy, and all balance constraints.
- [ ] Review idempotency and concurrency protections for deposits, withdrawals, repayments, scheduled jobs, and interest batches.
- [ ] Confirm backup encryption, retention, storage location, and restore test procedure.
- [ ] Decide whether financial records may ever be deleted; align foreign-key delete actions and reversal workflows with the traceability requirement.

## Confirmed from supplied specification (do not silently change)
- [x] French is the default display language; source code is in English.
- [x] Intended deployment is a local network with one central server and roughly 2–5 simultaneous browser users.
- [x] Loan interest is flat at 3% monthly on original principal, with a 12-month term.
- [x] Stated monthly loan installment formula: principal / 12 + principal * 3%.
- [x] Five-day grace period after due date; fixed late penalty of 50 HTG per overdue day from day 6. The daily penalty continues until the overdue installment's interest and principal are fully paid, even if accumulated penalties have already been cleared.
- [x] Savings interest is 0.3% monthly, with supervisor approval before crediting (owner-confirmed 2026-10-27; supersedes the 0.003% rate written in the original specification).
- [x] Savings-interest eligibility uses the month-end balance only: the account must have at least 25,000 HTG (or configured value) at month-end. This owner-confirmed rule supersedes the original specification's requirement to maintain the minimum throughout the month. The account must be active and unfrozen at the month-end eligibility cutoff; a temporary freeze earlier in the month does not disqualify it if unfrozen at the cutoff. Members late on loans remain eligible unless their account is frozen at that cutoff.
- [x] Eligible savings-interest accounts are listed five days before the monthly posting date; the monthly posting date is configurable by an administrator (owner-confirmed 2026-10-27).
- [x] Co-holder transaction threshold is 25,000 HTG, with primary-holder contact and supervisor approval above the limit.
- [x] No employee may process their own financial transaction.
- [x] Account freezing is a supervisor-only action and must be audited.
- [x] Posted financial history must remain traceable; reversals are supervisor-controlled and audited.
