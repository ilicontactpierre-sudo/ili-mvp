// Fonction de hasard des programmes graphiques (brouillard, sous-marin) — étape 4 ter.
// On recopie ici, en JavaScript, l'ancienne et la nouvelle fonction pour vérifier la
// cause de la « couture » vue sur le Pixel de Pierre : une toute petite erreur d'arrondi
// sur la coordonnée (comme celles d'une puce graphique) changeait beaucoup l'ancienne
// valeur, presque pas la nouvelle. Float32 (Math.fround) comme sur la puce.
import { describe, expect, test } from 'vitest'
import { FOG_HEAD } from './fogShaders'

const f = Math.fround
const fract = (x) => f(x - Math.floor(x))
const mod = (x, m) => f(x - m * Math.floor(x / m))
function oldHash(x, y) {
  let px = fract(f(x * f(123.34))), py = fract(f(y * f(456.21)))
  const d = f(f(px * f(px + f(45.32))) + f(py * f(py + f(45.32))))
  px = f(px + d); py = f(py + d)
  return fract(f(px * py))
}
function newHash(x, y) {
  x = mod(x, 1024); y = mod(y, 1024)
  let a = fract(f(x * f(0.1031))), b = fract(f(y * f(0.1031))), c = a // p.xyx
  const d = f(f(a * f(b + f(33.33))) + f(f(b * f(c + f(33.33))) + f(c * f(a + f(33.33)))))
  a = f(a + d); b = f(b + d); c = f(c + d)
  return fract(f(f(a + b) * c))
}

describe('fonction de hasard des motifs (étape 4 ter)', () => {
  test('les programmes utilisent la version retenue, plus l’ancienne', () => {
    expect(FOG_HEAD).toContain('float hash(vec2 p){ p = mod(p, 1024.); vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }')
    expect(FOG_HEAD).not.toContain('123.34')
    const hash = FOG_HEAD.split('\n').find(l => l.startsWith('float hash(vec2 p){'))
    expect(hash).not.toMatch(/uint|ivec|uvec|<<|>>|\bint\(/) // pas d'entiers : rien ne s'affichait sur la puce Mali
  })
  test('une erreur d’arrondi minuscule sur la coordonnée : l’ancienne change presque partout, la nouvelle presque nulle part', () => {
    for (const e of [1e-5, 4e-6]) { // quelques millionièmes, comme les arrondis d'une puce graphique
      let nOld = 0, nNew = 0, n = 0
      for (let x = -60; x <= 60; x++) for (let y = -20; y <= 20; y++) {
        n++
        if (Math.abs(oldHash(x, y) - oldHash(x + e, y + e)) > 0.05) nOld++
        if (Math.abs(newHash(x, y) - newHash(x + e, y + e)) > 0.05) nNew++
      }
      expect(nOld / n).toBeGreaterThan(0.8)  // mesuré : 90 % des points (d'où la couture)
      expect(nNew / n).toBeLessThan(0.03)    // mesuré : 1 %
    }
  })
  test('la nouvelle reste un bon hasard : valeurs entre 0 et 1, bien réparties', () => {
    const v = []
    for (let x = -200; x < 200; x++) for (let y = -10; y < 10; y++) v.push(newHash(x, y))
    expect(Math.min(...v)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...v)).toBeLessThan(1)
    const mean = v.reduce((a, b) => a + b, 0) / v.length
    expect(mean).toBeGreaterThan(0.45); expect(mean).toBeLessThan(0.55)
    const bins = Array(10).fill(0); v.forEach(x => bins[Math.floor(x * 10)]++)
    for (const b of bins) expect(b / v.length).toBeGreaterThan(0.07)
  })
})
