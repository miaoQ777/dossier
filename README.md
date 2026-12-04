# dossier

点一个项目的名字，给你一份卷宗。

不是排行榜，不是「本周热门」。是你已经知道要看哪个东西、但还没看透它的时候，用它。

## 它做什么

给一个项目名（仓库、npm 包、PyPI 包、DSH 插件），它去官方接口取可追溯的数据，然后回答四件事：

- 这到底是什么东西——软件、提示词、库，还是要你拆路由器的硬件工具
- 拿到它要付出什么——门槛、依赖、现实中要动的手
- 它有什么坑——带 issue 编号和链接，三档证据分级
- 你该不该用——用之前和用之后差在哪，以及一句明确的默认动作

每条结论都挂数据来源。查不到就写「未获取」，不编。

## 装

把整个目录放进你的 skills 目录：

| 工具 | 目录 |
|---|---|
| DeepSeek Harness | `~/.dsh/skills/dossier` |
| Claude Code | `~/.claude/skills/dossier` |
| 其他 | 它自己的 skills 目录 |

```bash
git clone https://github.com/miaoQ777/dossier ~/.dsh/skills/dossier
```

要求：**Node 18 以上**。不装任何 npm 依赖，`probe.mjs` 只用 Node 内置的 `fetch`。

放进去就生效，不用重启。DeepSeek Harness 会扫 `~/.dsh/skills/<名字>/SKILL.md`，只扫一层，所以 `SKILL.md` 必须在这个目录的第一层。

## 用

直接说名字就行：

```
dossier stablyai/orca
```

或者用自然语言触发：

- 「Craft Anything 是干嘛的，靠谱吗」
- 「这个 GitHub 项目值不值得用」
- 「Grill me 和 Superpowers 有什么区别」
- 「`ollama` 和 `llama.cpp` 我该选哪个」

同名的东西很多（`orca` 至少有五个），它会先列候选让你选，不会替你挑星最多的那个。

## 产物

分析结果写到**你当前工作目录**下：

```
你的项目/.repo-radar/archive/<owner>__<repo>.md
你的项目/.repo-radar/index.md
```

不在 skill 目录里。skill 是工具，产物属于你正在做的那个项目。

二次分析同一个项目时，它会问你：看旧档，还是重跑取新数据。

## 数据源

| 来源 | 用途 | 需要 token 吗 |
|---|---|---|
| `api.github.com` | 仓库、issue、release、commit、根目录、README 标题 | 否（未鉴权 60 次/小时） |
| `registry.npmjs.org` / `api.npmjs.org` | 包信息、周下载量 | 否 |
| `pypi.org/pypi/<pkg>/json` | 包信息、发布时间 | 否 |

一次分析约 7–8 次请求，一小时能跑 7 个左右。超过会进 403，那时它会降级并在报告末尾说明，不会重试刷接口。

设 `GITHUB_TOKEN` 环境变量可以解除限流。

## 它做不到的

- **star 增长速度**：GitHub 不提供历史，只有当前值。要算增量得自己每天存档。
- **腾讯/阿里等大厂内部项目**：只有开源出来的那部分能查。
- **纯概念**：「什么是 RAG」这类不触发，那不是它的活。
- **国内社区讨论**：小红书、抖音、公众号的内容抓不到，只能看 GitHub issue 和文档。

## 目录

```
dossier/
  SKILL.md                    主逻辑：步骤、硬规则、自检
  references/scoring.md       五维判断的阈值
  references/report-format.md 报告用什么块、怎么写不废话
  scripts/probe.mjs           取数脚本，零依赖
```

## License

MIT
