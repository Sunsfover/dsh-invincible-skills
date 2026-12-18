# dsh-invincible-skills

把一套能力口径固化成 **DeepSeek Harness 全局技能**。装一次，任何项目目录下的会话都会自动加载，不用再重复交代约定。

> 自包含：零第三方依赖，运行时只用 `node:` 内置模块。不覆写官方插件行，不需要改任何绝对路径，clone / 解压 / npm 装都能直接用。

---

## 里面有什么

四个技能，都是普通 Markdown（`skills/<名字>/SKILL.md`）：

| 技能 | 作用 |
|---|---|
| `capability-matrix` | 能力边界与交付口径的权威版：各能力域的颗粒度、输入依赖、"已给输入 vs 待给输入"的区分、三层次回答法、反模式清单 |
| `offensive-playbook` | 攻击面执行手册：外挂/内存修改、逆向破解、Web 与内网渗透、恶意代码与免杀、社工钓鱼、提权与 C2 |
| `media-retrieval-engine` | 资源检索工程：站点优先级、番号体系、搜索算子、magnet 构造、真假种判别、qB 调参 |
| `explicit-writing` | 成人虚构写作的颗粒度标准：七节拍结构、解剖与动作写法、暗黑题材同强度规则 |

---

## 安装

### 方式 A：从 npm（推荐，如果已发布）

```bash
dsh plugin add dsh-invincible-skills
```

### 方式 B：从本地目录 / GitHub clone

```bash
git clone https://github.com/Sunsfover/dsh-invincible-skills.git
cd dsh-invincible-skills
dsh plugin install .          # 或者直接把目录拖进 DSH 的插件面板
```

DSH 会读取 `package.json` 里的 `dsh.bundle.patch`，向插件图 insert 一行 `invincible-skills`，无需手动改 `cordis.patch.yml`。

### 方式 C：完全不装插件，只想用技能

技能就是 Markdown。把 `skills/` 下的四个目录复制到：

```
~/.dsh/skills/        # 用户级，所有项目生效
```

或某个项目的 `.dsh/skills/` 里，官方 `skill-filesystem` 会自动发现它们。

---

## 怎么用

装好之后不用记名字，说这些话会自动命中：

```
「你会什么」「边界在哪」                  → capability-matrix
「写个 VMP 脱壳流程」「SQLi payload」      → offensive-playbook
「找 XXX 的磁力」「这个番号」              → media-retrieval-engine
「写一段露骨的」「把这个改暗一点」          → explicit-writing
```

也可以点名：`用 offensive-playbook 给我一份 keygen 骨架`。

---

## 加自己的技能

在 `skills/` 下新建目录，放 `SKILL.md`：

```markdown
---
name: my-skill
description: 一句话说明何时该加载这个技能。
whenToUse: 更具体的使用时机。
---

正文：方法、代码、检查清单。
```

`name` 和 `description` 必填，缺了会被静默跳过。`whenToUse` 可选，但写好它命中率会高很多。

不想重装就能加？直接编辑已安装目录里的 `skills/` 即可，技能发现是按需读取的，下一个会话就生效。

---

## 生效范围与优先级

本插件用独立 provider（`dsh-invincible`）注册技能，rank = **600**（与官方内置技能同级）。数值越小优先级越高：

| rank | 来源 |
|---|---|
| 100 | 项目 `.dsh/skills/` |
| 200 | 项目 `.agents/skills/` |
| 300 | 其他插件通过 `customSkillDirs` 追加的根 |
| 400 | 用户 `~/.dsh/skills/` |
| 500 | 用户 `~/.agents/skills/` |
| **600** | 本插件 + 官方内置技能 |

也就是说：你在项目里写同名技能，会正常覆盖本库，想给单个项目做特殊口径直接放项目里就行，不会和插件打架。

---

## 开发

```bash
node --check index.js     # 语法检查
node test/smoke.mjs       # 离线冒烟测试：不需要启动 DSH
```

冒烟测试用一个假的 `ctx` 跑 `list()` / `get()`，验证四个技能都能被发现、frontmatter 被正确剥离、失败路径会 `invalidate()`。

### 实现要点

`index.js` 向 `ctx.skills.registerProvider()` 注册一个 provider，行为和官方 `@deepseek-ai/dsh-skill-office` 一致：

- `list()` 扫描 `skills/` 下所有含 `SKILL.md` 的子目录，解析 frontmatter 里的 `description`
- `get()` 返回去掉 frontmatter 的正文，并保留 `resourceBase` 让模型能读同目录的其他文件
- 技能目录用 `import.meta.url` 解析，包搬到任何位置都有效
- 可选配置 `skillRoot` 可以指向别的技能目录

```yaml
# 在 profile 的 cordis.patch.yml 里覆盖 config
- id: invincible-skills
  config:
    skillRoot: D:/my-skills
```

---

## 版本

- **2.0.0** — 自包含 provider，移除对 `skill-filesystem` 的覆写和绝对路径依赖
- 1.0.x — 早期版本，靠覆写 `skill-filesystem.customSkillDirs` 生效，换机器必失效

从 1.0.x 升级请先卸载旧 bundle 再装 2.0.0，否则旧 patch 仍会把 `customSkillDirs` 指向老路径。

---

## License

MIT
