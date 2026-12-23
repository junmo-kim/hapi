import { describe, expect, it } from 'bun:test'
import { Store } from '../store'
import { RpcRegistry } from '../socket/rpcRegistry'
import { SyncEngine } from './syncEngine'

describe('agy rewind recovery', () => {
    it('cuts the hub transcript after a restart when the runner had already moved to the rewound conversation', () => {
        const store = new Store(':memory:')
        const start = () => new SyncEngine(store, {} as never, new RpcRegistry(), { broadcast() {} } as never)
        const before = start()
        const session = before.getOrCreateSession('agy-rewind', {
            path: '/tmp/project', host: 'localhost', flavor: 'agy', agySessionId: 'agy-rewound',
            claudeRewind: { targetLocalId: 'm2', truncateFromLocalId: 'm2', keepBoundary: 'agy-rewound', droppedPrompts: [] }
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
})
