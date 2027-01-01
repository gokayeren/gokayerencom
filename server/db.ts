import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { config } from './config.ts'

mkdirSync(config.dataDir, { recursive: true, mode: 0o700 })
export const db = new DatabaseSync(join(config.dataDir, 'site.db'))
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 4000;
CREATE TABLE IF NOT EXISTS admin (
  id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, password TEXT NOT NULL,
  totp TEXT, totp_step INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS session (
  id TEXT PRIMARY KEY, admin_id INTEGER NOT NULL REFERENCES admin(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL, expires INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS source (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, url TEXT NOT NULL UNIQUE, topic TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1, auto INTEGER NOT NULL DEFAULT 1,
  last_run INTEGER, last_error TEXT, etag TEXT);
CREATE TABLE IF NOT EXISTS entry (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('news','post')),
  source_id INTEGER REFERENCES source(id) ON DELETE SET NULL, source_name TEXT,
  url TEXT UNIQUE, slug TEXT UNIQUE, title TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '', topic TEXT NOT NULL, lang TEXT NOT NULL DEFAULT 'en',
  status TEXT NOT NULL CHECK (status IN ('published','pending','hidden')),
  published INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS entry_list ON entry(status, published DESC);
CREATE TABLE IF NOT EXISTS setting (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cv (
  id INTEGER PRIMARY KEY AUTOINCREMENT, rev INTEGER NOT NULL UNIQUE, started INTEGER NOT NULL, saved INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY, at INTEGER NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '');
`)

if (!db.prepare('PRAGMA table_info(session)').all().some((c: any) => c.name === 'seen')) db.exec('ALTER TABLE session ADD COLUMN seen INTEGER NOT NULL DEFAULT 0')

export type Entry = {
  id: number; kind: 'news' | 'post'; source_name: string | null; url: string | null; slug: string | null
  title: string; summary: string; body: string; topic: string; lang: string
  status: 'published' | 'pending' | 'hidden'; published: number; created: number
}
export type Source = {
  id: number; name: string; url: string; topic: string; active: number; auto: number
  last_run: number | null; last_error: string | null; etag: string | null
}

export const all = <T>(sql: string, ...args: any[]) => db.prepare(sql).all(...args) as T[]
export const one = <T>(sql: string, ...args: any[]) => db.prepare(sql).get(...args) as T | undefined
export const run = (sql: string, ...args: any[]) => db.prepare(sql).run(...args)

const defaults: Record<string, string> = { telemetry: '1', news: '1', keepDays: '120', hour: '19.25', mist: '3' }
export const setting = (key: string) =>
  one<{ value: string }>('SELECT value FROM setting WHERE key = ?', key)?.value ?? defaults[key] ?? ''
export const setSetting = (key: string, value: string) =>
  run('INSERT INTO setting(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value)
export const audit = (action: string, detail = '') => {
  run('INSERT INTO audit(at, action, detail) VALUES(?, ?, ?)', Date.now(), action, detail.slice(0, 300))
  run('DELETE FROM audit WHERE id <= (SELECT MAX(id) FROM audit) - 1000')
}

// Resmî yayın akışları. Yalnızca tablo ilk kez boşken eklenir; sonrası panelden yönetilir.
if (setting('seeded') !== '1') {
  const seed = db.prepare('INSERT OR IGNORE INTO source(name, url, topic) VALUES(?, ?, ?)')
  for (const s of [
    ['Three.js', 'https://github.com/mrdoob/three.js/releases.atom', '3D'],
    ['Khronos Group', 'https://www.khronos.org/feeds/news_feed', '3D'],
    ['Hugging Face', 'https://huggingface.co/blog/feed.xml', 'AI'],
    ['OpenAI', 'https://openai.com/news/rss.xml', 'AI'],
    ['Node.js', 'https://nodejs.org/en/feed/blog.xml', 'Automation'],
    ['PostgreSQL', 'https://www.postgresql.org/news.rss', 'Servers'],
    ['Kubernetes', 'https://kubernetes.io/feed.xml', 'Servers'],
    ['Docker', 'https://www.docker.com/blog/feed/', 'Servers'],
    ['Ubuntu Security', 'https://ubuntu.com/security/notices/rss.xml', 'Security'],
  ]) seed.run(...(s as [string, string, string]))
  setSetting('seeded', '1')
}
