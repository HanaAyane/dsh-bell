import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apply, isRootAgent } from '../lib/index.js'

const rootAgent = { id: 'root', session: { header: { id: 'root' } } }
const subagent = {
  id: 'child',
  session: { header: { id: 'child', origin: 'subagent', parentSession: 'root' } },
}

test('当前 DSH 按 Session origin 识别根 Agent，子代理静音', () => {
  assert.equal(isRootAgent(rootAgent), true)
  assert.equal(isRootAgent(subagent), false)
  assert.equal(isRootAgent(undefined), false)
})

test('保留旧宿主的 agents.roots() 判断', () => {
  const roots = () => [rootAgent]
  assert.equal(isRootAgent(rootAgent, roots), true)
  assert.equal(isRootAgent(subagent, roots), false)
})

test('旧 roots() 缺失或抛错时回退到 Session origin', () => {
  const gone = () => { throw new TypeError('agents.roots is not a function') }
  assert.equal(isRootAgent(rootAgent, gone), true)
  assert.equal(isRootAgent(subagent, gone), false)
})

test('会话信息不可读时按非根处理，不把异常带进监听器', () => {
  const broken = { id: 'broken', get session() { throw new Error('session unavailable') } }
  assert.equal(isRootAgent(broken), false)
})

/** Mount the host half against a minimal fake Cordis context. */
function mount(agents) {
  const handlers = new Map()
  const config = {
    enabled: { get: () => false },
    volume: { get: () => 1 },
    complete: { get: () => 'Funk' },
    error: { get: () => 'Sosumi' },
    approval: { get: () => 'Submarine' },
  }
  const child = {
    agents,
    settings: {
      configure: () => ({ dispose() {} }),
      update: async () => {},
    },
    webServer: undefined,
    effect: (run) => run(),
    fiber: {},
    on: (event, handler) => { handlers.set(event, handler) },
  }
  apply({ inject: (_services, callback) => callback(child), fiber: {} }, config)
  return handlers
}

test('缺少 agents.roots() 的宿主上，apply 注册的事件处理不会抛错', () => {
  const handlers = mount({ get: () => undefined, list: () => [] })
  const emit = (event, payload) => handlers.get(event)?.(payload, () => {})
  assert.doesNotThrow(() => {
    emit('agent/error', { agent: subagent, turn: 1, step: 1, error: new Error('ignored') })
    emit('agent/turn-stopping', { agent: rootAgent, turn: 1, signal: new AbortController().signal })
    emit('agent/status', { agent: rootAgent, status: 'idle' })
    emit('agent/status', { agent: subagent, status: 'idle' })
  })

  let nextCalled = false
  handlers.get('approval/request')({}, () => { nextCalled = true })
  assert.equal(nextCalled, true)
})

test('读取 agents.roots 属性本身抛错时也不影响事件处理', () => {
  const handlers = mount({
    get: () => undefined,
    list: () => [],
    get roots() { throw new TypeError('service shape changed') },
  })
  assert.doesNotThrow(() => {
    handlers.get('agent/turn-stopping')({ agent: rootAgent, turn: 1, signal: new AbortController().signal })
    handlers.get('agent/status')({ agent: rootAgent, status: 'idle' })
    handlers.get('agent/status')({ agent: subagent, status: 'idle' })
  })
})
