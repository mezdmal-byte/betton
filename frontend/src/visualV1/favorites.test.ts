import { describe, expect, it, vi } from 'vitest'
import { createFavoritesStore, FAVORITES_KEY } from './favorites'

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => { values.set(key, value) }),
  }
}

describe('Visual V1 favorites storage', () => {
  it('merges both old lists once, retains valid unique IDs, and does not resurrect removals', () => {
    const storage = memoryStorage({
      'betton.favorites.v1': '["1","2",3]',
      'betton.saved-events.v1': '["2","4"]',
    })
    const store = createFavoritesStore(() => storage)
    expect(store.getSnapshot()).toEqual(['1', '2', '4'])
    store.subscribe(() => undefined)()
    expect(storage.setItem).toHaveBeenCalledExactlyOnceWith(FAVORITES_KEY, '["1","2","4"]')

    for (const id of ['1', '2', '4']) store.toggle(id)
    expect(storage.getItem(FAVORITES_KEY)).toBe('[]')
    const reopened = createFavoritesStore(() => storage)
    reopened.subscribe(() => undefined)()
    expect(reopened.getSnapshot()).toEqual([])
    expect(storage.getItem('betton.saved-events.v1')).toBe('["2","4"]')
  })

  it('keeps state in sync for subscribers if storage is unavailable', () => {
    const store = createFavoritesStore(() => { throw new Error('storage disabled') })
    const changed = vi.fn()
    const unsubscribe = store.subscribe(changed)
    store.toggle('1')
    expect(store.getSnapshot()).toEqual(['1'])
    expect(changed).toHaveBeenCalledTimes(1)
    unsubscribe()
    store.toggle('1')
    expect(store.getSnapshot()).toEqual([])
    expect(changed).toHaveBeenCalledTimes(1)
  })
})
