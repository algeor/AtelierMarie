# AtelierMarie Technical Documentation

Start here for current navigation. The [complete file map](FILE_MAP.md) lists every shared document and reference configuration.

## Start with your task

| Task | Read |
|---|---|
| Set up local development | [Getting started](guides/GETTING_STARTED.md) or the [short setup guide](01-local-dev-and-tests.md) |
| Learn development workflows | [Developer workflows](guides/DEVELOPER_WORKFLOWS.md) and [detailed onboarding](guides/ONBOARDING.md) |
| Understand the system | [Project map](00-project-map.md), [system design](architecture/SYSTEM_DESIGN.md), and [detailed architecture](architecture/ARCHITECTURE.md) |
| Find API endpoints | [API reference](api/API.md) and [authentication](api/AUTHENTICATION.md) |
| Inspect the data model | [Database schema](database/DATABASE_SCHEMA.md) and [schema guide](architecture/04-database-schema-guide.md) |
| Write backend code | [Backend patterns](02-backend-patterns.md) and [implementation guides](backend/) |
| Write frontend code | [Frontend patterns](03-frontend-patterns.md) and [implementation guides](frontend/) |
| Test a change | [Test map](reference/test-map.md), [backend fixtures](backend/04-testing-fixtures.md), [frontend testing](frontend/04-testing-frontend.md), and [feature test plans](testing/test-plans/) |
| Deploy or operate the shop | [Deployment guides](deploy/README.md), [troubleshooting](operations/02-troubleshooting.md), and [release readiness](operations/03-release-readiness.md) |

## Where documentation belongs

| Folder | Contents |
|---|---|
| [guides/](guides/) | Setup, onboarding, and development workflows |
| [architecture/](architecture/) | System design, runtime, boundaries, and data flows |
| [api/](api/) | Endpoint and authentication references |
| [database/](database/) | Schema reference |
| [backend/](backend/) | Python implementation and testing patterns |
| [frontend/](frontend/) | Next.js implementation and testing patterns |
| [domains/](domains/) | Detailed mechanics for each business domain |
| [features/](features/) | Short feature summaries |
| [deploy/](deploy/) | Deployment guides and reference configuration |
| [operations/](operations/) | Operational runbooks, troubleshooting, and release checks |
| [testing/test-plans/](testing/test-plans/) | Feature verification scenarios |
| [research/](research/) | Investigations, proposals, and candidate assets |
| [notes/](notes/) | Design notes and historical documentation records |
| [reviews/](reviews/) | Review and verification reports |
| [reference/](reference/) | Source maps, test maps, glossary, and archive coverage |

Keep setup instructions in the guides and update the API or database reference when their contracts change. Add new shared documents to [FILE_MAP.md](FILE_MAP.md).

The previous documentation index and reorganization summaries are preserved under [notes/](notes/) as historical records. Their status and counts describe the earlier documentation pass.

Personal AI instructions, prompts, and OpenSpec plans are local-only; see the [repository README](../README.md#local-workspace-files) for their locations.
