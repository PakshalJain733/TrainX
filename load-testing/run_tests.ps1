<#
.SYNOPSIS
  TrainX - Automated Load & Performance Test Execution Script (PowerShell)
.DESCRIPTION
  Provides single-command execution of k6 test suites with configurable scenarios,
  target URLs, and automated HTML/JSON report generation.
.EXAMPLE
  .\load-testing\run_tests.ps1 -Test 02_student_dashboard -Scenario expected_400
#>

param (
    [Parameter(Mandatory=$false)]
    [ValidateSet("01_login_load", "02_student_dashboard", "03_study_materials", "04_attendance", "05_assessment", "06_coding_platform", "07_admin_mentor_dashboard", "08_full_student_journey", "all")]
    [string]$Test = "08_full_student_journey",

    [Parameter(Mandatory=$false)]
    [ValidateSet("baseline_30", "initial_100", "medium_200", "expected_400", "capacity_500", "stress_700", "spike_400", "sanity_quick")]
    [string]$Scenario = "expected_400",

    [Parameter(Mandatory=$false)]
    [string]$BaseUrl = "http://localhost:5000/api/v1",

    [Parameter(Mandatory=$false)]
    [switch]$ConfirmProduction = $false
)

$ErrorActionPreference = "Stop"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "   TrainX Load & Performance Testing Suite (k6)          " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " Target API: $BaseUrl" -ForegroundColor White
Write-Host " Test Suite: $Test" -ForegroundColor White
Write-Host " Scenario:   $Scenario" -ForegroundColor White
Write-Host "----------------------------------------------------------" -ForegroundColor Gray

# Verify k6 is available
if (-not (Get-Command k6 -ErrorAction SilentlyContinue)) {
    Write-Host "❌ Error: 'k6' is not installed or not in PATH." -ForegroundColor Red
    Write-Host "Install k6 on Windows via winget:" -ForegroundColor Yellow
    Write-Host "   winget install k6 --source winget" -ForegroundColor Yellow
    Write-Host "Or via Chocolatey: choco install k6" -ForegroundColor Yellow
    Write-Host "Or download from: https://k6.io/docs/get-started/installation/" -ForegroundColor Yellow
    exit 1
}

$envFlags = @(
    "-e", "BASE_URL=$BaseUrl",
    "-e", "SCENARIO=$Scenario"
)

if ($ConfirmProduction) {
    $envFlags += @("-e", "CONFIRM_PRODUCTION=true")
}

$reportsDir = Join-Path $PSScriptRoot "reports"
if (-not (Test-Path $reportsDir)) {
    New-Item -ItemType Directory -Path $reportsDir | Out-Null
}

$testsDir = Join-Path $PSScriptRoot "tests"

if ($Test -eq "all") {
    $scriptFiles = Get-ChildItem -Path $testsDir -Filter "*.js" | Sort-Object Name
    foreach ($file in $scriptFiles) {
        Write-Host "`n>>> Running: $($file.Name) with Scenario [$Scenario]..." -ForegroundColor Green
        & k6 run @envFlags $file.FullName
        if ($LASTEXITCODE -ne 0) {
            Write-Host "⚠️ Test $($file.Name) finished with SLA breaches or errors." -ForegroundColor Yellow
        }
    }
} else {
    $targetScript = Join-Path $testsDir "$Test.js"
    if (-not (Test-Path $targetScript)) {
        Write-Host "❌ Error: Script not found: $targetScript" -ForegroundColor Red
        exit 1
    }

    Write-Host "`n>>> Executing k6 run for: $Test..." -ForegroundColor Green
    & k6 run @envFlags $targetScript
}

Write-Host "`n==========================================================" -ForegroundColor Cyan
Write-Host " Load Testing Run Finished." -ForegroundColor Cyan
Write-Host " HTML & JSON reports saved in: $reportsDir" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
