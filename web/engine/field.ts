// Dünyanın biçimi: nehir, arazi ve durakların yeri. Arazi ağı, kamera ve nesneler aynı işlevi okur.
import { CatmullRomCurve3, Vector3 } from 'three/webgpu'

const hash = (x: number, z: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}
const noise = (x: number, z: number) => {
  const xi = Math.floor(x), zi = Math.floor(z)
  const fx = x - xi, fz = z - zi
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fz * fz * fz * (fz * (fz * 6 - 15) + 10)
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
export const riverX = (z: number) => Math.sin(z * 0.011) * 26 + Math.sin(z * 0.0047 + 1) * 18

export const world = { width: 460, near: 90, far: -760 }

export function height(x: number, z: number) {
  const d = Math.abs(x - riverX(z))
  const bank = smooth(30, 150, d)
  let ridge = 0, amp = 0.55, f = 0.012
  for (let o = 0; o < 5; o++) {
    const n = 1 - Math.abs(noise(x * f + 31.7, z * f + 11.3) * 2 - 1)
    ridge += n * n * amp
    amp *= 0.47; f *= 2.07
  }
  return -5 + bank * (8 + ridge * 92) + smooth(24, 44, d) * (noise(x * 0.08, z * 0.08) * 4 + 3)
}

/** Durak merkezleri: bölüm sırası sayfadakiyle aynıdır. */
export const stops = [0, -125, -250, -375, -500].map((z) => new Vector3(riverX(z), 0, z))

const v = (s: Vector3, x: number, y: number, z: number) => new Vector3(s.x + x, y, s.z + z)
type Shot = { eye: Vector3; look: Vector3 }
// Geniş ekranda yazı solda durur; bakış noktası nesneyi sağda bırakacak biçimde seçilir.
export const shots: Shot[] = [
  { eye: v(stops[0], -3, 6.5, 47), look: v(stops[0], -9, 4.6, 0) },
  { eye: v(stops[1], 12, 8, 40), look: v(stops[1], -8, 9.5, 0) },
  { eye: v(stops[2], -16, 13, 42), look: v(stops[2], -8, 5.5, 0) },
  { eye: v(stops[3], -4, 13, 40), look: v(stops[3], -9, 3, 0) },
  { eye: v(stops[4], -4, 8, 44), look: v(stops[4], -11, 10, 0) },
  { eye: v(stops[4], 30, 58, -96), look: v(stops[2], 0, 10, 0) },
]
export const eyePath = new CatmullRomCurve3(shots.map((s) => s.eye), false, 'centripetal')
export const lookPath = new CatmullRomCurve3(shots.map((s) => s.look), false, 'centripetal')
