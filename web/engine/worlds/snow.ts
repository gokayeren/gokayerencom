// Kutup arazisinin ölçüleri: hem araziyi işleyen betik (scripts/polar.mjs) hem sahne (polar.ts) buradan okur.
/** Ağ ve yüzey haritası kapının çevresinde sıklaşır. u, v: -1..1 */
export const warp = (u: number, v: number): [number, number] => [u * Math.abs(u) ** 0.6 * 260, Math.sign(v) * Math.abs(v) ** 1.5 * 210 - 20]
/** Yükseklik ağının kenarındaki aralık sayısı */
export const COLS = 512, ROWS = 416
/** Yükseklik dosyası: 16 bit, LOW ile LOW + SPAN arası */
export const LOW = -4, SPAN = 120
/** Haritadaki en parlak değerin ışık karşılığı */
export const GAIN = 1.5
/** Ayın yüksekliği ve yönü, derece: yandan vurur, kar kabartısı okunur. */
export const MOON: [number, number] = [25, 236]
/** Göle inen yolun lambaları. */
export const lamps = [-1, 1].flatMap((s) => [0, 1, 2, 3, 4].map((i): [number, number] => [s * (7.6 - i * 0.15), 8 + i * 3.6]))
