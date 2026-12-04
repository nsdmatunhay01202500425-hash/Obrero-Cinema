# Obrero Cinema requirements and business rules

Version 1.1.0. Core scope: one cinema, one fixed 24-seat auditorium, three roles, PHP simulated payments. Enhancements are marked below. No real payment processing, refunds, cancellation, temporary seat holds, memberships, multiple auditoriums or external movie-data API.

| ID | Testable requirement | Classification |
|---|---|---|
| FR-01 | Customers register with a unique email-format identifier and can log in immediately. | Core |
| FR-02 | Public registration accepts customers only. Only an authenticated Administrator can create an active Cinema Staff account; all other roles are rejected by the server. | Core |
| FR-03 | Cinema Staff create, view, search, update and deactivate movies, retaining historical bookings. | Core |
| FR-04 | Cinema Staff manage future screenings; durations determine end times, active screenings cannot overlap, and booked screenings cannot be edited or deactivated. | Core |
| FR-05 | Customers review a server quote and confirm seats and full simulated payment. Occupied, invalid, duplicate, inactive or past-screening seats are rejected. | Core |
| FR-06 | Cinema Staff look up a reference and record admission once per booking, before its screening ends. | Core |
| SEC-01 | Use hashed passwords, persistent expiring server sessions, protected cookies, CSRF validation, parameterized queries, backend role checks and least-privilege database access. | Core |
| SEC-02 | Log sensitive actions with user/action/record/time; protect posted booking, ticket, payment, admission and audit history against modification/deletion. | Core |
| TRX-01 | Booking, ticket allocations, full simulated payment and audit commit atomically or roll back completely. | Core |
| TRX-02 | Prevent duplicate checkout retry charges and simultaneous assignment of the same screening/seat. | Core |
| RPT-01 | Administrators access date-filtered detailed bookings, sales summaries by movie, and future capacity exceptions with at most two seats left; totals match known source data. | Core |
| ADV-01 | Load confirmed ticket sales idempotently into a reporting star schema, reconcile counts and money, and retain load history. | Required advanced feature |
| ENH-01 | Staff may upload small PNG/JPEG posters to configured Supabase Storage; built-in illustrations work independently. | Enhancement |
| RPT-02 | Administrators select a year/month and view daily ticket revenue grouped by movie, Top 5 + Others, a searchable movie filter, a paginated full movie table, and totals. Booking Time is shown/exported in PHT without renaming the database column. | Enhancement |
| ENH-03 | Movie editing opens a full-page local preview. No image upload or movie save occurs before Confirm & Save; Cancel discards the draft. | Enhancement |
| ENH-02 | Export detailed report CSV and print tickets. | Enhancement |

## Roles and authorization

| Function | Customer | Cinema Staff | Administrator |
|---|---|---|---|
| Own profile and sign out | Allowed | Allowed | Allowed |
| Browse active movies/future screenings | Allowed | Allowed | Allowed |
| Book seats and view own tickets | Allowed | Denied | Denied |
| Manage movies and screenings | Denied | Allowed | Denied |
| Verify reference and record admission | Denied | Allowed | Denied |
| Create staff and manage accounts | Denied | Denied | Allowed |
| Reports, data mart and audit history | Denied | Denied | Allowed |
| Rewrite posted facts or audit history | Denied | Denied | Denied |

One role per account. Customers cannot be converted into staff by role change. Only active staff can be promoted to Administrator. Accounts used for past records are deactivated rather than deleted. The last active Administrator and the current Administrator's own access are protected. Account password/status/role changes revoke sessions. No verification email is sent; synthetic .test email identifiers need no mailbox.

## Booking rules

All selected seats are in one screening; quantities are 1–24 distinct seats. The server determines price and checks quote freshness. Selecting or reviewing seats does not reserve them. The final booking takes a screening row lock, rechecks availability, writes immutable snapshots, allocates tickets, records the full simulated payment, and logs the action. A unique (screening_id,seat_id) constraint is the final guard. An operation key and fingerprint make retries safe. Prices and runtime changes affect future newly configured screenings, not existing booking snapshots. Business times are Asia/Manila, timestamps are timezone-aware, and money is exact NUMERIC with two decimals.

## Problem and complete workflow

Proposed scenario: a small cinema with counter-based ticket sales and manually maintained seating records can face queues, conflicting seat assignments and time-consuming sales consolidation. The system provides customer booking, consistent seat allocation, reference-based admission and verified reports. This is a classroom scenario, not a claim based on a surveyed real cinema.

Customer registration (or Administrator-created staff account) → login → movie → screening → selected seats → server quote → simulated payment and booking → ticket → staff reference lookup → admission → Administrator reports → data-mart load/reconciliation.

Legacy PENDING/REJECTED status values remain readable to avoid rewriting old account history. The application no longer accepts applications or approval/rejection actions. An Administrator may activate an existing legacy account from Accounts.
