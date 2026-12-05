# 变更日志

本文件记录 dossier 的显著变化。版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [1.5.3] - 2026-12-05

### 修复

- **报告只在对话里给摘要、正文被藏进文件。** 第 5 步「输出」从没说正文写在哪，第 6 步又说「报告写 `.dossier/archive/…`」，两句话合起来把「报告」这个词默认指向了文件，模型于是写完整档案、对话里只留结论和一张表。现在：报告正文规定写在对话里一次给全，存档是同一份内容的副本（硬规则新增第 9 条，第 5/6 步与 `report-format.md` 同步改口，自检新增两条）

## [1.5.2] - 2026-12-05

这一版没有新功能，补的是取数层的测试和几处对不上的文档。

### 新增

- `scripts/probe.test.mjs`：16 条测试覆盖 `normalizeRepo`（`.git`、深链接、SSH 地址、内部空格、非 GitHub 主机、空值）与 `pickCandidates`（fork/归档剔除、同名优先、limit 截断）
- `probe.mjs` 导出 `normalizeRepo` 与 `pickCandidates`，并把 `main()` 改成只在直接执行时运行，可被 import
- CI 改为跑两套测试，共 48 条（原 32 条 + 新 16 条）

### 修复

- `SECURITY.md` 说「不读环境变量里的 token」，与 `probe.mjs` 实际读 `GITHUB_TOKEN` 的行为矛盾，已改成如实描述
- `CHANGELOG` 里指向 v1.0.0 与 v1.4.0 的 compare 链接断链，补打这两个 tag
- `deploy.ps1` 的部署清单补上 `probe.test.mjs`，并恢复文件的 UTF-8 BOM（丢了 BOM 会让 Windows PowerShell 5.1 解析失败）

### 文档

- `README.en.md` 同步到 1.5.1：目录树补齐、语言条 FAQ 重写、加 CI 徽章
- `CONTRIBUTING.md` 去掉作者本机的盘符路径，改为通用说法

## [1.5.1] - 2026-12-05

### 文档

- 两处命令旁标明 `<skill_dir>` 指的是 SKILL.md 所在目录，装到自定义目录也不会调错脚本
- 注明 `clone` 需要代理、日常取数只连 `api.github.com`
- README 补上「语言条为什么停在 13027」的实测证据

## [1.5.0] - 2026-12-05

### 新增

- probe 输出 `headSha` / `headShaShort`，报告抬头可以写清「看的是哪一版代码」
- 报告抬头增加「代码版本」一格：有正式版抄 tag，没有抄 `head <sha>`
- CI：push 与 PR 自动跑 32 条规则边界测试

### 修复

- 非 404 的失败（限流、超时、网络）不再被当成「仓库不存在」，新增 `unavailable` 状态
- CalVer（如 `2026.11.3`）不再被误判为正式版本，成熟度不再虚高
- `scopes` 改为按数据块粒度报告（search / commits / releases / tags / issues / readme / contents / repo）
- Issue 采样排除 Pull Request，`per_page` 提到 100
- `search` 过滤 fork 与归档仓库，同名结果置顶，并返回被过滤的数量

### 变更

- SUM-01 收紧为「已知维度少于 3 即证据不足」，不再容忍只剩两维还给结论
- 删除 SUM-06 死分支
- `RULE_IDS` 补全，并加测试防止规则漏登记

## [1.4.0] - 2026-12-05

### 新增

- `scripts/rubric.mjs`：阈值唯一真源、五维规则基线、结论矩阵
- probe 输出分为 `facts` / `derived` / `verdicts` / `status` 四块，模型不再自己算数
- 32 条边界测试（`node --test`）

### 修复

- `normalizeRepo` 支持整条链接与深链接，拒绝含空格与非 GitHub 主机
- 所有成功路径退出码为 0，失败才非 0

## [1.0.0] - 2026-11-15

首个版本：`SKILL.md`、`scripts/probe.mjs`、`references/report-format.md`、`references/scoring.md`。

[1.5.1]: https://github.com/miaoQ777/dossier/compare/v1.5.0...v1.5.1
[1.5.0]: https://github.com/miaoQ777/dossier/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/miaoQ777/dossier/compare/v1.0.0...v1.4.0
