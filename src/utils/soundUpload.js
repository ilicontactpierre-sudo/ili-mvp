// Envoi d'un son de la bibliothèque en ligne (Supabase), sorti de SoundLibraryPicker
// (étape 2b, 18/12/2026) pour servir aussi à « Prendre » dans l'inspecteur.
// Même chaîne qu'avant : compression MP3 dans le navigateur (FFmpeg WASM), URL signée,
// envoi direct à Supabase, puis entrée dans la table des sons.
import { FFmpeg } from '@ffmpeg/ffmpeg'
import { fetchFile, toBlobURL } from '@ffmpeg/util'

let ffmpeg = null
let ffmpegLoaded = null

async function loadFfmpeg() {
  if (!ffmpeg) ffmpeg = new FFmpeg()
  if (!ffmpegLoaded) {
    const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm'
    ffmpegLoaded = (async () => ffmpeg.load({
      coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
      wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
    }))().catch((e) => { ffmpegLoaded = null; throw e })
  }
  await ffmpegLoaded
  return ffmpeg
}

// file : un File ou un Blob (son nom sert à deviner l'extension ; « .wav » par défaut).
// Renvoie le son avec son URL publique.
export async function uploadSoundFile({ sound, file, adminPassword }) {
  if (!adminPassword) throw new Error('Mot de passe admin requis pour envoyer un son')
  const ff = await loadFfmpeg()
  const name = file?.name || sound.localPath || 'input.wav'
  const inputExt = (name.split('.').pop() || 'wav').toLowerCase()
  const inputName = `input.${inputExt}`
  const outputName = `${sound.id}.mp3`
  await ff.writeFile(inputName, await fetchFile(file))
  await ff.exec(['-i', inputName, '-codec:a', 'libmp3lame', '-qscale:a', '4', '-ar', '44100', outputName])
  const mp3Data = await ff.readFile(outputName)
  const mp3Blob = new Blob([mp3Data.buffer], { type: 'audio/mpeg' })

  const signedRes = await fetch('/api/get-upload-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: adminPassword, filename: outputName }),
  })
  if (!signedRes.ok) {
    const text = await signedRes.text()
    throw new Error(`URL signée échouée (${signedRes.status}) : ${text.slice(0, 200)}`)
  }
  const { signedUrl, publicUrl } = await signedRes.json()
  const uploadRes = await fetch(signedUrl, { method: 'PUT', headers: { 'Content-Type': 'audio/mpeg' }, body: mp3Blob })
  if (!uploadRes.ok) {
    const text = await uploadRes.text()
    throw new Error(`Upload Supabase échoué (${uploadRes.status}) : ${text.slice(0, 200)}`)
  }
  const saveRes = await fetch('/api/upload-sound', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: adminPassword, soundEntry: { ...sound, url: publicUrl } }),
  })
  if (!saveRes.ok) {
    const err = await saveRes.json().catch(() => ({}))
    throw new Error(`Mise à jour index échouée : ${err.error || saveRes.status}`)
  }
  return { ...sound, url: publicUrl }
}

// Lit un son du disque par le serveur local (npm run dev). null si le disque n'est pas
// joignable (admin en ligne, disque débranché) : il faut alors choisir le fichier à la main.
export async function fetchLocalSoundFile(sound) {
  if (!sound?.localPath) return null
  try {
    const res = await fetch(`/api/preview-sound?path=${encodeURIComponent(sound.localPath)}`)
    if (!res.ok) return null
    const blob = await res.blob()
    const filename = sound.localPath.split('/').pop().split('\\').pop()
    return new File([blob], filename, { type: blob.type || 'audio/wav' })
  } catch {
    return null
  }
}
