package com.obrero;

import com.google.gson.*;
import com.sun.net.httpserver.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.mindrot.jbcrypt.BCrypt;

public final class App {

    static final Gson JSON = new GsonBuilder().disableHtmlEscaping().create();
    static final SecureRandom RANDOM = new SecureRandom();
    static final Map<String, Session> SESSIONS = new ConcurrentHashMap<>();

    record Session(long userId, String csrf, Instant until) {}

    record User(long id, String role, String name, String email, long customerId) {}

    static final class Failure extends RuntimeException {

        final int status;

        Failure(int s, String m) {
            super(m);
            status = s;
        }
    }

    static Failure fail(int s, String m) {
        return new Failure(s, m);
    }

    static String env(String k, String d) {
        String v = System.getenv(k);
        return v == null || v.isBlank() ? d : v;
    }

    static String required(String k) {
        String v = System.getenv(k);
        if (v == null || v.isBlank()) throw new IllegalStateException(
            "Set environment variable " + k
        );
        return v;
    }

    static String token() {
        byte[] b = new byte[32];
        RANDOM.nextBytes(b);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
    }

    static String hash(String s) {
        try {
            return HexFormat.of().formatHex(
                MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8))
            );
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    static String text(JsonObject j, String key) {
        return j.has(key) && !j.get(key).isJsonNull() ? j.get(key).getAsString().trim() : "";
    }

    static String needed(JsonObject j, String key) {
        String v = text(j, key);
        if (v.isEmpty() || v.length() > 500) throw fail(
            400,
            "Provide a valid " + key.replace('_', ' ')
        );
        return v;
    }

    static long num(JsonObject j, String key) {
        try {
            long v = j.get(key).getAsBigDecimal().longValueExact();
            if (v <= 0) throw new Exception();
            return v;
        } catch (Exception e) {
            throw fail(400, "Invalid " + key);
        }
    }

    static void allow(User u, String... roles) {
        if (u == null || !Set.of(roles).contains(u.role)) throw fail(
            403,
            "Your role cannot perform this action"
        );
    }

    static String password(JsonObject j) {
        String p = j.has("password") && !j.get("password").isJsonNull()
            ? j.get("password").getAsString()
            : "";
        int bytes = p.getBytes(StandardCharsets.UTF_8).length;
        if (p.length() < 8 || bytes > 72) throw fail(
            400,
            "Use a password with at least 8 characters and at most 72 UTF-8 bytes"
        );
        return p;
    }

    static String email(JsonObject j) {
        String s = needed(j, "email").toLowerCase(Locale.ROOT);
        if (!s.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+")) throw fail(
            400,
            "Enter a valid email address"
        );
        return s;
    }

    static Map<String, Object> map(Object... xs) {
        var m = new LinkedHashMap<String, Object>();
        for (int i = 0; i < xs.length; i += 2) m.put(xs[i].toString(), xs[i + 1]);
        return m;
    }

    static String cookie(HttpExchange x) {
        String c = x.getRequestHeaders().getFirst("Cookie");
        if (c != null) for (String part : c.split(";")) {
            String[] p = part.trim().split("=", 2);
            if (p.length == 2 && p[0].equals("cinema_session")) return p[1];
        }
        return "";
    }

    static void send(HttpExchange x, int status, Object value) throws Exception {
        byte[] b = JSON.toJson(value).getBytes(StandardCharsets.UTF_8);
        x.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        x.getResponseHeaders().set("Cache-Control", "no-store");
        x.sendResponseHeaders(status, b.length);
        x.getResponseBody().write(b);
        x.close();
    }

    static JsonObject body(HttpExchange x) throws Exception {
        String ct = Optional.ofNullable(x.getRequestHeaders().getFirst("Content-Type")).orElse("");
        if (!ct.startsWith("application/json")) throw fail(415, "Send JSON");
        byte[] b = x.getRequestBody().readNBytes(262145);
        if (b.length > 262144) throw fail(413, "Request too large");
        try {
            return JsonParser.parseString(new String(b, StandardCharsets.UTF_8)).getAsJsonObject();
        } catch (Exception e) {
            throw fail(400, "Invalid JSON request");
        }
    }

    static User current(Connection c, HttpExchange x, boolean requireCsrf) throws Exception {
        var rows = Db.rows(
            c,
            "SELECT u.*,s.csrf_token FROM sessions s JOIN users u USING(user_id) WHERE s.token_hash=? AND s.expires_at>now() AND u.status='ACTIVE'",
            hash(cookie(x))
        );
        if (rows.isEmpty()) throw fail(401, "Please sign in");
        var r = rows.getFirst();
        if (
            requireCsrf &&
            !MessageDigest.isEqual(
                r.get("csrf_token").toString().getBytes(StandardCharsets.UTF_8),
                Optional.ofNullable(x.getRequestHeaders().getFirst("X-CSRF-Token"))
                    .orElse("")
                    .getBytes(StandardCharsets.UTF_8)
            )
        ) throw fail(403, "Refresh your session before continuing");
        return new User(
            Db.number(r.get("user_id")),
            r.get("role").toString(),
            r.get("display_name").toString(),
            r.get("email").toString(),
            0
        );
    }

    static void sessionCookie(HttpExchange x, String value, int seconds) {
        x
            .getResponseHeaders()
            .add(
                "Set-Cookie",
                "cinema_session=" +
                value +
                "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
                seconds +
                (env("COOKIE_SECURE", "false").equals("true") ? "; Secure" : "")
            );
    }

    static Object login(HttpExchange x, JsonObject j) throws Exception {
        try (Connection c = Db.open()) {
            String e = email(j);
            var rs = Db.rows(c, "SELECT * FROM users WHERE email=?", e);
            // Always verify a bcrypt hash to reduce account-enumeration timing differences.
            String stored = rs.isEmpty()
                ? DUMMY_HASH
                : rs.getFirst().get("password_hash").toString();
            String supplied = j.has("password") && !j.get("password").isJsonNull()
                ? j.get("password").getAsString()
                : "";
            boolean ok =
                supplied.getBytes(StandardCharsets.UTF_8).length <= 72 &&
                BCrypt.checkpw(supplied, stored);
            if (!ok || rs.isEmpty()) throw fail(401, "Email or password is incorrect");
            var r = rs.getFirst();
            if (!r.get("status").equals("ACTIVE")) throw fail(
                403,
                "This account is inactive. Contact the Administrator."
            );
            String t = token(),
                csrf = token();
            Db.exec(
                c,
                "INSERT INTO sessions(token_hash,user_id,csrf_token,expires_at) VALUES(?,?,?,now()+interval '8 hours')",
                hash(t),
                r.get("user_id"),
                csrf
            );
            sessionCookie(x, t, 28800);
            return map("csrf", csrf, "message", "Signed in");
        }
    }

    static final String DUMMY_HASH = BCrypt.hashpw("not-an-account-password", BCrypt.gensalt(12));

    static Object register(JsonObject j, User actor) throws Exception {
        String e = email(j),
            p = password(j),
            name = needed(j, "display_name"),
            requested = text(j, "role");
        if (actor == null) {
            if (!requested.isBlank() && !requested.equals("CUSTOMER")) throw fail(
                400,
                "Only customers can register. Staff accounts are created by an Administrator."
            );
            requested = "CUSTOMER";
        } else {
            allow(actor, "ADMINISTRATOR");
            if (!requested.equals("CINEMA_STAFF")) throw fail(
                400,
                "Create a Cinema Staff account only"
            );
        }
        final String role = requested,
            hashed = BCrypt.hashpw(p, BCrypt.gensalt(12));
        return Db.tx(c -> {
            Object inserted = Db.scalar(
                c,
                "INSERT INTO users(email,display_name,password_hash,role,status) VALUES(?,?,?,?,'ACTIVE') ON CONFLICT (email) DO NOTHING RETURNING user_id",
                e,
                name,
                hashed,
                role
            );
            if (inserted == null) throw fail(
                409,
                actor == null
                    ? "Account already exists. Please sign in."
                    : "Account already exists. Use a different email."
            );
            long id = Db.number(inserted);
            Cinema.audit(
                c,
                actor == null ? id : actor.id(),
                actor == null ? "REGISTER" : "CREATE_STAFF",
                "users",
                id
            );
            return map(
                "message",
                actor == null ? "Account created. You can sign in." : "Staff account created."
            );
        });
    }

    static void api(HttpExchange x) {
        try {
            x.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
            x.getResponseHeaders().set("Referrer-Policy", "same-origin");
            String path = x.getRequestURI().getPath(),
                method = x.getRequestMethod();
            if (method.equals("GET") && path.equals("/api/health")) {
                try (Connection c = Db.open()) {
                    Db.scalar(c, "SELECT 1");
                }
                send(x, 200, map("status", "ok"));
                return;
            }
            JsonObject j = method.equals("GET") ? new JsonObject() : body(x);
            if (method.equals("POST") && path.equals("/api/login")) {
                send(x, 200, login(x, j));
                return;
            }
            if (method.equals("POST") && path.equals("/api/register")) {
                send(x, 201, register(j, null));
                return;
            }
            User u;
            try (Connection c = Db.open()) {
                u = current(c, x, !method.equals("GET"));
            }
            Object out;
            if (method.equals("GET")) out = switch (path) {
                case "/api/me" -> {
                    try (Connection c = Db.open()) {
                        yield map(
                            "user",
                            u,
                            "csrf",
                            Db.scalar(
                                c,
                                "SELECT csrf_token FROM sessions WHERE token_hash=?",
                                hash(cookie(x))
                            )
                        );
                    }
                }
                case "/api/state" -> Cinema.state(u);
                case "/api/sales-summary" -> Cinema.salesSummary(
                    u,
                    x.getRequestURI().getRawQuery()
                );
                case "/api/reports" -> Cinema.reports(u, x.getRequestURI().getRawQuery());
                default -> {
                    if (path.matches("/api/screenings/\\d+")) yield Cinema.availability(
                        u,
                        Long.parseLong(path.substring(path.lastIndexOf('/') + 1))
                    );
                    throw fail(404, "Route not found");
                }
            };
            else if (method.equals("POST")) out = switch (path) {
                case "/api/logout" -> {
                    try (Connection c = Db.open()) {
                        Db.exec(c, "DELETE FROM sessions WHERE token_hash=?", hash(cookie(x)));
                    }
                    sessionCookie(x, "", 0);
                    yield map("message", "Signed out");
                }
                case "/api/profile" -> Cinema.profile(u, j);
                case "/api/movies" -> Cinema.movie(u, j);
                case "/api/screenings" -> Cinema.screening(u, j);
                case "/api/quote" -> Cinema.quote(u, j);
                case "/api/bookings" -> Cinema.book(u, j);
                case "/api/verify" -> Cinema.verify(u, j);
                case "/api/admit" -> Cinema.admit(u, j);
                case "/api/staff" -> register(j, u);
                case "/api/users" -> Cinema.users(u, j);
                case "/api/etl" -> Cinema.etl(u);
                case "/api/demo/rollback" -> Cinema.rollback(u);
                case "/api/posters" -> Cinema.poster(u, j);
                default -> throw fail(404, "Route not found");
            };
            else throw fail(405, "Method not allowed");
            send(x, 200, out);
        } catch (Failure e) {
            safeError(x, e.status, e.getMessage());
        } catch (IllegalArgumentException | java.time.DateTimeException e) {
            safeError(x, 400, "One or more supplied values are invalid");
        } catch (SQLException e) {
            String state = e.getSQLState();
            System.err.println("SQL operation failed: " + state + " " + e.getMessage());
            safeError(
                x,
                state != null && state.startsWith("23") ? 409 : 500,
                state != null && state.startsWith("23")
                    ? "The change conflicts with an existing record or a database integrity rule. Nothing was saved."
                    : "Database operation failed. Nothing was saved."
            );
        } catch (Exception e) {
            e.printStackTrace();
            safeError(x, 500, "The operation could not be completed. Nothing was saved.");
        }
    }

    static void safeError(HttpExchange x, int code, String msg) {
        try {
            send(x, code, map("error", msg));
        } catch (Exception ignored) {
            x.close();
        }
    }

    static void file(HttpExchange x) {
        try {
            Path base = Path.of(env("STATIC_DIR", "frontend/dist")).toAbsolutePath().normalize();
            String p = URLDecoder.decode(x.getRequestURI().getPath(), StandardCharsets.UTF_8);
            Path f = base.resolve(p.substring(1)).normalize();
            if (!f.startsWith(base)) {
                x.sendResponseHeaders(403, -1);
                x.close();
                return;
            }
            if (!Files.isRegularFile(f)) f = base.resolve("index.html");
            if (!Files.isRegularFile(f)) {
                safeError(x, 503, "Build the TypeScript frontend first");
                return;
            }
            String n = f.toString();
            String ct = n.endsWith(".png")
                ? "image/png"
                : n.endsWith(".jpg")
                    ? "image/jpeg"
                    : n.endsWith(".js")
                        ? "text/javascript"
                        : n.endsWith(".css")
                            ? "text/css"
                            : n.endsWith(".svg") ? "image/svg+xml" : "text/html; charset=utf-8";
            byte[] data = Files.readAllBytes(f);
            x.getResponseHeaders().set("Content-Type", ct);
            x.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
            x
                .getResponseHeaders()
                .set(
                    "Content-Security-Policy",
                    "default-src 'self'; img-src 'self' data: https://*.supabase.co; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; media-src 'self' blob:; frame-ancestors 'none'"
                );
            x.sendResponseHeaders(200, data.length);
            x.getResponseBody().write(data);
            x.close();
        } catch (Exception e) {
            safeError(x, 500, "Unable to load application");
        }
    }

    public static void main(String[] args) throws Exception {
        required("DB_PASSWORD");
        if (env("SEED_DEMO", "true").equals("true")) Cinema.seed();
        HttpServer server = HttpServer.create(
            new InetSocketAddress(
                env("BIND_ADDRESS", "127.0.0.1"),
                Integer.parseInt(env("PORT", "8080"))
            ),
            128
        );
        server.createContext("/api/", App::api);
        server.createContext("/", App::file);
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        server.start();
        System.out.println("Obrero Cinema is listening on port " + server.getAddress().getPort());
    }
}
