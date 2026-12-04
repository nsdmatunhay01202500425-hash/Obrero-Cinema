# Obrero Cinema

A classroom cinema ticketing website: TypeScript frontend, Java 21 backend, PostgreSQL database. Three roles: Customer, Cinema Staff and Administrator. Navy-and-yellow UI; one auditorium with 24 seats; complete start–end screening times; simulated payments only.

## Before you deploy

You need your GitHub repository, Supabase Free database and Render account. Keep passwords and secret keys private. The app does not need Supabase Auth or its generated Data API. SQL access goes through Java. Built-in posters need no external service. Optional poster uploads use Supabase Storage separately.

## Set up Supabase

1. Open your empty project's **SQL Editor**. Run `database/schema.sql` once. Do not rerun it on an initialized database.
2. Create the application database account with `CREATE ROLE cinema_app LOGIN;`. Set its own strong password privately using your database tool (for example `\password cinema_app` in psql). This is a separate role password, not necessarily the project's initial postgres password.
3. Run `database/permissions.sql` as the database owner. The application gets only the privileges it needs; database ownership stays separate.
4. Open the project's **Connect** dialog and choose the **Session pooler** connection. Record its host and project reference. Use that host for DB_URL and `cinema_app.PROJECT_REFERENCE` for DB_USER. Use TLS certificate verification; the JVM must trust the database certificate chain.
5. Leave generated Data API access off. No application tables are placed in the exposed public schema.

## Deploy on Render Free

1. Add this source package to your Obrero-Cinema repository, including its root Dockerfile.
2. On Render choose **Web Service**, connect the repository and main branch, select **Docker**, **Singapore**, **Free**. Leave Root Directory empty and use `./Dockerfile`.
3. Add these environment variables privately:

| Variable | Value |
|---|---|
| DB_URL | `jdbc:postgresql://YOUR_SESSION_POOLER_HOST:5432/postgres?sslmode=verify-full` |
| DB_USER | `cinema_app.YOUR_PROJECT_REFERENCE` |
| DB_PASSWORD | The cinema_app role password set above |
| DEMO_PASSWORD | A new private password of at least 12 characters and at most 72 UTF-8 bytes |
| SEED_DEMO | `true` for the initial classroom setup |
| COOKIE_SECURE | `true` |
| BIND_ADDRESS | `0.0.0.0` |
| ENABLE_DEMO_TOOLS | `true` for classroom rollback demonstration; otherwise `false` |
| JAVA_TOOL_OPTIONS | `-XX:MaxRAMPercentage=60` |

Render supplies PORT automatically. The Java app serves the compiled website and API at the same address. No Vercel deployment is required.

4. Click Deploy after the SQL setup succeeds. Open the service URL when the health check passes.
5. Sign in with one of the accounts below, using your DEMO_PASSWORD. Startup only seeds an empty user table; changing DEMO_PASSWORD later does not reset existing accounts.

| Role | Email identifier |
|---|---|
| Administrator | admin@example.test |
| Cinema Staff | staff@example.test |
| Customer | customer@example.test |

The .test identifiers are fictional and need no inbox. Use separate browser profiles for role demonstrations. Do not publish your DEMO_PASSWORD in GitHub. Render Free sleeps after idle periods; allow it to wake before the presentation. Supabase Free may pause after low activity. Keep a local copy of schema and seed instructions.

## Optional poster uploads

Create a **public Storage bucket** named `posters` in Supabase, with a 150 KB file limit and allowed types image/png and image/jpeg. Do not add public upload policies. Add SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SUPABASE_POSTER_BUCKET=posters privately to the Java service on Render. This privileged key stays on the server and is never sent to the browser. Staff upload through the Java endpoint; public poster URLs are safe to display. Built-in illustration posters work without these settings. Cloud upload integration requires a separate live-account check.

## Run the downloaded prebuilt package

The downloadable ZIP includes release/obrero-cinema.jar and frontend/dist. After initializing PostgreSQL and setting the environment variables, Java 21 alone can run `java -jar release/obrero-cinema.jar` from the extracted root. Rebuilding source uses the instructions below.

## Run locally

Install Java 21+, Node.js and Maven for rebuilding, plus PostgreSQL for a local database. Initialize the schema and a restricted login as above (local databases use `cinema` instead of Supabase's `postgres`). When PostgreSQL is not Supabase, create the unused roles `anon` and `authenticated` before applying permissions.sql, or omit its final two REVOKE statements.

1. In frontend run `npm ci` then `npm run build`.
2. In backend run `mvn package`.
3. Set DB_URL, DB_USER, DB_PASSWORD and DEMO_PASSWORD in your terminal environment. Set COOKIE_SECURE=false and BIND_ADDRESS=127.0.0.1 for local HTTP.
4. From the project root run `java -jar backend/target/obrero-cinema-1.0.0.jar`.
5. Open http://localhost:8080. Keep the terminal open.

No deployment passwords are supplied in the source. The internal preview harness uses a disposable synthetic fixture password only when CINEMA_PREVIEW=1. `.env.example` explains values but the Java app reads environment variables; merely copying that file to .env does not load it.

## Main demo

Customer: choose movie and screening, select seats, review and confirm simulated payment, view ticket. Staff: look up its reference and record admission once. Administrator: review reports, load/reconcile the data mart twice, show audit records and the controlled rollback demonstration. Show rejected customer access to staff endpoints and the automated same-seat concurrency evidence.

See docs/REQUIREMENTS.md, TEST_PLAN.md, TEST_REPORT.md and DATABASE_DESIGN.md for academic design, permissions, evidence and limitations. The project is a classroom simulation, not a production cinema or real payment processor.

## Updating the deployed application (1.1)

Pull the latest main branch; Render rebuilds from source when Auto-Deploy is On Commit. Existing database rows and environment variables are retained. This release needs no schema reset or database migration. Do not rerun schema.sql on the live database.

Only customers can self-register. Administrators create staff through Accounts → Create staff account, using an initial password delivered privately to that staff member. Existing staff accounts remain valid. The old staff application/approval workflow is removed.

Movie forms now open Preview before saving. Choose Confirm & Save to upload the selected poster and write the movie. Cancel uploads nothing. If an upload succeeds but the database save fails, Java attempts to remove that new Storage object; a failed cleanup is logged for manual follow-up. Existing posters are retained when cancelling edits.

Reports → Sales Summary has configurable year/month controls, daily revenue, Top 5 + Others, a searchable movie filter and a paginated movie table. Totals use recorded booking prices and Asia/Manila dates. Detailed CSV now labels created_at as Booking Time (PHT) without changing the database field.
