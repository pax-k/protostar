'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { createClient, AnamEvent } from '@anam-ai/js-sdk';
import type { AnamClient } from '@anam-ai/js-sdk';

interface AnamControllerProps {
  enabled: boolean;
  context: any;
  onStatusChange?: (status: string) => void;
  onDisconnect?: () => void;
  onGraphSearch?: (query: string) => Promise<string | null>;
  onWebSearch?: (query: string) => Promise<string>;
}

export function AnamController({
  enabled,
  context,
  onStatusChange,
  onDisconnect,
  onGraphSearch,
  onWebSearch
}: AnamControllerProps) {
  const [status, setStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [isListening, setIsListening] = useState(false);
  
  const clientRef = useRef<AnamClient | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const updateStatus = useCallback((newStatus: typeof status, message: string) => {
    setStatus(newStatus);
    setStatusMessage(message);
    onStatusChange?.(message);
  }, [onStatusChange]);

  // Build system prompt based on context
  const buildSystemPrompt = useCallback(() => {
    let prompt = `Hi. I'm Protostar. Keep it SHORT - tokens cost money.`;

    if (context) {
      if (context.nodes && context.links) {
        // Full graph dump
        prompt += `\n\n=== KNOWLEDGE GRAPH (${context.nodes.length} nodes, ${context.links.length} links) ===`;

        // All nodes with full details
        prompt += `\n\nNODES:`;
        context.nodes.forEach((node: any) => {
          prompt += `\n- ${node.name} [${node.type}]: ${node.summary || 'No summary'}`;
        });

        // All links with relationships
        prompt += `\n\nRELATIONSHIPS:`;
        context.links.forEach((link: any) => {
          // D3 force simulation mutates links to have object references instead of IDs
          const sourceName = typeof link.source === 'object' ? link.source.name :
                            (context.nodes.find((n: any) => n.id === link.source)?.name || link.source);
          const targetName = typeof link.target === 'object' ? link.target.name :
                            (context.nodes.find((n: any) => n.id === link.target)?.name || link.target);
          prompt += `\n- ${sourceName} --[${link.label}]--> ${targetName}`;
        });

        prompt += `\n\n=== END GRAPH ===`;
      } else if (context.name) {
        prompt += `\n\nSelected: "${context.name}" (${context.type})`;
        if (context.summary) {
          prompt += `. ${context.summary}`;
        }
      }
    }

    prompt += `\n\nHOW TO USE THIS DATA:
The knowledge graph above is stored as nodes (entities) and relationships (triplets).
This is just the technical format - when answering questions, synthesize this information
into natural, nuanced responses. Connect the dots. Tell the story.

RULES:
1. Answer questions USING THE KNOWLEDGE GRAPH ABOVE.
2. If the graph doesn't have the info → use search_web tool.
3. Graph structure is technical - your answers should be CONVERSATIONAL.
4. Be brief. Be direct. Get to the point.`;

    return prompt;
  }, [context]);

  const connect = useCallback(async () => {
    if (clientRef.current || status === 'connecting') return;

    try {
      updateStatus('connecting', 'Creating session...');

      // Get session token from our API
      // All config (name, avatar, voice, llm, tools) is defined in the backend
      // We only pass the dynamic systemPrompt that includes context
      const systemPrompt = buildSystemPrompt();

      console.log('[Anam] Requesting session with systemPrompt:', systemPrompt);

      const response = await fetch('/api/anam/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ systemPrompt }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to create session');
      }

      const { sessionToken } = await response.json();

      console.log('[Anam] Session token received, creating client...');

      updateStatus('connecting', 'Connecting to avatar...');

      // Create Anam client
      const client = createClient(sessionToken);
      clientRef.current = client;

      // Debug: Log all events to see what's available
      console.log('[Anam] Available events:', Object.keys(AnamEvent));

      // Set up event listeners
      client.addListener(AnamEvent.CONNECTION_ESTABLISHED, () => {
        console.log('[Anam] CONNECTION_ESTABLISHED');
        updateStatus('connected', 'Connected! Start speaking to Protostar');
        setIsListening(true);
      });

      client.addListener(AnamEvent.CONNECTION_CLOSED, () => {
        console.log('[Anam] CONNECTION_CLOSED');
        updateStatus('idle', 'Disconnected');
        setIsListening(false);
        clientRef.current = null;
      });

      // Handle both search tools as client tools
      client.addListener(AnamEvent.CLIENT_TOOL_EVENT_RECEIVED, async (event: any) => {
        console.log('[Anam] CLIENT_TOOL_EVENT_RECEIVED:', event);
        const toolName = event.toolName || event.name;
        const args = event.arguments || event.parameters;
        const query = args?.query;

        if (toolName === 'search_graph') {
          console.log('[Anam] Searching graph for:', query);
          if (onGraphSearch) {
            const result = await onGraphSearch(query);
            console.log('[Anam] Graph search result:', result);

            // Send result back to LLM
            if (result) {
              client.sendUserMessage(`[GRAPH_DATA] ${result}`);
            } else {
              client.sendUserMessage(`[GRAPH_DATA] No results found. Please use search_web to find new information.`);
            }
          }
        } else if (toolName === 'search_web') {
          console.log('[Anam] Searching web for:', query);
          if (onWebSearch) {
            try {
              const summary = await onWebSearch(query);
              console.log('[Anam] Web search result:', summary);
              client.sendUserMessage(`[WEB_DATA] ${summary}`);
            } catch (e) {
              console.error('[Anam] Web search error:', e);
              client.sendUserMessage(`[WEB_DATA] Search failed. Please try again.`);
            }
          }
        }
      });

      // Debug: Listen to ALL message stream events
      client.addListener(AnamEvent.MESSAGE_STREAM_EVENT_RECEIVED, (event: any) => {
        console.log('[Anam] MESSAGE_STREAM_EVENT:', event.type, event);

        // Check if message contains tool call indicators
        if (event.content && (event.content.includes('search_web') || event.content.includes('search_graph'))) {
          console.warn('[Anam] ⚠️ Tool name detected in message content (should be CLIENT_TOOL_EVENT instead):', event.content);
        }
      });

      // Stream to video element
      if (videoRef.current) {
        await client.streamToVideoElement(videoRef.current.id);
      }

    } catch (error) {
      console.error('Anam connection error:', error);
      updateStatus('error', error instanceof Error ? error.message : 'Failed to connect');
      clientRef.current = null;
    }
  }, [status, buildSystemPrompt, updateStatus, onGraphSearch, onWebSearch]);

  const disconnect = useCallback(() => {
    if (clientRef.current) {
      clientRef.current.stopStreaming();
      clientRef.current = null;
    }
    updateStatus('idle', '');
    setIsListening(false);
  }, [updateStatus]);

  // Auto-connect when enabled
  useEffect(() => {
    if (enabled && status === 'idle') {
      connect();
    } else if (!enabled && status === 'connected') {
      disconnect();
    }
  }, [enabled, status, connect, disconnect]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (clientRef.current) {
        clientRef.current.stopStreaming();
      }
    };
  }, []);

  if (!enabled) return null;

  return (
    <div className="fixed left-6 bottom-6 z-30 flex flex-col items-start gap-3">
      {/* Avatar Video Container */}
      <div className="relative">
        {/* Glow effect */}
        <div className="absolute inset-0 rounded-2xl bg-gradient-to-t from-green-500/30 to-transparent blur-xl" />
        
        {/* Video frame */}
        <div className="relative bg-black/80 backdrop-blur-xl border border-green-500/40 rounded-2xl overflow-hidden shadow-[0_0_40px_rgba(0,255,65,0.15)]">
          {/* Scanline overlay */}
          <div className="absolute inset-0 bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.25)_50%)] bg-[length:100%_4px] pointer-events-none z-10" />

          <video
            ref={videoRef}
            id="anam-avatar-video"
            autoPlay
            playsInline
            className="w-[280px] h-[280px] object-cover"
            style={{ transform: 'scaleX(-1)' }} // Mirror for natural feel
          />
          
          {/* Status indicator */}
          <div className="absolute top-3 right-3 z-20">
            <div className={`w-3 h-3 rounded-full ${
              status === 'connected' ? 'bg-green-500 animate-pulse' :
              status === 'connecting' ? 'bg-yellow-500 animate-pulse' :
              status === 'error' ? 'bg-red-500' :
              'bg-gray-500'
            }`} />
          </div>
          
          {/* Listening indicator */}
          {isListening && (
            <div className="absolute bottom-3 left-3 z-20 flex items-center gap-2 bg-black/60 px-3 py-1.5 rounded-full">
              <div className="flex gap-0.5">
                <span className="w-1 h-3 bg-green-400 rounded-full animate-[pulse_0.5s_ease-in-out_infinite]" />
                <span className="w-1 h-4 bg-green-400 rounded-full animate-[pulse_0.5s_ease-in-out_infinite_0.1s]" />
                <span className="w-1 h-2 bg-green-400 rounded-full animate-[pulse_0.5s_ease-in-out_infinite_0.2s]" />
              </div>
              <span className="text-xs text-green-400 font-mono">LISTENING</span>
            </div>
          )}
        </div>
      </div>

      {/* Status message */}
      {statusMessage && (
        <div className={`text-xs font-mono px-3 py-1.5 rounded-full backdrop-blur-md ${
          status === 'error' ? 'bg-red-500/20 text-red-300' :
          status === 'connected' ? 'bg-green-500/20 text-green-300' :
          'bg-white/10 text-white/70'
        }`}>
          {statusMessage}
        </div>
      )}

      {/* Control buttons */}
      <div className="flex gap-2">
        {status === 'connected' ? (
          <button
            onClick={() => {
              disconnect();
              onDisconnect?.();
            }}
            className="px-4 py-2 bg-red-500/20 border border-red-500/50 text-red-300 rounded-lg font-mono text-xs hover:bg-red-500/30 transition-all"
          >
            [ DISCONNECT ]
          </button>
        ) : status === 'connecting' ? (
          <div className="px-4 py-2 bg-yellow-500/20 border border-yellow-500/50 text-yellow-300 rounded-lg font-mono text-xs animate-pulse">
            [ CONNECTING... ]
          </div>
        ) : status === 'error' ? (
          <button
            onClick={connect}
            className="px-4 py-2 bg-green-500/20 border border-green-500/50 text-green-300 rounded-lg font-mono text-xs hover:bg-green-500/30 transition-all"
          >
            [ RETRY ]
          </button>
        ) : null}
      </div>
    </div>
  );
}
