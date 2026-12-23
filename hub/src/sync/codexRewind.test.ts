import { describe, expect, it } from 'bun:test'
import { Store } from '../store'
import { RpcRegistry } from '../socket/rpcRegistry'
import { SyncEngine } from './syncEngine'

describe('Codex rewind recovery', () => {
    it('cuts the hub transcript of a pending rewind after a restart', () => {
        const store = new Store(':memory:')
        const start = () => new SyncEngine(store, {} as never, new RpcRegistry(), { broadcast() {} } as never)
        const before = start()
        const session = before.getOrCreateSession('codex-rewind', {
            path: '/tmp/project', host: 'localhost', flavor: 'codex', codexSessionId: 'thread',
            claudeRewind: { targetLocalId: 'm2', truncateFromLocalId: 'm2', keepBoundary: 'turn-1', droppedPrompts: ['turn-2', 'turn-3'] }
        }, null, 'default')
        for (const localId of ['m1', 'm2', 'm3']) {
            store.messages.addMessage(session.id, { role: 'user', content: localId }, localId)
            store.messages.markMessagesInvoked(session.id, [localId], Date.now())
        }
        before.stop()

        const after = start()
        try {
            expect(store.messages.getAllMessages(session.id).map((row) => row.localId)).toEqual(['m1'])
            expect(after.getSession(session.id)?.metadata?.claudeRewind).toMatchObject({ hubCutApplied: true })
            expect(after.getSession(session.id)?.metadata?.conversationHistoryDiverged).toBeUndefined()
        } finally {
            after.stop()
        }
    })

    it('keeps a pending rewind intent and the transcript untouched after a restart', () => {
        const store = new Store(':memory:')
        const start = () => new SyncEngine(store, {} as never, new RpcRegistry(), { broadcast() {} } as never)
        const before = start()
        const session = before.getOrCreateSession('codex-rewind-pending', {
            path: '/tmp/project', host: 'localhost', flavor: 'codex', codexSessionId: 'thread',
            claudeRewind: { targetLocalId: 'm2', truncateFromLocalId: 'm2', keepBoundary: 'turn-1', droppedPrompts: ['turn-2', 'turn-3'], nativePending: true }
        }, null, 'default')
        for (const localId of ['m1', 'm2', 'm3']) {
            store.messages.addMessage(session.id, { role: 'user', content: localId }, localId)
            store.messages.markMessagesInvoked(session.id, [localId], Date.now())
        }
        before.stop()

        // The CLI has not confirmed the native cut: neither the startup
        // reconcile nor anything else may cut or diverge from this intent.
        const after = start()
        try {
            expect(store.messages.getAllMessages(session.id).map((row) => row.localId)).toEqual(['m1', 'm2', 'm3'])
            const metadata = after.getSession(session.id)?.metadata
            expect(metadata?.claudeRewind).toMatchObject({ truncateFromLocalId: 'm2', nativePending: true })
            expect(metadata?.claudeRewind?.hubCutApplied).toBeUndefined()
            expect(metadata?.conversationHistoryDiverged).toBeUndefined()
        } finally {
            after.stop()
        }
    })
})
