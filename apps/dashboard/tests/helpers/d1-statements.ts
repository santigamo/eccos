import type { Database } from "bun:sqlite";

/**
 * Gives a bun:sqlite database the one D1 statement shape `attemptLimiter` uses
 * (`prepare(sql).bind(...).first()`), so an auth instance built through
 * `authConfigFromEnv` can create invitations in tests. Kysely keeps using the
 * bun statement underneath.
 */
export function withD1Statements(db: Database): Database {
  const prepare = db.prepare.bind(db);
  db.prepare = ((sql: string) => {
    const statement = prepare(sql);
    return Object.assign(statement, {
      bind: (...params: Array<string | number>) => ({ first: async () => statement.get(...params) ?? null }),
    });
  }) as typeof db.prepare;
  return db;
}

type Param = string | number | null;

/** A D1Database over bun:sqlite for code that batches and reads `meta.changes`. */
export function d1Of(db: Database): D1Database {
  const statement = (sql: string, params: Param[] = []) => ({
    sql,
    params,
    bind: (...next: Param[]) => statement(sql, next),
    first: async () => db.query(sql).get(...params) ?? null,
    all: async () => ({ results: db.query(sql).all(...params) }),
    run: async () => ({ meta: { changes: db.query(sql).run(...params).changes } }),
  });
  return {
    prepare: (sql: string) => statement(sql),
    batch: async (statements: ReturnType<typeof statement>[]) =>
      db.transaction(() =>
        statements.map((s) =>
          /^\s*select/i.test(s.sql)
            ? { results: db.query(s.sql).all(...s.params) }
            : { results: [], meta: { changes: db.query(s.sql).run(...s.params).changes } },
        ),
      )(),
  } as unknown as D1Database;
}
