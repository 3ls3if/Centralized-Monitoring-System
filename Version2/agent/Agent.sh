#!/bin/bash
# Centralized Monitoring Agent for Linux

SERVER_URL="http://localhost:4000"
API_KEY=""
INTERVAL_MINUTES=1
WATCHED_SERVICES=""

while [[ "$#" -gt 0 ]]; do
    case $1 in
        --url) SERVER_URL="$2"; shift ;;
        --api-key) API_KEY="$2"; shift ;;
        --interval) INTERVAL_MINUTES="$2"; shift ;;
        *) echo "Unknown parameter passed: $1"; exit 1 ;;
    esac
    shift
done

if [ -z "$API_KEY" ]; then
    echo "ERROR: --api-key is required. Please generate one from the dashboard."
    exit 1
fi

echo "Started Centralized Server Monitor Agent (Linux)..."
echo "Sending metrics to $SERVER_URL every $INTERVAL_MINUTES minute(s)."

while true; do
  TIMESTAMP=$(date +"%Y-%m-%d %H:%M:%S")
  echo "[$TIMESTAMP] Gathering metrics..."

  HOSTNAME=$(hostname)
  CPU_MODEL=$(lscpu | grep "Model name:" | sed -r 's/Model name:\s{1,}//g' | tr -d '"' | head -n 1)
  if [ -z "$CPU_MODEL" ]; then CPU_MODEL="Unknown Processor"; fi
  
  TOTAL_RAM_MB=$(free -m | awk '/^Mem:/{print $2}')
  FREE_RAM_MB=$(free -m | awk '/^Mem:/{print $7}')
  RAM_PERCENT=$(free | awk '/^Mem:/{printf("%.2f"), $3/$2 * 100.0}')
  
  CPU_IDLE=$(top -bn1 | grep "Cpu(s)" | sed "s/.*, *\([0-9.]*\)%* id.*/\1/" | awk '{print $1}')
  CPU_PERCENT=$(echo "100 - $CPU_IDLE" | bc -l | awk '{printf "%.2f", $0}' 2>/dev/null)
  if [ -z "$CPU_PERCENT" ]; then CPU_PERCENT=0; fi
  
  DISKS_JSON=$(df -B1G | tail -n +2 | grep '^/dev/' | awk '{printf "{\"DeviceID\": \"%s\", \"SizeGB\": %s, \"FreeGB\": %s, \"UsedPercent\": %s},", $1, $2, $4, $5+0}' | sed 's/,$//')
  
  USERS_JSON=$(ps -eo user,pcpu,rss --sort=-rss | tail -n +2 | head -n 10 | awk '{printf "{\"Username\": \"%s\", \"CPU\": %s, \"RAM\": %.2f},", $1, $2, $3/1024}' | sed 's/,$//')
  
  ERRORS_JSON=$(journalctl -p 3 -S "1 hour ago" -n 5 -o json 2>/dev/null | grep -v '{' >/dev/null && echo "" || journalctl -p 3 -S "1 hour ago" -n 5 -o json 2>/dev/null | jq -c '{Log: "System", Source: .SYSLOG_IDENTIFIER, ID: 0, Message: .MESSAGE}' 2>/dev/null | paste -sd, -)
  if [ -z "$ERRORS_JSON" ]; then ERRORS_JSON=""; fi

  NETWORK_JSON=$(cat /proc/net/dev | tail -n +3 | awk '{printf "{\"Name\": \"%s\", \"Received\": %s, \"Sent\": %s},", substr($1, 1, length($1)-1), $2, $10}' | sed 's/,$//')

  SERVICES_JSON=""
  if [ ! -z "$WATCHED_SERVICES" ]; then
      SERVICES_JSON=$(echo "$WATCHED_SERVICES" | tr ',' '\n' | while read srv; do
          if [ ! -z "$srv" ]; then
              STATUS=$(systemctl is-active "$srv" 2>/dev/null || echo "Not Found")
              printf "{\"Name\": \"%s\", \"Status\": \"%s\"}," "$srv" "$STATUS"
          fi
      done | sed 's/,$//')
  fi

  TCP_JSON=$(ss -ant | tail -n +2 | awk '{print $1}' | sort | uniq -c | awk '{printf "{\"State\": \"%s\", \"Count\": %s},", $2, $1}' | sed 's/,$//')

  TOPO_JSON=$(ss -antH 2>/dev/null | awk '{split($4,a,":"); split($5,b,":"); if(b[1] != "" && b[1] != "*" && b[1] != "0.0.0.0" && a[1] != "" && b[1] != "127.0.0.1") printf "{\"LocalIP\": \"%s\", \"LocalPort\": %s, \"RemoteIP\": \"%s\", \"RemotePort\": %s, \"State\": \"%s\"},", a[1], (a[2]?a[2]:0), b[1], (b[2]?b[2]:0), $1}' | head -n 50 | sed 's/,$//')

  DOCKER_JSON=""
  if command -v docker &> /dev/null; then
      DOCKER_JSON=$(docker stats --no-stream --format "{\"ID\": \"{{.ID}}\", \"Name\": \"{{.Name}}\", \"CPUPerc\": \"{{.CPUPerc}}\", \"MemUsage\": \"{{.MemUsage}}\"}" 2>/dev/null | sed 's/\%//g' | tr '\n' ',' | sed 's/,$//')
  fi

  cat <<EOF > /tmp/monitoring_payload.json
{
  "osType": "Linux",
  "hostname": "$HOSTNAME",
  "totalRam": $TOTAL_RAM_MB,
  "cpuModel": "$CPU_MODEL",
  "timestamp": "$TIMESTAMP",
  "cpuPercent": $CPU_PERCENT,
  "ramPercent": $RAM_PERCENT,
  "freeRamMb": $FREE_RAM_MB,
  "disks": [$DISKS_JSON],
  "topUsers": [$USERS_JSON],
  "errors": [$ERRORS_JSON],
  "network": [$NETWORK_JSON],
  "services": [$SERVICES_JSON],
  "tcpConnections": [$TCP_JSON],
  "networkTopology": [$TOPO_JSON],
  "dockerContainers": [$DOCKER_JSON]
}
EOF

  RESPONSE=$(curl -s -X POST "$SERVER_URL/api/metrics" -H "Content-Type: application/json" -H "x-api-key: $API_KEY" -d @/tmp/monitoring_payload.json)
  
  if echo "$RESPONSE" | grep -q 'success'; then
      echo "[$TIMESTAMP] Metrics successfully dispatched."
      
      NEW_INTERVAL=$(echo "$RESPONSE" | grep -o '\(pollingInterval"\s*:\s*\)[0-9]*' | grep -o '[0-9]*')
      if [ ! -z "$NEW_INTERVAL" ] && [ "$NEW_INTERVAL" != "$INTERVAL_MINUTES" ]; then
          echo "Server requested polling interval change: $NEW_INTERVAL min."
          INTERVAL_MINUTES="$NEW_INTERVAL"
      fi

      NEW_SERVICES=$(echo "$RESPONSE" | grep -o '"watchedServices":\[[^]]*\]' | grep -o '"[^"]*"' | grep -v 'watchedServices' | tr '\n' ',' | sed 's/"//g' | sed 's/,$//')
      if [ "$NEW_SERVICES" != "$WATCHED_SERVICES" ]; then
          WATCHED_SERVICES="$NEW_SERVICES"
      fi
  else
      echo "Failed to send metrics. Response: $RESPONSE"
  fi

  sleep $(($INTERVAL_MINUTES * 60))
done
