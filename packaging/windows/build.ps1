# Windows build for the VibeLight gateway/EXE. Run from the repository root on a
# Windows machine with VS 2022, CMake and VCPKG_ROOT set.
param([switch]$ConfigureOnly)
$ErrorActionPreference = 'Stop'
if (-not $env:VCPKG_ROOT) { throw 'Set VCPKG_ROOT to the vcpkg checkout.' }
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$workspace = if ($env:VIBELIGHT_WORKSPACE) { $env:VIBELIGHT_WORKSPACE } else { Split-Path $root -Parent }
$build = Join-Path $workspace 'local-data\build\windows-gateway'
$out = if ($env:VIBELIGHT_ARTIFACT_DIR) { $env:VIBELIGHT_ARTIFACT_DIR } else { $workspace }
cmake -S $root -B $build `
  -G 'Visual Studio 17 2022' -A x64 `
  -DCMAKE_TOOLCHAIN_FILE="$env:VCPKG_ROOT/scripts/buildsystems/vcpkg.cmake" `
  -DVCPKG_TARGET_TRIPLET=x64-windows `
  -DVCPKG_MANIFEST_DIR="$root\gateway" `
  -DVCPKG_APPLOCAL_DEPS=ON `
  -DVIBELIGHT_BUILD_WINDOWS_HOST=ON -DBUILD_TESTING=OFF
if ($LASTEXITCODE) { throw 'CMake configure failed' }
if ($ConfigureOnly) {
  Write-Host 'Configured Windows build; no gateway EXE built or copied.'
  exit 0
}
cmake --build $build --config Release --target vibelight_gateway
if ($LASTEXITCODE) { throw 'Build failed' }
New-Item -ItemType Directory -Force $out | Out-Null
$runtime = Join-Path $build 'bin\Release'
Copy-Item (Join-Path $runtime 'vibelight_gateway.exe') (Join-Path $out 'VibeLight-WebRTC-gateway.exe') -Force
# vcpkg app-local deployment places the selected dynamic triplet's DLLs here.
Get-ChildItem $runtime -Filter '*.dll' -File | Copy-Item -Destination $out -Force
$support = Join-Path $workspace 'local-data\install-support\windows'
New-Item -ItemType Directory -Force $support | Out-Null
Copy-Item (Join-Path $root 'gateway\THIRD_PARTY_NOTICES.md') $support -Force
Copy-Item (Join-Path $root 'gateway\LICENSE') $support -Force
Get-ChildItem $out | Get-FileHash -Algorithm SHA256 | Format-List
Write-Host 'Built unsigned gateway EXE. Do not run on a host without approval.'
