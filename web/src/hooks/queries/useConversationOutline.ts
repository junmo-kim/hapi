import { useInfiniteQuery } from '@tanstack/react-query'
import type { ApiClient } from '@/api/client'
import { queryKeys } from '@/lib/query-keys'

/**
 * The session's prompts, newest first, paged by the hub. It never touches the
 * chat's message window. Nothing is kept after the panel closes, so opening it
 * again starts from the newest prompt instead of refetching every loaded page.
 */
export function useConversationOutline(api: ApiClient, sessionId: string, query: string) {
    return useInfiniteQuery({
        queryKey: queryKeys.conversationOutline(sessionId, query),
        queryFn: ({ pageParam, signal }) => api.getConversationOutline(sessionId, {
            before: pageParam ?? undefined,
            q: query || undefined
        }, signal),
        initialPageParam: null as string | null,
        getNextPageParam: (page) => page.nextBefore,
        staleTime: 0,
        gcTime: 0
    })
}
