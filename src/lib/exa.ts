import Exa from 'exa-js';

const exa = new Exa(process.env.EXA_API_KEY);

export interface ExaSearchResult {
  title: string;
  url: string;
  text: string;
  publishedDate?: string;
}

export interface ExaSearchResponse {
  results: ExaSearchResult[];
}

/**
 * Search the web using Exa AI
 * @param query - The search query
 * @param numResults - Number of results to return (default: 5)
 */
export async function searchWeb(query: string, numResults: number = 20): Promise<ExaSearchResponse> {
  if (!process.env.EXA_API_KEY) {
    throw new Error('EXA_API_KEY is not configured');
  }

  try {
    const result = await exa.searchAndContents(query, {
      type: "auto",
      text: true,
      numResults,
    });

    return {
      results: result.results.map((r: any) => ({
        title: r.title || 'Untitled',
        url: r.url,
        text: r.text || '',
        publishedDate: r.publishedDate,
      })),
    };
  } catch (error) {
    console.error('Exa search error:', error);
    throw error;
  }
}
