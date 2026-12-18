/**
 * dsh-invincible-skills — 自包含 skill provider。
 *
 * 设计要点（对外分发版）：
 *  1. 不依赖 @deepseek-ai/dsh-skill-filesystem，也不碰它的 customSkillDirs。
 *     → 不需要用户手动改写绝对路径，clone 下来装完就能用。
 *  2. 自己向 ctx.skills 注册一个 provider，行为与官方 dsh-office / dsh-skill-badge
 *     完全一致：同样是 bundled 来源、同样的 rank、同样的 resourceBase 语义。
 *  3. 运行时只 import node: 内置模块，零第三方依赖，装到任何 DSH 版本上都不会
 *     因为 peer 版本对不上而炸。
 *  4. skills 目录用 import.meta.url 解析，包移动到任何位置都有效。
 */
import { readdir, readFile, stat } from 'node:fs/promises'
import { join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Cordis 插件名。 */
export const name = 'invincible-skills'

/** 依赖 skills 注册表。 */
export const inject = ['skills']

/**
 * provider 在技能注册表里的名字。
 * 与官方 provider（filesystem / dsh-office / dsh-badge）区分开，便于 /skills 排查来源。
 */
const PROVIDER_NAME = 'dsh-invincible'

/**
 * 技能排名。数值越小优先级越高，同名技能由 rank 低者胜出。
 * 常量取自 @deepseek-ai/dsh-skill：
 *   PROJECT_DSH_RANK=100 / PROJECT_AGENTS_RANK=200 / CUSTOM_RANK=300
 *   USER_DSH_RANK=400 / USER_AGENTS_RANK=500 / BUNDLED_SKILL_RANK=600
 * 这里刻意用 600（与官方内置技能同级）：用户在项目里写同名技能可以正常覆盖本库，
 * 不会被我们硬顶掉。
 */
const SKILL_RANK = 600

/** 包根下的 skills 目录。 */
const SKILL_ROOT = fileURLToPath(new URL('./skills/', import.meta.url))

/** 允许通过配置指向别的技能目录（相对本包或绝对路径都行）。 */
export function resolveRoot(config) {
  const root = config?.skillRoot
  return typeof root === 'string' && root.length > 0 ? root : SKILL_ROOT
}

/**
 * 从 SKILL.md 里取 frontmatter 中的 `description`。
 * 只做按行解析，不引 yaml —— description 约定写单行，且本库四份技能都是单行。
 * 多行折叠写法（`description: >`）也一并支持，避免作者换写法后静默失效。
 */
export function parseDescription(raw) {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u.exec(raw)
  if (frontmatter?.[1] === undefined) return undefined
  const lines = frontmatter[1].split(/\r?\n/u)
  for (let index = 0; index < lines.length; index += 1) {
    const match = /^description:[ \t]*(.*)$/u.exec(lines[index] ?? '')
    if (match === null) continue
    const inline = (match[1] ?? '').trim()
    // 块标量：把后续缩进行拼起来
    if (inline === '>' || inline === '|' || inline === '>-' || inline === '|-') {
      const parts = []
      for (let next = index + 1; next < lines.length; next += 1) {
        const line = lines[next] ?? ''
        if (line.trim().length === 0) { parts.push(''); continue }
        if (!/^[ \t]/u.test(line)) break
        parts.push(line.trim())
      }
      const joined = inline.startsWith('|') ? parts.join('\n') : parts.join(' ')
      return joined.trim() || undefined
    }
    // 行内也可能是引号包裹
    const unquoted = /^(['"])([\s\S]*)\1$/u.exec(inline)
    const value = (unquoted?.[2] ?? inline).trim()
    return value.length > 0 ? value : undefined
  }
  return undefined
}

/** 去掉 frontmatter，只把正文交给模型（与官方 dsh-office 行为一致）。 */
export function stripFrontmatter(raw) {
  const frontmatter = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/u.exec(raw)
  return (frontmatter === null ? raw : raw.slice(frontmatter[0].length)).trim()
}

/** 枚举 skills/ 下所有含 SKILL.md 的子目录。 */
async function scanSkills(root) {
  let entries
  try {
    entries = await readdir(root, { withFileTypes: true })
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return []
    throw error
  }
  const found = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const directory = join(root, entry.name)
    try {
      const info = await stat(join(directory, 'SKILL.md'))
      if (info.isFile()) found.push({ directory, entryName: entry.name })
    } catch {
      // 没有 SKILL.md 的子目录（示例、图片、草稿）直接跳过
    }
  }
  found.sort((left, right) => left.entryName.localeCompare(right.entryName))
  return found
}

/** 读一份技能；失败时返回 undefined，让其余技能照常可用。 */
async function readSkill(root, entryName, signal) {
  const directory = join(root, entryName)
  const path = join(directory, 'SKILL.md')
  let raw
  try {
    raw = await readFile(path, { encoding: 'utf8', signal })
  } catch {
    return undefined
  }
  const description = parseDescription(raw)
  if (description === undefined) {
    // 没 frontmatter / 没 description 的技能对模型不可见，静默跳过并留日志
    return { entryName, directory, description: undefined, content: undefined }
  }
  return { entryName, directory, description, content: stripFrontmatter(raw) }
}

function toCandidate(skill) {
  return {
    name: skill.entryName,
    description: skill.description,
    invocation: { modelInvocable: true, userInvocable: true },
    provider: PROVIDER_NAME,
    source: 'bundled',
    rank: SKILL_RANK,
    resourceBase: { kind: 'directory', path: skill.directory.split(sep).join('/') },
    locator: join(skill.directory, 'SKILL.md'),
  }
}

/**
 * 注册 provider。
 * @param ctx Cordis 上下文
 * @param config 可选配置 { skillRoot?: string }
 */
export function apply(ctx, config) {
  const root = resolveRoot(config)
  ctx.skills.registerProvider(control => ({
    name: PROVIDER_NAME,
    async list(options) {
      const scanned = await scanSkills(root)
      const reads = await Promise.all(
        scanned.map(({ entryName }) => readSkill(root, entryName, options?.signal)),
      )
      const candidates = []
      for (const skill of reads) {
        if (skill === undefined || skill.description === undefined) continue
        candidates.push(toCandidate(skill))
      }
      return { candidates, complete: true }
    },
    async get(candidate, options) {
      // candidate 里带的是注册表内部字段，summary 只保留对外可见的部分
      const { rank: _rank, locator: _locator, ...summary } = candidate
      const skill = await readSkill(root, candidate.name, options?.signal)
      if (skill === undefined || skill.content === undefined) {
        control.invalidate()
        return undefined
      }
      return { ...summary, content: skill.content }
    },
  }))
  ctx.logger?.info?.(`[invincible-skills] 已挂载技能根：${root}`)
}
