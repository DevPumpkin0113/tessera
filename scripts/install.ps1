<#
.SYNOPSIS
이 폴더의 소스로 tessera를 빌드하고, 설치된 앱 위에 다시 설치한다.

.DESCRIPTION
터미널(`npm run install-app`)이나 앱의 설정 > 앱 정보 > 업데이트에서 실행한다.
커밋하지 않은 변경도 그대로 빌드된다. 설치된 tessera가 켜져 있으면 빌드를 마친 뒤 창 닫기를
요청한다. 저장하지 않은 그림이 있으면 앱이 저장 여부를 묻고, 앱이 닫혀야 설치를 이어 간다.

.PARAMETER FromApp
앱이 띄운 창에서 실행될 때 쓴다. 실패하면 창을 닫기 전에 기다리고, 성공하면 잠시 뒤 닫힌다.

.PARAMETER NoLaunch
설치 후 앱을 실행하지 않는다.

.PARAMETER ResultFile
끝난 결과(성공 여부, 메시지, 커밋, 시각)를 JSON으로 남길 파일. 앱이 설정 화면에 보여 준다.
#>
param(
    [switch]$FromApp,
    [switch]$NoLaunch,
    [string]$ResultFile
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$appName = 'tessera'
$exeName = 'tessera.exe'
$bundleDir = Join-Path $root 'src-tauri\target\release\bundle\nsis'
$uninstallKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\$appName"

function Write-Result([bool]$ok, [string]$message) {
    if (-not $ResultFile) { return }
    $commit = if ($env:TESSERA_BUILD_COMMIT) { $env:TESSERA_BUILD_COMMIT } else { '' }
    $result = [ordered]@{ ok = $ok; message = $message; commit = $commit; finishedAt = [DateTimeOffset]::Now.ToUnixTimeMilliseconds() }
    try { [IO.File]::WriteAllText($ResultFile, ($result | ConvertTo-Json -Compress), (New-Object Text.UTF8Encoding $false)) }
    catch { Write-Host "결과 파일을 쓰지 못했어요: $_" -ForegroundColor Yellow }
}

function Stop-WithError([string]$message) {
    Write-Host ''
    Write-Host $message -ForegroundColor Red
    Write-Result $false $message
    if ($FromApp) { Read-Host 'Enter를 누르면 창이 닫혀요' | Out-Null }
    exit 1
}

function Get-InstallDir {
    $entry = Get-ItemProperty $uninstallKey -ErrorAction SilentlyContinue
    if ($entry -and $entry.InstallLocation) { return $entry.InstallLocation.Trim('"') }
    return Join-Path $env:LOCALAPPDATA $appName
}

function Get-InstalledApp([string]$exe) {
    @(Get-Process ($exeName -replace '\.exe$', '') -ErrorAction SilentlyContinue |
        Where-Object { $_.Path -and ($_.Path -ieq $exe) })
}

Set-Location $root
Write-Host "tessera 빌드: $root" -ForegroundColor Cyan

# build.rs가 앱에 새길 커밋 정보. 앱은 이 값과 저장소의 HEAD를 비교해 업데이트를 알린다.
try {
    $env:TESSERA_BUILD_COMMIT = (git rev-parse HEAD).Trim()
    $env:TESSERA_BUILD_DIRTY = "$(@(git status --porcelain).Count)"
} catch {
    Stop-WithError "git 정보를 읽지 못했어요: $_"
}
if ($env:TESSERA_BUILD_DIRTY -ne '0') {
    Write-Host "커밋하지 않은 변경 $($env:TESSERA_BUILD_DIRTY)개도 함께 빌드해요." -ForegroundColor Yellow
}

$buildStarted = Get-Date
npm run build:desktop
if ($LASTEXITCODE -ne 0) { Stop-WithError "빌드에 실패했어요 (종료 코드 $LASTEXITCODE). 설치된 앱은 그대로예요." }

$setup = Get-ChildItem $bundleDir -Filter '*-setup.exe' -ErrorAction SilentlyContinue |
    Where-Object { $_.LastWriteTime -ge $buildStarted } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
if (-not $setup) { Stop-WithError "이번 빌드의 설치 파일을 찾지 못했어요: $bundleDir" }

$installedExe = Join-Path (Get-InstallDir) $exeName

# 설치 프로그램이 exe를 덮어쓸 수 있게 설치된 앱만 닫는다(개발용 앱은 그대로 둔다).
# 강제로 끝내지 않고 닫기를 요청해, 저장하지 않은 그림이 있으면 앱이 저장 여부를 묻게 한다.
$running = Get-InstalledApp $installedExe
if ($running.Count -gt 0) {
    Write-Host 'tessera에 닫기를 요청했어요. 저장 확인 창이 뜨면 답해 주세요.' -ForegroundColor Yellow
    foreach ($process in $running) { [void]$process.CloseMainWindow() }
    $asked = Get-Date
    $reminded = $false
    while ((Get-InstalledApp $installedExe).Count -gt 0) {
        if (-not $reminded -and ((Get-Date) - $asked).TotalSeconds -gt 10) {
            Write-Host 'tessera 창을 닫으면 설치를 이어 가요. 그만두려면 이 창을 닫으세요.'
            $reminded = $true
        }
        Start-Sleep -Milliseconds 500
    }
}

Write-Host "설치: $($setup.Name)"
$installer = Start-Process -FilePath $setup.FullName -ArgumentList '/S' -Wait -PassThru
if ($installer.ExitCode -ne 0) { Stop-WithError "설치에 실패했어요 (종료 코드 $($installer.ExitCode))." }

if (-not $NoLaunch) {
    $installedExe = Join-Path (Get-InstallDir) $exeName
    if (Test-Path $installedExe) { Start-Process -FilePath $installedExe }
    else { Write-Host "설치된 앱을 찾지 못해 실행하지 않았어요: $installedExe" -ForegroundColor Yellow }
}

$done = "설치를 마쳤어요 (커밋 $($env:TESSERA_BUILD_COMMIT.Substring(0, 7)))."
Write-Result $true $done
Write-Host ''
Write-Host $done -ForegroundColor Green
if ($FromApp) { Start-Sleep -Seconds 3 }
