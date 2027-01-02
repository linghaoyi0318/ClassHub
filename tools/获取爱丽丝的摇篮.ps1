# 获取《爱丽丝的摇篮》（Alice in Cradle）Windows 版压缩包并解压到 aicradle\
# 用法：
#   powershell -ExecutionPolicy Bypass -File tools\获取爱丽丝的摇篮.ps1
#       -> 打开官方下载页，盯着「下载」文件夹，等新的游戏 zip 下载完自动解压
#   powershell -ExecutionPolicy Bypass -File tools\获取爱丽丝的摇篮.ps1 -ZipPath "C:\path\to\xxx.zip"
#       -> 直接解压已经下好的 zip
# 官方页：https://get.aliceincradle.dev/win （浏览器里过一下人机验证就能下）

param([string]$ZipPath = '')

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dest = Join-Path $root 'aicradle'
New-Item -ItemType Directory -Force -Path $dest | Out-Null

function Install-Zip([string]$zip) {
  if (-not (Test-Path -LiteralPath $zip)) { Write-Host "找不到文件：$zip"; return $false }
  Write-Host "解压 $zip -> $dest"
  try {
    Expand-Archive -LiteralPath $zip -DestinationPath $dest -Force
    return $true
  } catch {
    try {
      & tar.exe -xf $zip -C $dest
      return $true
    } catch {
      Write-Host "解压失败：$($_.Exception.Message)"
      return $false
    }
  }
}

if ($ZipPath) {
  if (Install-Zip $ZipPath) { Write-Host '完成，重启 CRDB 即可（无窗口、无托盘，随 CRDB 启停）。' }
  exit
}

$dl = Join-Path $env:USERPROFILE 'Downloads'
$before = @{}
if (Test-Path $dl) {
  Get-ChildItem $dl -Filter *.zip -ErrorAction SilentlyContinue | ForEach-Object { $before[$_.FullName] = $true }
}

Write-Host '正在打开官方下载页…请在浏览器里完成验证并下载 Windows 版压缩包（zip）。'
Start-Process 'https://get.aliceincradle.dev/win'

$deadline = (Get-Date).AddMinutes(15)
while ((Get-Date) -lt $deadline) {
  $new = @()
  if (Test-Path $dl) {
    $new = Get-ChildItem $dl -Filter *.zip -ErrorAction SilentlyContinue | Where-Object { -not $before.ContainsKey($_.FullName) }
  }
  foreach ($f in $new) {
    if ($f.Length -lt 20MB) { continue }  # 还在下
    Start-Sleep -Seconds 3
    $again = Get-Item -LiteralPath $f.FullName -ErrorAction SilentlyContinue
    if (-not $again -or $again.Length -ne $f.Length) { continue }  # 还在写
    Write-Host "发现下载好的压缩包：$($f.Name)"
    if (Install-Zip $f.FullName) { Write-Host '完成，重启 CRDB 即可（无窗口、无托盘，随 CRDB 启停）。'; exit }
  }
  Start-Sleep -Seconds 2
}

Write-Host '没等到下载好的压缩包。下好后执行：'
Write-Host '  powershell -ExecutionPolicy Bypass -File tools\获取爱丽丝的摇篮.ps1 -ZipPath "你的压缩包路径"'
