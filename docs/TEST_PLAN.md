# Formal test plan — version 1.1.0

Environment: Java 21, TypeScript 5.7.3/Vite 6.4.6, real PostgreSQL 17.12. All data is synthetic. Test executor: automated QA runner, reviewed by the developer. Formal results are generated only after this plan is in place; earlier debugging runs are development checks.

Setup/reset: compile Java and build frontend, then run `python tests/qa.py` with `QA_TOOLS` pointing to the authoring test toolchain. Each execution initializes a fresh disposable PostgreSQL cluster and empty cinema database, installs schema/permissions, seeds three accounts and nine future screenings, and starts Java as the restricted cinema_app role. Passwords are randomly generated per run and are not recorded. The harness stops both servers on exit. Requirements and expected results below correspond to executable assertions in that file.

Accounts: admin@example.test (Administrator), staff@example.test (Cinema Staff), customer@example.test (Customer), plus generated users. Starting movie prices: PHP200. Seating: A1–D6, 24 seats.

| Test | Requirement | Preconditions and steps | Expected result |
|---|---|---|---|
| TC-01 | SEC-01 | Try missing session, wrong password, missing CSRF and forbidden endpoints for each role. Request public Administrator registration. | Requests rejected; no elevation or unauthorized mutation. |
| TC-02 | FR-01/02 | Register customer and log in. Attempt public staff registration and staff creation as customer/staff, then create staff as Administrator and sign in. | Immediate customer access; public staff registration rejected; only Administrator-created staff can sign in. |
| TC-03 | FR-03 | Create, edit, retrieve and deactivate synthetic movie; submit invalid runtime. | Exactly one updated record; hidden from customers after deactivation; invalid runtime rejected. |
| TC-04 | FR-04 | Submit duplicate active screening time; compare seed screening start/end. | Overlap rejected; 90-minute movie has exact 90-minute interval. |
| TC-05 | FR-05,TRX-01/02 | Book seats C3/C4 at PHP200, retry same operation, reuse key with changed seat. Inspect tickets/payment. | One booking, two tickets, one PHP400 payment; conflicting retry rejected. |
| TC-06 | SEC-01 | Register another customer; inspect own state and try staff reference endpoint. | No other customer's tickets; staff-only data rejected. |
| TC-07 | FR-04,SEC-02 | Edit booked screening. As cinema_app attempt UPDATE booking/audit and DELETE ticket. | All changes denied and history retained. |
| TC-08 | FR-06,SEC-01 | Lookup booking, admit once, retry admission; try as customer. | One admission only; duplicate and unauthorized attempts rejected. |
| TC-09 | TRX-01 | Owner installs controlled payment-insert failure trigger. Attempt checkout after header/seat writes. Compare DB counts before/after. Remove trigger. Run UI rollback demo. | No partial booking, ticket, payment or audit remains; demo counts unchanged. |
| TC-10 | TRX-02 | Two independently logged-in customers review and concurrently purchase the same available seat. Inspect DB. | Exactly one commit, one rejection, one seat allocation. |
| TC-11 | RPT-01 | Book 22 seats of another screening, compare detailed/group totals to DB, check remaining=2 exception, exclude current bookings with old date range, reverse date range. | Exact known totals, correct threshold, filters exclude outside rows, invalid range rejected. |
| TC-12 | ADV-01 | Load data mart twice and compare source count/money and unique fact count. | Both loads reconcile; no duplicate ticket facts. |
| TC-13 | SEC-01 | Log out then request protected state. | Session rejected. |
| TC-14 | SEC-01 | Administrator deactivates logged-in customer, retry protected state. | Access revoked immediately. |
| TC-15 | TRX-01,SEC-02 | Compare all booking quantities/totals with allocations/payments and count checkout audits. | No mismatches or duplicate seat allocations; every booking has one audit. |

Evidence: `API_TEST_RESULTS.json`, `ROLLBACK_EVIDENCE.json`, `CONCURRENCY_EVIDENCE.json`, and actual PostgreSQL catalog export `PHYSICAL_SCHEMA.json`. Exceptions/defects and retests are documented in TEST_REPORT.md. Live browser tests, remote Docker/Render deployment and Supabase Storage must be reported separately; API results alone are not browser evidence.

| TC-16 | RPT-02,SEC-01 | Compare selected-month daily revenue/tickets/bookings with SQL; request empty month, invalid month/year, and the endpoint as customer/staff. | Exact source totals; empty rows for no sales; invalid filters and forbidden roles rejected. |

Browser revision checks: movie date selection; local full-page preview, Back to edit and Cancel; unchanged catalog after cancel; PHT booking-time labels; monthly chart and empty-month message; staff application link absent.
