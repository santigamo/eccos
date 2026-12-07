import type { Database } from "bun:sqlite";

type Param = string | number | null;

/**
 * Gives a bun:sqlite database the D1 statement shape the console's own SQL uses
 * (`prepare(sql).bind(...)` then `first`, `all` or `run`, and `batch`), so an auth
 * instance built through `authConfigFromEnv` and the console's queries share one
 * database in tests. Kysely keeps using the bun statement underneath, and `batch`
 * is hidden from `in`: Better Auth would otherwise take the database for D1.
 */
export function withD1Statements(db: Database): Database {
  const prepare = db.prepare.bind(db);
  const bound = (sql: string, params: Param[]) => ({
    sql,
    params,
    first: async () => db.query(sql).get(...params) ?? null,
    all: async () => ({ results: db.query(sql).all(...params) }),
    run: async () => ({ meta: { changes: db.query(sql).run(...params).changes } }),
  });
  db.prepare = ((sql: string) => Object.assign(prepare(sql), { bind: (...params: Param[]) => bound(sql, params) })) as typeof db.prepare;
  const batch = async (statements: ReturnType<typeof bound>[]) =>
    db.transaction(() =>
      statements.map((s) =>
        /^\s*select/i.test(s.sql)
          ? { results: db.query(s.sql).all(...s.params) }
          : { results: [], meta: { changes: db.query(s.sql).run(...s.params).changes } },
      ),
    )();
  return new Proxy(db, {
    get: (target, key) => {
      if (key === "batch") return batch;
      const value = Reflect.get(target, key);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
