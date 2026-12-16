<#
.SYNOPSIS
  Sets up iPhone app development on Windows with xtool, step by step.

.DESCRIPTION
  1. Checks WSL with Ubuntu (installs it if missing; Windows may ask to restart).
  2. Checks Apple Devices (installs it from the Microsoft Store if missing).
  3. Runs linux/setup-ubuntu.sh inside Ubuntu: Swift, usbmuxd, libimobiledevice, xtool, the xtool-kit CLI.
  4. Forwards port 27015 so Ubuntu can reach the iPhone through Apple Devices (one admin prompt).
  5. Installs the Pocket Canvas extension into VS Code (if VS Code is installed).
  6. Runs `xtool setup` so you can log in with your Apple ID and point it at Xcode.xip.

  The script never asks for or stores passwords. Apple ID login, the Ubuntu sudo password and
  taps on the iPhone are always typed or done by you.

.PARAMETER Distro
  WSL distribution to use. Default: Ubuntu.

.PARAMETER RepairConnection
  Only redo step 4. Use it when `xtool dev` stops at "[Connecting]" after a restart.

.PARAMETER AddFirewallRule
  Also allow inbound connections from WSL's virtual network adapter in Windows Firewall.
  Only needed if Ubuntu still cannot reach the iPhone after step 4.

.PARAMETER SkipXtoolSetup
  Do not run `xtool setup` at the end.

.PARAMETER SkipExtension
  Do not install the Pocket Canvas extension for VS Code.
#>
[CmdletBinding()]
param(
  # Only a plain name: it is passed to wsl.exe, including in an elevated command.
  [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9._-]*$')]
  [string]$Distro = 'Ubuntu',
  [switch]$RepairConnection,
  [switch]$AddFirewallRule,
  [switch]$SkipXtoolSetup,
  [switch]$SkipExtension
)

$ErrorActionPreference = 'Stop'
$env:WSL_UTF8 = '1'   # plain UTF-8 output from wsl.exe
$Root = $PSScriptRoot
$MuxPort = 27015

function Write-Step([string]$Number, [string]$Text) { Write-Host ""; Write-Host "[$Number] $Text" -ForegroundColor Cyan }
function Write-Ok([string]$Text) { Write-Host "  OK  $Text" -ForegroundColor Green }
function Write-Note([string]$Text) { Write-Host "  ..  $Text" -ForegroundColor Yellow }

function ConvertTo-WslPath([string]$WindowsPath) {
  $full = (Resolve-Path -LiteralPath $WindowsPath).Path
  if ($full -notmatch '^([A-Za-z]):\\(.*)$') { throw "Not a drive path: $full" }
  return '/mnt/' + $Matches[1].ToLower() + '/' + ($Matches[2] -replace '\\', '/')
}

function Invoke-Elevated([string]$Command) {
  # Runs one command in an elevated PowerShell (Windows shows a UAC prompt) and waits.
  $script = '$ErrorActionPreference = "Stop"; ' + $Command
  $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($script))
  $p = Start-Process -FilePath 'powershell.exe' -Verb RunAs -Wait -PassThru `
    -ArgumentList @('-NoProfile', '-EncodedCommand', $encoded)
  if ($p.ExitCode -ne 0) { throw "Elevated command failed (exit $($p.ExitCode)): $Command" }
}

function Invoke-Quiet([scriptblock]$Block) {
  # Runs a native command, dropping its stderr. Windows PowerShell 5.1 otherwise turns stderr
  # lines into terminating errors under $ErrorActionPreference = 'Stop'.
  $saved = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { & $Block 2>$null } finally { $ErrorActionPreference = $saved }
}

function Test-Distro {
  $names = (Invoke-Quiet { & wsl.exe --list --quiet }) | ForEach-Object { $_.Trim() } | Where-Object { $_ }
  return $names -contains $Distro
}

function Test-MirroredNetworking {
  $cfg = Join-Path $env:USERPROFILE '.wslconfig'
  if (-not (Test-Path $cfg)) { return $false }
  return [bool](Select-String -Path $cfg -Pattern '^\s*networkingMode\s*=\s*mirrored' -Quiet)
}

function Get-WslGateway {
  $route = & wsl.exe -d $Distro -e ip route list default
  if ("$route" -match 'via\s+(\d+\.\d+\.\d+\.\d+)') { return $Matches[1] }
  throw "Could not read the WSL gateway address from: $route"
}

function Set-MuxConnection {
  # Ubuntu reaches the iPhone through Apple Devices' usbmuxd service on Windows (127.0.0.1:27015).
  # This is the fix from xtool issue #19 for "Error: muxError" with usbipd.
  $listening = Get-NetTCPConnection -LocalPort $MuxPort -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalAddress -eq '127.0.0.1' }
  if (-not $listening) {
    Write-Note "Apple Devices is not listening on 127.0.0.1:$MuxPort yet. Plug in and unlock your iPhone, open Apple Devices once, then rerun with -RepairConnection."
  }

  if (Test-MirroredNetworking) {
    $address = "127.0.0.1:$MuxPort"
    Write-Ok "WSL uses mirrored networking, so no port forward is needed."
  } else {
    $gateway = Get-WslGateway
    $address = "${gateway}:$MuxPort"
    $existing = (& netsh.exe interface portproxy show v4tov4) -join "`n"
    if ($LASTEXITCODE -ne 0) { throw 'Could not read the Windows port forwarding rules.' }
    $commands = @()
    $listener = '(?m)^\s*' + [regex]::Escape($gateway) + '\s+' + $MuxPort + '\s+'
    if ($existing -match ($listener + '127\.0\.0\.1\s+' + $MuxPort + '\s*$')) {
      Write-Ok "Port forward $gateway`:$MuxPort -> 127.0.0.1:$MuxPort already exists."
    } else {
      $operation = if ($existing -match $listener) { 'set' } else { 'add' }
      Write-Note "Configuring port forward $gateway`:$MuxPort -> 127.0.0.1:$MuxPort (Windows will ask for admin rights)."
      $commands += "netsh interface portproxy $operation v4tov4 listenaddress=$gateway listenport=$MuxPort connectaddress=127.0.0.1 connectport=$MuxPort"
      $commands += 'if ($LASTEXITCODE -ne 0) { throw "Could not configure the Windows port forward." }'
    }
    # Remove forwards to Apple's service left on WSL's old addresses (WSL's address can change after a
    # restart), so the unauthenticated iPhone service is never left listening on an address nobody uses.
    foreach ($m in [regex]::Matches($existing, '(?m)^\s*(\d+\.\d+\.\d+\.\d+)\s+' + $MuxPort + '\s+127\.0\.0\.1\s+' + $MuxPort + '\s*$')) {
      $old = $m.Groups[1].Value
      if ($old -ne $gateway) {
        Write-Note "Removing the old port forward $old`:$MuxPort."
        $commands += "netsh interface portproxy delete v4tov4 listenaddress=$old listenport=$MuxPort"
      }
    }
    if ($AddFirewallRule) {
      $adapter = Get-NetAdapter -IncludeHidden -ErrorAction SilentlyContinue | Where-Object { $_.Name -like 'vEthernet (WSL*' } | Select-Object -First 1
      if (-not $adapter) { throw "Could not find WSL's 'vEthernet (WSL...)' network adapter for the firewall rule." }
      $adapterName = $adapter.Name.Replace("'", "''")
      $rule = "'xtool-windows-kit WSL'"
      $settings = "-Direction Inbound -Protocol TCP -LocalPort $MuxPort -InterfaceAlias '$adapterName' -Action Allow"
      $commands += "if (Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue) { Set-NetFirewallRule -DisplayName $rule $settings } else { New-NetFirewallRule -DisplayName $rule $settings | Out-Null }"
    }
    if ($commands.Count -gt 0) {
      Invoke-Elevated ($commands -join '; ')
      if ($AddFirewallRule) {
        Write-Ok "The WSL firewall rule allows TCP port $MuxPort."
      }
    }
  }

  # Tell Ubuntu which address to use (read by ~/.config/xtool-kit/env.sh).
  & wsl.exe -d $Distro -e sh -c "mkdir -p ~/.config/xtool-kit && printf '%s\n' '$address' > ~/.config/xtool-kit/mux-address"
  if ($LASTEXITCODE -ne 0) { throw "Could not save the iPhone connection address in $Distro." }
  Write-Ok "Ubuntu will reach the iPhone at $address"

  $name = Invoke-Quiet { & wsl.exe -d $Distro -e env "USBMUXD_SOCKET_ADDRESS=$address" ideviceinfo -k DeviceName }
  if ($LASTEXITCODE -eq 0 -and $name) {
    Write-Ok "Ubuntu can see your iPhone: $name"
  } else {
    Write-Note "Ubuntu can't see an iPhone yet. Plug it in, unlock it, tap Trust, then run xtool-kit doctor in Ubuntu."
    Write-Note "If it still fails, rerun this script with -RepairConnection -AddFirewallRule."
  }
}

# ---------------------------------------------------------------------------

if ($RepairConnection) {
  Write-Step '4' 'Repairing the iPhone connection'
  Set-MuxConnection
  return
}

Write-Host 'xtool-windows-kit: iPhone app development on Windows' -ForegroundColor White

# 1. WSL + Ubuntu ------------------------------------------------------------
Write-Step '1/6' "WSL with $Distro"
if (-not (Get-Command wsl.exe -ErrorAction SilentlyContinue) -or -not (Test-Distro)) {
  Write-Note "Installing WSL and $Distro (Windows will ask for admin rights)."
  Invoke-Elevated "wsl.exe --install -d $Distro"
  Write-Host ''
  Write-Host "Restart Windows if it asks you to, open $Distro once from the Start menu to create your" -ForegroundColor Yellow
  Write-Host 'Linux username and password, then run this script again.' -ForegroundColor Yellow
  return
}
Write-Ok "$Distro is installed."

# 2. Apple Devices -----------------------------------------------------------
Write-Step '2/6' 'Apple Devices (lets Windows talk to the iPhone)'
$hasAppleDevices = Get-AppxPackage -Name 'AppleInc.AppleDevices' -ErrorAction SilentlyContinue
$hasITunes = Get-AppxPackage -Name 'AppleInc.iTunes' -ErrorAction SilentlyContinue
if ($hasAppleDevices -or $hasITunes) {
  Write-Ok 'Apple Devices or iTunes is installed.'
} else {
  Write-Note 'Installing Apple Devices from the Microsoft Store (winget may ask you to accept the Store terms).'
  & winget.exe install --id 9NP83LWLPZ9K --source msstore --accept-package-agreements
  if ($LASTEXITCODE -ne 0) { throw 'Apple Devices did not install. Install it from the Microsoft Store, then rerun.' }
}

# 3. Ubuntu toolchain --------------------------------------------------------
Write-Step '3/6' "Swift, usbmuxd, libimobiledevice and xtool inside $Distro"
Write-Note 'Ubuntu will ask for YOUR Linux password once (for apt-get). Type it in this window.'
$linuxDir = ConvertTo-WslPath (Join-Path $Root 'linux')
& wsl.exe -d $Distro -e bash "$linuxDir/setup-ubuntu.sh"
if ($LASTEXITCODE -ne 0) { throw "setup-ubuntu.sh failed (exit $LASTEXITCODE). Fix the error above and rerun." }

# 4. iPhone connection -------------------------------------------------------
Write-Step '4/6' 'Connecting Ubuntu to the iPhone through Apple Devices'
Set-MuxConnection

# 5. VS Code extension -------------------------------------------------------
Write-Step '5/6' 'Pocket Canvas, the preview extension for VS Code'
if ($SkipExtension) {
  Write-Note 'Skipped.'
} elseif (-not (Get-Command code -ErrorAction SilentlyContinue)) {
  Write-Note 'VS Code not found. Install it, then rerun this script (or install "Pocket Canvas" from the Extensions view).'
} else {
  # Earlier versions of this kit installed it as local.iphone-preview; remove that so the two don't clash.
  Invoke-Quiet { & code --uninstall-extension local.iphone-preview } | Out-Null
  # From the Marketplace, so VS Code keeps it up to date; the copy in this folder is the offline fallback.
  Invoke-Quiet { & code --install-extension AyaanKhan.iphone-preview --force } | Out-Null
  if ($LASTEXITCODE -eq 0) {
    $installedFrom = 'Pocket Canvas from the Marketplace'
  } else {
    $vsix = Get-ChildItem -Path (Join-Path $Root 'extension') -Filter 'iphone-preview-*.vsix' | Sort-Object Name | Select-Object -Last 1
    if (-not $vsix) { throw 'The Pocket Canvas VSIX is missing. Download a complete copy of the repository and rerun setup.' }
    & code --install-extension $vsix.FullName --force | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "VS Code could not install $($vsix.Name) (exit $LASTEXITCODE)." }
    $installedFrom = $vsix.Name
  }
  & code --install-extension ms-vscode-remote.remote-wsl | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "VS Code could not install the WSL extension (exit $LASTEXITCODE)." }
  Write-Ok "Installed $installedFrom and the WSL extension."
}

# 6. xtool setup -------------------------------------------------------------
Write-Step '6/6' 'xtool setup (Apple ID login and the iPhone SDK from Xcode.xip)'
if ($SkipXtoolSetup) {
  Write-Note 'Skipped. Run xtool setup in Ubuntu later.'
} else {
  $xip = Get-ChildItem -Path (Join-Path $env:USERPROFILE 'Downloads') -Filter 'Xcode*.xip' -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime | Select-Object -Last 1
  if (-not $xip) {
    Write-Note 'Download Xcode.xip first: https://developer.apple.com/download/all/?q=Xcode (log in yourself).'
    Write-Note 'Then rerun this script, or run xtool setup in Ubuntu.'
  } else {
    Write-Host ''
    Write-Host 'xtool will ask:' -ForegroundColor White
    Write-Host '  - Login mode: 0 = API key (paid developer account), 1 = Apple ID password (any Apple ID).'
    Write-Host '  - Your Apple ID, password and 2FA code. Type them yourself; they only go to Apple.'
    Write-Host '  - Path to Xcode.xip. Paste this:'
    Write-Host ('      ' + (ConvertTo-WslPath $xip.FullName)) -ForegroundColor Green
    Write-Host ''
    & wsl.exe -d $Distro -e bash -lc 'xtool setup'
    if ($LASTEXITCODE -ne 0) { throw "xtool setup failed (exit $LASTEXITCODE). Rerun it in $Distro after fixing the error above." }
  }
}

Write-Host ''
Write-Host "Done. Open $Distro from the Start menu and make your first app:" -ForegroundColor White
Write-Host '  xtool-kit new MyApp      (creates ~/MyApp with VS Code tasks and a preview screen)'
Write-Host '  xtool-kit open MyApp     (opens it in VS Code with the Pocket Canvas panel)'
Write-Host '  xtool-kit doctor         (checks Swift, xtool, the iPhone SDK and the iPhone connection)'
