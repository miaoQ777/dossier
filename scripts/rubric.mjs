/**
 * dossier rubric — 阈值与规则基线的唯一真源。
 *
 * 分工：
 *   probe.mjs   采集事实（facts），不做判断
 *   rubric.mjs  算术派生（derived）+ 规则基线（verdicts），不含解释
 *   模型        读 README / issue，形成最终判断；可以推翻 baseline，但必须给反证
 *
 * 规则 ID 是稳定引用：报告里写「命中 ACT-02」，被质疑时能定位到这条规则。
 * 阈值只在这里改，scoring.md 只解释为什么这么定，不重复数字。
 */

export const T = Object.freeze({
  // 活跃度
  commits30dStrong: 10,
  commits30dMediumMin: 1,
  idleWeakDays: 45,
  // 成熟度
  matureAgeDays: 365,
  tagOnlyWeakAgeDays: 180,
  noReleaseMediumAgeDays: 180,
  // 采用度（有下载量先用下载量，不得混算）
  weeklyStrong: 50000,
  weeklyMedium: 5000,
  starsStrong: 5000,
  starsMedium: 500,
  // 可维护性
  authorStrongMin: 3,
  authorMediumMin: 2,
  issueCoverageStrong: 0.5,
  singleAuthorSampleMin: 30,
});

const band = (n, strong, medium) => {
  if (typeof n !== 'number' || Number.isNaN(n)) return null;
  if (n >= strong) return '强';
  if (n >= medium) return '中';
  return '弱';
};

/**
 * 版本号能不能当版本语义用：1.2.3 可以，nightly / latest 不行。
 * CalVer（2026.11.3）也不行——它的「主版本号」是年份，拿它判 major >= 1
 * 会得出「成熟度强」，和 scoring.md「日期版本不得判强」直接矛盾。
 * 所以：四位数字且落在 1900–2100 的一律当日期，返回 null。
 */
function parseSemver(tag) {
  if (!tag) return null;
  const m = String(tag).match(/^v?(\d+)\.(\d+)(?:\.(\d+))?/);
  if (!m) return null;
  const major = Number(m[1]);
  if (m[1].length === 4 && major >= 1900 && major <= 2100) return null;
  return { major, minor: Number(m[2]), patch: Number(m[3] || 0), raw: tag };
}

/** 中位数。空数组返回 null，不是 0 */
function median(nums) {
  const a = (nums || []).filter((n) => typeof n === 'number' && Number.isFinite(n)).sort((x, y) => x - y);
  if (!a.length) return null;
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

const dayMs = 86400000;
const daysBetween = (a, b) => Math.floor((Date.parse(b) - Date.parse(a)) / dayMs);

/**
 * 算术派生。只吃 facts 与 observedAt，不读系统时钟——
 * 否则同一份 facts 隔一天跑出来的数不一样，「可复现」就是假的。
 */
export function derive(facts, observedAt) {
  const g = facts.github || null;
  const d = {};

  if (!g) return d;

  // 提交集中度：只描述样本，不代表团队规模
  const dist = g.authorDistribution || [];
  if (dist.length) {
    const top3 = dist.slice(0, 3);
    d.top3CommitCount = top3.reduce((s, x) => s + (x.commits || 0), 0);
    d.top3CommitShare = g.commitSample ? Number((d.top3CommitCount / g.commitSample).toFixed(2)) : null;
  }
  if (typeof g.commitSample === 'number') {
    d.commitSampleCapped = g.commitSample >= 100;
    d.commitSampleNote = d.commitSampleCapped
      ? '提交样本已到 100 条上限，占比只描述这 100 条，不是全部历史'
      : '提交样本未到上限，已覆盖该仓库全部提交';
  }

  // 发布节奏
  if (g.latestStableRelease && g.latestStableRelease.publishedAt && observedAt) {
    d.latestReleaseAgeDays = daysBetween(g.latestStableRelease.publishedAt, observedAt);
  }
  const dates = (g.releaseDates || []).filter(Boolean).map((x) => Date.parse(x)).filter((n) => !Number.isNaN(n)).sort((a, b) => a - b);
  if (dates.length >= 4) {
    const gaps = [];
    for (let i = 1; i < dates.length; i++) gaps.push(Math.round((dates[i] - dates[i - 1]) / dayMs));
    d.releaseIntervalMedianDays = median(gaps);
    d.releaseIntervalSample = gaps.length;
  } else if (dates.length) {
    d.releaseIntervalMedianDays = null;
    d.releaseIntervalStatus = 'insufficient_sample';
    d.releaseIntervalNote = `只有 ${dates.length} 个正式版，不足 3 个间隔，不判发布节奏`;
  }

  // 开放 issue 的年龄
  const created = (g.issueCreatedAt || []).filter(Boolean).map((x) => Date.parse(x)).filter((n) => !Number.isNaN(n));
  if (created.length && observedAt) {
    d.issueAgeMedianDays = median(created.map((t) => Math.floor((Date.parse(observedAt) - t) / dayMs)));
    d.issueAgeSample = created.length;
    d.issueAgeNote = `基于抽样到的 ${created.length} 条 open issue，不是全部`;
  }

  return d;
}

/**
 * 规则基线。每条返回 { baseline, ruleId, inputs, limitations }。
 * 模型可以改 baseline，但必须指出 ruleId + 具体反证；没有反证就照基线写。
 */
export function verdicts(facts, derived) {
  const g = facts.github || null;
  const npm = facts.npm || null;
  const pypi = facts.pypi || null;
  const out = {};

  // ---- 活跃度 ACT ----
  if (!g) {
    out.activity = { baseline: '无法判定', ruleId: 'ACT-00', inputs: [], limitations: ['没有 GitHub 数据'] };
  } else if (g.archived === true) {
    out.activity = { baseline: '弱', ruleId: 'ACT-01', inputs: ['facts.github.archived'], limitations: ['仓库已归档，只读'] };
  } else if (typeof g.commits30d !== 'number') {
    out.activity = { baseline: '无法判定', ruleId: 'ACT-00', inputs: ['facts.github.commits30d'], limitations: ['提交数据缺失'] };
  } else if (g.commits30d >= T.commits30dStrong) {
    out.activity = { baseline: '强', ruleId: 'ACT-02', inputs: ['facts.github.commits30d'], limitations: [] };
  } else if (g.commits30d >= T.commits30dMediumMin) {
    out.activity = { baseline: '中', ruleId: 'ACT-03', inputs: ['facts.github.commits30d'], limitations: [] };
  } else if (typeof g.idleDays === 'number' && g.idleDays > T.idleWeakDays) {
    out.activity = { baseline: '弱', ruleId: 'ACT-04', inputs: ['facts.github.commits30d', 'facts.github.idleDays'], limitations: ['idleDays 取的是 pushed_at，含任意分支推送'] };
  } else {
    out.activity = { baseline: '中', ruleId: 'ACT-05', inputs: ['facts.github.commits30d', 'facts.github.idleDays'], limitations: ['30 天内无提交，但最近仍有推送（可能只发 release）'] };
  }

  // ---- 成熟度 MAT ----
  if (!g) {
    out.maturity = { baseline: '无法判定', ruleId: 'MAT-00', inputs: [], limitations: ['没有 GitHub 数据'] };
  } else if (typeof g.ageDays !== 'number') {
    out.maturity = { baseline: '无法判定', ruleId: 'MAT-00', inputs: ['facts.github.ageDays'], limitations: ['建仓时间缺失'] };
  } else {
    const rel = g.latestStableRelease || null;
    const v = rel ? parseSemver(rel.tag) : null;
    const majorOk = v ? v.major >= 1 : false;
    if (rel && majorOk && g.ageDays >= T.matureAgeDays) {
      out.maturity = { baseline: '强', ruleId: 'MAT-01', inputs: ['facts.github.latestStableRelease.tag', 'facts.github.ageDays'], limitations: [] };
    } else if (rel) {
      out.maturity = {
        baseline: '中',
        ruleId: 'MAT-02',
        inputs: ['facts.github.latestStableRelease.tag', 'facts.github.ageDays'],
        limitations: v ? ['有正式版但主版本号 < 1 或仓库不满一年'] : ['版本号无法解析（nightly/latest/日期），不判强'],
      };
    } else if (g.hasAnyTag === true) {
      const weak = g.ageDays < T.tagOnlyWeakAgeDays;
      out.maturity = {
        baseline: weak ? '弱' : '中',
        ruleId: weak ? 'MAT-04' : 'MAT-03',
        inputs: ['facts.github.hasAnyTag', 'facts.github.ageDays'],
        limitations: ['只有 tag 没有 release，版本语义无法确认'],
      };
    } else if (g.ageDays >= T.noReleaseMediumAgeDays && (g.commits90d || 0) > 0) {
      out.maturity = { baseline: '中', ruleId: 'MAT-05', inputs: ['facts.github.ageDays', 'facts.github.commits90d'], limitations: ['从未发版'] };
    } else {
      out.maturity = { baseline: '弱', ruleId: 'MAT-06', inputs: ['facts.github.ageDays'], limitations: [] };
    }
  }

  // ---- 采用度 ADO ----
  const weekly = npm && typeof npm.weeklyDownloads === 'number' ? npm.weeklyDownloads : null;
  if (weekly !== null) {
    out.adoption = {
      baseline: band(weekly, T.weeklyStrong, T.weeklyMedium),
      ruleId: 'ADO-01',
      inputs: ['facts.npm.weeklyDownloads'],
      limitations: ['按周下载量判定；下载量含 CI 与镜像，不等于用户数'],
    };
  } else if (g && typeof g.stars === 'number') {
    out.adoption = {
      baseline: band(g.stars, T.starsStrong, T.starsMedium),
      ruleId: 'ADO-02',
      inputs: ['facts.github.stars'],
      limitations: ['无下载数据，按 star 判定；star 不等于使用量'],
    };
  } else if (pypi && pypi.exists) {
    out.adoption = {
      baseline: '无法判定',
      ruleId: 'ADO-00',
      inputs: ['facts.pypi.weeklyDownloads'],
      limitations: ['PyPI 下载量无法通过公开 JSON API 取得，不当 0 处理'],
    };
  } else {
    out.adoption = { baseline: '无法判定', ruleId: 'ADO-00', inputs: [], limitations: ['既无下载量也无 star'] };
  }

  // ---- 可维护性 MNT ----
  if (!g || typeof g.recentAuthors !== 'number') {
    out.maintainability = { baseline: '无法判定', ruleId: 'MNT-00', inputs: ['facts.github.recentAuthors'], limitations: ['提交作者数据缺失'] };
  } else {
    const hasSpdx = Boolean(g.licenseSpdx);
    const hasRaw = Boolean(g.licenseRaw);
    const cov = typeof g.issueCommentCoverage === 'number' ? g.issueCommentCoverage : null;
    if (!hasSpdx && !hasRaw) {
      out.maintainability = {
        baseline: '无法判定',
        ruleId: 'MNT-01',
        inputs: ['facts.github.licenseSpdx', 'facts.github.licenseRaw'],
        limitations: ['许可证识别不出来，不等于没有许可证'],
      };
    } else if (hasSpdx && g.recentAuthors >= T.authorStrongMin && cov !== null && cov >= T.issueCoverageStrong) {
      out.maintainability = { baseline: '强', ruleId: 'MNT-02', inputs: ['facts.github.licenseSpdx', 'facts.github.recentAuthors', 'facts.github.issueCommentCoverage'], limitations: [] };
    } else if (hasSpdx && g.recentAuthors >= T.authorMediumMin) {
      out.maintainability = { baseline: '中', ruleId: 'MNT-03', inputs: ['facts.github.licenseSpdx', 'facts.github.recentAuthors'], limitations: [] };
    } else if (hasSpdx && g.recentAuthors === 1 && (g.commitSample || 0) >= T.singleAuthorSampleMin && g.commits30d === 0) {
      out.maintainability = { baseline: '弱', ruleId: 'MNT-04', inputs: ['facts.github.recentAuthors', 'facts.github.commits30d', 'facts.github.commitSample'], limitations: ['单人且停摆'] };
    } else {
      out.maintainability = { baseline: '中', ruleId: 'MNT-05', inputs: ['facts.github.licenseSpdx', 'facts.github.recentAuthors'], limitations: hasSpdx ? [] : ['非标准许可证，商用需法务确认'] };
    }
  }

  // ---- 上手成本 EFF ----
  // README 的安装难度代码判不了：长度的短不等于装得快，字多也不等于难。
  out.effort = {
    baseline: '无法判定',
    ruleId: 'EFF-00',
    inputs: ['模型读 README 后自填'],
    limitations: ['代码不判上手成本，由模型按 README 的安装步骤给出'],
  };

  out.unknownCount = ['activity', 'maturity', 'adoption', 'maintainability'].filter((k) => out[k].baseline === '无法判定').length;
  out.overall = conclude(out);
  return out;
}

/**
 * scoring.md 的综合结论矩阵；顺序即优先级。
 *
 * 两条边界是踩过的：
 *   1. 四维里缺两维就给「谨慎可用」等于硬判——刚撞上限流的仓库正是这个情况。
 *      缺一半就只配说「证据不足」。
 *   2. 上手成本（effort）在代码里恒为「无法判定」（README 难度代码判不了），
 *      所以它不进矩阵。以前有一条 SUM-06 依赖 effort === '弱'，永远不成立，是死分支。
 */
export function conclude(v) {
  const dim = (k) => (v[k] ? v[k].baseline : '无法判定');
  const a = dim('activity'), m = dim('maturity'), ad = dim('adoption'), mt = dim('maintainability');
  const known = ['activity', 'maturity', 'adoption', 'maintainability'].filter((k) => dim(k) !== '无法判定').length;

  if (known < 3) return { conclusion: '证据不足，暂不建议', rule: 'SUM-01' };
  if (a === '强' && m === '强' && mt === '强') return { conclusion: '可以纳入工具箱', rule: 'SUM-02' };
  if (a === '强' && m === '弱') return { conclusion: '可以试，别放进生产', rule: 'SUM-03' };
  if (ad === '强' && a === '弱') return { conclusion: '能用的存量工具，别指望它修 bug', rule: 'SUM-04' };
  if (mt === '弱') return { conclusion: '公司环境不要用', rule: 'SUM-05' };
  return { conclusion: '谨慎可用', rule: 'SUM-07' };
}

// 规则 ID 的完整清单。所有可能被 verdicts()/conclude() 吐出来的号码都必须登记在这里，
// 否则报告里写「命中 EFF-00」时读者无处可查——测试里有一条专门盯这个。
export const RULE_IDS = [
  'ACT-00', 'ACT-01', 'ACT-02', 'ACT-03', 'ACT-04', 'ACT-05',
  'MAT-00', 'MAT-01', 'MAT-02', 'MAT-03', 'MAT-04', 'MAT-05', 'MAT-06',
  'ADO-00', 'ADO-01', 'ADO-02',
  'MNT-00', 'MNT-01', 'MNT-02', 'MNT-03', 'MNT-04', 'MNT-05',
  'EFF-00',
  'SUM-01', 'SUM-02', 'SUM-03', 'SUM-04', 'SUM-05', 'SUM-07',
];
