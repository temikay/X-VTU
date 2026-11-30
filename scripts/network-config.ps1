$ErrorActionPreference = 'Stop'

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$EnvFile = Join-Path $ProjectRoot '.env'

function Get-WifiIPv4 {
    $configs = Get-NetIPConfiguration -ErrorAction SilentlyContinue

    $candidates = foreach ($config in $configs) {
        if (
            $config.NetAdapter.Status -ne 'Up' -or
            (
                $config.InterfaceAlias -notmatch 'Wi-Fi|Wireless' -and
                $config.NetAdapter.InterfaceDescription -notmatch 'Wireless|Wi-Fi|802\.11'
            )
        ) {
            continue
        }

        $address = $config.IPv4Address |
            Where-Object {
                $_.IPAddress -notlike '169.254.*' -and
                $_.IPAddress -ne '127.0.0.1'
            } |
            Select-Object -First 1

        if ($address -and $config.IPv4DefaultGateway) {
            [PSCustomObject]@{
                Interface = $config.InterfaceAlias
                IP = $address.IPAddress
            }
        }
    }

    $selected = $candidates |
        Sort-Object @{
            Expression = {
                if ($_.Interface -eq 'Wi-Fi') { 0 } else { 1 }
            }
        } |
        Select-Object -First 1

    if (-not $selected) {
        return $null
    }

    return $selected.IP
}

function Set-EnvValue {
    param(
        [string]$Name,
        [string]$Value
    )

    $lines = [System.Collections.Generic.List[string]]::new()

    if (Test-Path $EnvFile) {
        foreach ($line in [System.IO.File]::ReadAllLines($EnvFile)) {
            $lines.Add($line)
        }
    }

    $pattern = '^\s*' + [regex]::Escape($Name) + '\s*='
    $found = $false

    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -match $pattern) {
            if (-not $found) {
                $lines[$i] = "$Name=$Value"
                $found = $true
            }
            else {
                $lines.RemoveAt($i)
                $i--
            }
        }
    }

    if (-not $found) {
        $lines.Add("$Name=$Value")
    }

    [System.IO.File]::WriteAllLines(
        $EnvFile,
        $lines.ToArray(),
        [System.Text.UTF8Encoding]::new($false)
    )
}

function Update-NetworkConfig {
    param([string]$IP)

    $frontendUrl = "http://${IP}:3000"
    $allowedOrigins = "http://localhost:3000,$frontendUrl"

    Set-EnvValue -Name 'WEB_ORIGIN' -Value $allowedOrigins
    Set-EnvValue -Name 'FRONTEND_URL' -Value $frontendUrl

    Write-Host ''
    Write-Host 'X-VTU network configuration updated.' -ForegroundColor Green
    Write-Host "Wi-Fi IP:       $IP"
    Write-Host "Frontend:       $frontendUrl"
    Write-Host "API:            http://${IP}:4000"
    Write-Host "Local frontend: http://localhost:3000"
    Write-Host ''
}

