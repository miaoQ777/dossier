# 五维判断卡

三档：**强 / 中 / 弱**。字段缺失到无法判断时用第四档：**无法判定**。
不允许自行补数、不允许把两档写成一档、不允许给百分制分数。

**数值阈值不在本文件里，全部在 `scripts/rubric.mjs` 的 `T` 对象中。**
这份文件只解释每条规则为什么这么定、模型该怎么读异常、以及什么情况下可以推翻机器基线。

`probe.mjs deep` 会直接给出 `verdicts`，每个维度带三个字段：

```
{ "baseline": "中", "ruleId": "MNT-03", "inputs": ["facts.github.licenseSpdx", ...], "limitations": [] }
```

`baseline` 是**机器基线**，不是最终判断。规则号（ACT / MAT / ADO / MNT / EFF / SUM）用来在报告里引用具体判据。

---

## 机器基线怎么用

1. **默认照抄 baseline。** 报告里写「活跃度 中（命中 ACT-03）」。
2. **可以推翻，但必须三项齐全**：
   - 被推翻的规则号；
   - 具体反证——字段名，或 README / issue 里的原文位置；
   - 这条反证为什么改变了规则所依据的判断。
3. **没有具体反证，不许改。** 只写「规则没考虑这个项目的特殊情况」不算反证，按基线写。
4. 推翻后在报告里保留基线和最终判断两行，不要只留最终判断。

例：

> 机器基线：成熟度 弱（MAT-06，从未发版）。
> 最终判断：中。反证：`facts.github.repoRoot` 含 `SKILL.md`，`readmeHeadings` 首节是「你现在就能用」——它是提示词包，版本号不是它的成熟度指标。

---

## 1. 活跃度（ACT）

字段：`archived`、`commits30d`、`commits90d`、`idleDays`

| 规则 | 条件 | 档位 |
|---|---|---|
| ACT-01 | `archived === true` | 弱（报告第一段必须写「已归档，只读」） |
| ACT-00 | `commits30d` 缺失 | 无法判定 |
| ACT-02 | `commits30d >= T.commits30dStrong` | 强 |
| ACT-03 | `commits30d >= T.commits30dMediumMin` | 中 |
| ACT-04 | `commits30d === 0` 且 `idleDays > T.idleWeakDays` | 弱 |
| ACT-05 | 其余（有推送但 30 天零提交） | 中 |

**口径：** `idleDays` 取的是 `pushed_at`，包含任意分支的推送，不等于「默认分支最后一次提交」。报告里不要说「最后提交是 X 天前」，要说「最后一次推送是 X 天前」。

## 2. 成熟度（MAT）

字段：`ageDays`、`latestStableRelease`、`hasAnyTag`

| 规则 | 条件 | 档位 |
|---|---|---|
| MAT-00 | `ageDays` 缺失 | 无法判定 |
| MAT-01 | 有正式版、主版本号 ≥ 1、`ageDays >= T.matureAgeDays` | 强 |
| MAT-02 | 有正式版（含 0.x、含版本号无法解析） | 中 |
| MAT-03 | 只有 tag、无 release、`ageDays >= T.tagOnlyWeakAgeDays` | 中 |
| MAT-04 | 只有 tag、无 release、`ageDays < T.tagOnlyWeakAgeDays` | 弱 |
| MAT-05 | 无 release 无 tag，但 `ageDays >= T.noReleaseMediumAgeDays` 且 `commits90d > 0` | 中 |
| MAT-06 | 其余 | 弱 |

**三条禁令：**

- `hasAnyTag === true` **不得**当作「有正式版本」的证据。tag 只是 Git 引用。
- 命中 MAT-03 / MAT-04 时，报告必须写明「无正式 release，仅有 tag，版本语义无法确认」。
- 版本号无法解析（`nightly`、`latest`、纯日期）时不得判强，按 MAT-02 处理。

**为什么 0.x 不直接判弱：** 版本号是产品策略，不是工程成熟度。一个 0.x 项目可能有完整 CI、测试、长期维护。规则只说明「没有 ≥1.0 的正式版」，不说明「不成熟」——想改判就按上面三项给反证。

## 3. 采用度（ADO）

字段：`npm.weeklyDownloads`、`stars`、`pypi.weeklyDownloads`

**只用一种指标，不得混算。**有下载量就只用下载量。

| 规则 | 条件 | 档位 |
|---|---|---|
| ADO-01 | 有 `weeklyDownloads`：`>= T.weeklyStrong` / `>= T.weeklyMedium` / 其余 | 强 / 中 / 弱 |
| ADO-02 | 无下载量但有 `stars`：`>= T.starsStrong` / `>= T.starsMedium` / 其余 | 强 / 中 / 弱 |
| ADO-00 | 两者都拿不到（含 PyPI） | 无法判定 |

**PyPI 的下载量取不到**（JSON API 里 `info.downloads` 已废弃，恒为 -1；真实统计在 BigQuery）。输出里固定是 `{ status: "not_available", value: null }`——**不许把它写成 0**。0 是事实，取不到是另一回事。

判断依据必须写进报告：「按周下载量判定」或「按 star 判定（无下载数据）」。

## 4. 可维护性（MNT）

字段：`licenseSpdx`、`licenseRaw`、`recentAuthors`、`commitSample`、`commits30d`、`issueCommentCoverage`

| 规则 | 条件 | 档位 |
|---|---|---|
| MNT-00 | `recentAuthors` 缺失 | 无法判定 |
| MNT-01 | `licenseSpdx` 与 `licenseRaw` 都为 null | 无法判定（**不是**弱） |
| MNT-02 | 有 SPDX、作者 ≥ `T.authorStrongMin`、评论覆盖率 ≥ `T.issueCoverageStrong` | 强 |
| MNT-03 | 有 SPDX、作者 ≥ `T.authorMediumMin` | 中 |
| MNT-04 | 有 SPDX、单人、样本 ≥ `T.singleAuthorSampleMin`、`commits30d === 0` | 弱 |
| MNT-05 | 其余 | 中 |

`licenseSpdx` 为 null 但 `licenseRaw` 有值（自定义许可）→ 不判强，报告写「非标准许可证，商用需法务确认」。

### 口径限制（这一节最容易写出过度结论）

**`authorDistribution` 不等于维护团队规模。**

它只说明「最近 N 条提交的作者集中度」，说明不了团队有几个人、也说明不了贡献者总数。

- 可以说：「最近 100 条提交中，前 3 名作者共 94 条，占 94%，提交活动明显集中在少数人手里。」
- 不能说：「项目只有三个人维护。」
- 不能说：「贡献者 3 人。」

样本到 100 条上限时（`derived.commitSampleCapped === true`），占比只描述这 100 条。Bot 账号保留在样本里，不静默剔除。

**`issueCommentCoverage` 不等于维护者响应率。**

它的定义是「抽样 issue 中，至少有一条评论的占比」。有评论只代表有人说话，不代表维护者说话，更不代表问题被处理。

- 报告里固定称它为「Issue 评论覆盖率」。
- 不得改称为「维护者响应率」「处理率」「解决率」。

**Issue 关闭率不用。** 老项目的关闭率高是因为活得久，新项目的低是因为还在处理周期里，两者不可比。要描述 issue 状态，用 `openIssuesCount`（含 PR）、`issuesCreatedLast30d`、`derived.issueAgeMedianDays` 三个分开写。

## 5. 上手成本（EFF）

**代码不判这一维**（`EFF-00`，永远是 `无法判定`）。README 长不代表难装，短不代表简单。

模型读完 README 的安装段后自填：

1. 一条安装命令，无 key / 无 GPU / 无容器 / 无平台注册 → **强**（成本低）
2. 有 1–2 个前置条件 → **中**
3. 需要 GPU、自建服务、付费额度，或 3 个以上前置条件 → **弱**（成本高）
4. README 没写清安装步骤 → **无法判定**，并点出「文档缺失」

填完这一维，**它不进综合结论**——`conclude()` 只看活跃度、成熟度、采用度、可维护性四维，理由见下节。

---

## 综合结论（SUM）

`rubric.mjs` 的 `conclude()` 按顺序命中即停：

| 规则 | 条件 | 结论 |
|---|---|---|
| SUM-01 | 四维中有 ≥ 2 维无法判定 | 证据不足，暂不建议 |
| SUM-02 | 活跃度强 + 成熟度强 + 可维护性强 | 可以纳入工具箱 |
| SUM-03 | 活跃度强 + 成熟度弱 | 可以试，别放进生产 |
| SUM-04 | 采用度强 + 活跃度弱 | 能用的存量工具，别指望它修 bug |
| SUM-05 | 可维护性弱（尤其确认无许可证） | 公司环境不要用 |
| SUM-07 | 其余 | 谨慎可用 |

**为什么缺两维就算证据不足。** 四维里只剩两维可用时，「谨慎可用」是一个硬判——刚撞上限流的仓库正是这个形态，那是拿基础设施故障冒充结论。缺一半就只配说数据不够。

**为什么上手成本不进矩阵。** 代码判不了它（`EFF-00`），只能由模型读 README 自填，而自填值掺了主观性；把它放进去，同一个仓库换个人读 README 就能得出不同结论，违背「同一份 facts 跑两次结论一致」。原来的 SUM-06 依赖 `effort === '弱'`，而代码里 effort 恒为「无法判定」，是一条永远不成立的死分支，已删除。

**推翻默认结论要写明理由，且理由必须来自证据，不能来自感觉。**

---

## 改完阈值之后

```bash
node --test scripts/rubric.test.mjs
```

阈值边界（±1）、空值、零值、单样本、样本封顶、中位数奇偶、规则冲突、档位完整性，都在里面。改 `T` 之后测试不过，说明改动的后果你还没想清楚。

## 反向检查（写完五维后自问）

1. 这个项目半年后还在吗？
2. 如果它明天停更，用的人会损失什么？
3. README 里**没写**什么？（通常比写了什么更重要）
4. 我有没有把「提交集中度」说成「团队规模」？有没有把「有评论」说成「有响应」？
