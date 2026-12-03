# Paste this into Continue / your Ollama coding agent

You are working in the KAPOTAB repository. Read `AGENTS.md` first and follow it exactly. This is a financial application, so safety, correctness, and reviewability are more important than speed.

For this first task only:
1. Inspect the existing repository without deleting or overwriting anything.
2. Read `docs/source/KAPOTAB_Cahier_des_Charges_v1.docx`, `docs/source/KAPOTAB.txt`, and `docs/source/kapotab_schema_v1.sql`.
3. Create `docs/PROJECT_PLAN.md`, `docs/OPEN_ITEMS.md`, and `docs/SCHEMA_REVIEW.md` if missing; if they already exist, review and update carefully. Do not replace the existing root README.
4. Audit the SQL schema at a high level: syntax risks, enum/table consistency, foreign keys, money handling, missing constraints/indexes, and whether audit immutability is actually enforced. Do not modify the SQL schema and do not connect to or create a database.
5. Distinguish facts found in source documents from your own recommendations. Record uncertainties instead of guessing.
6. Run only safe read-only checks that are available. Do not install dependencies, execute SQL, create the backend/frontend, deploy, delete files, or make network changes.
7. Finish with a concise report of findings, files changed, checks run, open questions, and the single next recommended step.

Do not proceed to any second task until the user reviews the report and approves.
