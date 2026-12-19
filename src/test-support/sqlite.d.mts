export interface TestDatabase {
  /** Path of the temporary database file. */
  path: string;
  select<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  execute(
    sql: string,
    params?: unknown[]
  ): Promise<{ rowsAffected: number; lastInsertId: number }>;
  /** Deletes the temporary database. */
  close(): void;
}

export function createTestDatabase(): TestDatabase;

/** Opens an existing database file (for example a backup) without applying the schema. */
export function openTestDatabase(path: string): TestDatabase;

export function fileExists(path: string): boolean;

export function listDir(path: string): string[];
