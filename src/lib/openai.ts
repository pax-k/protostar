import OpenAI from 'openai';
import type { ExaSearchResult } from './exa';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export interface Triplet {
  subject: string;
  predicate: string;
  object: string;
}

export interface ProcessedNews {
    summary: string;
    triplets: Triplet[];
}

export interface GraphNode {
  id: string;
  name: string;
  type: 'person' | 'company' | 'location' | 'product' | 'concept' | 'event';
  group: 'entity';
  summary: string;
}

export interface GraphLink {
  source: string;
  target: string;
  label: string;
  sentiment: 'positive' | 'negative' | 'neutral';
}

export interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}

export async function processNewsWithAI(text: string): Promise<ProcessedNews> {
  if (!text) return { summary: "No content", triplets: [] };

  const prompt = `
    Analyze the following news text and extract semantic triplets (Subject, Predicate, Object) that represent the core events or relationships. 
    Also provide a concise 1-sentence summary.
    Return JSON format: { "summary": "...", "triplets": [{"subject": "...", "predicate": "...", "object": "..."}] }
    
    Text: "${text.substring(0, 2000)}"
  `;

  try {
    const completion = await openai.chat.completions.create({
      messages: [{ role: "system", content: "You are a helpful knowledge graph extractor." }, { role: "user", content: prompt }],
      model: "gpt-4.1",
      response_format: { type: "json_object" },
    });

    const content = completion.choices[0].message.content;
    if (!content) throw new Error("No content from OpenAI");

    return JSON.parse(content) as ProcessedNews;
  } catch (error) {
    console.error("OpenAI Error:", error);
    return { summary: "Error processing", triplets: [] };
  }
}

/**
 * Extract a knowledge graph from Exa search results
 * Processes multiple articles and returns deduplicated nodes and links
 */
export async function extractGraphFromResults(results: ExaSearchResult[]): Promise<GraphData> {
  if (!results.length) return { nodes: [], links: [] };

  // Combine article texts (limit to avoid token limits)
  const combinedText = results
    .map(r => `ARTICLE: ${r.title}\n${r.text?.substring(0, 1500) || ''}`)
    .join('\n\n---\n\n')
    .substring(0, 12000);

  const prompt = `Analyze the following articles and extract a knowledge graph. 
Extract the KEY entities (people, companies, locations, products, concepts, events) and their relationships.

For each entity, determine:
- name: The canonical name of the entity
- type: One of "person", "company", "location", "product", "concept", "event"
- summary: A brief 1-sentence description

For each relationship, determine:
- subject: Name of the source entity (must match an entity name exactly)
- predicate: The relationship verb/action (e.g., "leads", "develops", "invests in", "competes with")
- object: Name of the target entity (must match an entity name exactly)
- sentiment: "positive", "negative", or "neutral"

Return JSON format:
{
  "entities": [
    {"name": "...", "type": "...", "summary": "..."}
  ],
  "relationships": [
    {"subject": "...", "predicate": "...", "object": "...", "sentiment": "..."}
  ]
}

Focus on the most important 10-15 entities and their key relationships. Ensure all entity names in relationships match the entities list exactly.

Articles:
${combinedText}`;

  try {
    const completion = await openai.chat.completions.create({
      messages: [
        { 
          role: "system", 
          content: "You are a knowledge graph extraction expert. Extract entities and relationships from text and return them in a structured JSON format. Be precise with entity names - use consistent naming." 
        }, 
        { role: "user", content: prompt }
      ],
      model: "gpt-4.1-mini",
      response_format: { type: "json_object" },
    });

    const content = completion.choices[0].message.content;
    if (!content) throw new Error("No content from OpenAI");

    const parsed = JSON.parse(content) as {
      entities: Array<{ name: string; type: string; summary: string }>;
      relationships: Array<{ subject: string; predicate: string; object: string; sentiment: string }>;
    };

    // Create node map for deduplication and ID assignment
    const nodeMap = new Map<string, GraphNode>();
    let nodeIdCounter = 1;

    for (const entity of parsed.entities || []) {
      const key = entity.name.toLowerCase().trim();
      if (!nodeMap.has(key)) {
        nodeMap.set(key, {
          id: String(nodeIdCounter++),
          name: entity.name,
          type: entity.type as GraphNode['type'],
          group: 'entity',
          summary: entity.summary,
        });
      }
    }

    // Create links, only for entities that exist in our node map
    const links: GraphLink[] = [];
    for (const rel of parsed.relationships || []) {
      const sourceKey = rel.subject.toLowerCase().trim();
      const targetKey = rel.object.toLowerCase().trim();
      
      const sourceNode = nodeMap.get(sourceKey);
      const targetNode = nodeMap.get(targetKey);
      
      if (sourceNode && targetNode) {
        links.push({
          source: sourceNode.id,
          target: targetNode.id,
          label: rel.predicate,
          sentiment: rel.sentiment as GraphLink['sentiment'],
        });
      }
    }

    return {
      nodes: Array.from(nodeMap.values()),
      links,
    };
  } catch (error) {
    console.error("OpenAI Graph Extraction Error:", error);
    return { nodes: [], links: [] };
  }
}
