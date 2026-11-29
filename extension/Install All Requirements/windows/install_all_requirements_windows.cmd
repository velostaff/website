@echo off
setlocal EnableExtensions

for %%I in ("%~dp0..\..") do set "EXT_DIR=%%~fI\"
set "KWV_EXT_DIR=%EXT_DIR%"
set "PS1=%TEMP%\kwv_install_requirements_%RANDOM%%RANDOM%.ps1"

> "%PS1%" (
  echo $ErrorActionPreference = 'Stop'
  echo $ProgressPreference = 'SilentlyContinue'
  echo $ExtensionRoot = [System.IO.Path]::GetFullPath($env:KWV_EXT_DIR^)
  echo function Write-Step([string]$Text^) { Write-Host ""; Write-Host "== $Text" -ForegroundColor Cyan }
  echo function Write-Ok([string]$Text^) { Write-Host "[OK] $Text" -ForegroundColor Green }
  echo function Write-Warn([string]$Text^) { Write-Host "[WARN] $Text" -ForegroundColor Yellow }
  echo function Ensure-Dir([string]$Path^) { if (!(Test-Path -LiteralPath $Path^)^) { New-Item -ItemType Directory -Force -Path $Path ^| Out-Null } }
  echo function Test-Command([string]$Name^) { try { $null = Get-Command $Name -ErrorAction Stop; return $true } catch { return $false } }
  echo function Invoke-WingetInstall([string]$Id, [string]$Name^) {
  echo   if (!(Test-Command 'winget'^)^) { throw "winget is required. Install App Installer from Microsoft Store, then run this file again." }
  echo   Write-Host "Installing/updating $Name..."
  echo   winget install -e --id $Id --accept-package-agreements --accept-source-agreements
  echo   if ($LASTEXITCODE -ne 0^) { Write-Warn "$Name may already be installed or winget could not update it. Continuing..." }
  echo }
  echo function Refresh-Path(^) {
  echo   $machine = [Environment]::GetEnvironmentVariable('Path','Machine'^)
  echo   $user = [Environment]::GetEnvironmentVariable('Path','User'^)
  echo   $env:Path = "$machine;$user"
  echo }
  echo function Download-File([string]$Url, [string]$OutFile^) {
  echo   Ensure-Dir ([System.IO.Path]::GetDirectoryName($OutFile^)^)
  echo   Invoke-WebRequest -Uri $Url -OutFile $OutFile -UseBasicParsing
  echo }
  echo function Resolve-ExtensionRoot([string]$Initial^) {
  echo   $candidates = New-Object System.Collections.Generic.List[string]
  echo   if ($Initial^) { $candidates.Add($Initial^) }
  echo   $pf86 = [Environment]::GetEnvironmentVariable('ProgramFiles(x86^)'^)
  echo   $appData = [Environment]::GetFolderPath('ApplicationData'^)
  echo   $localAppData = [Environment]::GetFolderPath('LocalApplicationData'^)
  echo   $userProfile = [Environment]::GetFolderPath('UserProfile'^)
  echo   foreach ($base in @($pf86, $appData, $localAppData, $userProfile^)^) {
  echo     if (!$base^) { continue }
  echo     $candidates.Add((Join-Path $base 'Common Files\Adobe\CEP\extensions\KESHAVWITHVELO'^)^)
  echo     $candidates.Add((Join-Path $base 'Adobe\CEP\extensions\KESHAVWITHVELO'^)^)
  echo     $candidates.Add((Join-Path $base 'KESHAVWITHVELO'^)^)
  echo     $candidates.Add((Join-Path $base 'Desktop\KESHAVWITHVELO'^)^)
  echo     $candidates.Add((Join-Path $base 'Downloads\KESHAVWITHVELO'^)^)
  echo   }
  echo   foreach ($candidate in ($candidates ^| Select-Object -Unique^)^) {
  echo     if ($candidate -and (Test-Path -LiteralPath (Join-Path $candidate 'package.json'^)^) -and (Test-Path -LiteralPath (Join-Path $candidate 'CSXS'^)^)^) { return [System.IO.Path]::GetFullPath($candidate^) }
  echo   }
  echo   return [System.IO.Path]::GetFullPath($Initial^)
  echo }
  echo function Expand-ZipClean([string]$ZipPath, [string]$Destination^) {
  echo   if (Test-Path -LiteralPath $Destination^) { Remove-Item -LiteralPath $Destination -Recurse -Force }
  echo   Ensure-Dir $Destination
  echo   Expand-Archive -LiteralPath $ZipPath -DestinationPath $Destination -Force
  echo }
  echo function Copy-FirstMatchingFile([string]$Root, [string]$Filter, [string]$Destination^) {
  echo   $match = Get-ChildItem -LiteralPath $Root -Filter $Filter -Recurse -File ^| Select-Object -First 1
  echo   if (!$match^) { throw "Could not find $Filter in $Root" }
  echo   Ensure-Dir ([System.IO.Path]::GetDirectoryName($Destination^)^)
  echo   Copy-Item -LiteralPath $match.FullName -Destination $Destination -Force
  echo }
  echo function Copy-RealesrganModels([string]$ExtractRoot, [string]$Destination^) {
  echo   $models = Get-ChildItem -LiteralPath $ExtractRoot -Directory -Recurse ^| Where-Object { $_.Name -eq 'models' } ^| Select-Object -First 1
  echo   if (!$models^) { throw "Real-ESRGAN models folder was not found in extracted package." }
  echo   Ensure-Dir $Destination
  echo   Copy-Item -Path (Join-Path $models.FullName '*'^) -Destination $Destination -Recurse -Force
  echo }
  echo function Get-Python311(^) {
  echo   try { $v = ^& py -3.11 --version 2^>^&1; if ($LASTEXITCODE -eq 0^) { return @('py','-3.11'^) } } catch {}
  echo   if (Test-Command 'python'^) { try { $out = ^& python -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')" 2^>^&1; if ([string]$out -eq '3.11'^) { return @('python'^) } } catch {} }
  echo   Invoke-WingetInstall 'Python.Python.3.11' 'Python 3.11'
  echo   Refresh-Path
  echo   return @('py','-3.11'^)
  echo }
  echo function Invoke-Python([string[]]$PythonCmd, [string[]]$Args^) {
  echo   $exe = $PythonCmd[0]
  echo   $prefix = @(^)
  echo   if ($PythonCmd.Length -gt 1^) { $prefix = $PythonCmd[1..($PythonCmd.Length - 1^)] }
  echo   ^& $exe @prefix @Args
  echo   if ($LASTEXITCODE -ne 0^) { throw "Python command failed." }
  echo }
  echo $ExtensionRoot = Resolve-ExtensionRoot $ExtensionRoot
  echo Write-Host "Keshav Velo Windows requirements installer" -ForegroundColor White
  echo Write-Host "Extension: $ExtensionRoot"
  echo if (!(Test-Path -LiteralPath (Join-Path $ExtensionRoot 'package.json'^)^)^) { throw "KESHAVWITHVELO extension folder was not found. Put this installer inside KESHAVWITHVELO\Install All Requirements\windows, or install the extension to Adobe CEP extensions first." }
  echo Set-Location -LiteralPath $ExtensionRoot
  echo Write-Step "Installing system tools"
  echo if (!(Test-Command 'node'^)^) { Invoke-WingetInstall 'OpenJS.NodeJS.LTS' 'Node.js LTS' }
  echo if (!(Test-Command 'npm'^)^) { Invoke-WingetInstall 'OpenJS.NodeJS.LTS' 'npm' }
  echo if (!(Test-Command 'ffmpeg'^)^) { Invoke-WingetInstall 'Gyan.FFmpeg' 'FFmpeg' }
  echo Refresh-Path
  echo $PythonCmd = Get-Python311
  echo Write-Step "Installing extension npm packages"
  echo npm config set ignore-scripts false
  echo if (Test-Path -LiteralPath (Join-Path $ExtensionRoot 'package-lock.json'^)^) { npm.cmd ci --include=optional --foreground-scripts } else { npm.cmd install --include=optional --foreground-scripts }
  echo if ($LASTEXITCODE -ne 0^) { throw "npm dependency install failed." }
  echo npm.cmd install --no-save --include=optional --foreground-scripts --os=win32 --cpu=x64 sharp@0.32.6 onnxruntime-node@1.17.3 esbuild@0.28.1 protobufjs@7.6.5 adm-zip@0.6.0 @imgly/background-removal@1.7.0 @imgly/background-removal-node@1.4.5 onnxruntime-web@1.21.0
  echo if ($LASTEXITCODE -ne 0^) { throw "npm package install failed." }
  echo npm.cmd approve-scripts sharp
  echo npm.cmd approve-scripts onnxruntime-node
  echo npm.cmd approve-scripts esbuild
  echo npm.cmd approve-scripts protobufjs
  echo npm.cmd rebuild sharp onnxruntime-node esbuild protobufjs --foreground-scripts
  echo if ($LASTEXITCODE -ne 0^) { Write-Warn "npm rebuild reported an issue. Continuing because packages may still be usable." }
  echo node -e "require('sharp'); console.log('sharp ok')"
  echo if ($LASTEXITCODE -ne 0^) { throw "sharp load test failed." }
  echo node -e "require('onnxruntime-node'); console.log('onnxruntime-node ok')"
  echo if ($LASTEXITCODE -ne 0^) { throw "onnxruntime-node load test failed." }
  echo node -e "require('esbuild'); require('protobufjs'); require('adm-zip'); require('@imgly/background-removal'); require('@imgly/background-removal-node'); require('onnxruntime-web'); console.log('all node packages ok')"
  echo if ($LASTEXITCODE -ne 0^) { throw "node package verification failed." }
  echo Write-Step "Verifying/downloading yt-dlp"
  echo $YtDlpDir = Join-Path $ExtensionRoot 'bin\yt-dlp'
  echo $YtDlpExe = Join-Path $YtDlpDir 'yt-dlp.exe'
  echo if (!(Test-Path -LiteralPath $YtDlpExe^)^) { Download-File 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe' $YtDlpExe }
  echo ^& $YtDlpExe --update-to nightly
  echo if ($LASTEXITCODE -ne 0^) { Write-Warn "yt-dlp nightly update failed. Continuing with installed yt-dlp." }
  echo ^& $YtDlpExe --version ^| Out-Host
  echo Write-Step "Verifying/downloading FFmpeg bundle"
  echo $FfmpegDir = Join-Path $ExtensionRoot 'bin\ffmpeg'
  echo $FfmpegExe = Join-Path $FfmpegDir 'ffmpeg.exe'
  echo $FfprobeExe = Join-Path $FfmpegDir 'ffprobe.exe'
  echo if (!(Test-Path -LiteralPath $FfmpegExe^) -or !(Test-Path -LiteralPath $FfprobeExe^)^) {
  echo   Ensure-Dir $FfmpegDir
  echo   $ffmpegCmd = (Get-Command ffmpeg -ErrorAction SilentlyContinue^)
  echo   $ffprobeCmd = (Get-Command ffprobe -ErrorAction SilentlyContinue^)
  echo   if (!$ffmpegCmd -or !$ffprobeCmd^) { Invoke-WingetInstall 'Gyan.FFmpeg' 'FFmpeg'; Refresh-Path; $ffmpegCmd = Get-Command ffmpeg -ErrorAction SilentlyContinue; $ffprobeCmd = Get-Command ffprobe -ErrorAction SilentlyContinue }
  echo   if ($ffmpegCmd^) { Copy-Item -LiteralPath $ffmpegCmd.Source -Destination $FfmpegExe -Force }
  echo   if ($ffprobeCmd^) { Copy-Item -LiteralPath $ffprobeCmd.Source -Destination $FfprobeExe -Force }
  echo }
  echo if (!(Test-Path -LiteralPath $FfmpegExe^) -or !(Test-Path -LiteralPath $FfprobeExe^)^) { throw "FFmpeg bundle is missing. Install FFmpeg and rerun this installer." }
  echo ^& $FfmpegExe -version ^| Select-Object -First 1 ^| Out-Host
  echo ^& $FfprobeExe -version ^| Select-Object -First 1 ^| Out-Host
  echo Write-Step "Testing YouTube MP3 engine"
  echo ^& $YtDlpExe --simulate --no-playlist --no-warnings --ffmpeg-location $FfmpegExe -f "bestaudio/best" "https://www.youtube.com/watch?v=jNQXAC9IVRw" ^| Out-Host
  echo if ($LASTEXITCODE -ne 0^) { Write-Warn "YouTube MP3 engine smoke test failed. Public YouTube audio may need a newer yt-dlp or network access." } else { Write-Ok "YouTube MP3 engine is ready." }
  echo Write-Step "Verifying/downloading Real-ESRGAN"
  echo $RealDir = Join-Path $ExtensionRoot 'enhancer\realesrgan\windows'
  echo $RealExe = Join-Path $RealDir 'realesrgan-ncnn-vulkan.exe'
  echo $RealModels = Join-Path $RealDir 'models'
  echo if (!(Test-Path -LiteralPath $RealExe^) -or !(Test-Path -LiteralPath (Join-Path $RealModels 'realesrgan-x4plus.param'^)^)^) {
  echo   $tmp = Join-Path $env:TEMP ('kwv-realesrgan-' + [guid]::NewGuid(^).ToString(^)^)
  echo   $zip = Join-Path $tmp 'realesrgan-windows.zip'
  echo   Ensure-Dir $tmp
  echo   Download-File 'https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-windows.zip' $zip
  echo   $extract = Join-Path $tmp 'extract'
  echo   Expand-ZipClean $zip $extract
  echo   Ensure-Dir $RealDir
  echo   Copy-FirstMatchingFile $extract 'realesrgan-ncnn-vulkan.exe' $RealExe
  echo   $dlls = Get-ChildItem -LiteralPath $extract -Filter '*.dll' -Recurse -File
  echo   foreach ($dll in $dlls^) { Copy-Item -LiteralPath $dll.FullName -Destination (Join-Path $RealDir $dll.Name^) -Force }
  echo   Copy-RealesrganModels $extract $RealModels
  echo   Remove-Item -LiteralPath $tmp -Recurse -Force
  echo }
  echo if (!(Test-Path -LiteralPath $RealExe^)^) { throw "Real-ESRGAN executable is missing." }
  echo if (!(Test-Path -LiteralPath (Join-Path $RealModels 'realesrgan-x4plus.param'^)^)^) { throw "Real-ESRGAN models are missing." }
  echo Write-Ok "Real-ESRGAN is installed."
  echo Write-Step "Installing Audio Cleaner / Vocal Remover requirements"
  echo $AudioDir = Join-Path $ExtensionRoot 'bin\audio'
  echo if (Test-Path -LiteralPath (Join-Path $AudioDir 'requirements.txt'^)^) {
  echo   $VenvDir = Join-Path $AudioDir '.venv'
  echo   if (!(Test-Path -LiteralPath (Join-Path $VenvDir 'Scripts\python.exe'^)^)^) { Invoke-Python $PythonCmd @('-m','venv',$VenvDir^) }
  echo   $VenvPython = Join-Path $VenvDir 'Scripts\python.exe'
  echo   ^& $VenvPython -m pip install --upgrade pip
  echo   if ($LASTEXITCODE -ne 0^) { throw "pip upgrade failed." }
  echo   ^& $VenvPython -m pip install -r (Join-Path $AudioDir 'requirements.txt'^)
  echo   if ($LASTEXITCODE -ne 0^) { throw "audio requirements install failed." }
  echo   ^& $VenvPython -m demucs --help ^> $null
  echo   if ($LASTEXITCODE -ne 0^) { Write-Warn "Demucs help check failed, but installation may still work inside the extension." }
  echo } else {
  echo   Write-Warn "bin\audio\requirements.txt was not found; skipping audio Python dependencies."
  echo }
  echo Write-Step "Final verification"
  echo $checks = @(
  echo   @{ Name='Node.js'; Path='node'; Args=@('--version'^) },
  echo   @{ Name='npm'; Path='npm'; Args=@('--version'^) },
  echo   @{ Name='yt-dlp'; Path=$YtDlpExe; Args=@('--version'^) },
  echo   @{ Name='ffmpeg'; Path=$FfmpegExe; Args=@('-version'^) },
  echo   @{ Name='ffprobe'; Path=$FfprobeExe; Args=@('-version'^) },
  echo   @{ Name='Real-ESRGAN'; Path=$RealExe; Args=@('-h'^) }
  echo ^)
  echo foreach ($check in $checks^) {
  echo   try {
  echo     $p = Start-Process -FilePath $check.Path -ArgumentList $check.Args -NoNewWindow -PassThru -Wait -RedirectStandardOutput "$env:TEMP\kwv-check-out.txt" -RedirectStandardError "$env:TEMP\kwv-check-err.txt"
  echo     if ($p.ExitCode -eq 0 -or $check.Name -eq 'Real-ESRGAN'^) { Write-Ok $check.Name } else { $msg = $check.Name + ' exited with code ' + $p.ExitCode; Write-Warn $msg }
  echo   } catch { $msg = $check.Name + ' check failed: ' + $_.Exception.Message; Write-Warn $msg }
  echo }
  echo Write-Host ""
  echo Write-Host "Done. Fully quit After Effects, reopen it, then open Keshav Velo Tools." -ForegroundColor Green
)

echo Keshav Velo Windows requirements installer
echo Extension: %EXT_DIR%
echo.
echo This may ask for Administrator permission if the extension is in Program Files.
echo.

net session >nul 2>&1
if %errorlevel%==0 (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%PS1%"
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath powershell.exe -Verb RunAs -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File ""%PS1%""'"
)

echo.
echo Installer launched. If an elevated PowerShell window opened, finish the setup there.
echo.
pause
