import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Activity, Server as ServerIcon, Download, Settings, FileText, LogOut, CheckCircle, XCircle, Network, Grid, Bell, Package, Search, Map } from 'lucide-react';
import NetworkTopology from './NetworkTopology';
import {
  Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend, Filler
} from 'chart.js';
import { Line } from 'react-chartjs-2';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend, Filler);

const API_BASE = import.meta.env.PROD ? '/api' : 'http://localhost:4000/api';

const WindowsIcon = () => (
  <svg width="24" height="24" viewBox="0 0 88 88" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M0 12.402L35.687 7.424v34.424H0V12.402zM39.73 6.84L88 0v41.68H39.73V6.84zM0 45.941h35.687v34.28L0 75.385V45.941zM39.73 45.941H88V88l-48.27-6.953V45.941z" fill="#00ADEF"/>
  </svg>
);

const LinuxIcon = () => (
  <div style={{ fontSize: '20px', lineHeight: '24px', filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.2))'}}>🐧</div>
);

const getOsIcon = (os_type) => {
    if (os_type === 'Linux') return <LinuxIcon />;
    if (os_type === 'Windows') return <WindowsIcon />;
    return <ServerIcon color="var(--primary)" size={24} />;
};

function App() {
  const [sessionToken, setSessionToken] = useState(localStorage.getItem('token'));
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');

  const [activeTab, setActiveTab] = useState('dashboard');
  
  const [servers, setServers] = useState([]);
  const [selectedServer, setSelectedServer] = useState(null);
  const [history, setHistory] = useState([]);
  const [disks, setDisks] = useState([]);
  const [users, setUsers] = useState([]);
  const [errors, setErrors] = useState([]);
  const [network, setNetwork] = useState([]);
  const [services, setServices] = useState([]);
  const [tcpConnections, setTcpConnections] = useState([]);
  const [trackedServicesList, setTrackedServicesList] = useState([]);
  const [globalLogs, setGlobalLogs] = useState([]);

  const [alerts, setAlerts] = useState([]);
  const [topology, setTopology] = useState([]);
  const [containers, setContainers] = useState([]);
  const [logSearchQuery, setLogSearchQuery] = useState('');

  // Config State
  const [intervals, setIntervals] = useState({});
  const [trackedServicesInput, setTrackedServicesInput] = useState({});
  const [newHostname, setNewHostname] = useState('');
  const [newOsType, setNewOsType] = useState('Linux');
  const [newKeyDisplay, setNewKeyDisplay] = useState(null);
  
  const [filterStart, setFilterStart] = useState('');
  const [filterEnd, setFilterEnd] = useState('');

  const authHeaders = { headers: { Authorization: `Bearer ${sessionToken}` } };

  useEffect(() => {
    if (!sessionToken) return;
    fetchFleet();
    fetchAlerts();
    const interval = setInterval(() => {
        fetchFleet();
        fetchAlerts();
    }, 5000);
    return () => clearInterval(interval);
  }, [sessionToken]);

  useEffect(() => {
    if (activeTab === 'logs') fetchLogs();
    if (activeTab === 'topology') fetchTopology();
  }, [activeTab, logSearchQuery]);

  const handleLogin = async (e) => {
    e.preventDefault();
    try {
      const res = await axios.post(`${API_BASE}/auth`, { username: loginUser, password: loginPass });
      setSessionToken(res.data.token);
      localStorage.setItem('token', res.data.token);
    } catch (err) {
      alert("Invalid credentials.");
    }
  };

  const handleLogout = () => {
    setSessionToken(null);
    localStorage.removeItem('token');
    setServers([]);
  };

  const fetchFleet = async () => {
    try {
      const res = await axios.get(`${API_BASE}/fleet`, authHeaders);
      setServers(res.data);
    } catch (err) {
      if (err.response?.status === 401 || err.response?.status === 403) handleLogout();
    }
  };

  const fetchAlerts = async () => {
    try {
      const res = await axios.get(`${API_BASE}/alerts`, authHeaders);
      setAlerts(res.data);
    } catch (err) {}
  };

  const resolveAlert = async (id) => {
    try {
      await axios.post(`${API_BASE}/alerts/${id}/resolve`, {}, authHeaders);
      fetchAlerts();
    } catch (err) {}
  };

  const fetchTopology = async () => {
    try {
      const res = await axios.get(`${API_BASE}/topology`, authHeaders);
      setTopology(res.data);
    } catch (err) {}
  };

  const fetchLogs = async () => {
    try {
      const res = await axios.get(`${API_BASE}/logs?q=${encodeURIComponent(logSearchQuery)}`, authHeaders);
      setGlobalLogs(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchServerHistory = async (id, start = '', end = '') => {
    try {
      let url = `${API_BASE}/server/${id}/history`;
      if (start && end) {
        const startSql = start.replace('T', ' ') + ':00';
        const endSql = end.replace('T', ' ') + ':59';
        url += `?start=${encodeURIComponent(startSql)}&end=${encodeURIComponent(endSql)}`;
      }
      const res = await axios.get(url, authHeaders);
      setHistory(res.data.history || []);
      setDisks(res.data.disks || []);
      setUsers(res.data.users || []);
      setErrors(res.data.errors || []);
      setNetwork(res.data.network || []);
      setServices(res.data.services || []);
      setTcpConnections(res.data.tcp || []);
      setTrackedServicesList(res.data.tracked_services || []);
      
      try {
          const resCont = await axios.get(`${API_BASE}/server/${id}/containers`, authHeaders);
          setContainers(resCont.data || []);
      } catch (err) {}

      const serverDetails = servers.find(s => s.id === id);
      setSelectedServer(serverDetails);
      setActiveTab('dashboard');
    } catch (err) {
      console.error("Failed to fetch server history");
    }
  };
  
  const generateApiKey = async (id) => {
     if (!window.confirm("Generating a new API Key will disconnect the current agent until it is updated. Continue?")) return;
     try {
       const res = await axios.post(`${API_BASE}/server/${id}/apikey`, {}, authHeaders);
       setNewKeyDisplay({ hostname: servers.find(s=>s.id===id)?.hostname || 'Server', key: res.data.api_key });
       fetchFleet();
     } catch (err) {
       console.error("Failed to generate API Key", err);
     }
  };

  const updatePollingInterval = async (id) => {
     const val = intervals[id] || 1;
     try {
       await axios.post(`${API_BASE}/server/${id}/config`, { polling_interval: parseInt(val) }, authHeaders);
       alert("Polling interval updated successfully! The agent will apply this setting on its next check-in.");
       fetchFleet();
     } catch (err) {
       console.error(err);
     }
  };

  const updateTrackedServices = async (id) => {
    const srvs = trackedServicesInput[id];
    if (srvs === undefined) return;
    const array = srvs.split(',').map(s => s.trim()).filter(Boolean);
    try {
      await axios.post(`${API_BASE}/server/${id}/config`, { tracked_services: array }, authHeaders);
      alert("Tracked services updated! The agent will adjust its watchers.");
    } catch(err) {
      console.error(err);
    }
  };

  const preRegisterServer = async (e) => {
    e.preventDefault();
    if (!newHostname) return;
    try {
      const res = await axios.post(`${API_BASE}/server/new`, { hostname: newHostname, os_type: newOsType }, authHeaders);
      setNewKeyDisplay({ hostname: newHostname, key: res.data.api_key });
      setNewHostname('');
      fetchFleet();
    } catch(err) {
      alert(err.response?.data?.error || "Registration failed");
    }
  };

  const deleteServer = async (id, hostname) => {
    if (!window.confirm(`Are you absolutely sure you want to permanently delete the server "${hostname}" and ALL its monitoring data?`)) return;
    try {
      await axios.delete(`${API_BASE}/server/${id}`, authHeaders);
      alert('Server deleted successfully.');
      fetchFleet();
    } catch(err) {
      alert(err.response?.data?.error || "Failed to delete server.");
    }
  };

  const isOnline = (lastSeen) => {
    if (!lastSeen) return false;
    // SQLite returns UTC string without 'Z', which causes browsers to parse it as local time. We must append 'Z'.
    const diff = new Date() - new Date(lastSeen + 'Z');
    return diff < 120000; // 2 minutes heartbeat
  };

  const getChartData = () => {
    if (!history.length) return null;
    return {
      labels: history.map(h => new Date(h.timestamp + 'Z').toLocaleTimeString()),
      datasets: [
        {
          label: 'CPU Usage (%)',
          data: history.map(h => h.cpu_percent),
          borderColor: '#3b82f6',
          backgroundColor: 'rgba(59, 130, 246, 0.1)',
          fill: true,
          tension: 0.4
        },
        {
          label: 'RAM Usage (%)',
          data: history.map(h => h.ram_percent),
          borderColor: '#8b5cf6',
          backgroundColor: 'rgba(139, 92, 246, 0.1)',
          fill: true,
          tension: 0.4
        }
      ]
    };
  };

  if (!sessionToken) {
     return (
      <div className="app-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', background: 'var(--bg)' }}>
        <div className="card" style={{ maxWidth: '400px', width: '100%', textAlign: 'center' }}>
          <h2 style={{ marginBottom: '2rem' }}>Dashboard Login</h2>
          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <input type="text" placeholder="Username" value={loginUser} onChange={e => setLoginUser(e.target.value)} style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--border)', background: 'rgba(0,0,0,0.2)', color: 'white', fontSize: '1rem' }} />
            <input type="password" placeholder="Password" value={loginPass} onChange={e => setLoginPass(e.target.value)} style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--border)', background: 'rgba(0,0,0,0.2)', color: 'white', fontSize: '1rem' }} />
            <button type="submit" className="btn" style={{ justifyContent: 'center' }}>Login</button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--bg)', color: 'var(--text)' }}>
      {/* Sidebar */}
      <aside style={{ width: '260px', background: 'rgba(30, 41, 59, 0.95)', borderRight: '1px solid var(--border)', padding: '1.5rem', display: 'flex', flexDirection: 'column' }}>
        <h2 style={{ color: 'var(--primary)', marginBottom: '2rem', display: 'flex', alignItems: 'center', gap: '0.8rem', fontSize: '1.4rem' }}>
          <Activity size={28}/> Monitor v2
        </h2>
        
        <nav style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', flexGrow: 1 }}>
          <button className="btn" onClick={() => { setActiveTab('dashboard'); setSelectedServer(null); }} style={{ justifyContent: 'flex-start', background: activeTab === 'dashboard' && !selectedServer ? 'var(--primary)' : 'transparent', border: 'none', color: activeTab === 'dashboard' && !selectedServer ? '#fff' : 'var(--text-muted)' }}>
            <ServerIcon size={18} /> Fleet Dashboard
          </button>
          <button className="btn" onClick={() => { setActiveTab('heatmap'); setSelectedServer(null); }} style={{ justifyContent: 'flex-start', background: activeTab === 'heatmap' ? 'var(--primary)' : 'transparent', border: 'none', color: activeTab === 'heatmap' ? '#fff' : 'var(--text-muted)' }}>
            <Grid size={18} /> Fleet Heatmap
          </button>
          <button className="btn" onClick={() => { setActiveTab('topology'); setSelectedServer(null); }} style={{ justifyContent: 'flex-start', background: activeTab === 'topology' ? 'var(--primary)' : 'transparent', border: 'none', color: activeTab === 'topology' ? '#fff' : 'var(--text-muted)' }}>
            <Network size={18} /> Network Topology
          </button>
          <button className="btn" onClick={() => { setActiveTab('logs'); setSelectedServer(null); }} style={{ justifyContent: 'flex-start', background: activeTab === 'logs' ? 'var(--primary)' : 'transparent', border: 'none', color: activeTab === 'logs' ? '#fff' : 'var(--text-muted)' }}>
            <FileText size={18} /> Global Event Logs
          </button>
          <button className="btn" onClick={() => { setActiveTab('config'); setSelectedServer(null); }} style={{ justifyContent: 'flex-start', background: activeTab === 'config' ? 'var(--primary)' : 'transparent', border: 'none', color: activeTab === 'config' ? '#fff' : 'var(--text-muted)' }}>
            <Settings size={18} /> Configurations
          </button>
        </nav>

        <div style={{ marginTop: 'auto', paddingTop: '2rem', borderTop: '1px solid var(--border)' }}>
          <p style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--text-muted)', marginBottom: '1rem' }}>Agent Downloads</p>
          <div style={{ display: 'flex', gap: '0.8rem', flexDirection: 'column', marginBottom: '2rem' }}>
            <a href={`${API_BASE}/download/agent/windows`} className="btn" style={{ fontSize: '0.85rem', justifyContent: 'center', background: 'rgba(255,255,255,0.05)', color: '#fff' }}><Download size={14}/> Windows (.ps1)</a>
            <a href={`${API_BASE}/download/agent/linux`} className="btn" style={{ fontSize: '0.85rem', justifyContent: 'center', background: 'rgba(255,255,255,0.05)', color: '#fff' }}><Download size={14}/> Linux (.sh)</a>
          </div>
          
          <button className="btn" onClick={handleLogout} style={{ width: '100%', justifyContent: 'center', background: 'rgba(239, 68, 68, 0.1)', color: '#ef4444', border: '1px solid rgba(239, 68, 68, 0.4)' }}>
            <LogOut size={16} /> Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main style={{ flexGrow: 1, padding: '2rem 3rem', overflowY: 'auto' }}>
        
        {/* ALERTS SECTION ABOVE FLEET */}
        {activeTab === 'dashboard' && !selectedServer && alerts.length > 0 && (
            <div style={{ marginBottom: '2rem' }}>
               <h3 style={{ margin: '0 0 1rem 0', color: '#f43f5e', display: 'flex', alignItems: 'center', gap: '0.5rem' }}><Bell size={20}/> Active Alerts</h3>
               <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                 {alerts.map(a => (
                     <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem', background: 'rgba(244, 63, 94, 0.1)', border: '1px solid rgba(244, 63, 94, 0.3)', borderRadius: '6px' }}>
                        <div>
                            <strong style={{ color: '#f1f5f9', marginRight: '1rem' }}>{a.hostname}</strong>
                            <span style={{ color: '#f43f5e', marginRight: '1rem', fontWeight: 'bold' }}>[{a.alert_type}]</span>
                            <span style={{ color: 'var(--text-muted)' }}>{a.message}</span>
                        </div>
                        <button className="btn" onClick={() => resolveAlert(a.id)} style={{ padding: '0.4rem 1rem', background: '#f43f5e', color: 'white' }}>Resolve</button>
                     </div>
                 ))}
               </div>
            </div>
        )}

        {/* FLEET DASHBOARD */}
        {activeTab === 'dashboard' && !selectedServer && (
          <div>
            <h1 style={{ marginBottom: '0.5rem' }}>Fleet Overview</h1>
            <p style={{ color: 'var(--text-muted)', marginBottom: '2rem' }}>Real-time cluster telemetry and heartbeat monitoring.</p>
            <div className="grid-fleet">
              {servers.map(server => {
                const online = isOnline(server.last_seen);
                return (
                <div key={server.id} className="card" onClick={() => fetchServerHistory(server.id)} style={{ cursor: 'pointer', position: 'relative', overflow: 'hidden', border: `1px solid ${online ? 'rgba(59, 130, 246, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`, transition: 'border 0.2s' }}>
                  <div style={{ position: 'absolute', top: 0, left: 0, width: '4px', height: '100%', background: online ? '#10b981' : '#f43f5e' }} />
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem'}}>
                      {getOsIcon(server.os_type)}
                      <h3 style={{ margin: 0, fontSize: '1.2rem' }}>{server.hostname}</h3>
                    </div>
                    {online ? <CheckCircle color="#10b981" size={20}/> : <XCircle color="#f43f5e" size={20}/>}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                    <span style={{ color: 'var(--text-muted)' }}>CPU</span>
                    <span style={{ fontWeight: 600 }}>{server.cpu_percent || 0}%</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                    <span style={{ color: 'var(--text-muted)' }}>RAM</span>
                    <span style={{ fontWeight: 600 }}>{server.ram_percent || 0}%</span>
                  </div>
                  <div style={{ fontSize: '0.8rem', color: online ? 'var(--text-muted)' : '#f43f5e', marginTop: '1rem', textAlign: 'right' }}>
                    {online ? `Active` : `Offline (Last seen: ${new Date(server.last_seen + 'Z').toLocaleString()})`}
                  </div>
                </div>
              )})}
              {servers.length === 0 && <div style={{ width: '100%', color: 'var(--text-muted)' }}>No servers connected yet.</div>}
            </div>
          </div>
        )}

        {/* FLEET HEATMAP */}
        {activeTab === 'heatmap' && !selectedServer && (
           <div>
             <h1 style={{ marginBottom: '0.5rem' }}>Fleet Heatmap</h1>
             <p style={{ color: 'var(--text-muted)', marginBottom: '2rem' }}>Visual representation of CPU utilization across the fleet.</p>
             <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '1rem' }}>
                {servers.map(s => {
                    const online = isOnline(s.last_seen);
                    const cpu = s.cpu_percent || 0;
                    const color = !online ? '#334155' : (cpu < 60 ? '#10b981' : (cpu < 85 ? '#eab308' : '#f43f5e'));
                    return (
                        <div key={s.id} onClick={() => fetchServerHistory(s.id)} style={{ padding: '1.5rem', background: color, borderRadius: '8px', cursor: 'pointer', textAlign: 'center', transition: 'transform 0.2s', border: '1px solid rgba(0,0,0,0.2)' }}>
                            <h3 style={{ margin: '0 0 0.5rem 0', color: 'white', textShadow: '0 1px 2px rgba(0,0,0,0.5)' }}>{s.hostname}</h3>
                            <div style={{ fontSize: '1.5rem', fontWeight: 'bold', color: 'white', textShadow: '0 1px 2px rgba(0,0,0,0.5)' }}>{online ? `${cpu}%` : 'Offline'}</div>
                        </div>
                    );
                })}
             </div>
           </div>
        )}

        {/* NETWORK TOPOLOGY */}
        {activeTab === 'topology' && !selectedServer && (
           <div>
             <h1 style={{ marginBottom: '0.5rem' }}>Network Topology</h1>
             <p style={{ color: 'var(--text-muted)', marginBottom: '2rem' }}>Visualizing active network connections across the cluster.</p>
             <NetworkTopology topologyData={topology} servers={servers} />
           </div>
        )}

        {/* SERVER DETAILS */}
        {activeTab === 'dashboard' && selectedServer && (
          <div>
            <button className="btn" onClick={() => setSelectedServer(null)} style={{ marginBottom: '2rem', background: 'rgba(255,255,255,0.05)' }}>
              ← Back to Fleet
            </button>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                  {getOsIcon(selectedServer.os_type)}
                  <h2 style={{ fontSize: '2rem', margin: 0 }}>{selectedServer.hostname}</h2>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem', alignItems: 'flex-end', background: 'rgba(255,255,255,0.02)', padding: '1rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)', flexWrap: 'wrap' }}>
               <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                 <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Start Date/Time (UTC)</label>
                 <input type="datetime-local" value={filterStart} onChange={e=>setFilterStart(e.target.value)} style={{ padding: '0.5rem', background: '#1e293b', border: '1px solid var(--border)', color: 'white', borderRadius: '4px' }} />
               </div>
               <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                 <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>End Date/Time (UTC)</label>
                 <input type="datetime-local" value={filterEnd} onChange={e=>setFilterEnd(e.target.value)} style={{ padding: '0.5rem', background: '#1e293b', border: '1px solid var(--border)', color: 'white', borderRadius: '4px' }} />
               </div>
               <button className="btn" onClick={() => fetchServerHistory(selectedServer.id, filterStart, filterEnd)} style={{ padding: '0.6rem 1.5rem', background: '#3b82f6', color: 'white', height: 'fit-content' }}>
                 Filter
               </button>
               <button className="btn" onClick={() => { setFilterStart(''); setFilterEnd(''); fetchServerHistory(selectedServer.id); }} style={{ padding: '0.6rem 1.5rem', background: 'transparent', border: '1px solid var(--border)', height: 'fit-content' }}>
                 Reset
               </button>
            </div>

            <div className="card" style={{ width: '100%', marginBottom: '2rem', overflowX: 'auto' }}>
              {history.length > 0 ? (
                <div style={{ minWidth: Math.max(800, history.length * 15) + 'px', height: '400px' }}>
                  <Line data={getChartData()} options={{ maintainAspectRatio: false, color: '#f8fafc', plugins: { legend: { labels: { color: '#f8fafc'} } }, scales: { y: { max: 100, ticks: { color: '#94a3b8' } }, x: { ticks: { color: '#94a3b8'} } } }} />
                </div>
              ) : ( <p style={{ color: 'var(--text-muted)' }}>Loading history or no data available for this range...</p> )}
            </div>

            <div className="grid-fleet" style={{ gridTemplateColumns: 'minmax(300px, 1fr) minmax(300px, 1fr) minmax(300px, 1fr)' }}>
              <div className="card">
                 <h3 style={{ borderBottom: '1px solid var(--border)', paddingBottom: '0.8rem', margin: 0, fontSize: '1.1rem' }}>Top Resource Consumers</h3>
                 {users.length > 0 ? (
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse', marginTop: '1rem', fontSize: '0.9rem' }}>
                        <thead><tr><th style={{ padding: '0.5rem', color: 'var(--text-muted)' }}>App / User</th><th style={{ padding: '0.5rem', color: 'var(--text-muted)' }}>RAM</th><th style={{ padding: '0.5rem', color: 'var(--text-muted)' }}>CPU</th></tr></thead>
                        <tbody>
                          {users.map((u, i) => <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}><td style={{ padding: '0.5rem' }}>{u.username}</td><td style={{ padding: '0.5rem' }}>{u.ram_mb} MB</td><td style={{ padding: '0.5rem' }}>{u.cpu_impact}%</td></tr>)}
                        </tbody>
                      </table>
                    </div>
                 ) : <p style={{ color: 'var(--text-muted)' }}>No application data saved.</p>}
              </div>

              <div className="card">
                 <h3 style={{ borderBottom: '1px solid var(--border)', paddingBottom: '0.8rem', margin: 0, fontSize: '1.1rem' }}>Storage & Disks</h3>
                 {disks.length > 0 ? (
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse', marginTop: '1rem', fontSize: '0.9rem' }}>
                        <thead><tr><th style={{ padding: '0.5rem', color: 'var(--text-muted)' }}>Drive</th><th style={{ padding: '0.5rem', color: 'var(--text-muted)' }}>Size</th><th style={{ padding: '0.5rem', color: 'var(--text-muted)' }}>Free</th><th style={{ padding: '0.5rem', color: 'var(--text-muted)' }}>Used</th></tr></thead>
                        <tbody>
                          {disks.map((d, i) => <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}><td style={{ padding: '0.5rem' }}>{d.drive_letter || 'N/A'}</td><td style={{ padding: '0.5rem' }}>{d.size_gb} GB</td><td style={{ padding: '0.5rem' }}>{d.free_gb} GB</td><td style={{ padding: '0.5rem' }}>{d.used_percent}%</td></tr>)}
                        </tbody>
                      </table>
                    </div>
                 ) : <p style={{ color: 'var(--text-muted)' }}>No disk data saved.</p>}
              </div>

              <div className="card">
                 <h3 style={{ borderBottom: '1px solid var(--border)', paddingBottom: '0.8rem', margin: 0, fontSize: '1.1rem' }}>Network Interfaces</h3>
                 {network && network.length > 0 ? (
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse', marginTop: '1rem', fontSize: '0.9rem' }}>
                        <thead><tr><th style={{ padding: '0.5rem', color: 'var(--text-muted)' }}>Interface</th><th style={{ padding: '0.5rem', color: 'var(--text-muted)' }}>Rx (Bytes)</th><th style={{ padding: '0.5rem', color: 'var(--text-muted)' }}>Tx (Bytes)</th></tr></thead>
                        <tbody>
                          {network.map((n, i) => <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}><td style={{ padding: '0.5rem' }}>{n.interface_name}</td><td style={{ padding: '0.5rem' }}>{n.rx_bytes}</td><td style={{ padding: '0.5rem' }}>{n.tx_bytes}</td></tr>)}
                        </tbody>
                      </table>
                    </div>
                 ) : <p style={{ color: 'var(--text-muted)' }}>No network data saved.</p>}
              </div>

              {/* Services Table */}
              <div className="card">
                 <h3 style={{ borderBottom: '1px solid var(--border)', paddingBottom: '0.8rem', margin: 0, fontSize: '1.1rem' }}>Critical Services</h3>
                 {services && services.length > 0 ? (
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse', marginTop: '1rem', fontSize: '0.9rem' }}>
                        <thead><tr><th style={{ padding: '0.5rem', color: 'var(--text-muted)' }}>Daemon</th><th style={{ padding: '0.5rem', color: 'var(--text-muted)' }}>Status</th></tr></thead>
                        <tbody>
                          {services.map((s, i) => <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}><td style={{ padding: '0.5rem' }}>{s.service_name}</td><td style={{ padding: '0.5rem' }}><span style={{ color: s.status.toLowerCase() === 'running' || s.status.toLowerCase() == 'active' ? '#10b981' : '#f43f5e', fontWeight: 600 }}>{s.status}</span></td></tr>)}
                        </tbody>
                      </table>
                    </div>
                 ) : <p style={{ color: 'var(--text-muted)' }}>No critical services tracked.</p>}
              </div>

              {/* TCP Connections */}
              <div className="card">
                 <h3 style={{ borderBottom: '1px solid var(--border)', paddingBottom: '0.8rem', margin: 0, fontSize: '1.1rem' }}>TCP Connections</h3>
                 {tcpConnections && tcpConnections.length > 0 ? (
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse', marginTop: '1rem', fontSize: '0.9rem' }}>
                        <thead><tr><th style={{ padding: '0.5rem', color: 'var(--text-muted)' }}>State</th><th style={{ padding: '0.5rem', color: 'var(--text-muted)' }}>Sockets</th></tr></thead>
                        <tbody>
                          {tcpConnections.map((t, i) => <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}><td style={{ padding: '0.5rem' }}>{t.state}</td><td style={{ padding: '0.5rem' }}>{t.count}</td></tr>)}
                        </tbody>
                      </table>
                    </div>
                 ) : <p style={{ color: 'var(--text-muted)' }}>No TCP data.</p>}
              </div>
              
              <div className="card">
                 <h3 style={{ borderBottom: '1px solid var(--border)', paddingBottom: '0.8rem', margin: 0, fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}><Package size={18}/> Docker Containers</h3>
                 {containers && containers.length > 0 ? (
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse', marginTop: '1rem', fontSize: '0.9rem' }}>
                        <thead><tr><th style={{ padding: '0.5rem', color: 'var(--text-muted)' }}>Name</th><th style={{ padding: '0.5rem', color: 'var(--text-muted)' }}>CPU</th><th style={{ padding: '0.5rem', color: 'var(--text-muted)' }}>RAM</th></tr></thead>
                        <tbody>
                          {containers.map((c, i) => <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}><td style={{ padding: '0.5rem' }} title={c.container_id}>{c.name}</td><td style={{ padding: '0.5rem' }}>{c.cpu_percent}%</td><td style={{ padding: '0.5rem' }}>{c.mem_usage}</td></tr>)}
                        </tbody>
                      </table>
                    </div>
                 ) : <p style={{ color: 'var(--text-muted)', marginTop: '1rem' }}>No Docker containers found.</p>}
              </div>
            </div>
          </div>
        )}

         {/* GLOBAL LOGS VIEW */}
        {activeTab === 'logs' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
                <div>
                   <h1 style={{ marginBottom: '0.5rem' }}>Global Event Logs</h1>
                   <p style={{ color: 'var(--text-muted)', margin: 0 }}>Search and filter across all historical server event logs.</p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'rgba(0,0,0,0.3)', border: '1px solid var(--border)', borderRadius: '6px', padding: '0.5rem 1rem' }}>
                    <Search size={18} color="var(--text-muted)" />
                    <input type="text" placeholder="Search logs (e.g. timeout, Nginx)..." value={logSearchQuery} onChange={(e) => setLogSearchQuery(e.target.value)} style={{ background: 'transparent', border: 'none', color: 'white', outline: 'none', width: '300px' }} />
                </div>
            </div>
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              {globalLogs.length > 0 ? (
                <div style={{ overflowX: 'auto', maxHeight: '70vh' }}>
                  <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                    <thead style={{ position: 'sticky', top: 0, background: 'var(--bg-card)' }}>
                      <tr><th style={{ padding: '1rem', color: 'var(--text-muted)' }}>Time</th><th style={{ padding: '1rem', color: 'var(--text-muted)' }}>Server</th><th style={{ padding: '1rem', color: 'var(--text-muted)' }}>Type</th><th style={{ padding: '1rem', color: 'var(--text-muted)' }}>Message</th></tr>
                    </thead>
                    <tbody>
                      {globalLogs.map((e, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                          <td style={{ padding: '1rem', whiteSpace: 'nowrap' }}>{new Date(e.timestamp).toLocaleString()}</td>
                          <td style={{ padding: '1rem', fontWeight: 'bold' }}>{e.hostname}</td>
                          <td style={{ padding: '1rem' }}><span style={{ padding: '0.2rem 0.5rem', borderRadius: '4px', background: e.log_type==='Error'?'#f43f5e':'rgba(255,255,255,0.1)'}}>{e.log_type}</span></td>
                          <td style={{ padding: '1rem' }}>{e.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p style={{ padding: '2rem', color: 'var(--text-muted)' }}>No event logs collected yet.</p>}
            </div>
          </div>
        )}

        {/* CONFIGURATIONS VIEW */}
        {activeTab === 'config' && (
          <div>
            <h1 style={{ marginBottom: '0.5rem' }}>Server Configurations</h1>
            <p style={{ color: 'var(--text-muted)', marginBottom: '2rem' }}>Manage Agent API Keys and adjust dynamic polling intervals.</p>
            
            {newKeyDisplay && (
              <div style={{ background: 'rgba(16, 185, 129, 0.1)', border: '1px solid #10b981', color: '#10b981', padding: '1.2rem', borderRadius: '6px', marginBottom: '2rem' }}>
                <h3 style={{ margin: '0 0 0.5rem 0' }}>✅ API Key Generated for {newKeyDisplay.hostname}</h3>
                <p style={{ margin: '0 0 1rem 0', fontSize: '0.9rem', color: 'var(--text-muted)' }}>Please copy this key now. It will not be shown again once you leave this page.</p>
                <div style={{ display: 'flex', gap: '0.8rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <code style={{ background: 'rgba(0,0,0,0.4)', padding: '0.6rem', borderRadius: '4px', userSelect: 'all', flex: 1, minWidth: '250px', letterSpacing: '1px' }}>{newKeyDisplay.key}</code>
                  <button className="btn" onClick={() => { navigator.clipboard.writeText(newKeyDisplay.key); alert('Copied to clipboard!'); }} style={{ background: '#10b981', color: 'white' }}>Copy Key</button>
                  <button className="btn" onClick={() => setNewKeyDisplay(null)} style={{ background: 'transparent', border: '1px solid var(--border)', color: 'white' }}>Dismiss</button>
                </div>
              </div>
            )}

            <div className="card" style={{ marginBottom: '2.5rem', background: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.3)' }}>
              <h3 style={{ marginTop: 0 }}>Pre-Register New Server</h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: '1rem' }}>Generate an API Key for a new server before starting its agent.</p>
              <form onSubmit={preRegisterServer} style={{ display: 'flex', gap: '1rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <label style={{ fontSize: '0.85rem' }}>Hostname</label>
                  <input type="text" value={newHostname} onChange={e=>setNewHostname(e.target.value)} required style={{ padding: '0.6rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'rgba(0,0,0,0.3)', color: 'white' }} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <label style={{ fontSize: '0.85rem' }}>OS Type</label>
                  <select value={newOsType} onChange={e=>setNewOsType(e.target.value)} style={{ padding: '0.6rem', borderRadius: '4px', border: '1px solid var(--border)', background: '#1e293b', color: 'white' }}>
                    <option value="Linux">Linux</option>
                    <option value="Windows">Windows</option>
                  </select>
                </div>
                <button type="submit" className="btn" style={{ background: '#3b82f6', color: 'white', padding: '0.65rem 1.5rem' }}>Generate Key</button>
              </form>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              {servers.map(server => (
                <div key={server.id} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
                  <div>
                    <h3 style={{ margin: 0, marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      {getOsIcon(server.os_type)} {server.hostname}
                    </h3>
                    <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>Registered: {new Date(server.last_seen + 'Z').toLocaleString()}</p>
                    {server.api_key ? (
                      <p style={{ margin: 0, marginTop: '0.5rem', fontSize: '0.85rem', color: '#10b981' }}>API Key Configured.</p>
                    ) : (
                      <p style={{ margin: 0, marginTop: '0.5rem', fontSize: '0.85rem', color: '#f43f5e' }}>WARNING: No API Key configured.</p>
                    )}
                  </div>
                  
                  <div style={{ display: 'flex', gap: '2rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Polling Interval (mins)</label>
                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <input 
                          type="number" 
                          min="1" 
                          defaultValue={server.polling_interval}
                          onChange={(e) => setIntervals({...intervals, [server.id]: e.target.value})}
                          style={{ width: '80px', padding: '0.5rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'rgba(0,0,0,0.3)', color: 'white' }}
                        />
                        <button className="btn" onClick={() => updatePollingInterval(server.id)} style={{ padding: '0 1rem' }}>Save</button>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', minWidth: '220px' }}>
                      <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Tracked Daemons (comma-separated)</label>
                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <input 
                          type="text" 
                          placeholder="e.g. nginx, docker"
                          value={trackedServicesInput[server.id] !== undefined ? trackedServicesInput[server.id] : ''}
                          onChange={(e) => setTrackedServicesInput({...trackedServicesInput, [server.id]: e.target.value})}
                          style={{ width: '100%', padding: '0.5rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'rgba(0,0,0,0.3)', color: 'white' }}
                        />
                        <button className="btn" onClick={() => updateTrackedServices(server.id)} style={{ padding: '0 1rem' }}>Save</button>
                      </div>
                    </div>
                    
                    <button className="btn" onClick={() => generateApiKey(server.id)} style={{ background: 'rgba(239, 68, 68, 0.1)', color: '#ef4444', border: '1px solid rgba(239, 68, 68, 0.4)', height: 'fit-content' }}>
                      Regen Key
                    </button>

                    <button className="btn" onClick={() => deleteServer(server.id, server.hostname)} style={{ background: '#ef4444', color: 'white', border: '1px solid #dc2626', height: 'fit-content' }}>
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

      </main>
    </div>
  );
}

export default App;
