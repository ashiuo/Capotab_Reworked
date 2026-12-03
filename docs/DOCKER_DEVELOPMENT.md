# CAPOTAB development environment

This repository uses Docker Compose for development. The target stack is:

- PHP 8.5 CLI with Composer and Laravel
- PostgreSQL 18
- React 19, TypeScript and Vite 7 on Node.js 24
- Laravel Sanctum session authentication (to be integrated in a later milestone)

## Start the development environment

From the repository root:

```bash
docker compose up --build
```

To start the optional frontend separately, use:

```bash
docker compose --profile frontend up --build frontend
```

The frontend is a legacy prototype and still uses Firebase authentication. Do not treat it as integrated with Laravel until the Sanctum migration is complete.

The first start creates the Laravel application in `backend/` if it does not exist. Composer downloads the Laravel dependencies. PostgreSQL initializes its development database. The frontend service is optional and is not started by the default command.

Open the forwarded Codespaces ports:

- Laravel: port 8000
- Frontend: port 3000 (only when the frontend profile is started)

PostgreSQL is reachable only by services on the internal Compose network. Do not publish its port.

## Database configuration

The Compose defaults are for development only:

- Database: `capotab_dev`
- User: `capotab`
- Password: `capotab_dev_only`

Override them with environment variables or a root `.env` file. Never reuse these credentials outside an isolated development environment. Do not expose PostgreSQL to the public internet.

PostgreSQL data is stored in the named Docker volume `postgres_data`. Do not run `docker compose down -v` unless you intentionally want to delete that development database volume.

## Useful commands

```bash
docker compose ps
docker compose logs -f app
docker compose exec app php artisan --version
docker compose exec app php artisan migrate
docker compose exec db psql -U capotab -d capotab_dev
```

Stop services with `docker compose down`. This preserves the database volume.

## Important boundaries

- This is a development environment, not production deployment.
- Do not put real member, employee, or financial data in this database.
- PostgreSQL is the authoritative application database.
- Laravel is the only application backend. Do not add Express, FastAPI, Firebase, Supabase, MongoDB, or JWT-based default authentication.
- Production deployment remains Ubuntu Server with Nginx, PHP-FPM, and PostgreSQL. The development PHP CLI server is not a production server.
