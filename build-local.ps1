$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$jdkRoot = Get-ChildItem -LiteralPath (Join-Path $projectRoot ".toolchain\jdk17") -Directory |
    Select-Object -First 1 -ExpandProperty FullName

$env:JAVA_HOME = $jdkRoot
$env:Path = "$jdkRoot\bin;$env:Path"

& (Join-Path $projectRoot "gradlew.bat") assembleDebug
