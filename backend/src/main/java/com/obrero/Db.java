package com.obrero;

import java.math.BigDecimal;
import java.sql.*;
import java.util.*;

final class Db {

    static Connection open() throws SQLException {
        Connection c = DriverManager.getConnection(
            App.env("DB_URL", "jdbc:postgresql://localhost:5432/cinema"),
            App.env("DB_USER", "cinema_app"),
            App.required("DB_PASSWORD")
        );
        try (Statement s = c.createStatement()) {
            s.execute("SET TIME ZONE 'Asia/Manila'");
            s.execute("SET search_path=cinema,public");
            s.execute("SET statement_timeout='20s'");
        }
        return c;
    }

    static void bind(PreparedStatement s, Object... args) throws SQLException {
        for (int i = 0; i < args.length; i++) s.setObject(i + 1, args[i]);
    }

    static List<Map<String, Object>> rows(Connection c, String sql, Object... args)
        throws SQLException {
        try (PreparedStatement s = c.prepareStatement(sql)) {
            bind(s, args);
            try (ResultSet r = s.executeQuery()) {
                var out = new ArrayList<Map<String, Object>>();
                var m = r.getMetaData();
                while (r.next()) {
                    var row = new LinkedHashMap<String, Object>();
                    for (int i = 1; i <= m.getColumnCount(); i++) {
                        Object v = r.getObject(i);
                        if (v instanceof java.sql.Timestamp ts) v = ts.toInstant().toString();
                        else if (
                            v instanceof java.sql.Date ||
                            v instanceof java.time.temporal.TemporalAccessor
                        ) v = v.toString();
                        if (v instanceof org.postgresql.util.PGobject p) v = App.JSON.fromJson(
                            p.getValue(),
                            Object.class
                        );
                        row.put(m.getColumnLabel(i), v);
                    }
                    out.add(row);
                }
                return out;
            }
        }
    }

    static Map<String, Object> one(Connection c, String sql, Object... args) throws SQLException {
        var all = rows(c, sql, args);
        if (all.isEmpty()) throw App.fail(404, "Record not found");
        return all.getFirst();
    }

    static Object scalar(Connection c, String sql, Object... args) throws SQLException {
        var out = rows(c, sql, args);
        return out.isEmpty() ? null : out.getFirst().values().iterator().next();
    }

    static long id(Connection c, String sql, Object... args) throws SQLException {
        return ((Number) scalar(c, sql, args)).longValue();
    }

    static int exec(Connection c, String sql, Object... args) throws SQLException {
        try (PreparedStatement s = c.prepareStatement(sql)) {
            bind(s, args);
            return s.executeUpdate();
        }
    }

    static BigDecimal money(Object v) {
        return v == null ? BigDecimal.ZERO : new BigDecimal(v.toString());
    }

    static long number(Object v) {
        return v == null ? 0 : ((Number) v).longValue();
    }

    interface Work<T> {
        T run(Connection c) throws Exception;
    }

    static <T> T tx(Work<T> w) throws Exception {
        try (Connection c = open()) {
            c.setAutoCommit(false);
            try {
                T v = w.run(c);
                c.commit();
                return v;
            } catch (Exception e) {
                c.rollback();
                throw e;
            }
        }
    }
}
