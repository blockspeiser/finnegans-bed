import "dotenv/config";
import { Chroma } from "@langchain/community/vectorstores/chroma";
import { OpenAIEmbeddings } from "@langchain/openai";

async function main() {
  const query = process.argv.slice(2).join(" ").trim();
  if (!query) {
    console.error("Usage: pnpm tsx scripts/query.ts \"your query here\"");
    process.exit(1);
  }

  const collectionName = process.env.CHROMA_COLLECTION || "fwtext";

  // Prefer new connection fields; fall back to URL for older setups
  const host = process.env.CHROMA_HOST || "localhost";
  const port = Number(process.env.CHROMA_PORT || 8000);
  const ssl = (process.env.CHROMA_SSL || "false").toLowerCase() === "true";

  const embeddings = new OpenAIEmbeddings({
    model: "text-embedding-3-small",
  });

  // Connect to existing collection
  const store = await Chroma.fromExistingCollection(embeddings, {
    collectionName,
    ...{ host, port, ssl },
  });

  const k = 5;
  const results = await store.similaritySearch(query, k);

  if (!results.length) {
    console.log("No results.");
    return;
  }

  console.log(`Top ${Math.min(k, results.length)} results for: "${query}"\n`);

  for (let i = 0; i < results.length; i++) {
    const d = results[i];
    // Metadata added by your ingest script
    const book = d.metadata.book as number | undefined;
    const chapter = d.metadata.chapter as number | undefined;
    const pageStart = d.metadata.page_start as number | null | undefined;
    const pageEnd = d.metadata.page_end as number | null | undefined;

    const page =
      pageStart == null && pageEnd == null
        ? "page ?"
        : pageStart != null && pageEnd != null && pageStart !== pageEnd
        ? `pp. ${pageStart}–${pageEnd}`
        : `p. ${pageStart ?? pageEnd}`;

    const snippet = d.pageContent.replace(/\s+/g, " ");

    console.log(
      [
        `#${i + 1} · Book ${book ?? "?"} · Chapter ${chapter ?? "?"} · ${page}`,
        `→ ${snippet}`,
      ].join("\n")
    );
    console.log(""); // blank line between results
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});