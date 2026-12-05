# 参与进来

这个仓库是一个 Agent Skill，不是库、不是服务，没有依赖，也不需要构建。改动基本集中在四个地方：

```text
SKILL.md                    给模型的指令：什么时候启动、怎么取数、怎么组装报告
references/report-format.md 报告长什么样：块库与写法
references/scoring.md       五维规则与阈值口径
scripts/                    probe.mjs 取数、rubric.mjs 判定、两个 .test.mjs 测试
```

## 动手前

```bash
node --test scripts/rubric.test.mjs   # 判定规则 32 条
node --test scripts/probe.test.mjs    # 取数与解析 16 条
node scripts/probe.mjs deep --github owner/repo
```

两套都要绿再提交。改规则请**同时**改 `rubric.mjs` 与 `scoring.md`，并补一条测试；没测试锁住的行为，下一个人就会改回去。两边对不上是这个仓库最容易出现的退化。

## 提交信息

沿用现有风格，一眼能看懂改了什么：

```text
feat(probe): 1.4.0 - facts/derived/verdicts 三层分离
fix: 非 404 的失败不再被当成「仓库不存在」
docs: 命令旁写明 <skill_dir> 指哪
chore: 统一 LF 换行
```

## 不接受的东西

- **新增运行时依赖**。`probe.mjs` 只用 Node 内置能力，这是它零安装成本的前提
- **把阈值散落到多个文件**。阈值只允许出现在 `rubric.mjs` 的 `T` 里
- **没有出处的事实**。报告里每个数字都要能在 probe 输出里找到同名字段
- **顺手写文件**。分析产物只进 `.dossier/`，不放临时脚本、不复刻 README、不下载源文件

## 改完记得部署

如果这台机器上装了 DSH，且 skill 是通过复制安装的：

```powershell
powershell -ExecutionPolicy Bypass -File deploy.ps1
```

它只复制运行期需要的文件，复制完逐文件比对哈希。

注意方向：**仓库是源，`~/.dsh/skills/dossier` 是副本**。先改仓库再部署，反过来改会被下一次部署覆盖。直接 `git clone` 进 skills 目录的装法不需要这一步。

改 `deploy.ps1` 时务必保留 **UTF-8 BOM**。没有 BOM 的话，Windows PowerShell 5.1 会按 ANSI 读文件，中文注释直接把引号吃掉，报一个和真因隔了几十行的 `Missing closing '}'`。
