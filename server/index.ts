import { build } from './app.ts'
import { config } from './config.ts'
import { db } from './db.ts'
import { scheduleNews } from './news.ts'

const app = await build()
await app.listen({ port: config.port, host: config.host })
const timer = scheduleNews()
console.log(`Hazır: ${config.siteUrl} (${config.host}:${config.port})`)
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, async () => {
  clearInterval(timer)
  await app.close()
  db.close()
  process.exit(0)
})
