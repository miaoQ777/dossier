import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRepo, pickCandidates } from './probe.mjs';

// ---------------------------------------------------------------------------
// normalizeRepo —— 模型经常把整条链接塞进 --github，这里是第一道防线。
// 收不下就返回 null，宁可报错也不要拿拼错的路径去请求接口。
// ---------------------------------------------------------------------------

test('裸 owner/repo 原样通过', () => {
  assert.equal(normalizeRepo('octocat/Hello-World'), 'octocat/Hello-World');
  assert.equal(normalizeRepo('a/b'), 'a/b');
});

test('剥掉结尾的 .git 和斜杠', () => {
  assert.equal(normalizeRepo('octocat/Hello-World.git'), 'octocat/Hello-World');
  assert.equal(normalizeRepo('https://github.com/octocat/Hello-World.git'), 'octocat/Hello-World');
  assert.equal(normalizeRepo('https://github.com/octocat/Hello-World/'), 'octocat/Hello-World');
});

test('完整链接与 http/www 变体', () => {
  assert.equal(normalizeRepo('https://github.com/a/b'), 'a/b');
  assert.equal(normalizeRepo('http://github.com/a/b'), 'a/b');
  assert.equal(normalizeRepo('www.github.com/a/b'), 'a/b');
  assert.equal(normalizeRepo('github.com/a/b'), 'a/b');
});

test('深链接剥到前两段', () => {
  assert.equal(normalizeRepo('https://github.com/a/b/tree/main'), 'a/b');
  assert.equal(normalizeRepo('https://github.com/a/b/blob/main/README.md'), 'a/b');
  assert.equal(normalizeRepo('https://github.com/a/b/issues/12'), 'a/b');
});

test('SSH 远程地址', () => {
  assert.equal(normalizeRepo('git@github.com:a/b.git'), 'a/b');
  assert.equal(normalizeRepo('git@github.com:a/b'), 'a/b');
});

test('内部空格一律拒绝，不允许替用户清洗；首尾空格只做 trim', () => {
  // 洗掉中间的空格等于「我替你造了一个合法输入」，会把错误的仓库名变成合法请求。
  // 但首尾空格是粘贴带来的噪声，trim 掉是合理的。
  assert.equal(normalizeRepo('stablyai / orca'), null);
  assert.equal(normalizeRepo('a / b'), null);
  assert.equal(normalizeRepo('a/b c'), null);
  assert.equal(normalizeRepo(' a/b'), 'a/b');
  assert.equal(normalizeRepo('a/b '), 'a/b');
});

test('裸路径超过两段就拒绝', () => {
  assert.equal(normalizeRepo('a/b/tree/main'), null);
  assert.equal(normalizeRepo('a/b/c'), null);
});

test('非 GitHub 主机拒绝', () => {
  assert.equal(normalizeRepo('https://gitlab.com/a/b'), null);
  assert.equal(normalizeRepo('https://gist.github.com/a/b'), null);
  assert.equal(normalizeRepo('https://api.github.com/repos/a/b'), null);
});

test('空值与非字符串', () => {
  assert.equal(normalizeRepo(''), null);
  assert.equal(normalizeRepo('   '), null);
  assert.equal(normalizeRepo(null), null);
  assert.equal(normalizeRepo(undefined), null);
});

test('单段路径拒绝', () => {
  assert.equal(normalizeRepo('justaname'), null);
  assert.equal(normalizeRepo('https://github.com/onlyone'), null);
});

// ---------------------------------------------------------------------------
// pickCandidates —— 候选列表是消歧的唯一入口，漏掉 fork 会直接把用户引到赝品。
// ---------------------------------------------------------------------------

function repo(over) {
  return {
    name: 'name',
    full_name: 'owner/name',
    html_url: 'https://github.com/owner/name',
    description: null,
    stargazers_count: 0,
    forks_count: 0,
    open_issues_count: 0,
    language: 'TypeScript',
    license: null,
    created_at: '2025-01-01T00:00:00Z',
    pushed_at: '2025-06-01T00:00:00Z',
    archived: false,
    fork: false,
    topics: [],
    homepage: null,
    default_branch: 'main',
    ...over,
  };
}

test('fork 与归档被剔除，并留下计数', () => {
  const items = [
    repo({ full_name: 'real/one', name: 'one', stargazers_count: 100 }),
    repo({ full_name: 'copy/one', name: 'one', fork: true, stargazers_count: 999 }),
    repo({ full_name: 'dead/two', name: 'two', archived: true, stargazers_count: 500 }),
  ];
  const { results, dropped } = pickCandidates(items, 'one', 10);
  assert.equal(results.length, 1);
  assert.equal(results[0].fullName, 'real/one');
  assert.deepEqual(dropped, { forks: 1, archived: 1 });
});

test('同名精确匹配排在高星前缀匹配前面', () => {
  const items = [
    repo({ full_name: 'big/orca-extra', name: 'orca-extra', stargazers_count: 99999 }),
    repo({ full_name: 'small/orca', name: 'orca', stargazers_count: 10 }),
  ];
  const { results } = pickCandidates(items, 'orca', 10);
  assert.equal(results[0].fullName, 'small/orca');
  assert.equal(results[0].exactNameMatch, true);
  assert.equal(results[1].exactNameMatch, false);
});

test('精确匹配不区分大小写', () => {
  const items = [repo({ full_name: 'x/Orca', name: 'Orca', stargazers_count: 1 })];
  const { results } = pickCandidates(items, 'orca', 10);
  assert.equal(results[0].exactNameMatch, true);
});

test('同档位内按星数降序', () => {
  const items = [
    repo({ full_name: 'a/x-one', name: 'x-one', stargazers_count: 1 }),
    repo({ full_name: 'b/x-two', name: 'x-two', stargazers_count: 50 }),
  ];
  const { results } = pickCandidates(items, 'x', 10);
  assert.deepEqual(results.map((r) => r.stars), [50, 1]);
});

test('limit 截断发生在排序之后', () => {
  const items = [
    repo({ full_name: 'a/x1', name: 'x1', stargazers_count: 1 }),
    repo({ full_name: 'b/x2', name: 'x2', stargazers_count: 2 }),
    repo({ full_name: 'c/x3', name: 'x3', stargazers_count: 3 }),
  ];
  const { results } = pickCandidates(items, 'x', 2);
  assert.deepEqual(results.map((r) => r.stars), [3, 2]);
});

test('空输入与非法输入不炸', () => {
  assert.deepEqual(pickCandidates([], 'orca', 10), { results: [], dropped: { forks: 0, archived: 0 } });
  assert.deepEqual(pickCandidates(null, 'orca', 10).results, []);
  assert.deepEqual(pickCandidates(undefined, 'orca', 10).results, []);
});
