import { NextRequest, NextResponse } from 'next/server';
import * as fs from 'fs/promises';
import * as path from 'path';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ book: string; chapter: string }> }
) {
  const { book, chapter } = await params;
  
  const dataDir = path.join(process.cwd(), 'data', 'fw');
  const filename = `book-${book}-chapter-${chapter}.txt`;
  const filePath = path.join(dataDir, filename);

  try {
    const text = await fs.readFile(filePath, 'utf-8');
    return NextResponse.json({ text });
  } catch (error) {
    console.error(`Failed to read chapter file: ${filePath}`, error);
    return NextResponse.json(
      { error: `Chapter not found: book ${book}, chapter ${chapter}` },
      { status: 404 }
    );
  }
}
