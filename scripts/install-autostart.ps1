# Registers a "PerPlex" scheduled task that starts the server hidden when you sign in to Windows.
# Run again any time; it replaces the existing task. Remove with: .\scripts\install-autostart.ps1 -Remove
param([switch]$Remove)
$ErrorActionPreference = 'Stop'
$taskName = 'PerPlex'

if ($Remove) {
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
  Write-Host "Removed the $taskName startup task."
  return
}

$root = Split-Path $PSScriptRoot -Parent
if (-not (Test-Path (Join-Path $root 'client\dist\index.html'))) {
  Push-Location $root; npm run build; Pop-Location
}

$vbs = Join-Path $PSScriptRoot 'perplex-autostart.vbs'
$user = "$env:USERDOMAIN\$env:USERNAME"
$action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument "`"$vbs`"" -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal `
  -Description 'Starts the PerPlex home streaming server (http://localhost:32410) at sign-in.' -Force | Out-Null
Write-Host "Registered $taskName. It starts PerPlex hidden each time $user signs in."
