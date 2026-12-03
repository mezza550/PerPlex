# Builds the legacy Android prototype (app/) as a debug APK.
# Uses a JDK 17 unpacked under .toolchain\jdk17 if one is there; otherwise uses JAVA_HOME.
# Needs the Android SDK: set sdk.dir in local.properties or the ANDROID_HOME environment variable.
$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$toolchainDir = Join-Path $projectRoot ".toolchain\jdk17"

if (Test-Path -LiteralPath $toolchainDir) {
    $jdkRoot = Get-ChildItem -LiteralPath $toolchainDir -Directory |
        Select-Object -First 1 -ExpandProperty FullName
    if ($jdkRoot) {
        $env:JAVA_HOME = $jdkRoot
        $env:Path = "$jdkRoot\bin;$env:Path"
    }
}

if (-not $env:JAVA_HOME -or -not (Test-Path -LiteralPath (Join-Path $env:JAVA_HOME "bin\java.exe"))) {
    throw "No JDK found. Install JDK 17 and set JAVA_HOME, or unpack one into .toolchain\jdk17."
}

& (Join-Path $projectRoot "gradlew.bat") assembleDebug
