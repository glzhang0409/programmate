Write-Host "=====================================" -ForegroundColor Cyan
Write-Host "  AI-for-Education - Local Start    " -ForegroundColor Cyan
Write-Host "=====================================" -ForegroundColor Cyan
Write-Host ""

$venvPython = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
$fallbackPython = "python"
$app = Join-Path $PSScriptRoot "run_local_server.py"
$python = $null

function Test-PythonRuntime {
    param(
        [string]$PythonCmd
    )

    try {
        & $PythonCmd -c "import flask, flask_cors, flask_session, flask_sqlalchemy, pymysql, dotenv, langchain_core" 2>$null | Out-Null
        return ($LASTEXITCODE -eq 0)
    } catch {
        return $false
    }
}

if (Test-Path $venvPython) {
    if (Test-PythonRuntime $venvPython) {
        $python = $venvPython
    } else {
        Write-Host "WARN: Local venv exists but is missing runnable dependencies, will fallback to system python." -ForegroundColor Yellow
    }
}

if (-not $python) {
    if (Test-PythonRuntime $fallbackPython) {
        $python = $fallbackPython
    } else {
        Write-Host "ERROR: Neither local venv nor system python is available." -ForegroundColor Red
        Write-Host "Please install the required Python dependencies, or rebuild .venv." -ForegroundColor Yellow
        pause
        exit 1
    }
}

Write-Host "Python: $python" -ForegroundColor Green
Write-Host "App:    http://localhost:5000" -ForegroundColor Green
Write-Host "Admin:  http://localhost:5000/admin" -ForegroundColor Green
Write-Host ""

& $python $app
