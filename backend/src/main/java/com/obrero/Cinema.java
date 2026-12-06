package com.obrero;

import static com.obrero.App.*;

import com.google.gson.*;
import java.math.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.mindrot.jbcrypt.BCrypt;

final class Cinema {

    static long number(Map<String, Object> m, String k) {
        return Db.number(m.get(k));
    }

    static BigDecimal price(JsonObject j) {
        try {
            var p = j.get("ticket_price").getAsBigDecimal().setScale(2, RoundingMode.UNNECESSARY);
            if (p.signum() <= 0 || p.compareTo(new BigDecimal("100000")) > 0) throw new Exception();
            return p;
        } catch (Exception e) {
            throw fail(
                400,
                "Use a ticket price from 0.01 to 100000, with at most two decimal places"
            );
        }
    }

    static boolean flag(JsonObject j, String k) {
        return j.has(k) && j.get(k).getAsBoolean();
    }

    static void audit(Connection c, long uid, String action, String entity, Object id)
        throws SQLException {
        Db.exec(
            c,
            "INSERT INTO audit_logs(user_id,action,entity,record_id) VALUES(?,?,?,?)",
            uid,
            action,
            entity,
            String.valueOf(id)
        );
    }

    static void seed() throws Exception {
        try (Connection c = Db.open()) {
            if (Db.id(c, "SELECT count(*) FROM users") > 0) return;
        }
        String pw = required("DEMO_PASSWORD");
        if (
            pw.length() < 12 || pw.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72
        ) throw new IllegalStateException(
            "DEMO_PASSWORD needs 12+ characters and at most 72 UTF-8 bytes"
        );
        String ph = BCrypt.hashpw(pw, BCrypt.gensalt(12));
        Db.tx(c -> {
            Db.scalar(c, "SELECT pg_advisory_xact_lock(672138)");
            if (Db.id(c, "SELECT count(*) FROM users") > 0) return null;
            for (String[] u : new String[][] {
                { "admin@example.test", "Alex Rivera", "ADMINISTRATOR" },
                { "staff@example.test", "Casey Santos", "CINEMA_STAFF" },
                { "customer@example.test", "Ava Cruz", "CUSTOMER" },
            })
                Db.exec(
                    c,
                    "INSERT INTO users(email,display_name,password_hash,role,status) VALUES(?,?,?,?,'ACTIVE')",
                    u[0],
                    u[1],
                    ph,
                    u[2]
                );
            String[] names = { "Beyond the Stars", "The Last Letter", "Midnight Run" };
            int[] lengths = { 90, 105, 102 };
            String[] genres = { "Adventure", "Drama", "Action" };
            String[] posters = { "space", "letter", "city" };
            for (int i = 0; i < 3; i++) {
                long mid = Db.id(
                    c,
                    "INSERT INTO movies(title,genre,runtime_minutes,synopsis,poster) VALUES(?,?,?,?,?) RETURNING movie_id",
                    names[i],
                    genres[i],
                    lengths[i],
                    new String[] {
                        "An exploration crew follows a mysterious signal beyond the stars.",
                        "An unexpected letter brings two old friends back together.",
                        "A night-time journey across the city takes an unexpected turn.",
                    }[i],
                    posters[i]
                );
                for (int d = 1; d <= 3; d++) Db.exec(
                    c,
                    "INSERT INTO screenings(movie_id,starts_at,ends_at,ticket_price) VALUES(?,current_date+?+make_interval(hours=>?),current_date+?+make_interval(hours=>?,mins=>?),200)",
                    mid,
                    d,
                    10 + i * 4,
                    d,
                    10 + i * 4,
                    lengths[i]
                );
            }
            audit(c, 1, "INITIALIZE_DEMO", "users", 1);
            return null;
        });
    }

    static List<Map<String, Object>> bookingRows(Connection c, Long cid) throws Exception {
        return Db.rows(
            c,
            "SELECT b.*,u.display_name customer_name,a.admitted_at,(SELECT string_agg(s.seat_label,', ' ORDER BY s.seat_id) FROM tickets t JOIN seats s USING(seat_id) WHERE t.booking_id=b.booking_id) seat_labels FROM bookings b JOIN users u ON u.user_id=b.customer_id LEFT JOIN admissions a USING(booking_id) " +
            (cid == null ? "" : "WHERE b.customer_id=? ") +
            "ORDER BY b.booking_id DESC LIMIT 200",
            cid == null ? new Object[] {} : new Object[] { cid }
        );
    }

    static Object state(User u) throws Exception {
        try (Connection c = Db.open()) {
            var out = map(
                "user",
                u,
                "movies",
                Db.rows(
                    c,
                    "SELECT * FROM movies WHERE (? OR active) ORDER BY movie_id",
                    !u.role().equals("CUSTOMER")
                ),
                "screenings",
                Db.rows(
                    c,
                    "SELECT s.*,m.title,m.poster,m.genre,m.runtime_minutes,24-(SELECT count(*) FROM tickets t WHERE t.screening_id=s.screening_id) remaining FROM screenings s JOIN movies m USING(movie_id) WHERE (? OR (s.active AND m.active AND s.starts_at>now())) ORDER BY s.starts_at",
                    !u.role().equals("CUSTOMER")
                )
            );
            if (u.role().equals("CUSTOMER")) out.put("bookings", bookingRows(c, u.id()));
            if (u.role().equals("ADMINISTRATOR")) {
                out.put(
                    "users",
                    Db.rows(
                        c,
                        "SELECT user_id,email,display_name,role,status,created_at FROM users ORDER BY user_id"
                    )
                );
                out.put(
                    "audits",
                    Db.rows(
                        c,
                        "SELECT a.*,u.display_name FROM audit_logs a JOIN users u USING(user_id) ORDER BY audit_id DESC LIMIT 150"
                    )
                );
                out.put(
                    "etlRuns",
                    Db.rows(c, "SELECT * FROM reporting.etl_runs ORDER BY run_id DESC LIMIT 20")
                );
                out.put("demoTools", env("ENABLE_DEMO_TOOLS", "false").equals("true"));
            }
            return out;
        }
    }

    static Object profile(User u, JsonObject j) throws Exception {
        return Db.tx(c -> {
            Db.exec(
                c,
                "UPDATE users SET display_name=? WHERE user_id=?",
                needed(j, "display_name"),
                u.id()
            );
            audit(c, u.id(), "UPDATE_PROFILE", "users", u.id());
            return map("message", "Profile updated");
        });
    }

    static Object movie(User u, JsonObject j) throws Exception {
        allow(u, "CINEMA_STAFF");
        String uploaded = null;
        if (j.has("image_base64")) {
            @SuppressWarnings("unchecked")
            var result = (Map<String, Object>) poster(u, j);
            uploaded = result.get("url").toString();
            j.addProperty("poster", uploaded);
        }
        try {
            return Db.tx(c -> {
                int runtime;
                try {
                    runtime = j.get("runtime_minutes").getAsBigDecimal().intValueExact();
                    if (runtime < 1 || runtime > 600) throw new Exception();
                } catch (Exception e) {
                    throw fail(400, "Runtime must be 1–600 whole minutes");
                }
                String poster = needed(j, "poster");
                String storage = env("SUPABASE_URL", "");
                if (
                    !Set.of("space", "letter", "city").contains(poster) &&
                    !(storage.startsWith("https://") &&
                        poster.startsWith(storage + "/storage/v1/object/public/"))
                ) throw fail(400, "Choose a built-in poster or upload one");
                long id;
                if (j.has("movie_id")) {
                    id = num(j, "movie_id");
                    Db.one(c, "SELECT * FROM movies WHERE movie_id=? FOR UPDATE", id);
                    Db.exec(
                        c,
                        "UPDATE movies SET title=?,genre=?,runtime_minutes=?,synopsis=?,poster=?,active=?,updated_at=now() WHERE movie_id=?",
                        needed(j, "title"),
                        needed(j, "genre"),
                        runtime,
                        needed(j, "synopsis"),
                        poster,
                        flag(j, "active"),
                        id
                    );
                } else id = Db.id(
                    c,
                    "INSERT INTO movies(title,genre,runtime_minutes,synopsis,poster,active) VALUES(?,?,?,?,?,?) RETURNING movie_id",
                    needed(j, "title"),
                    needed(j, "genre"),
                    runtime,
                    needed(j, "synopsis"),
                    poster,
                    flag(j, "active")
                );
                audit(c, u.id(), "SAVE_MOVIE", "movies", id);
                return map("message", "Movie saved", "movie_id", id);
            });
        } catch (Exception ex) {
            if (uploaded != null) removePoster(uploaded);
            throw ex;
        }
    }

    static void removePoster(String url) {
        try {
            String base = env("SUPABASE_URL", "") + "/storage/v1/object/public/";
            if (!url.startsWith(base)) return;
            String secret = env("SUPABASE_SERVICE_ROLE_KEY", "");
            var req = java.net.http.HttpRequest.newBuilder(
                java.net.URI.create(
                    env("SUPABASE_URL", "") + "/storage/v1/object/" + url.substring(base.length())
                )
            )
                .timeout(java.time.Duration.ofSeconds(20))
                .header("Authorization", "Bearer " + secret)
                .header("apikey", secret)
                .DELETE()
                .build();
            var res = java.net.http.HttpClient.newHttpClient().send(
                req,
                java.net.http.HttpResponse.BodyHandlers.discarding()
            );
            if (res.statusCode() / 100 != 2) System.err.println(
                "Poster cleanup needs retry: HTTP " + res.statusCode()
            );
        } catch (Exception ex) {
            System.err.println("Poster cleanup unavailable; check Storage for orphan files");
        }
    }

    static Object screening(User u, JsonObject j) throws Exception {
        allow(u, "CINEMA_STAFF");
        return Db.tx(c -> {
            Db.scalar(c, "SELECT pg_advisory_xact_lock(672139)");
            long mid = num(j, "movie_id");
            var m = Db.one(c, "SELECT * FROM movies WHERE movie_id=? AND active FOR SHARE", mid);
            Instant start;
            try {
                start = OffsetDateTime.parse(needed(j, "starts_at")).toInstant();
            } catch (Exception e) {
                throw fail(400, "Provide the screening start time with its timezone");
            }
            if (start.isBefore(Instant.now())) throw fail(
                400,
                "Create or edit future screenings only"
            );
            Instant end = start.plusSeconds(number(m, "runtime_minutes") * 60);
            BigDecimal p = price(j);
            long id;
            if (j.has("screening_id")) {
                id = num(j, "screening_id");
                var old = Db.one(c, "SELECT * FROM screenings WHERE screening_id=? FOR UPDATE", id);
                if (
                    Instant.parse(old.get("starts_at").toString()).isBefore(Instant.now())
                ) throw fail(409, "Past screening records are retained");
                if (
                    Db.id(c, "SELECT count(*) FROM bookings WHERE screening_id=?", id) > 0
                ) throw fail(409, "A booked screening cannot be edited or deactivated");
                Db.exec(
                    c,
                    "UPDATE screenings SET movie_id=?,starts_at=?,ends_at=?,ticket_price=?,active=?,updated_at=now() WHERE screening_id=?",
                    mid,
                    Timestamp.from(start),
                    Timestamp.from(end),
                    p,
                    flag(j, "active"),
                    id
                );
            } else id = Db.id(
                c,
                "INSERT INTO screenings(movie_id,starts_at,ends_at,ticket_price,active) VALUES(?,?,?,?,?) RETURNING screening_id",
                mid,
                Timestamp.from(start),
                Timestamp.from(end),
                p,
                flag(j, "active")
            );
            audit(c, u.id(), "SAVE_SCREENING", "screenings", id);
            return map("message", "Screening saved", "screening_id", id);
        });
    }

    static Map<String, Object> available(Connection c, long sid) throws Exception {
        var s = Db.one(
            c,
            "SELECT s.*,m.title,m.poster,m.active movie_active FROM screenings s JOIN movies m USING(movie_id) WHERE screening_id=?",
            sid
        );
        return map(
            "screening",
            s,
            "seats",
            Db.rows(
                c,
                "SELECT s.*,EXISTS(SELECT 1 FROM tickets t WHERE t.seat_id=s.seat_id AND t.screening_id=?) booked FROM seats s ORDER BY seat_id",
                sid
            )
        );
    }

    static Object availability(User u, long sid) throws Exception {
        try (Connection c = Db.open()) {
            return available(c, sid);
        }
    }

    static TreeSet<Integer> seatIds(JsonObject j) {
        var ids = new TreeSet<Integer>();
        try {
            JsonArray seats = j.getAsJsonArray("seats");
            if (seats == null || seats.isEmpty() || seats.size() > 24) throw new Exception();
            for (var x : seats) {
                int n = x.getAsBigDecimal().intValueExact();
                if (n < 1 || n > 24 || !ids.add(n)) throw new Exception();
            }
            return ids;
        } catch (Exception e) {
            throw fail(400, "Select 1–24 distinct valid seats");
        }
    }

    static Map<String, Object> quoteIn(Connection c, long sid, TreeSet<Integer> seats, boolean lock)
        throws Exception {
        var s = Db.one(
            c,
            "SELECT s.*,m.title,m.active movie_active FROM screenings s JOIN movies m USING(movie_id) WHERE screening_id=?" +
            (lock ? " FOR UPDATE OF s FOR SHARE OF m" : ""),
            sid
        );
        if (
            !Boolean.TRUE.equals(s.get("active")) ||
            !Boolean.TRUE.equals(s.get("movie_active")) ||
            !Instant.parse(s.get("starts_at").toString()).isAfter(Instant.now())
        ) throw fail(409, "This screening is no longer available");
        for (int id : seats)
            if (
                Db.id(
                    c,
                    "SELECT count(*) FROM tickets WHERE screening_id=? AND seat_id=?",
                    sid,
                    id
                ) >
                0
            ) throw fail(409, "A selected seat was booked. Choose from the refreshed seat map.");
        BigDecimal total = Db.money(s.get("ticket_price")).multiply(
            BigDecimal.valueOf(seats.size())
        );
        String signature = hash(
            sid +
            ":" +
            seats +
            ":" +
            s.get("title") +
            ":" +
            s.get("starts_at") +
            ":" +
            s.get("ends_at") +
            ":" +
            s.get("ticket_price")
        );
        return map("screening", s, "seats", seats, "total", total, "signature", signature);
    }

    static Object quote(User u, JsonObject j) throws Exception {
        allow(u, "CUSTOMER");
        try (Connection c = Db.open()) {
            return quoteIn(c, num(j, "screening_id"), seatIds(j), false);
        }
    }

    static Object book(User u, JsonObject j) throws Exception {
        allow(u, "CUSTOMER");
        String key = needed(j, "operation_key"),
            signature = needed(j, "signature");
        if (!key.matches("[A-Za-z0-9_-]{8,120}")) throw fail(400, "Invalid operation key");
        long sid = num(j, "screening_id");
        var seats = seatIds(j);
        String fp = hash(sid + ":" + seats + ":" + signature);
        return Db.tx(c -> {
            Db.scalar(c, "SELECT pg_advisory_xact_lock_shared(672141)");
            Db.scalar(c, "SELECT pg_advisory_xact_lock(hashtextextended(?,0))", u.id() + ":" + key);
            var old = Db.rows(
                c,
                "SELECT * FROM bookings WHERE customer_id=? AND operation_key=?",
                u.id(),
                key
            );
            if (!old.isEmpty()) {
                if (!old.getFirst().get("payload_hash").equals(fp)) throw fail(
                    409,
                    "Operation key already used for different booking details"
                );
                return map("message", "Booking already confirmed", "booking", old.getFirst());
            }
            var q = quoteIn(c, sid, seats, true);
            if (!signature.equals(q.get("signature"))) throw fail(
                409,
                "Screening details changed. Review the updated total."
            );
            @SuppressWarnings("unchecked")
            var s = (Map<String, Object>) q.get("screening");
            long id = Db.id(
                c,
                "INSERT INTO bookings(reference,customer_id,screening_id,operation_key,payload_hash,title_snapshot,starts_at_snapshot,ends_at_snapshot,unit_price_snapshot,quantity,total) VALUES(?,?,?,?,?,?,?,?,?,?,?) RETURNING booking_id",
                "CIN-" +
                UUID.randomUUID()
                    .toString()
                    .replace("-", "")
                    .substring(0, 16)
                    .toUpperCase(Locale.ROOT),
                u.id(),
                sid,
                key,
                fp,
                s.get("title"),
                Timestamp.from(Instant.parse(s.get("starts_at").toString())),
                Timestamp.from(Instant.parse(s.get("ends_at").toString())),
                s.get("ticket_price"),
                seats.size(),
                q.get("total")
            );
            for (int seat : seats)
                Db.exec(
                    c,
                    "INSERT INTO tickets(booking_id,screening_id,seat_id) VALUES(?,?,?)",
                    id,
                    sid,
                    seat
                );
            Db.exec(c, "INSERT INTO payments(booking_id,amount) VALUES(?,?)", id, q.get("total"));
            audit(c, u.id(), "CONFIRM_BOOKING", "bookings", id);
            return map(
                "message",
                "Booking confirmed. Simulated payment recorded.",
                "booking",
                Db.one(c, "SELECT * FROM bookings WHERE booking_id=?", id)
            );
        });
    }

    static Object verify(User u, JsonObject j) throws Exception {
        allow(u, "CINEMA_STAFF");
        try (Connection c = Db.open()) {
            return map(
                "booking",
                Db.one(
                    c,
                    "SELECT b.*,u.display_name customer_name,a.admitted_at,(SELECT string_agg(s.seat_label,', ' ORDER BY s.seat_id) FROM tickets t JOIN seats s USING(seat_id) WHERE t.booking_id=b.booking_id) seat_labels FROM bookings b JOIN users u ON u.user_id=b.customer_id LEFT JOIN admissions a USING(booking_id) WHERE b.reference=?",
                    needed(j, "reference").toUpperCase(Locale.ROOT)
                )
            );
        }
    }

    static Object admit(User u, JsonObject j) throws Exception {
        allow(u, "CINEMA_STAFF");
        return Db.tx(c -> {
            long id = num(j, "booking_id");
            var b = Db.one(c, "SELECT * FROM bookings WHERE booking_id=?", id);
            if (
                Instant.parse(b.get("ends_at_snapshot").toString()).isBefore(Instant.now())
            ) throw fail(409, "This screening has already ended");
            if (
                Db.exec(
                    c,
                    "INSERT INTO admissions(booking_id,staff_id) VALUES(?,?) ON CONFLICT(booking_id) DO NOTHING",
                    id,
                    u.id()
                ) ==
                0
            ) throw fail(409, "Already admitted. Do not admit again.");
            audit(c, u.id(), "RECORD_ADMISSION", "bookings", id);
            return map("message", "Admission recorded");
        });
    }

    static Object users(User u, JsonObject j) throws Exception {
        allow(u, "ADMINISTRATOR");
        return Db.tx(c -> {
            Db.scalar(c, "SELECT pg_advisory_xact_lock(672140)");
            long id = num(j, "user_id");
            var old = Db.one(c, "SELECT * FROM users WHERE user_id=? FOR UPDATE", id);
            String action = needed(j, "action");
            if (action.equals("password")) {
                Db.exec(
                    c,
                    "UPDATE users SET password_hash=? WHERE user_id=?",
                    BCrypt.hashpw(password(j), BCrypt.gensalt(12)),
                    id
                );
            } else if (action.equals("status")) {
                if (id == u.id()) throw fail(
                    409,
                    "You cannot deactivate your own Administrator account"
                );
                String status = needed(j, "status");
                if (!Set.of("ACTIVE", "INACTIVE").contains(status)) throw fail(
                    400,
                    "Choose ACTIVE or INACTIVE"
                );
                protectAdmin(c, old);
                Db.exec(c, "UPDATE users SET status=? WHERE user_id=?", status, id);
            } else if (action.equals("role")) {
                String role = needed(j, "role");
                if (
                    id == u.id() ||
                    old.get("role").equals("CUSTOMER") ||
                    !old.get("status").equals("ACTIVE") ||
                    !Set.of("CINEMA_STAFF", "ADMINISTRATOR").contains(role)
                ) throw fail(409, "Choose an active staff account and a staff role");
                protectAdmin(c, old);
                Db.exec(c, "UPDATE users SET role=? WHERE user_id=?", role, id);
            } else throw fail(400, "Unknown account action");
            Db.exec(c, "DELETE FROM sessions WHERE user_id=?", id);
            audit(c, u.id(), "ACCOUNT_" + action.toUpperCase(Locale.ROOT), "users", id);
            return map("message", "Account updated");
        });
    }

    static void protectAdmin(Connection c, Map<String, Object> old) throws Exception {
        if (
            old.get("role").equals("ADMINISTRATOR") &&
            old.get("status").equals("ACTIVE") &&
            Db.id(c, "SELECT count(*) FROM users WHERE role='ADMINISTRATOR' AND status='ACTIVE'") <=
            1
        ) throw fail(409, "Keep at least one active Administrator");
    }

    static Object reports(User u, String query) throws Exception {
        allow(u, "ADMINISTRATOR");
        Map<String, String> args = new HashMap<>();
        if (query != null) for (String pair : query.split("&")) {
            String[] p = pair.split("=", 2);
            if (p.length == 2) args.put(
                p[0],
                java.net.URLDecoder.decode(p[1], java.nio.charset.StandardCharsets.UTF_8)
            );
        }
        LocalDate from = LocalDate.parse(
                args.getOrDefault(
                    "from",
                    LocalDate.now(ZoneId.of("Asia/Manila")).minusDays(30).toString()
                )
            ),
            to = LocalDate.parse(
                args.getOrDefault(
                    "to",
                    LocalDate.now(ZoneId.of("Asia/Manila")).plusDays(7).toString()
                )
            );
        if (to.isBefore(from)) throw fail(400, "End date must follow start date");
        try (Connection c = Db.open()) {
            var a = java.sql.Date.valueOf(from);
            var b = java.sql.Date.valueOf(to);
            return map(
                "from",
                from.toString(),
                "to",
                to.toString(),
                "detailed",
                Db.rows(
                    c,
                    "SELECT b.reference,b.title_snapshot,b.quantity,b.total,b.created_at,u.display_name FROM bookings b JOIN users u ON u.user_id=b.customer_id WHERE b.created_at::date BETWEEN ? AND ? ORDER BY b.booking_id DESC",
                    a,
                    b
                ),
                "summary",
                Db.rows(
                    c,
                    "SELECT title_snapshot,sum(quantity) tickets,sum(total) sales FROM bookings WHERE created_at::date BETWEEN ? AND ? GROUP BY title_snapshot ORDER BY title_snapshot",
                    a,
                    b
                ),
                "exceptions",
                Db.rows(
                    c,
                    "SELECT s.screening_id,m.title,s.starts_at,s.ends_at,24-count(t.ticket_id) remaining FROM screenings s JOIN movies m USING(movie_id) LEFT JOIN tickets t USING(screening_id) WHERE s.active AND s.starts_at>now() AND s.starts_at::date BETWEEN ? AND ? GROUP BY s.screening_id,m.title HAVING 24-count(t.ticket_id)<=2 ORDER BY s.starts_at",
                    a,
                    b
                ),
                "mart",
                Db.rows(
                    c,
                    "SELECT f.date_key,m.title_snapshot,count(*) tickets,sum(f.amount) sales FROM reporting.fact_ticket_sales f JOIN reporting.dim_movie m USING(movie_key) WHERE f.date_key BETWEEN ? AND ? GROUP BY f.date_key,m.title_snapshot ORDER BY f.date_key",
                    a,
                    b
                )
            );
        }
    }

    static Object salesSummary(User u, String query) throws Exception {
        allow(u, "ADMINISTRATOR");
        var args = new HashMap<String, String>();
        if (query != null) for (String pair : query.split("&")) {
            var p = pair.split("=", 2);
            if (p.length == 2) args.put(
                p[0],
                java.net.URLDecoder.decode(p[1], java.nio.charset.StandardCharsets.UTF_8)
            );
        }
        var today = LocalDate.now(ZoneId.of("Asia/Manila"));
        int year = Integer.parseInt(args.getOrDefault("year", "" + today.getYear())),
            month = Integer.parseInt(args.getOrDefault("month", "" + today.getMonthValue()));
        if (year < 1900 || year > 9999) throw fail(400, "Choose a year from 1900 to 9999");
        var start = LocalDate.of(year, month, 1);
        var end = start.plusMonths(1);
        try (Connection c = Db.open()) {
            return map(
                "year",
                year,
                "month",
                month,
                "daily",
                Db.rows(
                    c,
                    "SELECT (b.created_at AT TIME ZONE 'Asia/Manila')::date booking_day,s.movie_id,b.title_snapshot,sum(b.quantity) tickets,sum(b.total) revenue,count(*) bookings FROM bookings b JOIN screenings s USING(screening_id) WHERE b.created_at>=? AND b.created_at<? GROUP BY 1,2,3 ORDER BY 1,2,3",
                    Timestamp.from(start.atStartOfDay(ZoneId.of("Asia/Manila")).toInstant()),
                    Timestamp.from(end.atStartOfDay(ZoneId.of("Asia/Manila")).toInstant())
                )
            );
        }
    }

    static Object etl(User u) throws Exception {
        allow(u, "ADMINISTRATOR");
        return Db.tx(c -> {
            Db.scalar(c, "SELECT pg_advisory_xact_lock(672141)");
            long source = Db.id(c, "SELECT count(*) FROM tickets");
            BigDecimal total = Db.money(
                Db.scalar(c, "SELECT coalesce(sum(total),0) FROM bookings")
            );
            long run = Db.id(
                c,
                "INSERT INTO reporting.etl_runs(actor_id,ticket_count,sales_total,reconciled) VALUES(?,?,?,false) RETURNING run_id",
                u.id(),
                source,
                total
            );
            Db.exec(
                c,
                "INSERT INTO reporting.dim_movie(title_snapshot) SELECT DISTINCT title_snapshot FROM bookings ON CONFLICT DO NOTHING"
            );
            Db.exec(
                c,
                "INSERT INTO reporting.dim_date SELECT DISTINCT created_at::date,extract(year FROM created_at)::int,extract(month FROM created_at)::int FROM bookings ON CONFLICT DO NOTHING"
            );
            Db.exec(
                c,
                "INSERT INTO reporting.fact_ticket_sales SELECT t.ticket_id,b.booking_id,m.movie_key,b.created_at::date,b.unit_price_snapshot,? FROM tickets t JOIN bookings b USING(booking_id) JOIN reporting.dim_movie m ON m.title_snapshot=b.title_snapshot ON CONFLICT(source_ticket_id) DO UPDATE SET run_id=EXCLUDED.run_id",
                run
            );
            if (
                source != Db.id(c, "SELECT count(*) FROM reporting.fact_ticket_sales") ||
                total.compareTo(
                    Db.money(
                        Db.scalar(
                            c,
                            "SELECT coalesce(sum(amount),0) FROM reporting.fact_ticket_sales"
                        )
                    )
                ) !=
                0
            ) throw fail(409, "Data mart did not reconcile");
            Db.exec(c, "UPDATE reporting.etl_runs SET reconciled=true WHERE run_id=?", run);
            audit(c, u.id(), "LOAD_DATA_MART", "etl_runs", run);
            return map(
                "message",
                "Sales data mart loaded and reconciled",
                "tickets",
                source,
                "sales",
                total
            );
        });
    }

    static Object rollback(User u) throws Exception {
        allow(u, "ADMINISTRATOR");
        if (!env("ENABLE_DEMO_TOOLS", "false").equals("true")) throw fail(
            403,
            "Demonstration tools are disabled"
        );
        return Db.tx(c -> {
            Db.exec(c, "LOCK TABLE movies IN SHARE ROW EXCLUSIVE MODE");
            long before = Db.id(c, "SELECT count(*) FROM movies");
            Savepoint sp = c.setSavepoint();
            try {
                Db.exec(
                    c,
                    "INSERT INTO movies(title,genre,runtime_minutes,synopsis) VALUES(?,?,90,'Temporary rollback demonstration')",
                    "ROLLBACK-" + UUID.randomUUID(),
                    "Demo"
                );
                throw new IllegalStateException("Controlled failure after write");
            } catch (IllegalStateException ex) {
                c.rollback(sp);
            }
            long after = Db.id(c, "SELECT count(*) FROM movies");
            return map(
                "message",
                "Temporary record rolled back",
                "before",
                before,
                "after",
                after,
                "verified",
                before == after
            );
        });
    }

    static Object poster(User u, JsonObject j) throws Exception {
        allow(u, "CINEMA_STAFF");
        String url = env("SUPABASE_URL", ""),
            secret = env("SUPABASE_SERVICE_ROLE_KEY", "");
        if (url.isBlank() || secret.isBlank()) throw fail(
            409,
            "Poster uploads need Supabase Storage configuration. Built-in posters remain available."
        );
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(text(j, "image_base64"));
        } catch (Exception e) {
            throw fail(400, "Invalid poster image");
        }
        if (bytes.length > 150000) throw fail(400, "Poster must be at most 150 KB");
        String type = needed(j, "content_type");
        boolean png =
            bytes.length > 8 &&
            bytes[0] == (byte) 137 &&
            bytes[1] == 80 &&
            bytes[2] == 78 &&
            bytes[3] == 71;
        boolean jpeg =
            bytes.length > 3 &&
            bytes[0] == (byte) 255 &&
            bytes[1] == (byte) 216 &&
            bytes[2] == (byte) 255;
        if (!(png && type.equals("image/png")) && !(jpeg && type.equals("image/jpeg"))) throw fail(
            400,
            "Upload a PNG or JPEG poster"
        );
        String path =
            env("SUPABASE_POSTER_BUCKET", "posters") +
            "/" +
            UUID.randomUUID() +
            (png ? ".png" : ".jpg");
        var request = java.net.http.HttpRequest.newBuilder(
            java.net.URI.create(url + "/storage/v1/object/" + path)
        )
            .timeout(java.time.Duration.ofSeconds(30))
            .header("Authorization", "Bearer " + secret)
            .header("apikey", secret)
            .header("Content-Type", type)
            .POST(java.net.http.HttpRequest.BodyPublishers.ofByteArray(bytes))
            .build();
        var response = java.net.http.HttpClient.newHttpClient().send(
            request,
            java.net.http.HttpResponse.BodyHandlers.discarding()
        );
        if (response.statusCode() / 100 != 2) throw fail(
            502,
            "Poster upload failed. Check Storage configuration."
        );
        return map("url", url + "/storage/v1/object/public/" + path, "message", "Poster uploaded");
    }
}
