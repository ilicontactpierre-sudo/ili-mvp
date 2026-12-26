// Case « Remplacer » des deux imports : l'histoire a déjà des effets ou des sons.
export default function ReplaceOption({ checked, onChange, label, hint }) {
  return (
    <label style={{ display: 'flex', gap: '0.6rem', margin: '0.25rem 0 0.75rem', padding: '0.6rem 0.75rem', borderRadius: '7px', cursor: 'pointer', backgroundColor: 'rgba(240,184,96,0.08)', border: '1px solid rgba(240,184,96,0.35)', fontSize: '0.8125rem', lineHeight: 1.45 }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ flex: 'none', marginTop: '0.15rem' }} />
      <span>
        <strong style={{ color: '#f0b860' }}>{label}</strong>
        <span style={{ display: 'block', color: 'rgba(255,255,255,0.6)' }}>{hint}</span>
      </span>
    </label>
  )
}
