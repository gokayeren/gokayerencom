import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { one, run, setSetting, setting } from './db.ts'
import { seal, unseal } from './vault.ts'

const derive = promisify(scrypt) as (p: string, s: Buffer, n: number, o: object) => Promise<Buffer>
const cost = { N: 2 ** 16, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }
/** Oturum en çok 12 saat sürer; 2 saat kullanılmazsa kapanır. */
const sessionMs = 12 * 3600_000, idleMs = 2 * 3600_000

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  return `${salt.toString('base64')}.${(await derive(password.normalize('NFKC'), salt, 32, cost)).toString('base64')}`
}
async function checkPassword(password: string, stored: string) {
  const [salt, hash] = stored.split('.').map((v) => Buffer.from(v, 'base64'))
  return timingSafeEqual(await derive(password.normalize('NFKC'), salt, 32, cost), hash)
}

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export function newTotpSecret() {
  return Array.from(randomBytes(32), (b) => alphabet[b & 31]).join('')
}
export function totp(secret: string, step: number) {
  let bits = ''
  for (const c of secret) bits += alphabet.indexOf(c).toString(2).padStart(5, '0')
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)))
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const mac = createHmac('sha1', key).update(counter).digest()
  const at = mac[19] & 15
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}
/** Kodun geçerli olduğu zaman adımını döner; kullanılmış adım ikinci kez kabul edilmez. */
export function matchTotp(secret: string, code: string, lastStep: number, now = Date.now()) {
  const step = Math.floor(now / 30_000)
  for (const s of [step - 1, step, step + 1])
    if (s > lastStep && code.length === 6 && timingSafeEqual(Buffer.from(totp(secret, s)), Buffer.from(code.padEnd(6).slice(0, 6)))) return s
  return 0
}

// Deneme sınırı: adres başına ve toplamda. Başarılı giriş yalnızca o adresin sayacını siler.
const tries = new Map<string, { n: number; until: number }>()
export function limited(key: string, max: number, windowMs: number) {
  const now = Date.now()
  if (tries.size > 5000) for (const [k, v] of tries) if (v.until < now) tries.delete(k)
  const t = tries.get(key)
  if (!t || t.until < now) { tries.set(key, { n: 1, until: now + windowMs }); return false }
  return ++t.n > max
}
export const clearLimit = (key: string) => tries.delete(key)

type Admin = { id: number; username: string; password: string; totp: string | null; totp_step: number }
let decoy: Promise<string> | undefined

export async function login(username: string, password: string, code: string) {
  const admin = one<Admin>('SELECT * FROM admin WHERE username = ?', username)
  // Kullanıcı yoksa da aynı hesap yapılır; yanıt süresi kullanıcı adını ele vermez.
  const ok = await checkPassword(password, admin?.password ?? (await (decoy ??= hashPassword(randomBytes(12).toString('hex')))))
  if (!admin || !ok) return null
  if (admin.totp) {
    const step = matchTotp(unseal(admin.totp, 'totp'), code.replace(/\s/g, ''), admin.totp_step)
    if (!step) return null
    run('UPDATE admin SET totp_step = ? WHERE id = ?', step, admin.id)
  }
  const token = randomBytes(32).toString('base64url')
  run('DELETE FROM session WHERE expires < ?', Date.now())
  run('INSERT INTO session(id, admin_id, csrf, expires, seen) VALUES(?, ?, ?, ?, ?)',
    digest(token), admin.id, randomBytes(24).toString('base64url'), Date.now() + sessionMs, Date.now())
  return token
}

// Veritabanında jetonun kendisi değil özeti durur; sızan yedekten oturum açılamaz.
const digest = (token: string) => createHash('sha256').update(token).digest('hex')
export type Session = { id: string; csrf: string; username: string; admin_id: number; totp: number; seen: number }
export function readSession(token?: string) {
  const now = Date.now()
  const s = token ? one<Session>(`SELECT s.id, s.csrf, s.admin_id, s.seen, a.username, a.totp IS NOT NULL totp FROM session s JOIN admin a ON a.id = s.admin_id
    WHERE s.id = ? AND s.expires > ? AND s.seen > ?`, digest(token), now, now - idleMs) : undefined
  if (s && now - s.seen > 60_000) run('UPDATE session SET seen = ? WHERE id = ?', now, s.id)
  return s
}
export const saveTotp = (admin: number, secret: string, step: number) => run('UPDATE admin SET totp = ?, totp_step = ? WHERE id = ?', seal(secret, 'totp'), step, admin)

// Gizli bağlantı: admin yalnızca bu bağlantıyı bir kez açmış tarayıcıya görünür, başkası 404 alır. Burada da yalnızca özeti durur.
export function newDoor() {
  const key = randomBytes(32).toString('base64url')
  setSetting('door', digest(key))
  return key
}
export const doorFits = (key?: string) => { const d = setting('door'); return !!d && !!key && same(digest(key), d) }
export const same = (a: string, b: string) => {
  const [x, y] = [a, b].map((v) => createHash('sha256').update(v).digest())
  return timingSafeEqual(x, y)
}
