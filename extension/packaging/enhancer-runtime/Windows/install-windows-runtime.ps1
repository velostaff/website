$ErrorActionPreference = "Stop"

$PackageRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$DefaultTarget = "C:\Program Files (x86)\Common Files\Adobe\CEP\extensions\KESHAVWITHVELO"

Write-Host ""
Write-Host "Keshav With Velo Enhancer Runtime - Windows Installer"
Write-Host ""
$Target = Read-Host "Extension folder path [$DefaultTarget]"
if ([string]::IsNullOrWhiteSpace($Target)) {
    $Target = $DefaultTarget
}

if (!(Test-Path -LiteralPath $Target)) {
    throw "Target extension folder was not found: $Target"
}

$Items = @(
    @{ Source = "bin\ffmpeg"; Destination = "bin\ffmpeg" },
    @{ Source = "enhancer\realesrgan\windows"; Destination = "enhancer\realesrgan\windows" }
)

foreach ($Item in $Items) {
    $SourcePath = Join-Path $PackageRoot $Item.Source
    $DestinationPath = Join-Path $Target $Item.Destination
    if (!(Test-Path -LiteralPath $SourcePath)) {
        throw "Missing package item: $SourcePath"
    }
    New-Item -ItemType Directory -Force -Path $DestinationPath | Out-Null
    Copy-Item -LiteralPath (Join-Path $SourcePath "*") -Destination $DestinationPath -Recurse -Force
}

Write-Host ""
Write-Host "Done. Enhancer runtime installed."
Write-Host "Restart After Effects / reload the extension."
Write-Host ""
Read-Host "Press Enter to close"
