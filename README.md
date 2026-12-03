# CAPOTAB

CAPOTAB is a French-first cooperative financial-management application.

The repository retains its historical name, `Capotab_Reworked`. The product name is CAPOTAB.

## Mandatory technology stack

- PHP 8.5+ and Laravel modular monolith
- PostgreSQL 18 as the authoritative database
- React + TypeScript + Vite
- Laravel Sanctum session cookies and CSRF protection
- Ubuntu Server, Nginx and PHP-FPM for production

The application must support staff username/password sign-in on an office LAN. Members do not have application login accounts.

## Development

The development environment is defined in [compose.yaml](compose.yaml). See [Docker development instructions](docs/DOCKER_DEVELOPMENT.md).

Do not use real cooperative, member, employee or financial data in development.

## Architecture rules

See [AGENTS.md](AGENTS.md) before making code changes. Express, FastAPI, Firebase, Supabase, MongoDB and JWT-based default authentication are not part of the approved application architecture.

## Project status

The repository currently contains an earlier React/Node prototype. The Laravel/PostgreSQL foundation is being established on the `architecture/laravel-foundation` branch. Existing prototype files are retained as reference until replacements are implemented and verified.
