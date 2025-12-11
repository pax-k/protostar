# Protostar - 3D Semantic Knowledge Graph Explorer

Protostar is an interactive 3D knowledge graph visualization platform that transforms web search results into a living, breathing network of connected information.

## What It Does

Search for any topic, and Protostar:

- Searches the web using Exa's neural search API
- Extracts knowledge using GPT-4 to identify entities and relationships
- Builds a 3D graph where nodes are entities (people, places, companies, events, concepts) and edges show how they're connected
- Visualizes everything in an immersive Matrix-style 3D environment with force-directed physics
- Lets you explore by zooming, rotating, and clicking nodes to see details
- Grows organically - each new search adds to the graph, building a comprehensive knowledge network

## The Magic: AI Avatar Interface

Protostar includes an AI avatar you can talk to. It has full knowledge of the entire graph and can:

- Answer questions by synthesizing information from multiple connected entities
- Search the web for new information when needed
- Explain relationships and connections conversationally
- Help you discover insights hidden in the data

## Technical Highlights

- **3D Force Physics**: Custom D3.js force simulation with spatial containment
- **Real-time Graph Merging**: Deduplicates entities and intelligently merges new data
- **Semantic Search**: Exa API for high-quality web results
- **LLM-Powered Extraction**: GPT-4 converts unstructured text → structured knowledge graph
- **Voice Interface**: Anam AI for natural conversation with the graph
- **Gesture Control**: Optional webcam-based 3D navigation

## Built With

Next.js · Three.js · React Three Fiber · D3 · OpenAI · Exa · Anam AI · TypeScript

---

Protostar turns the internet into an explorable 3D knowledge universe. 🌌
