# Atelier Marie

Luxury handcrafted candle e-commerce platform.

## Prerequisites

- **Node.js** 18+ (tested with 24.x)
- **Python** 3.11+
- **npm** (comes with Node.js)
- **Docker with Compose** for the local Postgres commands, or an existing Postgres database

## Project Structure

```
├── app/              # Python backend (FastAPI)
├── frontend/         # Next.js frontend
├── alembic/          # Database migrations
├── data/             # Courier reference data
├── scripts/          # Development and operational commands
├── tests/            # Backend tests
├── technical_documentation/
│   └── deploy/       # Deployment guides and reference configuration
├── compose.yml       # Docker Compose stack (Postgres, migrations, backend, frontend)
└── Dockerfile.backend
```

### Local workspace files

AI tooling and feature plans stay on your machine: `.codex/`, `.agents/`,
`.claude/`, `AGENTS.md`, `CLAUDE.md`, and `openspec/` are ignored by Git and Docker.
Keep tool configuration in its standard discovery location. Store personal
prompts in `.codex/prompts/` and work notes in `.codex/notes/`. These files are
not included in a fresh clone. Shared documentation lives in
[`technical_documentation/`](technical_documentation/README.md).

`compose.override.yml` is a local, automatically loaded Compose override.
The shared deployment overlays are `compose.external-db.yml` and
`compose.secrets.yml`. Keep real environment files and `secrets/` local;
commit only the environment examples.

Runtime databases, accounting exports (`data/exports/`), analytics, temporary
video uploads, browser snapshots, and test reports are excluded from Git and
Docker. Courier reference JSON remains in the backend build. Product assets
remain tracked; backend `static/` stays outside the image, while bundled
frontend assets in `frontend/public/` remain in the frontend build.

## Quick Start

### Frontend (Next.js)

```bash
cd frontend
npm install
cp .env.local.example .env.local
npm run dev
```

The frontend runs at [http://localhost:3000](http://localhost:3000).

By default, `NEXT_PUBLIC_USE_MOCK_API=true` — the app uses mock data and **does not require the backend** to be running.

### Backend (FastAPI)

```bash
make setup-backend
cp .env.example .env
cp .env.docker.example .env.docker
make db-up
make db-migrate
make dev-backend
```

The API runs at [http://localhost:8000](http://localhost:8000).
The backend uses Postgres; the commands above start the local database and apply
its migrations. Configure `.env` and `.env.docker` before running them.

### With Docker (backend + frontend)

Run both services as containers with Docker Compose. Nginx stays on the host as the only public listener; runtime data lives in Docker volumes.

```bash
# 1. Create the env file and fill in real values
cp .env.docker.example .env.docker
chmod 600 .env.docker
#    Set at least: JWT_SECRET, ADMIN_API_KEY, FRONTEND_URL, CORS_ORIGINS,
#    NEXT_PUBLIC_API_URL, NEXT_PUBLIC_MEDIA_URL, NEXT_PUBLIC_SITE_URL
#    (generate secrets with: openssl rand -base64 48)

# 2. Build and start (detached)
docker compose --env-file .env.docker up -d --build

# 3. Verify
docker compose ps
curl http://127.0.0.1:8001/health   # backend
curl -I http://127.0.0.1:3000       # frontend

# Logs / update / stop
docker compose logs -f
docker compose --env-file .env.docker up -d --build   # pull + rebuild after `git pull`
docker compose down
```

The backend listens on `127.0.0.1:8001` and the frontend on `127.0.0.1:3000`. Frontend `NEXT_PUBLIC_*` values are baked in at build time, so re-run the build step after changing them.

See [`deploy/docker-deployment.md`](technical_documentation/deploy/docker-deployment.md) for the full VPS deployment guide (host Nginx config, persistent volumes, backups, and updates).

## Environment Variables

### Frontend (`frontend/.env.local`)

| Variable | Default | Description |
|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | Backend API base URL |
| `NEXT_PUBLIC_MEDIA_URL` | API URL, or relative `/static` in mock mode | Public origin for product media served from `/static/*` |
| `NEXT_PUBLIC_USE_MOCK_API` | `true` | Use mock data (no backend needed) |

### Backend

Configured via `app/config.py` (pydantic-settings). Copy `.env.example` if available.

## Development Commands

### Frontend

```bash
cd frontend
npm run dev        # Start dev server (port 3000)
npm run build      # Production build
npm run lint       # ESLint
```

### Backend

```bash
make dev-backend       # Dev server
make test-backend      # Run tests
make test-backend-cov  # Tests + coverage
make lint-backend      # Lint
make format           # Format Python
```

## Running Frontend Without Backend

The frontend is fully functional with mock data:

1. Ensure `NEXT_PUBLIC_USE_MOCK_API=true` in `frontend/.env.local`
2. Run `npm run dev` from the `frontend/` directory
3. Browse to http://localhost:3000

Mock data provides 4 sample products across categories (Floral, Woody, Fresh, Gourmand). Product media is served from bundled files in `frontend/public/static/products` unless `NEXT_PUBLIC_MEDIA_URL` is set.

## Connecting Frontend to Backend

1. Start the backend: `make dev-backend` (after database setup above)
2. Set `NEXT_PUBLIC_USE_MOCK_API=false` in `frontend/.env.local`
3. Restart the frontend dev server
4. The frontend now fetches from the real API at `NEXT_PUBLIC_API_URL`
5. Set `NEXT_PUBLIC_MEDIA_URL` when product media is served from a separate static host or CDN; otherwise `/static/*` media falls back to `NEXT_PUBLIC_API_URL`
