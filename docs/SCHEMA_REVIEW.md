# KAPOTAB Draft Schema Review

**Status:** Review only; the schema is not approved for implementation or execution.

**Scope:** Static review of `docs/source/kapotab_schema_v1.sql` against `docs/source/KAPOTAB_Cahier_des_Charges_v1.docx`, `docs/source/KAPOTAB.txt`, and the repository's confirmed rules/open questions. No SQL was executed, no database was accessed, and no schema or application file was changed.

**Classification:** “Confirmed schema gap” means the stated constraint or relationship is absent or contradictory in this SQL file; application code could mitigate some gaps, but that is not proven here. “Conditional risk” means the SQL alone does not provide a guarantee and the full system may address it elsewhere. “Unresolved policy” means the source documents do not settle the rule; this review does not choose one.

Severity rates practical impact if the schema is adopted without a verified compensating control. No Critical severity is assigned: this is a schema-only review, and no SQL execution or running-system behavior was tested.

## Findings

### 1. Member number and savings-account identifier are conflated

- **Classification:** Confirmed requirement/schema mismatch; business decision.
- **Severity:** Medium.
- **Location:** `members.account_number`; `accounts.id`; `account_members`.
- **Evidence:** Requirements state that one member may hold multiple savings accounts and describe an automatically generated “account number.” The SQL stores one unique `account_number` on each member and gives savings accounts only a database `id`. The source also marks the account-number format as unconfirmed.
- **Practical risk:** Screens, statements, transactions, and imports may identify a member when they need to identify a specific account, or may incorrectly assume a one-to-one relationship.
- **Recommended resolution:** Decide whether this is a member/registration number, an account number for each savings account, or both. Model and uniquely constrain each identifier at its correct entity before using it in application workflows.
- **Business decision required:** Yes; format, ownership, and uniqueness scope are open in the requirements.

### 2. Account membership does not enforce a primary holder

- **Classification:** Confirmed schema gap against the singular “primary holder” workflow.
- **Severity:** High.
- **Location:** `account_members.role`, `uq_account_member`.
- **Evidence:** The unique constraint prevents the same member/account pair appearing twice, but permits multiple `primary` rows or no `primary` row for an account. `role` defaults to `primary`; no constraint ties a co-holder to an existing primary holder.
- **Practical risk:** The system may be unable to determine who must be contacted for an over-limit co-holder operation, or may treat multiple people as the primary holder.
- **Recommended resolution:** Enforce at most one primary membership with a database uniqueness rule and ensure account creation cannot commit without exactly one primary membership. Keep any application workflow consistent with that invariant.
- **Business decision required:** No for the singular primary-holder rule already stated; confirm only if KAPOTAB intends accounts without a primary holder or multiple primary holders.

### 3. Related foreign keys can point to different business entities

- **Classification:** Confirmed relational-integrity gap.
- **Severity:** High.
- **Location:** `loan_payments(loan_id, schedule_id)`; `penalties(loan_id, schedule_id, member_id)`; `call_list(loan_id, member_id)`; `livret(account_id, member_id, transaction_id, loan_payment_id)`; `interest_run_items(account_id, member_id)`; `payroll` and `employee_salary` account/member references.
- **Evidence:** These columns have individual foreign keys, but no composite relationship verifies that a schedule belongs to the supplied loan, a member belongs to the referenced loan/account, or a payroll account belongs to the named employee/member. For example, a valid `loan_id` and valid `schedule_id` from different loans satisfy the current individual FKs.
- **Practical risk:** Payments, penalties, printed statements, interest credits, or payroll can be associated with the wrong loan, member, or account while all individual foreign-key checks pass.
- **Recommended resolution:** Add composite keys/foreign keys or restructure references so each record derives its parent consistently. Add tests for deliberately mismatched parent identifiers.
- **Business decision required:** No for enforcing that linked records agree. Payroll eligibility still needs the separate decision in finding 15.

### 4. Balance changes have no schema-level atomicity or concurrency protocol

- **Classification:** Conditional risk / missing database guarantee.
- **Severity:** High.
- **Location:** `accounts.balance`; `transactions.amount`, `balance_after`; all balance-changing write paths.
- **Evidence:** The schema has a non-negative balance check and a transaction snapshot, but no stored procedure, ledger constraint, idempotency key, or other SQL-defined protocol that atomically verifies available funds, changes the balance, and records the matching transaction. No concurrency strategy is declared.
- **Practical risk:** If application writes use a read-then-update pattern without row locking or an equivalent conditional update, simultaneous withdrawals can use the same old balance, duplicate retries can post twice, and snapshots can disagree with the account balance. The check on `accounts.balance` only rejects a negative final value; it does not prove that the corresponding transaction was recorded exactly once.
- **Recommended resolution:** Before implementing writes, define one database transaction boundary for balance mutation plus ledger/audit records, concurrency control (such as a locked row or conditional update), and idempotent request/job keys. Test duplicate requests, simultaneous withdrawals, and rollback behavior against a disposable database after separate approval.
- **Business decision required:** No; the required invariants are technical. No application write path was reviewed, so this is not a claim that a runtime race has already been observed.

### 5. Loan disbursements and repayments are not linked to the transaction ledger

- **Classification:** Confirmed mismatch / missing cross-ledger references.
- **Severity:** High.
- **Location:** `transaction_type`; `transactions.account_id`; `loans`; `loan_payments`; `vault`; `livret`.
- **Evidence:** `transactions.type` includes `loan_disbursement` and `loan_repayment`, but neither `loans` nor `loan_payments` references a corresponding transaction. `loan_payments` has no transaction ID. Every transaction requires a savings `account_id`, while a loan disbursement/repayment is also represented as a loan/vault event. The specification requires recording loan disbursements and repayments and reconciling vault movements.
- **Practical risk:** The loan balance, member passbook, transaction history, and vault totals can diverge or fail to identify the single posting that represents a loan event.
- **Recommended resolution:** Define the accounting/event model for loan disbursement and repayment, then add enforceable references so one financial posting is traceable across the loan, transaction/ledger, and vault records without double-counting.
- **Business decision required:** Technical model is needed; confirm whether loan repayments/disbursements affect a savings account or are cash-only events if that is not already defined by KAPOTAB.

### 6. “Immutable transactions” are mutable void flags, not reversal entries

- **Classification:** Confirmed mismatch with traceability and controlled-reversal requirements.
- **Severity:** High.
- **Location:** `transactions.voided`, `voided_by`, `voided_at`, `void_reason`; transaction table comment.
- **Evidence:** The table comment says transactions are immutable, but the SQL defines no rule or trigger preventing `UPDATE`/`DELETE` on `transactions`. Setting `voided = TRUE` modifies the original row; there is no linked compensating transaction. No check requires `void_reason`, `voided_by`, and `voided_at` when voided, or keeps them absent otherwise.
- **Practical risk:** A posted transaction can be edited or deleted by a sufficiently privileged writer, and a void can erase the original operational state rather than preserve a traceable correction. Required evidence and audit linkage can be omitted.
- **Recommended resolution:** Preserve posted rows and represent correction as a separately identified, reasoned reversal linked to the original. Add state-transition and actor/reason requirements, and restrict updates/deletes through database privileges/triggers as appropriate.
- **Business decision required:** Yes for permitted transaction types, required reason, and whether a second approver is needed; the policy remains open.

### 7. Audit-log append-only protection is incomplete and silently suppresses writes

- **Classification:** Confirmed protection limitation; conditional privileged-access risk.
- **Severity:** High.
- **Location:** `audit_log`; `audit_log_no_update`; `audit_log_no_delete`.
- **Evidence:** Rewrite rules use `DO INSTEAD NOTHING` for updates/deletes, which silently turns these requests into no-ops rather than explicitly rejecting them. The file defines no separate database owner/application roles or `GRANT`/`REVOKE` policy. A database owner or sufficiently privileged role can alter/drop the rules. Inserts are not restricted to trusted audit-producing code. `target_table`/`target_id` are polymorphic and have no FK to the target record.
- **Practical risk:** Operators may believe a suppressed update succeeded; a privileged or misconfigured role can disable the protection or insert misleading audit events; target references can become orphaned.
- **Recommended resolution:** Use a non-login owner role, a least-privilege application role with only required insert/select privileges on the audit table, and a clear audit-write interface. Reject unauthorized mutation explicitly and define how polymorphic targets are retained/identified. Test grants with the actual roles before claiming append-only behavior.
- **Business decision required:** No for access-control design. Decide operationally which admins can administer the database and what audit-retention guarantees are required.

### 8. Role values do not enforce role permissions or self-processing restrictions

- **Classification:** Conditional risk / authorization not represented by this schema.
- **Severity:** High.
- **Location:** `users.role`; `transactions.processed_by`, `approved_by`; `loans.approved_by`, `disbursed_by`; `vault.closed_by`; payroll actor fields.
- **Evidence:** `user_role` identifies four roles, and actor columns are ordinary FKs. The SQL has no permission matrix, row-level policy, database role mapping, separation-of-duties constraint, or check that a transaction processor differs from the member/employee receiving the funds. The requirements explicitly prohibit employee self-processing and restrict audit, freeze, approval, and reversal operations by role.
- **Practical risk:** If any application path omits backend authorization, a cashier/agent could perform a forbidden action or process their own financial transaction. The schema cannot prevent direct database writes by a role with broad access.
- **Recommended resolution:** Enforce authorization in every backend service and test the role matrix; restrict the application database role to the API's necessary access. Add database-level controls for invariants that must hold even if a service path is faulty. Never rely only on frontend visibility.
- **Business decision required:** No for the role rules stated in the specification; database/application security architecture remains to be designed.

### 9. Co-holder threshold and approval are not tied to account ownership

- **Classification:** Confirmed requirement/schema gap.
- **Severity:** High.
- **Location:** `account_members.withdrawal_limit`; `system_settings.co_holder_withdrawal_limit`; `transactions.requires_approval`, `approval_status`, `approved_by`.
- **Evidence:** The requirement applies a 25,000 HTG per-operation threshold to co-holder transactions and requires primary-holder contact plus supervisor approval above it. The SQL describes a withdrawal limit only; no constraint or FK ties an initiating co-holder to the account, computes the threshold, requires contact, blocks posting pending approval, or requires an authorized approver. Approval columns may be inconsistent, including `requires_approval = TRUE` with null `approval_status`.
- **Practical risk:** A co-holder may transact over the threshold, an unrelated person may be recorded as initiator, or an operation may affect balances before approval.
- **Recommended resolution:** Enforce the initiating member's active account membership and role, use the configured per-operation limit, and define an explicit pending-to-approved/rejected state transition whose approval is checked before posting. Record primary-holder contact evidence and supervisor identity/time.
- **Business decision required:** The threshold and contact/approval rule are confirmed. Confirm whether the threshold applies to all co-holder transaction types as the functional text says, or only withdrawals as the SQL comment/settings name suggests.

### 10. Money types are exact, but rounding and aggregate invariants are undefined

- **Classification:** Confirmed control gap; rounding policy unresolved.
- **Severity:** Medium.
- **Location:** Monetary `NUMERIC(...,2)` columns; `loans.monthly_payment`, `total_payable`, `total_paid`; `loan_schedule.principal_due`, `interest_due`, `total_due`; `livret.debit`, `credit`, `running_balance`; vault/payroll totals.
- **Evidence:** The draft appropriately uses `NUMERIC`, not binary floating point, for money, and `NUMERIC(...,2)` stores HTG to cents. But it does not constrain `total_due = principal_due + interest_due`, `total_payable` to the 12 installments, aggregate paid totals, vault arithmetic, or the passbook balance. `chk_debit_or_credit` only requires one of debit/credit to be non-null; it allows zero or negative values. A principal divided by 12 may not yield an exact cent amount, and no rounding/residual allocation policy is specified.
- **Practical risk:** Independently editable totals can disagree; rounding can create a residual or systematic difference between scheduled and paid totals; passbook rows can contain negative or inconsistent debit/credit values.
- **Recommended resolution:** Document the monetary rounding mode and where residual cents are allocated; enforce non-negative amount/component checks and derive or reconcile totals from authoritative postings. Add boundary and reconciliation tests before financial code is implemented.
- **Business decision required:** Yes for accepted rounding and installment-residual policy. The technical choice of `NUMERIC` is sound and should be retained.

### 11. Loan schedule completeness, payment allocation, and totals are not enforced

- **Classification:** Confirmed schema gap plus unresolved policy.
- **Severity:** High.
- **Location:** `loans`; `loan_schedule`; `loan_payments`; `loan_schedule.adjusted_total_due`; `adjusted_interest_rate`.
- **Evidence:** The source specifies 12 monthly installments and a flat 3% monthly interest rate on original principal. SQL checks installment numbers are in 1–12 and unique per loan, but does not ensure 12 rows exist or reconcile schedule amounts with the loan formula. `loan_payments` can exceed the remaining due and has no constraint aggregating payments by schedule. The schema comment proposes interest escalation after partial payments, while the source explicitly leaves partial-payment treatment for KAPOTAB to confirm.
- **Practical risk:** Loans can have incomplete schedules or inconsistent totals, payments can be over/under-applied, and an unapproved escalation formula could silently change the agreed product.
- **Recommended resolution:** Keep the confirmed flat-rate formula; define and test schedule generation, cent residuals, payment allocation, and reconciliation. Remove or leave inactive any escalation/adjustment behavior until KAPOTAB decides it. Enforce row-level relationships with a composite FK and service-level aggregate checks in a transaction.
- **Business decision required:** Yes for partial-payment allocation/penalty treatment and whether any adjusted interest is allowed. No for the stated 12-month/3% base formula.

### 12. Penalty and call-list jobs are not safely idempotent

- **Classification:** Confirmed schema gap / conditional scheduled-job risk.
- **Severity:** High.
- **Location:** `penalties`; `loan_payments.days_late`; `call_list`; `system_settings` penalty/grace values.
- **Evidence:** Penalties have `calculated_at` but no unique key per loan installment and penalty date; call-list rows have no deduplication key per delinquent loan/period. A retried daily job can insert duplicates. The schema does not enforce the five-day grace period or the first 50 HTG charge on day 6, nor does it link penalty payments to penalty rows. The specification also says an expired payment promise triggers a penalty, which can overlap the daily overdue job.
- **Practical risk:** A job retry or promise-expiry path can charge a borrower more than once for the same day/event, or apply a penalty before the grace period ends.
- **Recommended resolution:** Define a unique daily penalty event key and call-list generation key, make each scheduled operation transactional/idempotent, and reconcile penalties to an installment and payment. Add tests for day 5/day 6 and duplicate/retry execution.
- **Business decision required:** Yes for how partial payments change or stop penalties and how missed promises interact with ordinary daily penalties. The five-day grace and 50 HTG/day from day 6 are confirmed.

### 13. Savings-interest eligibility history cannot be reliably established

- **Classification:** Confirmed data-model gap for the stated eligibility test.
- **Severity:** High.
- **Location:** `accounts.balance`, `status`, `frozen_amount`, `updated_at`, `closed_at`, `reopened_at`; `transactions`; `interest_runs` and `interest_run_items`.
- **Evidence:** Eligibility requires a minimum balance throughout the month and an active, unfrozen account. The schema stores current balance/status and a single closed/reopened timestamp, but not a balance/status event history sufficient to establish continuous eligibility. Transactions are not protected as immutable in this SQL. `frozen_amount` can represent a partial freeze while `status` independently says `active` or `frozen`, with no rule resolving eligibility for partial freezes.
- **Practical risk:** The monthly batch may include or exclude accounts incorrectly, and a reviewer may not be able to reproduce why an account qualified from retained records.
- **Recommended resolution:** Preserve a reliable immutable balance/status event source or monthly eligibility evidence and store the exact rule inputs with each run. Define the relationship between partial freezes and “compte gelé” eligibility before implementation.
- **Business decision required:** Yes for cutoff/measurement timing and whether any partial freeze disqualifies an account. The minimum-balance-throughout-month requirement is confirmed.

### 14. Savings-interest configuration conflicts with the specification and run uniqueness

- **Classification:** Confirmed default mismatch; technical uniqueness gap; business decision.
- **Severity:** Medium.
- **Location:** `system_settings.interest_posting_day`; `interest_runs.run_date`, `uq_interest_run_date`; `accounts.savings_interest_rate`; `interest_run_items.interest_rate`.
- **Evidence:** The specification leaves the posting day configurable, while the SQL inserts day 28 without source support. It also says one run per month, but uniqueness is on the exact `run_date`, so two dates within the same month can each have a run. The literal `0.003%` rate is stored as `0.000030`, a mathematically matching multiplier, but the open-items file requires KAPOTAB confirmation. The rate is stored both globally and per account with no stated precedence or effective-date rule.
- **Practical risk:** A scheduled rerun on a different date can create a second batch in one month; a hard-coded day or inconsistent account/global rate can produce unauthorized credits.
- **Recommended resolution:** Do not adopt day 28 as policy. Represent the accounting period explicitly and enforce one run per period. Define which rate is authoritative and snapshot it for each approved batch.
- **Business decision required:** Yes for posting day, precise rate interpretation, and per-account versus global rate policy. Monthly run uniqueness is a technical requirement from the stated workflow.

### 15. Payroll recipient/account relationships conflict with optional employee membership

- **Classification:** Confirmed schema/source inconsistency; business decision.
- **Severity:** Medium.
- **Location:** `users.member_id`; `payroll.member_id`, `payroll.account_id`; `employee_salary.account_id`; `payroll_history.member_id`.
- **Evidence:** The requirements say employee-to-member linkage on `users` is optional and payroll credits the employee's member account. Payroll rows nevertheless require a member and account, and no constraint verifies that the account belongs to that member or that the member is `users.member_id`.
- **Practical risk:** Payroll can fail for a staff member without a member account or be credited to a different member's account while satisfying individual FKs.
- **Recommended resolution:** Confirm payroll eligibility and then make recipient/account linkage explicit and consistent across user, member, account membership, payroll, and history rows.
- **Business decision required:** Yes; whether every paid employee must be a KAPOTAB member/account holder is unresolved.

### 16. Vault totals are mutable snapshots with an unresolved salary-flow mismatch

- **Classification:** Confirmed integrity gap; possible requirements mismatch.
- **Severity:** Medium.
- **Location:** `vault` totals, `expected_closing_balance`, `discrepancy`, and close fields; `transactions`; `payroll`.
- **Evidence:** Vault totals and calculated fields are ordinary writable columns with no formula check or transaction-level linkage. The specification defines expected closing as opening + deposits - withdrawals - loan disbursements + loan repayments. The schema additionally stores `total_salary_credits`, but its expected-closing comment/formula omits that field; there is no corresponding daily interest-credit total either. Source says payroll credits an employee account, but does not clarify whether that is a physical vault movement.
- **Practical risk:** A vault close may not reconcile to underlying postings, and salary/cash treatment may be included or omitted inconsistently.
- **Recommended resolution:** Derive daily totals from the canonical posting ledger inside the closing workflow and store a verified snapshot; document which posting types affect physical cash and ensure the formula reflects that decision.
- **Business decision required:** Yes for whether payroll/other account credits move physical cash. The listed vault formula itself is stated in the specification.

### 17. Cascades and lifecycle fields can remove or obscure operational history

- **Classification:** Confirmed deletion paths; retention policy risk.
- **Severity:** Medium.
- **Location:** `account_members` and `member_limits` (`ON DELETE CASCADE`); `loan_schedule` (`ON DELETE CASCADE`); `interest_run_items` (`ON DELETE CASCADE`); lifecycle/status fields across members, accounts, loans, and booklets.
- **Evidence:** Deleting a member cascades to account membership and member limits; deleting an unreferenced loan schedule through its loan can remove schedule rows; deleting an interest run cascades to its items. The requirements require posted financial history to remain traceable and identify reversible/closed records, not silent removal. Some other FKs default to restrictive behavior, so deletion behavior is inconsistent.
- **Practical risk:** Historical ownership/limit or batch context can disappear, leaving transactions or audit targets harder to interpret. Depending on existing child references, some parent deletions will instead fail; the resulting lifecycle behavior is not consistently defined.
- **Recommended resolution:** Define soft-close/retention rules for members, accounts, loans, batches, and employee records. Remove cascades from records that are part of financial evidence; use controlled correction workflows and audit events. Retain intentional cascades only for disposable, unposted child data.
- **Business decision required:** Yes for retention periods and whether any pre-posting batch data may be deleted. Posted history must remain traceable per confirmed requirements.

### 18. Additional validation and uniqueness rules are incomplete

- **Classification:** Confirmed schema gaps; some behavior may be application-enforced.
- **Severity:** Medium.
- **Location:** `member_limits`; `employee_salary`; `payroll`; `livret`; `livret_booklets`; `interest_runs`; `transactions`.
- **Evidence:** `member_limits` permits overlapping validity windows for the same member/key and does not FK `limit_key` to a defined setting. Salary rows have no exclusion/uniqueness rule preventing overlapping effective periods. `livret` does not constrain debit/credit magnitudes or non-negative running balance. `livret_booklets` bounds `lines_used` above but not below and does not ensure one active booklet per account. Several state/time combinations (approved/posted/paid versus actor/timestamp/transaction fields) are unconstrained.
- **Practical risk:** Multiple active settings/salary rows can make selection ambiguous; malformed ledger/booklet rows and incomplete lifecycle records can pass database checks.
- **Recommended resolution:** Add non-negative and date-window checks, define active-row uniqueness/exclusion rules, and add state-transition consistency checks where they reflect confirmed workflow. Validate `limit_key` against typed/configured keys.
- **Business decision required:** No for data-consistency rules; confirm whether multiple concurrently active booklets or overlapping salary/limit periods are ever intended.

### 19. Indexes include duplicates and omit several FK lookup indexes

- **Classification:** Confirmed design inefficiency / performance review item.
- **Severity:** Low.
- **Location:** Index section; unique constraints on `members`, `vault`, and several relationship tables; other FK columns.
- **Evidence:** `UNIQUE` constraints already create indexes for `members.account_number`, `nif`, `cin`, and `vault.date`, while explicit indexes are also declared for those same columns. PostgreSQL does not automatically index every referencing FK; examples without an explicit index include `loan_payments.schedule_id`, several actor columns, and `interest_run_items.account_id/member_id/transaction_id`.
- **Practical risk:** Duplicate indexes waste write/storage resources; missing indexes can slow FK checks and common history queries. With 2–5 users this is primarily a maintainability/scaling concern, not evidence of a current performance failure.
- **Recommended resolution:** Remove redundant indexes after query review and add indexes based on expected joins, delete checks, and report filters. Verify with representative query plans after a database is approved.
- **Business decision required:** No; query workload is a technical input.

### 20. Schema footer count is inconsistent

- **Classification:** Confirmed documentation defect.
- **Severity:** Low.
- **Location:** Final SQL comment; enum declarations.
- **Evidence:** Static count finds 21 `CREATE TABLE` declarations and 16 `CREATE TYPE ... AS ENUM` declarations; the footer says “21 tables | 14 ENUMs.”
- **Practical risk:** Reviewers may rely on an inaccurate schema inventory; this does not alone imply a database behavior defect.
- **Recommended resolution:** Correct the footer when the SQL is next revised and regenerate the count from the declarations.
- **Business decision required:** No.

## What is supported by the draft

- Money columns use PostgreSQL `NUMERIC`, generally with two fractional digits, rather than binary floating point.
- Account balance checks prevent negative `balance`, negative `frozen_amount`, and `frozen_amount > balance`.
- Several amounts have positive/non-negative checks; schedule numbers are bounded 1–12 and unique within a loan.
- The schema declares 21 tables and defines FKs for many direct relationships. The deferred `users.member_id` FK is added after `members` exists.
- The confirmed loan parameters, co-holder limit, grace period, daily penalty, minimum savings balance, and stated savings rate appear as defaults or settings. Their presence does not enforce the associated calculation or approval workflow.

## Unresolved business decisions

Do not infer rules from draft comments/defaults for: member versus savings-account number format; multiple concurrent loans; partial-payment allocation and penalty behavior; exact savings-rate interpretation and eligibility cutoff; posting date; partial-freeze eligibility; cheque acceptance/clearing; complete approval thresholds; call-list assignment/escalation; payroll eligibility/recipient; transaction reversal scope and second approval; and whether payroll credits affect physical vault cash. These are represented in `docs/OPEN_ITEMS.md` and should be resolved before implementing affected behavior.

## Review limits and recommended next step

This is a static source review only. No SQL parser, database, migration, test database, or runtime operation was used. Therefore SQL syntax/executability, actual PostgreSQL privileges, application transaction behavior, and query performance are not certified. Static counts are 21 table declarations and 16 enum declarations.

**Recommended next step:** Resolve the identifier and payment/reversal policies first, then prepare a revised schema proposal that addresses referential consistency, atomic/idempotent posting, immutable audit/ledger controls, and eligibility/history evidence. Submit that proposal for review before any migration, database creation, SQL execution, or application implementation.
