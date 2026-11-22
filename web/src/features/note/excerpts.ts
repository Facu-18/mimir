export interface TextRange {
  start: number;
  end: number;
}

/**
 * Where each excerpt appears in the note, found verbatim and case-insensitively (first match).
 * Empty or missing excerpts are skipped, and so is a match that overlaps an earlier one, so the
 * ranges never cross. The result is sorted by position.
 */
export function findExcerptRanges(text: string, excerpts: readonly string[]): TextRange[] {
  const haystack = text.toLocaleLowerCase();
  const ranges: TextRange[] = [];
  for (const excerpt of excerpts) {
    const needle = excerpt.trim().toLocaleLowerCase();
    if (!needle) continue;
    const start = haystack.indexOf(needle);
    if (start < 0) continue;
    const range = { start, end: start + needle.length };
    if (ranges.some((other) => range.start < other.end && other.start < range.end)) continue;
    ranges.push(range);
  }
  return ranges.sort((a, b) => a.start - b.start);
}

export interface TextSegment {
  text: string;
  underline: boolean;
  selected: boolean;
}

/** Cuts the text at every range boundary, flagging the underlined and the selected parts. */
export function splitBySegments(text: string, underlined: readonly TextRange[], selection: TextRange | null): TextSegment[] {
  const cuts = new Set([0, text.length]);
  for (const range of underlined) cuts.add(range.start).add(range.end);
  if (selection) cuts.add(selection.start).add(selection.end);
  const points = [...cuts].filter((point) => point >= 0 && point <= text.length).sort((a, b) => a - b);

  const segments: TextSegment[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const start = points[i] ?? 0;
    const end = points[i + 1] ?? text.length;
    if (end <= start) continue;
    segments.push({
      text: text.slice(start, end),
      underline: underlined.some((range) => range.start <= start && end <= range.end),
      selected: selection !== null && selection.start <= start && end <= selection.end,
    });
  }
  return segments;
}
