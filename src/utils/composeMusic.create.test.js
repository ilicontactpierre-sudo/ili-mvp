import { describe, it, expect } from 'vitest'
import { COMPOSE_ID, CREATE_ID, isToCreate, waitingLabel, isPlayedMusic } from './composeMusic.js'

describe('bloc en attente (étape 3k)', () => {
  it('le bon mot selon ce qui manque', () => {
    expect(waitingLabel({ soundId: COMPOSE_ID })).toBe('♪ À composer')
    expect(waitingLabel({ soundId: CREATE_ID })).toBe('✦ À créer')
    expect(waitingLabel({ soundId: 'x' })).toBe(null)
    expect(isToCreate(null)).toBe(false)
  })
  it('musique jouée dans la scène : reconnue, sans confondre « no music »', () => {
    expect(isPlayedMusic(['jazz trio live club', 'live jazz'], 'jazz')).toBe(true)
    expect(isPlayedMusic(['restaurant walla no music loop'], 'restaurant')).toBe(false)
    expect(isPlayedMusic(null, null)).toBe(false)
  })
})
