// Renk eğrisi: her kalite seviyesinde ve her sahnede aynı. Renk ton eşlemeden önce doygunlaşır, sonra karşıtlık kazanır;
// siyah siyah, beyaz beyaz kalır.
import * as THREE from 'three/webgpu'
import { acesFilmicToneMapping, dot, Fn, max, mix, smoothstep, sqrt, vec3 } from 'three/tsl'

const curve = Fn(([color, exposure]: any) => {
  const grey = dot(color, vec3(0.2126, 0.7152, 0.0722)), spread = max(max(color.r, color.g), color.b).sub(color.r.min(color.g).min(color.b)).div(max(max(color.r, color.g), color.b).add(0.0001))
  // Soluk renk çok, zaten canlı olan az doygunlaşır.
  const rich = max(mix(vec3(grey), color, mix(1.3, 1.1, spread)), 0)
  const s = sqrt((acesFilmicToneMapping as any)(rich, exposure).clamp(0, 1)), c = mix(s, smoothstep(0, 0.97, s), 0.38)
  return c.mul(c)
})
export function grade(renderer: THREE.WebGPURenderer) {
  ;(renderer as any).library.addToneMapping(curve, THREE.CustomToneMapping)
  renderer.toneMapping = THREE.CustomToneMapping
  renderer.toneMappingExposure = 1.14
}
