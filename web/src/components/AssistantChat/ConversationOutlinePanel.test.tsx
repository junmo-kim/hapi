import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiClient } from '@/api/client'
import { ConversationOutlinePanel } from '@/components/AssistantChat/ConversationOutlinePanel'
import { I18nProvider } from '@/lib/i18n-context'

type OutlineRequest = { before?: string; q?: string }

const TOTAL = 45
const ROW_HEIGHT = 50
const LIST_HEIGHT = 500

/** Hub stand-in: prompts 45..1 newest first, 20 per page. */
function outlinePage(request: OutlineRequest) {
    const end = request.before ? Number(request.before.split(':')[1]) - 1 : TOTAL
    const matching = Array.from({ length: end }, (_, index) => end - index)
        .filter((seq) => !request.q || `Prompt ${seq}`.toLowerCase().includes(request.q.toLowerCase()))
    const page = matching.slice(0, 20)
    return {
        items: page.map((seq) => ({
            messageId: `m${seq}`, label: `Prompt ${seq}`, createdAt: seq * 1_000, position: { at: seq, seq }
        })),
        nextBefore: matching.length > page.length ? `${page.at(-1)}:${page.at(-1)}` : null
    }
}

function renderPanel(getOutline = vi.fn(async (_sessionId: string, request: OutlineRequest) => outlinePage(request))) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const onSelect = vi.fn()
    const panel = (open: boolean) => (
        <QueryClientProvider client={queryClient}>
            <I18nProvider>
                {open ? (
                    <ConversationOutlinePanel
                        api={{ getConversationOutline: getOutline } as unknown as ApiClient}
                        sessionId="s1"
                        onSelect={onSelect}
                        onClose={vi.fn()}
                    />
                ) : null}
            </I18nProvider>
        </QueryClientProvider>
    )
    const result = render(panel(true))
    return { getOutline, onSelect, setOpen: (open: boolean) => result.rerender(panel(open)) }
}

const settle = (ms = 20) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const labels = () => screen.queryAllByText(/^Prompt \d+$/).map((node) => node.textContent)
const list = () => screen.getByTestId('outline-list')

beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(LIST_HEIGHT)
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => labels().length * ROW_HEIGHT)
})

afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.restoreAllMocks()
})

describe('ConversationOutlinePanel', () => {
    it('opens on the newest prompts and adds older pages at the end of the list', async () => {
        const { getOutline } = renderPanel()
        await settle()
        expect(getOutline).toHaveBeenCalledTimes(1)
        expect(labels()).toHaveLength(20)
        expect(labels()[0]).toBe('Prompt 45')

        list().scrollTop = 100
        fireEvent.scroll(list())
        await settle()
        expect(getOutline).toHaveBeenCalledTimes(1)

        for (const expected of [40, 45, 45]) {
            list().scrollTop = labels().length * ROW_HEIGHT - LIST_HEIGHT
            fireEvent.scroll(list())
            fireEvent.scroll(list())
            await settle()
            expect(labels()).toHaveLength(expected)
        }
        expect(getOutline.mock.calls.map(([, request]) => request.before)).toEqual([undefined, '26:26', '6:6'])
        expect(new Set(labels()).size).toBe(TOTAL)
    })

    it('keeps loading while the first pages do not fill a tall panel', async () => {
        vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(1_600)
        const { getOutline } = renderPanel()
        await settle()
        expect(labels()).toHaveLength(40)
        expect(getOutline).toHaveBeenCalledTimes(2)
    })

    it('starts over from the newest prompt each time it opens', async () => {
        const { getOutline, setOpen } = renderPanel()
        await settle()
        setOpen(false)
        await settle()
        getOutline.mockResolvedValue({
            items: [{ messageId: 'm46', label: 'Prompt 46', createdAt: 46_000, position: { at: 46, seq: 46 } }],
            nextBefore: null
        })
        setOpen(true)
        await settle()
        expect(getOutline).toHaveBeenCalledTimes(2)
        expect(labels()).toEqual(['Prompt 46'])
    })

    it('sends the search text to the hub once typing pauses', async () => {
        const { getOutline } = renderPanel()
        await settle()
        const searchbox = screen.getByRole('searchbox', { name: 'Search outline items' })
        fireEvent.change(searchbox, { target: { value: 'prompt' } })
        await settle(100)
        fireEvent.change(searchbox, { target: { value: ' prompt 7 ' } })
        await settle(400)
        await settle()

        expect(getOutline.mock.calls.map(([, request]) => request.q)).toEqual([undefined, 'prompt 7'])
        expect(labels()).toEqual(['Prompt 7'])

        fireEvent.change(searchbox, { target: { value: 'missing' } })
        await settle(400)
        await settle()
        expect(screen.getByText('No matching outline items')).toBeInTheDocument()
    })

    it('selects an entry by its message id', async () => {
        const { onSelect } = renderPanel()
        await settle()
        fireEvent.click(screen.getByText('Prompt 30'))
        expect(onSelect).toHaveBeenCalledExactlyOnceWith('m30')
    })

    it('offers a retry instead of an empty list when loading fails', async () => {
        const { getOutline } = renderPanel(vi.fn().mockRejectedValueOnce(new Error('offline'))
            .mockImplementation(async (_sessionId: string, request: OutlineRequest) => outlinePage(request)))
        await settle()
        expect(screen.queryByText('No prompts in this conversation yet')).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
        await settle()
        expect(getOutline).toHaveBeenCalledTimes(2)
        expect(labels()).toHaveLength(20)
    })
})
