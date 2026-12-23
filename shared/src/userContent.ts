import { isObject } from './utils'

const CLI_TAG_REGEX = /<(?:local-command-[a-z-]+|command-(?:name|message|args))>/i

export function isCliOutputText(text: string, meta: unknown): boolean {
    return isObject(meta) && meta.sentFrom === 'cli' && CLI_TAG_REGEX.test(text)
}

/** Text of a user record's content, or null when its shape is not a known text form. */
export function readUserContentText(content: unknown): string | null {
    if (typeof content === 'string') return content
    if (isObject(content) && content.type === 'text' && typeof content.text === 'string') return content.text
    return null
}
