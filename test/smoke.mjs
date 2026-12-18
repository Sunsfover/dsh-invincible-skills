/**
 * 离线冒烟测试：不需要启动 DSH，直接用一个假的 ctx 跑 provider 的 list/get。
 *
 *   node test/smoke.mjs
 *
 * 覆盖：
 *   1. 四个技能都能被发现、description 解析正确
 *   2. get() 返回的正文不含 frontmatter
 *   3. 不存在的候选返回 undefined 并触发 invalidate
 *   4. rank / resourceBase / source 字段符合注册表约定
 */
import assert from 'node:assert/strict'
import { apply, name, inject } from '../index.js'

const EXPECTED = ['capability-matrix', 'explicit-writing', 'media-retrieval-engine', 'offensive-playbook']

let provider
let invalidated = 0
const fakeCtx = {
  logger: { info() {}, debug() {}, warn() {} },
  skills: {
    registerProvider(create) {
      provider = create({ invalidate: () => { invalidated += 1 } })
      return () => {}
    },
  },
}

apply(fakeCtx, undefined)

assert.equal(name, 'invincible-skills')
assert.deepEqual(inject, ['skills'])
assert.ok(provider, 'apply() 应当注册 provider')
assert.equal(provider.name, 'dsh-invincible')

const { candidates, complete } = await provider.list({})
assert.equal(complete, true)
assert.deepEqual(
  candidates.map(candidate => candidate.name),
  EXPECTED,
  '应当发现全部四个技能',
)

for (const candidate of candidates) {
  assert.equal(candidate.provider, 'dsh-invincible')
  assert.equal(candidate.source, 'bundled')
  assert.equal(candidate.rank, 600)
  assert.equal(candidate.resourceBase.kind, 'directory')
  assert.ok(candidate.resourceBase.path.includes('skills/'), 'resourceBase 应当是 POSIX 路径')
  assert.ok(!candidate.resourceBase.path.includes('\\'), 'resourceBase 不应含反斜杠')
  assert.equal(typeof candidate.description, 'string')
  assert.ok(candidate.description.length > 20, `${candidate.name} 的 description 太短`)
}

const first = await provider.get(candidates[0], {})
assert.ok(first.content.length > 500)
assert.ok(!first.content.startsWith('---'), '正文不应包含 frontmatter')
assert.equal(first.rank, undefined, 'get() 结果不应泄漏 rank')
assert.equal(first.locator, undefined, 'get() 结果不应泄漏 locator')

const missing = await provider.get({ name: 'no-such-skill', description: 'x' }, {})
assert.equal(missing, undefined)
assert.equal(invalidated, 1, '读取失败应当 invalidate 目录')

console.log(`✔ smoke ok — ${candidates.length} skills: ${candidates.map(c => c.name).join(', ')}`)
