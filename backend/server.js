const express = require('express');
const cors = require('cors');
const path = require('path');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const db = require('./database');
const app = express();
const PORT = 4000;
const JWT_SECRET = 'super-secret-dashboard-key-123';

app.use(cors());
app.use(express.json());

// Auth Middleware
const requireAuth = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) return res.status(401).json({ error: "Unauthorized" });
    
    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) return res.status(403).json({ error: "Forbidden" });
        req.user = user;
        next();
    });
};

app.post('/api/auth', (req, res) => {
    const { username, password } = req.body;
    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });
    
    if (bcrypt.compareSync(password, user.password_hash)) {
        const token = jwt.sign({ username: user.username, role: user.role }, JWT_SECRET, { expiresIn: '24h' });
        res.json({ token });
    } else {
        res.status(401).json({ error: 'Invalid credentials' });
    }
});

// Agent Download Route
app.get('/api/download/agent/:os', (req, res) => {
    const osType = req.params.os;
    let filePath = '';
    if (osType === 'windows') {
        filePath = path.join(__dirname, '../agent/Agent.ps1');
    } else if (osType === 'linux') {
        filePath = path.join(__dirname, '../agent/Agent.sh');
    } else {
        return res.status(400).json({ error: 'Unknown OS type' });
    }
    res.download(filePath);
});

// API: Pre-Register New Server
app.post('/api/server/new', requireAuth, (req, res) => {
    const { hostname, os_type } = req.body;
    const newApiKey = crypto.randomBytes(16).toString('hex');
    try {
        db.prepare('INSERT INTO servers (hostname, os_type, api_key) VALUES (?, ?, ?)').run(hostname, os_type, newApiKey);
        res.json({ hostname, api_key: newApiKey });
    } catch (e) {
        if (e.message.includes('UNIQUE')) {
            res.status(400).json({ error: "Hostname already exists." });
        } else {
            res.status(500).json({ error: e.message });
        }
    }
});

// API: Agent pushes metrics
app.post('/api/metrics', (req, res) => {
    const apiKey = req.headers['x-api-key'];
    if (!apiKey) return res.status(401).json({ error: "Missing x-api-key header" });

    const serverInfo = db.prepare('SELECT * FROM servers WHERE api_key = ?').get(apiKey);
    if (!serverInfo) return res.status(401).json({ error: "Invalid API Key" });

    const data = req.body;
    
    // 1. Update Server Profile
    const stmtServer = db.prepare(`
        UPDATE servers SET
            os_type = ?,
            total_ram = ?, 
            cpu_model = ?,
            last_seen = datetime('now')
        WHERE id = ?
    `);
    stmtServer.run(data.osType || "Windows", data.totalRam || 0, data.cpuModel || "Unknown", serverInfo.id);
    
    // Get server_id
    const serverId = serverInfo.id;

    // 2. Insert Core Metrics
    db.prepare('INSERT INTO metrics (server_id, timestamp, cpu_percent, ram_percent, free_ram_mb) VALUES (?, ?, ?, ?, ?)')
      .run(serverId, data.timestamp, data.cpuPercent, data.ramPercent, data.freeRamMb);

    // 3. Insert Disks
    const stmtDisk = db.prepare('INSERT INTO disk_metrics (server_id, timestamp, drive_letter, size_gb, free_gb, used_percent) VALUES (?, ?, ?, ?, ?, ?)');
    for (const disk of data.disks || []) {
        stmtDisk.run(serverId, data.timestamp, disk.DeviceID, disk.SizeGB, disk.FreeGB, disk.UsedPercent);
    }

    // 4. Insert Users
    const stmtUser = db.prepare('INSERT INTO active_users (server_id, timestamp, username, cpu_impact, ram_mb) VALUES (?, ?, ?, ?, ?)');
    for (const user of data.topUsers || []) {
        stmtUser.run(serverId, data.timestamp, user.Username, user.CPU, user.RAM);
    }

    // 5. Insert Errors
    const stmtError = db.prepare('INSERT INTO event_logs (server_id, timestamp, log_type, source, event_id, message) VALUES (?, ?, ?, ?, ?, ?)');
    for (const err of data.errors || []) {
        stmtError.run(serverId, data.timestamp, err.Log, err.Source, err.ID, err.Message);
    }
    
    // 6. Insert Network Metrics
    const stmtNet = db.prepare('INSERT INTO network_metrics (server_id, timestamp, interface_name, rx_bytes, tx_bytes) VALUES (?, ?, ?, ?, ?)');
    for (const net of data.network || []) {
        stmtNet.run(serverId, data.timestamp, net.Name, net.Received, net.Sent);
    }
    
    // 7. Insert Service Status
    const stmtSrv = db.prepare('INSERT INTO service_status (server_id, timestamp, service_name, status) VALUES (?, ?, ?, ?)');
    for (const srv of data.services || []) {
        stmtSrv.run(serverId, data.timestamp, srv.Name, srv.Status);
    }

    // 8. Insert TCP Connections
    const stmtTcp = db.prepare('INSERT INTO tcp_connections (server_id, timestamp, state, count) VALUES (?, ?, ?, ?)');
    for (const tcp of data.tcpConnections || []) {
        stmtTcp.run(serverId, data.timestamp, tcp.State, tcp.Count);
    }

    // Get watched services to send back
    const watchedServicesRow = db.prepare('SELECT service_name FROM tracked_services WHERE server_id = ?').all(serverId);
    const watchedServices = watchedServicesRow.map(r => r.service_name);

    res.status(200).json({ 
        status: 'success', 
        message: 'Metrics aggregated.',
        pollingInterval: serverInfo.polling_interval || 1,
        watchedServices: watchedServices
    });
});

// API: Get Dashboard Overview
app.get('/api/fleet', requireAuth, (req, res) => {
    const servers = db.prepare(`
        SELECT s.*, m.cpu_percent, m.ram_percent 
        FROM servers s
        LEFT JOIN (
            SELECT server_id, MAX(timestamp) as max_ts FROM metrics GROUP BY server_id
        ) latest ON s.id = latest.server_id
        LEFT JOIN metrics m ON m.server_id = latest.server_id AND m.timestamp = latest.max_ts
    `).all();
    res.json(servers);
});

// API: Get Specific Server Info
app.get('/api/server/:id/history', requireAuth, (req, res) => {
    const serverId = req.params.id;
    const { start, end } = req.query;

    let historyQuery = 'SELECT * FROM metrics WHERE server_id = ?';
    let params = [serverId];

    if (start && end) {
        historyQuery += ' AND timestamp >= ? AND timestamp <= ?';
        params.push(start, end);
    }
    historyQuery += ' ORDER BY timestamp ASC LIMIT 5000';

    const history = db.prepare(historyQuery).all(...params);
    const disks = db.prepare('SELECT * FROM disk_metrics WHERE server_id = ? AND timestamp = (SELECT MAX(timestamp) FROM disk_metrics WHERE server_id = ?)').all(serverId, serverId);
    const users = db.prepare('SELECT * FROM active_users WHERE server_id = ? AND timestamp = (SELECT MAX(timestamp) FROM active_users WHERE server_id = ?) ORDER BY ram_mb DESC LIMIT 10').all(serverId, serverId);
    const errors = db.prepare('SELECT * FROM event_logs WHERE server_id = ? ORDER BY timestamp DESC LIMIT 20').all(serverId);
    const network = db.prepare('SELECT * FROM network_metrics WHERE server_id = ? AND timestamp = (SELECT MAX(timestamp) FROM network_metrics WHERE server_id = ?)').all(serverId, serverId);
    const services = db.prepare('SELECT * FROM service_status WHERE server_id = ? AND timestamp = (SELECT MAX(timestamp) FROM service_status WHERE server_id = ?)').all(serverId, serverId);
    const tcp = db.prepare('SELECT state, SUM(count) as count FROM tcp_connections WHERE server_id = ? AND timestamp = (SELECT MAX(timestamp) FROM tcp_connections WHERE server_id = ?) GROUP BY state').all(serverId, serverId);
    
    const tracked_services = db.prepare('SELECT service_name FROM tracked_services WHERE server_id = ?').all(serverId).map(r => r.service_name);

    res.json({ history, disks, users, errors, network, services, tcp, tracked_services });
});

// API: Global Logs Search
app.get('/api/logs', requireAuth, (req, res) => {
    const limit = parseInt(req.query.limit) || 100;
    const logs = db.prepare(`
        SELECT e.*, s.hostname 
        FROM event_logs e 
        JOIN servers s ON e.server_id = s.id 
        ORDER BY e.timestamp DESC 
        LIMIT ?
    `).all(limit);
    res.json(logs);
});

// API: Update Server Config
app.post('/api/server/:id/config', requireAuth, (req, res) => {
    const serverId = req.params.id;
    const { polling_interval, tracked_services } = req.body;
    
    if (polling_interval) {
        db.prepare('UPDATE servers SET polling_interval = ? WHERE id = ?').run(polling_interval, serverId);
    }
    
    if (tracked_services !== undefined) {
        db.prepare('DELETE FROM tracked_services WHERE server_id = ?').run(serverId);
        const stmt = db.prepare('INSERT INTO tracked_services (server_id, service_name) VALUES (?, ?)');
        for (const srv of tracked_services) {
            if (srv.trim()) stmt.run(serverId, srv.trim());
        }
    }
    
    res.json({ status: 'success' });
});

// API: Delete Server
app.delete('/api/server/:id', requireAuth, (req, res) => {
    const serverId = req.params.id;
    try {
        db.prepare('DELETE FROM metrics WHERE server_id = ?').run(serverId);
        db.prepare('DELETE FROM disk_metrics WHERE server_id = ?').run(serverId);
        db.prepare('DELETE FROM active_users WHERE server_id = ?').run(serverId);
        db.prepare('DELETE FROM event_logs WHERE server_id = ?').run(serverId);
        db.prepare('DELETE FROM network_metrics WHERE server_id = ?').run(serverId);
        db.prepare('DELETE FROM service_status WHERE server_id = ?').run(serverId);
        db.prepare('DELETE FROM tcp_connections WHERE server_id = ?').run(serverId);
        db.prepare('DELETE FROM tracked_services WHERE server_id = ?').run(serverId);
        db.prepare('DELETE FROM alerts_config WHERE server_id = ?').run(serverId);
        db.prepare('DELETE FROM servers WHERE id = ?').run(serverId);
        res.json({ status: 'success' });
    } catch(err) {
        res.status(500).json({ error: err.message });
    }
});

// API: Generate New API Key
app.post('/api/server/:id/apikey', requireAuth, (req, res) => {
    const serverId = req.params.id;
    const newApiKey = crypto.randomBytes(16).toString('hex');
    db.prepare('UPDATE servers SET api_key = ? WHERE id = ?').run(newApiKey, serverId);
    res.json({ api_key: newApiKey });
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Monitoring backend running on http://0.0.0.0:${PORT}`);
});

// Data Retention Cron (Every hour)
setInterval(() => {
    db.prepare("DELETE FROM metrics WHERE timestamp < datetime('now', '-30 days')").run();
    db.prepare("DELETE FROM disk_metrics WHERE timestamp < datetime('now', '-30 days')").run();
    db.prepare("DELETE FROM active_users WHERE timestamp < datetime('now', '-30 days')").run();
    db.prepare("DELETE FROM event_logs WHERE timestamp < datetime('now', '-30 days')").run();
    db.prepare("DELETE FROM network_metrics WHERE timestamp < datetime('now', '-30 days')").run();
    db.prepare("DELETE FROM service_status WHERE timestamp < datetime('now', '-30 days')").run();
    db.prepare("DELETE FROM tcp_connections WHERE timestamp < datetime('now', '-30 days')").run();
    console.log("Ran data retention cleanup.");
}, 60 * 60 * 1000);
