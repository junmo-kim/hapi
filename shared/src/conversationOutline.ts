import { unwrapRoleWrappedRecordEnvelope } from './messages'
import { matchesSearchQuery } from './search'
import { isCliOutputText, readUserContentText } from './userContent'
import { isObject, safeStringify } from './utils'

const MAX_OUTLINE_LABEL_LENGTH = 96

function collapseWhitespace(value: string): string {
    return value.replace(/\s+/g, ' ').trim()
}

export function truncateOutlineLabel(value: string, maxLength = MAX_OUTLINE_LABEL_LENGTH): string {
    const normalized = collapseWhitespace(value)
    if (normalized.length <= maxLength) {
        return normalized
    }
    return `${normalized.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`
}

export function conversationOutlineLabel(text: string): string {
    return truncateOutlineLabel(text) || 'Empty message'
}

/** Shared search syntax over the whole prompt, ignoring line breaks and repeated spaces. */
export function matchesOutlineQuery(text: string, query: string): boolean {
    return matchesSearchQuery(collapseWhitespace(text), collapseWhitespace(query))
}

/**
 * User turns the CLI stored as agent output because their content is an array.
 * The chat shows them as user bubbles when every block is text; anything else
 * is a subagent prompt, system text or a tool result.
 */
function readAgentEnvelopeUserText(content: unknown): string | null {
    if (!isObject(content) || content.type !== 'output') return null
    const data = isObject(content.data) ? content.data : null
    if (!data || data.type !== 'user' || Boolean(data.isSidechain)) return null
    if (Boolean(data.isMeta) || Boolean(data.isCompactSummary)) return null
    const message = isObject(data.message) ? data.message : null
    if (!message || !Array.isArray(message.content) || message.content.length === 0) return null
    const parts: string[] = []
    for (const block of message.content) {
        if (!isObject(block) || block.type !== 'text' || typeof block.text !== 'string') return null
        parts.push(block.text)
    }
    return parts.join('\n\n')
}

/**
 * Full prompt text when a stored message is a conversation outline entry, else
 * null. Mirrors what the chat renders as a user bubble: queued prompts have no
 * place in the thread yet, and CLI command output renders as its own block.
 */
export function getConversationOutlineText(message: { content: unknown; invokedAt: number | null }): string | null {
    if (message.invokedAt === null) return null
    const record = unwrapRoleWrappedRecordEnvelope(message.content)
    const text = record?.role === 'user'
        ? readUserContentText(record.content) ?? safeStringify(record.content)
        : record?.role === 'agent' ? readAgentEnvelopeUserText(record.content) : null
    return text === null || isCliOutputText(text, record?.meta) ? null : text
}
