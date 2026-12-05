#!/usr/bin/env node
/**
 * dossier probe — deterministic data collection for project analysis.
 * Zero dependencies. Node 18+ (global fetch).
 *
 * Usage:
 *   node probe.mjs search "<query>" [--limit 10]
 *   node probe.mjs deep --github owner/repo [--npm pkg] [--pypi pkg]
 *
 * Env:
 *   GITHUB_TOKEN   optional, raises rate limit from 60/h to 5000/h
 *
 * Output: one JSON document on stdout. Never throws on network failure;
 * failures are reported in .errors[] so the caller can degrade instead of guessing.
 *
 * Design rule: every field the report is allowed to cite must exist here.
 * If a number is not in this output, the report says 「未获取」 — it never estimates.
 */

import { derive, verdicts } from './rubric.mjs';
import { pathToFileURL } from 'node:url';

const VERSION = '1.6.0';
const UA = `dossier-probe/${VERSION}`;
const TIMEOUT_MS = 20000;

const errors = [];
let rateLimit = null;

function note(scope, message) {
  errors.push({ scope, message });
}

async function http(url, headers = {}) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json', ...headers },
      signal: ac.signal,
    });
    const text = await res.text();
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    return { ok: res.ok, status: res.status, headers: res.headers, body, raw: text.slice(0, 400) };
  } catch (err) {
    return { ok: false, status: 0, headers: null, body: null, raw: String(err && err.message ? err.message : err) };
  } finally {
    clearTimeout(timer);
  }
}

function ghHeaders() {
  const h = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (process.env.GITHUB_TOKEN) h.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return h;
}

function trackRate(res, scope) {
  if (!res.headers) return;
  const remaining = res.headers.get('x-ratelimit-remaining');
  const limit = res.headers.get('x-ratelimit-limit');
  const reset = res.headers.get('x-ratelimit-reset');
  if (remaining !== null) {
    rateLimit = { remaining: Number(remaining), limit: Number(limit), resetAt: reset ? new Date(Number(reset) * 1000).toISOString() : null, scope };
  }
}

// scopes 要能说清「缺的是哪一块」。按接口分，不按服务商分：
// 之前所有 GitHub 失败都记成 'github'，模型只知道「GitHub 那块缺了」，
// 但 SKILL.md 要求它写出具体缺哪块，于是只能去读 errors[] 的文本猜。
function blockScope(path) {
  if (/^\/search\//.test(path)) return 'search';
  if (/\/commits(\?|$)/.test(path)) return 'commits';
  if (/\/releases(\?|$)/.test(path)) return 'releases';
  if (/\/tags(\?|$)/.test(path)) return 'tags';
  if (/\/issues(\?|$)/.test(path)) return 'issues';
  if (/\/readme(\?|$)/.test(path)) return 'readme';
  if (/\/contents\//.test(path)) return 'contents';
  return 'repo';
}

// 记录每个接口的失败状态码：404 和 403 的含义完全不同，
// 但 gh() 对两者都返回 null，调用方分不出来。
const ghStatus = new Map();

async function gh(path) {
  const res = await http(`https://api.github.com${path}`, ghHeaders());
  trackRate(res, 'github');
  if (!res.ok) {
    ghStatus.set(path, res.status);
    const hint = res.status === 403 || res.status === 429 ? 'rate limited or forbidden' : res.body && res.body.message ? res.body.message : `HTTP ${res.status}`;
    note(blockScope(path), `${path} -> ${hint}`);
    return null;
  }
  return res.body;
}

function daysSince(iso) {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return Math.floor((Date.now() - t) / 86400000);
}

// 调用方（模型）经常把整条链接塞进 --github。这里统一收拾成 owner/repo，
// 收不成就直接拒绝——宁可报错，也不要拿一个拼错的路径去请求接口。
//
// 两条边界（都是真踩过的）：
//   1. 完整 URL 允许带深链接，剥到前两段：\tree\main、\blob\main\README.md 都要能收。
//   2. 裸 owner/repo 必须刚好两段。`owner/repo/tree/main` 不是链接也不是合法仓库名，直接拒。
// 另外：不做内部空白清洗。`stablyai / orca` 带空格，洗掉就变成"我替你造了一个合法输入"。
export function normalizeRepo(input) {
  const raw = String(input == null ? '' : input).trim();
  if (!raw) return null;
  if (/\s/.test(raw)) return null;

  let parts = null;

  const ssh = raw.match(/^git@github\.com:([^?#]+)$/i);
  if (ssh) {
    parts = ssh[1].replace(/\/+$/, '').replace(/\.git$/i, '').split('/');
    if (parts.length !== 2) return null;
  } else if (/^https?:\/\//i.test(raw) || /^(www\.)?github\.com\//i.test(raw)) {
    let url;
    try {
      url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    } catch {
      return null;
    }
    const host = url.hostname.toLowerCase();
    if (host !== 'github.com' && host !== 'www.github.com') return null;
    parts = url.pathname.split('/').filter(Boolean).slice(0, 2);
  } else {
    parts = raw.replace(/\.git$/i, '').split('/');
    if (parts.length !== 2) return null;
  }

  if (!parts || parts.length !== 2) return null;
  // URL 分支里 .git 是路径的一部分，不会被上面的 replace 碰到
  parts[1] = String(parts[1]).replace(/\.git$/i, '');
  const [owner, repo] = parts;
  const valid = /^[A-Za-z0-9_.-]+$/;
  if (!valid.test(owner) || !valid.test(repo)) return null;
  return `${owner}/${repo}`;
}

function summarizeRepo(repo) {
  const spdx = repo.license ? repo.license.spdx_id : null;
  return {
    fullName: repo.full_name,
    url: repo.html_url,
    description: repo.description,
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    openIssuesCount: repo.open_issues_count,
    openIssuesNote: 'GitHub 的 open_issues_count 同时包含 issue 与 pull request，不等于纯 issue 数',
    language: repo.language,
    // NOASSERTION 表示 GitHub 无法识别许可证，不等于没有许可证
    licenseSpdx: spdx === 'NOASSERTION' ? null : spdx,
    licenseRaw: repo.license ? repo.license.name : null,
    createdAt: repo.created_at,
    pushedAt: repo.pushed_at,
    ageDays: daysSince(repo.created_at),
    idleDays: daysSince(repo.pushed_at),
    archived: repo.archived,
    topics: repo.topics || [],
    homepage: repo.homepage || null,
    defaultBranch: repo.default_branch,
  };
}

// fork 会把真仓库的星数复制一份，归档仓库排进「值得看」是直接误导，
// 所以候选列表先剔掉这两类；撞名的优先级交给 exactNameMatch。
export function pickCandidates(items, query, limit) {
  const list = Array.isArray(items) ? items : [];
  const q = String(query == null ? '' : query).trim().toLowerCase();
  const dropped = {
    forks: list.filter((r) => r.fork).length,
    archived: list.filter((r) => r.archived).length,
  };
  const results = list
    .filter((r) => !r.fork && !r.archived)
    .map((r) => ({
      ...summarizeRepo(r),
      exactNameMatch:
        String(r.name || '').toLowerCase() === q || String(r.full_name || '').toLowerCase() === q,
    }))
    .sort((x, y) => Number(y.exactNameMatch) - Number(x.exactNameMatch) || y.stars - x.stars)
    .slice(0, limit);
  return { results, dropped };
}

async function npmInfo(pkg) {
  const latest = await http(`https://registry.npmjs.org/${encodeURIComponent(pkg)}/latest`);
  const downloads = await http(`https://api.npmjs.org/downloads/point/last-week/${encodeURIComponent(pkg)}`);
  const out = { name: pkg };
  if (latest.ok && latest.body) {
    out.exists = true;
    out.version = latest.body.version;
    out.description = latest.body.description;
    out.license = latest.body.license || null;
    out.dependencyCount = latest.body.dependencies ? Object.keys(latest.body.dependencies).length : 0;
    // bin 存在 = 这个包是可执行命令；没有 bin 的多半是被 import 的库
    out.bin = latest.body.bin ? Object.keys(latest.body.bin) : null;
    out.repository = latest.body.repository ? latest.body.repository.url || latest.body.repository : null;
    out.deprecated = Boolean(latest.body.deprecated);
  } else {
    note('npm', `${pkg}/latest -> HTTP ${latest.status}`);
    out.exists = false;
  }
  if (downloads.ok && downloads.body) {
    out.weeklyDownloads = downloads.body.downloads;
    out.downloadRange = downloads.body.start ? `${downloads.body.start}..${downloads.body.end}` : null;
  } else {
    note('npm-downloads', `${pkg} -> HTTP ${downloads.status}`);
  }
  return out;
}

async function pypiInfo(pkg) {
  const res = await http(`https://pypi.org/pypi/${encodeURIComponent(pkg)}/json`);
  if (!res.ok || !res.body || !res.body.info) {
    note('pypi', `${pkg} -> HTTP ${res.status}`);
    return { name: pkg, exists: false };
  }
  const info = res.body.info;
  const releases = res.body.releases || {};
  const versions = Object.keys(releases);
  let firstUpload = null;
  let lastUpload = null;
  for (const v of versions) {
    for (const file of releases[v] || []) {
      if (!file.upload_time_iso_8601) continue;
      if (!firstUpload || file.upload_time_iso_8601 < firstUpload) firstUpload = file.upload_time_iso_8601;
      if (!lastUpload || file.upload_time_iso_8601 > lastUpload) lastUpload = file.upload_time_iso_8601;
    }
  }
  return {
    name: pkg,
    exists: true,
    version: info.version,
    description: info.summary,
    license: info.license || null,
    requiresPython: info.requires_python,
    releaseCount: versions.length,
    firstReleaseAt: firstUpload,
    lastReleaseAt: lastUpload,
    url: info.project_url || `https://pypi.org/project/${pkg}/`,
    // PyPI 的 JSON API 不提供下载量：老的 info.downloads 字段已废弃、恒为 -1，
    // 真正的下载统计在 BigQuery 里。这里显式写 not_available，
    // 免得下游把"取不到"填成 0 —— 0 是事实，取不到是另一回事。
    weeklyDownloads: { status: 'not_available', value: null },
  };
}

async function deepGithub(fullName) {
  const repoPath = `/repos/${fullName}`;
  const repo = await gh(repoPath);
  if (!repo) {
    const st = ghStatus.get(repoPath);
    // 403/429/网络失败不是「不存在」。把限流说成「仓库访问不到」，
    // 是拿基础设施故障冒充事实，比直接报错更糟。
    if (st !== 404) {
      return {
        fullName,
        publiclyAccessible: null,
        existence: 'unknown',
        status: 'unavailable',
        httpStatus: st || 0,
        note: '仓库元数据接口失败（限流或网络），这次没有取到任何仓库数据；不要据此判断仓库是否存在',
      };
    }
    // 404 不等于"不存在"：GitHub 对未授权的私有仓库同样返回 404，
    // 故意不区分，避免泄漏私有仓库是否存在。所以这里只能说"没能公开访问到"。
    return {
      fullName,
      publiclyAccessible: false,
      existence: 'unknown',
      status: 'not_found_or_inaccessible',
      note: '未鉴权的公开接口无法区分「不存在」与「私有/无权限」，不要据此断言仓库不存在',
    };
  }

  const out = summarizeRepo(repo);

  // 仓库根目录顶层条目：判定「交付形态」的硬证据——是不是 Skill、是不是纯文档、有没有可执行产物。
  // 只取顶层，不递归：递归会让请求变贵，而类型判断看顶层就够了。
  const root = await gh(`/repos/${fullName}/contents/`);
  if (Array.isArray(root)) {
    out.repoRoot = root.map((e) => ({ name: e.name, type: e.type === 'dir' ? 'dir' : 'file', size: e.size || 0 }));
    out.repoRootNote = '仓库根目录顶层条目，用于判定交付形态；不是全部文件';
  }

  // README 只取标题结构，不取正文：正文由调用方按需单独取，避免把整篇塞进上下文。
  const readme = await gh(`/repos/${fullName}/readme`);
  if (readme && typeof readme.content === 'string') {
    const text = Buffer.from(readme.content, 'base64').toString('utf8');
    out.readmeChars = text.length;
    out.readmeHeadings = text
      .split('\n')
      .map((l) => l.match(/^(#{1,4})\s+(.+)$/))
      .filter(Boolean)
      .map((m) => ({ level: m[1].length, text: m[2].trim() }))
      .slice(0, 60);
    out.readmeHeadingsNote = 'README 的标题结构，用来决定正文该抄哪一节；正文需另外取';
  }

  const commits = await gh(`/repos/${fullName}/commits?per_page=100`);
  if (Array.isArray(commits)) {
    const dates = commits.map((c) => c.commit && c.commit.author && c.commit.author.date).filter(Boolean);
    const d30 = Date.now() - 30 * 86400000;
    const d90 = Date.now() - 90 * 86400000;
    out.commitSample = dates.length;
    out.lastCommitAt = dates[0] || null;
    // 档案要能追溯：报告里写不出「对应哪一版代码」，三个月后这份档案就失去意义。
    // commits 本来就取了，只是以前没暴露。
    out.headSha = commits[0] && commits[0].sha ? commits[0].sha : null;
    out.headShaShort = out.headSha ? out.headSha.slice(0, 7) : null;
    out.headShaNote = '采样时默认分支的最新提交，用于把报告钉到具体一版代码';
    out.commits30d = dates.filter((d) => Date.parse(d) >= d30).length;
    out.commits90d = dates.filter((d) => Date.parse(d) >= d90).length;

    const counts = new Map();
    for (const c of commits) {
      const author =
        (c.author && c.author.login) ||
        (c.commit && c.commit.author && c.commit.author.name) ||
        'unknown';
      counts.set(author, (counts.get(author) || 0) + 1);
    }
    out.recentAuthors = counts.size;
    out.authorDistribution = [...counts.entries()]
      .map(([name, n]) => ({ name, commits: n }))
      .sort((a, b) => b.commits - a.commits)
      .slice(0, 5);
    out.authorScopeNote = `基于最近 ${commits.length} 条提交的作者分布，不是全部贡献者`;
  }

  // 多产物仓库（桌面/移动/CLI 分开发版）里，最新的一条 release 常常是预发布或某个子产物。
  // 因此分开记：latestStableRelease 只认非 draft、非 prerelease 的第一条。
  const releases = await gh(`/repos/${fullName}/releases?per_page=30`);
  if (Array.isArray(releases)) {
    const pick = (r) => ({
      tag: r.tag_name,
      publishedAt: r.published_at,
      name: r.name,
      prerelease: !!r.prerelease,
      draft: !!r.draft,
      // 资产名是判定「交付形态」最硬的证据之一：.exe/.dmg 说明是桌面软件，只有 tar.gz 多半是源码包
      assets: (r.assets || []).map((a) => a.name).slice(0, 12),
    });
    const stable = releases.filter((r) => !r.draft && !r.prerelease);
    out.latestStableRelease = stable.length ? pick(stable[0]) : null;
    out.latestReleaseRecord = releases.length ? pick(releases[0]) : null;
    out.latestRelease = out.latestStableRelease; // 兼容旧字段：只指正式版
    // 发布节奏要算间隔，只留正式版的时间戳；预发布会把间隔算歪
    out.releaseDates = stable.map((r) => r.published_at).filter(Boolean).slice(0, 30);
    const pre = releases.find((r) => r.prerelease);
    if (pre) out.latestPrerelease = pick(pre);
    if (releases.length && (out.latestReleaseRecord || {}).tag !== (out.latestStableRelease || {}).tag) {
      out.releaseNote = '最新发布事件与最新正式版不同，两者已分开记录';
    }
    // 没有 release 时才查 tag：避免把「打了 tag 但没发 release」误判成「从未发布」
    if (!releases.length) {
      const tags = await gh(`/repos/${fullName}/tags?per_page=1`);
      out.hasAnyTag = Array.isArray(tags) && tags.length > 0;
    }
  }

  // per_page=100 不是 30：/issues 返回的列表里混着 pull request，
  // 30 条里若大半是 PR，过滤完可能只剩一两条，「最近 30 天新 issue 数」会被严重低估。
  const issues = await gh(`/repos/${fullName}/issues?state=open&sort=created&direction=desc&per_page=100`);
  if (Array.isArray(issues)) {
    const realIssues = issues.filter((i) => !i.pull_request);
    out.issueSampleSize = realIssues.length;
    out.issueCommentCoverage = realIssues.length
      ? Number((realIssues.filter((i) => i.comments > 0).length / realIssues.length).toFixed(2))
      : null;
    out.recentOpenIssues = realIssues.slice(0, 8).map((i) => ({
      number: i.number,
      title: i.title,
      url: i.html_url,
      body: (i.body || '').replace(/\s+/g, ' ').slice(0, 600),
      createdAt: i.created_at,
      comments: i.comments,
      labels: (i.labels || []).map((l) => (typeof l === 'string' ? l : l.name)),
    }));
    // 必须在切片之前数：recentOpenIssues 只保留最新 8 条，拿它来数 30 天，
    // 会把「30 条全新 issue」的仓库报成 8。
    const d30 = Date.now() - 30 * 86400000;
    // 名字里的 open 和 Last30d 各有两种读法，所以写死口径：创建时间在最近 30 天、且当前仍 open 的 issue 数。
    out.issuesCreatedLast30d = realIssues.filter((i) => Date.parse(i.created_at) >= d30).length;
    out.issuesCreatedLast30dNote = '口径=创建于最近 30 天且当前 open；不等于"最近有人讨论的 issue 数"';
    out.issueCreatedAt = realIssues.map((i) => i.created_at);
    out.issueSampleNote = `最新 ${out.issueSampleSize} 条 open issue（按创建时间倒序），不是全部 issue`;
  }

  return out;
}

async function main() {
  const argv = process.argv.slice(2);
  const mode = argv[0];
  const flags = {};
  const positional = [];
  for (let i = 1; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      flags[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
    } else {
      positional.push(argv[i]);
    }
  }

  // observedAt 是这次采集的"现在"。derive() 只用它当时间基准，
  // 不再读系统时钟——否则同一份 facts 隔一天跑出来的派生值不一样。
  const observedAt = new Date().toISOString();
  const result = { tool: 'dossier-probe', version: VERSION, mode, generatedAt: observedAt };

  if (mode === 'search') {
    const query = positional.join(' ').trim();
    if (!query) {
      console.error('usage: probe.mjs search "<query>"');
      process.exit(2);
    }
    result.query = query;
    const limit = Number(flags.limit) || 10;
    // 多取几页，给下面的过滤留余量：fork 与 archived 会被剔掉。
    const perPage = Math.min(100, Math.max(limit * 3, 30));
    const data = await gh(`/search/repositories?q=${encodeURIComponent(query)}+in:name&sort=stars&order=desc&per_page=${perPage}`);
    const items = data && Array.isArray(data.items) ? data.items : [];
    const { results, dropped } = pickCandidates(items, query, limit);
    result.results = results;
    result.droppedFromResults = dropped;
    if (data && typeof data.total_count === 'number') result.totalCount = data.total_count;
    result.totalCountNote = 'total_count 是全站匹配该查询的仓库总数，不是这里返回的条数';
  } else if (mode === 'deep') {
    result.facts = {};
    if (flags.github) {
      const repoId = normalizeRepo(flags.github);
      if (!repoId) {
        console.error(
          `Invalid GitHub repository identifier.\n\nReceived: ${flags.github}\nExpected:\n  owner/repo\n  https://github.com/owner/repo`
        );
        process.exit(2);
      }
      result.facts.github = await deepGithub(repoId);
    }
    if (flags.npm) result.facts.npm = await npmInfo(String(flags.npm));
    if (flags.pypi) result.facts.pypi = await pypiInfo(String(flags.pypi));
    if (!flags.github && !flags.npm && !flags.pypi) {
      console.error('usage: probe.mjs deep --github owner/repo [--npm pkg] [--pypi pkg]');
      process.exit(2);
    }
  } else {
    console.error('usage: probe.mjs <search|deep> ...');
    process.exit(2);
  }

  result.observedAt = observedAt;
  result.rateLimit = rateLimit;
  result.errors = errors;
  result.scopes = [...new Set(errors.map((e) => e.scope))];

  // 退出码只回答"程序跑没跑起来"，不回答"数据全不全"。
  // 之前用 exit 3 表示"有输出但不完整"，模型会把它读成失败并重试——
  // 完整性改用 status 字段表达，业务状态和进程状态分开。
  if (mode === 'deep') {
    const facts = result.facts || {};
    if (facts.github && facts.github.status === 'not_found_or_inaccessible') {
      result.status = 'not_found_or_inaccessible';
    } else if (facts.github && facts.github.status === 'unavailable') {
      // 一个字段都没取到，和「取到一部分」不是一回事，别混成 partial
      result.status = 'unavailable';
    } else if (errors.length) {
      result.status = 'partial';
    } else {
      result.status = 'complete';
    }
    result.derived = derive(facts, observedAt);
    result.verdicts = verdicts(facts, result.derived);
  } else {
    result.status = errors.length ? 'partial' : 'complete';
  }

  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  process.exitCode = 0;
}

// 被 import（跑测试）时不要执行 main，只有直接 `node probe.mjs` 才跑
const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  main().catch((err) => {
    process.stdout.write(JSON.stringify({ tool: 'dossier-probe', version: VERSION, fatal: String(err && err.message ? err.message : err), errors }, null, 2) + '\n');
    process.exit(1);
  });
}
