@echo off
setlocal
cd /d "%~dp0"
if not defined FITLEADZ_CNPJ_PARQUET if exist "..\..\work\cnpj-2026-11\manifest.json" set "FITLEADZ_CNPJ_PARQUET=%~dp0..\..\work\cnpj-2026-11"
where python >nul 2>&1
if errorlevel 1 (
  echo Instale Python 3.11 ou superior e adicione-o ao PATH.
  pause
  exit /b 1
)
if not exist "prospecting\.venv\Scripts\python.exe" python -m venv prospecting\.venv
if errorlevel 1 goto fail
set "PYTHON_EXE=prospecting\.venv\Scripts\python.exe"
"%PYTHON_EXE%" -c "import duckdb" 2>nul
if errorlevel 1 "%PYTHON_EXE%" -m pip install -r prospecting\requirements.txt
if errorlevel 1 goto fail
echo Abra http://127.0.0.1:8766/prospeccao.html quando o servidor estiver pronto.
"%PYTHON_EXE%" prospecting\server.py
if errorlevel 1 goto fail
exit /b 0
:fail
echo Falha ao iniciar o FitLeadz. Confira a mensagem acima.
pause
exit /b 1