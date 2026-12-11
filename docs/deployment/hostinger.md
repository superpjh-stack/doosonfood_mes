# Hostinger VPS deployment

Target: VPS 1934103, separate Compose project `doosonfood-mes` under `/docker/doosonfood-mes`.

The root `docker-compose.yml` runs PostgreSQL 17, FastAPI and Next.js standalone. Database and API have no host ports. Web port 8043 binds to loopback only; the existing Caddy HTTPS gateway proxies a dedicated hostname to `doosonfood-mes-web:3000` on its external gateway network. Other applications are not restarted.

## First deployment

1. Clone this repository on the VPS. Create `.env` from `.env.example` with a unique URL-safe database password, exact HTTPS origin, gateway network and source revision.
2. Place the initial administrator password in `.secrets/admin_password`, owned by uid 10001 and mode 0400. Keep the parent directory root-owned 0700. Never commit credentials.
3. Run `docker compose config --quiet`, `docker compose build`, then `docker compose up -d --wait --wait-timeout 180`.
4. API startup applies migrations and provisions the first administrator only if absent. It creates site DS-001 without demo or test transactions. Restarting does not replace passwords or reset records.
5. Add the dedicated hostname to the existing HTTPS gateway with `reverse_proxy doosonfood-mes-web:3000`. Back up its configuration, validate it and reload without restarting the gateway. Use the existing port 443 TLS-ALPN challenge to obtain a public certificate.
6. Verify HTTPS, secure HttpOnly session cookie, authenticated business endpoints and CSRF/Origin rejection. Do not run synthetic write E2E tests on the production database.

## Update and rollback

Before migrations, write a restricted backup: `umask 077; mkdir -p backups; docker compose exec -T db pg_dump -U dooson -Fc dooson > backups/dooson-$(date +%Y%m%d-%H%M%S).dump`.

Update with `git pull --ff-only`, update MES_VERSION in `.env`, build, then `docker compose up -d --wait`. Retain previous image tags. For an application-only rollback, select the prior image tags and start without rebuilding. Do not downgrade the schema or remove database volumes automatically. Restore a database backup only through an explicitly planned recovery operation.

`docker compose ps`, `docker compose logs --tail 100 api web`, and the Hostinger Docker Manager show this project's status. `.env`, `.secrets/` and `backups/` are ignored by Git. The local development configuration remains `infra/compose.yml`.
