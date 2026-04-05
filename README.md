<div align="center">
  <h1>🛡️ Centralized Fleet Monitoring System</h1>
  <p>An enterprise-grade, cross-platform telemetry and server health monitoring dashboard built with React, Node.js, and SQLite.</p>
</div>

---

## ✨ Features
This project provides a "single pane of glass" view for your entire infrastructure, featuring highly scalable, cross-platform agents.

- **Cross-Platform Agents**: Native, dependency-free polling scripts for both `Windows (PowerShell)` and `Linux (Bash)`.
- **Dynamic Pre-Registration**: Onboard new servers securely via uniquely generated API Keys directly from the dashboard.
- **Critical Daemon Status**: Specify specific critical applications (`nginx`, `IIS`, `w3svc`, `docker`) per server and get live running status via `systemctl` or `Get-Service`.
- **Network Traffic & TCP States**: Deep network inspection tracking bandwidth (Tx/Rx) and raw TCP connection states (ESTABLISHED, LISTEN, TIME_WAIT).
- **Over-The-Air Configs**: Administratively alter polling intervals or modify tracked daemons via the dashboard, and the agents will pull the new configuration asynchronously.
- **Top Resources & Errors**: Automatically streams the highest RAM/CPU consuming processes and native System event errors (`journalctl` and `EventViewer`).

---

## 🛠️ Tech Stack
- **Frontend**: React, Vite, Chart.js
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
docker-compose up --build -d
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
1. Log in to the UI using the default administrator credentials (if implemented natively).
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
For optimized performance, the backend runs an internal automatic Cron job that seamlessly drops polling metrics and event logs older than **30 Days**. Your database will inherently scale without manually filling up the drive space. 
