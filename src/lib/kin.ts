// קרבה, גיל ודורות. הכול מחושב מהנתונים, שום דבר לא נכתב ביד.
import type { Person, Gender } from './api';

export type Index = Map<string, Person>;
export const indexOf = (people: Person[]): Index => new Map(people.map((p) => [p.id, p]));

export function parentsOf(p: Person, ix: Index): Person[] {
  return [p.parent_a, p.parent_b].map((id) => (id ? ix.get(id) : undefined)).filter((x): x is Person => !!x);
}
const byBirth = (a: Person, b: Person) =>
  (a.birth_date || '9999').localeCompare(b.birth_date || '9999') || a.name.localeCompare(b.name, 'he');
export function childrenOf(id: string, people: Person[]): Person[] {
  return people.filter((p) => p.parent_a === id || p.parent_b === id).sort(byBirth);
}

/* ---------- גיל ---------- */
const g = (gender: Gender, m: string, f: string) => (gender === 'm' ? m : gender === 'f' ? f : `${m}/${f}`);

export function ageOf(birth: string | null, now = new Date()): { years: number; months: number } | null {
  if (!birth) return null;
  const b = new Date(birth + 'T00:00:00');
  if (isNaN(+b)) return null;
  let months = (now.getFullYear() - b.getFullYear()) * 12 + now.getMonth() - b.getMonth();
  if (now.getDate() < b.getDate()) months--;
  if (months < 0) return null;
  return { years: Math.floor(months / 12), months: months % 12 };
}
export function ageText(p: Person, now = new Date()): string {
  const a = ageOf(p.birth_date, now);
  if (!a) return '';
  const pre = g(p.gender, 'בן', 'בת');
  if (a.years === 0) return a.months <= 1 ? `${pre} חודש` : `${pre} ${a.months} חודשים`;
  return `${pre} ${a.years}`;
}
export function daysToBirthday(birth: string | null, now = new Date()): number | null {
  if (!birth) return null;
  const b = new Date(birth + 'T00:00:00');
  if (isNaN(+b)) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = new Date(today.getFullYear(), b.getMonth(), b.getDate());
  if (next < today) next = new Date(today.getFullYear() + 1, b.getMonth(), b.getDate());
  return Math.round((+next - +today) / 86400000);
}

/* ---------- דורות ---------- */
export function generations(people: Person[]): Map<string, number> {
  const ix = indexOf(people);
  const gen = new Map<string, number>();
  for (const start of people) {
    if (gen.has(start.id)) continue;
    const comp: string[] = [];
    gen.set(start.id, 0);
    const queue = [start];
    while (queue.length) {
      const p = queue.shift()!;
      comp.push(p.id);
      const cur = gen.get(p.id)!;
      const step = (q: Person | undefined, d: number) => {
        if (q && !gen.has(q.id)) { gen.set(q.id, cur + d); queue.push(q); }
      };
      parentsOf(p, ix).forEach((q) => step(q, -1));
      childrenOf(p.id, people).forEach((q) => step(q, 1));
      if (p.partner_id) step(ix.get(p.partner_id), 0);
    }
    const min = Math.min(...comp.map((id) => gen.get(id)!));
    comp.forEach((id) => gen.set(id, gen.get(id)! - min));
  }
  return gen;
}

/* ---------- קרבה ---------- */
function ancestors(id: string, ix: Index): Map<string, { d: number; via: string | null }> {
  const out = new Map<string, { d: number; via: string | null }>([[id, { d: 0, via: null }]]);
  const queue = [id];
  while (queue.length) {
    const cur = queue.shift()!;
    const p = ix.get(cur);
    if (!p) continue;
    for (const par of parentsOf(p, ix)) {
      if (!out.has(par.id)) { out.set(par.id, { d: out.get(cur)!.d + 1, via: cur }); queue.push(par.id); }
    }
  }
  return out;
}

/** שם הקרבה כשהיא מוגדרת בעברית במילה או שתיים. null כשצריך לתאר דרך קרוב אחר. */
function base(u: number, d: number, gender: Gender): string | null {
  const k = `${u},${d}`;
  const t: Record<string, [string, string]> = {
    '1,0': ['אבא', 'אמא'], '2,0': ['סבא', 'סבתא'], '3,0': ['סבא רבא', 'סבתא רבתא'],
    '0,1': ['בן', 'בת'], '0,2': ['נכד', 'נכדה'], '0,3': ['נין', 'נינה'],
    '1,1': ['אח', 'אחות'], '1,2': ['אחיין', 'אחיינית'],
    '2,1': ['דוד', 'דודה'], '2,2': ['בן דוד', 'בת דודה'],
    '3,1': ['דוד של ההורים', 'דודה של ההורים'], '3,2': ['בן דוד של ההורים', 'בת דודה של ההורים'],
    '3,3': ['בן דוד שני', 'בת דודה שנייה'],
  };
  if (t[k]) return g(gender, t[k][0], t[k][1]);
  if (d === 0 && u > 3) return g(gender, 'סב קדמון', 'סבתא קדמונית');
  return null;
}

function blood(me: string, other: string, ix: Index): string | null {
  if (me === other) return 'אני';
  const up = ancestors(me, ix);
  const down = ancestors(other, ix);
  let best: { id: string; u: number; d: number } | null = null;
  for (const [id, a] of up) {
    const b = down.get(id);
    if (b && (!best || a.d + b.d < best.u + best.d)) best = { id, u: a.d, d: b.d };
  }
  if (!best) return null;
  const target = ix.get(other)!;
  const direct = base(best.u, best.d, target.gender);
  if (direct) return direct;
  // המסלול מהאב המשותף אל האדם, כדי לתאר אותו דרך הקרוב שיש לו שם: "בת של בן דוד".
  const chain: string[] = [];
  for (let cur: string | null = best.id; cur; cur = down.get(cur)!.via) chain.push(cur);
  for (let d0 = best.d - 1; d0 >= 1; d0--) {
    const anchor = ix.get(chain[d0]);
    const name = anchor && base(best.u, d0, anchor.gender);
    if (!name) continue;
    const diff = best.d - d0;
    const lead = diff === 1 ? g(target.gender, 'בן', 'בת') : diff === 2 ? g(target.gender, 'נכד', 'נכדה') : g(target.gender, 'צאצא', 'צאצאית');
    return `${lead} של ${name}`;
  }
  return g(target.gender, 'קרוב רחוק', 'קרובה רחוקה');
}

/** מה האדם הזה בשבילי. מחרוזת ריקה כשאין קשר בעץ. */
export function relation(me: string | null, other: string, ix: Index): string {
  if (!me || !ix.has(me) || !ix.has(other)) return '';
  const direct = blood(me, other, ix);
  if (direct) return direct;
  const target = ix.get(other)!;
  const mine = ix.get(me)!;
  if (mine.partner_id === other || target.partner_id === me) return g(target.gender, 'בן זוגי', 'בת זוגי');
  if (target.partner_id) {
    const via = blood(me, target.partner_id, ix);
    if (via) return `${g(target.gender, 'בן הזוג', 'בת הזוג')} של ${via}`;
  }
  if (mine.partner_id) {
    const via = blood(mine.partner_id, other, ix);
    if (via && via !== 'אני') return `${via}, מצד ${g(ix.get(mine.partner_id)!.gender, 'בן זוגי', 'בת זוגי')}`;
  }
  return '';
}

/** המסלול הקצר ביני לבין אדם אחר, דרך הורים, ילדים ובני זוג. */
export function pathBetween(a: string | null, b: string | null, people: Person[]): string[] {
  if (!a || !b) return [];
  const ix = indexOf(people);
  if (!ix.has(a) || !ix.has(b)) return [];
  const prev = new Map<string, string | null>([[a, null]]);
  const queue = [a];
  while (queue.length) {
    const cur = queue.shift()!;
    if (cur === b) break;
    const p = ix.get(cur)!;
    const near = [...parentsOf(p, ix), ...childrenOf(cur, people)];
    if (p.partner_id && ix.has(p.partner_id)) near.push(ix.get(p.partner_id)!);
    for (const n of near) if (!prev.has(n.id)) { prev.set(n.id, cur); queue.push(n.id); }
  }
  if (!prev.has(b)) return [];
  const out: string[] = [];
  for (let cur: string | null = b; cur; cur = prev.get(cur) ?? null) out.push(cur);
  return out.reverse();
}

/** "הילדים של בני הדודים": כל מי שהקרבה אליו עוברת דרך בן דוד או בת דודה. */
export function cousinsKids(me: string | null, people: Person[]): Person[] {
  if (!me) return [];
  const ix = indexOf(people);
  return people.filter((p) => /^(בן|בת|בן\/בת|נכד|נכדה|נכד\/נכדה) של (בן דוד|בת דודה|בן דוד\/בת דודה)$/.test(relation(me, p.id, ix)));
}

/* ---------- הוספה מהירה ---------- */
/** "דנה 12.3.2015, יואב 2018, נועה" הופך לרשימת שמות ותאריכים. */
export function parseQuick(text: string): { name: string; birth_date: string | null }[] {
  return text.split(/[,\n;]+/).map((raw) => {
    let s = raw.trim();
    let birth: string | null = null;
    const full = s.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/);
    const year = s.match(/\b(19|20)\d{2}\b/);
    if (full) {
      const y = full[3].length === 2 ? (Number(full[3]) > 30 ? '19' : '20') + full[3] : full[3];
      birth = `${y}-${full[2].padStart(2, '0')}-${full[1].padStart(2, '0')}`;
      s = s.replace(full[0], '');
    } else if (year) {
      birth = `${year[0]}-01-01`;
      s = s.replace(year[0], '');
    }
    return { name: s.replace(/[()]/g, '').replace(/\s+/g, ' ').trim(), birth_date: birth };
  }).filter((x) => x.name.length > 0 && x.name.length <= 60);
}
