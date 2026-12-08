import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

let dbInstance: DatabaseSync | null = null;

export function resolveDbPath(): string {
  const configured = process.env.SQLITE_DB_PATH?.trim();
  if (configured === ':memory:') {
    return ':memory:';
  }
  const target = configured || path.resolve(process.cwd(), 'data', 'tn_discovery.db');
  const dir = path.dirname(target);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return target;
}

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    const dbPath = resolveDbPath();
    dbInstance = new DatabaseSync(dbPath);
    dbInstance.exec('PRAGMA foreign_keys = ON;');
    if (dbPath !== ':memory:') {
      dbInstance.exec('PRAGMA journal_mode = WAL;');
    }
    dbInstance.exec('PRAGMA busy_timeout = 5000;');
  }
  return dbInstance;
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
