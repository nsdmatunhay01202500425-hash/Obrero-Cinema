# Database design and field dictionary

PostgreSQL implementation: `database/schema.sql`; exact catalog evidence: `PHYSICAL_SCHEMA.json`. Cinema is a fixed single auditorium, so no configurable auditorium table is needed. The fixed 24-seat reference table is independent of each screening.

## Architecture

```mermaid
flowchart TD
 B["Browser · TypeScript"] -->|"HTTPS JSON + session cookie"| J["Java API · authentication, permissions and business rules"]
 J -->|"Parameterized JDBC over TLS · restricted cinema_app login"| D["PostgreSQL · Supabase"]
 J -->|"Optional authenticated image upload"| S["Supabase Storage"]
 D --> R["Reporting star schema"]
```

Booking walkthrough: browser requests a server quote; Java verifies identity, customer role, active future screening and selected seats. Confirmation locks the screening, rechecks the quote, inserts booking/tickets/payment/audit in one transaction, then returns the booking reference after commit. Any failure rolls back. The browser never receives database credentials.

## Conceptual ERD

Crow’s-foot notation: || exactly one; o{ zero or many; |{ one or many; o| zero or one.

```mermaid
erDiagram
 USER ||--o{ BOOKING : makes
 MOVIE ||--o{ SCREENING : has
 SCREENING ||--o{ BOOKING : receives
 BOOKING ||--|{ TICKET : contains
 SEAT ||--o{ TICKET : assigned_in_screening
 BOOKING ||--|| PAYMENT : paid_by
 BOOKING ||--o| ADMISSION : checked_in
 USER ||--o{ ADMISSION : records
 USER ||--o{ AUDIT_EVENT : performs
```

## Logical ERD

The application enforces one payment per completed booking; a deferred constraint checks completeness at commit. Logical attributes use generic types. Physical types/defaults/checks are below.
```mermaid
erDiagram
 cinema_admissions {
  identifier admission_id PK
  identifier booking_id FK
  identifier staff_id FK
  value admitted_at
 }
 cinema_audit_logs {
  identifier audit_id PK
  identifier user_id FK
  value action
  value entity
  identifier record_id
  value occurred_at
 }
 cinema_bookings {
  identifier booking_id PK
  value reference
  identifier customer_id FK
  identifier screening_id FK
  value operation_key
  value payload_hash
  value title_snapshot
  value starts_at_snapshot
  value ends_at_snapshot
  value unit_price_snapshot
  value quantity
  value total
  value created_at
 }
 cinema_movies {
  identifier movie_id PK
  value title
  value genre
  value runtime_minutes
  value synopsis
  value poster
  value active
  value updated_at
 }
 cinema_payments {
  identifier payment_id PK
  identifier booking_id FK
  value amount
  value payment_method
  value paid_at
 }
 cinema_screenings {
  identifier screening_id PK
  identifier movie_id FK
  value starts_at
  value ends_at
  value ticket_price
  value active
  value updated_at
 }
 cinema_seats {
  identifier seat_id PK
  value seat_label
 }
 cinema_sessions {
  value token_hash PK
  identifier user_id FK
  value csrf_token
  value expires_at
 }
 cinema_tickets {
  identifier ticket_id PK
  identifier booking_id
  identifier screening_id
  identifier seat_id FK
 }
 cinema_users {
  identifier user_id PK
  value email
  value display_name
  value password_hash
  value role
  value status
  value created_at
 }
 reporting_dim_date {
  value date_key PK
  value year_number
  value month_number
 }
 reporting_dim_movie {
  value movie_key PK
  value title_snapshot
 }
 reporting_etl_runs {
  identifier run_id PK
  identifier actor_id FK
  value started_at
  value ticket_count
  value sales_total
  value reconciled
 }
 reporting_fact_ticket_sales {
  identifier source_ticket_id PK
  identifier source_booking_id FK
  value movie_key FK
  value date_key FK
  value amount
  identifier run_id FK
 }
 cinema_bookings ||--o| cinema_admissions : booking_id
 cinema_users ||--o{ cinema_admissions : staff_id
 cinema_users ||--o{ cinema_audit_logs : user_id
 cinema_users ||--o{ cinema_bookings : customer_id
 cinema_screenings ||--o{ cinema_bookings : screening_id
 cinema_bookings ||--|| cinema_payments : booking_id
 cinema_movies ||--o{ cinema_screenings : movie_id
 cinema_users ||--o{ cinema_sessions : user_id
 cinema_bookings ||--|{ cinema_tickets : booking_id_screening_id
 cinema_seats ||--o{ cinema_tickets : seat_id
 cinema_users ||--o{ reporting_etl_runs : actor_id
 reporting_dim_date ||--o{ reporting_fact_ticket_sales : date_key
 reporting_dim_movie ||--o{ reporting_fact_ticket_sales : movie_key
 reporting_etl_runs ||--o{ reporting_fact_ticket_sales : run_id
 cinema_bookings ||--o{ reporting_fact_ticket_sales : source_booking_id
 cinema_tickets ||--o{ reporting_fact_ticket_sales : source_ticket_id
```

## Physical ERD

Actual table/column names and DBMS data types from the tested catalog. Nullability, exact numeric precision, defaults, checks and indexes are specified in the accompanying dictionary, catalog and executable SQL. `timestamp_with_time_zone` means PostgreSQL TIMESTAMPTZ. The physical model is split into operational and reporting views for readability.
```mermaid
erDiagram
 cinema_admissions {
  bigint admission_id PK
  bigint booking_id FK
  bigint staff_id FK
  timestamp_with_time_zone admitted_at
 }
 cinema_audit_logs {
  bigint audit_id PK
  bigint user_id FK
  text action
  text entity
  text record_id
  timestamp_with_time_zone occurred_at
 }
 cinema_bookings {
  bigint booking_id PK
  text reference
  bigint customer_id FK
  bigint screening_id FK
  text operation_key
  text payload_hash
  text title_snapshot
  timestamp_with_time_zone starts_at_snapshot
  timestamp_with_time_zone ends_at_snapshot
  numeric unit_price_snapshot
  integer quantity
  numeric total
  timestamp_with_time_zone created_at
 }
 cinema_movies {
  bigint movie_id PK
  text title
  text genre
  integer runtime_minutes
  text synopsis
  text poster
  boolean active
  timestamp_with_time_zone updated_at
 }
 cinema_payments {
  bigint payment_id PK
  bigint booking_id FK
  numeric amount
  text payment_method
  timestamp_with_time_zone paid_at
 }
 cinema_screenings {
  bigint screening_id PK
  bigint movie_id FK
  timestamp_with_time_zone starts_at
  timestamp_with_time_zone ends_at
  numeric ticket_price
  boolean active
  timestamp_with_time_zone updated_at
 }
 cinema_seats {
  integer seat_id PK
  text seat_label
 }
 cinema_sessions {
  text token_hash PK
  bigint user_id FK
  text csrf_token
  timestamp_with_time_zone expires_at
 }
 cinema_tickets {
  bigint ticket_id PK
  bigint booking_id
  bigint screening_id
  integer seat_id FK
 }
 cinema_users {
  bigint user_id PK
  text email
  text display_name
  text password_hash
  text role
  text status
  timestamp_with_time_zone created_at
 }
 cinema_bookings ||--o| cinema_admissions : booking_id
 cinema_users ||--o{ cinema_admissions : staff_id
 cinema_users ||--o{ cinema_audit_logs : user_id
 cinema_users ||--o{ cinema_bookings : customer_id
 cinema_screenings ||--o{ cinema_bookings : screening_id
 cinema_bookings ||--|| cinema_payments : booking_id
 cinema_movies ||--o{ cinema_screenings : movie_id
 cinema_users ||--o{ cinema_sessions : user_id
 cinema_bookings ||--|{ cinema_tickets : booking_id_screening_id
 cinema_seats ||--o{ cinema_tickets : seat_id
```
```mermaid
erDiagram
 reporting_dim_date {
  date date_key PK
  integer year_number
  integer month_number
 }
 reporting_dim_movie {
  bigint movie_key PK
  text title_snapshot
 }
 reporting_etl_runs {
  bigint run_id PK
  bigint actor_id FK
  timestamp_with_time_zone started_at
  bigint ticket_count
  numeric sales_total
  boolean reconciled
 }
 reporting_fact_ticket_sales {
  bigint source_ticket_id PK
  bigint source_booking_id FK
  bigint movie_key FK
  date date_key FK
  numeric amount
  bigint run_id FK
 }
 reporting_dim_date ||--o{ reporting_fact_ticket_sales : date_key
 reporting_dim_movie ||--o{ reporting_fact_ticket_sales : movie_key
 reporting_etl_runs ||--o{ reporting_fact_ticket_sales : run_id
```

## Normalization

Operational relations separate user, movie, screening, seat, booking, ticket, payment and admission facts. Repeating seat lists are resolved by tickets. A screening/seat pair is unique and a composite FK binds every ticket to its booking’s screening. Non-key operational attributes depend on their relation’s key.

Deliberate exceptions: immutable booking snapshots capture event-time title, schedule and price; quantity/total are transaction summaries checked against tickets and payment at commit. They do not follow later catalog edits. Reporting facts/dimensions are a deliberate analytical star schema. Session tokens are opaque and stored as digests.

## Constraint and index rationale

Unique email prevents duplicate login identities; unique checkout keys and fingerprints make retries safe; unique screening/seat prevents double booking; unique booking admission prevents duplicate admission. Active-screening exclusion constraints prevent auditorium overlap. Customer/date indexes support scoped booking histories and filtered reports. Session expiry index supports expired-session maintenance. Append-only triggers and privilege revocations preserve history.

ETL uses a shared/exclusive transaction advisory lock with booking checkout so source reconciliation remains stable without granting UPDATE rights on immutable bookings. Checkout uses a screening row lock and a final unique seat constraint.

## Field dictionary

### cinema.admissions

| Field | Meaning | PostgreSQL type | Required | Default / identity |
|---|---|---|---|---|
| admission_id | Related admission record identifier. | bigint | Yes | Identity |
| booking_id | Related booking record identifier. | bigint | Yes |  |
| staff_id | Related staff record identifier. | bigint | Yes |  |
| admitted_at | Admitted at. | timestamp with time zone | Yes | now() |

Keys, relationships and valid-value constraints:
- `FOREIGN KEY (booking_id) REFERENCES bookings(booking_id)`
- `UNIQUE (booking_id)`
- `PRIMARY KEY (admission_id)`
- `FOREIGN KEY (staff_id) REFERENCES users(user_id)`

### cinema.audit_logs

| Field | Meaning | PostgreSQL type | Required | Default / identity |
|---|---|---|---|---|
| audit_id | Related audit record identifier. | bigint | Yes | Identity |
| user_id | Related user record identifier. | bigint | Yes |  |
| action | Action. | text | Yes |  |
| entity | Entity. | text | Yes |  |
| record_id | Related record record identifier. | text | Yes |  |
| occurred_at | Occurred at. | timestamp with time zone | Yes | now() |

Keys, relationships and valid-value constraints:
- `PRIMARY KEY (audit_id)`
- `FOREIGN KEY (user_id) REFERENCES users(user_id)`

### cinema.bookings

| Field | Meaning | PostgreSQL type | Required | Default / identity |
|---|---|---|---|---|
| booking_id | Related booking record identifier. | bigint | Yes | Identity |
| reference | Unique human-shareable booking reference, retained permanently. | text | Yes |  |
| customer_id | Related customer record identifier. | bigint | Yes |  |
| screening_id | Related screening record identifier. | bigint | Yes |  |
| operation_key | Customer-supplied checkout retry identifier, unique per customer. | text | Yes |  |
| payload_hash | Digest binding an operation key to screening, seats and reviewed quote. | text | Yes |  |
| title_snapshot | Movie title permanently copied at booking time. | text | Yes |  |
| starts_at_snapshot | Screening start permanently copied at booking time. | timestamp with time zone | Yes |  |
| ends_at_snapshot | Screening end permanently copied at booking time. | timestamp with time zone | Yes |  |
| unit_price_snapshot | PHP ticket price permanently copied at booking time. | NUMERIC(12,2) | Yes |  |
| quantity | Number of distinct booked seats, 1–24. | integer | Yes |  |
| total | Exact PHP simulated booking total: quantity multiplied by unit price. | NUMERIC(12,2) | Yes |  |
| created_at | Created at. | timestamp with time zone | Yes | now() |

Keys, relationships and valid-value constraints:
- `UNIQUE (booking_id, screening_id)`
- `CHECK ((total = ((quantity)::numeric * unit_price_snapshot)))`
- `FOREIGN KEY (customer_id) REFERENCES users(user_id)`
- `UNIQUE (customer_id, operation_key)`
- `PRIMARY KEY (booking_id)`
- `CHECK (((quantity >= 1) AND (quantity <= 24)))`
- `UNIQUE (reference)`
- `FOREIGN KEY (screening_id) REFERENCES screenings(screening_id)`
- `CHECK ((unit_price_snapshot > (0)::numeric))`
- `TRIGGER DEFERRABLE INITIALLY DEFERRED`

### cinema.movies

| Field | Meaning | PostgreSQL type | Required | Default / identity |
|---|---|---|---|---|
| movie_id | Related movie record identifier. | bigint | Yes | Identity |
| title | Title. | text | Yes |  |
| genre | Genre. | text | Yes |  |
| runtime_minutes | Movie runtime in whole minutes, 1–600. | integer | Yes |  |
| synopsis | Synopsis. | text | Yes |  |
| poster | Built-in poster identifier or configured public Supabase Storage URL. | text | Yes | 'space'::text |
| active | Whether a movie/screening can be offered for new bookings. | boolean | Yes | true |
| updated_at | Updated at. | timestamp with time zone | Yes | now() |

Keys, relationships and valid-value constraints:
- `PRIMARY KEY (movie_id)`
- `CHECK (((runtime_minutes >= 1) AND (runtime_minutes <= 600)))`

### cinema.payments

| Field | Meaning | PostgreSQL type | Required | Default / identity |
|---|---|---|---|---|
| payment_id | Related payment record identifier. | bigint | Yes | Identity |
| booking_id | Related booking record identifier. | bigint | Yes |  |
| amount | Exact PHP amount for the simulated payment or one reporting ticket. | NUMERIC(12,2) | Yes |  |
| payment_method | SIMULATED only; no real gateway is called. | text | Yes | 'SIMULATED'::text |
| paid_at | Paid at. | timestamp with time zone | Yes | now() |

Keys, relationships and valid-value constraints:
- `CHECK ((amount > (0)::numeric))`
- `FOREIGN KEY (booking_id) REFERENCES bookings(booking_id)`
- `UNIQUE (booking_id)`
- `CHECK ((payment_method = 'SIMULATED'::text))`
- `PRIMARY KEY (payment_id)`

### cinema.screenings

| Field | Meaning | PostgreSQL type | Required | Default / identity |
|---|---|---|---|---|
| screening_id | Related screening record identifier. | bigint | Yes | Identity |
| movie_id | Related movie record identifier. | bigint | Yes |  |
| starts_at | Starts at. | timestamp with time zone | Yes |  |
| ends_at | Ends at. | timestamp with time zone | Yes |  |
| ticket_price | Exact positive PHP ticket price for a screening. | NUMERIC(12,2) | Yes |  |
| active | Whether a movie/screening can be offered for new bookings. | boolean | Yes | true |
| updated_at | Updated at. | timestamp with time zone | Yes | now() |

Keys, relationships and valid-value constraints:
- `CHECK ((ends_at > starts_at))`
- `FOREIGN KEY (movie_id) REFERENCES movies(movie_id)`
- `PRIMARY KEY (screening_id)`
- `CHECK (((ticket_price > (0)::numeric) AND (ticket_price <= (100000)::numeric)))`
- `EXCLUDE USING gist (tstzrange(starts_at, ends_at, '[)'::text) WITH &&) WHERE (active)`

### cinema.seats

| Field | Meaning | PostgreSQL type | Required | Default / identity |
|---|---|---|---|---|
| seat_id | Fixed seat identifier 1–24. | integer | Yes |  |
| seat_label | Fixed auditorium seat label A1–D6. | text | Yes |  |

Keys, relationships and valid-value constraints:
- `PRIMARY KEY (seat_id)`
- `CHECK (((seat_id >= 1) AND (seat_id <= 24)))`
- `UNIQUE (seat_label)`

### cinema.sessions

| Field | Meaning | PostgreSQL type | Required | Default / identity |
|---|---|---|---|---|
| token_hash | SHA-256 digest of the random session cookie. | text | Yes |  |
| user_id | Related user record identifier. | bigint | Yes |  |
| csrf_token | Random request token checked for authenticated mutations. | text | Yes |  |
| expires_at | Session expiration instant. | timestamp with time zone | Yes |  |

Keys, relationships and valid-value constraints:
- `PRIMARY KEY (token_hash)`
- `FOREIGN KEY (user_id) REFERENCES users(user_id)`

### cinema.tickets

| Field | Meaning | PostgreSQL type | Required | Default / identity |
|---|---|---|---|---|
| ticket_id | Related ticket record identifier. | bigint | Yes | Identity |
| booking_id | Related booking record identifier. | bigint | Yes |  |
| screening_id | Related screening record identifier. | bigint | Yes |  |
| seat_id | Fixed seat identifier 1–24. | integer | Yes |  |

Keys, relationships and valid-value constraints:
- `FOREIGN KEY (booking_id, screening_id) REFERENCES bookings(booking_id, screening_id)`
- `PRIMARY KEY (ticket_id)`
- `UNIQUE (screening_id, seat_id)`
- `FOREIGN KEY (seat_id) REFERENCES seats(seat_id)`

### cinema.users

| Field | Meaning | PostgreSQL type | Required | Default / identity |
|---|---|---|---|---|
| user_id | Related user record identifier. | bigint | Yes | Identity |
| email | Unique lowercase email-format login identifier; may be fictional for tests. | text | Yes |  |
| display_name | Display name. | text | Yes |  |
| password_hash | Salted password hash; plaintext passwords are never stored. | text | Yes |  |
| role | Exactly CUSTOMER, CINEMA_STAFF or ADMINISTRATOR. | text | Yes |  |
| status | Account state: ACTIVE, PENDING, INACTIVE or REJECTED. | text | Yes |  |
| created_at | Created at. | timestamp with time zone | Yes | now() |

Keys, relationships and valid-value constraints:
- `CHECK ((email = lower(email)))`
- `UNIQUE (email)`
- `PRIMARY KEY (user_id)`
- `CHECK ((role = ANY (ARRAY['CUSTOMER'::text, 'CINEMA_STAFF'::text, 'ADMINISTRATOR'::text])))`
- `CHECK ((status = ANY (ARRAY['ACTIVE'::text, 'PENDING'::text, 'INACTIVE'::text, 'REJECTED'::text])))`

### reporting.dim_date

| Field | Meaning | PostgreSQL type | Required | Default / identity |
|---|---|---|---|---|
| date_key | Manila business booking date; foreign key to date dimension. | date | Yes |  |
| year_number | Year number. | integer | Yes |  |
| month_number | Month number. | integer | Yes |  |

Keys, relationships and valid-value constraints:
- `CHECK (((month_number >= 1) AND (month_number <= 12)))`
- `PRIMARY KEY (date_key)`

### reporting.dim_movie

| Field | Meaning | PostgreSQL type | Required | Default / identity |
|---|---|---|---|---|
| movie_key | Movie key. | bigint | Yes | Identity |
| title_snapshot | Movie title permanently copied at booking time. | text | Yes |  |

Keys, relationships and valid-value constraints:
- `PRIMARY KEY (movie_key)`
- `UNIQUE (title_snapshot)`

### reporting.etl_runs

| Field | Meaning | PostgreSQL type | Required | Default / identity |
|---|---|---|---|---|
| run_id | Related run record identifier. | bigint | Yes | Identity |
| actor_id | Related actor record identifier. | bigint | Yes |  |
| started_at | Started at. | timestamp with time zone | Yes | now() |
| ticket_count | Number of source tickets reconciled during this load. | bigint | Yes |  |
| sales_total | Exact PHP source sales total reconciled during this load. | NUMERIC(14,2) | Yes |  |
| reconciled | True when loaded ticket count and amount match operational source. | boolean | Yes |  |

Keys, relationships and valid-value constraints:
- `FOREIGN KEY (actor_id) REFERENCES users(user_id)`
- `PRIMARY KEY (run_id)`

### reporting.fact_ticket_sales

| Field | Meaning | PostgreSQL type | Required | Default / identity |
|---|---|---|---|---|
| source_ticket_id | Original immutable ticket ID; unique ETL deduplication key. | bigint | Yes |  |
| source_booking_id | Related source booking record identifier. | bigint | Yes |  |
| movie_key | Movie key. | bigint | Yes |  |
| date_key | Manila business booking date; foreign key to date dimension. | date | Yes |  |
| amount | Exact PHP amount for the simulated payment or one reporting ticket. | NUMERIC(12,2) | Yes |  |
| run_id | Related run record identifier. | bigint | Yes |  |

Keys, relationships and valid-value constraints:
- `FOREIGN KEY (date_key) REFERENCES reporting.dim_date(date_key)`
- `FOREIGN KEY (movie_key) REFERENCES reporting.dim_movie(movie_key)`
- `PRIMARY KEY (source_ticket_id)`
- `FOREIGN KEY (run_id) REFERENCES reporting.etl_runs(run_id)`
- `FOREIGN KEY (source_booking_id) REFERENCES bookings(booking_id)`
- `FOREIGN KEY (source_ticket_id) REFERENCES tickets(ticket_id)`
