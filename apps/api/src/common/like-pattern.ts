/** Motif `ILIKE` « contient », les caractères spéciaux saisis étant pris littéralement. */
export function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
