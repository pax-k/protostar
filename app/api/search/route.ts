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

    // Step 1: Search the web with Exa
    console.log(`[Search API] Searching for: "${query}"`);
    const searchResults = await searchWeb(query, 20);
    console.log(`[Search API] Found ${searchResults.results.length} results`);

    // Step 2: Extract knowledge graph from results using OpenAI
    const graphData = await extractGraphFromResults(searchResults.results);
    console.log(`[Search API] Extracted ${graphData.nodes.length} nodes and ${graphData.links.length} links`);

    return NextResponse.json({
      nodes: graphData.nodes,
      links: graphData.links,
      meta: {
        query,
        sourcesCount: searchResults.results.length,
        sources: searchResults.results.map(r => ({ 
          title: r.title, 
          url: r.url 
        })),
      },
    });
  } catch (error) {
    console.error('[Search API] Error:', error);
    return NextResponse.json(
      { error: 'Failed to process search request' },
      { status: 500 }
    );
  }
}
