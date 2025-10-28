'use client';

import React, { useState, useRef, useEffect } from 'react';
import { X } from 'lucide-react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface FWSearchResult {
  rank: number;
  book?: number;
  chapter?: number;
  pageStart?: number | null;
  pageEnd?: number | null;
  pageDisplay: string;
  content: string;
  score: number;
}

export default function Home() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FWSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [selectedResult, setSelectedResult] = useState<FWSearchResult | null>(null);
  const [chapterText, setChapterText] = useState<string>('');
  const [loadingChapter, setLoadingChapter] = useState(false);
  const chapterViewerRef = useRef<HTMLDivElement>(null);

  async function handleSearch(e?: React.FormEvent) {
    e?.preventDefault();
    const searchQuery = query.trim();
    if (!searchQuery || loading) return;

    setLoading(true);
    setSearched(true);
    setSelectedResult(null);
    setChapterText('');

    try {
      const response = await fetch(`/api/query?q=${encodeURIComponent(searchQuery)}`);
      if (!response.ok) {
        throw new Error(`API error ${response.status}`);
      }
      const data = await response.json();
      setResults(data);
      handleResultClick(data[0]);
    } catch (err) {
      console.error('Search failed:', err);
      setResults([]);
    } finally {
      setLoading(false);
    }
  }

  async function handleResultClick(result: FWSearchResult) {
    if (!result.book || !result.chapter) return;
    
    setSelectedResult(result);
    setLoadingChapter(true);

    try {
      const response = await fetch(`/api/text/${result.book}/${result.chapter}`);
      if (!response.ok) {
        throw new Error(`Failed to load chapter`);
      }
      const data = await response.json();
      setChapterText(data.text);
    } catch (err) {
      console.error('Failed to load chapter:', err);
      setChapterText('Failed to load chapter text.');
    } finally {
      setLoadingChapter(false);
    }
  }

  // Scroll to highlighted text when chapter text loads
  useEffect(() => {
    if (chapterText && selectedResult && chapterViewerRef.current) {
      // Try to scroll to the highlighted text first
      setTimeout(() => {
        const highlightElement = chapterViewerRef.current?.querySelector('[data-highlight="true"]');
        if (highlightElement) {
          highlightElement.scrollIntoView({ behavior: 'auto', block: 'center' });
        } else if (selectedResult.pageStart) {
          // Fallback to page marker if highlight not found
          const pageElement = chapterViewerRef.current?.querySelector(`[data-page="${selectedResult.pageStart}"]`);
          if (pageElement) {
            pageElement.scrollIntoView({ behavior: 'auto', block: 'start' });
          }
        }
      }, 100);
    }
  }, [chapterText, selectedResult]);

  // Format chapter text with page markers and highlight search result
  function formatChapterText(text: string) {
    const searchContent = selectedResult?.content;
    
    // Split by page markers and wrap them
    const parts = text.split(/(\n\d+ UP\n)/);
    return parts.map((part, index) => {
      const pageMatch = part.match(/\n(\d+) UP\n/);
      if (pageMatch) {
        const pageNum = parseInt(pageMatch[1]);
        return (
          <div
            key={index}
            data-page={pageNum}
            className="page-marker text-sm pt-5 pb-3 text-muted-foreground"
          >
            Page {pageNum}
          </div>
        );
      }
      
      // Highlight the search result content in the text
      if (searchContent && part.includes(searchContent)) {
        const highlightIndex = part.indexOf(searchContent);
        const before = part.substring(0, highlightIndex);
        const highlight = part.substring(highlightIndex, highlightIndex + searchContent.length);
        const after = part.substring(highlightIndex + searchContent.length);
        
        return (
          <span key={index}>
            {before}
            <mark 
              className="bg-sky-200 text-black px-1"
              data-highlight="true"
            >
              {highlight}
            </mark>
            {after}
          </span>
        );
      }
      
      return <span key={index}>{part}</span>;
    });
  }

  return (
    <div className="h-screen flex flex-col p-6" style={{ maxWidth: '1200px', margin: '0 auto' }}>
      {/* Fixed Header */}
      <div className="flex-none mb-4">
        <h1 className="text-2xl font-bold mb-4">Finnegans Bed</h1>
        <form onSubmit={handleSearch} className="flex gap-2">
          <Input
            type="text"
            value={query}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
            placeholder="Search"
            className="flex-1 rounded-lg h-12"
          />
          <Button type="submit" className="rounded-lg bg-sky-600 h-10" disabled={loading || !query.trim()}>
            {loading ? 'Searching...' : 'Search'}
          </Button>
        </form>
      </div>

      {/* Fixed Content Area */}
      <div className={`flex-1 grid gap-4 mb-6 grid-cols-2`} style={{ minHeight: 0 }}>
        {/* Search Results Panel */}
        <Card className={'col-span-1 flex flex-col min-h-0'}>
          <CardHeader className=''>
          {loading && (
              <div className="text-sm text-muted-foreground">Searching...</div>
            )}

            {!loading && searched && results.length === 0 && (
              <div className="text-sm text-muted-foreground">No results found.</div>
            )}
            
            {!loading && results.length > 0 && (
              <div className="space-y-4">
                <div className="text-sm text-muted-foreground">
                  Top {results.length} results for: &ldquo;{query}&rdquo;
                </div>      
              </div>
            )}
          </CardHeader>
     
          <CardContent className="flex-1 overflow-y-auto" style={{ minHeight: 0 }}>
            {!loading && results.length > 0 && (
              <div className="space-y-4">

                {results.map((result) => (
                  <Card 
                    key={result.rank} 
                    className={`border-l-4 cursor-pointer transition-all ${
                      selectedResult?.rank === result.rank 
                        ? 'border-l-sky-600 bg-sky-50' 
                        : 'border-l-sky-600 hover:bg-gray-50'
                    }`}
                    onClick={() => handleResultClick(result)}
                  >
                    <CardContent className="pt-4">
                      <div className="text-md leading-relaxed">
                        {result.content}
                      </div>
                      <div className="text-sm font-medium text-muted-foreground mt-1">
                        Book {result.book ?? '?'} · Chapter {result.chapter ?? '?'} · {result.pageDisplay} · Score: {result.score.toFixed(3)}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Chapter Viewer Panel */}
        {selectedResult && (
          <Card className="col-span-1 flex flex-col min-h-0">
            <CardHeader className="flex-none">
              <div className="flex items-center justify-between">
                <div className="text-md">
                  Book {selectedResult.book}, Chapter {selectedResult.chapter}
                </div>
                <Button 
                  variant="ghost" 
                  size="lg" 
                  onClick={() => {
                    setSelectedResult(null);
                    setChapterText('');
                  }}
                  className="h-8 w-8 p-0"
                >
                  <X className="h-6 w-6" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="flex-1 overflow-y-auto" style={{ minHeight: 0 }}>
              {loadingChapter && (
                <div className="text-sm text-muted-foreground">Loading chapter...</div>
              )}

              {!loadingChapter && chapterText && (
                <div 
                  ref={chapterViewerRef}
                  className="whitespace-pre-wrap text-md leading-relaxed pl-4"
                >
                  {formatChapterText(chapterText)}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
