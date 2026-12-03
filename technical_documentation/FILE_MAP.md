# Documentation File Map

Complete inventory of shared documentation. Start with the [documentation home](README.md).

The domains folder contains detailed feature mechanics; features contains shorter summaries.

Research holds proposals and investigations; notes holds design notes and historical records.

## Overview

| File | Purpose |
|---|---|
| [00-project-map.md](00-project-map.md) | Project overview, stack, layers, repo shape, change starting points. |
| [01-local-dev-and-tests.md](01-local-dev-and-tests.md) | Setup, run commands, env basics, test commands. |
| [02-backend-patterns.md](02-backend-patterns.md) | Short backend rules for routes/services/models/DB/logging. |
| [03-frontend-patterns.md](03-frontend-patterns.md) | Short frontend rules for routing/API/types/contexts/components. |
| [README.md](README.md) | Start here. Fast routing to the right doc. |

## Api

| File | Purpose |
|---|---|
| [api/API.md](api/API.md) | API Reference — AtelierMarie |
| [api/AUTHENTICATION.md](api/AUTHENTICATION.md) | Authentication |

## Architecture

| File | Purpose |
|---|---|
| [architecture/01-runtime-startup.md](architecture/01-runtime-startup.md) | How FastAPI app startup, middleware, routers, lifespan, and static files work. |
| [architecture/02-layer-boundaries.md](architecture/02-layer-boundaries.md) | Layer 1 vs Layer 2 boundaries and dependency direction. |
| [architecture/03-request-and-data-flow.md](architecture/03-request-and-data-flow.md) | Main request/data flows: products, cart, checkout, payment, shipping, email, analytics. |
| [architecture/04-database-schema-guide.md](architecture/04-database-schema-guide.md) | Human map of table groups and schema rules. |
| [architecture/05-background-workers.md](architecture/05-background-workers.md) | Cleanup, email outbox, and video transcode loops. |
| [architecture/ARCHITECTURE.md](architecture/ARCHITECTURE.md) | Atelier Marie — System Architecture |
| [architecture/SYSTEM_DESIGN.md](architecture/SYSTEM_DESIGN.md) | System Design — AtelierMarie |

## Backend

| File | Purpose |
|---|---|
| [backend/01-routes-services-models.md](backend/01-routes-services-models.md) | Backend layering and examples for checkout/product listing. |
| [backend/02-config-and-environment.md](backend/02-config-and-environment.md) | Settings, env vars, production guards, session skip paths. |
| [backend/03-errors-validation-logging.md](backend/03-errors-validation-logging.md) | Error envelope, validation layers, service errors, logging rules. |
| [backend/04-testing-fixtures.md](backend/04-testing-fixtures.md) | Pytest fixtures, fake session middleware, helper use, test selection. |

## Database

| File | Purpose |
|---|---|
| [database/DATABASE_SCHEMA.md](database/DATABASE_SCHEMA.md) | Database Schema - AtelierMarie |

## Deploy

| File | Purpose |
|---|---|
| [deploy/README.md](deploy/README.md) | Atelier Marie — Deployment |
| [deploy/analytics-production-readiness.md](deploy/analytics-production-readiness.md) | Analytics Production Readiness |
| [deploy/cookie-inventory-cron.example](deploy/cookie-inventory-cron.example) | Deployment reference configuration. |
| [deploy/docker-deployment.md](deploy/docker-deployment.md) | Docker Deployment |
| [deploy/econt-integration.md](deploy/econt-integration.md) | Econt Integration Operations |
| [deploy/free-deployment-plan.md](deploy/free-deployment-plan.md) | Free Deployment Plan |
| [deploy/nginx-ratelimit.conf](deploy/nginx-ratelimit.conf) | Deployment reference configuration. |
| [deploy/vps-launch-and-stress-test-plan.md](deploy/vps-launch-and-stress-test-plan.md) | VPS Launch And Stress Test Plan |

## Domains

| File | Purpose |
|---|---|
| [domains/01-product-catalog.md](domains/01-product-catalog.md) | Product listing/detail/admin CRUD/search/bilingual fields. |
| [domains/02-product-media-pipeline.md](domains/02-product-media-pipeline.md) | Image gallery, crop/upload/derivatives, product video transcode. |
| [domains/03-taxonomy-promotions-pricing.md](domains/03-taxonomy-promotions-pricing.md) | Managed taxonomy, campaigns, banner, effective price. |
| [domains/04-cart-checkout-order-flow.md](domains/04-cart-checkout-order-flow.md) | Cart, atomic checkout, order snapshots, fulfillment state machine. |
| [domains/05-payments-stripe-bank-cod.md](domains/05-payments-stripe-bank-cod.md) | COD, card/Stripe, bank transfer, payment statuses, webhooks. |
| [domains/06-shipping-couriers.md](domains/06-shipping-couriers.md) | Delivery payloads, quotes, free shipping, Econt/Speedy, tracking. |
| [domains/07-auth-sessions-admin.md](domains/07-auth-sessions-admin.md) | Anonymous sessions, Google OAuth, JWT, admin access. |
| [domains/08-email-notifications.md](domains/08-email-notifications.md) | Durable email outbox, templates, events, providers, suppression. |
| [domains/09-content-faq-about-contact.md](domains/09-content-faq-about-contact.md) | FAQ, atelier/about story, contact form, banner. |
| [domains/10-legal-privacy-gdpr.md](domains/10-legal-privacy-gdpr.md) | Legal pages, product safety, privacy/cookies, GDPR direction. |
| [domains/11-analytics-consent.md](domains/11-analytics-consent.md) | Consent-gated analytics, event validation, JSONL/DuckDB, reports. |
| [domains/12-comments-reactions.md](domains/12-comments-reactions.md) | Product comments, reactions, moderation, rate limits. |
| [domains/13-product-media-editor-and-lightbox.md](domains/13-product-media-editor-and-lightbox.md) | Dedicated crop/rotate/zoom editor, EXIF, zoom image, and unified lightbox guide. |

## Features

| File | Purpose |
|---|---|
| [features/01-products-taxonomy-media.md](features/01-products-taxonomy-media.md) | Quick product/taxonomy/media guide. |
| [features/02-cart-checkout-orders-payments.md](features/02-cart-checkout-orders-payments.md) | Quick checkout/orders/payments guide. |
| [features/03-auth-sessions-admin.md](features/03-auth-sessions-admin.md) | Quick auth/session/admin guide. |
| [features/04-shipping-delivery-couriers.md](features/04-shipping-delivery-couriers.md) | Quick shipping/courier guide. |
| [features/05-content-contact-legal.md](features/05-content-contact-legal.md) | Quick content/legal/GDPR guide. |
| [features/06-email-webhooks.md](features/06-email-webhooks.md) | Quick email/webhook guide. |
| [features/07-analytics-and-ml-boundary.md](features/07-analytics-and-ml-boundary.md) | Quick analytics/ML boundary guide. |
| [features/08-performance-quality-security.md](features/08-performance-quality-security.md) | Quick quality/security guide. |

## Frontend

| File | Purpose |
|---|---|
| [frontend/01-routing-layout-i18n.md](frontend/01-routing-layout-i18n.md) | Locale routing, middleware, layout provider stack, translations. |
| [frontend/02-state-api-data.md](frontend/02-state-api-data.md) | API facade, real/mock clients, types, contexts, frontend errors. |
| [frontend/03-components-pages-admin.md](frontend/03-components-pages-admin.md) | Page/component map and UI rules. |
| [frontend/04-testing-frontend.md](frontend/04-testing-frontend.md) | Vitest setup, render helpers, what to test. |

## Guides

| File | Purpose |
|---|---|
| [guides/DEVELOPER_WORKFLOWS.md](guides/DEVELOPER_WORKFLOWS.md) | Developer Workflows |
| [guides/GETTING_STARTED.md](guides/GETTING_STARTED.md) | Getting Started — AtelierMarie |
| [guides/ONBOARDING.md](guides/ONBOARDING.md) | AtelierMarie Onboarding |

## Notes

| File | Purpose |
|---|---|
| [notes/admin-panel-redesign-notes.md](notes/admin-panel-redesign-notes.md) | Admin Panel Redesign Notes |
| [notes/atelier-marie-ui-notes.md](notes/atelier-marie-ui-notes.md) | Atelier Marie UI Notes |
| [notes/documentation-enhancements-2026-08-08.md](notes/documentation-enhancements-2026-08-08.md) | Documentation Updates — AtelierMarie |
| [notes/documentation-index-2026-08-08.md](notes/documentation-index-2026-08-08.md) | Technical Documentation Index |
| [notes/documentation-reorganization-2026-08-08.md](notes/documentation-reorganization-2026-08-08.md) | Documentation Reorganization Summary |

## Operations

| File | Purpose |
|---|---|
| [operations/01-change-playbooks.md](operations/01-change-playbooks.md) | Step-by-step playbooks for common changes. |
| [operations/02-troubleshooting.md](operations/02-troubleshooting.md) | Common failures and where to check first. |
| [operations/03-release-readiness.md](operations/03-release-readiness.md) | Pre-release checks by risk area. |
| [operations/accounting-finance-hub-operations.md](operations/accounting-finance-hub-operations.md) | Accounting & Finance Hub Operations |
| [operations/speedy-admin-operations.md](operations/speedy-admin-operations.md) | Speedy Admin Operations |

## Reference

| File | Purpose |
|---|---|
| [reference/archive-coverage-map.md](reference/archive-coverage-map.md) | Map from archived OpenSpec changes to docs. |
| [reference/code-index.md](reference/code-index.md) | Task-to-source-file map. |
| [reference/glossary.md](reference/glossary.md) | Project terms and statuses. |
| [reference/test-map.md](reference/test-map.md) | Task-to-test-file map. |

## Research

| File | Purpose |
|---|---|
| [research/accounting-finance-hub-research.md](research/accounting-finance-hub-research.md) | Accounting And Finance Hub Research |
| [research/order-returns-refunds-plan.md](research/order-returns-refunds-plan.md) | Order Returns, Uncollected Orders, and Refunds Plan |
| [research/rebrand-media-candidates.md](research/rebrand-media-candidates.md) | Atelier Marie Rebrand Media Candidates |

## Reviews

| File | Purpose |
|---|---|
| [reviews/2026-08-15-fulfillment-review.md](reviews/2026-08-15-fulfillment-review.md) | 2026-08-15 Fulfillment Review Notes |
| [reviews/2026-12-03-r2-verification.md](reviews/2026-12-03-r2-verification.md) | R2 media storage verification and remaining work. |
| [reviews/rebrand-preservation-audit.md](reviews/rebrand-preservation-audit.md) | Atelier Marie Rebrand Preservation Audit |

## Testing

| File | Purpose |
|---|---|
| [testing/test-plans/admin-managed-faq.md](testing/test-plans/admin-managed-faq.md) | Admin Managed FAQ Manual Test Plan |
| [testing/test-plans/atelier-story-page.md](testing/test-plans/atelier-story-page.md) | Atelier Story Page Manual Test Plan |
| [testing/test-plans/dynamic-categories.md](testing/test-plans/dynamic-categories.md) | Manual smoke test — dynamic categories (managed taxonomy) |
| [testing/test-plans/email-notifications.md](testing/test-plans/email-notifications.md) | Test Guide — Email Notifications |
| [testing/test-plans/first-party-funnel-analytics.md](testing/test-plans/first-party-funnel-analytics.md) | First Party Funnel Analytics Manual Launch Plan |
| [testing/test-plans/payment-integration.md](testing/test-plans/payment-integration.md) | Payment Integration Test Plan |
| [testing/test-plans/product-image-gallery.md](testing/test-plans/product-image-gallery.md) | Product Image Gallery Test Plan |
| [testing/test-plans/product-media-editor-and-lightbox.md](testing/test-plans/product-media-editor-and-lightbox.md) | Product Media Editor & Unified Lightbox Test Plan |
| [testing/test-plans/promotion-campaign-management.md](testing/test-plans/promotion-campaign-management.md) | Promotion Campaign Management Test Plan |
| [testing/test-plans/promotional-discounts.md](testing/test-plans/promotional-discounts.md) | Promotional Discounts Test Plan |
| [testing/test-plans/speedy-integration.md](testing/test-plans/speedy-integration.md) | Speedy Integration Live Verification Plan |
