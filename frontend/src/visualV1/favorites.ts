import { useSyncExternalStore } from 'react'

export const FAVORITES_KEY = 'betton.favorites.v2'
const LEGACY_KEYS = ['betton.favorites.v1', 'betton.saved-events.v1']
const EMPTY: readonly string[] = []
type FavoriteStorage = Pick<Storage, 'getItem' | 'setItem'>

function parseIds(raw: string | null): string[] {
  try {
    const value: unknown = JSON.parse(raw ?? '[]')
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

export function createFavoritesStore(storage: () => FavoriteStorage | undefined) {
  let snapshot: readonly string[] | undefined
  let needsMigration = false
  const listeners = new Set<() => void>()

  function getSnapshot(): readonly string[] {
    if (snapshot !== undefined) return snapshot
    try {
      const current = storage()
      if (!current) return snapshot = EMPTY
      const stored = current.getItem(FAVORITES_KEY)
      if (stored !== null) return snapshot = [...new Set(parseIds(stored))]
      const legacy = LEGACY_KEYS.map(key => current.getItem(key))
      needsMigration = legacy.some(value => value !== null)
      return snapshot = [...new Set(legacy.flatMap(parseIds))]
    } catch {
      return snapshot = EMPTY
    }
  }

  function persist(ids: readonly string[]) {
    try { storage()?.setItem(FAVORITES_KEY, JSON.stringify(ids)) } catch { /* Optional, device-local preference. */ }
  }

  function subscribe(listener: () => void) {
    listeners.add(listener)
    const ids = getSnapshot()
    if (needsMigration) {
      needsMigration = false
      persist(ids)
    }
    return () => { listeners.delete(listener) }
  }

  function toggle(id: string) {
    const current = getSnapshot()
    snapshot = current.includes(id) ? current.filter(value => value !== id) : [...current, id]
    needsMigration = false
    persist(snapshot)
    listeners.forEach(listener => listener())
  }

  return { getSnapshot, subscribe, toggle }
}

const store = createFavoritesStore(() => typeof window === 'undefined' ? undefined : window.localStorage)

export function useVisualV1Favorites() {
  return { favorites: useSyncExternalStore(store.subscribe, store.getSnapshot, () => EMPTY), toggleFavorite: store.toggle }
}
