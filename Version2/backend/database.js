const Database = require('better-sqlite3');
const path = require('path');
const bcrypt = require('bcryptjs');

const dbPath = path.join(__dirname, 'monitoring.db');
const db = new Database(dbPath);

// Initialize Database Schema
function initDB() {
    db.exec(`
        CREATE TABLE IF NOT EXISTS servers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            hostname TEXT UNIQUE,
            os_type TEXT DEFAULT 'Windows',
            total_ram REAL,
            cpu_model TEXT,
            api_key TEXT UNIQUE,
            polling_interval INTEGER DEFAULT 1,
            last_seen DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE,
            password_hash TEXT,
            role TEXT DEFAULT 'admin'
        );

        CREATE TABLE IF NOT EXISTS network_metrics (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            server_id INTEGER,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            interface_name TEXT,
            rx_bytes REAL,
            tx_bytes REAL,
            FOREIGN KEY(server_id) REFERENCES servers(id)
        );

        CREATE TABLE IF NOT EXISTS tracked_services (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            server_id INTEGER,
            service_name TEXT,
            FOREIGN KEY(server_id) REFERENCES servers(id)
        );

        CREATE TABLE IF NOT EXISTS service_status (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            server_id INTEGER,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            service_name TEXT,
            status TEXT,
            FOREIGN KEY(server_id) REFERENCES servers(id)
        );

        CREATE TABLE IF NOT EXISTS tcp_connections (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            server_id INTEGER,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            state TEXT,
            count INTEGER,
            FOREIGN KEY(server_id) REFERENCES servers(id)
        );

        CREATE TABLE IF NOT EXISTS alerts_config (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            server_id INTEGER,
            metric_type TEXT,
            threshold_value REAL,
            condition TEXT,
            email_notify BOOLEAN DEFAULT 0,
            FOREIGN KEY(server_id) REFERENCES servers(id)
        );

        CREATE TABLE IF NOT EXISTS metrics (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            server_id INTEGER,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            cpu_percent REAL,
            ram_percent REAL,
            free_ram_mb REAL,
            FOREIGN KEY(server_id) REFERENCES servers(id)
        );

        CREATE TABLE IF NOT EXISTS disk_metrics (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            server_id INTEGER,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            drive_letter TEXT,
            size_gb REAL,
            free_gb REAL,
            used_percent REAL,
            FOREIGN KEY(server_id) REFERENCES servers(id)
        );

        CREATE TABLE IF NOT EXISTS active_users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            server_id INTEGER,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            username TEXT,
            cpu_impact REAL,
            ram_mb REAL,
            FOREIGN KEY(server_id) REFERENCES servers(id)
        );

        CREATE TABLE IF NOT EXISTS event_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            server_id INTEGER,
            timestamp DATETIME,
            log_type TEXT,
            source TEXT,
            event_id INTEGER,
            message TEXT,
            FOREIGN KEY(server_id) REFERENCES servers(id)
        );

        CREATE TABLE IF NOT EXISTS active_alerts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            server_id INTEGER,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            alert_type TEXT,
            message TEXT,
            resolved BOOLEAN DEFAULT 0,
            FOREIGN KEY(server_id) REFERENCES servers(id)
        );

        CREATE TABLE IF NOT EXISTS containers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            server_id INTEGER,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            container_id TEXT,
            name TEXT,
            cpu_percent REAL,
            mem_usage TEXT,
            FOREIGN KEY(server_id) REFERENCES servers(id)
        );

        CREATE TABLE IF NOT EXISTS network_topology (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            server_id INTEGER,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            local_ip TEXT,
            local_port INTEGER,
            remote_ip TEXT,
            remote_port INTEGER,
            state TEXT,
            FOREIGN KEY(server_id) REFERENCES servers(id)
        );
    `);
    
    // Schema migration for existing deployment
    try {
        db.exec("ALTER TABLE servers ADD COLUMN os_type TEXT DEFAULT 'Windows'");
        console.log("Migration: Added os_type to servers table.");
    } catch(e) { /* Column already exists */ }
    
    try {
        db.exec("ALTER TABLE servers ADD COLUMN api_key TEXT");
        console.log("Migration: Added api_key to servers table.");
    } catch(e) { /* Column already exists */ }

    try {
        db.exec("ALTER TABLE servers ADD COLUMN polling_interval INTEGER DEFAULT 1");
        console.log("Migration: Added polling_interval to servers table.");
    } catch(e) { /* Column already exists */ }
    
    // Seed default admin user
    const userCount = db.prepare("SELECT count(*) as count FROM users WHERE username = 'admin'").get().count;
    if (userCount === 0) {
        const hash = bcrypt.hashSync('admin', 10);
        db.prepare("INSERT INTO users (username, password_hash, role) VALUES ('admin', ?, 'admin')").run(hash);
        console.log("Migration: Seeded default admin user.");
    }

    console.log("Database schema initialized.");
}

initDB();

module.exports = db;
