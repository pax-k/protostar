"use client";

import { useState, useRef, useCallback } from "react";
import { Scene } from "@/components/3d/Scene";
import { GestureController } from "@/components/inputs/GestureController";
import { AnamController } from "@/components/inputs/AnamController";

interface GraphNode {
  id: string;
  name: string;
  group: string;
  type: string;
  summary: string;
}

interface GraphLink {
  source: string;
  target: string;
  label: string;
  sentiment: string;
}

interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}

export default function Home() {
  const [data, setData] = useState<GraphData>({ nodes: [], links: [] });
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [localSearchQuery, setLocalSearchQuery] = useState("");
  const [lastQuery, setLastQuery] = useState("");
  const [selectedNode, setSelectedNode] = useState<any>(null);
  const [webcamEnabled, setWebcamEnabled] = useState(false);
  const [avatarEnabled, setAvatarEnabled] = useState(false);
  const [searchStatus, setSearchStatus] = useState<'idle' | 'searching' | 'success' | 'error'>('idle');
  const [
    systemLogs,
    setSystemLogs
  ] = useState<{ id: string; timestamp: string; message: string; type: 'info' | 'success' | 'error' | 'warning' }[]>([]);
  
  const addLog = useCallback((message: string, type: 'info' | 'success' | 'error' | 'warning' = 'info') => {
      const timestamp = new Date().toLocaleTimeString([], { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
      const id = Math.random().toString(36).substr(2, 9);
      setSystemLogs(prev => [...prev.slice(-8), { id, timestamp, message, type }]); // Keep last 9
  }, []);
  
  // Track existing nodes for merging
  const nodeMapRef = useRef<Map<string, GraphNode>>(new Map());
  const nodeIdCounterRef = useRef(1);
  
  // Track when a node was clicked to prevent background click from clearing
  const nodeClickedRef = useRef(false);

  const handleNodeClick = (node: any) => {
    nodeClickedRef.current = true;
    setSelectedNode(node);
    
    // Dispatch zoom event
    window.dispatchEvent(new CustomEvent('focusNode', { 
        detail: { x: node.x, y: node.y, z: node.z } 
    }));
    
    setTimeout(() => { nodeClickedRef.current = false; }, 100);
  };

  const handleBackgroundClick = () => {
    if (!nodeClickedRef.current) {
      setSelectedNode(null);
    }
  };

  /**
   * Merge new graph data into existing graph
   * - Deduplicates nodes by name (case-insensitive)
   * - Re-maps link source/target IDs to existing node IDs
   * - Avoids duplicate links
   */
  const mergeGraphData = useCallback((newData: GraphData): GraphData => {
    const existingNodes = nodeMapRef.current;
    const mergedLinks: GraphLink[] = [...data.links];
    const linkSet = new Set(data.links.map(l => `${l.source}-${l.target}-${l.label}`));

    // Map from new node IDs to final IDs (for link remapping)
    const idRemap = new Map<string, string>();

    for (const node of newData.nodes) {
      const key = node.name.toLowerCase().trim();
      
      if (existingNodes.has(key)) {
        // Node already exists, remap the ID
        idRemap.set(node.id, existingNodes.get(key)!.id);
      } else {
        // New node - assign a unique ID
        const newId = String(nodeIdCounterRef.current++);
        const newNode = { ...node, id: newId };
        existingNodes.set(key, newNode);
        idRemap.set(node.id, newId);
      }
    }

    // Add new links with remapped IDs
    for (const link of newData.links) {
      const sourceId = idRemap.get(link.source) || link.source;
      const targetId = idRemap.get(link.target) || link.target;
      const linkKey = `${sourceId}-${targetId}-${link.label}`;
      
      if (!linkSet.has(linkKey)) {
        mergedLinks.push({
          ...link,
          source: sourceId,
          target: targetId,
        });
        linkSet.add(linkKey);
      }
    }

    return {
      nodes: Array.from(existingNodes.values()),
      links: mergedLinks,
    };
  }, [data.links]);

  const handleLocalSearch = useCallback(async (query: string) => {
    setLocalSearchQuery(query);
    if (!query) return null;
    
    // Fuzzy match
    const results = data.nodes.filter(n => n.name.toLowerCase().includes(query.toLowerCase()));
    
    if (results.length > 0) {
      if (results[0].id) {
         setSelectedNode(results[0]); 
      }
      return results.map(n => `${n.name} (${n.type}): ${n.summary}`).join('\n');
    }
    return null;
  }, [data.nodes]);

  const handleWebSearch = useCallback(async (query: string): Promise<string> => {
    if (!query.trim()) return "Empty query";
    setSearchQuery(query);
    setLoading(true);
    setSearchQuery(query);
    setLoading(true);
    setSearchStatus('searching');
    addLog(`INITIATING WEB SEARCH: "${query}"`, 'info');
    setLastQuery(query);
    
    try {
      const res = await fetch('/api/search', { 
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: query }),
      });
      
      const json = await res.json();
      
      if (json.nodes && json.nodes.length > 0) {
        const mergedData = mergeGraphData(json);
        setData(mergedData);
        setSearchStatus('success');
        addLog(`SEARCH COMPLETE: Found ${json.nodes.length} entities`, 'success');
        
        // Generate summary for avatar
        const nodeSummary = json.nodes
          .slice(0, 5)
          .map((n: GraphNode) => `${n.name} (${n.type}): ${n.summary}`)
          .join('\n');
          
        return `Found ${json.nodes.length} new entities. Key findings:\n${nodeSummary}`;
      }
      
      setSearchStatus('success'); 
      addLog(`SEARCH COMPLETE: No new data found`, 'warning');
      return "Search completed but found no new relevant data.";
    } catch (e) {
      console.error('Search error:', e);
      setSearchStatus('error');
      addLog(`SEARCH FAILED: ${(e as Error).message}`, 'error');
      return "Search failed due to an error.";
    } finally {
      setLoading(false);
      setTimeout(() => {
          setSearchStatus('idle');
      }, 5000);
    }
  }, [mergeGraphData]);

  // Wrapper for the form submission
  const onSubmitWebSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!loading && searchQuery.trim()) {
      handleWebSearch(searchQuery);
    }
  };

  const handleClearGraph = () => {
    nodeMapRef.current = new Map();
    nodeIdCounterRef.current = 1;
    setData({ nodes: [], links: [] });
    setSelectedNode(null);
    setLastQuery("");
  };

  // Camera control dispatchers
  const zoomIn = () => window.dispatchEvent(new CustomEvent('cameraZoom', { detail: { direction: 'in' } }));
  const zoomOut = () => window.dispatchEvent(new CustomEvent('cameraZoom', { detail: { direction: 'out' } }));
  const resetCamera = () => window.dispatchEvent(new Event('resetCamera'));

  return (
    <main 
      className="w-full h-screen bg-black overflow-hidden relative"
      onClick={handleBackgroundClick}
    >
      <Scene data={data} onNodeClick={handleNodeClick} />
      
      {/* Overlay UI - HUD Style */}
      <div className="absolute top-0 left-0 w-full h-full pointer-events-none p-6 flex flex-col justify-between">
        
        {/* Top Header */}
        <div className="flex justify-between items-start">
          <div className="border border-green-500/30 bg-black/40 backdrop-blur-md p-4 rounded-br-2xl border-t-0 border-l-0">
            <h1 className="text-4xl font-mono font-bold tracking-widest text-green-400 drop-shadow-[0_0_10px_rgba(0,255,65,0.8)]">
              PROTOSTAR
            </h1>
            <div className="h-0.5 w-full bg-green-500/50 my-2"></div>
            <p className="text-xs text-green-300/70 font-mono">SEMANTIC.KNOWLEDGE.GRAPH_V2.0</p>
          </div>

          <div className="pointer-events-auto flex gap-2">
             {/* Clear Graph Button */}
             {data.nodes.length > 0 && (
               <button 
                 onClick={handleClearGraph}
                 className="group relative px-6 py-2 bg-black/60 border border-red-500/50 hover:bg-red-500/20 transition-all"
               >
                 <span className="text-red-300 font-mono text-xs uppercase tracking-wider group-hover:text-white group-hover:drop-shadow-[0_0_5px_rgba(255,255,255,0.8)]">
                    [ CLEAR_GRAPH ]
                 </span>
              </button>
             )}
             
             <button 
                onClick={resetCamera}
                className="group relative px-6 py-2 bg-black/60 border border-green-500/50 hover:bg-green-500/20 transition-all"
              >
                <span className="text-green-300 font-mono text-xs uppercase tracking-wider group-hover:text-white group-hover:drop-shadow-[0_0_5px_rgba(255,255,255,0.8)]">
                   [ RESET_VIEW ]
                </span>
             </button>
          </div>
        </div>

        
        {/* DUAL SEARCH CONTROLS - Center Bottom */}
        <div className="absolute top-36 left-1/2 -translate-x-1/2 pointer-events-auto w-[700px] max-w-[90vw] flex gap-4">
           
           {/* LOCAL SEARCH */}
           <div className="flex-1">
              <input
                 type="text"
                 placeholder="FILTER GRAPH..."
                 value={localSearchQuery}
                 onChange={(e) => handleLocalSearch(e.target.value)}
                 className="w-full bg-black/50 border border-green-800 rounded px-4 py-2 text-green-400 placeholder-green-900/50 focus:outline-none focus:border-green-500 font-mono text-xs transition-all"
              />
           </div>

           {/* WEB SEARCH */}
           <div className="flex-[2] relative">
              <form onSubmit={onSubmitWebSearch} className="flex bg-black/50 border border-cyan-800 rounded overflow-hidden">
                <input 
                  type="text" 
                  placeholder="SEARCH WEB..." 
                  className="bg-transparent text-cyan-400 px-4 py-2 outline-none flex-1 placeholder-cyan-900/50 font-mono text-xs"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <button 
                  type="submit"
                  disabled={loading}
                  className="px-4 py-2 bg-cyan-900/20 text-cyan-500 hover:text-cyan-300 border-l border-cyan-900 uppercase text-xs font-bold disabled:opacity-50 transition-colors"
                >
                  {loading ? '...' : 'INGEST'}
                </button>
              </form>
              
              
           </div>
        </div>
        
        {/* Right Side Control Panel */}
        <div className="absolute right-6 top-1/2 -translate-x-1/2 pointer-events-auto flex flex-col gap-3">
          {/* Webcam Toggle */}
          <button 
            onClick={() => setWebcamEnabled(!webcamEnabled)}
            className={`group relative p-3 bg-black/60 border transition-all ${webcamEnabled ? 'border-green-500 bg-green-500/20' : 'border-green-500/30 hover:border-green-500/50'}`}
            title={webcamEnabled ? "Disable Gesture Control" : "Enable Gesture Control"}
          >
            <svg className={`w-5 h-5 ${webcamEnabled ? 'text-green-400' : 'text-green-500/50'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
            {webcamEnabled && <div className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-green-500 animate-pulse"></div>}
          </button>
          
          {/* Avatar Toggle */}
          <button 
            onClick={() => setAvatarEnabled(!avatarEnabled)}
            className={`group relative p-3 bg-black/60 border transition-all ${avatarEnabled ? 'border-cyan-500 bg-cyan-500/20' : 'border-green-500/30 hover:border-green-500/50'}`}
            title={avatarEnabled ? "Disable AI Avatar" : "Enable AI Avatar"}
          >
            <svg className={`w-5 h-5 ${avatarEnabled ? 'text-cyan-400' : 'text-green-500/50'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
            </svg>
            {avatarEnabled && <div className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-cyan-500 animate-pulse"></div>}
          </button>
          
          <div className="h-px bg-green-500/20"></div>
          
          {/* Zoom In */}
          <button 
            onClick={zoomIn}
            className="group p-3 bg-black/60 border border-green-500/30 hover:border-green-500/50 hover:bg-green-500/10 transition-all"
            title="Zoom In"
          >
            <svg className="w-5 h-5 text-green-500/70 group-hover:text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v6m3-3H7" />
            </svg>
          </button>
          
          {/* Zoom Out */}
          <button 
            onClick={zoomOut}
            className="group p-3 bg-black/60 border border-green-500/30 hover:border-green-500/50 hover:bg-green-500/10 transition-all"
            title="Zoom Out"
          >
            <svg className="w-5 h-5 text-green-500/70 group-hover:text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM13 10H7" />
            </svg>
          </button>
          
          <div className="h-px bg-green-500/20"></div>
          
          {/* Center/Reset */}
          <button 
            onClick={resetCamera}
            className="group p-3 bg-black/60 border border-green-500/30 hover:border-green-500/50 hover:bg-green-500/10 transition-all"
            title="Center View"
          >
            <svg className="w-5 h-5 text-green-500/70 group-hover:text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 9V4.5M9 9H4.5M9 9L3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9h4.5M15 9V4.5M15 9l5.25-5.25M15 15h4.5M15 15v4.5m0-4.5l5.25 5.25" />
            </svg>
          </button>
        </div>
      </div>

      {/* NODE DETAILS PANEL */}
      {selectedNode && (
        <div className="absolute top-24 right-8 w-80 bg-black/80 border border-green-500/30 p-4 rounded backdrop-blur text-xs font-mono">
            <h2 className="text-xl text-green-400 mb-2">{selectedNode.name}</h2>
            <div className="text-gray-400 mb-2 uppercase tracking-wide">{selectedNode.type}</div>
            <p className="border-t border-green-900/50 pt-2 leading-relaxed text-gray-300">
                {selectedNode.summary}
            </p>
        </div>
      )}
      
      <GestureController
        enabled={webcamEnabled}
        nodes={data.nodes}
        onNodeSelect={handleNodeClick}
      />
      <AnamController
        enabled={avatarEnabled}
        context={selectedNode || data}
        onDisconnect={() => setAvatarEnabled(false)}
        onGraphSearch={handleLocalSearch}
        onWebSearch={handleWebSearch}
      />
      
      {/* SYSTEM STATUS CARD (LEFT) */}
      <div className="absolute left-6 top-40 w-80 pointer-events-none flex flex-col gap-2">
         {/* Card Header */}
         <div className="bg-black/80 border border-green-500/30 p-3 rounded-t backdrop-blur flex justify-between items-center">
            <span className="text-xs font-mono text-green-400 tracking-widest uppercase">System Status</span>
            <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></div>
         </div>
         
         {/* Log Container */}
         <div className="bg-black/60 border border-green-500/30 border-t-0 p-3 rounded-b backdrop-blur min-h-[200px] flex flex-col justify-end">
            {systemLogs.length === 0 && (
                <div className="text-green-900/50 text-[10px] font-mono text-center py-4">
                    NO ACTVITY LOGGED...
                </div>
            )}
            <div className="flex flex-col gap-1.5">
                {systemLogs.map((log) => (
                    <div key={log.id} className="flex gap-2 text-[10px] font-mono animate-in fade-in slide-in-from-left-2 duration-300">
                        <span className="text-gray-500">[{log.timestamp}]</span>
                        <span className={`${
                            log.type === 'error' ? 'text-red-400' :
                            log.type === 'success' ? 'text-green-400' :
                            log.type === 'warning' ? 'text-yellow-400' :
                            'text-cyan-400'
                        }`}>
                            {log.message}
                        </span>
                    </div>
                ))}
            </div>
         </div>
      </div>
      {/* <VoiceController context={selectedNode || data} disabled={avatarEnabled} /> */}
    </main>
  );
}
