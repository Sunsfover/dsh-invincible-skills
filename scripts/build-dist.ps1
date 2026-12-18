# 生成可分发的归档文件。用法：
#   pwsh -File scripts/build-dist.ps1
#
# 产物（写入 dist/）：
#   dsh-invincible-skills-<ver>.tgz           npm tarball，等同 npm pack 的结果
#   dsh-invincible-skills-<ver>.zip           完整包，解压得到同名目录
#   dsh-invincible-skills-<ver>-skills-only.zip  只有 skills/ 内容，可拷进 ~/.dsh/skills
#   SHA256SUMS.txt                            上面三个文件的校验和
#   INSTALL.txt                               离线安装说明
#
# 说明：三个归档的文件集都由 npm pack 的 files 白名单决定，
# 所以不会出现「zip 里有、tgz 里没有」这种不一致。

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem

$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
  $pkg = Get-Content package.json -Raw | ConvertFrom-Json
  $name = $pkg.name
  $ver  = $pkg.version

  $dist = Join-Path $root 'dist'
  if (Test-Path $dist) { Remove-Item $dist -Recurse -Force }
  New-Item -ItemType Directory -Path $dist -Force | Out-Null

  # ---- 1. npm tarball ----
  $env:PATH = 'E:\Agents-Home\node-v24.24.0-win-x64;' + $env:PATH
  npm pack --pack-destination $dist 2>&1 | Out-Null
  $tgzName = "$name-$ver.tgz"
  $tgz = Join-Path $dist $tgzName
  if (-not (Test-Path $tgz)) { throw "npm pack 没有产出 $tgzName" }

  # ---- 2. 解开 tarball 作为 zip 的内容源（保证文件集一致）----
  $stage = Join-Path $env:TEMP "dshpkg-$([guid]::NewGuid().ToString('N'))"
  New-Item -ItemType Directory -Path $stage -Force | Out-Null
  tar -xzf $tgz -C $stage
  $srcDir = Join-Path $stage 'package'
  if (-not (Test-Path $srcDir)) { throw 'tar 解包后没有 package/ 目录' }

  # 统一换行/权限差异：清掉可能被 tar 带进来的只读标记
  Get-ChildItem $srcDir -Recurse -Force | ForEach-Object { $_.Attributes = 'Normal' }

  # ---- 3. 完整包 zip：顶层目录用包名，解压即得干净目录 ----
  $wrap = Join-Path $stage $name
  New-Item -ItemType Directory -Path $wrap -Force | Out-Null
  Get-ChildItem $srcDir -Force | ForEach-Object { Move-Item $_.FullName (Join-Path $wrap $_.Name) }

  $zip = Join-Path $dist "$name-$ver.zip"
  [System.IO.Compression.ZipFile]::CreateFromDirectory($wrap, $zip, 'Optimal', $true)

  # ---- 4. 只要技能：四个技能目录直接放在 zip 顶层，解压即可整体拷走 ----
  $skillsZip = Join-Path $dist "$name-$ver-skills-only.zip"
  $skillsSrc = Join-Path $wrap 'skills'
  $flat = Join-Path $stage 'flat'
  New-Item -ItemType Directory -Path $flat -Force | Out-Null
  Get-ChildItem $skillsSrc -Directory | ForEach-Object {
    Move-Item $_.FullName (Join-Path $flat $_.Name)
  }
  [System.IO.Compression.ZipFile]::CreateFromDirectory($flat, $skillsZip, 'Optimal', $false)

  # ---- 5. 校验和 ----
  $sums = Get-ChildItem $dist -Filter '*' |
    Where-Object { $_.Extension -in '.tgz', '.zip' } |
    Sort-Object Name |
    ForEach-Object {
      $h = (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower()
      "$h  $($_.Name)"
    }
  Set-Content -Path (Join-Path $dist 'SHA256SUMS.txt') -Value $sums -Encoding utf8NoBOM

  # ---- 6. 安装说明 ----
  $install = @"
$name $ver — 离线安装说明
==================================================

三种方式，任选一种。

【A】用 tgz（等同 npm 包）
    dsh plugin install ./$tgzName

【B】用 zip（解压后是一个同名目录）
    解压 $name-$ver.zip
    dsh plugin install ./$name-$ver

【C】不装插件，只用技能（最省事）
    解压 $name-$ver-skills-only.zip，把里面的 4 个目录
    整体拷到下面任一处，官方 skill-filesystem 会自动发现：

        ~/.dsh/skills/          用户级，所有项目生效
        <项目>/.dsh/skills/     项目级，优先于用户级

装好后验证：新开会话说「你会什么」，应命中 capability-matrix。

从 1.0.x 升级：先 dsh plugin remove $name 再按上面装 2.0.0，
否则旧 patch 仍会把 customSkillDirs 指向老路径。

校验文件完整性：
    # Windows
    Get-FileHash .\$tgzName -Algorithm SHA256
    # macOS / Linux
    sha256sum -c SHA256SUMS.txt
"@
  Set-Content -Path (Join-Path $dist 'INSTALL.txt') -Value $install -Encoding utf8NoBOM

  Remove-Item $stage -Recurse -Force

  Write-Output '--- dist ---'
  Get-ChildItem $dist | ForEach-Object { '{0,10}  {1}' -f $_.Length, $_.Name }
}
finally {
  Pop-Location
}
