# Capture only the window of our dedicated AE instance.
$ErrorActionPreference='Stop'
$folder=Join-Path $env:TEMP 'kwv-store-test'
$app='C:\Program Files\Adobe\Adobe After Effects 2020\Support Files\AfterFX.com'
$source=Join-Path $PSScriptRoot 'timeline.jsx'
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class AeWindow {
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hwnd,int cmd);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hwnd);
[DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hwnd, IntPtr dc, uint flags);
[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out System.Drawing.Rectangle rect);
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
"@
[void][AeWindow]::SetProcessDPIAware()
$phase=Join-Path $folder 'ae-phase.txt'
Set-Content -LiteralPath $phase -Value 'init'
if(Get-Process -Name 'AfterFX','AfterFX.com' -ErrorAction SilentlyContinue | Where-Object { $_.Path -in @($app,$app.Replace('.com','.exe')) }){throw "An After Effects 2020 instance is already running."}
$proc=Start-Process -FilePath $app -ArgumentList ('-r "'+$source+'"') -WindowStyle Hidden -PassThru -RedirectStandardOutput "$folder/ae-takes.log" -RedirectStandardError "$folder/ae-takes.err"
Write-Output "Demo AE process $($proc.Id)"
$last='init'
for($i=0;$i -lt 600;$i++){
 Start-Sleep -Milliseconds 180
 $tag=Get-Content -LiteralPath $phase -ErrorAction SilentlyContinue
 if (!$tag -or $tag -eq $last){continue}
 if ($tag -notmatch '^take[0-8]$'){throw $tag}
 Start-Sleep -Milliseconds 1100
 $proc.Refresh()
 if($proc.MainWindowTitle -notlike '*kwv-store-test*Timeline.aep*'){continue}
 $handle=$proc.MainWindowHandle
 if (!$handle){continue}
 if([AeWindow]::IsIconic($handle)){[void][AeWindow]::ShowWindow($handle,4); Start-Sleep -Milliseconds 650}
 $rect=New-Object System.Drawing.Rectangle
 [void][AeWindow]::GetWindowRect($handle,[ref]$rect)
 if(($rect.Width-$rect.X) -lt 1200){continue}
 $bmp=New-Object Drawing.Bitmap(($rect.Width-$rect.X),($rect.Height-$rect.Y))
 $g=[Drawing.Graphics]::FromImage($bmp)
 $dc=$g.GetHdc()
 $ok=[AeWindow]::PrintWindow($handle,$dc,2)
 $g.ReleaseHdc($dc)
 $g.Dispose()
 if(!$ok){$bmp.Dispose();throw "Window capture failed"}
 $bmp.Save((Join-Path $folder ($tag+'.png')),[Drawing.Imaging.ImageFormat]::Png)
 Write-Output "$tag $ok $($bmp.Width)x$($bmp.Height)"
 $bmp.Dispose()
 $last=$tag
 if($tag -eq 'take7'){break}
}
if($last -ne "take7"){throw "Capture did not finish"}
