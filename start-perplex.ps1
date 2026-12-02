# Starts the PerPlex server on this PC. Phones connect to the address it prints.
# Builds the web app first if it hasn't been built yet.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

if (-not (Test-Path 'node_modules')) { npm install }
if (-not (Test-Path 'client\node_modules')) { npm --prefix client install }
if (-not (Test-Path 'client\dist\index.html')) { npm run build }

node server/index.js
