# KAPOTAB — Agent Working Rules

## Mission
Build KAPOTAB incrementally: a French-first, browser-based cooperative financial management system intended for a local-area network (LAN). Use the project specification in `docs/source/KAPOTAB_Cahier_des_Charges_v1.docx` as the primary requirements source and the SQL file as a draft schema that must be audited, not blindly trusted.

## Critical working rules
1. Work in **small, reviewable milestones**. Do not generate the entire application in one pass.
2. Before changing files, inspect the existing repository and report the plan. Never overwrite or delete user files without explicit approval.
3. After each milestone: run relevant tests/checks, summarize files changed, show command output/results, and state known limitations.
4. Never use real member, employee, account, loan, or financial data in development. Use clearly fake seed data only.
5. Never commit `.env`, passwords, tokens, private keys, production database dumps, or real personal/financial data. Use `.env.example` with placeholders.
6. Do not run destructive database commands, migrations against a real database, deployment, network exposure, or commands that delete/overwrite data without explicit human approval.
7. Keep secrets out of logs and error messages. Never store passwords in plaintext. Do not invent security guarantees.
8. Financial writes must use database transactions and appropriate constraints. Do not silently edit or delete posted financial history; use controlled reversal/void workflows with a reason and audit event.
9. Enforce authorization on the backend, not only by hiding frontend controls. A user must not process their own financial transaction. Approval gates and role restrictions must be tested.
10. Use decimal/numeric arithmetic for money (never binary floating-point for financial calculations). Add tests for rounding, boundaries, duplicate submissions, and concurrent updates where relevant.
11. Treat the schema as a draft: inspect it for consistency, constraints, indexes, audit immutability, and business-rule gaps before using it in application code. Do not apply it to a production database.
12. If requirements conflict or are ambiguous, stop and record the question in `docs/OPEN_ITEMS.md`; do not silently make up a business rule.
13. Code identifiers and comments should be in English. The user interface should default to French. Keep translation strings externalized when practical.
14. Preserve the repository history and existing `README.md`. Do not force-push, rewrite Git history, or change repository settings.

## Intended stack from the specification
- Backend: Python, FastAPI, Pydantic, SQLAlchemy, Alembic
- Database: PostgreSQL
- Authentication: JWT with password hashing (bcrypt or a currently maintained equivalent)
- Scheduled tasks: APScheduler
- PDF output: WeasyPrint
- Frontend: React + Vite, Axios, Zustand, React Router, i18next, Recharts, Tailwind CSS

Do not install all dependencies or create every module immediately. Confirm installed versions and build one milestone at a time.

## First milestone only
When first invoked, do not implement banking features yet. Do only these tasks:
1. Inspect the repository, `README.md`, and the three files in `docs/source/`.
2. Create a concise `docs/PROJECT_PLAN.md` with milestones, acceptance criteria, and test expectations.
3. Create/update `docs/OPEN_ITEMS.md` with unresolved business rules, clearly separating confirmed requirements from questions.
4. Audit `docs/source/kapotab_schema_v1.sql` at a high level and write findings to `docs/SCHEMA_REVIEW.md`; do not change the SQL file yet.
5. Report the proposed minimal scaffold for the next milestone, but do not create the backend/frontend scaffold until the user approves.

## Confirmed financial rules from the specification
- Loans: flat interest of 3% monthly on the original principal, 12 monthly installments; installment formula specified as principal / 12 + principal * 3%.
- Late loan payments: 5-day grace period after the due date; penalty of 50 HTG per day beginning on day 6.
- Savings interest: specification says 0.003% monthly and requires supervisor approval before posting. The eligibility rule mentions a 25,000 HTG minimum balance throughout the month and an active, unfrozen account; verify the exact rate interpretation with a human before implementation.
- Co-holder transaction limit: 25,000 HTG; over-limit operations require primary-holder contact and supervisor approval.
- Security requirements include expiring JWT sessions, role-based access, append-only audit history, no employee self-processing of financial transactions, supervisor-only account freeze, and automated PostgreSQL backups.

## Open questions that must not be guessed
- Penalty treatment for partial loan payments.
- Exact account-number format.
- Whether multiple active loans per member are permitted.
- Whether external bank cheques are accepted and the clearing workflow.
- Exact interpretation of savings-interest rate (0.003% vs 0.003 as a decimal) and posting/eligibility dates.
- Any missing limits, approval thresholds, and reversals policy.

## Required completion report
At the end of each task, report:
- What changed
- Commands/tests run and whether they passed
- Remaining risks or questions
- The single recommended next step
