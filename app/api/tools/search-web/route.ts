import { NextResponse } from 'next/server';
import { searchWeb } from '@/lib/exa';
import { extractGraphFromResults } from '@/lib/openai';

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const { query } = await req.json();

    if (!query || typeof query !== 'string') {
      return NextResponse.json(
        { error: 'Query is required' },
        { status: 400 }
      );
    }

    console.log('[Search Web Tool] Searching for:', query);

    // Step 1: Search the web with Exa
    const searchResults = await searchWeb(query, 20);
    console.log('[Search Web Tool] Found', searchResults.results.length, 'results');

    // Step 2: Extract knowledge graph from results
    const graphData = await extractGraphFromResults(searchResults.results);
    console.log('[Search Web Tool] Extracted', graphData.nodes.length, 'nodes');

    // Return a summary for the LLM
    const summary = graphData.nodes.length > 0
      ? `Found ${graphData.nodes.length} entities: ${graphData.nodes.slice(0, 5).map(n => n.name).join(', ')}`
      : 'No relevant information found';

    return NextResponse.json({
      summary,
      nodeCount: graphData.nodes.length,
      linkCount: graphData.links.length,
      nodes: graphData.nodes,
      links: graphData.links,
      sources: searchResults.results.map(r => ({ title: r.title, url: r.url })),
    });

  } catch (error) {
    console.error('[Search Web Tool] Error:', error);
    return NextResponse.json(
      { error: 'Failed to search web' },
      { status: 500 }
    );
  }
}
