# Obrero Cinema implementation baseline

Java 21, TypeScript, PostgreSQL; Render Docker web service and Supabase database.

Three roles: CUSTOMER, CINEMA_STAFF, ADMINISTRATOR. Customers register active; staff accounts are created by the Administrator. No public administrator role. Database-backed sessions and server-enforced permissions.

One auditorium, 24 seats A1–D6. PHP ticket prices, simulated payment only; no wallet, memberships, cancellations, refunds, temporary holds or external movie APIs. Movie CRUD/deactivation and future non-overlapping screenings, preserving immutable booking snapshots. Full start–end screening times in Asia/Manila.

Atomic booking + ticket seats + simulated payment + audit; unique screening/seat constraint; idempotent operations; controlled rollback demonstration and concurrent last-seat test. Admission once per booking. Detailed/summary/near-full reports with date filters; idempotent ticket-sales data mart with reconciliation.

Deliver source, Docker/Render configuration, SQL permissions/seed, README, three ERDs, dictionary, requirement-to-test mapping and executed results. This file is a plan, not evidence of completion.

Revision 1.1 replaces staff application/approval with Administrator-only active staff creation. Source of current requirements: REQUIREMENTS.md.
