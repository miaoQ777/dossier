# 把 dossier 从本仓库部署到 DSH 的技能目录。
#
# 用法：powershell -ExecutionPolicy Bypass -File .\deploy.ps1
#
# 只做一件事：把运行期需要的文件复制过去，然后逐文件比对哈希。
# 不碰 ~/.dsh 里的其他任何东西（不动 cordis.patch.yml、不动别的 skill）。

$ErrorActionPreference = 'Stop'

$src = $PSScriptRoot
$dst = Join-Path $env:USERPROFILE '.dsh\skills\dossier'

if ((Resolve-Path $src).Path -eq $dst) {
  throw "源目录和目标目录相同：$src"
}

$files = @(
  'SKILL.md',
  'references\report-format.md',
  'references\scoring.md',
  'scripts\probe.mjs',
  'scripts\rubric.mjs',
  'scripts\rubric.test.mjs',
  'scripts\probe.test.mjs'
)

Write-Host "source: $src"
Write-Host "target: $dst"

foreach ($f in $files) {
  $from = Join-Path $src $f
  $to = Join-Path $dst $f
  if (-not (Test-Path $from)) { throw "缺少源文件：$f" }
  $dir = Split-Path $to -Parent
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  Copy-Item $from $to -Force
}

$bad = 0
foreach ($f in $files) {
  $a = (Get-FileHash (Join-Path $src $f)).Hash
  $b = (Get-FileHash (Join-Path $dst $f)).Hash
  if ($a -ne $b) { Write-Host "DIFF  $f"; $bad++ } else { Write-Host "ok    $f" }
}

if ($bad -gt 0) {
  Write-Host "部署后仍有 $bad 个文件不一致"
  exit 1
}
Write-Host "部署完成：$($files.Count) 个文件已同步。新开会话即生效，不需要重启。"
