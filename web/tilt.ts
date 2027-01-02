// Telefonun eğimi: ekran bir pencere gibi davranır, telefon döndükçe sahneye o yandan bakılır.
type Turn = [w: number, x: number, y: number, z: number]
const RAD = Math.PI / 180, REACH = Math.sin(18 * RAD)

/** Açılardan dönüş. Açılar tek tek kullanılmaz: telefon dik tutulurken birbirine karışıp sıçrarlar. */
const turnOf = (alpha: number, beta: number, gamma: number): Turn => {
  const [z, x, y] = [alpha, beta, gamma].map((v) => v * RAD / 2), { sin, cos } = Math
  return [
    cos(x) * cos(y) * cos(z) - sin(x) * sin(y) * sin(z), sin(x) * cos(y) * cos(z) - cos(x) * sin(y) * sin(z),
    cos(x) * sin(y) * cos(z) + sin(x) * cos(y) * sin(z), cos(x) * cos(y) * sin(z) + sin(x) * sin(y) * cos(z),
  ]
}

/** Eğim değiştikçe -1..1 aralığında bildirir. Telefonun alışılmış duruşu orta noktadır ve yavaşça yeni duruşa kayar. */
export function watchTilt(onTilt: (x: number, y: number) => void) {
  const Sensor = window.DeviceOrientationEvent as (typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> }) | undefined
  if (!Sensor || !matchMedia('(pointer: coarse)').matches) return
  let rest: Turn | null = null, angle = 0, last = 0
  const read = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return
    const now = turnOf(e.alpha ?? 0, e.beta, e.gamma), side = screen.orientation?.angle ?? 0
    // Ekran yön değiştirdiyse duruş baştan alınır.
    if (!rest || side !== angle) rest = now
    const dt = Math.min(0.1, (e.timeStamp - last) / 1000)
    angle = side; last = e.timeStamp
    // Duruştan şimdiye dönüş; ekrana dik bakan kişinin artık hangi yanda kaldığı.
    const [a, b, c, d] = rest, [p, q, r, s] = now
    const w = a * p + b * q + c * r + d * s, x = a * q - b * p - c * s + d * r, y = a * r + b * s - c * p - d * q, z = a * s - b * r + c * q - d * p
    const right = 2 * (x * z - w * y) / REACH, up = 2 * (y * z + w * x) / REACH, far = Math.hypot(right, up), k = 1 / Math.max(1, far)
    const sin = Math.sin(side * RAD), cos = Math.cos(side * RAD)
    onTilt((right * cos - up * sin) * k, (right * sin + up * cos) * k)
    const pull = (1 - Math.exp(-dt / (far > 1 ? 0.8 : 9))) * (w < 0 ? -1 : 1)
    const next = rest.map((v, i) => v + (now[i] * Math.sign(pull) - v) * Math.abs(pull)) as Turn, size = Math.hypot(...next)
    rest = next.map((v) => v / size) as Turn
  }
  const listen = () => addEventListener('deviceorientation', read, { passive: true })
  if (!Sensor.requestPermission) return listen()

  // iPhone izin ister ve soruyu yalnızca dokunuşla açar: sahnenin boş yerine ilk dokunuşta bir kez sorulur.
  const ask = () => Sensor.requestPermission!().then((answer) => { stop.abort(); if (answer === 'granted') listen() }, () => {})
  const stop = new AbortController(), on = { passive: true, signal: stop.signal }
  let x = 0, y = 0
  addEventListener('touchstart', (e) => { ({ clientX: x, clientY: y } = e.touches[0]) }, on)
  addEventListener('touchend', (e) => {
    const t = e.changedTouches[0]
    if (Math.hypot(t.clientX - x, t.clientY - y) < 10 && !(e.target as Element).closest('a, button, input, textarea, select, label, dialog')) void ask()
  }, on)
  void ask()
}
