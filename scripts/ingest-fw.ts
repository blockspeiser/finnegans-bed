import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { ChromaClient } from "chromadb";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import type { Document } from "@langchain/core/documents";
import { Chroma } from "@langchain/community/vectorstores/chroma";
import { OpenAIEmbeddings } from "@langchain/openai";

const DATA_DIR = process.env.DATA_DIR;
const CHROMA_HOST = process.env.CHROMA_HOST;
const CHROMA_PORT = Number(process.env.CHROMA_PORT);
const CHROMA_SSL  = false;
const CHROMA_COLLECTION = process.env.CHROMA_COLLECTION;
const CHUNK_SIZE = 250;
const CHUNK_OVERLAP = 50;

// Validate required environment variables
if (!DATA_DIR) {
  console.error("ERROR: DATA_DIR environment variable is not set.");
  console.error("Please set DATA_DIR in your .env file (e.g., DATA_DIR=./data/fw)");
  process.exit(1);
}
if (!CHROMA_HOST) {
  console.error("ERROR: CHROMA_HOST environment variable is not set.");
  console.error("Please set CHROMA_HOST in your .env file (e.g., CHROMA_HOST=localhost)");
  process.exit(1);
}
if (!CHROMA_PORT || isNaN(CHROMA_PORT)) {
  console.error("ERROR: CHROMA_PORT environment variable is not set or invalid.");
  console.error("Please set CHROMA_PORT in your .env file (e.g., CHROMA_PORT=8000)");
  process.exit(1);
}
if (!CHROMA_COLLECTION) {
  console.error("ERROR: CHROMA_COLLECTION environment variable is not set.");
  console.error("Please set CHROMA_COLLECTION in your .env file (e.g., CHROMA_COLLECTION=fwtext)");
  process.exit(1);
}

function stableId(parts: (string | number)[]) {
  return parts.join(":");
}

/** ---------- 1) Page extraction for pattern: "\n4 UP\n" ----------
 * We assume page markers are line-separated and look like:
 *   <newline><digits><space>UP<newline>
 * e.g. "\n12 UP\n"
 */
type PageSpan = { pageNum: number; start: number; end: number };

const PAGE_REGEX = /(^|\n)\s*(?<num>\d{1,6})\s+UP\s*(?=\n|$)/g; // global, no "m" needed due to (^|\n)

function extractPageSpans(raw: string): PageSpan[] {
  const text = raw.replace(/\r\n/g, "\n");
  const markers: { idx: number; num: number; label: string }[] = [];

  PAGE_REGEX.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = PAGE_REGEX.exec(text)) !== null) {
    const groupLen = (m[1]?.length ?? 0); // (^|\n)
    const idx = m.index + groupLen;
    const label = (m.groups?.num ?? "").trim();
    if (!label) continue;
    const num = parseInt(label, 10);
    if (Number.isFinite(num)) {
      markers.push({ idx, num, label });
    }
  }

  const spans: PageSpan[] = [];
  if (markers.length === 0) {
    // If no explicit markers, treat full text as page 1 (fallback)
    spans.push({ pageNum: 1, start: 0, end: text.length });
    return spans;
  }

  for (let i = 0; i < markers.length; i++) {
    const start = markers[i].idx;
    const end = i + 1 < markers.length ? markers[i + 1].idx : text.length;
    spans.push({
      pageNum: markers[i].num,
      start,
      end,
    });
  }
  return spans;
}

/** ---------- 2) Heuristic splitting + precise offsets ----------
 * RecursiveCharacterTextSplitter (heuristics) produces chunk strings.
 * We then locate each chunk sequentially in the *normalized* original
 * to compute deterministic char_start/char_end.
 */
type Chunk = { start: number; end: number; text: string; index: number };

async function splitWithOffsets(raw: string, chunkSize: number, chunkOverlap: number): Promise<Chunk[]> {
  const original = raw.replace(/\r\n/g, "\n");
  const splitter = new RecursiveCharacterTextSplitter({ chunkSize, chunkOverlap });
  const parts = await splitter.splitText(original);

  const chunks: Chunk[] = [];
  let cursor = 0;
  parts.forEach((chunk, i) => {
    let start = original.indexOf(chunk, cursor);
    if (start === -1) {
      // Rare: fall back to global search if overlap/heuristics create repeats
      start = original.indexOf(chunk);
      if (start === -1) {
        throw new Error("Chunk text not found in original; check normalization and splitter config.");
      }
    }
    const end = start + chunk.length;
    chunks.push({ start, end, text: chunk, index: i });
    cursor = end;
  });
  return chunks;
}

/** ---------- 3) Map chunks to pages by overlap ---------- */
type ChunkWithPages = Chunk & {
  page_start?: number;
  page_end?: number;
};

function annotateChunksWithPages(chunks: Chunk[], pages: PageSpan[]): ChunkWithPages[] {
  const annotated: ChunkWithPages[] = [];

  // Optional speed-up: binary search for first overlapping page
  function firstPageIndexOverlapping(start: number): number {
    let lo = 0, hi = pages.length - 1, ans = pages.length;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (pages[mid].end > start) { ans = mid; hi = mid - 1; } else { lo = mid + 1; }
    }
    return ans;
  }

  for (const c of chunks) {
    const nums: number[] = [];
    let i = Math.max(0, firstPageIndexOverlapping(c.start) - 1);

    for (; i < pages.length; i++) {
      const p = pages[i];
      if (p.start >= c.end) break;
      if (p.end > c.start && p.start < c.end) {
        nums.push(p.pageNum);
      }
    }

    const page_start = nums.length ? Math.min(...nums) : undefined;
    const page_end = nums.length ? Math.max(...nums) : undefined;

    annotated.push({
      ...c,
      page_start,
      page_end,
    });
  }
  return annotated;
}

/** ---------- 4) Parse book/chapter from filename ----------
 * Format: "book-1-chapter-1.txt"
 */
function parseBookChapter(fileName: string): { book: number; chapter: number } {
  const m = /book-(\d+)-chapter-(\d+)\.txt$/i.exec(fileName);
  if (!m) throw new Error(`Filename does not match "book-<n>-chapter-<m>.txt": ${fileName}`);
  return { book: parseInt(m[1], 10), chapter: parseInt(m[2], 10) };
}

/** ---------- 5) Make LangChain Documents with metadata ---------- */
function makeDocuments(
  docId: string,
  book: number,
  chapter: number,
  chunks: ChunkWithPages[]
): { docs: Document[]; ids: string[] } {
  const docs: Document[] = [];
  const ids: string[] = [];

  for (const c of chunks) {
    const textHash = crypto.createHash("sha1").update(c.text).digest("hex").slice(0, 16); // optional
    const id = stableId([docId, c.index]); // stable per (doc,chunk)
    ids.push(id);

    docs.push({
      pageContent: c.text,
      metadata: {
        doc_id: docId,
        book,
        chapter,
        chunk_index: c.index,
        char_start: c.start,
        char_end: c.end,
        page_start: c.page_start,
        page_end: c.page_end,
        text_hash: textHash, // handy for drift detection
      },
    });
  }
  return { docs, ids };
}

/** ---------- 6) Ingest one file ---------- */
async function ingestOneFile(
  fullPath: string,
  collectionName: string,
  embeddings: OpenAIEmbeddings,
) {
  const fileName = path.basename(fullPath);
  const { book, chapter } = parseBookChapter(fileName);
  const raw = await fs.readFile(fullPath, "utf8");
  const normalized = raw.replace(/\r\n/g, "\n");

  const pages = extractPageSpans(normalized);
  const chunks = await splitWithOffsets(normalized, CHUNK_SIZE, CHUNK_OVERLAP);
  const chunksWithPages = annotateChunksWithPages(chunks, pages);

  const { docs, ids } = makeDocuments(fileName, book, chapter, chunksWithPages);

  // Connect (or create) the collection
  const store = await Chroma.fromExistingCollection(embeddings, {
    collectionName,
    host: CHROMA_HOST,
    port: CHROMA_PORT,
    ssl: CHROMA_SSL,
  }).catch(async () => {
    // If it doesn't exist yet, create by adding a tiny temp doc then delete—OR just use fromDocuments once.
    return Chroma.fromDocuments([{ pageContent: "init", metadata: { init: true } } as Document], embeddings, {
      collectionName,
      host: CHROMA_HOST,
      port: CHROMA_PORT,
      ssl: CHROMA_SSL,
    });
  });

  // Add with stable IDs to avoid duplicates (re-runs are idempotent if you switch to an upsert flow)
  // Note: LangChain’s Chroma currently exposes addDocuments(docs, { ids })
  await store.addDocuments(docs, { ids });

  // Optionally, delete the init doc if we created one
  // (We didn’t keep its ID around here; a clean way is to skip init by trying addDocuments directly and catching.)
  console.log(`Ingested ${fileName}: ${docs.length} chunks (book=${book}, chapter=${chapter})`);
}

/** ---------- 7) Main ---------- */
async function main() {
  clearCollection(CHROMA_COLLECTION);
  
  const embeddings = new OpenAIEmbeddings({
    model: "text-embedding-3-small",
  });

  // Gather files
  const entries = await fs.readdir(DATA_DIR, { withFileTypes: true });
  const files = entries
    .filter((e) => e.isFile() && /book-\d+-chapter-\d+\.txt$/i.test(e.name))
    .map((e) => path.join(DATA_DIR, e.name))
    .sort(); // stable order

  if (files.length === 0) {
    console.error(`No files matching "book-<n>-chapter-<m>.txt" in ${DATA_DIR}`);
    process.exit(1);
  }

  console.log(`Found ${files.length} file(s). Ingesting into "${CHROMA_COLLECTION}" @ ${CHROMA_HOST}:${CHROMA_PORT}…`);

  // Process serially (simple & safe). You can batch/concurrent if you want.
  for (const fp of files) {
    try {
      await ingestOneFile(fp, CHROMA_COLLECTION, embeddings);
    } catch (err) {
      console.error(`Failed to ingest ${path.basename(fp)}:`, (err as Error).message);
    }
  }

  console.log("Done.");
}

async function clearCollection(name: string) {
  const client = new ChromaClient({
    // match your server config
    host: process.env.CHROMA_HOST || "localhost",
    port: Number(process.env.CHROMA_PORT || 8000),
    ssl: false,
  });

  try {
    await client.deleteCollection({ name });
    console.log(`Deleted collection "${name}"`);
  } catch (e) {
    console.error(`Could not delete collection "${name}":`, (e as Error).message);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});