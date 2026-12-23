import { describe, expect, it } from 'vitest'
import { conversationOutlineLabel, getConversationOutlineText } from '@hapi/protocol/conversationOutline'
import { normalizeDecryptedMessage } from '@/chat/normalize'
import { reduceChatBlocks } from '@/chat/reducer'
import type { NormalizedMessage } from '@/chat/types'
import { isQueuedForInvocation } from '@/lib/messages'
import type { DecryptedMessage } from '@/types/api'

function message(id: string, content: unknown, invokedAt: number | null = 1): DecryptedMessage {
    return { id, seq: 1, localId: null, createdAt: 1, invokedAt, content }
}

/** The hub must list exactly the rows that the chat renders as user bubbles. */
const shapes: Array<{ id: string; content: unknown; invokedAt?: number | null }> = [
    // Plain user records.
    { id: 'text', content: { role: 'user', content: { type: 'text', text: '  Fix\n the login  form ' } } },
    { id: 'string', content: { role: 'user', content: 'plain string' } },
    { id: 'enveloped', content: { message: { role: 'user', content: { type: 'text', text: 'enveloped' } } } },
    { id: 'long', content: { role: 'user', content: { type: 'text', text: 'word '.repeat(80) } } },
    { id: 'attachment-only', content: { role: 'user', content: { type: 'text', text: '', attachments: [] } } },
    // An unknown content shape still renders as a user bubble (safeStringify).
    { id: 'unknown-shape', content: { role: 'user', content: { type: 'other', value: 1 } } },
    // Array content on a user record falls back to the stringify bubble.
    { id: 'array-content', content: { role: 'user', content: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] } },
    // Agent envelopes wrapping a user turn.
    {
        id: 'agent-envelope-user-text',
        content: {
            role: 'agent',
            content: {
                type: 'output',
                data: {
                    type: 'user',
                    isSidechain: false,
                    message: { content: [{ type: 'text', text: 'Regular user message' }] }
                }
            }
        }
    },
    {
        id: 'agent-envelope-user-joined',
        content: {
            role: 'agent',
            content: {
                type: 'output',
                data: {
                    type: 'user',
                    isSidechain: false,
                    message: { content: [{ type: 'text', text: 'one' }, { type: 'text', text: 'two' }] }
                }
            }
        }
    },
    // Everything below must stay out of the outline exactly as it stays out of
    // the user lane.
    { id: 'queued', content: { role: 'user', content: { type: 'text', text: 'queued' } }, invokedAt: null },
    {
        id: 'cli-output',
        content: { role: 'user', content: { type: 'text', text: '<command-name>/clear</command-name>' }, meta: { sentFrom: 'cli' } }
    },
    {
        id: 'agent-envelope-user-string',
        content: {
            role: 'agent',
            content: { type: 'output', data: { type: 'user', isSidechain: false, message: { content: 'This is a subagent prompt' } } }
        }
    },
    {
        id: 'agent-envelope-user-sidechain',
        content: {
            role: 'agent',
            content: {
                type: 'output',
                data: { type: 'user', isSidechain: true, message: { content: [{ type: 'text', text: 'subagent' }] } }
            }
        }
    },
    {
        id: 'agent-envelope-user-mixed',
        content: {
            role: 'agent',
            content: {
                type: 'output',
                data: {
                    type: 'user',
                    isSidechain: false,
                    message: { content: [{ type: 'tool_result', tool_use_id: 'tc-1', content: 'result' }, { type: 'text', text: 'extra text' }] }
                }
            }
        }
    },
    {
        id: 'agent-envelope-user-meta',
        content: {
            role: 'agent',
            content: {
                type: 'output',
                data: { type: 'user', isMeta: true, message: { content: [{ type: 'text', text: 'meta' }] } }
            }
        }
    },
    {
        id: 'agent-envelope-user-tool-result',
        content: {
            role: 'agent',
            content: {
                type: 'output',
                data: {
                    type: 'user',
                    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'call-bg', content: 'running' }] }
                }
            }
        }
    },
    {
        id: 'agent-envelope-assistant',
        content: {
            role: 'agent',
            content: { type: 'output', data: { type: 'assistant', message: { role: 'assistant', content: 'Hello.' } } }
        }
    },
    { id: 'agent', content: { role: 'agent', content: { type: 'codex', data: { type: 'message', message: 'reply' } } } },
    { id: 'no-role', content: { type: 'text', text: 'raw' } },
    {
        id: 'unwrapped-output',
        content: { type: 'output', data: { type: 'user', isSidechain: false, message: { content: [{ type: 'text', text: 'no role wrapper' }] } } }
    }
]

describe('conversation outline parity', () => {
    const toMessage = ({ id, content, invokedAt }: (typeof shapes)[number]) => message(id, content, invokedAt !== undefined ? invokedAt : 1)

    it('selects and labels the same prompts the chat renders', () => {
        const messages = shapes.map(toMessage)

        const normalized = messages
            .filter((entry) => !isQueuedForInvocation(entry))
            .map(normalizeDecryptedMessage)
            .filter((entry): entry is NormalizedMessage => entry !== null)
        const rendered = reduceChatBlocks(normalized, null).blocks.flatMap((block) => block.kind === 'user-text' ? [block] : [])
        const listed = messages.flatMap((entry) => {
            const text = getConversationOutlineText({ content: entry.content, invokedAt: entry.invokedAt ?? null })
            return text === null ? [] : [{ id: entry.id, label: conversationOutlineLabel(text) }]
        })

        expect(listed).toEqual(rendered.map((block) => ({ id: block.id, label: conversationOutlineLabel(block.text) })))
        const byId = new Map(listed.map((item) => [item.id, item.label]))

        expect(listed.map((item) => item.id)).toEqual([
            'text', 'string', 'enveloped', 'long', 'attachment-only', 'unknown-shape', 'array-content',
            'agent-envelope-user-text', 'agent-envelope-user-joined'
        ])
        expect(byId.get('text')).toBe('Fix the login form')
        expect(byId.get('long')).toMatch(/^word .*\.\.\.$/)
        expect(byId.get('attachment-only')).toBe('Empty message')
        expect(byId.get('agent-envelope-user-text')).toBe('Regular user message')
        expect(byId.get('agent-envelope-user-joined')).toBe('one two')
    })
})
