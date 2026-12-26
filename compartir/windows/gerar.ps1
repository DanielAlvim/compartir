# Compartir - builds the Windows app. -Url and -Out are only for tests; normally the address comes from android\compartir.properties
param([string]$Url, [string]$Out)
$ErrorActionPreference = 'Stop'
$base = Split-Path (Resolve-Path "$PSScriptRoot\..\..").Path
if (-not $Url) {
  $h = (Select-String -Path "$PSScriptRoot\..\android\compartir.properties" -Pattern '^host=(.*)$').Matches[0].Groups[1].Value.Trim()
  if ($h -notmatch '^[a-z0-9-]+(\.[a-z0-9-]+)+$') { throw "Preenche primeiro 'host=' em android\compartir.properties" }
  $Url = "https://$h/"
}
if (-not $Out) { $Out = "$base\app-windows" }
$ver = '1.0.4443.33'; $pkg = "$PSScriptRoot\build\webview2-$ver"
if (-not (Test-Path "$pkg\lib")) {
  [Net.ServicePointManager]::SecurityProtocol = 'Tls12'
  New-Item -ItemType Directory -Force "$PSScriptRoot\build" | Out-Null
  Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$ver/microsoft.web.webview2.$ver.nupkg" -OutFile "$pkg.zip" -UseBasicParsing
  Expand-Archive "$pkg.zip" $pkg -Force
}
$net = (Get-ChildItem "$pkg\lib" -Directory -Filter 'net4*' | Select-Object -First 1).FullName
New-Item -ItemType Directory -Force $Out | Out-Null
Copy-Item "$net\Microsoft.Web.WebView2.Core.dll", "$net\Microsoft.Web.WebView2.WinForms.dll", "$pkg\runtimes\win-x64\native\WebView2Loader.dll" $Out -Force
foreach ($d in 'Core', 'WinForms') { $s = Get-AuthenticodeSignature "$Out\Microsoft.Web.WebView2.$d.dll"; if ($s.Status -ne 'Valid' -or $s.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation') { throw "Assinatura da Microsoft invalida: $d" } }
[IO.File]::WriteAllText("$PSScriptRoot\build\Config.cs", "static class Config { public const string Url = `"$Url`"; }")
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize /codepage:65001 "/out:$Out\Compartir.exe" "/win32icon:$PSScriptRoot\compartir.ico" `
  "/r:$Out\Microsoft.Web.WebView2.Core.dll" "/r:$Out\Microsoft.Web.WebView2.WinForms.dll" "/r:System.Windows.Forms.dll" "/r:System.Drawing.dll" "$PSScriptRoot\Compartir.cs" "$PSScriptRoot\build\Config.cs"
if ($LASTEXITCODE) { throw 'A compilacao falhou.' }
Write-Host "Feito: $Out\Compartir.exe  ($Url)" -ForegroundColor Green
