/** Project knowledge, like a Claude project's: when every file fits, chats get
 * them all; when they don't, Ditto searches them on this Mac (BM25 over
 * chunks) and sends the parts that best match what you just asked. */

export type KnowledgeFile = { path: string; text: string };
export type Knowledge = { files: string[]; searched: boolean; used: number; total: number };

const CHUNK = 1800;
const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^\p{L}\p{N}_]+/u)
    .flatMap((w) => [w, ...w.split("_")])
    .filter((w) => w.length > 1);

/** Splits a file on blank lines into chunks of about CHUNK characters. */
export function chunks(file: KnowledgeFile) {
  const out: { path: string; start: number; text: string }[] = [];
  const lines = file.text.split("\n");
  let buf: string[] = [],
    size = 0,
    start = 1;
  lines.forEach((line, i) => {
    buf.push(line);
    size += line.length + 1;
    const end = i === lines.length - 1;
    if (end || (size >= CHUNK && (line.trim() === "" || size >= CHUNK * 1.5))) {
      out.push({ path: file.path, start, text: buf.join("\n") });
      buf = [];
      size = 0;
      start = i + 2;
    }
  });
  return out.filter((c) => c.text.trim());
}

/** Everything when it fits the budget; otherwise the best-matching chunks, in file order. */
export function pickKnowledge(files: KnowledgeFile[], query: string, budget: number): Knowledge {
  const total = files.reduce((n, f) => n + f.text.length, 0);
  if (total <= budget)
    return {
      files: files.map((f) => `<file path="${f.path}">\n${f.text}\n</file>`),
      searched: false,
      used: total,
      total,
    };
  const all = files.flatMap(chunks);
  const terms = [...new Set(words(query))];
  const docs = all.map((c) => words(c.path + " " + c.text));
  const avg = docs.reduce((n, d) => n + d.length, 0) / Math.max(1, docs.length);
  const df = new Map<string, number>();
  for (const d of docs) for (const w of new Set(d)) df.set(w, (df.get(w) ?? 0) + 1);
  const score = (d: string[], c: (typeof all)[number]) => {
    let s = 0;
    for (const t of terms) {
      const f = d.filter((w) => w === t).length;
      if (!f) continue;
      const n = df.get(t) ?? 0;
      const idf = Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
      s += (idf * f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (d.length / avg)));
      // A file named for the term is a strong hint.
      if (c.path.toLowerCase().includes(t)) s += idf;
    }
    return s;
  };
  const ranked = all.map((c, i) => ({ c, i, s: score(docs[i], c) })).sort((a, b) => b.s - a.s || a.i - b.i);
  const picked: typeof ranked = [];
  let used = 0;
  for (const r of ranked) {
    if (used + r.c.text.length > budget) continue;
    picked.push(r);
    used += r.c.text.length;
  }
  picked.sort((a, b) => a.i - b.i);
  return {
    files: picked.map(({ c }) => `<file path="${c.path}" from-line="${c.start}">\n${c.text}\n</file>`),
    searched: true,
    used,
    total,
  };
}
