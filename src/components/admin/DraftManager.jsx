import { useState, useEffect, useCallback, useRef } from 'react'
import { draftKeys, settlePendingDraft, archiveAsVersion, dropAside, isQuotaError, computeSaveStatus, STATUS_COLORS, copyFileName, depsChanged } from '../../utils/draftStore.js'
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
  isSerial = false,
  parts = [],
  masterVolume = 1,
  pastedText = '',
  openedFromPublished = false,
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
    segments, soundTracks, vfxTracks, seuil, isSerial, parts, masterVolume, pastedText,
    openedFromPublished,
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
  const { draft: draftKey, history: versionsKey } = draftKeys(slug)
  useEffect(() => {
    settledRef.current = false
    holdRef.current = true
    setShowDraftBanner(false)
    setDraftInfo(null)
    try {
      const savedVersions = localStorage.getItem(versionsKey)
      if (savedVersions) {
        const parsed = JSON.parse(savedVersions)
        const migrated = parsed.map((v, i) => ({
          ...v,
          id: v.id || `v_legacy_${i}_${Date.parse(v.savedAt) || Date.now()}`,
          name: v.name || v.label || `Version ${i + 1}`,
        }))
        setVersions(migrated)
      }
    } catch (err) {
      console.error('Erreur chargement brouillon/versions:', err)
    }
  }, [draftKey, versionsKey])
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
    lastSavedRef.current = new Date()
    dirtySinceRef.current = null
    saveErrorRef.current = null
    refreshStatus()
  }, [refreshStatus])
  const markFailed = useCallback((kind) => {
    saveErrorRef.current = saveErrorRef.current || { kind, since: dirtySinceRef.current || new Date() }
    refreshStatus()
  }, [refreshStatus])
  const settleDraft = useCallback(() => {
    if (settleTimerRef.current) { clearTimeout(settleTimerRef.current); settleTimerRef.current = null }
    const current = createSnapshot({ withPasted: true })
    const res = settlePendingDraft(localStorage, draftKeys(current.slug), current)
    settledRef.current = true
    holdRef.current = res.hold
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
    const dKey = draftKeys(snapshot.slug).draft
    try {
      localStorage.setItem(dKey, JSON.stringify(snapshot))
      markSaved()
      return true
    } catch (err) {
      console.error('Erreur auto-save (non bloquant) :', err)
      markFailed(isQuotaError(err) ? 'quota' : 'write')
      return false
    }
  }, [createSnapshot, settleDraft, markSaved, markFailed])
  // Créer une nouvelle version NOMMÉE. Renvoie l'entrée créée, ou la chaîne
  // 'quota_exceeded' si le stockage local est plein, ou null pour toute
  // autre erreur — handleManualSave adapte son message selon le cas.
  const saveNewVersion = useCallback(() => {
    if (!settledRef.current) settleDraft()
    const snapshot = createSnapshot()
    const { history: vKey, draft: dKey } = draftKeys(snapshot.slug)
    try {
      const existing = JSON.parse(localStorage.getItem(vKey) || '[]')
      const entry = {
        id: `v_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: `Version ${existing.length + 1}`,
        ...snapshot,
      }
      const next = [entry, ...existing]
      localStorage.setItem(vKey, JSON.stringify(next))
      if (!holdRef.current) localStorage.setItem(dKey, JSON.stringify({ ...snapshot, pastedText: snapshotDataRef.current.pastedText || '' }))
      setVersions(next)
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
    const deps = [draftKey, segments, soundTracks, vfxTracks, seuil, parts, isSerial, title, author, slug, bookUrl, mood, genre, description, masterVolume, pastedText]
    const changed = depsChanged(settleDepsRef.current, deps)
    settleDepsRef.current = deps
    if (!changed) return
    if (settledRef.current) return
    if (settleTimerRef.current) clearTimeout(settleTimerRef.current)
    settleTimerRef.current = setTimeout(settleDraft, 1000)
  }, [draftKey, segments, soundTracks, vfxTracks, seuil, parts, isSerial, title, author, slug, bookUrl, mood, genre, description, masterVolume, pastedText, settleDraft])
  // Sauvegarde auto au plus 30 s après la PREMIÈRE modification non sauvegardée,
  // même si les modifications continuent (avant : 30 s après la dernière).
  // Une écriture ratée est retentée 30 s plus tard, même sans nouvelle modification.
  useEffect(() => {
    const deps = [segments, soundTracks, vfxTracks, seuil, parts, isSerial, title, author, slug, bookUrl, mood, genre, description, masterVolume, pastedText]
    const changed = depsChanged(saveDepsRef.current, deps)
    saveDepsRef.current = deps
    if (!changed) return
    if (settledRef.current && !dirtySinceRef.current) dirtySinceRef.current = new Date()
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
  }, [segments, soundTracks, vfxTracks, seuil, parts, isSerial, title, author, slug, bookUrl, mood, genre, description, masterVolume, pastedText, saveAutoDraft])
  useEffect(() => {
    function handleBeforeUnload() { saveAutoDraft() }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [saveAutoDraft])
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
        "(supprime les brouillons des autres histoires — celle-ci n'est pas touchée), " +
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
    const next = versions.map(v => v.id === id ? { ...v, name: trimmed } : v)
    setVersions(next)
    try { localStorage.setItem(versionsKey, JSON.stringify(next)) } catch (err) { console.error(err) }
    setRenamingId(null)
  }
  const handleDeleteVersion = (v) => {
    if (!window.confirm(`Supprimer définitivement la version "${v.name}" ?\n\nCette action est irréversible (mais n'affecte que ton brouillon local — rien de publié n'est touché).`)) {
      return
    }
    const next = versions.filter(x => x.id !== v.id)
    setVersions(next)
    try { localStorage.setItem(versionsKey, JSON.stringify(next)) } catch (err) { console.error(err) }
  }
  // Libère de l'espace en supprimant les brouillons/versions des AUTRES
  // histoires (jamais celle en cours d'édition) — corrige le
  // QuotaExceededError causé par l'accumulation de tests précédents.
  const handleCleanupOtherStories = () => {
    try {
      const keysToRemove = []
      let bytesFreed = 0
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (!key) continue
        const isOurs = key.startsWith('ili_draft_') || key.startsWith('ili_history_')
        if (!isOurs) continue
        if (key === draftKey || key === versionsKey) continue
        const value = localStorage.getItem(key) || ''
        bytesFreed += value.length
        keysToRemove.push(key)
      }
      if (keysToRemove.length === 0) {
        alert("Aucune donnée d'autres histoires à nettoyer.")
        return
      }
      const approxKB = Math.round(bytesFreed / 1024)
      if (!window.confirm(
        `Supprimer les brouillons/versions locaux de ${keysToRemove.length} autre(s) histoire(s) (~${approxKB} Ko) ?\n\n` +
        `Cette histoire-ci n'est pas touchée. Action irréversible, mais rien de publié n'est affecté.`
      )) return
      keysToRemove.forEach(k => localStorage.removeItem(k))
      alert(`${keysToRemove.length} entrée(s) supprimée(s) (~${approxKB} Ko libérés). Tu peux réessayer de sauvegarder.`)
      return true
    } catch (err) {
      alert('Erreur lors du nettoyage : ' + err.message)
    }
    return false
  }
  const handleRestoreDraft = () => {
    if (!draftInfo) return
    if (!window.confirm(`Restaurer le brouillon de secours (sauvegardé automatiquement) ?\n\nLes modifications non sauvegardées seront perdues.`)) {
      return
    }
    if (onRestore) onRestore(draftInfo)
    dropAside(localStorage, draftKeys(snapshotDataRef.current.slug))
    holdRef.current = false
    setShowDraftBanner(false)
    setDraftInfo(null)
  }
  // « Ignorer » ne supprime rien : le brouillon devient une version nommée.
  const handleIgnoreDraft = () => {
    if (!draftInfo) return
    const keys = draftKeys(snapshotDataRef.current.slug)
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
          {/* Nettoyage rapide du stockage — corrige les QuotaExceededError */}
          <button
            onClick={handleCleanupOtherStories}
            title="Libérer de l'espace de stockage (supprime les brouillons des AUTRES histoires uniquement)"
            style={{
              padding: '0.25rem 0.5rem', backgroundColor: 'var(--color-bg)',
              color: 'var(--color-text-secondary)', border: '1px solid var(--color-border)',
              borderRadius: '4px', cursor: 'pointer', fontSize: '0.875rem'
            }}
          >🧹</button>
          <div style={{ position: 'relative' }} ref={versionsRef}>
            <button onClick={() => setShowVersions(!showVersions)} style={{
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
                  Versions locales ({versions.length})
                </div>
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
                {versions.map((v) => (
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
                        <div style={{ fontWeight: 500 }}>{v.name}</div>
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
              </div>
            )}
          </div>
        </div>
      </div>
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
