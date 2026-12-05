import test from 'node:test';
import assert from 'node:assert/strict';
import { derive, verdicts, conclude, T, RULE_IDS } from './rubric.mjs';

const OBS = '2026-12-05T00:00:00.000Z';
const daysAgo = (n) => new Date(Date.parse(OBS) - n * 86400000).toISOString();

// 一个"什么都正常"的仓库，测试里只改需要的那一个字段，
// 避免一条断言同时依赖三四个前提。
function repo(over = {}) {
  return {
    fullName: 'a/b',
    stars: 800,
    forks: 10,
    ageDays: 200,
    idleDays: 3,
    archived: false,
    commits30d: 20,
    commits90d: 40,
    commitSample: 50,
    recentAuthors: 2,
    licenseSpdx: 'MIT',
    licenseRaw: 'MIT License',
    issueCommentCoverage: 0.4,
    latestStableRelease: { tag: 'v1.2.0', publishedAt: daysAgo(10) },
    releaseDates: [],
    ...over,
  };
}
const run = (over = {}, derivedOver = {}) => {
  const facts = { github: repo(over) };
  const d = { ...derive(facts, OBS), ...derivedOver };
  return verdicts(facts, d);
};

test('采用度：star 档位边界 499 / 500 / 4999 / 5000', () => {
  assert.equal(run({ stars: 499 }).adoption.baseline, '弱');
  assert.equal(run({ stars: 500 }).adoption.baseline, '中');
  assert.equal(run({ stars: 4999 }).adoption.baseline, '中');
  assert.equal(run({ stars: 5000 }).adoption.baseline, '强');
});

test('采用度：有下载量就只用下载量，不混算 star', () => {
  const facts = { github: repo({ stars: 999999 }), npm: { weeklyDownloads: 100 } };
  const v = verdicts(facts, derive(facts, OBS));
  assert.equal(v.adoption.baseline, '弱');
  assert.equal(v.adoption.ruleId, 'ADO-01');
});

test('采用度：PyPI 无下载量时不得判弱，是 无法判定', () => {
  const facts = { pypi: { exists: true, weeklyDownloads: { status: 'not_available', value: null } } };
  const v = verdicts(facts, derive(facts, OBS));
  assert.equal(v.adoption.baseline, '无法判定');
  assert.equal(v.adoption.ruleId, 'ADO-00');
});

test('活跃度：commits30d 9 / 10 分界', () => {
  assert.equal(run({ commits30d: 9 }).activity.baseline, '中');
  assert.equal(run({ commits30d: 10 }).activity.baseline, '强');
});

test('活跃度：commits30d=0 时 idleDays 45 / 46 分界', () => {
  assert.equal(run({ commits30d: 0, idleDays: 45 }).activity.baseline, '中');
  assert.equal(run({ commits30d: 0, idleDays: 46 }).activity.baseline, '弱');
});

test('活跃度：archived 直接判弱并打出规则号', () => {
  const v = run({ archived: true, commits30d: 50 });
  assert.equal(v.activity.baseline, '弱');
  assert.equal(v.activity.ruleId, 'ACT-01');
});

test('成熟度：0.x 正式版不得判强', () => {
  assert.equal(run({ latestStableRelease: { tag: 'v0.9.0', publishedAt: daysAgo(1) }, ageDays: 400 }).maturity.baseline, '中');
});

test('成熟度：版本号无法解析（nightly）不得判强', () => {
  assert.equal(run({ latestStableRelease: { tag: 'nightly', publishedAt: daysAgo(1) }, ageDays: 900 }).maturity.baseline, '中');
});

test('成熟度：只有 tag、无 release，ageDays 120 判弱 / 600 判中', () => {
  const weak = run({ latestStableRelease: null, hasAnyTag: true, ageDays: 120 }).maturity;
  const mid = run({ latestStableRelease: null, hasAnyTag: true, ageDays: 600 }).maturity;
  assert.equal(weak.baseline, '弱');
  assert.equal(mid.baseline, '中');
  assert.match(weak.limitations.join(''), /只有 tag 没有 release/);
});

test('成熟度：强档要求正式版主版本号 >= 1 且仓库满一年', () => {
  assert.equal(run({ latestStableRelease: { tag: 'v2.0.0', publishedAt: daysAgo(5) }, ageDays: 365 }).maturity.baseline, '强');
  assert.equal(run({ latestStableRelease: { tag: 'v2.0.0', publishedAt: daysAgo(5) }, ageDays: 364 }).maturity.baseline, '中');
});

test('可维护性：许可证识别不出来时是 无法判定，不是 弱', () => {
  const v = run({ licenseSpdx: null, licenseRaw: null });
  assert.equal(v.maintainability.baseline, '无法判定');
  assert.equal(v.maintainability.ruleId, 'MNT-01');
});

test('可维护性：单人 + 停摆 + 样本够 判弱', () => {
  const v = run({ recentAuthors: 1, commits30d: 0, commitSample: 100, idleDays: 100 });
  assert.equal(v.maintainability.baseline, '弱');
  assert.equal(v.maintainability.ruleId, 'MNT-04');
});

test('可维护性：单人但样本不足 30 不判弱（样本不够就没有结论）', () => {
  const v = run({ recentAuthors: 1, commits30d: 0, commitSample: 5, idleDays: 100 });
  assert.notEqual(v.maintainability.baseline, '弱');
});

test('空 facts：全维度 无法判定，综合结论是证据不足', () => {
  const v = verdicts({}, {});
  assert.equal(v.activity.baseline, '无法判定');
  assert.equal(v.overall.rule, 'SUM-01');
  assert.equal(v.unknownCount, 4);
});

test('零值不是缺失：commits30d=0 仍然走规则，不是 无法判定', () => {
  const v = run({ commits30d: 0, idleDays: 100 });
  assert.notEqual(v.activity.baseline, '无法判定');
  assert.equal(v.activity.baseline, '弱');
});

test('derive：提交样本封顶标记', () => {
  assert.equal(derive({ github: repo({ commitSample: 100 }) }, OBS).commitSampleCapped, true);
  assert.equal(derive({ github: repo({ commitSample: 42 }) }, OBS).commitSampleCapped, false);
});

test('derive：前 3 名占比，分母是样本量', () => {
  const d = derive({
    github: repo({
      commitSample: 100,
      authorDistribution: [{ name: 'a', commits: 50 }, { name: 'b', commits: 20 }, { name: 'c', commits: 10 }, { name: 'd', commits: 20 }],
    }),
  }, OBS);
  assert.equal(d.top3CommitCount, 80);
  assert.equal(d.top3CommitShare, 0.8);
});

test('derive：最新正式版距今 = 用 observedAt 算，不读系统时钟', () => {
  const d = derive({ github: repo({ latestStableRelease: { tag: 'v1.0.0', publishedAt: daysAgo(10) } }) }, OBS);
  assert.equal(d.latestReleaseAgeDays, 10);
});

test('derive：发布间隔不足 3 个时标 insufficient_sample，不给数字', () => {
  const d = derive({ github: repo({ releaseDates: [daysAgo(30), daysAgo(10)] }) }, OBS);
  assert.equal(d.releaseIntervalMedianDays, null);
  assert.equal(d.releaseIntervalStatus, 'insufficient_sample');
});

test('derive：发布间隔中位数，偶数个取平均', () => {
  const d = derive({ github: repo({ releaseDates: [daysAgo(90), daysAgo(80), daysAgo(70), daysAgo(60), daysAgo(50)] }) }, OBS);
  assert.equal(d.releaseIntervalMedianDays, 10);
});

test('derive：issue 年龄中位数，奇数个取中间值', () => {
  const d = derive({ github: repo({ issueCreatedAt: [daysAgo(1), daysAgo(5), daysAgo(100)] }) }, OBS);
  assert.equal(d.issueAgeMedianDays, 5);
});

test('每条规则都带 ruleId 与 inputs', () => {
  const v = run();
  for (const k of ['activity', 'maturity', 'adoption', 'maintainability', 'effort']) {
    assert.ok(v[k].ruleId, `${k} 缺 ruleId`);
    assert.ok(Array.isArray(v[k].inputs), `${k} 缺 inputs`);
  }
  assert.ok(RULE_IDS.includes(v.activity.ruleId));
});

test('conclude：矩阵顺序（可维护性弱优先于谨慎可用）', () => {
  const v = { activity: { baseline: '强' }, maturity: { baseline: '强' }, adoption: { baseline: '强' }, maintainability: { baseline: '弱' }, effort: { baseline: '强' } };
  assert.equal(conclude(v).rule, 'SUM-05');
});

test('conclude：活跃度强 + 成熟度弱 不进生产', () => {
  const v = { activity: { baseline: '强' }, maturity: { baseline: '弱' }, adoption: { baseline: '中' }, maintainability: { baseline: '中' }, effort: { baseline: '中' } };
  assert.equal(conclude(v).rule, 'SUM-03');
});

test('阈值集中在 T，文档里不再重复数字', () => {
  assert.equal(T.commits30dStrong, 10);
  assert.equal(T.idleWeakDays, 45);
  assert.equal(T.weeklyStrong, 50000);
});

// 以下三条对应真实返工：CalVer 被当成主版本号、缺两维仍给结论、SUM-06 是死分支。

test('成熟度：CalVer（2026.11.3）不判强，按版本号无法解析处理', () => {
  const v = run({ ageDays: 800, latestStableRelease: { tag: '2026.11.3', publishedAt: daysAgo(5) } });
  assert.notEqual(v.maturity.baseline, '强');
  assert.equal(v.maturity.baseline, '中');
  assert.equal(v.maturity.ruleId, 'MAT-02');
  assert.match(v.maturity.limitations.join(''), /无法解析/);
});

test('成熟度：带 v 前缀的 CalVer 与年份边界的版本号同样不判强', () => {
  for (const tag of ['v2026.11.3', '2024.1.0', '1900.1.0', '2100.12.1']) {
    const v = run({ ageDays: 800, latestStableRelease: { tag, publishedAt: daysAgo(5) } });
    assert.notEqual(v.maturity.baseline, '强', `${tag} 不该判强`);
  }
});

test('成熟度：真正的语义版本号仍然能判强（别把好事一起改掉）', () => {
  const v = run({ ageDays: 800, latestStableRelease: { tag: 'v2.3.1', publishedAt: daysAgo(5) } });
  assert.equal(v.maturity.baseline, '强');
  assert.equal(v.maturity.ruleId, 'MAT-01');
});

test('conclude：四维缺两维判证据不足，不给「谨慎可用」', () => {
  const v = {
    activity: { baseline: '无法判定' },
    maturity: { baseline: '无法判定' },
    adoption: { baseline: '弱' },
    maintainability: { baseline: '中' },
  };
  assert.equal(conclude(v).rule, 'SUM-01');
});

test('conclude：四维缺一维仍可给结论（不是只要缺就打回）', () => {
  const v = {
    activity: { baseline: '强' },
    maturity: { baseline: '无法判定' },
    adoption: { baseline: '中' },
    maintainability: { baseline: '中' },
  };
  assert.notEqual(conclude(v).rule, 'SUM-01');
});

test('SUM-06 已删除：effort 恒为「无法判定」，原条件永不成立', () => {
  assert.ok(!RULE_IDS.includes('SUM-06'));
  const v = { activity: { baseline: '中' }, maturity: { baseline: '中' }, adoption: { baseline: '弱' }, maintainability: { baseline: '中' }, effort: { baseline: '弱' } };
  assert.notEqual(conclude(v).rule, 'SUM-06');
});

test('every ruleId emitted by verdicts is in RULE_IDS', () => {
  const samples = [
    {},
    { archived: true },
    { commits30d: undefined },
    { recentAuthors: undefined },
    { licenseSpdx: null, licenseRaw: null },
    { commits30d: 0, idleDays: 100 },
  ];
  for (const s of samples) {
    const v = run(s);
    for (const k of ['activity', 'maturity', 'adoption', 'maintainability', 'effort']) {
      assert.ok(RULE_IDS.includes(v[k].ruleId), `${k} 的 ${v[k].ruleId} 不在 RULE_IDS 里`);
    }
    assert.ok(RULE_IDS.includes(v.overall.rule), `overall 的 ${v.overall.rule} 不在 RULE_IDS 里`);
  }
});
