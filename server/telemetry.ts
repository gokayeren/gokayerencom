import { readFile } from 'node:fs/promises'
import { cpus, freemem, loadavg, totalmem, uptime } from 'node:os'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import type { ServerResponse } from 'node:http'

// Bu sayfayı sunan makinenin gerçek ölçümleri. Yalnızca oranlar paylaşılır: makine adı, adres,
// sürüm ve disk bilgisi yayınlanmaz.
export type Sample = { t: number; cpu: number[]; mem: number; load: number; loop: number; rps: number; viewers: number; up: number }

const delay = monitorEventLoopDelay({ resolution: 10 })
let previous: { idle: number; total: number }[] = []
let requests = 0
let timer: NodeJS.Timeout | undefined
let last: string | undefined
const clients = new Map<ServerResponse, string>()
const maxClients = 400
const maxPerAddress = 6

export const countRequest = () => { requests++ }

async function memory() {
  try {
    const info = await readFile('/proc/meminfo', 'utf8')
    const get = (k: string) => Number(info.match(new RegExp(`^${k}:\\s+(\\d+)`, 'm'))![1])
    return 1 - get('MemAvailable') / get('MemTotal')
  } catch { return 1 - freemem() / totalmem() }
}
export async function sample(): Promise<Sample> {
  const now = cpus().map(({ times }) => ({ idle: times.idle, total: times.user + times.nice + times.sys + times.irq + times.idle }))
  const cpu = now.map((c, i) => {
    const p = previous[i]
    const total = p ? c.total - p.total : 0
    return total > 0 ? Math.round((1 - (c.idle - p.idle) / total) * 100) / 100 : 0
  })
  previous = now
  const loop = Number.isFinite(delay.mean) ? Math.max(0, delay.mean / 1e6 - 10) : 0
  delay.reset()
  const rps = requests
  requests = 0
  return {
    t: Date.now(), cpu: cpu.slice(0, 32), mem: Math.round((await memory()) * 1000) / 1000,
    load: Math.round((loadavg()[0] / now.length) * 100) / 100, loop: Math.round(loop * 100) / 100, rps,
    viewers: clients.size, up: Math.round(uptime()),
  }
}

export function join(res: ServerResponse, address: string) {
  let mine = 0
  for (const a of clients.values()) if (a === address) mine++
  if (clients.size >= maxClients || mine >= maxPerAddress) return false
  res.writeHead(200, { ...res.getHeaders(), 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' })
  res.write('retry: 5000\n\n')
  if (last) res.write(last)
  clients.set(res, address)
  res.on('close', () => {
    clients.delete(res)
    if (!clients.size) { clearInterval(timer); timer = undefined; delay.disable() }
  })
  // Ölçüm yalnızca izleyen varken yapılır.
  if (!timer) {
    previous = []; requests = 0; delay.enable()
    void sample()
    timer = setInterval(async () => {
      last = `data: ${JSON.stringify(await sample())}\n\n`
      for (const [c] of clients) if (c.writableLength < 65_536) c.write(last)
    }, 1000)
  }
  return true
}
export const closeAll = () => { for (const [c] of clients) c.end() }
