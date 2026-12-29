import { join } from 'node:path'

const env = process.env
const url = (env.SITE_URL || 'http://localhost:5005').replace(/\/$/, '')

export const config = {
  siteUrl: url,
  secure: url.startsWith('https://'),
  port: Number(env.PORT || 5005),
  host: env.HOST || '127.0.0.1',
  dataDir: env.DATA_DIR || join(import.meta.dirname, '..', 'data'),
  dist: join(import.meta.dirname, '..', 'dist'),
  // Kaç vekil sunucuya güvenileceği. 0: X-Forwarded-For hiç okunmaz.
  proxyHops: Number(env.PROXY_HOPS || 0),
  newsMinutes: Number(env.NEWS_INTERVAL_MINUTES || 60),
}
