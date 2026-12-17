export interface EmittedLine {
  t: string;
  ref?: string | null;
}

export interface DiffResult {
  m: Record<number, [number, number]>;
  first: number;
  n: number;
}

export function cxDiff(oldLines: string[], newLines: string[]): DiffResult {
  let p = 0;
  let q = 0;
  const m: Record<number, [number, number]> = {};
  let first = -1;
  let cnt = 0;

  while (p < oldLines.length && p < newLines.length && oldLines[p] === newLines[p]) p++;
  while (q < oldLines.length - p && q < newLines.length - p && oldLines[oldLines.length - 1 - q] === newLines[newLines.length - 1 - q]) q++;

  for (let i = p; i < newLines.length - q; i++) {
    const a = newLines[i];
    const b = i < oldLines.length - q ? oldLines[i] : "";
    let x = 0;
    let y = 0;
    cnt++;
    while (x < a.length && x < b.length && a[x] === b[x]) x++;
    while (y < a.length - x && y < b.length - x && a[a.length - 1 - y] === b[b.length - 1 - y]) y++;
    let s = x;
    let e = a.length - y;
    while (s > 0 && /[\w#.%-]/.test(a[s - 1])) s--;
    while (e < a.length && /[\w#.%-]/.test(a[e])) e++;
    if (e <= s) {
      s = Math.max(0, a.search(/\S/));
      e = a.length;
    }
    m[i] = [s, e];
    if (first < 0) first = i;
  }
  return { m, first, n: cnt };
}
