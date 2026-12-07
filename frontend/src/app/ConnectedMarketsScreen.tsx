import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { applyPersonalizedExecutableQuotes, mapAccountOut, mapMarketOut, mapTopCreator, mapUiStatusToApi } from '../api/adapters'
import { getOrderbook, listMarkets, getFeedStats } from '../api/markets'
import { listTopCreators } from '../api/account'
import { queryKeys } from '../api/query'
import { rememberShareToken, shareTokenFor } from '../api/share'
import type { AccountOut } from '../api/types'
import type { NavId } from '../components/BottomNavigation/BottomNavigation'
import { FilterSheet } from '../components/FilterSheet/FilterSheet'
import { useI18n } from '../i18n'
import { marketIsP2P, marketIsTradable } from '../lib/quote'
import { useDebouncedValue } from '../lib/useDebouncedValue'
import { MarketsScreen } from '../screens/MarketsScreen'
import overlayStyles from '../screens/QuickTradeScreen.module.css'
import type { MarketFixture, OutcomeSide } from '../types/market'
import { ConnectedQuickTradeSheet } from './ConnectedQuickTrade'
import { useVisualV1 } from '../visualV1/VisualV1Context'
import { FeedFiltersV1 } from '../visualV1/FeedFiltersV1'

export type FeedViewState = {
  query: string
  sort: string
  category: string
  status: string
  offers?: 'any' | 'available' | 'empty'
  closeBefore?: string
}

export type ConnectedMarketsScreenProps = {
  account?: AccountOut | null
  accountState: 'ready' | 'loading' | 'unauthenticated'
  personalized: boolean
  userId?: number
  availableTon?: number
  feedView: FeedViewState
  onFeedViewChange: (next: FeedViewState) => void
  onNavChange: (id: NavId) => void
  onProfileClick: () => void
  onSelectMarket: (market: MarketFixture) => void
  onCreatorClick?: (market: MarketFixture) => void
  onTopCreatorClick?: (userId: number) => void
  onOwnPrice: (marketId: number, side: OutcomeSide) => void
  chatUnreadReplies?: number
  onChatClick?: () => void
}

export function ConnectedMarketsScreen({
  account,
  accountState,
  personalized,
  userId,
  availableTon = 0,
  feedView,
  onFeedViewChange,
  onNavChange,
  onProfileClick,
  onSelectMarket,
  onCreatorClick,
  onTopCreatorClick,
  onOwnPrice,
  chatUnreadReplies = 0,
  onChatClick,
}: ConnectedMarketsScreenProps) {
  const visualV1 = useVisualV1()
  const { locale } = useI18n()
  const [trade, setTrade] = useState<{ market: MarketFixture; side: OutcomeSide; amount: number } | null>(
    null,
  )
  const [filtersOpen, setFiltersOpen] = useState(false)
  const stats = useQuery({ queryKey: ['feed-stats'], queryFn: getFeedStats, refetchInterval: 15_000 })
  const debouncedQuery = useDebouncedValue(feedView.query, 280)
  const headerUser = useMemo(() => {
    if (!account) return null
    const mapped = mapAccountOut(account)
    return {
      displayName: mapped.displayName,
      handle: mapped.handle,
      initials: mapped.initials,
      availableTon: mapped.availableTon,
      photoUrl: mapped.photoUrl,
    }
  }, [account])

  const topCreatorsQuery = useQuery({
    queryKey: queryKeys.topCreators,
    queryFn: () => listTopCreators(5),
  })
  const topCreators = useMemo(
    () => (topCreatorsQuery.data ?? []).map(mapTopCreator),
    [topCreatorsQuery.data],
  )

  const feed = useInfiniteQuery({
    queryKey: [...queryKeys.markets({
      sort: feedView.sort,
      category: feedView.category,
      q: debouncedQuery,
      status: feedView.status,
    }), feedView.offers ?? 'any', feedView.closeBefore ?? ''],
    queryFn: ({ pageParam }) =>
      listMarkets({
        sort: feedView.sort,
        category: feedView.category,
        q: debouncedQuery,
        status: mapUiStatusToApi(feedView.status) ?? null,
        offset: pageParam,
        offers: feedView.offers,
        closeBefore: feedView.closeBefore,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => {
      const next = lastPage.offset + lastPage.items.length
      return next < lastPage.total ? next : undefined
    },
  })

  const feedItems = useMemo(
    () => feed.data?.pages.flatMap((page) => page.items) ?? [],
    [feed.data],
  )

  useEffect(() => {
    for (const item of feedItems) {
      if (item.share_token) rememberShareToken(item.id, item.share_token)
    }
  }, [feedItems])

  const markets = useMemo(
    () => feedItems.map((item) => mapMarketOut(item, new Date(), locale)),
    [feedItems, locale],
  )

  const tradeMarketId = trade ? Number(trade.market.id) : NaN
  const tradeShare = Number.isFinite(tradeMarketId) ? shareTokenFor(tradeMarketId) : null
  const bookQuery = useQuery({
    queryKey: [...queryKeys.orderbook(tradeMarketId), tradeShare, 'quick-trade'],
    queryFn: () => getOrderbook(tradeMarketId, tradeShare),
    enabled: Boolean(trade && personalized && Number.isFinite(tradeMarketId) && marketIsP2P(trade.market)),
  })

  const quotesLoading = Boolean(trade && personalized && (bookQuery.isPending || bookQuery.isError))
  const sheetMarket = useMemo(() => {
    if (!trade) return null
    if (!marketIsP2P(trade.market)) return trade.market
    if (!personalized) return trade.market
    if (bookQuery.isPending) {
      return {
        ...trade.market,
        outcomeA: { ...trade.market.outcomeA, odds: null, liquidityTon: null },
        outcomeB: { ...trade.market.outcomeB, odds: null, liquidityTon: null },
      }
    }
    if (bookQuery.isSuccess) return applyPersonalizedExecutableQuotes(trade.market, bookQuery.data)
    return applyPersonalizedExecutableQuotes(trade.market, { available_to_me: [[], []] })
  }, [bookQuery.data, bookQuery.isPending, bookQuery.isSuccess, personalized, trade])

  const feedState =
    feed.isPending && markets.length === 0
      ? 'loading'
      : feed.isError && markets.length === 0
        ? 'error'
        : markets.length === 0
          ? 'empty'
          : 'ready'

  const hasAppliedFilters = feedView.status !== 'open' || feedView.category !== 'all'
    || (feedView.offers != null && feedView.offers !== 'any') || Boolean(feedView.closeBefore)

  return (
    <div className={overlayStyles.root}>
      <MarketsScreen
        activeOffersNano={stats.data?.active_offers_nano}
        statsError={stats.isError}
        onRetryStats={() => { void stats.refetch() }}
        markets={markets}
        query={feedView.query}
        sort={feedView.sort}
        category={feedView.category}
        onQueryChange={(query) => onFeedViewChange({ ...feedView, query })}
        onSortChange={(sort) => onFeedViewChange({ ...feedView, sort })}
        onCategoryChange={(category) => onFeedViewChange({ ...feedView, category })}
        filtersOpen={filtersOpen}
        filtersActive={hasAppliedFilters || feedView.sort !== 'new'}
        onFiltersClick={() => setFiltersOpen(true)}
        onResetFilters={hasAppliedFilters ? () => onFeedViewChange({
          ...feedView, status: 'open', category: 'all', offers: 'any', closeBefore: undefined,
        }) : undefined}
        onSelectMarket={onSelectMarket}
        onCreatorClick={onCreatorClick}
        onSelectOutcome={(market, side) => {
          if (!userId || accountState !== 'ready' || !marketIsTradable(market) || !marketIsP2P(market)) {
            onSelectMarket(market)
            return
          }
          setTrade({ market, side, amount: 0 })
        }}
        onNavChange={onNavChange}
        onProfileClick={onProfileClick}
        headerUser={headerUser}
        accountState={accountState}
        feedState={feedState}
        onRetry={() => {
          void feed.refetch()
        }}
        hasMore={Boolean(feed.hasNextPage)}
        loadingMore={feed.isFetchingNextPage}
        onLoadMore={() => {
          void feed.fetchNextPage()
        }}
        topCreators={topCreators}
        onTopCreatorClick={onTopCreatorClick}
        chatUnreadReplies={chatUnreadReplies}
        onChatClick={onChatClick}
      />
      {visualV1 ? <FeedFiltersV1
        open={filtersOpen}
        status={feedView.status}
        category={feedView.category}
        offers={feedView.offers}
        closeBefore={feedView.closeBefore}
        onClose={() => setFiltersOpen(false)}
        onApply={(status, category, offers, closeBefore) => onFeedViewChange({ ...feedView, status, category, offers, closeBefore })}
      /> : <FilterSheet
        open={filtersOpen}
        status={feedView.status}
        category={feedView.category}
        sort={feedView.sort}
        onClose={() => setFiltersOpen(false)}
        onApply={(status, category, sort) =>
          onFeedViewChange({ ...feedView, status, category, sort })
        }
      />}
      {trade && sheetMarket ? (
        <div className={overlayStyles.overlay}>
          <ConnectedQuickTradeSheet
            market={sheetMarket}
            selectedSide={trade.side}
            amount={trade.amount}
            availableTon={availableTon}
            userId={userId}
            quotesLoading={quotesLoading}
            quotesError={Boolean(bookQuery.isError)}
            onRetryQuotes={() => { void bookQuery.refetch() }}
            onSelectSide={(side) => setTrade({ ...trade, side })}
            onAmountChange={(amount) => setTrade({ ...trade, amount })}
            onClose={() => setTrade(null)}
            onOwnPrice={() => {
              const id = Number(trade.market.id)
              const side = trade.side
              setTrade(null)
              if (Number.isFinite(id)) onOwnPrice(id, side)
            }}
          />
        </div>
      ) : null}
    </div>
  )
}
