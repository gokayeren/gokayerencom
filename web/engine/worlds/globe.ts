// Dünya yüzeyinin ölçüleri: hem yüzeyi işleyen betik (scripts/world.mjs) hem sahne (earth.ts) buradan okur.
export type V3 = [number, number, number]
export const R = 10
/** Enlem ve boylamın küredeki yeri. */
export const place = (lat: number, lon: number, r: number): V3 => {
  const a = lat * Math.PI / 180, o = lon * Math.PI / 180
  return [Math.cos(o) * Math.cos(a) * r, Math.sin(a) * r, -Math.sin(o) * Math.cos(a) * r]
}
/** Açılış ve kapanış: kameranın durduğu yer ve güneşin tepede olduğu yer. */
export const views: { eye: V3; sun: V3 }[] = [
  { eye: place(35, 27, 20.5), sun: place(8, 100, 1) },
  { eye: place(14, 104, 19.5), sun: place(2, 172, 1) },
]
/** Yüzey, kameranın altındaki noktayı merkez alan eşit alanlı izdüşümdür; kenarı merkezden 85 derece uzaktadır. */
export const EXTENT = 2 * Math.sin(85 * Math.PI / 360)
/** Yüzeydeki en parlak değerin ışık karşılığı. */
export const GAIN = 2.4
const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l] }
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
/** İzdüşümün eksenleri: merkez, sağ, yukarı. */
export const axes = (part: number): [V3, V3, V3] => { const c = unit(views[part].eye), x = unit(cross([0, 1, 0], c)); return [c, x, cross(c, x)] }
