param([string]$Python)
$ErrorActionPreference = 'Stop'
$builder = Join-Path $PSScriptRoot 'build.py'
if ($Python) {
    & $Python $builder
} elseif (Get-Command py -ErrorAction SilentlyContinue) {
    py -3 $builder
} elseif (Get-Command python3 -ErrorAction SilentlyContinue) {
    python3 $builder
} else {
    python $builder
}
exit $LASTEXITCODE
