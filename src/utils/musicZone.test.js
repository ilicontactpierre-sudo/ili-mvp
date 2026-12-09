// Chantier Musique et Bruitages, étape 6 (09/12/2026) : zone Musique de la timeline de l'admin.
import { describe, it, expect } from 'vitest'
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SFX_COLUMNS, isMusic, musicColumnCount, displayColumn, fromDisplayColumn, placeAtDisplayColumn, zoneDisplayColumns, timelineLayout, TEXT_MIN_WIDTH, DIVIDER_WIDTH, VFX_ZONE_WIDTH, ROW_LEFT_BORDER } from './musicZone.js'
import { categoryOf } from '../engine/categoryBus.js'
import { buildRowLayout, buildSegmentIndex } from './timelineRows.js'

const m = (column, more = {}) => ({ id: `m${column}`, column, category: 'music', ...more })
const b = (column, more = {}) => ({ id: `b${column}`, column, ...more })

describe('zones', () => {
  it('7 colonnes de bruitages, comme aujourd’hui', () => {
    expect(SFX_COLUMNS).toBe(7)
  })
  it('l’admin et le lecteur sont d’accord sur ce qui est de la musique', () => {
    for (const t of [m(0), b(0), { category: 'musique' }, { category: 'Music' }, { category: 'sfx' }, { category: null }, {}, null, undefined]) {
      expect(isMusic(t), JSON.stringify(t)).toBe(categoryOf(t) === 'music')
    }
  })
  it('toujours une colonne de musique libre au bout', () => {
    expect(musicColumnCount([])).toBe(1)
    expect(musicColumnCount([b(0), b(6)])).toBe(1)
    expect(musicColumnCount([m(0)])).toBe(2)
    expect(musicColumnCount([m(0), m(2), b(5)])).toBe(4)
    expect(musicColumnCount([m(-1), m(1.5), m('2'), { category: 'music' }])).toBe(1)
    expect(musicColumnCount(undefined)).toBe(1)
  })
  it('colonne affichée : bruitages 0 à 6, puis la musique', () => {
    expect(displayColumn(b(0))).toBe(0)
    expect(displayColumn(b(6))).toBe(6)
    expect(displayColumn(m(0))).toBe(7)
    expect(displayColumn(m(2))).toBe(9)
    expect(fromDisplayColumn(6)).toEqual({ music: false, column: 6 })
    expect(fromDisplayColumn(7)).toEqual({ music: true, column: 0 })
    expect(fromDisplayColumn(10)).toEqual({ music: true, column: 3 })
  })
  it('poser un bloc dans l’autre zone change son étiquette, et rien d’autre', () => {
    const sfx = b(3, { soundId: 's', volume: 0.4, loop: true })
    const toMusic = placeAtDisplayColumn(sfx, 8)
    expect(toMusic).toEqual({ id: 'b3', column: 1, category: 'music', soundId: 's', volume: 0.4, loop: true })
    const back = placeAtDisplayColumn(toMusic, 2)
    expect(back).toEqual({ id: 'b3', column: 2, soundId: 's', volume: 0.4, loop: true })
    expect('category' in back).toBe(false)               // pas de category du tout dans le fichier
    expect(sfx).toEqual(b(3, { soundId: 's', volume: 0.4, loop: true }))   // l'original n'est pas modifié
    expect(placeAtDisplayColumn(m(0), 7)).toEqual(m(0))
    expect(placeAtDisplayColumn({ ...b(1), category: 'musique' }, 1)).toEqual(b(1))  // étiquette inconnue retirée
  })
  it('chercher une place libre : dans la zone de la case', () => {
    expect(zoneDisplayColumns(3, 2)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(zoneDisplayColumns(8, 3)).toEqual([7, 8, 9])
  })
})

describe('lignes de la timeline', () => {
  const segments = Array.from({ length: 4 }, (_, i) => ({ id: `s${i}` }))
  const idx = buildSegmentIndex(segments)
  const tr = (id, col, from, to, more) => ({ id, column: col, startSegmentId: `s${from}`, endSegmentId: `s${to}`, ...more })
  it('sans colonne affichée : exactement comme avant', () => {
    const rows = buildRowLayout([tr('a', 1, 0, 1)], segments, idx, 7)
    expect(rows.map((r) => r.occupancy)).toEqual(['0100000', '0100000', '0000000', '0000000'])
  })
  it('avec la zone Musique : la musique occupe ses colonnes à droite des bruitages', () => {
    const tracks = [tr('a', 1, 0, 1), tr('m', 0, 1, 3, { category: 'music' }), tr('n', 1, 2, 2, { category: 'music' })]
    const cols = SFX_COLUMNS + musicColumnCount(tracks)
    const rows = buildRowLayout(tracks, segments, idx, cols, displayColumn)
    expect(cols).toBe(10)
    expect(rows.map((r) => r.occupancy)).toEqual(['0100000000', '0100000100', '0000000110', '0000000100'])
    expect(rows[1].tracks.map((t) => t.id)).toEqual(['m'])
  })
})

describe('validateur', () => {
  const script = fileURLToPath(new URL('../../scripts/validate-story.mjs', import.meta.url))
  const run = (category) => {
    const dir = mkdtempSync(join(tmpdir(), 'ili-cat-'))
    const f = join(dir, 'h.json')
    const track = { id: 't1', soundId: 'x', startSegmentId: 's1', endSegmentId: 's1', column: 0, ...(category === undefined ? {} : { category }) }
    writeFileSync(f, JSON.stringify({ id: 'h', title: 'H', author: 'Essai', segments: [{ id: 's1', text: 'Un.' }], sounds: [{ id: 'x', url: 'https://exemple.invalid/x.mp3' }], soundTracks: [track], vfxTracks: [] }))
    try { return execFileSync('node', [script, f], { encoding: 'utf8' }) } catch (e) { return e.stdout }
  }
  it('« music » ou pas d’étiquette : aucune alerte', () => {
    expect(run('music')).toContain('0 avertissement(s)')
    expect(run(undefined)).toContain('0 avertissement(s)')
  })
  it('toute autre étiquette : une alerte (pas une erreur) qui dit la seule valeur connue', () => {
    for (const bad of ['musique', 'sfx', 'Music', 3]) {
      const out = run(bad)
      expect(out, String(bad)).toContain('1 avertissement(s)')
      expect(out).toContain('0 erreur(s)')
      expect(out).toContain('seule valeur connue : "music"')
    }
  })
})

describe('branchements (gardes, lecture du code)', () => {
  const tl = readFileSync(new URL('../components/admin/UnifiedSegmentsTimeline.jsx', import.meta.url), 'utf8')
  const sb = readFileSync(new URL('../components/admin/SoundBlock.jsx', import.meta.url), 'utf8')
  const orch = readFileSync(new URL('../components/admin/OrchestrationPanel.jsx', import.meta.url), 'utf8')
  it('les lignes sont calculées avec la zone Musique', () => {
    expect(tl).toContain('const musicColumns = useMemo(() => musicColumnCount(soundTracks), [soundTracks])')
    expect(tl).toContain('buildRowLayout(soundTracks, segments, segmentIndex, SFX_COLUMNS + musicColumns, displayColumn)')
    expect(tl.match(/\{Array\.from\(\{ length: SFX_COLUMNS \+ musicColumns \}\)/g)).toHaveLength(2)
    expect(tl.match(/displayColumn=\{displayColumn\(track\)\}/g)).toHaveLength(2)
  })
  it('déplacer, changer de colonne, créer, importer, dé-griser : tout passe par placeAtDisplayColumn', () => {
    expect(tl).toContain('track.id === soundId ? placeAtDisplayColumn(track, newColumn) : track')
    expect(tl).toContain('return placeAtDisplayColumn({\n        ...track,')
    expect(tl).toContain('patched.push(placeAtDisplayColumn({')
    expect(tl).toContain('const newTrack = placeAtDisplayColumn({')
    expect(tl).toContain('? placeAtDisplayColumn({ ...rest, muted: false }, soundData.column)')
    expect(tl).not.toMatch(/column: newColumn/)
    expect(tl).not.toMatch(/(^|[^_])COLUMN_COUNT/)   // l'ancien nombre fixe (VFX_COLUMN_COUNT reste)
  })
  it('double-clic sur une case : place libre cherchée dans la même zone', () => {
    expect(tl).toContain('for (const col of zoneDisplayColumns(column, musicColumnCount(soundTracks))) {')
    expect(tl).not.toContain('return track.column === col && startIdx')
  })
  it('en-tête : « ♪ Musique » au-dessus de ses colonnes, « ♪ » seul sur une colonne', () => {
    expect(tl).toContain('<span data-music-zone-header')
    expect(tl).toContain('width: `${musicColumns * COLUMN_WIDTH}px`,')
    expect(tl).toContain(`{musicColumns > 1 ? '♪ Musique' : '♪'}`)
  })
  it('étape 6 bis : en-tête et lignes prennent les mêmes largeurs (texte en px, partie son exacte)', () => {
    expect(tl).toContain('textColumnWidth: layout.textWidth,')
    expect(tl.match(/flex: `0 0 \$\{textColumnWidth\}px`/g)).toHaveLength(1)
    expect(tl).toContain('width: `${textColumnWidth}px`,')
    expect(tl).toContain('flex: `0 0 ${layout.textWidth + ROW_LEFT_BORDER}px`,')
    expect(tl).toContain('flex: `1 0 ${layout.soundZoneWidth}px`,')
    expect(tl).toContain('width: `${VFX_ZONE_WIDTH}px`,')
    expect(tl.match(/minWidth: `\$\{layout\.boardMinWidth \+ rowsBox\.gutter\}px`/g)).toHaveLength(2)
    expect(tl).toContain("overflowX: 'auto',")
    expect(tl).not.toMatch(/dividerPosition\}%/)
  })
  it('un bloc s’affiche et se glisse par sa colonne affichée, jusqu’à la dernière colonne de musique', () => {
    expect(sb).toContain('const left            = (displayColumn ?? soundTrack.column) * COLUMN_WIDTH')
    expect(sb).toContain('const startCol = p.displayColumn ?? p.soundTrack.column')
    expect(sb).toContain('Math.min(p.columnCount - 1, Math.round(startCol + dx / COLUMN_WIDTH))')
  })
  it('orchestration : la musique n’occupe pas les colonnes des bruitages (ni l’inverse)', () => {
    expect(orch).toContain('return isMusic(track) === music && track.column === c && ts <= endIdx && teR >= startIdx')
  })
})

describe('timelineLayout (étape 6 bis) : la partie son n’est jamais coupée', () => {
  const son = (n) => (SFX_COLUMNS + n) * 42 + VFX_ZONE_WIDTH
  it('largeur de la partie son = bruitages + musique + VFX (bordure comprise)', () => {
    expect(VFX_ZONE_WIDTH).toBe(98)
    expect(timelineLayout({ rowsWidth: 1000, musicColumns: 1 }).soundZoneWidth).toBe(434)
    expect(timelineLayout({ rowsWidth: 1000, musicColumns: 3 }).soundZoneWidth).toBe(518)
  })
  it('automatique : le texte prend exactement le reste, tout tient pile', () => {
    for (const n of [1, 2, 3, 5]) for (const w of [900, 1100, 1400]) {
      const l = timelineLayout({ rowsWidth: w, musicColumns: n })
      expect(ROW_LEFT_BORDER + l.textWidth + DIVIDER_WIDTH + l.soundZoneWidth).toBe(Math.max(w, l.boardMinWidth))
      expect(l.soundZoneWidth).toBe(son(n))
    }
  })
  it('trop étroit : le texte garde son minimum et la timeline devient plus large que l’écran (défilement)', () => {
    const l = timelineLayout({ rowsWidth: 600, musicColumns: 3 })
    expect(l.textWidth).toBe(TEXT_MIN_WIDTH)
    expect(l.boardMinWidth).toBe(3 + TEXT_MIN_WIDTH + DIVIDER_WIDTH + 518)
    expect(l.boardMinWidth).toBeGreaterThan(600)
  })
  it('séparateur tiré : le texte garde sa part, mais jamais au point de couper le son', () => {
    expect(timelineLayout({ rowsWidth: 1000, musicColumns: 1, userPercent: 30 }).textWidth).toBe(300)
    expect(timelineLayout({ rowsWidth: 1000, musicColumns: 1, userPercent: 80 }).textWidth).toBe(1000 - 3 - 6 - 434)
    expect(timelineLayout({ rowsWidth: 1000, musicColumns: 1, userPercent: 20 }).textWidth).toBe(TEXT_MIN_WIDTH)
  })
  it('pas encore mesuré (largeur 0) : valeurs sûres', () => {
    const l = timelineLayout({ rowsWidth: 0, musicColumns: 1 })
    expect(l.textWidth).toBe(TEXT_MIN_WIDTH)
  })
})
