# CAPOTAB — Agent Working Rules

## Product identity and repository

- The official product name is **CAPOTAB**.
- Keep the existing repository name `Capotab_Reworked` and historical KAPOTAB paths unchanged.
- The application is a French-first cooperative financial-management system.
- Initial deployment: one cooperative and one active branch, on an office LAN. Multi-branch support may be added later; do not implement multi-tenancy now.

## Mandatory architecture

- Backend: PHP 8.5+ and Laravel 13+, structured as a modular monolith.
- Database: PostgreSQL 18. PostgreSQL is authoritative for all application data.
- Frontend: React, TypeScript and Vite.
- Authentication: Laravel Sanctum using stateful session cookies and CSRF protection.
- Staff sign in with username and password. Staff access must work on the office LAN without Google sign-in.
- Members do not receive application login accounts; staff manage member accounts.
- Production target: Ubuntu Server, Nginx, PHP-FPM and PostgreSQL. Keep PostgreSQL off the public internet.
- Python may be used for auxiliary scripts, tests or reports only. It must not become the application backend.

## Prohibited substitutions

Do not introduce Express, FastAPI, Firebase Authentication, Firebase database services, Supabase, MongoDB, JWT as the default session mechanism, or Google-specific application infrastructure. Do not change the authoritative database from PostgreSQL. Do not introduce paid cloud dependencies as a requirement.

## Financial integrity and security

1. Use database transactions for financial operations.
2. Use decimal-safe/fixed-point monetary handling. Never use binary floating-point for money.
3. Posted ledger entries and audit history are immutable. Correct errors with controlled, reasoned reversal entries; never edit balances directly.
4. Use double-entry accounting. Every posted journal must balance.
5. Protect concurrent financial writes with database constraints, row locks and appropriate isolation.
6. Make financial requests idempotent. Prevent duplicate posting on retries.
7. Enforce permissions on the backend. Hiding a button is not authorization.
8. Enforce separation of duties. A staff member must not approve or process their own restricted transaction.
9. Never store passwords in plaintext. Use Laravel's supported password hashing.
10. Never use real member, employee, account, loan or financial data in development. Use clearly fake fixtures only.
11. Never commit secrets, tokens, private keys, production data or database dumps.
12. Do not run destructive database commands, production migrations, deployments or network exposure changes without explicit human approval.

## Confirmed business rules

- A member may hold multiple savings accounts in HTG and/or USD.
- Accounts may be individual or joint.
- Joint-account withdrawals and transfers require authorization from both holders. Deposits do not require both holders.
- Account identifiers combine the member number with that member's per-savings-account number.
- Loan repayment allocation order: penalties, then interest, then principal.
- A member may have multiple active loans only with supervisor approval.
- Savings interest is 0.3% per month. Eligibility is assessed at month-end: the account must be active and unfrozen at the cutoff. A temporary freeze does not disqualify an account if it is unfrozen by the cutoff.
- Deposits drawn on another bank require staff confirmation of clearance before posting.
- Employee identities are separate from member identities. Employees may also hold payroll accounts.

If a rule conflicts with an older source document, do not silently choose. Record the conflict and request human confirmation. The user's latest explicit decision takes precedence over an older draft.

## Working method

1. Work in small, reviewable milestones. Do not generate the whole application in one pass.
2. Inspect existing files before editing. Preserve useful prototype code and documentation unless the user approves removal.
3. Never overwrite or delete user work without approval.
4. After each milestone, run relevant tests/checks and report exact results.
5. Keep code identifiers and comments in English. The user interface defaults to French.
6. Record unresolved requirements in `docs/OPEN_ITEMS.md`. Do not invent business rules.
7. Do not claim a test, build, migration or deployment succeeded unless it was actually run and its result inspected.

## First implementation priorities

1. Reproducible PHP 8.5 + Composer and PostgreSQL 18 development environment.
2. Laravel application bootstrap and PostgreSQL connection.
3. React/Vite integration with Laravel.
4. Sanctum session authentication and staff authorization.
5. Automated tests and CI.
6. Only then implement cooperative and financial modules.

## Completion report

At the end of each task, report:
- Files changed.
- Commands and tests run, with results.
- Known limitations or unresolved questions.
- One recommended next step.
