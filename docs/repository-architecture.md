# Repository structure — Restoran Wawasan

This project uses **responsibility-first, incremental organization**, not a wholesale framework rewrite. Existing Firebase, Express, Android, and deployment entrypoints remain where they are because moving them would add risk without a demonstrated benefit.

## Directory ownership

| Directory | Responsibility |
|---|---|
| `src/pages/` | Route-level page composition |
| `src/components/admin/` | Admin dashboard and admin-only panels |
| `src/components/order/` | Customer order wizard, order status, invoice UI |
| `src/components/profile/` | User profile dashboard and tabs |
| `src/components/layout/` | Headers, footers, navigation, page shells |
| `src/components/brand/` | Batik motion, splash, brand logo and loader |
| `src/components/auth/` | Authentication and biometric enrolment UI |
| `src/components/notifications/` | Notification UI and event handlers |
| `src/components/system/` | Native lifecycle, diagnostics, updates, fallback dialogs |
| `src/components/marketing/` | Landing/marketing UI components |
| `src/components/ui/` | Shared, reusable UI primitives with no feature ownership |
| `src/components/calendar/`, `delivery/`, `app/` | Existing feature-specific components |
| `src/hooks/admin/`, `delivery/`, `native/`, `ui/` | Hooks grouped by their ownership |
| `src/context/` | Shared React context providers |
| `src/services/`, `src/lib/`, `src/constants/` | Existing application services, utilities and constants |
| `src/ghost/` | Existing demo engine; retained intentionally |
| `server/routes/`, `server/services/`, `server/mcp/` | Express endpoint controllers, business services and MCP |
| `android/` | Capacitor / Android native project. Preserve Gradle/Android conventions |
| `public/assets/` | Static runtime assets accessed by URL; not source-code imports |
| `tokens/`, `src/index.css`, `src/wawasan-page-backgrounds.css` | Shared design tokens and page-wide visual ownership |
| `tests` (`*.test.ts`) and `e2e/` | Regression suites; do not remove as unused production code |

`src/components/customer-pages.css` deliberately remains at its established location: shared customer-page styling with existing visual-ownership guardrails. Layout-specific `bottom-navigation-polish.css` is colocated with `BottomNavigation.tsx`.

## Customer booking entry

`OrderPage` distinguishes a new calendar booking (selected date only) from a
repeat order and the ordinary saved-draft entry. `reorderRestoration.ts` restores
the previous menu by exact normalized names within the persisted meal sections,
using the catalog for item IDs and metadata. Explicit custom requests and
unrecognized historical menu names remain reviewable instead of selecting a
guessed dish. The initial restoration happens once per entry; a delayed catalog
response may reconcile only the untouched menu selection, never reset the full
form. Missing known catalog choices remain subject to the existing availability
checks. A new calendar booking starts at step one with the chosen date and
normal profile autofill, without inheriting an old order or draft.

## Admin workspace

`AdminPage` verifies the admin session and mounts `AdminPanel`. The workspace opens on Today and uses the `view` query parameter for Orders, Schedule and More. On compact screens the admin navigation occupies the bottom area and order details open as a sheet.

`useAdminOrders` supplies the records and pricing conflicts. `adminOrderFilters.ts` defines the predicates used by overview counts and by both order layouts. Schedule dates use Malaysian time. Each order contributes its guest count once to the event total and once to each selected serving.

The Orders layouts share search, filters and selection. The table provides column customization, CSV export and consolidated invoice actions. Order details call the existing invoice preview and rider tracking components.

## Changes to an order

A customer changes an order only through `changeOwnOrder` (`server/services/ownOrderChange.ts`): it checks ownership and that the restaurant has not removed the order, in the transaction that writes. An admin does so through `commitAdminOrderMutation` (`server/services/orderMutations.ts`). A new action adds its own rule there instead of a transaction in a route.

## Import and code ownership rules

1. Prefer `@/...` imports for cross-feature relationships and relative imports inside the same folder.
2. Put a new feature component in its owning feature directory; do not re-create a flat collection in `src/components/`.
3. Shared `ui/` components must not import an admin/order/profile feature merely for convenience.
4. Keep tests close to the implementation; tests are not dead code simply because the production bundle excludes them.
5. Before deleting/moving modules, inspect static and dynamic imports, CSS imports, Android, build scripts and runtime asset references.
6. Never create an import-only compatibility file at the old path unless a verified external consumer requires it; such shims become a second source of truth.
7. Keep the existing `server`, `android`, `public` and toolchain directories stable unless a focused investigation justifies a move.
8. For a UI styling edit, follow `docs/visual-architecture.md` and `npm run lint:visual` to avoid cascading overrides.

## Checks

```bash
npm ci
npm run lint:structure
npm run lint:visual
npm run typecheck
npm test
npm run build
```

`npm run lint:structure` parses source files and checks resolvable relative and `@/` imports and feature placement. It does not prove type-safety, runtime integration, Firebase connectivity, or pixel-level visual equivalence. Run the full checks above before merging.

## Migration

`docs/repository-structure-moves.json` records **every original path and new path**. A changes-only package requires **deleting all original paths** after copying the replacements. Do not leave duplicates with the same component implementation in both locations.

### Historical checksums

`docs/LANDING_PAGE_RESTYLE_FILES.sha256` and `docs/RIDER_TRACKING_FILES.sha256` represent **historical snapshots**, not valid hashes for this updated source tree. Their original hashes and paths were preserved as historical evidence, not silently rewritten to match the restructuring.

## Shared connectivity ownership

`src/lib/networkStatusStore.ts` owns the single native or browser connectivity subscription. React consumers read it through `useNetworkStatus`; `NativeAppListeners` owns connection toasts and explicit pending-order review, while the background worker subscribes to the same state. Do not add another network-change listener for a consumer. One-off network type checks (e.g. Wi-Fi update policy) are independent and may remain.


Pending bookings are encrypted at rest. The web app and older APKs use AES-GCM with a non-extractable key in IndexedDB. APKs with the offline booking bridge use Android Keystore-backed encrypted preferences. The queue migrates existing owned bookings and removes plaintext copies after the protected write succeeds. A pending booking still requires confirmation by the original account before it is sent.

Venue search starts from the Search address action. Search and reverse geocoding use the configured backend origin on Web and Android. The backend shares the public Nominatim request limit across both routes within each process. When reverse geocoding fails, the selected pin and its coordinates remain available. Editing the address manually clears the previous pin.

## Build and optional container deployment

- `npm run build:web` builds the Vite frontend. Vercel forwards same-origin API requests to Render. The configured Firebase Hosting project calls the HTTPS backend directly using `VITE_API_URL`.
- Vercel deploys `main` only (`git.deploymentEnabled` in `vercel.json`). Branch previews are off because the free plan stops at 100 deployments a day, and each merge already uses two: the merge and its version bump. An older branch follows this once it has merged `main`.
- In APK CI, `VITE_API_URL_ANDROID` sets the HTTPS API origin for both the web bundle and native clients. Render uses `/healthz` for liveness, while `/api/health` and `/readyz` include Firestore readiness.
- After deploying the MCP session checks, reconnect existing MCP integrations once to obtain tokens tied to a verified Firebase session.
- `npm run build:server` bundles the Express backend.
- `npm run build` (and `build:prod`) still builds both, preserving the Render, CI and Android build contracts.
- `docker-compose.yml` is the single optional self-hosted Compose entrypoint. The obsolete identical `compose.yaml` and `compose.debug.yaml` must be removed when applying a changes-only update; otherwise Compose may select the wrong file by default.
- The container build uses the lockfile, runs as a non-root user, and requires existing Firebase credentials at runtime. Never place private credentials in the build context or image. Supply credentials through the deployment environment or a read-only runtime mount.
- Nginx HTTPS requires locally supplied certificates under `nginx/certs/`. For deployments behind the proxy, configure `TRUSTED_PROXY_ADDRESSES` with the actual trusted proxy peers; do not trust arbitrary forwarded headers. The existing direct app port remains available for the operator to restrict as appropriate.
- Run `docker compose config`, `docker compose build`, then verify `/healthz` and `/readyz` in an isolated environment before using this optional deployment. These changes do not require or activate container hosting.

## Rate-limit fallback

Each limiter store retains at most 4,096 local counters, with an opportunistic expiry sweep. During a Firestore outage, a new identity is rejected when the cache has no available capacity rather than evicting active counters and weakening protection. The Firestore expiry cleanup rechecks candidate records in a transaction and skips overlapping cleanup executions in the same process. The authoritative per-request Firestore increment is unchanged; no production read savings are claimed.

## Background worker ownership

The Express entrypoint explicitly starts and stops invoice polling and distributed rate-limit cleanup alongside existing booking, OTW and owner-alert workers. Importing a service or constructing a limiter must not start a timer. The invoice and cleanup start methods are idempotent; persisted job recovery and existing polling intervals remain unchanged.
