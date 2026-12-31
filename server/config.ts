import { join } from 'node:path'

const env = process.env
const url = (env.SITE_URL || 'http://localhost:5005').replace(/\/$/, '')

// Cloudflare'in çıkış adresleri: https://www.cloudflare.com/ips
const cloudflare = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18',
  '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
  '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22', '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32',
  '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32',
]

export const config = {
  siteUrl: url,
  secure: url.startsWith('https://'),
  port: Number(env.PORT || 5005),
  host: env.HOST || '127.0.0.1',
  dataDir: env.DATA_DIR || join(import.meta.dirname, '..', 'data'),
  dist: join(import.meta.dirname, '..', 'dist'),
  // Ziyaretçi adresi yalnızca bu vekillerin söylediğine göre okunur; başkası X-Forwarded-For ile adres uyduramaz.
  trusted: env.BEHIND_PROXY === '1' ? ['loopback', 'uniquelocal', ...cloudflare] : false,
  newsMinutes: Number(env.NEWS_INTERVAL_MINUTES || 60),
}
