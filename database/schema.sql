-- Run as database owner in Supabase SQL Editor or an empty local database.
BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE SCHEMA cinema;
CREATE SCHEMA reporting;
SET search_path=cinema,public;
CREATE TABLE users(user_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,email TEXT NOT NULL UNIQUE CHECK(email=lower(email)),display_name TEXT NOT NULL, password_hash TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN('CUSTOMER','CINEMA_STAFF','ADMINISTRATOR')),status TEXT NOT NULL CHECK(status IN('ACTIVE','PENDING','INACTIVE','REJECTED')),created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE sessions(token_hash TEXT PRIMARY KEY,user_id BIGINT NOT NULL REFERENCES users,csrf_token TEXT NOT NULL,expires_at TIMESTAMPTZ NOT NULL);
CREATE INDEX session_expiry ON sessions(expires_at);
CREATE TABLE movies(movie_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,title TEXT NOT NULL,genre TEXT NOT NULL,runtime_minutes INT NOT NULL CHECK(runtime_minutes BETWEEN 1 AND 600),synopsis TEXT NOT NULL,poster TEXT NOT NULL DEFAULT 'space',active BOOLEAN NOT NULL DEFAULT true,updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE UNIQUE INDEX movie_title_unique ON movies(lower(title));
CREATE TABLE seats(seat_id INT PRIMARY KEY CHECK(seat_id BETWEEN 1 AND 24),seat_label TEXT NOT NULL UNIQUE);
INSERT INTO seats SELECT n,chr(65+(n-1)/6)||((n-1)%6+1)::text FROM generate_series(1,24) n;
CREATE TABLE screenings(screening_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,movie_id BIGINT NOT NULL REFERENCES movies,starts_at TIMESTAMPTZ NOT NULL,ends_at TIMESTAMPTZ NOT NULL,ticket_price NUMERIC(12,2) NOT NULL CHECK(ticket_price>0 AND ticket_price<=100000),active BOOLEAN NOT NULL DEFAULT true,updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),CHECK(ends_at>starts_at),EXCLUDE USING gist(tstzrange(starts_at,ends_at,'[)') WITH &&) WHERE(active));
CREATE INDEX screening_movie_time ON screenings(movie_id,starts_at);
CREATE TABLE bookings(booking_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,reference TEXT NOT NULL UNIQUE,customer_id BIGINT NOT NULL REFERENCES users,screening_id BIGINT NOT NULL REFERENCES screenings,operation_key TEXT NOT NULL,payload_hash TEXT NOT NULL,title_snapshot TEXT NOT NULL,starts_at_snapshot TIMESTAMPTZ NOT NULL,ends_at_snapshot TIMESTAMPTZ NOT NULL,unit_price_snapshot NUMERIC(12,2) NOT NULL CHECK(unit_price_snapshot>0),quantity INT NOT NULL CHECK(quantity BETWEEN 1 AND 24),total NUMERIC(12,2) NOT NULL CHECK(total=quantity*unit_price_snapshot),created_at TIMESTAMPTZ NOT NULL DEFAULT now(),UNIQUE(customer_id,operation_key),UNIQUE(booking_id,screening_id));
CREATE INDEX booking_customer ON bookings(customer_id,booking_id DESC);
CREATE INDEX booking_date ON bookings(created_at);
CREATE TABLE tickets(ticket_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,booking_id BIGINT NOT NULL,screening_id BIGINT NOT NULL,seat_id INT NOT NULL REFERENCES seats,FOREIGN KEY(booking_id,screening_id) REFERENCES bookings(booking_id,screening_id),UNIQUE(screening_id,seat_id));
CREATE TABLE payments(payment_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,booking_id BIGINT NOT NULL UNIQUE REFERENCES bookings,amount NUMERIC(12,2) NOT NULL CHECK(amount>0),payment_method TEXT NOT NULL DEFAULT 'SIMULATED' CHECK(payment_method='SIMULATED'),paid_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE admissions(admission_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,booking_id BIGINT NOT NULL UNIQUE REFERENCES bookings,staff_id BIGINT NOT NULL REFERENCES users,admitted_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE audit_logs(audit_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,user_id BIGINT NOT NULL REFERENCES users,action TEXT NOT NULL,entity TEXT NOT NULL,record_id TEXT NOT NULL,occurred_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX audit_date ON audit_logs(occurred_at);
CREATE FUNCTION immutable_history() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Historical records are immutable' USING ERRCODE='23514'; END $$;
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['bookings','tickets','payments','admissions','audit_logs'] LOOP EXECUTE format('CREATE TRIGGER immutable_history BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION immutable_history()',t); END LOOP; END $$;
CREATE FUNCTION validate_booking() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF (SELECT count(*) FROM cinema.tickets WHERE booking_id=NEW.booking_id)<>NEW.quantity OR (SELECT amount FROM cinema.payments WHERE booking_id=NEW.booking_id) IS DISTINCT FROM NEW.total THEN RAISE EXCEPTION 'Booking requires all tickets and full simulated payment' USING ERRCODE='23514'; END IF;
 RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER complete_booking AFTER INSERT ON bookings DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_booking();
CREATE FUNCTION protect_screening() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM cinema.bookings WHERE screening_id=OLD.screening_id) AND (NEW.movie_id,NEW.starts_at,NEW.ends_at,NEW.ticket_price) IS DISTINCT FROM (OLD.movie_id,OLD.starts_at,OLD.ends_at,OLD.ticket_price) THEN RAISE EXCEPTION 'Booked screening details cannot change' USING ERRCODE='23514'; END IF;
 RETURN NEW; END $$;
CREATE TRIGGER protect_screening BEFORE UPDATE ON screenings FOR EACH ROW EXECUTE FUNCTION protect_screening();
CREATE TABLE reporting.etl_runs(run_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,actor_id BIGINT NOT NULL REFERENCES cinema.users,started_at TIMESTAMPTZ NOT NULL DEFAULT now(),ticket_count BIGINT NOT NULL,sales_total NUMERIC(14,2) NOT NULL,reconciled BOOLEAN NOT NULL);
CREATE TABLE reporting.dim_movie(movie_key BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,title_snapshot TEXT NOT NULL UNIQUE);
CREATE TABLE reporting.dim_date(date_key DATE PRIMARY KEY,year_number INT NOT NULL,month_number INT NOT NULL CHECK(month_number BETWEEN 1 AND 12));
CREATE TABLE reporting.fact_ticket_sales(source_ticket_id BIGINT PRIMARY KEY REFERENCES cinema.tickets,source_booking_id BIGINT NOT NULL REFERENCES cinema.bookings,movie_key BIGINT NOT NULL REFERENCES reporting.dim_movie,date_key DATE NOT NULL REFERENCES reporting.dim_date,amount NUMERIC(12,2) NOT NULL,run_id BIGINT NOT NULL REFERENCES reporting.etl_runs);
COMMIT;
