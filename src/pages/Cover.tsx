import { useMemo } from 'react';
import { useStore } from '../App';
import { blank, type Person } from '../lib/api';
import { CARD_H, CARD_W, layoutTree } from '../lib/layout';
import { pathBetween } from '../lib/kin';

// בלי עץ: שלד של ארבעה דורות, כדי שהכריכה תראה את הצורה לפני שיש נתונים.
function skeleton(): Person[] {
  const mk = (name: string, d: Partial<Person> = {}) => blank({ name, ...d });
  const a = mk('a'), b = mk('b', { partner_id: a.id });
  a.partner_id = b.id;
  const out = [a, b];
  for (let i = 0; i < 3; i++) {
    const c = mk('c' + i, { parent_a: a.id, parent_b: b.id }), s = mk('s' + i, { partner_id: c.id });
    c.partner_id = s.id;
    out.push(c, s);
    for (let j = 0; j < 2 + (i % 2); j++) {
      const g = mk('g' + i + j, { parent_a: c.id, parent_b: s.id });
      out.push(g);
      if (j === 0) { const t = mk('t' + i, { partner_id: g.id }); g.partner_id = t.id; out.push(t, mk('k' + i, { parent_a: g.id, parent_b: t.id }), mk('l' + i, { parent_a: g.id, parent_b: t.id })); }
    }
  }
  return out;
}

/** אמנות הכריכה: העץ עצמו כמפת קווים. הקו הירוק הוא המסלול ממני אל הילד הרחוק ביותר. */
export function CoverArt() {
  const s = useStore();
  const people = s.people.length >= 3 ? s.people : useMemoSkeleton();
  const L = useMemo(() => layoutTree(people), [people]);
  const far = useMemo(() => {
    const from = s.me && L.pos.has(s.me) ? s.me : people[people.length - 1].id;
    let best: string[] = [];
    for (const p of people) { const path = pathBetween(from, p.id, people); if (path.length > best.length) best = path; }
    return new Set(best.slice(1).map((id, i) => [best[i], id].sort().join('|')));
  }, [people, L, s.me]);
  const pad = 60;
  return (
    <svg className="cover-art" viewBox={`${-pad} ${-pad} ${L.width + pad * 2} ${L.height + pad * 2}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="העץ המשפחתי כמפת קווים">
      {L.edges.map((e, i) => {
        const hot = e.from.some((f) => far.has([f, e.to].sort().join('|')));
        return <path key={e.key} d={e.d} pathLength={1} className={hot ? 'hot' : ''} style={{ animationDelay: `${Math.min(i * 30, 1500)}ms` }} />;
      })}
      {L.pairs.map((p) => <line key={p.key} x1={p.x1 - 2} x2={p.x2 + 2} y1={p.y} y2={p.y} className={far.has(p.key) ? 'hot' : ''} />)}
      {people.map((p) => { const at = L.pos.get(p.id)!; return <rect key={p.id} x={at.x + CARD_W / 2 - 22} y={at.y + CARD_H / 2 - 50} width={44} height={44} className={p.id === s.me ? 'me' : ''} />; })}
    </svg>
  );
}
let cached: Person[] | null = null;
const useMemoSkeleton = () => (cached ??= skeleton());

export function Cover() {
  return (
    <div className="cover">
      <app-cover src="/cover.json">
        <div slot="art"><CoverArt /></div>
        {/* מוצג רק אם הרכיב המשותף לא נטען */}
        <div className="cover-fallback">
          <div className="cover-fallback-art"><CoverArt /></div>
          <div>
            <h1>עץ משפחתי <small>מי זה בשבילי</small></h1>
            <p className="haiku">פנים בלי שם<br />קו אחד מחבר<br />עכשיו אני מכירה</p>
            <p>כל ילד במשפחה מוכר בשמו, בפניו ובקשר שלו אליך.</p>
            <a className="btn" href="#/open">פתיחה</a>
          </div>
        </div>
      </app-cover>
    </div>
  );
}
