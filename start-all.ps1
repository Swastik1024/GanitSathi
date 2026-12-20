# GanitSathi / EduSkill — One-Click Local Launcher (Windows PowerShell)
# Starts OMR Service (port 8000), Backend API (port 4000), and Frontend (port 3000)

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting GanitSathi Platform..." -ForegroundColor Cyan

# 1. OMR Service (Python FastAPI)
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\omr-service'; python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload"

# 2. Backend API (Fastify + Prisma)
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\backend'; npm run prisma:seed; npm run dev"

# 3. Frontend Web App (Next.js)
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\frontend'; npm run dev"

Write-Host "All 3 services launched!" -ForegroundColor Green
Write-Host "  Frontend:    http://localhost:3000"
Write-Host "  Backend API: http://localhost:4000/health"
Write-Host "  OMR Engine:  http://localhost:8000/docs"
