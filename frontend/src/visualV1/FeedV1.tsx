import { CalendarDays, Search, SearchX, SlidersHorizontal, Star } from 'lucide-react'
import wordmark from '../assets/visual-v1/wordmark.svg'
import { useContext, useEffect, useId, useRef, useState } from 'react'
import type { MarketsScreenProps } from '../screens/MarketsScreen'
import type { MarketFixture, OutcomeSide } from '../types/market'
import { BottomNavigation } from '../components/BottomNavigation/BottomNavigation'
import { NotificationBadgeContext } from '../components/BottomNavigation/NotificationBadgeContext'
import { SearchField } from '../components/SearchField/SearchField'
import { Button } from '../components/Button/Button'
import { formatOdds, formatTonFull } from '../lib/format'
import { useVisualV1Actions } from './VisualV1Context'
import s from './FeedV1.module.css'
import { DrawerV1 } from './DrawerV1'
import { useVisualV1Favorites } from './favorites'

const images = import.meta.glob('../assets/visual-v1/feed/*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
export function FeedAsset({ name, size = 24 }: { name: string; size?: number }) {
  return <span className={s.asset} style={{ width: size, height: size }} aria-hidden="true"><img src={images[`../assets/visual-v1/feed/${name}.svg`]} alt="" draggable={false}/></span>
}
export function formatOffersNano(value?: string): string {
  if (value == null) return '—'
  try {
    const nano = BigInt(value)
    const whole = nano / 1_000_000_000n
    const fraction = (nano % 1_000_000_000n).toString().padStart(9, '0').replace(/0+$/, '')
    return new Intl.NumberFormat('ru-RU').format(whole) + (fraction ? ',' + fraction : '') + ' TON'
  } catch { return '—' }
}

const sortLabels: Record<string, string> = { popular: 'По активности', new: 'Сначала новые', closing: 'Скоро начнутся' }
const teamAssets: Record<string, string> = { 'team liquid': '25b9c', 'team spirit': 'a405a', 'реал мадрид': '605dd', 'бавария': 'cfdb3', navi: '86a4f', 'g2 esports': 'c2622', 'новак джокович': '21e45', 'карлос алькарас': '82cbc' }

function TeamLogo({ label }: { label: string }) {
  const asset = teamAssets[label.trim().toLocaleLowerCase()]
  return asset ? <FeedAsset name={asset} size={30}/> : null
}

export function FeedV1({ markets = [], selectedOutcomes, query = '', sort = 'new', category = 'all', filtersOpen = false, filtersActive = false, onQueryChange, onSortChange, onCategoryChange, onFiltersClick, onResetFilters, onSelectOutcome, onSelectMarket, onNavChange, onProfileClick, headerUser, feedState = 'ready', onRetry, hasMore, loadingMore, onLoadMore, activeOffersNano, statsError, onRetryStats, onChatClick, chatUnreadReplies = 0 }: MarketsScreenProps) {
  const a = useVisualV1Actions()
  const unread = useContext(NotificationBadgeContext)
  const [internalQuery, setInternalQuery] = useState(query)
  const [internalSort, setInternalSort] = useState(sort)
  const [internalCategory, setInternalCategory] = useState(category)
  const [sortOpen, setSortOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(Boolean(query))
  const { favorites, toggleFavorite } = useVisualV1Favorites()
  const [favoriteOnly, setFavoriteOnly] = useState(false)
  const [selected, setSelected] = useState<Record<string, OutcomeSide>>({})
  const menuButton = useRef<HTMLButtonElement>(null)
  const filterButton = useRef<HTMLButtonElement>(null)
  const searchButton = useRef<HTMLButtonElement>(null)
  const searchField = useRef<HTMLDivElement>(null)
  const sortControl = useRef<HTMLDivElement>(null)
  const searchValue = onQueryChange ? query : internalQuery
  const sortValue = onSortChange ? sort : internalSort
  const categoryValue = onCategoryChange ? category : internalCategory
  const visibleMarkets = favoriteOnly ? markets.filter(m => favorites.includes(m.id)) : markets
  const emptyKind: EmptyKind | null = feedState === 'empty' || (feedState === 'ready' && visibleMarkets.length === 0)
    ? searchValue.trim() ? 'search' : favoriteOnly ? 'favorites' : onResetFilters ? 'filters' : 'feed'
    : null
  const emptyTitle = emptyKind ? getEmptyTitle(emptyKind, favorites.length > 0) : ''
  const setCategory = onCategoryChange ?? setInternalCategory
  const setSort = onSortChange ?? setInternalSort
  const setSearch = onQueryChange ?? setInternalQuery
  const clearEmptySearch = () => {
    setSearch('')
    const input = searchField.current?.querySelector('input')
    if (input) input.focus()
    else searchButton.current?.focus()
  }
  const exitFavorites = () => {
    setFavoriteOnly(false)
    menuButton.current?.focus()
  }
  const resetEmptyFilters = onResetFilters ? () => {
    onResetFilters()
    filterButton.current?.focus()
  } : undefined
  useEffect(() => {
    if (!menuOpen && !sortOpen) return
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { setMenuOpen(false); setSortOpen(false); menuButton.current?.focus() } }
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !sortControl.current?.contains(event.target)) setSortOpen(false) }
    window.addEventListener('keydown', key)
    window.addEventListener('pointerdown', outside)
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('pointerdown', outside) }
  }, [menuOpen, sortOpen])
  useEffect(() => {
    // The drawer on Profile can route back to Feed with a requested view.
    let intent: string | null = null
    try {
      intent = window.sessionStorage.getItem('betton.v1.drawer.intent')
      window.sessionStorage.removeItem('betton.v1.drawer.intent')
    } catch { /* optional */ }
    if (intent === 'favorites') setFavoriteOnly(true)
    if (intent === 'search') setSearchOpen(true)
    if (intent === 'categories') onFiltersClick?.()
    // Read only once after the Feed mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return <div className={s.screen} data-figma-frame="819:45192">
    <header className={s.header}>
      <button type="button" ref={menuButton} aria-label="Меню" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><FeedAsset name="f79f3"/></button>
      <strong className={s.brand}><img src={wordmark} width={101} height={32} alt="BetTON"/></strong>
      <button type="button" ref={searchButton} aria-label="Поиск событий" aria-expanded={searchOpen} onClick={() => setSearchOpen(value => !value)}><Search size={22} strokeWidth={1.7} aria-hidden="true"/></button>
      <button type="button" className={s.notifications} aria-label={`Уведомления${unread ? ` · ${unread}` : ''}`} onClick={a.onOpenNotifications}><FeedAsset name="c0f44" size={21}/>{unread ? <span className={s.dot}/> : null}</button>
    </header>
    <main className={s.scroll}>
      <div className={s.content}>
        <nav className={s.categories} aria-label="Категории событий">{[['all', 'Все'], ['esports', 'Киберспорт'], ['sport', 'Спорт']].map(([id, label]) => <button key={id} type="button" aria-current={categoryValue === id ? 'page' : undefined} onClick={() => setCategory(id!)}>{label}</button>)}<button type="button" className={s.allCategories} onClick={onFiltersClick}>Все категории<span className={s.down}><FeedAsset name="9ec65" size={8}/></span></button></nav>
        {searchOpen ? <div ref={searchField} className={s.searchRecoveryField}><SearchField autoFocus name="q" aria-label="Поиск событий" value={searchValue} onChange={setSearch} placeholder="Поиск событий"/></div> : null}
        <div className={s.controls} ref={sortControl}>
          <button type="button" className={s.sortButton} aria-haspopup="menu" aria-expanded={sortOpen} onClick={() => setSortOpen(!sortOpen)}><FeedAsset name="1dd35" size={17}/><span>{sortLabels[sortValue] ?? sortLabels.new}</span><span className={s.down}><FeedAsset name="9ec65" size={9}/></span></button>
          <button type="button" ref={filterButton} className={s.filtersButton} aria-pressed={filtersActive || filtersOpen} onClick={onFiltersClick}><FeedAsset name="0c2c1" size={14}/><span>Фильтры</span>{filtersActive ? <i className={s.dot}/> : null}</button>
          {sortOpen ? <div className={s.sortMenu} role="menu" aria-label="Сортировка" data-figma-frame="929:26798">{Object.entries(sortLabels).map(([id, label]) => <button key={id} type="button" role="menuitemradio" aria-checked={sortValue === id} onClick={() => { setSort(id); setSortOpen(false) }}><FeedAsset name={id === 'popular' ? '1dd35' : id === 'new' ? '97e70' : '08b5d'} size={18}/><span>{label}</span>{sortValue === id ? <FeedAsset name="fd5df" size={16}/> : null}</button>)}</div> : null}
        </div>
        {favoriteOnly && visibleMarkets.length > 0 ? <p className={s.notice}>Избранные события <button type="button" onClick={exitFavorites}>Показать все</button></p> : null}
        {feedState === 'loading' ? <section className={s.state} role="status">Загружаем события…</section> : null}
        {feedState === 'error' ? <section className={s.state} role="alert"><h2>Не удалось загрузить события</h2><Button variant="secondary" onClick={onRetry}>Повторить</Button></section> : null}
        <span className={s.emptyAnnouncement} role="status" aria-atomic="true">{emptyTitle}</span>
        {emptyKind ? <FeedEmptyState
          kind={emptyKind}
          title={emptyTitle}
          onClearSearch={clearEmptySearch}
          onResetFilters={resetEmptyFilters}
          onExitFavorites={exitFavorites}
          hasSavedFavorites={favorites.length > 0}
        /> : null}
        {feedState !== 'loading' ? visibleMarkets.map(m => <FeedMarketCard key={m.id} market={m} selectedSide={selectedOutcomes?.[m.id] ?? selected[m.id]} favorite={favorites.includes(m.id)} onFavorite={() => toggleFavorite(m.id)} onOpen={() => onSelectMarket?.(m)} onSelect={side => { setSelected(previous => ({ ...previous, [m.id]: side })); onSelectOutcome?.(m, side) }}/>) : null}
        {hasMore && feedState === 'ready' ? <Button fullWidth variant="secondary" loading={loadingMore} onClick={onLoadMore}>Показать ещё</Button> : null}
      </div>
    </main>
    <BottomNavigation active="markets" onChange={onNavChange}/>

    {menuOpen ? <DrawerV1
      user={headerUser}
      onClose={() => setMenuOpen(false)}
      onMarkets={() => onNavChange?.('markets')}
      onCreate={() => onNavChange?.('create')}
      onProfile={onProfileClick ?? a.onOpenProfile}
      onCategories={onFiltersClick}
      onSearch={() => setSearchOpen(true)}
      onFavorites={() => setFavoriteOnly(value => !value)}
      onChat={onChatClick}
      chatUnread={chatUnreadReplies}
      offersDisplay={formatOffersNano(activeOffersNano)}
      statsError={statsError}
      onRetryStats={onRetryStats}
    /> : null}
  </div>
}

type EmptyKind = 'search' | 'favorites' | 'filters' | 'feed'

function getEmptyTitle(kind: EmptyKind, hasSavedFavorites: boolean) {
  return {
    search: 'По запросу ничего не нашлось',
    filters: 'Нет событий с такими фильтрами',
    favorites: hasSavedFavorites ? 'Нет избранных событий в этом списке' : 'Избранное пока пусто',
    feed: 'Открытых событий пока нет',
  }[kind]
}

function FeedEmptyState({ kind, title, onClearSearch, onResetFilters, onExitFavorites, hasSavedFavorites }: {
  kind: EmptyKind
  title: string
  onClearSearch: () => void
  onResetFilters?: () => void
  onExitFavorites: () => void
  hasSavedFavorites: boolean
}) {
  const titleId = useId()
  const state = {
    search: { Icon: SearchX, detail: 'Проверьте название. Сброс запроса не меняет фильтры.', action: 'Сбросить запрос', onAction: onClearSearch },
    filters: { Icon: SlidersHorizontal, detail: 'После сброса: все категории, только открытые события.', action: 'Сбросить фильтры', onAction: onResetFilters },
    favorites: {
      Icon: Star,
      detail: hasSavedFavorites ? 'Вернитесь к общей ленте, чтобы увидеть остальные события.' : 'Нажмите звезду рядом с событием, чтобы сохранить его здесь.',
      action: 'Вернуться к ленте',
      onAction: onExitFavorites,
    },
    feed: { Icon: CalendarDays, detail: 'Открытые события появятся здесь, когда будут доступны.', action: '', onAction: undefined },
  }[kind]
  return <div className={s.emptyFrame}><section className={`${s.state} ${s.emptyState}`} data-feed-empty={kind} aria-labelledby={titleId}>
    <state.Icon className={s.emptyIcon} size={22} strokeWidth={1.6} aria-hidden="true"/>
    <div className={s.emptyCopy}>
      <h2 id={titleId}>{title}</h2>
      <p>{state.detail}</p>
    </div>
    {state.onAction ? <Button className={s.emptyAction} variant="secondary" onClick={state.onAction}>{state.action}</Button> : null}
  </section></div>
}

function FeedMarketCard({ market: m, selectedSide, favorite, onFavorite, onOpen, onSelect }: { market: MarketFixture; selectedSide?: OutcomeSide; favorite: boolean; onFavorite: () => void; onOpen: () => void; onSelect: (side: OutcomeSide) => void }) {
  const categoryIcon = m.categoryKey === 'esports' || /киберспорт|dota|cs2/i.test(m.category) ? 'b804c' : m.categoryKey === 'sport' || /спорт|футбол/i.test(m.category) ? '44882' : null
  const selected = m.resolvedSide ?? selectedSide
  return <article className={s.card}>
    <div className={s.cardCategory}>{categoryIcon ? <FeedAsset name={categoryIcon} size={16}/> : null}<span>{m.category}</span><button type="button" className={favorite ? s.favoriteSelected : ''} aria-label={favorite ? 'Удалить из избранного' : 'В избранное'} aria-pressed={favorite} onClick={onFavorite}><FeedAsset name="75a12" size={18}/></button></div>
    <button type="button" className={s.cardTitle} onClick={onOpen}>{m.question}</button>
    <button type="button" className={s.date} onClick={onOpen}><FeedAsset name="9c351" size={13}/><span>{m.closeAtLabel ?? m.closeLabel}</span></button>
    <div className={s.outcomes}>{(['a', 'b'] as const).map(side => { const outcome = side === 'a' ? m.outcomeA : m.outcomeB; const isSelected = selected === side; return <button type="button" key={side} className={isSelected ? s.outcomeSelected : s.outcome} onClick={() => onSelect(side)}><TeamLogo label={outcome.label}/><span className={s.outcomeCopy}><b>{outcome.label}</b><strong>{formatOdds(outcome.odds)}</strong></span><span className={isSelected ? s.markerSelected : s.marker}>{isSelected ? <FeedAsset name="4e28a" size={10}/> : null}</span></button> })}</div>
    <dl className={s.metrics}><div><FeedAsset name="f3988" size={17}/><span><dt>В предложениях</dt><dd>{formatOffersNano(m.activeOffersNano)}</dd></span></div><div><FeedAsset name="4b750" size={17}/><span><dt>Предложений</dt><dd>{m.offersCount ?? '—'}</dd></span></div><div><FeedAsset name="1a43f" size={17}/><span><dt>Заключено ставок</dt><dd>{formatTonFull(m.volumeTon)}</dd></span></div></dl>
  </article>
}
