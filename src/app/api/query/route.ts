import { NextRequest, NextResponse } from 'next/server';
import { Chroma } from '@langchain/community/vectorstores/chroma';
import { OpenAIEmbeddings } from '@langchain/openai';

export interface FWSearchResult {
  rank: number;
  book?: number;
  chapter?: number;
  pageStart?: number | null;
  pageEnd?: number | null;
  pageDisplay: string;
  content: string;
  score: number;
}

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const query = searchParams.get('q');

  if (!query || !query.trim()) {
    return NextResponse.json([]);
  }

  const collectionName = process.env.CHROMA_COLLECTION || 'fwtext';
  const host = process.env.CHROMA_HOST || 'localhost';
  const port = Number(process.env.CHROMA_PORT || 8000);
  const ssl = (process.env.CHROMA_SSL || 'false').toLowerCase() === 'true';

  const embeddings = new OpenAIEmbeddings({
    model: 'text-embedding-3-small',
  });

  // Connect to existing collection
  const store = await Chroma.fromExistingCollection(embeddings, {
    collectionName,
    ...{ host, port, ssl },
  });

  const k = 10;
  const results = await store.similaritySearchWithScore(query.trim(), k);

  const searchResults: FWSearchResult[] = results.map(([d, score], i) => {
    const book = d.metadata.book as number | undefined;
    const chapter = d.metadata.chapter as number | undefined;
    const pageStart = d.metadata.page_start as number | null | undefined;
    const pageEnd = d.metadata.page_end as number | null | undefined;

    const pageDisplay =
      pageStart == null && pageEnd == null
        ? 'page ?'
        : pageStart != null && pageEnd != null && pageStart !== pageEnd
        ? `pp. ${pageStart}–${pageEnd}`
        : `p. ${pageStart ?? pageEnd}`;

    return {
      rank: i + 1,
      book,
      chapter,
      pageStart,
      pageEnd,
      pageDisplay,
      content: d.pageContent,
      score,
    };
  });

  return NextResponse.json(searchResults);
}
