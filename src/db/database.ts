export type SqlValue = string | number | null;
export type Row = Record<string, SqlValue>;

export interface RawResult {
  rows: Row[];
  insertId?: number;
  changes: number;
}

/** The only thing a platform has to provide: run one statement on one connection. */
export interface RawDriver {
  execute(sql: string, params?: SqlValue[]): Promise<RawResult>;
  close(): Promise<void>;
}

/** What queries are written against. A `Database` and an open transaction both satisfy it. */
export interface Sql {
  all<T = Row>(sql: string, params?: SqlValue[]): Promise<T[]>;
  get<T = Row>(sql: string, params?: SqlValue[]): Promise<T | null>;
  run(sql: string, params?: SqlValue[]): Promise<{ insertId: number; changes: number }>;
  /** Runs `work` atomically. Inside a transaction it joins the one already open. */
  transaction<T>(work: (tx: Sql) => Promise<T>): Promise<T>;
}

function sqlOver(
  execute: RawDriver['execute'],
  transaction: Sql['transaction'],
): Sql {
  return {
    all: async <T>(sql: string, params: SqlValue[] = []) =>
      (await execute(sql, params)).rows as unknown as T[],
    get: async <T>(sql: string, params: SqlValue[] = []) =>
      ((await execute(sql, params)).rows[0] as unknown as T) ?? null,
    run: async (sql, params = []) => {
      const result = await execute(sql, params);
      return { insertId: result.insertId ?? 0, changes: result.changes };
    },
    transaction,
  };
}

/**
 * Serialises access to one SQLite connection. Without the queue, a statement issued while a
 * transaction awaits something would silently become part of that transaction.
 */
export class Database implements Sql {
  private tail: Promise<unknown> = Promise.resolve();
  private listeners = new Set<() => void>();
  private readonly tx: Sql;

  constructor(private readonly driver: RawDriver) {
    this.tx = sqlOver(
      (sql, params) => driver.execute(sql, params),
      work => work(this.tx),
    );
  }

  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const result = this.tail.then(job);
    this.tail = result.catch(() => undefined);
    return result;
  }

  all<T = Row>(sql: string, params?: SqlValue[]): Promise<T[]> {
    return this.enqueue(() => this.tx.all<T>(sql, params));
  }

  get<T = Row>(sql: string, params?: SqlValue[]): Promise<T | null> {
    return this.enqueue(() => this.tx.get<T>(sql, params));
  }

  async run(sql: string, params?: SqlValue[]) {
    const result = await this.enqueue(() => this.tx.run(sql, params));
    this.notify();
    return result;
  }

  async transaction<T>(work: (tx: Sql) => Promise<T>): Promise<T> {
    const result = await this.enqueue(async () => {
      await this.driver.execute('BEGIN IMMEDIATE');
      try {
        const value = await work(this.tx);
        await this.driver.execute('COMMIT');
        return value;
      } catch (error) {
        // SQLite may already have rolled back by itself; the first error is the one that matters.
        await this.driver.execute('ROLLBACK').catch(() => undefined);
        throw error;
      }
    });
    this.notify();
    return result;
  }

  /** Called after every committed write, so open screens can refresh. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach(listener => listener());
  }

  close(): Promise<void> {
    return this.enqueue(() => this.driver.close());
  }
}
