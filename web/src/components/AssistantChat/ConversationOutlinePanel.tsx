import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ApiClient } from '@/api/client'
import { formatMessageTimestampTitle, formatOutlineTimestamp } from '@/chat/presentation'
import { CloseIcon } from '@/components/icons'
import { Spinner } from '@/components/Spinner'
import { Button } from '@/components/ui/button'
import { useConversationOutline } from '@/hooks/queries/useConversationOutline'
import { useTranslation } from '@/lib/use-translation'

const SEARCH_DEBOUNCE_MS = 300
/** Fetch the next page this far before the end of the list. */
const NEXT_PAGE_MARGIN_PX = 200

export function ConversationOutlinePanel(props: {
    api: ApiClient
    sessionId: string
    onSelect: (messageId: string) => void
    onClose: () => void
}) {
    const { t, locale } = useTranslation()
    const [searchInput, setSearchInput] = useState('')
    const [query, setQuery] = useState('')
    const listRef = useRef<HTMLDivElement>(null)
    const outline = useConversationOutline(props.api, props.sessionId, query)
    const { fetchNextPage } = outline
    const items = outline.data?.pages.flatMap((page) => page.items) ?? []
    // After a failed page only the button retries, not every scroll event.
    const canAutoLoad = outline.hasNextPage && !outline.isFetching && !outline.isFetchNextPageError

    useEffect(() => {
        const timer = window.setTimeout(() => setQuery(searchInput.trim()), SEARCH_DEBOUNCE_MS)
        return () => window.clearTimeout(timer)
    }, [searchInput])

    const loadNextPage = useCallback(() => {
        void fetchNextPage({ cancelRefetch: false })
    }, [fetchNextPage])

    const loadNextPageNearEnd = useCallback(() => {
        const list = listRef.current
        if (!list || !canAutoLoad) return
        if (list.scrollHeight - list.scrollTop - list.clientHeight <= NEXT_PAGE_MARGIN_PX) loadNextPage()
    }, [canAutoLoad, loadNextPage])

    // A page too short to scroll would otherwise never reach the scroll handler.
    useLayoutEffect(loadNextPageNearEnd, [items.length, loadNextPageNearEnd])

    return (
        <aside
            className="absolute inset-y-0 right-0 z-30 flex w-full max-w-[24rem] flex-col bg-[var(--app-bg)] shadow-2xl sm:w-[24rem]"
            aria-label={t('session.outline.title')}
        >
            <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 -left-px w-px bg-[var(--app-border)]" />
            <div className="border-b border-[var(--app-border)] p-3">
                <div className="flex items-center gap-2">
                    <div className="relative min-w-0 flex-1">
                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--app-hint)]"
                            aria-hidden="true"
                        >
                            <circle cx="11" cy="11" r="8" />
                            <path d="m21 21-4.3-4.3" />
                        </svg>
                        <input
                            type="search"
                            value={searchInput}
                            onChange={(event) => setSearchInput(event.target.value)}
                            placeholder={t('session.outline.searchPlaceholder')}
                            aria-label={t('session.outline.searchLabel')}
                            className="h-9 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-bg)] py-2 pl-9 pr-3 text-sm text-[var(--app-fg)] outline-none placeholder:text-[var(--app-hint)] focus:border-[var(--app-link)] focus:ring-1 focus:ring-[var(--app-link)]"
                        />
                    </div>
                    <Button
                        variant="outline"
                        type="button"
                        onClick={props.onClose}
                        aria-label={t('button.close')}
                        title={t('button.close')}
                        className="h-9 w-9 shrink-0 px-0"
                    >
                        <CloseIcon className="h-4 w-4" />
                    </Button>
                </div>
            </div>

            <div
                ref={listRef}
                data-testid="outline-list"
                onScroll={loadNextPageNearEnd}
                className="app-scroll-y min-h-0 flex-1 p-2"
            >
                {outline.isPending ? (
                    <div className="flex justify-center px-2 py-8 text-[var(--app-hint)]">
                        <Spinner size="sm" label={t('misc.loading')} className="text-current" />
                    </div>
                ) : outline.isError && items.length === 0 ? (
                    <div className="flex flex-col items-center gap-3 px-2 py-8 text-sm text-[var(--app-hint)]">
                        <span>{t('session.outline.loadFailed')}</span>
                        <Button variant="outline" type="button" onClick={() => { void outline.refetch() }}>
                            {t('button.retry')}
                        </Button>
                    </div>
                ) : items.length === 0 ? (
                    <div className="px-2 py-8 text-center text-sm text-[var(--app-hint)]">
                        {query ? t('session.outline.noSearchResults') : t('session.outline.empty')}
                    </div>
                ) : (
                    <div className="space-y-1">
                        {items.map((item) => {
                            const createdAt = new Date(item.createdAt)
                            return (
                                <button
                                    key={item.messageId}
                                    type="button"
                                    onClick={() => props.onSelect(item.messageId)}
                                    className="group block w-full min-w-0 rounded-md px-2 py-2 text-left transition-colors hover:bg-[var(--app-subtle-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-link)]"
                                >
                                    <span className="flex min-w-0 items-center gap-2 text-[11px] font-medium tabular-nums text-[var(--app-hint)]">
                                        <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--app-button)]" aria-hidden="true" />
                                        <time
                                            dateTime={createdAt.toISOString()}
                                            title={formatMessageTimestampTitle(createdAt)}
                                            className="truncate"
                                        >
                                            {formatOutlineTimestamp(createdAt, locale)}
                                        </time>
                                    </span>
                                    <span className="mt-0.5 line-clamp-2 pl-4 text-sm leading-snug text-[var(--app-fg)]">
                                        {item.label}
                                    </span>
                                </button>
                            )
                        })}
                        {outline.hasNextPage ? (
                            <Button
                                variant="outline"
                                type="button"
                                onClick={loadNextPage}
                                disabled={outline.isFetchingNextPage}
                                aria-busy={outline.isFetchingNextPage}
                                className="w-full"
                            >
                                {outline.isFetchingNextPage ? t('misc.loading') : t('session.outline.loadOlder')}
                            </Button>
                        ) : null}
                    </div>
                )}
            </div>
        </aside>
    )
}
