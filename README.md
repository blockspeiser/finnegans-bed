# Finnegans Bed

A Next.js 16 application for searching and exploring Finnegans Wake using semantic search powered by OpenAI embeddings and ChromaDB.

## Requirements

- **Node.js:** >= 20.9.0 (required for Next.js 16)
- **Package Manager:** pnpm (recommended)

## Setup

1. **Install dependencies:**
   ```bash
   pnpm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env.local` and fill in your values:
   ```bash
   cp .env.example .env.local
   ```

   Required variables:
   - `OPENAI_API_KEY` - Your OpenAI API key
   - `CHROMA_COLLECTION` - Name of your Chroma collection (default: `fwtext`)
   - `CHROMA_HOST` - ChromaDB host (default: `localhost`)
   - `CHROMA_PORT` - ChromaDB port (default: `8000`)
   - `CHROMA_SSL` - Use SSL for ChromaDB (default: `false`)

3. **Run the development server:**
   ```bash
   pnpm dev
   ```

   Open [http://localhost:3000](http://localhost:3000) in your browser.

## Project Structure

```
├── src/
│   ├── app/
│   │   ├── api/          # Next.js API routes
│   │   │   ├── fw/       # Finnegans Wake search endpoints
│   │   │   └── health/   # Health check endpoint
│   │   ├── layout.tsx    # Root layout
│   │   ├── page.tsx      # Home page
│   │   └── globals.css   # Global styles
│   ├── components/
│   │   ├── ui/           # Reusable UI components
│   │   └── FinnegansBed.tsx  # Main search interface
│   └── lib/
│       └── utils.ts      # Utility functions
├── data/
│   └── fw/               # Finnegans Wake text data files
└── public/               # Static files
```

## API Endpoints

- `GET /api/health` - Health check
- `GET /api/fw/query?q=<query>` - Search Finnegans Wake
- `GET /api/fw/chapter/:book/:chapter` - Get chapter text

## Build & Deploy

```bash
# Build for production
pnpm build

# Start production server
pnpm start
```
