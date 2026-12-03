# KAPOTAB Project Plan (Draft)

This plan is a working guide derived from the supplied KAPOTAB specification. It is not permission to implement every phase immediately.

## Milestone 0 — Requirements and schema review (first)
- Read the functional/technical specification, discussion transcript, and existing repository guidance.
- Review the draft SQL schema for table/type consistency, relationships, financial constraints, indexes, audit safety, and policy assumptions.
- Separate requirements stated in source documents from questions and technical recommendations.
- Acceptance: project plan, open-items register, and schema review are written; SQL and database are untouched; no application behavior is implemented.
- Checks: compare the schema declarations and relationships with the source documents; use read-only repository checks only. Do not execute SQL against a database.

## Milestone 1 — Safe repository foundation
- Agree on backend/frontend folder layout and local development workflow.
- Add Python dependency/configuration files and React/Vite package files only after approval.
- Add `.gitignore`, `.env.example`, formatting/lint/test setup, and a concise developer README update without replacing existing content.
- Acceptance: fresh setup instructions work; no secrets tracked; baseline checks pass; no banking behavior is included in the scaffold.
- Test expectations: Python and frontend toolchain versions are recorded; backend health check and frontend production build pass; configuration rejects missing or unsafe required settings.

## Milestone 2 — Backend foundation and authentication
- FastAPI app health endpoint, settings validation, database connection configuration, SQLAlchemy/Alembic setup.
- Password hashing, expiring JWT, role model and backend authorization.
- Acceptance: automated tests for login, invalid credentials, token expiry behavior, and role restrictions; no default production credentials.

## Milestone 3 — Members and savings accounts
- Member profiles, identity documents metadata, accounts, co-holders, account freezes/limits.
- Acceptance: validation tests and authorization tests; fake test data only.

## Milestone 4 — Deposits, withdrawals, and ledger
- Transaction-safe financial writes, balance snapshots, reversals/voids, approval gates, audit events.
- Acceptance: balance invariants, duplicate request handling, concurrency tests where feasible, and immutable posted history.

## Milestone 5 — Loans and repayments
- Loan origination, 12-payment schedule, payments, delinquency and penalty calculations.
- Acceptance: calculation tests including rounding, day-5/day-6 boundary, partial payments (only after rule confirmed).

## Milestone 6 — Operations and automation
- Vault reconciliation, call list, savings-interest batch generation and supervisor approval, scheduled jobs.
- Acceptance: idempotent jobs, audit records, retries/failure reporting, and approval tests.

## Milestone 7 — Frontend by role
- French-first login, navigation, cashier workflow first, then supervisor/admin/agent experiences.
- Acceptance: role-aware UX plus backend-enforced permissions, form validation, error states, responsive layout.

## Milestone 8 — Reports, passbook, payroll
- Reports, PDF exports/printing, member statements, passbook/booklet workflow, payroll if requirements are confirmed.
- Acceptance: totals reconcile to ledger; generated PDFs tested; access restrictions tested.

## Milestone 9 — Security, backup, LAN deployment and training
- Audit review, automated backups and restore test, local-network deployment hardening, monitoring and recovery procedures.
- Acceptance: documented restore drill, no internet exposure by default, and user acceptance testing with fake/test data before parallel operation.

## Delivery rule
Complete and review one milestone before starting the next. Never use real customer data until the system has passed an agreed test plan and the human owner has approved the deployment.

## Next approval point
After review of Milestone 0, request approval before creating a minimal scaffold: FastAPI app/configuration and test layout, React/Vite entry point, `.gitignore`, `.env.example`, and setup notes. Confirm installed Python, Node.js, and PostgreSQL versions first. Do not include financial modules, migrations, database creation, or dependency installation until approved.
