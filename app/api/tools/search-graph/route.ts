import { NextResponse } from 'next/server';

export const maxDuration = 10;

export async function POST(req: Request) {
  try {
    const { query } = await req.json();

    if (!query || typeof query !== 'string') {
      return NextResponse.json(
        { error: 'Query is required' },
        { status: 400 }
      );
    }

    console.log('[Search Graph Tool] Searching for:', query);

    // This endpoint will be called by Anam, so we need to return data
    // In a real implementation, you'd search your graph database here
    // For now, return a message indicating this is a webhook-based search

    return NextResponse.json({
      result: `Graph search webhook called for "${query}". Implement your graph search logic here.`,
      found: false,
      query,
    });

  } catch (error) {
    console.error('[Search Graph Tool] Error:', error);
    return NextResponse.json(
      { error: 'Failed to search graph' },
      { status: 500 }
    );
  }
}
