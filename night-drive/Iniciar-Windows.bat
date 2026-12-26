@echo off
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel% equ 0 (
  py -3 iniciar.py
) else (
  python iniciar.py
)
if errorlevel 1 (
  echo.
  echo Se necesita Python 3 o el puerto 8000 esta ocupado.
  pause
)
