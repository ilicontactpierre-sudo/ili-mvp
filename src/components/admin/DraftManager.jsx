import { useState, useEffect, useCallback, useRef } from 'react'
import { plainCopy } from '../../utils/plainCopy'
import {
  draftKeys, settlePendingDraft, archiveAsVersion, dropAside, isQuotaError, computeSaveStatus, STATUS_COLORS,
  copyFileName, depsChanged, hasContent, touchWork, listOtherWorks, lastWork, workSnapshotToOpen, formatDay,
  normalizeVersions, updateVersions, isDraftEntry, nextVersionName, filterVersions, userContentSignature,
  copyTitle, duplicateWork, deleteWork, oldVersionsPlan,
} from '../../utils/draftStore.js'
function DraftManager({
  title,
  author,
  slug,
  bookUrl,
  mood,
  genre,
  description,
  segments,
  soundTracks,
  vfxTracks,
  seuil = [],
  direction = null,
  isSerial = false,
  parts = [],
  masterVolume = 1,
  pastedText = '',
  openedFromPublished = false,
  workBase = '',
  openNonce = 0,
  onOpenWork,
  apiRef,
  onRestore,
  onOpenPreview,
  isSplitView = false,
  onToggleSplit,
}) {
  // Voyant (étape 3) : l'état vit dans des refs, et `saveStatus` est recalculé chaque
  // seconde par une horloge et juste après chaque sauvegarde (refreshStatus).
  const lastSavedRef = useRef(null)
  const dirtySinceRef = useRef(null)
  const saveErrorRef = useRef(null)
  const autoSaveDueRef = useRef(null)
  // Contenu de référence (dernière ouverture ou sauvegarde) : le voyant ne passe à
  // « Modifié » que si le contenu en diffère vraiment (voir userContentSignature).
  const baselineSigRef = useRef(null)
  const [saveStatus, setSaveStatus] = useState(() => computeSaveStatus({ now: 0, openedFromPublished }))
  const [showVersions, setShowVersions] = useState(false)
  const [versions, setVersions] = useState([])
  const [showDraftBanner, setShowDraftBanner] = useState(false)
  const [draftInfo, setDraftInfo] = useState(null)
  const [saveFeedback, setSaveFeedback] = useState('')
  const [renamingId, setRenamingId] = useState(null)
  const [renameValue, setRenameValue] = useState('')
  const autoSaveTimerRef = useRef(null)
  const versionsRef = useRef(null)
  const snapshotDataRef = useRef({})
  snapshotDataRef.current = {
    title, author, slug, bookUrl, mood, genre, description,
    segments, soundTracks, vfxTracks, seuil, direction, isSerial, parts, masterVolume, pastedText,
    openedFromPublished,
    base: workBase || slug,
  }
  // Lot sérénité (08/12/2026) : un brouillon trouvé à l'ouverture n'est jamais écrasé
  // avant « Restaurer » ou « Ignorer » (voir utils/draftStore.js). settledRef : le
  // brouillon trouvé a été examiné ; holdRef : il n'a pas pu être mis à l'abri, donc on
  // n'écrit plus le brouillon.
  const settledRef = useRef(false)
  const holdRef = useRef(true)
  const settleTimerRef = useRef(null)
  // Dernier contenu vu par chaque effet (voir depsChanged : un simple défilement n'est pas une modification).
  const settleDepsRef = useRef(null)
  const saveDepsRef = useRef(null)
  // Étape 4 : tout est rangé sous la base fixe du travail, plus sous le slug.
  const base = workBase || slug
  const { draft: draftKey, history: versionsKey } = draftKeys(base)
  useEffect(() => {
    settledRef.current = false
    holdRef.current = true
    setShowDraftBanner(false)
    setDraftInfo(null)
    try {
      const savedVersions = localStorage.getItem(versionsKey)
      // Une liste vide aussi : ne jamais garder affichées les versions d'un autre travail.
      setVersions(normalizeVersions(savedVersions ? JSON.parse(savedVersions) : []))
    } catch (err) {
      console.error('Erreur chargement brouillon/versions:', err)
    }
  }, [draftKey, versionsKey, openNonce])
  // ── Étape 4 : autres travaux, « Reprendre », deux onglets ──
  const [versionFilter, setVersionFilter] = useState('all')   // 'all' | 'versions' | 'drafts'
  const draftCount = versions.filter(isDraftEntry).length
  const shownVersions = draftCount > 0 ? filterVersions(versions, versionFilter) : versions
  const [otherWorks, setOtherWorks] = useState([])
  const [showOtherWorks, setShowOtherWorks] = useState(false)
  const [mountBase] = useState(base)
  const [resumeOffer, setResumeOffer] = useState(() => {
    try { return lastWork(localStorage, base) } catch { return null }
  })
  const showResume = Boolean(resumeOffer && onOpenWork && base === mountBase)
  const [otherTabs, setOtherTabs] = useState('none')   // 'none' | 'any' | 'same'
  const tabIdRef = useRef(null)
  const othersRef = useRef(new Map())
  const channelRef = useRef(null)
  const refreshTabs = useCallback(() => {
    const now = Date.now()
    let any = false, same = false
    for (const [id, o] of othersRef.current) {
      if (now - o.at > 15000) { othersRef.current.delete(id); continue }
      any = true
      if (o.base === snapshotDataRef.current.base) same = true
    }
    const next = same ? 'same' : any ? 'any' : 'none'
    setOtherTabs(prev => (prev === next ? prev : next))
  }, [])
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined
    if (!tabIdRef.current) tabIdRef.current = Math.random().toString(36).slice(2)
    const me = tabIdRef.current
    const others = othersRef.current
    const ch = new BroadcastChannel('ili-admin')
    channelRef.current = ch
    const send = (type) => { try { ch.postMessage({ type, tab: me, base: snapshotDataRef.current.base }) } catch { /* canal fermé */ } }
    ch.onmessage = (e) => {
      const m = e.data || {}
      if (!m.tab || m.tab === me) return
      if (m.type === 'bye') others.delete(m.tab)
      else others.set(m.tab, { base: m.base, at: Date.now() })
      if (m.type === 'hello') send('here')
      refreshTabs()
    }
    send('hello')
    const beat = setInterval(() => { send('here'); refreshTabs() }, 5000)
    const bye = () => send('bye')
    window.addEventListener('pagehide', bye)
    return () => {
      clearInterval(beat)
      window.removeEventListener('pagehide', bye)
      send('bye')
      ch.close()
      channelRef.current = null
    }
  }, [refreshTabs])
  // Changement de travail : prévenir les autres onglets tout de suite.
  useEffect(() => {
    const ch = channelRef.current
    if (!ch || !tabIdRef.current) return
    try { ch.postMessage({ type: 'here', tab: tabIdRef.current, base }) } catch { /* canal fermé */ }
  }, [base])
  useEffect(() => () => {
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current)
    if (settleTimerRef.current) clearTimeout(settleTimerRef.current)
    autoSaveTimerRef.current = null
    settleTimerRef.current = null
  }, [])
  useEffect(() => {
    function handleClickOutside(event) {
      if (versionsRef.current && !versionsRef.current.contains(event.target)) {
        setShowVersions(false)
      }
    }
    if (showVersions) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [showVersions])
  const createSnapshot = useCallback(({ withPasted = false } = {}) => {
    const d = snapshotDataRef.current
    return {
      ...(withPasted ? { pastedText: d.pastedText || '' } : {}),
      masterVolume: d.masterVolume ?? 1,
      savedAt: new Date().toISOString(),
      title:       d.title       || 'Sans titre',
      author:      d.author      || '',
      slug:        d.slug        || '',
      bookUrl:     d.bookUrl     || '',
      mood:        d.mood        || '',
      genre:       d.genre       || '',
      description: d.description || '',
      segments:    d.isSerial ? [] : (d.segments    || []),
      soundTracks: d.isSerial ? [] : (d.soundTracks || []),
      vfxTracks:   d.isSerial ? [] : (d.vfxTracks   || []),
      seuil:       d.isSerial ? [] : (d.seuil        || []),
      ...(d.direction ? { direction: d.direction } : {}),
      isSerial:    d.isSerial,
      parts:       d.isSerial ? d.parts : [],
    }
  }, [])
  // Examine le brouillon trouvé pour cette histoire, une fois le contenu affiché stable.
  const refreshStatus = useCallback(() => {
    setSaveStatus(computeSaveStatus({
      error: saveErrorRef.current,
      dirtySince: dirtySinceRef.current,
      dueAt: autoSaveDueRef.current,
      lastSavedAt: lastSavedRef.current,
      now: Date.now(),
      openedFromPublished: Boolean(snapshotDataRef.current.openedFromPublished),
    }))
  }, [])
  useEffect(() => {
    const id = setInterval(refreshStatus, 1000)
    return () => clearInterval(id)
  }, [refreshStatus])
  // Une écriture du brouillon a réussi, ou a échoué : le voyant suit.
  const markSaved = useCallback(() => {
    baselineSigRef.current = userContentSignature(createSnapshot({ withPasted: true }))
    lastSavedRef.current = new Date()
    dirtySinceRef.current = null
    saveErrorRef.current = null
    refreshStatus()
  }, [refreshStatus, createSnapshot])
  const markFailed = useCallback((kind) => {
    saveErrorRef.current = saveErrorRef.current || { kind, since: dirtySinceRef.current || new Date() }
    refreshStatus()
  }, [refreshStatus])
  const settleDraft = useCallback(() => {
    if (settleTimerRef.current) { clearTimeout(settleTimerRef.current); settleTimerRef.current = null }
    const current = createSnapshot({ withPasted: true })
    const res = settlePendingDraft(localStorage, draftKeys(snapshotDataRef.current.base), current)
    settledRef.current = true
    holdRef.current = res.hold
    baselineSigRef.current = userContentSignature(current)
    // Histoire (ou slug) changée : aucune sauvegarde encore sous ce nom. Un travail déjà
    // modifié et pas encore sauvegardé reste « modifié » (ex. : on tape le titre).
    lastSavedRef.current = null
    saveErrorRef.current = res.hold ? { kind: 'hold', since: new Date() } : null
    refreshStatus()
    if (res.versions) setVersions(res.versions)
    if (res.error) console.error('Brouillon de secours : impossible de le mettre de côté (' + res.error + ') — sauvegarde auto suspendue')
    setDraftInfo(res.pending)
    setShowDraftBanner(Boolean(res.pending))
  }, [createSnapshot, refreshStatus])
  // Brouillon de secours — silencieux, écrasé à chaque fois. Si le quota est
  // dépassé, on échoue proprement sans casser l'app (juste un log console) :
  // ce n'est qu'un filet de sécurité, pas une action demandée par l'utilisateur.
  // Renvoie true si le brouillon est écrit, false sinon (le voyant passe au rouge).
  const saveAutoDraft = useCallback(() => {
    if (!settledRef.current) settleDraft()
    if (holdRef.current) return false
    const snapshot = createSnapshot({ withPasted: true })
    const dKey = draftKeys(snapshotDataRef.current.base).draft
    // Travail encore vide (admin tout juste ouvert) : rien à écrire.
    if (!hasContent(snapshot) && !snapshot.pastedText && localStorage.getItem(dKey) == null) {
      dirtySinceRef.current = null
      refreshStatus()
      return true
    }
    try {
      localStorage.setItem(dKey, JSON.stringify(snapshot))
      touchWork(localStorage, snapshotDataRef.current.base, snapshot)
      markSaved()
      return true
    } catch (err) {
      console.error('Erreur auto-save (non bloquant) :', err)
      markFailed(isQuotaError(err) ? 'quota' : 'write')
      return false
    }
  }, [createSnapshot, settleDraft, markSaved, markFailed, refreshStatus])
  // Créer une nouvelle version NOMMÉE. Renvoie l'entrée créée, ou la chaîne
  // 'quota_exceeded' si le stockage local est plein, ou null pour toute
  // autre erreur — handleManualSave adapte son message selon le cas.
  const saveNewVersion = useCallback(() => {
    if (!settledRef.current) settleDraft()
    const snapshot = createSnapshot()
    const { history: vKey, draft: dKey } = draftKeys(snapshotDataRef.current.base)
    try {
      const existing = JSON.parse(localStorage.getItem(vKey) || '[]')
      const entry = {
        id: `v_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: nextVersionName(existing),
        ...snapshot,
      }
      const next = [entry, ...existing]
      localStorage.setItem(vKey, JSON.stringify(next))
      if (!holdRef.current) localStorage.setItem(dKey, JSON.stringify({ ...snapshot, pastedText: snapshotDataRef.current.pastedText || '' }))
      setVersions(next)
      touchWork(localStorage, snapshotDataRef.current.base, snapshot)
      if (!holdRef.current) markSaved()
      return entry
    } catch (err) {
      console.error('Erreur sauvegarde version:', err)
      markFailed(isQuotaError(err) ? 'quota' : 'write')
      return isQuotaError(err) ? 'quota_exceeded' : null
    }
  }, [createSnapshot, settleDraft, markSaved, markFailed])
  // Le brouillon trouvé est examiné 1 s après le dernier changement affiché (le temps
  // que l'histoire chargée soit entièrement en place).
  useEffect(() => {
    const deps = [draftKey, openNonce, segments, soundTracks, vfxTracks, seuil, direction, parts, isSerial, title, author, slug, bookUrl, mood, genre, description, masterVolume, pastedText]
    const changed = depsChanged(settleDepsRef.current, deps)
    settleDepsRef.current = deps
    if (!changed) return
    if (settledRef.current) return
    if (settleTimerRef.current) clearTimeout(settleTimerRef.current)
    settleTimerRef.current = setTimeout(settleDraft, 1000)
  }, [draftKey, openNonce, segments, soundTracks, vfxTracks, seuil, direction, parts, isSerial, title, author, slug, bookUrl, mood, genre, description, masterVolume, pastedText, settleDraft])
  // Sauvegarde auto au plus 30 s après la PREMIÈRE modification non sauvegardée,
  // même si les modifications continuent (avant : 30 s après la dernière).
  // Une écriture ratée est retentée 30 s plus tard, même sans nouvelle modification.
  useEffect(() => {
    const deps = [segments, soundTracks, vfxTracks, seuil, direction, parts, isSerial, title, author, slug, bookUrl, mood, genre, description, masterVolume, pastedText]
    const changed = depsChanged(saveDepsRef.current, deps)
    saveDepsRef.current = deps
    if (!changed) return
    if (settledRef.current && !dirtySinceRef.current &&
        userContentSignature(createSnapshot({ withPasted: true })) !== baselineSigRef.current) {
      dirtySinceRef.current = new Date()
    }
    if (autoSaveTimerRef.current) return
    const tick = () => {
      autoSaveTimerRef.current = null
      autoSaveDueRef.current = null
      if (!saveAutoDraft()) {
        autoSaveTimerRef.current = setTimeout(tick, 30000)
        autoSaveDueRef.current = Date.now() + 30000
      }
    }
    autoSaveTimerRef.current = setTimeout(tick, 30000)
    autoSaveDueRef.current = Date.now() + 30000
  }, [segments, soundTracks, vfxTracks, seuil, direction, parts, isSerial, title, author, slug, bookUrl, mood, genre, description, masterVolume, pastedText, saveAutoDraft, createSnapshot])
  useEffect(() => {
    function handleBeforeUnload() { saveAutoDraft() }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [saveAutoDraft])
  // Étape 5 : « Sauvegarder d'abord » (panneau de publication) crée une version nommée.
  useEffect(() => {
    const onSaveSignal = () => { saveNewVersion() }
    window.addEventListener('ili-save-draft', onSaveSignal)
    return () => window.removeEventListener('ili-save-draft', onSaveSignal)
  }, [saveNewVersion])
  // Étape 5 : l'admin met le travail en cours à l'abri avant d'en changer (Charger,
  // Nouvelle histoire). flush() renvoie false si la sauvegarde a échoué.
  useEffect(() => {
    if (!apiRef) return undefined
    apiRef.current = { flush: saveAutoDraft }
    return () => { apiRef.current = null }
  }, [apiRef, saveAutoDraft])
  // Copie de secours : un fichier .json enregistré sur l'ordinateur, sans réseau.
  const handleDownloadCopy = () => {
    try {
      const snapshot = { ...createSnapshot({ withPasted: true }), savedAt: new Date().toISOString() }
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = copyFileName(snapshot.slug, Date.now())
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
    } catch (err) {
      alert('Téléchargement impossible : ' + err.message)
    }
  }
  // « Libérer de la place » : le nettoyage existant, puis une sauvegarde aussitôt.
  const handleFreeSpace = () => {
    if (!handleCleanupOtherStories()) return
    if (holdRef.current) settledRef.current = false   // réexaminer le brouillon en attente
    saveAutoDraft()
  }
  const handleManualSave = () => {
    const result = saveNewVersion()
    if (result === 'quota_exceeded') {
      setSaveFeedback('❌ Stockage plein')
      setTimeout(() => setSaveFeedback(''), 3000)
      alert(
        "Impossible de sauvegarder : le stockage local de ton navigateur est plein.\n\n" +
        "Utilise le bouton 🧹 à côté de \"Versions\" pour libérer de l'espace " +
        "(supprime les anciennes versions des autres histoires, celle-ci n'est pas touchée), " +
        "ou supprime quelques versions existantes dans la liste."
      )
      return
    }
    if (result) {
      setSaveFeedback('✓ Sauvegardé')
      setTimeout(() => setSaveFeedback(''), 2000)
    } else {
      setSaveFeedback('❌ Erreur')
      setTimeout(() => setSaveFeedback(''), 2500)
    }
  }
  // Ouvrir un autre travail : le travail en cours est d'abord sauvegardé.
  const openWork = (summary) => {
    const snap = workSnapshotToOpen(summary)
    if (!snap || !onOpenWork) return
    if (!saveAutoDraft() && !window.confirm(
      "Le travail en cours n'a pas pu être sauvegardé (stockage plein).\n\n" +
      'Ouvrir quand même « ' + (summary.title || 'Sans titre') + ' » ? Les modifications non sauvegardées seraient perdues.'
    )) return
    setShowVersions(false)
    setShowOtherWorks(false)
    setResumeOffer(null)
    onOpenWork(summary.base, snap)
  }
  const toggleVersions = () => {
    if (!showVersions) {
      try { setOtherWorks(listOtherWorks(localStorage, base)) } catch { setOtherWorks([]) }
    }
    setShowVersions(!showVersions)
  }
  const handleLoadVersion = (snapshot) => {
    if (!window.confirm(`Charger "${snapshot.name}" dans l'éditeur ?\n\nLes modifications non sauvegardées seront perdues.`)) {
      return
    }
    if (onRestore) onRestore(snapshot)
    setShowVersions(false)
  }
  const startRename = (v) => {
    setRenamingId(v.id)
    setRenameValue(v.name)
  }
  const confirmRename = (id) => {
    const trimmed = renameValue.trim()
    if (!trimmed) { setRenamingId(null); return }
    // Relire le stockage d'abord : un autre onglet a pu ajouter une version entre-temps.
    try {
      setVersions(updateVersions(localStorage, draftKeys(base), list => list.map(v => v.id === id ? { ...v, name: trimmed } : v)))
    } catch (err) { console.error(err) }
    setRenamingId(null)
  }
  const handleDeleteVersion = (v) => {
    if (!window.confirm(`Supprimer définitivement la version "${v.name}" ?\n\nCette action est irréversible (mais n'affecte que ton brouillon local — rien de publié n'est touché).`)) {
      return
    }
    // Relire le stockage d'abord : un autre onglet a pu ajouter une version entre-temps.
    try {
      setVersions(updateVersions(localStorage, draftKeys(base), list => list.filter(x => x.id !== v.id)))
    } catch (err) { console.error(err) }
  }
  // Fait de la place sans jamais supprimer une histoire : seules les anciennes versions
  // des AUTRES histoires partent (voir oldVersionsPlan).
  const handleCleanupOtherStories = () => {
    try {
      const plan = oldVersionsPlan(localStorage, base)
      if (plan.count === 0) {
        alert("Aucune ancienne version à nettoyer.\n\nPour gagner de la place, supprime une copie dont tu n'as plus besoin : Versions › Autres travaux › 🗑.")
        return false
      }
      const approxKB = Math.max(1, Math.round(plan.bytes / 1024))
      if (!window.confirm(
        `Supprimer ${plan.count} ancienne(s) version(s) de tes autres histoires (~${approxKB} Ko) ?\n\n` +
        `Chaque histoire garde son brouillon et sa dernière version. Celle-ci n'est pas touchée, ni rien de publié.`
      )) return false
      plan.entries.forEach(([key, keep]) => localStorage.setItem(key, keep))
      alert(`~${approxKB} Ko libérés. Tu peux réessayer de sauvegarder.`)
      return true
    } catch (err) {
      alert('Erreur lors du nettoyage : ' + err.message)
    }
    return false
  }
  // ── Dupliquer : une copie à part, ouverte aussitôt ; l'original est sauvegardé d'abord ──
  const [copyName, setCopyName] = useState(null) // null : fermé
  const [copyError, setCopyError] = useState('')
  const [copyPlain, setCopyPlain] = useState(false) // « Texte seul »
  const copyRef = useRef(null)
  const startCopy = () => {
    if (copyName !== null) { setCopyName(null); return }
    setCopyError('')
    setCopyPlain(false)
    setCopyName(proposedName(false))
  }
  const proposedName = (plain) => {
    let titles = []
    try { titles = listOtherWorks(localStorage, null).map(w => w.title) } catch { /* stockage illisible */ }
    return copyTitle(title, titles, plain ? 'VIERGE' : 'TEST')
  }
  // Le nom proposé suit le choix, sauf si l'auteur l'a déjà changé.
  const chooseCopy = (plain) => {
    if (copyName === proposedName(copyPlain)) setCopyName(proposedName(plain))
    setCopyPlain(plain)
  }
  const confirmCopy = async () => {
    const name = (copyName || '').trim()
    if (!name) return
    if (name === (title || '').trim()) { setCopyError('Donne un autre nom que l\'original.'); return }
    let published = []
    try {
      const data = await (await fetch('/stories/index.json')).json()
      published = (data.stories || data || []).map(s => s.id)
    } catch { /* hors ligne : les slugs connus ici suffisent */ }
    if (!saveAutoDraft()) { setCopyError('L\'original n\'a pas pu être sauvegardé : rien n\'a été copié.'); return }
    const res = duplicateWork(localStorage, copyPlain ? plainCopy(createSnapshot({ withPasted: true })) : createSnapshot({ withPasted: true }), name, published)
    if (!res.ok) { setCopyError(res.error === 'quota' ? 'Stockage plein : rien n\'a été copié. Fais de la place avec 🧹.' : 'La copie a échoué : rien n\'a changé.'); return }
    setCopyName(null)
    setResumeOffer(null)
    setShowVersions(false)
    onOpenWork(res.base, res.snapshot)
    setSaveFeedback('✓ Copie ouverte')
    setTimeout(() => setSaveFeedback(''), 2500)
  }
  useEffect(() => {
    if (copyName === null) return undefined
    const out = (e) => { if (!copyRef.current?.contains(e.target)) setCopyName(null) }
    document.addEventListener('mousedown', out)
    return () => document.removeEventListener('mousedown', out)
  }, [copyName])
  const handleDeleteWork = (w) => {
    if (!window.confirm(`Supprimer « ${w.title || 'Sans titre'} » de ce navigateur (brouillon et ${w.versionsCount} version(s)) ?\n\nIrréversible. L'histoire ouverte et celles déjà publiées ne sont pas touchées.`)) return
    try {
      deleteWork(localStorage, w.base)
      setOtherWorks(listOtherWorks(localStorage, base))
      if (resumeOffer?.base === w.base) setResumeOffer(null)
    } catch (err) { alert('Suppression impossible : ' + err.message) }
  }
  const handleRestoreDraft = () => {
    if (!draftInfo) return
    if (!window.confirm(`Restaurer le brouillon de secours (sauvegardé automatiquement) ?\n\nLes modifications non sauvegardées seront perdues.`)) {
      return
    }
    if (onRestore) onRestore(draftInfo)
    dropAside(localStorage, draftKeys(snapshotDataRef.current.base))
    holdRef.current = false
    setShowDraftBanner(false)
    setDraftInfo(null)
  }
  // « Ignorer » ne supprime rien : le brouillon devient une version nommée.
  const handleIgnoreDraft = () => {
    if (!draftInfo) return
    const keys = draftKeys(snapshotDataRef.current.base)
    const res = archiveAsVersion(localStorage, keys, draftInfo)
    if (!res.ok) {
      alert(
        "Impossible de ranger ce brouillon dans les versions : le stockage local est plein.\n\n" +
        "Il reste en attente, rien n'est perdu. Libère de la place (bouton 🧹 ou supprime de vieilles versions), puis réessaie."
      )
      return
    }
    setVersions(res.versions)
    dropAside(localStorage, keys)
    holdRef.current = false
    setShowDraftBanner(false)
    setDraftInfo(null)
    setSaveFeedback('✓ Rangé dans les versions')
    setTimeout(() => setSaveFeedback(''), 2500)
  }
  const getSegmentCount = (snapshot) => {
    if (snapshot.isSerial && Array.isArray(snapshot.parts)) {
      return snapshot.parts.reduce((acc, p) => acc + (p.segments?.length ?? 0), 0)
    }
    return snapshot.segments ? snapshot.segments.length : 0
  }
  return (
    <>
      {showDraftBanner && draftInfo && (
        <div data-sticky="draftbanner" style={{
          position: 'sticky', top: 0, zIndex: 700,
          padding: '0.75rem 1rem',
          backgroundColor: 'var(--color-bg-accent)',
          borderBottom: '1px solid var(--color-border)',
          display: 'flex', alignItems: 'center', gap: '1rem',
          fontSize: '0.875rem'
        }}>
          <span style={{ color: 'var(--color-text-secondary)' }}>
            Un brouillon de secours existe (sauvegardé {new Date(draftInfo.savedAt).toLocaleString('fr-FR')})
          </span>
          <button onClick={handleRestoreDraft} style={{
            padding: '0.25rem 0.75rem', backgroundColor: 'var(--color-primary)',
            color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.875rem'
          }}>Restaurer</button>
          <button onClick={handleIgnoreDraft} title="Le brouillon est rangé dans les versions : rien n'est supprimé" style={{
            padding: '0.25rem 0.75rem', backgroundColor: 'transparent',
            color: 'var(--color-text-secondary)', border: '1px solid var(--color-border)',
            borderRadius: '4px', cursor: 'pointer', fontSize: '0.875rem'
          }}>Ignorer</button>
        </div>
      )}
      {/* Barre de statut — zIndex 600 : volontairement au-dessus de la barre
          flottante de navigation (zIndex 500 dans AdminPage) pour que le
          menu déroulant Versions ne passe jamais derrière elle. */}
      <div data-sticky="draftbar" style={{
        position: 'sticky', top: showDraftBanner ? 52 : 0, zIndex: 600,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '0.5rem 1rem', backgroundColor: 'var(--color-bg-secondary)',
        borderBottom: '1px solid var(--color-border)', fontSize: '0.875rem'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <span style={{ fontWeight: 'bold', color: 'var(--color-text-focus)' }}>⬡ ILi Admin</span>
          <span style={{ color: 'var(--color-text-secondary)' }}>{title || 'Sans titre'}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--color-text-secondary)' }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: STATUS_COLORS[saveStatus.tone].dot }} />
            <span data-save-status={saveStatus.tone} style={{ color: STATUS_COLORS[saveStatus.tone].text, fontWeight: saveStatus.tone === 'error' ? 600 : 400 }}>
              {saveFeedback || saveStatus.text}
            </span>
          </div>
          {onToggleSplit && (
            <button onClick={onToggleSplit} title={isSplitView ? "Fermer l'aperçu latéral" : "Ouvrir l'aperçu latéral"} style={{
              padding: '0.25rem 0.75rem',
              backgroundColor: isSplitView ? '#1a1a2e' : 'var(--color-bg-accent)',
              color: isSplitView ? '#fff' : 'var(--color-text)',
              border: isSplitView ? '1px solid #1a1a2e' : '1px solid var(--color-border)',
              borderRadius: '4px', cursor: 'pointer', fontSize: '0.875rem',
              display: 'flex', alignItems: 'center', gap: '0.25rem', transition: 'all 0.15s ease',
            }}>{isSplitView ? '▣ Split actif' : '▣ Split'}</button>
          )}
          {onOpenPreview && (
            <button onClick={onOpenPreview} title="Aperçu plein écran" style={{
              padding: '0.25rem 0.75rem', backgroundColor: 'var(--color-bg-accent)',
              color: 'var(--color-text)', border: '1px solid var(--color-border)',
              borderRadius: '4px', cursor: 'pointer', fontSize: '0.875rem',
              display: 'flex', alignItems: 'center', gap: '0.25rem'
            }}>👁 Aperçu</button>
          )}
          <button onClick={handleManualSave} style={{
            padding: '0.25rem 0.75rem',
            backgroundColor: saveFeedback ? (saveFeedback.startsWith('❌') ? '#dc3545' : '#28a745') : 'var(--color-primary)',
            color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.875rem'
          }}>{saveFeedback || '💾 Sauvegarder'}</button>
          {onOpenWork && (
            <div style={{ position: 'relative' }} ref={copyRef}>
              <button onClick={startCopy} disabled={!hasContent({ savedAt: 1, isSerial, segments, parts })} aria-expanded={copyName !== null}
                title="Créer une copie à part pour essayer, sans toucher à celle-ci" style={{
                  padding: '0.25rem 0.75rem', backgroundColor: 'var(--color-bg-accent)',
                  color: 'var(--color-text)', border: '1px solid var(--color-border)',
                  borderRadius: '4px', cursor: 'pointer', fontSize: '0.875rem', whiteSpace: 'nowrap'
                }}>⧉ Dupliquer</button>
              {copyName !== null && (
                <form onSubmit={(e) => { e.preventDefault(); confirmCopy() }} onKeyDown={(e) => { if (e.key === 'Escape') setCopyName(null) }} style={{
                  position: 'absolute', top: '100%', right: 0, marginTop: '0.4rem', width: '320px', padding: '1rem',
                  backgroundColor: 'var(--color-bg)', border: '1px solid var(--color-border)', borderRadius: '8px',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.35)', zIndex: 1000
                }}>
                  <label htmlFor="copy-name" style={{ display: 'block', fontWeight: 600, marginBottom: '0.5rem', color: 'var(--color-text)' }}>Nom de la copie</label>
                  <input id="copy-name" autoFocus onFocus={(e) => e.target.select()} value={copyName} maxLength={120}
                    onChange={(e) => { setCopyName(e.target.value); setCopyError('') }} style={{
                      width: '100%', boxSizing: 'border-box', padding: '0.55rem 0.65rem', fontSize: '0.9rem', borderRadius: '6px',
                      border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text)'
                    }} />
                  <div role="radiogroup" aria-label="Que copier ?" style={{ marginTop: '0.75rem' }}>
                    {[[false, 'Tout', 'texte, effets, jeux et sons'], [true, 'Texte seul', 'le découpage, sans mise en scène. Gardés : images, vidéos, réglage du volume']].map(([plain, label, hint]) => (
                      <label key={label} style={{ display: 'flex', gap: '0.5rem', padding: '0.35rem 0', cursor: 'pointer', fontSize: '0.85rem', lineHeight: 1.4, color: 'var(--color-text)' }}>
                        <input type="radio" name="copy-kind" checked={copyPlain === plain} onChange={() => chooseCopy(plain)} style={{ flex: 'none', marginTop: '0.2rem' }} />
                        <span><strong>{label}</strong><span style={{ color: 'var(--color-text-secondary)' }}> : {hint}</span></span>
                      </label>
                    ))}
                  </div>
                  <p role={copyError ? 'alert' : undefined} style={{ margin: '0.5rem 0 0.8rem', fontSize: '0.8rem', lineHeight: 1.45, color: copyError ? '#ff8a94' : 'var(--color-text-secondary)' }}>
                    {copyError || 'L\'original est sauvegardé et ne bougera plus. La copie s\'ouvre.'}
                  </p>
                  <button type="submit" disabled={!copyName.trim()} style={{
                    width: '100%', padding: '0.55rem', backgroundColor: 'var(--color-primary)', color: 'white',
                    border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '0.875rem', fontWeight: 600
                  }}>Créer la copie</button>
                </form>
              )}
            </div>
          )}
          {/* Nettoyage rapide du stockage — corrige les QuotaExceededError */}
          <button
            onClick={handleCleanupOtherStories}
            title="Faire de la place : supprime les anciennes versions de tes autres histoires, jamais une histoire entière"
            style={{
              padding: '0.25rem 0.5rem', backgroundColor: 'var(--color-bg)',
              color: 'var(--color-text-secondary)', border: '1px solid var(--color-border)',
              borderRadius: '4px', cursor: 'pointer', fontSize: '0.875rem'
            }}
          >🧹</button>
          <div style={{ position: 'relative' }} ref={versionsRef}>
            <button onClick={toggleVersions} style={{
              padding: '0.25rem 0.75rem', backgroundColor: 'var(--color-bg)',
              color: 'var(--color-text)', border: '1px solid var(--color-border)',
              borderRadius: '4px', cursor: 'pointer', fontSize: '0.875rem'
            }}>Versions ({versions.length}) {showVersions ? '▲' : '▾'}</button>
            {showVersions && (
              // right: 150px — décalé pour ne jamais chevaucher la barre
              // flottante de navigation (Haut/Timeline/Publication/undo-redo),
              // qui occupe la colonne tout à droite de l'écran.
              <div style={{
                position: 'absolute', top: '100%', right: '150px', marginTop: '0.25rem',
                backgroundColor: 'var(--color-bg)', border: '1px solid var(--color-border)',
                borderRadius: '4px', boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
                minWidth: '320px', maxHeight: '420px', overflow: 'auto', zIndex: 1000
              }}>
                <div style={{
                  padding: '0.5rem 0.75rem', borderBottom: '1px solid var(--color-border)',
                  fontWeight: 'bold', fontSize: '0.875rem'
                }}>
                  Versions de cette histoire ({versions.length})
                </div>
                {/* Filtre, seulement s'il y a des brouillons rangés parmi les versions. */}
                {draftCount > 0 && (
                  <div role="group" aria-label="Afficher" style={{
                    display: 'flex', gap: '0.25rem', padding: '0.45rem 0.75rem',
                    borderBottom: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg-secondary)'
                  }}>
                    {[
                      ['all', 'Tout', versions.length],
                      ['versions', 'Versions', versions.length - draftCount],
                      ['drafts', 'Brouillons', draftCount],
                    ].map(([key, label, n]) => (
                      <button key={key} onClick={() => setVersionFilter(key)} aria-pressed={versionFilter === key} style={{
                        flex: 1, padding: '0.3rem 0.4rem', fontSize: '0.75rem', borderRadius: '4px', cursor: 'pointer',
                        border: '1px solid ' + (versionFilter === key ? 'var(--color-primary)' : 'var(--color-border)'),
                        backgroundColor: versionFilter === key ? 'rgba(99,102,241,0.18)' : 'transparent',
                        color: versionFilter === key ? 'var(--color-text)' : 'var(--color-text-secondary)',
                        fontWeight: versionFilter === key ? 600 : 400
                      }}>{label} ({n})</button>
                    ))}
                  </div>
                )}
                {versions.length > 15 && (
                  <div style={{
                    padding: '0.5rem 0.75rem', fontSize: '0.72rem', color: '#b8860b',
                    backgroundColor: 'rgba(255,193,7,0.08)', borderBottom: '1px solid var(--color-border)'
                  }}>
                    💡 {versions.length} versions stockées — pense à supprimer celles dont tu n'as plus besoin.
                  </div>
                )}
                {versions.length === 0 && (
                  <div style={{ padding: '1rem', textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
                    Aucune version enregistrée. Clique sur "💾 Sauvegarder".
                  </div>
                )}
                {versions.length > 0 && shownVersions.length === 0 && (
                  <div style={{ padding: '1rem', textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: '0.8125rem' }}>
                    {versionFilter === 'drafts' ? 'Aucun brouillon rangé.' : 'Aucune version enregistrée.'}
                  </div>
                )}
                {shownVersions.map((v) => (
                  <div key={v.id} style={{
                    padding: '0.5rem 0.75rem',
                    borderBottom: '1px solid var(--color-border)',
                    display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8125rem'
                  }}>
                    {renamingId === v.id ? (
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <input
                          autoFocus
                          value={renameValue}
                          onChange={e => setRenameValue(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') confirmRename(v.id)
                            if (e.key === 'Escape') setRenamingId(null)
                          }}
                          style={{ flex: 1, padding: '0.25rem 0.4rem', fontSize: '0.8125rem', border: '1px solid var(--color-border)', borderRadius: '4px' }}
                        />
                        <button onClick={() => confirmRename(v.id)} style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem', border: 'none', borderRadius: '4px', backgroundColor: '#28a745', color: '#fff', cursor: 'pointer' }}>✓</button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                        <div style={{ fontWeight: 500, display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0 }}>
                          {isDraftEntry(v) && (
                            <span style={{
                              flexShrink: 0, padding: '0 0.4rem', borderRadius: '999px', fontSize: '0.68rem', fontWeight: 500,
                              color: '#f5b754', border: '1px solid rgba(245,183,84,0.45)'
                            }}>brouillon</span>
                          )}
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }} title={v.name}>
                            {isDraftEntry(v) ? v.name.replace(/^Brouillon (?=mis de côté)/, '') : v.name}
                          </span>
                        </div>
                        <button onClick={() => startRename(v)} title="Renommer" style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>✏️</button>
                      </div>
                    )}
                    <div style={{ color: 'var(--color-text-secondary)', fontSize: '0.75rem' }}>
                      {new Date(v.savedAt).toLocaleString('fr-FR')} — {getSegmentCount(v)} segments
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      <button onClick={() => handleLoadVersion(v)} style={{
                        flex: 1, padding: '0.3rem 0.5rem', fontSize: '0.75rem',
                        backgroundColor: 'var(--color-primary)', color: 'white',
                        border: 'none', borderRadius: '4px', cursor: 'pointer'
                      }}>↺ Charger</button>
                      <button onClick={() => handleDeleteVersion(v)} style={{
                        padding: '0.3rem 0.6rem', fontSize: '0.75rem',
                        backgroundColor: 'rgba(220,53,69,0.12)', color: '#dc3545',
                        border: '1px solid rgba(220,53,69,0.25)', borderRadius: '4px', cursor: 'pointer'
                      }}>🗑</button>
                    </div>
                  </div>
                ))}
                {/* Étape 4 : les autres travaux de ce navigateur, repliés par défaut. */}
                {onOpenWork && (
                  <div style={{ borderTop: '2px solid var(--color-border)' }}>
                    <button
                      onClick={() => setShowOtherWorks(!showOtherWorks)}
                      aria-expanded={showOtherWorks}
                      style={{
                        width: '100%', display: 'flex', alignItems: 'center', gap: '0.5rem',
                        padding: '0.6rem 0.75rem', background: 'var(--color-bg-secondary)', border: 'none',
                        cursor: 'pointer', fontSize: '0.8125rem', fontWeight: 600, color: 'var(--color-text)', textAlign: 'left'
                      }}
                    >
                      <span style={{ flex: 1 }}>Autres travaux dans ce navigateur</span>
                      <span style={{
                        minWidth: '1.4rem', padding: '0 0.4rem', borderRadius: '999px', textAlign: 'center',
                        backgroundColor: 'var(--color-bg)', border: '1px solid var(--color-border)',
                        fontSize: '0.72rem', fontWeight: 500, color: 'var(--color-text-secondary)'
                      }}>{otherWorks.length}</span>
                      <span aria-hidden="true" style={{ color: 'var(--color-text-secondary)' }}>{showOtherWorks ? '▲' : '▾'}</span>
                    </button>
                    {showOtherWorks && otherWorks.length === 0 && (
                      <div style={{ padding: '0.75rem', fontSize: '0.8125rem', color: 'var(--color-text-secondary)', textAlign: 'center' }}>
                        Aucun autre travail enregistré ici.
                      </div>
                    )}
                    {showOtherWorks && otherWorks.map((w) => (
                      <div key={w.base} data-other-work={w.base} style={{
                        display: 'flex', alignItems: 'center', gap: '0.75rem',
                        padding: '0.55rem 0.75rem', borderTop: '1px solid var(--color-border)', fontSize: '0.8125rem'
                      }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                            title={w.title || 'Sans titre'}>
                            {w.title || 'Sans titre'}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--color-text-secondary)', marginTop: '0.1rem' }}>
                            {w.lastAt ? `modifié le ${formatDay(w.lastAt)}` : 'date inconnue'}
                            {w.versionsCount > 0 && ` · ${w.versionsCount} version${w.versionsCount > 1 ? 's' : ''}`}
                            {w.aside && ' · brouillon en attente'}
                          </div>
                        </div>
                        <button onClick={() => openWork(w)} style={{
                          padding: '0.3rem 0.7rem', fontSize: '0.75rem', flexShrink: 0,
                          backgroundColor: 'var(--color-primary)', color: 'white',
                          border: 'none', borderRadius: '4px', cursor: 'pointer'
                        }}>Ouvrir</button>
                        <button onClick={() => handleDeleteWork(w)} title="Supprimer ce travail de ce navigateur" aria-label={`Supprimer ${w.title || 'Sans titre'}`} style={{
                          padding: '0.3rem 0.5rem', fontSize: '0.75rem', flexShrink: 0,
                          backgroundColor: 'rgba(220,53,69,0.12)', color: '#dc3545',
                          border: '1px solid rgba(220,53,69,0.25)', borderRadius: '4px', cursor: 'pointer'
                        }}>🗑</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      {/* Étape 4 : reprendre le dernier travail (à l'ouverture de l'admin seulement). */}
      {showResume && (
        <div data-resume-offer style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap',
          padding: '0.6rem 1rem', backgroundColor: 'rgba(74,91,212,0.07)',
          borderBottom: '1px solid var(--color-border)', fontSize: '0.875rem'
        }}>
          <span style={{ color: 'var(--color-text)' }}>
            Reprendre ton dernier travail <strong>« {resumeOffer.title || 'Sans titre'} »</strong>
            <span style={{ color: 'var(--color-text-secondary)' }}>{resumeOffer.lastAt ? ` (modifié le ${formatDay(resumeOffer.lastAt)})` : ''}</span> ?
          </span>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button onClick={() => openWork(resumeOffer)} style={{
              padding: '0.35rem 0.9rem', backgroundColor: 'var(--color-primary)', color: 'white',
              border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.875rem'
            }}>Reprendre</button>
            <button onClick={() => setResumeOffer(null)} title="Rien n'est perdu : il reste dans Versions › Autres travaux" style={{
              padding: '0.35rem 0.9rem', backgroundColor: 'var(--color-bg)', color: 'var(--color-text)',
              border: '1px solid var(--color-border)', borderRadius: '4px', cursor: 'pointer', fontSize: '0.875rem'
            }}>Plus tard</button>
          </div>
        </div>
      )}
      {/* Étape 4 : l'admin est ouvert dans un autre onglet. */}
      {otherTabs !== 'none' && (
        <div role="status" data-other-tab={otherTabs} style={{
          padding: '0.6rem 1rem', fontSize: '0.875rem',
          backgroundColor: otherTabs === 'same' ? '#fdecee' : '#fff4e0',
          color: otherTabs === 'same' ? '#8c1d28' : '#6b4100',
          borderBottom: `1px solid ${otherTabs === 'same' ? '#e3a5ab' : '#f0d3a0'}`
        }}>
          {otherTabs === 'same'
            ? <><strong>Cette histoire est aussi ouverte dans un autre onglet de l'admin.</strong> Modifie-la dans un seul onglet : sinon l'un peut effacer le travail de l'autre.</>
            : <><strong>L'admin est aussi ouvert dans un autre onglet.</strong> Les deux partagent les mêmes brouillons : travaille dans un seul à la fois.</>}
        </div>
      )}
      {/* Étape 3 : bandeau rouge tant qu'une sauvegarde n'a pas réussi. */}
      {saveStatus.tone === 'error' && (
        <div role="alert" data-save-alert style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1.5rem',
          flexWrap: 'wrap', padding: '0.75rem 1rem', backgroundColor: '#fdecee',
          borderBottom: '1px solid #e3a5ab', fontSize: '0.875rem'
        }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <strong style={{ color: '#8c1d28' }}>{saveStatus.detail}</strong>
            <span style={{ color: '#5c2a30' }}>{saveStatus.hint}</span>
          </div>
          <div style={{ display: 'flex', gap: '0.6rem', flexShrink: 0 }}>
            <button onClick={handleDownloadCopy} style={{
              padding: '0.5rem 0.9rem', backgroundColor: '#b02a37', color: '#fff',
              border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 600, fontSize: '0.875rem'
            }}>⬇ Télécharger une copie</button>
            <button onClick={handleFreeSpace} style={{
              padding: '0.5rem 0.9rem', backgroundColor: '#fff', color: '#8c1d28',
              border: '1px solid #e3a5ab', borderRadius: '4px', cursor: 'pointer', fontSize: '0.875rem'
            }}>🧹 Libérer de la place</button>
          </div>
        </div>
      )}
    </>
  )
}
export default DraftManager
