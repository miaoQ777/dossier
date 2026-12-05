**[English](README.en.md)** · 简体中文

# dossier

> 点一个项目的名字，给你一份卷宗。

[![License](https://img.shields.io/badge/license-MIT-3da639?style=flat)](LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A518-3c873a?style=flat)](https://nodejs.org)
[![Agent Skill](https://img.shields.io/badge/agent-skill-6e40c9?style=flat)](#)
[![test](https://github.com/miaoQ777/dossier/actions/workflows/test.yml/badge.svg)](https://github.com/miaoQ777/dossier/actions/workflows/test.yml)

不是排行榜，不是「本周热门」。

是你已经知道要看哪个东西、但还没看透它的时候，用它。dossier 不替你决定看谁，它负责替你把一个东西看穿，然后给你的决定一块能站住的地方。

## 装

**PowerShell**（Windows）

```powershell
git clone https://github.com/miaoQ777/dossier "$env:USERPROFILE\.dsh\skills\dossier"
```

**bash / zsh**（macOS、Linux、WSL）

```bash
git clone https://github.com/miaoQ777/dossier ~/.dsh/skills/dossier
```

Git 不会展开 `~`，Windows 的 PowerShell 也不会。所以在 Windows 上必须写完整路径——写成 `~/.dsh/...` 会克隆出一个名叫 `~` 的文件夹，skills 目录里什么都不变，而且命令照样返回成功。

| 工具 | skills 目录 |
|---|---|
| DeepSeek Harness | `~/.dsh/skills/dossier`（Windows：`%USERPROFILE%\.dsh\skills\dossier`） |
| Claude Code | `~/.claude/skills/dossier`（Windows：`%USERPROFILE%\.claude\skills\dossier`） |
| 其他 | 它自己的 skills 目录 |

要求 Node 18+。零依赖，`probe.mjs` 只用 Node 内置的 `fetch`。放进去就生效，不用重启。

> **网络**：`clone` 和 `push` 走 `github.com`，在受限网络里需要代理。但它自己干活只连 `api.github.com`，这个域通常直连就通——所以装完之后，日常用不着代理。

### 改了代码之后怎么重新部署

仓库里放着源，`~/.dsh/skills/dossier` 是运行副本。两边不同步就会出现「测试过了但 skill 还是老行为」——这种问题查起来很费时间，所以别手抄：

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy.ps1
```

它只复制运行期需要的 6 个文件，复制完逐文件比对哈希，不一致就报错退出。不碰 `~/.dsh` 里的其他任何东西。

> 这个脚本存成 UTF-8 **带 BOM**。Windows PowerShell 5.1 会把不带 BOM 的脚本按 ANSI 读，中文注释会吃掉半个引号，报「Missing closing '}'」——报错位置和真正的原因完全对不上。用 PowerShell 7（`pwsh`）则没有这个问题。

## 用

直接说名字：

```
dossier stablyai/orca
```

自然语言也行：

- 「Craft Anything 是干嘛的，靠谱吗」
- 「这个 GitHub 项目值不值得用」
- 「Grill me 和 Superpowers 有什么区别」
- 「`ollama` 和 `llama.cpp` 我该选哪个」

同名的东西很多（`orca` 至少有五个），它会先列候选让你选，不会替你挑星最多的那个。工作区里已有同名档案时，它会问你要看旧的还是重跑。

## 它写出来是什么样

下面是 `stablyai/orca` 报告的节选（2026-12-05 抓取）：

> ### 这是什么东西
> 一个在你电脑上跑的桌面应用，同时有手机遥控端。它不是一个命令行工具，装完是个窗口。
>
> ### 门槛
> - **硬件**：无
> - **依赖**：外部 —— 要先自己装 Node（README 写 `Node 20 or newer`）
> - **系统**：macOS / Windows / Linux
> - **账号付费**：要。跑 agent 用你自己的订阅
> - **首次见效**：约 10 分钟
>
> ### 坑
> - **旧版 orchestration 命令已失效。** 官方文档原文：`Legacy commands retired — orca orchestration run and run-stop perform no effects.`
> - **Issue 评论覆盖率 0.07**（11 条样本）。大多数问题没有维护者回复。
>
> ### 默认动作
> 先别装。它的价值在「同时跑几个 agent 互相看」，一个人用不到。

每条结论都挂数据来源。查不到就写「未获取」，不编。

## 它凭什么

报告不是靠「我读了一遍 README」写出来的，是靠两样东西：

**① 取数只走官方接口**

| 来源 | 取什么 | Token |
|---|---|---|
| `api.github.com` | 仓库、issue、release、commit 节奏、根目录、README 标题 | 不要（未鉴权 60 次/小时） |
| `registry.npmjs.org` | 包信息、周下载量 | 不要 |
| `pypi.org/pypi/<pkg>/json` | 包信息、发布时间 | 不要 |

**② 判断规则是写死的，不是感觉出来的**

五维（活跃度 / 成熟度 / 采用度 / 可维护性 / 上手成本）的阈值全部集中在 `scripts/rubric.mjs` 的 `T` 里，`references/scoring.md` 只解释为什么这么定，不重复数字——两处各写一份，早晚会打架。

`probe.mjs` 直接输出五维的机器基线，每维带规则号（`ACT-02`、`MAT-06`…）。模型可以推翻基线，但必须给三样东西：被推翻的规则号、具体反证（字段名或原文位置）、这条反证为什么改变判断。没有具体反证就照基线写。

证据分 A/B/C/D 四级，没核验的必须标 C。三条措辞禁令，专门防「看着像结论、其实没证据」的话：

- 作者集中度 **不等于** 团队规模，只能说「最近 100 条提交里前 3 名占 69%」
- `comments` 覆盖比例 **固定叫**「Issue 评论覆盖率」，不许叫「维护者响应率」
- 有 tag **不等于** 有正式 Release

## 产物

写到**你当前工作目录**，不在 skill 目录里。skill 是工具，产物属于你正在做的那个项目。

```
你的项目/.dossier/archive/<owner>__<repo>.md
你的项目/.dossier/index.md
```

`.dossier/` 下只有这两样是产物。原始 JSON、临时脚本、下载的源码都不落盘——判据是「删掉这个文件，报告还成不成立」。

## 它做不到的

- **star 增长速度**：GitHub 不提供历史，只有当前值。要算增量得自己每天存档。
- **没开源的部分**：大厂内部项目只有开源出来的那截能查。
- **纯概念**：「什么是 RAG」不触发，那不是它的活。
- **国内社区**：小红书、抖音、公众号抓不到，只能看 GitHub issue 和官方文档。
- **桌面软件和 SaaS**：只有能核验到官方仓库或官方包时才分析，否则直说查不到。

## 常见问题

**要花钱吗？**
不要。三个接口都免费，无 token 上限 60 次/小时，一次分析 7–8 次请求。设 `GITHUB_TOKEN` 可以解除限流。

**它会改我的项目吗？**
只会新建 `.dossier/` 一个目录。

**中文项目支持吗？**
支持，README 是中文的照样分析。

**能出英文报告吗？**
能。用英文提问出英文，用日文提问出日文——语言跟着你的提问走，块名由模型按语境翻，结构不变。只给一个仓库名时默认中文。

**为什么这里几乎全是 JavaScript？**

GitHub 的语言条只算代码文件，Markdown 不计入。`SKILL.md` 和 `references/` 加起来 546 行，在那根条上一个像素都没有；代码只有 `scripts/` 下那几个文件，比例自然偏向 JavaScript（`deploy.ps1` 会单独占一小块 PowerShell）。

另外那根条是 GitHub 侧异步算的，会停在某一次推送不回。改代码期间它一度卡在第一次提交的 13027 字节上：`GET /repos/miaoQ777/dossier/languages` 返回 `{"JavaScript":13027}`，跟 `git cat-file -s 5af4945:scripts/probe.mjs` 一模一样。换成 SSH 推送之后它自己重算成了现在的数字。

所以看到这个数字不动，先怀疑 GitHub 的派生统计，别怀疑代码。代码在 `scripts/` 里，`node --test scripts/rubric.test.mjs scripts/probe.test.mjs` 能直接验。

## 目录

```
dossier/
  SKILL.md                     主逻辑：步骤、硬规则、自检
  references/scoring.md        五维怎么读、什么情况能推翻机器基线
  references/report-format.md  报告用哪些块、怎么写不废话
  scripts/probe.mjs            取数 + 出基线，零依赖
  scripts/rubric.mjs           阈值与规则（唯一真源）
  scripts/rubric.test.mjs      判定规则的边界自测
  scripts/probe.test.mjs       取数与解析的自测（归一化、候选过滤）
  deploy.ps1                   部署到 ~/.dsh/skills/dossier 并校验哈希
  CHANGELOG.md                 每个版本改了什么
  CONTRIBUTING.md              改之前先看这个
```

## 版本

版本号遵循语义化版本。改了什么、为什么改，写在这里：[CHANGELOG.md](CHANGELOG.md)。

## License

MIT
