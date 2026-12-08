// Ambiance « machine à fumée » (type `machine`, modes léger / dense / épais). Étape 5 bis
// du chantier des effets (07/12/2026) : la machine du laboratoire (vfx/machine.js,
// WebGL2), avec le brouillard de secours léger, branchée par useParticleEffect comme le
// brouillard. Type ajouté sans toucher à `fog` ni à `fire` (option A du 03/12 : le
// regroupement « Fumée → Brouillard / Feu / Machine » viendra dans l'admin, étape 8).
// Le calque garde la classe `vfx-ambiance` (« Moins d'effets » l'atténue en CSS, comme le
// brouillard : décision du 03/12).
import { useRef } from 'react'
import { createMachine } from './machine'
import { useParticleEffect } from './useParticleEffect'
import { VFX_LEVELS } from './levels'

export default function MachineLayer({ activeType, activeMode }) {
  const machineRef = useRef(null)
  const hostRef = useRef(null)
  useParticleEffect({ type: 'machine', create: createMachine, activeType, activeMode, hostRef, textBand: false })

  return (
      <div ref={machineRef} className="vfx-ambiance" style={{
        position: 'fixed', inset: 0,
        zIndex: VFX_LEVELS.machine, pointerEvents: 'none', overflow: 'hidden',
      }}>
        <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />
      </div>
  )
}
