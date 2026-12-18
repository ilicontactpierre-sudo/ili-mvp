import { describe, it, expect, afterEach, vi } from 'vitest'
import { pathInside, fileFromDir, readSoundFile, playableUrl, howlFormat, _setRootForTests } from './diskAccess.js'

// Un faux dossier relié : { nom: sous-dossier | contenu de fichier }.
function fakeDir(name, tree) {
  return {
    name,
    async getDirectoryHandle(n) { if (typeof tree[n] !== 'object') throw new Error('absent'); return fakeDir(n, tree[n]) },
    async getFileHandle(n) { if (typeof tree[n] !== 'string') throw new Error('absent'); return { getFile: async () => new File([tree[n]], n) } },
  }
}
const LOCAL = '/Volumes/TM 14Go/KONTAKT Instruments/SAMPLE LIBRARY/SOUND DESIGN/BOOM Library/Doors/Airlock Open 01.wav'

describe('disque relié depuis l\'admin en ligne', () => {
  afterEach(() => { _setRootForTests(null); vi.unstubAllGlobals() })

  it('retrouve le fichier sous le dossier choisi, quel qu\'il soit', () => {
    expect(pathInside('SOUND DESIGN', LOCAL)).toEqual(['BOOM Library', 'Doors', 'Airlock Open 01.wav'])
    expect(pathInside('TM 14Go', LOCAL)).toEqual(['KONTAKT Instruments', 'SAMPLE LIBRARY', 'SOUND DESIGN', 'BOOM Library', 'Doors', 'Airlock Open 01.wav'])
    expect(pathInside('Autre', LOCAL)).toBeNull()
  })

  it('lit le fichier dans le dossier relié', async () => {
    const root = fakeDir('SOUND DESIGN', { 'BOOM Library': { Doors: { 'Airlock Open 01.wav': 'RIFF' } } })
    const file = await fileFromDir(root, pathInside('SOUND DESIGN', LOCAL))
    expect(file.name).toBe('Airlock Open 01.wav')
    _setRootForTests(root)
    expect((await readSoundFile({ localPath: LOCAL })).name).toBe('Airlock Open 01.wav')
  })

  it('sans dossier relié : le serveur local prend le relais ; sinon rien', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })))
    expect(await readSoundFile({ localPath: LOCAL })).toBeNull()
    expect(fetch).toHaveBeenCalledWith(`/api/preview-sound?path=${encodeURIComponent(LOCAL)}`)
  })

  it('adresse jouable : en ligne d\'abord, sinon le fichier du disque', async () => {
    expect(await playableUrl({ url: 'https://x/a.mp3', localPath: LOCAL })).toBe('https://x/a.mp3')
    _setRootForTests(fakeDir('SOUND DESIGN', { 'BOOM Library': { Doors: { 'Airlock Open 01.wav': 'RIFF' } } }))
    vi.stubGlobal('URL', { ...URL, createObjectURL: () => 'blob:son' })
    expect(await playableUrl({ localPath: LOCAL })).toBe('blob:son')
    expect(howlFormat({ localPath: '/a/b.aif' })).toEqual(['aiff'])
    expect(howlFormat({ localPath: LOCAL })).toEqual(['wav'])
  })
})
