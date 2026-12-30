/**
 * Where to write Mimir's corrected fragment: at the original offset when the selected text is
 * still there, else at its only occurrence (the user typed above it meanwhile). Null when it is
 * gone or ambiguous, so a correction never lands on the wrong text.
 */
export function locateRewrite(doc: string, start: number, expected: string): number | null {
  if (doc.slice(start, start + expected.length) === expected) return start;
  const first = doc.indexOf(expected);
  if (first === -1 || doc.indexOf(expected, first + 1) !== -1) return null;
  return first;
}
