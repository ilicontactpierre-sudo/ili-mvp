// Accès direct au disque de la bibliothèque depuis l'admin en ligne (étape 2c, 18/12/2026).
// Chrome permet de donner à une page l'accès à un dossier (File System Access) : on relie
// une fois le dossier de la bibliothèque, Chrome le retient, et on le réautorise d'un clic à
// chaque session. Les sons non envoyés en ligne s'écoutent alors et s'envoient sans Finder.
// Sans dossier relié : le serveur local (npm run dev) prend le relais, comme avant.

const DB = 'ili-disk'
const STORE = 'handles'
const KEY = 'library'

let root = null          // FileSystemDirectoryHandle autorisé, ou null
let listeners = new Set()
const urlCache = new Map() // localPath → objectURL (pour l'écoute)

const notify = () => listeners.forEach((fn) => { try { fn() } catch { /* écouteur retiré */ } })
export function onDiskChange(fn) { listeners.add(fn); return () => listeners.delete(fn) }
export const isDiskSupported = () => typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function'
export const linkedFolderName = () => root?.name || null

function idb(mode, fn) {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { resolve(null); return }
    const open = indexedDB.open(DB, 1)
    open.onupgradeneeded = () => open.result.createObjectStore(STORE)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      try {
        const tx = open.result.transaction(STORE, mode)
        const req = fn(tx.objectStore(STORE))
        tx.oncomplete = () => resolve(req?.result ?? null)
        tx.onerror = () => reject(tx.error)
      } catch (e) {
        reject(e)
      }
    }
  })
}

// Chemin du fichier à l'intérieur du dossier relié : la partie de localPath qui suit
// le dernier dossier portant son nom. Ex. dossier « SOUND DESIGN » et
// « /Volumes/TM 14Go/…/SOUND DESIGN/BOOM/Doors/a.wav » → ['BOOM', 'Doors', 'a.wav'].
export function pathInside(rootName, localPath) {
  if (!rootName || !localPath) return null
  const parts = String(localPath).split(/[\\/]+/).filter(Boolean)
  const i = parts.lastIndexOf(rootName)
  if (i === -1 || i === parts.length - 1) return null
  return parts.slice(i + 1)
}

export async function fileFromDir(dir, parts) {
  let d = dir
  for (const name of parts.slice(0, -1)) d = await d.getDirectoryHandle(name)
  const fh = await d.getFileHandle(parts[parts.length - 1])
  return fh.getFile()
}

// Au chargement : retrouve le dossier relié lors d'une session précédente, s'il est déjà autorisé.
export async function restoreDisk() {
  try {
    const handle = await idb('readonly', (s) => s.get(KEY))
    if (!handle) return 'none'
    const state = await handle.queryPermission?.({ mode: 'read' })
    if (state === 'granted') { root = handle; notify(); return 'linked' }
    return 'ask'
  } catch {
    return 'none'
  }
}

// Clic « Relier le disque » : réautorise le dossier connu, sinon demande de le choisir.
export async function linkDisk({ choose = false } = {}) {
  if (!isDiskSupported()) throw new Error('Il faut Chrome (ou Edge) pour relier un dossier.')
  let handle = choose ? null : await idb('readonly', (s) => s.get(KEY)).catch(() => null)
  if (handle) {
    const state = await handle.requestPermission?.({ mode: 'read' })
    if (state !== 'granted') handle = null
  }
  if (!handle) {
    handle = await window.showDirectoryPicker({ id: 'ili-bibliotheque', mode: 'read' })
    await idb('readwrite', (s) => s.put(handle, KEY)).catch(() => null)
  }
  root = handle
  urlCache.clear()
  notify()
  return handle.name
}

// Le fichier d'un son de la bibliothèque : par le dossier relié, sinon par le serveur local.
export async function readSoundFile(sound) {
  if (!sound?.localPath) return null
  if (root) {
    const parts = pathInside(root.name, sound.localPath)
    if (parts) {
      try { return await fileFromDir(root, parts) } catch { /* pas dans ce dossier */ }
    }
  }
  try {
    const res = await fetch(`/api/preview-sound?path=${encodeURIComponent(sound.localPath)}`)
    if (!res.ok) return null
    const blob = await res.blob()
    const name = sound.localPath.split(/[\\/]/).pop()
    return new File([blob], name, { type: blob.type || 'audio/wav' })
  } catch {
    return null
  }
}

// Une adresse jouable : l'URL en ligne, sinon le fichier du disque. null si introuvable.
export async function playableUrl(sound) {
  if (!sound) return null
  if (sound.url) return sound.url
  if (!sound.localPath) return null
  if (urlCache.has(sound.localPath)) return urlCache.get(sound.localPath)
  const file = await readSoundFile(sound)
  if (!file) return null
  const url = URL.createObjectURL(file)
  urlCache.set(sound.localPath, url)
  return url
}

// Format Howler d'après l'extension (une adresse blob: n'en a pas).
export function howlFormat(sound) {
  const ext = String(sound?.url || sound?.localPath || '').split('?')[0].split('.').pop().toLowerCase()
  if (!ext || ext.length > 5) return undefined
  return [ext === 'aif' ? 'aiff' : ext]
}

// Pour les tests.
export function _setRootForTests(handle) { root = handle; urlCache.clear(); listeners = new Set() }
