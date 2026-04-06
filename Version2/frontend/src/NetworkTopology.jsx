import React, { useEffect, useRef, useState, useMemo } from 'react';
import ForceGraph2D from 'react-force-graph-2d';

const NetworkTopology = ({ topologyData, servers }) => {
  const [graphData, setGraphData] = useState({ nodes: [], links: [] });
  const containerRef = useRef(null);
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });

  useEffect(() => {
    if (containerRef.current) {
        setDimensions({
            width: containerRef.current.clientWidth,
            height: 600
        });
    }
  }, []);

  useEffect(() => {
    if (!topologyData || topologyData.length === 0) return;

    const nodesMap = new Map();
    const links = [];

    // Helper to add nodes
    const addNode = (id, label, isServer = false, hostname = '') => {
        if (!nodesMap.has(id)) {
            nodesMap.set(id, {
                id,
                name: isServer ? `${hostname} (${id})` : id,
                val: isServer ? 20 : 5,
                color: isServer ? '#10b981' : '#3b82f6',
                isServer
            });
        }
    };

    topologyData.forEach(conn => {
        const local = conn.local_ip === '0.0.0.0' || conn.local_ip === '*' ? conn.hostname : conn.local_ip;
        const remote = conn.remote_ip;
        
        addNode(local, local, true, conn.hostname);
        addNode(remote, remote, false);
        
        links.push({
            source: local,
            target: remote,
            label: `${conn.local_port || '*'} -> ${conn.remote_port || '*'} (${conn.state})`
        });
    });

    setGraphData({
        nodes: Array.from(nodesMap.values()),
        links
    });
  }, [topologyData]);

  return (
    <div ref={containerRef} style={{ width: '100%', height: '600px', background: '#0f172a', borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--border)' }}>
      <ForceGraph2D
        width={dimensions.width}
        height={dimensions.height}
        graphData={graphData}
        nodeLabel="name"
        nodeColor="color"
        nodeRelSize={6}
        linkColor={() => 'rgba(255, 255, 255, 0.2)'}
        linkDirectionalArrowLength={3.5}
        linkDirectionalArrowRelPos={1}
        onNodeClick={(node) => alert(`Node: ${node.name}`)}
        onLinkClick={(link) => alert(`Connection: ${link.label}`)}
      />
    </div>
  );
};

export default NetworkTopology;
