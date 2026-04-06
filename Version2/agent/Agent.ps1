<#
.SYNOPSIS
    Centralized Monitoring Agent
.DESCRIPTION
    Runs in a continuous loop to gather system telemetry and push it to the Central Node.js Server.
#>

param (
    [string]$ServerUrl = "http://localhost:4000",
    [string]$ApiKey = "",
    [int]$IntervalMinutes = 1
)

$WatchedServices = @()

if (-not $ApiKey) {
    Write-Warning "ApiKey is required. Please generate one from the dashboard and pass it via -ApiKey."
    exit 1
}

Write-Host "Started Centralized Server Monitor Agent..." -ForegroundColor Cyan
Write-Host "Sending metrics to $ServerUrl every $IntervalMinutes minute(s)." -ForegroundColor Yellow

$os = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
$totalRam = [math]::Round($os.TotalVisibleMemorySize / 1MB, 2)
$cpuInfo = Get-CimInstance Win32_Processor -ErrorAction SilentlyContinue | Select-Object -First 1

while ($true) {
    Try {
        $timestamp = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
        Write-Host "[$timestamp] Gathering metrics..." -ForegroundColor White

        # 1. Current CPU & RAM
        $osCurrent = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
        $cpuCurrent = Get-CimInstance Win32_Processor -ErrorAction SilentlyContinue
        
        $freeRam = [math]::Round($osCurrent.FreePhysicalMemory / 1MB, 2)
        $usedRam = $totalRam - $freeRam
        $ramPercent = [math]::Round(($usedRam / $totalRam) * 100, 2)
        $cpuLoad = if ($cpuCurrent.LoadPercentage -eq $null) { 0 } else { ($cpuCurrent | Measure-Object -Property LoadPercentage -Average).Average }

        # 2. Disk Space
        $disks = Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" -ErrorAction SilentlyContinue | Select-Object DeviceID, VolumeName, 
            @{n='SizeGB';e={[math]::Round($_.Size / 1GB, 2)}},
            @{n='FreeGB';e={[math]::Round($_.FreeSpace / 1GB, 2)}},
            @{n='UsedPercent';e={[math]::Round((($_.Size - $_.FreeSpace) / $_.Size) * 100, 2)}}

        # 3. Top Apps & User Resource Aggregation
        $allProcesses = Get-Process -IncludeUserName -ErrorAction SilentlyContinue
        $userStats = $allProcesses | Where-Object { $_.UserName -ne $null -and $_.UserName -notmatch "SYSTEM|LOCAL SERVICE|NETWORK SERVICE|DWM" } | Group-Object UserName | ForEach-Object {
            $userCpu = [math]::Round(($_.Group | Measure-Object -Property CPU -Sum).Sum, 2)
            $userRam = [math]::Round((($_.Group | Measure-Object -Property WorkingSet -Sum).Sum / 1MB), 2)
            [PSCustomObject]@{
                Username = $_.Name
                CPU = $userCpu
                RAM = $userRam
            }
        } | Sort-Object RAM -Descending | Select-Object -First 10

        # 4. Event Logs (Last 24h)
        $logLookback = (Get-Date).AddDays(-1)
        
        $appCrashes = Get-WinEvent -FilterHashtable @{LogName='Application'; Level=2; StartTime=$logLookback} -ErrorAction SilentlyContinue | Where-Object { $_.Id -eq 1000 -or $_.Id -eq 1002 }
        $sysErrors = Get-WinEvent -FilterHashtable @{LogName='System'; Level=2,3; StartTime=$logLookback} -ErrorAction SilentlyContinue
        
        $errorDetails = @()
        if ($appCrashes -or $sysErrors) {
            $combinedErrors = @()
            if ($appCrashes) { $combinedErrors += $appCrashes }
            if ($sysErrors) { $combinedErrors += $sysErrors }
            
            $errorDetails = $combinedErrors | Sort-Object TimeCreated -Descending | Select-Object -First 5 | ForEach-Object {
                $msg = $_.Message
                if ($msg) { $msg = $msg -replace "`n|`r", " " } else { $msg = "Unknown Error" }
                if ($msg.Length -gt 150) { $msg = $msg.Substring(0, 147) + "..." }
                [PSCustomObject]@{
                    Log = $_.LogName
                    Source = $_.ProviderName
                    ID = $_.Id
                    Message = $msg
                }
            }
        }

        # 5. Network Metrics
        $networkStats = @()
        Get-NetAdapterStatistics -ErrorAction SilentlyContinue | Where-Object { $_.ReceivedBytes -gt 0 -or $_.SentBytes -gt 0 } | ForEach-Object {
            $networkStats += [PSCustomObject]@{
                Name = $_.Name
                Received = $_.ReceivedBytes
                Sent = $_.SentBytes
            }
        }

        # 6. Service Status
        $serviceStats = @()
        if ($WatchedServices -and $WatchedServices.Count -gt 0) {
            foreach ($srv in $WatchedServices) {
                $status = "Stopped"
                $svc = Get-Service -Name $srv -ErrorAction SilentlyContinue | Select-Object -First 1
                if ($svc) { $status = $svc.Status.ToString() } else { $status = "Not Found" }
                $serviceStats += [PSCustomObject]@{ Name=$srv; Status=$status }
            }
        }

        # 7. TCP Connection States
        $tcpStats = @()
        Get-NetTCPConnection -ErrorAction SilentlyContinue | Group-Object State | ForEach-Object {
            $tcpStats += [PSCustomObject]@{ State = $_.Name; Count = $_.Count }
        }

        # 8. Network Topology (first 50 remote connections)
        $topoStats = @()
        Get-NetTCPConnection -ErrorAction SilentlyContinue | Where-Object { $_.RemoteAddress -ne "0.0.0.0" -and $_.RemoteAddress -ne "::" -and $_.RemoteAddress -ne "127.0.0.1" -and $_.RemoteAddress -ne "::1" } | Select-Object -First 50 | ForEach-Object {
            $topoStats += [PSCustomObject]@{
                LocalIP = $_.LocalAddress
                LocalPort = $_.LocalPort
                RemoteIP = $_.RemoteAddress
                RemotePort = $_.RemotePort
                State = $_.State.ToString()
            }
        }

        # 9. Docker Integration
        $dockerStats = @()
        if (Get-Command docker -ErrorAction SilentlyContinue) {
            $dockerOut = docker stats --no-stream --format '{"ID": "{{.ID}}", "Name": "{{.Name}}", "CPUPerc": "{{.CPUPerc}}", "MemUsage": "{{.MemUsage}}"}' 2>$null
            if ($dockerOut) {
                foreach ($line in $dockerOut) {
                    $parsed = $line | ConvertFrom-Json
                    $dockerStats += [PSCustomObject]@{
                        ID = $parsed.ID
                        Name = $parsed.Name
                        CPUPerc = [double]($parsed.CPUPerc -replace '%','')
                        MemUsage = $parsed.MemUsage
                    }
                }
            }
        }

        # Pack Payload
        $payload = @{
            osType = "Windows"
            hostname = $env:COMPUTERNAME
            totalRam = $totalRam
            cpuModel = if ($cpuInfo) { $cpuInfo.Name } else { "Unknown Processor" }
            timestamp = $timestamp
            cpuPercent = $cpuLoad
            ramPercent = $ramPercent
            freeRamMb = $freeRam
            disks = @($disks)
            topUsers = @($userStats)
            errors = @($errorDetails)
            network = @($networkStats)
            services = @($serviceStats)
            tcpConnections = @($tcpStats)
            networkTopology = @($topoStats)
            dockerContainers = @($dockerStats)
        }

        $json = $payload | ConvertTo-Json -Depth 5 -Compress

        # Push to Server
        $response = Invoke-RestMethod -Uri "$ServerUrl/api/metrics" -Method Post -Body $json -ContentType "application/json" -Headers @{ "x-api-key" = $ApiKey } -ErrorAction Stop
        Write-Host "[$timestamp] Metrics successfully dispatched." -ForegroundColor Green
        
        if ($response.pollingInterval -and $response.pollingInterval -ne $IntervalMinutes) {
            Write-Host "Server requested polling interval change: $($response.pollingInterval) min." -ForegroundColor Yellow
            $IntervalMinutes = $response.pollingInterval
        }
        
        if ($null -ne $response.watchedServices) {
            $WatchedServices = $response.watchedServices
        }
    }
    Catch {
        Write-Warning "Failed to send metrics: $_"
    }

    Start-Sleep -Seconds ($IntervalMinutes * 60)
}
