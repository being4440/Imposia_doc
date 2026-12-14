import type { LogicalPageEntry, RotationCWOption } from '../types/imposition';

let blankIdCounter = 1;

function nextBlankId(): string {
  blankIdCounter += 1;
  return `blank-${blankIdCounter}`;
}

export function createInitialLogicalSequence(pageCount: number): LogicalPageEntry[] {
  const safeCount = Math.max(1, pageCount);
  const entries: LogicalPageEntry[] = [];
  for (let p = 1; p <= safeCount; p++) {
    entries.push({
      id: `src-${p}`,
      kind: 'source',
      sourcePageNumber: p,
      extraRotationCW: 0,
    });
  }
  return entries;
}

export function areSequencesEqual(
  a: LogicalPageEntry[],
  b: LogicalPageEntry[]
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      a[i].kind !== b[i].kind ||
      a[i].sourcePageNumber !== b[i].sourcePageNumber ||
      a[i].extraRotationCW !== b[i].extraRotationCW
    ) {
      return false;
    }
  }
  return true;
}

export function hasSequenceModifications(
  seq: LogicalPageEntry[],
  originalPageCount: number
): boolean {
  if (seq.length !== originalPageCount) return true;
  for (let i = 0; i < seq.length; i++) {
    if (
      seq[i].kind !== 'source' ||
      seq[i].sourcePageNumber !== i + 1 ||
      seq[i].extraRotationCW !== 0
    ) {
      return true;
    }
  }
  return false;
}

export function getExcludedSourcePages(
  seq: LogicalPageEntry[],
  originalPageCount: number
): number[] {
  const present = new Set<number>();
  for (const e of seq) {
    if (e.kind === 'source' && e.sourcePageNumber !== null) {
      present.add(e.sourcePageNumber);
    }
  }
  const excluded: number[] = [];
  for (let p = 1; p <= originalPageCount; p++) {
    if (!present.has(p)) excluded.push(p);
  }
  return excluded;
}

function stepRotationCW(
  curr: RotationCWOption,
  deltaDeg: 90 | -90 = 90
): RotationCWOption {
  const next = (((curr + deltaDeg) % 360) + 360) % 360;
  if (next === 90 || next === 180 || next === 270) return next;
  return 0;
}

export function rotateLogicalPage(
  seq: LogicalPageEntry[],
  entryId: string,
  deltaDeg: 90 | -90 = 90
): LogicalPageEntry[] {
  return seq.map((entry) => {
    if (entry.id !== entryId || entry.kind === 'blank') return entry;
    return {
      ...entry,
      extraRotationCW: stepRotationCW(entry.extraRotationCW, deltaDeg),
    };
  });
}

export function rotateSelectedLogicalPages(
  seq: LogicalPageEntry[],
  selectedIds: Set<string>,
  deltaDeg: 90 | -90 = 90
): LogicalPageEntry[] {
  if (selectedIds.size === 0) return seq;
  return seq.map((entry) => {
    if (!selectedIds.has(entry.id) || entry.kind === 'blank') return entry;
    return {
      ...entry,
      extraRotationCW: stepRotationCW(entry.extraRotationCW, deltaDeg),
    };
  });
}

export function removeLogicalPages(
  seq: LogicalPageEntry[],
  idsToRemove: Set<string>
): { next: LogicalPageEntry[]; blockedReason: string | null } {
  if (idsToRemove.size === 0) {
    return { next: seq, blockedReason: null };
  }
  const remaining = seq.filter((entry) => !idsToRemove.has(entry.id));
  if (remaining.length === 0) {
    return {
      next: seq,
      blockedReason: 'At least 1 page must remain in your document.',
    };
  }
  return { next: remaining, blockedReason: null };
}

export function removeBlankSourcePagesFromSequence(
  seq: LogicalPageEntry[],
  blankSourcePageNumbers: number[]
): { next: LogicalPageEntry[]; blockedReason: string | null } {
  const blankSet = new Set(blankSourcePageNumbers);
  const remaining = seq.filter(
    (entry) =>
      entry.kind === 'blank' ||
      entry.sourcePageNumber === null ||
      !blankSet.has(entry.sourcePageNumber)
  );
  if (remaining.length === 0) {
    return {
      next: seq,
      blockedReason: 'All pages appear blank, so at least 1 page must remain.',
    };
  }
  return { next: remaining, blockedReason: null };
}

export function reorderLogicalPage(
  seq: LogicalPageEntry[],
  fromIndex: number,
  toIndex: number
): LogicalPageEntry[] {
  if (
    fromIndex < 0 ||
    fromIndex >= seq.length ||
    toIndex < 0 ||
    toIndex >= seq.length ||
    fromIndex === toIndex
  ) {
    return seq;
  }
  const copy = [...seq];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}

export function insertBlankPageAt(
  seq: LogicalPageEntry[],
  atIndex: number
): { next: LogicalPageEntry[]; insertedId: string } {
  const clamped = Math.max(0, Math.min(seq.length, atIndex));
  const insertedId = nextBlankId();
  const blankEntry: LogicalPageEntry = {
    id: insertedId,
    kind: 'blank',
    sourcePageNumber: null,
    extraRotationCW: 0,
  };
  const copy = [...seq];
  copy.splice(clamped, 0, blankEntry);
  return { next: copy, insertedId };
}

export function parsePageRangeInput(
  rawInput: string,
  totalOriginalPages: number
): { ok: true; pageNumbers: number[] } | { ok: false; error: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Enter a page range such as "1–20", "1–10, 15–30", or "1, 3, 5".',
    };
  }

  if (/^all$/i.test(trimmed)) {
    return {
      ok: true,
      pageNumbers: Array.from({ length: totalOriginalPages }, (_, i) => i + 1),
    };
  }

  // Normalize en-dash and em-dash to standard hyphen
  const normalized = trimmed.replace(/[\u2013\u2014]/g, '-');
  const rawParts = normalized.split(',');
  const result: number[] = [];
  const seen = new Set<number>();

  for (const rawPart of rawParts) {
    const part = rawPart.trim();
    if (!part) {
      return {
        ok: false,
        error: 'Check your commas — empty segment found in page range.',
      };
    }

    const singleMatch = /^(\d+)$/.exec(part);
    if (singleMatch) {
      const pageNum = Number(singleMatch[1]);
      if (pageNum < 1 || pageNum > totalOriginalPages) {
        return {
          ok: false,
          error: `Page ${pageNum} is out of range (document has ${totalOriginalPages} ${totalOriginalPages === 1 ? 'page' : 'pages'}).`,
        };
      }
      if (!seen.has(pageNum)) {
        seen.add(pageNum);
        result.push(pageNum);
      }
      continue;
    }

    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(part);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (start < 1 || start > totalOriginalPages || end < 1 || end > totalOriginalPages) {
        return {
          ok: false,
          error: `Range ${start}–${end} is out of range (valid pages: 1–${totalOriginalPages}).`,
        };
      }
      if (start > end) {
        return {
          ok: false,
          error: `Invalid range ${start}–${end}: start page cannot be greater than end page.`,
        };
      }
      for (let p = start; p <= end; p++) {
        if (!seen.has(p)) {
          seen.add(p);
          result.push(p);
        }
      }
      continue;
    }

    return {
      ok: false,
      error: `Invalid syntax "${part}". Use formats like "1–20", "1–10, 15–30", or "1, 3, 5".`,
    };
  }

  if (result.length === 0) {
    return {
      ok: false,
      error: 'No valid pages matched that range.',
    };
  }

  return { ok: true, pageNumbers: result };
}

export function applyPageRangeFilterToSequence(
  currentSeq: LogicalPageEntry[],
  rawInput: string,
  totalOriginalPages: number
):
  | { ok: true; next: LogicalPageEntry[]; pageNumbers: number[] }
  | { ok: false; error: string } {
  const parsed = parsePageRangeInput(rawInput, totalOriginalPages);
  if (parsed.ok === false) return parsed;

  // Preserve any pre-applied per-page CW rotations from existing sequence
  const existingRotByPage = new Map<number, RotationCWOption>();
  for (const entry of currentSeq) {
    if (entry.kind === 'source' && entry.sourcePageNumber !== null) {
      existingRotByPage.set(entry.sourcePageNumber, entry.extraRotationCW);
    }
  }

  const next: LogicalPageEntry[] = parsed.pageNumbers.map((pageNum) => ({
    id: `src-${pageNum}`,
    kind: 'source',
    sourcePageNumber: pageNum,
    extraRotationCW: existingRotByPage.get(pageNum) ?? 0,
  }));

  return { ok: true, next, pageNumbers: parsed.pageNumbers };
}

export interface PageSequenceHistory {
  past: LogicalPageEntry[][];
  present: LogicalPageEntry[];
  future: LogicalPageEntry[][];
}

export function createPageSequenceHistory(pageCount: number): PageSequenceHistory {
  return {
    past: [],
    present: createInitialLogicalSequence(pageCount),
    future: [],
  };
}

export function hydratePageSequenceHistory(
  sequence: LogicalPageEntry[]
): PageSequenceHistory {
  return {
    past: [],
    present: sequence,
    future: [],
  };
}

export function commitPageSequence(
  history: PageSequenceHistory,
  next: LogicalPageEntry[]
): PageSequenceHistory {
  if (areSequencesEqual(history.present, next)) return history;
  return {
    past: [...history.past.slice(-24), history.present],
    present: next,
    future: [],
  };
}

export function undoPageSequence(
  history: PageSequenceHistory
): PageSequenceHistory {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redoPageSequence(
  history: PageSequenceHistory
): PageSequenceHistory {
  if (history.future.length === 0) return history;
  const next = history.future[0];
  return {
    past: [...history.past, history.present],
    present: next,
    future: history.future.slice(1),
  };
}

export function resetPageSequenceHistory(
  history: PageSequenceHistory,
  originalPageCount: number
): PageSequenceHistory {
  return commitPageSequence(history, createInitialLogicalSequence(originalPageCount));
}
