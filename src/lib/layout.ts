// פריסת העץ: כל דור בשורה, בני זוג צמודים, וילדים מתחת להורים. הבכור מימין.
import type { Person } from './api';
import { childrenOf, generations, indexOf } from './kin';

export const CARD_W = 128;
export const CARD_H = 206;
export const ROW = 326; // גובה כרטיס ועוד 120 בין דור לדור
const PHOTO_MID = 52; // אמצע מסגרת התמונה, שם עובר קו הזוג
// רשת אחת לכל העץ: 32 בין בני זוג, 48 בין אחים, 96 בין משפחות. קו האחים עובר בדיוק באמצע בין הדורות
const PAIR_GAP = 32;
const SIB_GAP = 48;
const TREE_GAP = 96;

interface Unit { a: Person; b: Person | null; kids: Unit[]; w: number }
export interface Edge { key: string; from: string[]; to: string; d: string }
export interface Layout {
  pos: Map<string, { x: number; y: number; gen: number }>;
  edges: Edge[];
  pairs: { key: string; a: string; b: string; x1: number; x2: number; y: number }[];
  width: number;
  height: number;
  gens: { gen: number; y: number; count: number; from: number | null; to: number | null }[];
}

export function layoutTree(people: Person[]): Layout {
  const ix = indexOf(people);
  const gen = generations(people);
  const placed = new Set<string>();
  const hasParents = (p: Person) => !!((p.parent_a && ix.has(p.parent_a)) || (p.parent_b && ix.has(p.parent_b)));

  const build = (a: Person): Unit => {
    placed.add(a.id);
    const partner = a.partner_id ? ix.get(a.partner_id) : undefined;
    const b = partner && !placed.has(partner.id) ? partner : null;
    if (b) placed.add(b.id);
    const kids: Unit[] = [];
    const seen = new Set<string>();
    // סדר האחים: קודם הסדר הידני, ואחריו לפי תאריך לידה
    const byOrder = (p: Person, q: Person) => (p.sort ?? 1e9) - (q.sort ?? 1e9) || (p.birth_date || '9').localeCompare(q.birth_date || '9');
    for (const kid of [...childrenOf(a.id, people), ...(b ? childrenOf(b.id, people) : [])].sort(byOrder)) {
      if (seen.has(kid.id) || placed.has(kid.id)) continue;
      seen.add(kid.id);
      kids.push(build(kid));
    }
    const own = b ? CARD_W * 2 + PAIR_GAP : CARD_W;
    const below = kids.reduce((s, k) => s + k.w, 0) + SIB_GAP * Math.max(0, kids.length - 1);
    return { a, b, kids, w: Math.max(own, below) };
  };

  const order = [...people].sort((p, q) => gen.get(p.id)! - gen.get(q.id)! || (p.birth_date || '9').localeCompare(q.birth_date || '9'));
  const roots: Unit[] = [];
  for (const p of order) {
    if (placed.has(p.id) || hasParents(p)) continue;
    const partner = p.partner_id ? ix.get(p.partner_id) : undefined;
    if (partner && hasParents(partner)) continue; // מי שהתחתן לתוך המשפחה מוצב ליד בן הזוג
    roots.push(build(p));
  }
  for (const p of order) if (!placed.has(p.id)) roots.push(build(p));

  const pos = new Map<string, { x: number; y: number; gen: number }>();
  const place = (u: Unit, x0: number) => {
    const own = u.b ? CARD_W * 2 + PAIR_GAP : CARD_W;
    const ga = gen.get(u.a.id)!;
    const ux = x0 + (u.w - own) / 2;
    pos.set(u.a.id, { x: Math.round(ux), y: ga * ROW, gen: ga });
    if (u.b) pos.set(u.b.id, { x: Math.round(ux) + CARD_W + PAIR_GAP, y: ga * ROW, gen: ga });
    const below = u.kids.reduce((s, k) => s + k.w, 0) + SIB_GAP * Math.max(0, u.kids.length - 1);
    let kx = x0 + (u.w - below) / 2;
    for (const k of u.kids) { place(k, kx); kx += k.w + SIB_GAP; }
  };
  let x = 0;
  for (const r of roots) { place(r, x); x += r.w + TREE_GAP; }
  const width = Math.max(CARD_W, x - TREE_GAP);
  for (const v of pos.values()) v.x = width - v.x - CARD_W; // היפוך: הבכור מימין

  const maxGen = Math.max(0, ...[...pos.values()].map((v) => v.gen));
  const height = maxGen * ROW + CARD_H;

  const pairs: Layout['pairs'] = [];
  const donePair = new Set<string>();
  for (const p of people) {
    const q = p.partner_id ? ix.get(p.partner_id) : undefined;
    if (!q) continue;
    const key = [p.id, q.id].sort().join('|');
    if (donePair.has(key)) continue;
    donePair.add(key);
    const A = pos.get(p.id)!, B = pos.get(q.id)!;
    if (A.y !== B.y) continue;
    const [l, r] = A.x < B.x ? [A, B] : [B, A];
    pairs.push({ key, a: p.id, b: q.id, x1: l.x + CARD_W, x2: r.x, y: A.y + PHOTO_MID });
  }

  const edges: Edge[] = [];
  for (const p of people) {
    const pars = [p.parent_a, p.parent_b].filter((id): id is string => !!id && pos.has(id));
    if (!pars.length) continue;
    const c = pos.get(p.id)!;
    const P = pars.map((id) => pos.get(id)!);
    const adjacent = P.length === 2 && P[0].y === P[1].y && Math.abs(P[0].x - P[1].x) <= CARD_W + PAIR_GAP + 1;
    const sx = adjacent ? (P[0].x + P[1].x) / 2 + CARD_W / 2 : P[0].x + CARD_W / 2;
    const sy = adjacent ? P[0].y + PHOTO_MID : P[0].y + CARD_H;
    const cx = c.x + CARD_W / 2;
    const midY = c.y - (ROW - CARD_H) / 2;
    edges.push({ key: `${pars.join('+')}>${p.id}`, from: pars, to: p.id, d: `M${sx},${sy}V${midY}H${cx}V${c.y}` });
  }

  const gens: Layout['gens'] = [];
  for (let i = 0; i <= maxGen; i++) {
    const row = people.filter((p) => pos.get(p.id)?.gen === i);
    const years = row.map((p) => (p.birth_date ? Number(p.birth_date.slice(0, 4)) : NaN)).filter((n) => !isNaN(n));
    gens.push({ gen: i, y: i * ROW, count: row.length, from: years.length ? Math.min(...years) : null, to: years.length ? Math.max(...years) : null });
  }
  return { pos, edges, pairs, width, height, gens };
}
