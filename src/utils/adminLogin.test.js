// Connexion à l'admin : un mauvais mot de passe et un serveur injoignable ne disent
// plus la même chose (08/12/2026).
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { loginErrorMessage } from './adminLogin.js'

describe('message de connexion de l’admin', () => {
  it('401 : mauvais mot de passe', () => {
    expect(loginErrorMessage(401)).toBe('Mot de passe incorrect')
  })
  it('429 : trop d’essais (pare-feu Vercel)', () => {
    expect(loginErrorMessage(429)).toBe('Trop d’essais : attends une minute, puis réessaie')
  })
  it('tout le reste : serveur injoignable, avec le code et le rappel du local', () => {
    for (const s of [502, 500, 404, 405, 403]) {
      expect(loginErrorMessage(s)).toBe(`Serveur injoignable (réponse ${s}). En local, lance « npm run dev ».`)
    }
  })
  it('l’admin s’en sert pour tout refus ; le reste de la connexion ne change pas', () => {
    const admin = readFileSync(new URL('../pages/AdminPage.jsx', import.meta.url), 'utf8')
    const bloc = admin.slice(admin.indexOf('const handleSubmit = async (e) => {'), admin.indexOf('const handleLogout'))
    expect(bloc).toContain('setError(loginErrorMessage(response.status))')
    expect(bloc).not.toContain("setError('Mot de passe incorrect')")
    expect(bloc).toContain("sessionStorage.setItem('ili_admin_password', password)")
    expect(bloc).toContain("setError('Erreur de connexion — réessaie')")
  })
})
