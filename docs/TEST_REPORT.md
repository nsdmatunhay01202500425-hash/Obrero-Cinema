# Executed verification — Obrero Cinema 1.0.0

Real PostgreSQL 17.12 and Java 21; synthetic data and per-run passwords. The formal plan is TEST_PLAN.md. API_TEST_RESULTS.json records requirement mapping and actual assertion outcomes. The compiled Java application and the distributable shaded JAR both passed the HTTP/database suite.

## Results

| Verification | Result |
|---|---|
| HTTP/database suite | 15 grouped checks passed |
| Live browser workflow checks | 11 checks passed |
| TypeScript strict check and production build | Passed |
| npm dependency audit | Zero reported vulnerabilities |
| Packaged JAR execution against PostgreSQL | Same 15 grouped checks passed |

## Database evidence

ROLLBACK_EVIDENCE.json records unchanged booking/ticket/payment/audit counts when a controlled failure occurs during payment insertion, after booking and seat writes. CONCURRENCY_EVIDENCE.json records two independent customer sessions competing for one seat: one commit, one rejection, and exactly one final allocation. SQL privileges reject history updates/deletes. Full booking allocation/payment totals and audit counts reconcile. Repeated ETL runs retain unique source ticket IDs and reconcile count and money.

## Browser observations

- Customer login and movie catalog: PASS
- Full screening start–end times: PASS
- Selecting seats C3 and C4 gives PHP400 total: PASS
- Server quote and simulated checkout confirmation: PASS
- Saved ticket details show original schedule and seats: PASS
- Staff login and movie creation through form: PASS
- Reference lookup and single admission UI: PASS
- Administrator filtered sales and grouped totals: PASS
- Data-mart load reconciles two tickets and PHP400: PASS
- Controlled rollback UI shows identical before/after record counts: PASS

These browser observations came from an actual preview backed by Java/PostgreSQL. They are not claims that the public Render app or the user's Supabase database was accessed.

## Development corrections and retests

- The concurrency harness originally shadowed its imported module with a function name; renamed the test function and reran the complete suite.
- The first data-mart implementation tried to table-lock immutable booking records under a restricted role. Replaced that with coordinated shared/exclusive transaction advisory locks, preserving least privilege. Formal class and packaged-JAR suites passed afterward.
- The internal preview initially listened on the wrong port; the preview wrapper now accepts the port supplied by its launcher. Live browser workflows then passed.
- A packaging script used a relative dependency directory; corrected the path, rebuilt the shaded JAR and passed all 15 checks from that artifact.

## Not verified / remaining live-account steps

- Docker/Maven multi-stage build and Render deployment were not executed in the authoring environment.
- The user's Supabase account, JDBC connection and optional Storage uploads require live configuration and verification.
- Mobile viewport interactions and physical admission hardware were not tested. No hardware or QR scanner is required by this scope.
- No claim of a deployed public website, load-tested production service, real payment processing or complete academic submission formatting is made.

Final frontend verification also passed for the generated Obrero Cinema logo and Upcoming/Past ticket-history tabs.

## Revision 1.1 verification

- Java 21 compilation and strict TypeScript production build passed.
- All 16 real PostgreSQL/HTTP grouped checks passed, including Administrator-only staff creation, blocked public staff registration, monthly source reconciliation, invalid filters and report permissions.
- Browser review confirmed customer movie layout, switching screening dates, the revised login without staff signup, Administrator account controls, PHT Booking Time, monthly chart and empty-month state, full movie preview, retained editing values, and Cancel returning to an unchanged catalog.
- The user previously verified the 1.0 Render/Supabase deployment and live poster uploads. Revision 1.1 Storage confirmation/cleanup still needs an authenticated live-cloud check; no production credentials are embedded or used in the test fixture.
- UI staff-account creation was inspected; the actual permission/audit/creation behavior was verified by HTTP/DB tests.
- Physical mobile viewport and real cloud upload failure recovery were not tested.

Report renderer tests with 18 synthetic movies passed Top 5 + Others, full monthly totals, single-movie filtering, table pagination/search, empty months and stable colors (`cd frontend && node tests/summary.cjs`). The rebuilt distributable JAR also passed all 16 integration checks.
