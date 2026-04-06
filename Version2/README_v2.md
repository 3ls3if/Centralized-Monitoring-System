<div align="center">
  <h1>🛡️ Centralized Fleet Monitoring System - v2</h1>
  <p>An enterprise-grade, cross-platform telemetry and server health monitoring dashboard built with React, Node.js, and SQLite.</p>
</div>

---

## 🚀 What's New in V2?

The Centralized Monitoring System has been massively upgraded to focus not just on data gathering, but on **proactive insights** and **advanced visualizations**. 

Here are the major changes and new features from the previous version:

### 1. 🚨 Automated Alerting & Notification Engine
Instead of requiring manual dashboard checks, the backend engine now continuously evaluates your telemetry:
- **Threshold Alerts:** Triggers alerts if a server's CPU continuously stays above 90% for 5 minutes.
- **Statistical Anomaly Detection:** Actively measures RAM utilization against a historical standard deviation (2-sigma baseline). Sudden memory leaks are instantly flagged.
- **Active Dashboard Banner:** Alerts instantly pop up in the UI, requiring an administrator to review and "Resolve" them.

### 2. 🕸️ Live Network Topology Mapping
- Agents now inspect all `ESTABLISHED` raw TCP connections and report local/remote port bindings.
- **Topology Map GUI:** The dashboard features a new interactive, physics-based, force-directed graph (via `react-force-graph-2d`) that beautifully visualizes the network traffic flow and connections between your nodes.

### 3. 🐳 Docker Container & App-Level Monitoring
- Both Bash and PowerShell agents now automatically detect if the docker engine socket is present.
- If Docker is running, the agents dynamically aggregate the CPU, RAM, and state of all running containers and send it upstream to be viewed directly within the centralized server details module.

### 4. 🔍 Splunk-Lite Log Aggregator
- The Global Event Logs tab now features a blazing-fast full-text search capability. 
- You can query global logs across all historical windows and all servers to instantly grep for specific error footprints (e.g. searching "Timeout" or "Nginx" across 1,000 servers simultaneously).

### 5. 🌡️ Fleet Heatmaps
- A brand new `Fleet Heatmap` visual paradigm allows administrators to gaze at a sea of block tiles representing their servers. 
- Tiles dynamically transition from Green (Good/Healthy) -> Yellow (High Load) -> Red (Critical/Offline) allowing a bird's eye view of infrastructure load balancing.

---

## ✨ Core Features
- **Cross-Platform Agents**: Native, dependency-free polling scripts for both `Windows (PowerShell)` and `Linux (Bash)`.
- **Dynamic Pre-Registration**: Onboard new servers securely via uniquely generated API Keys directly from the dashboard.
- **Critical Daemon Status**: Specify specific critical applications (`nginx`, `IIS`, `w3svc`, `docker`) per server and get live running status via `systemctl` or `Get-Service`.
- **Over-The-Air Configs**: Administratively alter polling intervals or modify tracked daemons via the dashboard, and the agents will pull the new configuration asynchronously.

---

## 🛠️ Tech Stack
- **Frontend**: React, Vite, Chart.js, React Force Graph 2D, Lucide
- **Backend**: Node.js, Express, better-sqlite3 (SQLite)
- **Authentication**: JWT, bcryptjs
- **Agents**: PowerShell Core & Bash

---

## 🚀 Quick Deploy (Docker Recommended)
We recommend running the Centralized Dashboard using Docker and Docker Compose for secure production isolation.

### 1. Requirements
- Docker
- Docker Compose

### 2. Up & Running
Ensure you are in the root directory, then simply build and detach:
```bash
docker-compose -f docker-compose-v2.yml up --build -d
```
- The frontend dashboard will instantly be available at **`http://localhost:80`** (or your server's IP address).
- The REST API will be securely proxy-bound locally over `4000` via NGINX.
- The `monitoring.db` SQLite database is mounted as a local volume bound to `./backend/monitoring.db` for complete persistence.

---

## 💻 Local Developer Mode
If you prefer running the stack natively via Node for development:

**1. Start Backend Server**
```bash
cd backend
npm install
node server.js
```

**2. Start Frontend UI**
```bash
cd frontend
npm install
npm run dev
```

---

## 🛡️ Agent Deployment Workflow

Once your dashboard is live:
1. Log in to the UI using the default administrator credentials (`admin` / `admin`).
2. Navigate to the **Configurations** tab.
3. Choose **"Pre-Register New Server"**, provide a Hostname and select the Operating System, and **copy the generated API Key**.
4. Download the corresponding OS Agent script using the Sidebar buttons on the bottom left of the UI.
5. Deploy the script to your server using the generated API Key:

**Windows (PowerShell)**:
```powershell
.\Agent.ps1 -ApiKey "YOUR_GENERATED_API_KEY" -Url "http://<YOUR_DASHBOARD_IP>:4000"
```

**Linux (Bash)**:
```bash
bash Agent.sh --api-key "YOUR_GENERATED_API_KEY" --url "http://<YOUR_DASHBOARD_IP>:4000"
```

*Note: You can easily daemonize the bash script using `systemd` or set the PowerShell script to run as a Background Job.*

---

## 🛡️ Data Retention
For optimized performance, the backend runs an internal automatic Cron job that seamlessly drops polling metrics and event logs older than **30 Days**. The new v2 dynamic telemetry elements (Docker containers, active TCP paths) are aggressively pruned at **7 Days**. Your database will inherently scale without manually filling up the drive space. 
