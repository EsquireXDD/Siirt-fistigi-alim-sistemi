@echo off
chcp 65001 >nul
title FistikPro - Siirt Fistigi Alim ve Uretici Odeme Sistemi

cd /d "%~dp0"

if not exist "node_modules" (
    echo [BILGI] Bagimliliklar yukleniyor, lutfen bekleyin...
    call npm.cmd install
    if errorlevel 1 (
        echo [HATA] npm install basarisiz oldu. Node.js kurulu oldugundan emin olun.
        pause
        exit /b 1
    )
)

echo.
echo ============================================================
echo   FistikPro - Siirt Fistigi Alim ve Uretici Odeme Sistemi
echo   Adres: http://localhost:5173
echo   Kapatmak icin bu pencereyi kapatabilir veya Ctrl+C yapabilirsiniz.
echo ============================================================
echo.

start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:5173"
call npm.cmd run dev -- --port 5173

pause
