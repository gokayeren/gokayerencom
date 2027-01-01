// Gizli kayıtlar (CV, iki adımlı giriş anahtarı) veritabanında şifreli durur; anahtar veritabanının dışındadır.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { config } from './config.ts'

const key = (() => {
  let text = process.env.DATA_KEY
  if (!text && config.secure) throw new Error('DATA_KEY is missing. Run: bash deploy.sh release')
  if (!text) {
    const file = join(config.dataDir, 'key')
    if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString('base64'), { mode: 0o600 })
    text = readFileSync(file, 'utf8')
  }
  const k = Buffer.from(text, 'base64')
  if (k.length !== 32) throw new Error('DATA_KEY must be 32 bytes in base64')
  return k
})()

/** AES-256-GCM. purpose: kaydın türü; bir kayıt başka türün yerine konursa açılmaz. */
export function seal(text: string, purpose: string) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(purpose))
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64')
}
export function unseal(sealed: string, purpose: string) {
  const b = Buffer.from(sealed, 'base64'), d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12), { authTagLength: 16 })
  d.setAAD(Buffer.from(purpose)).setAuthTag(b.subarray(12, 28))
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8')
}
