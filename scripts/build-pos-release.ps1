# AsensoPro — Point of Sale & Business Management Platform
# Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
# Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

<#
.SYNOPSIS
  Builds obfuscated, symbol-stripped Ahead-of-Time (AOT) release binaries for the
  AsensoPro POS desktop/mobile app and writes SHA-256 integrity hashes.

.EXAMPLE
  pwsh scripts/build-pos-release.ps1 -Target windows -LicensePublicJwk '{"kty":"OKP","crv":"Ed25519","x":"..."}'
#>
param(
  [ValidateSet("windows", "apk", "appbundle", "macos", "linux", "ios")]
  [string]$Target = "windows",
  [string]$ApiUrl = "https://asensopro.pages.dev",
  [string]$LicensePublicJwk = $env:LICENSE_PUBLIC_JWK
)

$ErrorActionPreference = "Stop"
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$posDir = Join-Path $repoRoot "apps\pos"
$symbolsDir = Join-Path $posDir "build\symbols\$Target"

Push-Location $posDir
try {
  New-Item -ItemType Directory -Force -Path $symbolsDir | Out-Null

  $defines = @(
    "--dart-define=DEFAULT_API_URL=$ApiUrl"
  )
  if ($LicensePublicJwk) {
    $defines += "--dart-define=LICENSE_PUBLIC_JWK=$LicensePublicJwk"
  }

  Write-Host "Building hardened AOT release ($Target) with Dart symbol obfuscation..."
  $extra = @()
  if ($Target -eq "apk") { $extra += "--split-per-abi" }  # ~25 MB per phone instead of one 78 MB file
  & flutter build $Target --release --obfuscate "--split-debug-info=$symbolsDir" @extra @defines
  if ($LASTEXITCODE -ne 0) {
    throw "flutter build $Target failed with exit code $LASTEXITCODE"
  }

  if ($Target -eq "windows") {
    $releaseDir = Join-Path $posDir "build\windows\x64\runner\Release"
    $zipPath = Join-Path $posDir "build\AsensoPro-Windows-x64.zip"
    if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
    Compress-Archive -Path "$releaseDir\*" -DestinationPath $zipPath
    $hash = (Get-FileHash -Path $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()
    Set-Content -Path "$zipPath.sha256" -Value "$hash  AsensoPro-Windows-x64.zip" -NoNewline
    Write-Host "Packaged: $zipPath"
    Write-Host "SHA-256 : $hash"
  } elseif ($Target -eq "apk") {
    foreach ($abi in @("arm64-v8a", "armeabi-v7a", "x86_64")) {
      $apkPath = Join-Path $posDir "build\app\outputs\flutter-apk\app-$abi-release.apk"
      if (-not (Test-Path $apkPath)) { continue }
      $hash = (Get-FileHash -Path $apkPath -Algorithm SHA256).Hash.ToLowerInvariant()
      Write-Host "APK $abi : $apkPath ($([math]::Round((Get-Item $apkPath).Length / 1MB, 1)) MB)"
      Write-Host "SHA-256 : $hash"
    }
  }
  Write-Host "Next: node scripts/stage-releases.mjs (needs both the Windows and the APK builds)"
} finally {
  Pop-Location
}

