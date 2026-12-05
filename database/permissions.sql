-- First create a dedicated LOGIN role cinema_app and set its password privately.
GRANT USAGE ON SCHEMA cinema,reporting TO cinema_app;
GRANT SELECT,INSERT,UPDATE ON ALL TABLES IN SCHEMA cinema,reporting TO cinema_app;
GRANT DELETE ON cinema.sessions TO cinema_app;
GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA cinema,reporting TO cinema_app;
REVOKE UPDATE ON cinema.bookings,cinema.tickets,cinema.payments,cinema.admissions,cinema.audit_logs FROM cinema_app;
REVOKE INSERT,UPDATE ON cinema.seats FROM cinema_app;
REVOKE ALL ON SCHEMA cinema,reporting FROM anon,authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA cinema,reporting FROM anon,authenticated;

-- Remove unnecessary UPDATE privileges
REVOKE UPDATE ON
    cinema.sessions,
    reporting.dim_date,
    reporting.dim_movie
FROM cinema_app;
