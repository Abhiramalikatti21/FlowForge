/**
 * Splits text into overlapping character chunks while preferring paragraph/sentence boundaries.
 */
export function chunkText(
  rawText: string,
  chunkSize = 600,
  chunkOverlap = 120
): string[] {
  const cleaned = rawText.replace(/\r\n/g, '\n').trim();
  if (!cleaned) {
    return [];
  }

  const safeSize = Math.max(100, chunkSize);
  const safeOverlap = Math.min(Math.max(0, chunkOverlap), Math.floor(safeSize * 0.6));

  if (cleaned.length <= safeSize) {
    return [cleaned];
  }

  const chunks: string[] = [];
  let start = 0;

  while (start < cleaned.length) {
    let end = Math.min(start + safeSize, cleaned.length);

    if (end < cleaned.length) {
      const windowSlice = cleaned.slice(start, end);
      const paragraphBreak = windowSlice.lastIndexOf('\n\n');
      const sentenceBreak = Math.max(
        windowSlice.lastIndexOf('. '),
        windowSlice.lastIndexOf('.\n'),
        windowSlice.lastIndexOf('? '),
        windowSlice.lastIndexOf('! ')
      );
      const spaceBreak = windowSlice.lastIndexOf(' ');

      if (paragraphBreak > safeSize * 0.4) {
        end = start + paragraphBreak + 2;
      } else if (sentenceBreak > safeSize * 0.4) {
        end = start + sentenceBreak + 2;
      } else if (spaceBreak > safeSize * 0.4) {
        end = start + spaceBreak + 1;
      }
    }

    const piece = cleaned.slice(start, end).trim();
    if (piece.length > 0) {
      chunks.push(piece);
    }

    if (end >= cleaned.length) {
      break;
    }

    const nextStart = end - safeOverlap;
    start = nextStart > start ? nextStart : end;
  }

  return chunks;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) {
    return 0;
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}
