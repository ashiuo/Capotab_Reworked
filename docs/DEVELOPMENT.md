# Development Setup

This document covers the approved application scaffold only. It does not configure a database or enable financial workflows.

## Structure

```text
backend/
  app/
    main.py              FastAPI application and health endpoint
  tests/
    test_health.py       Backend startup/health check
  requirements.txt       Backend runtime dependencies
  requirements-dev.txt   Backend test dependencies
frontend/
  src/
    App.jsx              French-first starter screen
    main.jsx             React entry point
    styles.css           Starter layout and styles
  index.html             Vite document shell
  package.json           Frontend scripts and dependencies
  vite.config.js         React support in Vite
docs/
  DEVELOPMENT.md        This setup guide
```

## Dependencies

Backend dependencies are installed through the Python requirements files:

- FastAPI: HTTP application and `/health` endpoint.
- Uvicorn: local ASGI development server.
- HTTPX: transport used by FastAPI's test client.
- pytest: backend test runner.

Frontend dependencies are declared in `frontend/package.json` and locked by `frontend/package-lock.json`:

- React and React DOM: frontend rendering.
- Vite: development server and production build.
- `@vitejs/plugin-react`: React integration for Vite.

No database, ORM, authentication, UI component, or financial-calculation packages are included.

## Prerequisites

The scaffold was prepared with Python 3.14.5, Node.js 24.22.1, and npm 12.2.1. PostgreSQL client/server tools were not detected and are not required for this scaffold.

## Install and run

From the repository root in PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend/requirements-dev.txt
python -m pytest backend/tests
python -m uvicorn backend.app.main:app --reload
```

In a second terminal:

```powershell
Set-Location frontend
npm ci
npm run dev
```

The API health check is available at `http://127.0.0.1:8000/health`. The Vite development server prints its local URL when started.

## Build checks

From the repository root:

```powershell
python -m pytest backend/tests
Set-Location frontend
npm ci
npm run build
```

The backend check starts the FastAPI application through its test client and asserts the health response. The frontend build verifies that Vite can compile the React entry point. Neither check connects to a database.

## Configuration and scope

`.env.example` is intentionally comment-only: the scaffold requires no credentials or secrets. Do not add real credentials to the repository. `.env` files and local build artifacts are ignored by Git.

The frontend is a static starter screen and does not call the backend yet. No account data, database connection, migrations, authentication, transactions, approvals, balances, loans, interest, or penalties are implemented.