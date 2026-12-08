import { useMemo, useState } from "react";
import type { Thread } from "./model";

/** Settings → Wellbeing → Reflect: a recap of how you've used Ditto, worked out
 * on this Mac from your own chats. Incognito chats are never included. */

const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const stop = new Set(
  "a an and the of to in on for with by from at is are be it this that my your our new chat session about how what why when can do does help me i you we fix make use using into vs or not".split(
    " ",
  ),
);

export type Reflection = {
  chats: number;
  messages: number;
  activeDays: number;
  streak: number;
  busiestDay: string | null;
  busiestHour: number | null;
  topics: { word: string; chats: number }[];
  code: number;
};

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

export function reflection(threads: Thread[], months: number, now = Date.now()): Reflection {
  const since = new Date(now);
  since.setMonth(since.getMonth() - months);
  const from = since.getTime();
  const byDay = new Array(7).fill(0),
    byHour = new Array(24).fill(0);
  const active = new Set<string>();
  const topics = new Map<string, number>();
  let chats = 0,
    messages = 0,
    code = 0;
  for (const t of threads) {
    if (t.incognito) continue;
    // Messages without a time (old history) count at the chat's time.
    const sent = t.messages.filter((m) => m.role === "user").map((m) => m.at ?? t.at);
    const inRange = sent.filter((at) => at >= from && at <= now);
    if (!inRange.length && !(t.at >= from && t.at <= now && sent.length)) continue;
    chats++;
    if (t.mode === "code") code++;
    for (const at of inRange) {
      const d = new Date(at);
      messages++;
      byDay[d.getDay()]++;
      byHour[d.getHours()]++;
      active.add(dayKey(d));
    }
    const words = new Set(
      t.title
        .toLowerCase()
        .split(/[^a-z0-9+#.-]+/)
        .map((w) => w.replace(/^[.-]+|[.-]+$/g, ""))
        .filter((w) => w.length > 2 && !stop.has(w) && !/^\d+$/.test(w)),
    );
    words.forEach((w) => topics.set(w, (topics.get(w) ?? 0) + 1));
  }
  // Longest run of consecutive active days.
  let streak = 0,
    run = 0;
  for (let d = new Date(from); d.getTime() <= now; d.setDate(d.getDate() + 1)) {
    run = active.has(dayKey(d)) ? run + 1 : 0;
    streak = Math.max(streak, run);
  }
  const top = (list: number[]) => (Math.max(...list) > 0 ? list.indexOf(Math.max(...list)) : null);
  const day = top(byDay);
  return {
    chats,
    messages,
    activeDays: active.size,
    streak,
    busiestDay: day === null ? null : days[day],
    busiestHour: top(byHour),
    topics: [...topics]
      .filter(([, n]) => n > 1 || topics.size < 6)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 5)
      .map(([word, n]) => ({ word, chats: n })),
    code,
  };
}

const hourName = (h: number) => {
  const part =
    h < 5
      ? "late at night"
      : h < 12
        ? "in the morning"
        : h < 17
          ? "in the afternoon"
          : h < 21
            ? "in the evening"
            : "at night";
  const at = new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: "numeric" });
  return `${part}, around ${at}`;
};

/** A few plain observations about the way you work. */
export function observations(r: Reflection, months: number): string[] {
  if (!r.messages) return [];
  const out: string[] = [];
  if (r.busiestDay && r.busiestHour !== null)
    out.push(`You use Ditto most on ${r.busiestDay}s, usually ${hourName(r.busiestHour)}.`);
  if (r.busiestHour !== null && (r.busiestHour >= 23 || r.busiestHour < 5))
    out.push("A lot of your chats happen late. Quiet hours can pause notifications overnight.");
  const perDay = r.messages / Math.max(1, r.activeDays);
  out.push(
    `On the ${r.activeDays} ${r.activeDays === 1 ? "day" : "days"} you used it, you sent about ${Math.round(perDay)} ${
      Math.round(perDay) === 1 ? "message" : "messages"
    } a day.`,
  );
  if (r.code && r.code > r.chats / 2) out.push("Most of your time went to code sessions.");
  else if (r.code && r.code * 2 === r.chats) out.push("Your time was split evenly between chats and code sessions.");
  if (r.streak >= 5) out.push(`Your longest run was ${r.streak} days in a row.`);
  else if (r.activeDays && r.activeDays < months * 4) out.push("You dip in now and then rather than every day.");
  return out;
}

const periods = [
  [1, "Past month"],
  [3, "Past 3 months"],
  [6, "Past 6 months"],
  [12, "Past year"],
] as const;

export function Reflect({ threads }: { threads: Thread[] }) {
  const [months, setMonths] = useState(1);
  const r = useMemo(() => reflection(threads, months), [threads, months]);
  const notes = observations(r, months);
  return (
    <section className="reflect" aria-label="Reflect">
      <div className="reflect-head">
        <div>
          <h3>Reflect</h3>
          <p className="muted">
            A recap of how you've used Ditto, worked out on this Mac. Incognito chats are left out.
          </p>
        </div>
        <select aria-label="Recap period" value={months} onChange={(e) => setMonths(Number(e.target.value))}>
          {periods.map(([m, name]) => (
            <option key={m} value={m}>
              {name}
            </option>
          ))}
        </select>
      </div>
      {!r.messages ? (
        <p className="muted">Nothing to recap for this period yet.</p>
      ) : (
        <>
          <div className="reflect-stats">
            <div>
              <strong>{r.chats}</strong>
              <span>{r.chats === 1 ? "chat" : "chats"}</span>
            </div>
            <div>
              <strong>{r.messages}</strong>
              <span>{r.messages === 1 ? "message sent" : "messages sent"}</span>
            </div>
            <div>
              <strong>{r.activeDays}</strong>
              <span>{r.activeDays === 1 ? "active day" : "active days"}</span>
            </div>
            <div>
              <strong>{r.busiestDay ?? "—"}</strong>
              <span>busiest day</span>
            </div>
          </div>
          {r.topics.length > 0 && (
            <div className="reflect-topics">
              <span className="muted">What took your time</span>
              <ul>
                {r.topics.map((t) => (
                  <li key={t.word}>
                    {t.word}
                    <small>{t.chats}</small>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <ul className="reflect-notes">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
