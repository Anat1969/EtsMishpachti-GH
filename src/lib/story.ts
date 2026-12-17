// סיפור המשפחה הופך לעץ. ההבנה נעשית כאן, בדפדפן: שמות ותאריכים של ילדים לא נשלחים לשום מודל.
// הסיפור יכול להגיע מהקלטה, בלי פסיקים, ולכן הפירוק נשען על מילות קשר ולא על פיסוק.
import { blank, newId, type Gender, type Person } from './api';

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const iso = (y: number, m: number, d: number) => {
  const today = new Date().toISOString().slice(0, 10);
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1850) return null;
  const v = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return v <= today ? v : null;
};
const year4 = (y: string) => (y.length === 2 ? Number((Number(y) > 30 ? '19' : '20') + y) : Number(y));
const DATE_RES: [RegExp, (m: RegExpMatchArray) => string | null][] = [
  [/(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{4}|\d{2})(?!\d)/, (m) => iso(year4(m[3]), Number(m[2]), Number(m[1]))],
  [new RegExp(`(\\d{1,2})\\s+(?:ב|ל)?-?(${MONTHS.join('|')})\\s+(\\d{4})`), (m) => iso(Number(m[3]), MONTHS.indexOf(m[2]) + 1, Number(m[1]))],
  [new RegExp(`(?:ב|ל)?-?(${MONTHS.join('|')})\\s+(\\d{4})`), (m) => iso(Number(m[2]), MONTHS.indexOf(m[1]) + 1, 1)],
  [/(?<!\d)((?:19|20)\d{2})(?!\d)/, (m) => iso(Number(m[1]), 1, 1)],
];
/** תאריך מהקלדה או מהקלטה: "1.7.2007", "1 ביולי 2007", "2007". */
export function parseDate(text: string): string | null {
  for (const [re, f] of DATE_RES) { const m = text.match(re); if (m) return f(m); }
  return null;
}
/** תאריך לידה, ולצידו אם ידועה רק השנה ("2007", או גיל). */
export function parseBirth(text: string): { date: string; approx: boolean } | null {
  const t = text.trim();
  const age = /^\d{1,3}$/.test(t) && Number(t) <= 120 ? Number(t) : null;
  if (age !== null) return { date: `${new Date().getFullYear() - age}-01-01`, approx: true };
  const date = parseDate(t);
  return date ? { date, approx: /^(?:19|20)\d{2}$/.test(t) } : null;
}
export const birthText = (p: { birth_date: string | null; birth_approx?: boolean }) => (!p.birth_date ? '' : p.birth_approx ? p.birth_date.slice(0, 4) : showDate(p.birth_date));
export const showDate = (v: string) => { const [y, m, d] = v.split('-').map(Number); return `${d}.${m}.${y}`; };

type Kind = 'married' | 'kids' | 'kidsOf' | 'childOf' | 'sibling' | 'lives' | 'job' | 'grand' | 'grandOf' | 'great' | 'uncle' | 'cousin';
const JOB = new Set(['מקצוע', 'המקצוע', 'מקצועו', 'מקצועה', 'במקצועו', 'במקצועה', 'במקצוע']);
/** og: לשון הפנייה של מי שנמנים אחרי המילה ("אחיות": בנות). raw: השם מגיע בלי ל' בראשו. */
interface Open { kind: Kind; subject: Person | null; gender: Gender; args: string[]; og?: Gender; raw?: boolean }
export interface Story { people: Person[]; changed: Person[]; added: string[]; lines: string[]; unknown: string[]; first: string | null }

const FILL = new Set(['עם', 'יש', 'להם', 'לה', 'לו', 'ולהם', 'והם', 'ויש', 'שלהם', 'שלה', 'שלו', 'הם', 'היא', 'הוא', 'גם', 'את', 'ו', 'שני', 'שתי', 'שלושה', 'שלוש', 'ארבעה', 'ארבע', 'חמישה', 'חמש', 'שישה', 'שש', 'שבעה', 'שבע', 'שמונה', 'תשעה', 'תשע', 'עשרה', 'עשר', ':']);
const KIDS = new Set(['ילדים', 'ילדות', 'בנים', 'בנות', 'הילדים', 'הילדות', 'ילד', 'ילדה']);
const LIVES = new Set(['גרים', 'גר', 'גרה', 'גרות', 'מתגוררים', 'מתגורר', 'מתגוררת']);
const BORN = new Set(['נולד', 'נולדה', 'נולדו', 'יליד', 'ילידת', 'ב', 'בתאריך']);
const isNum = (w: string) => /^\d+$/.test(w);
// מילות בקשה וקישור שאינן שמות: "תוסיף 2 אחיות לענת", "ששמן", "קוראים להן"
const CMD = new Set(['תוסיף', 'תוסיפי', 'תוסיפו', 'הוסף', 'הוסיפי', 'להוסיף', 'תכתוב', 'תכתבי', 'תרשום', 'תרשמי', 'תבנה', 'תבני']);
for (const w of [...CMD, 'בבקשה', 'בשם', 'ששמם', 'ששמן', 'ששמו', 'ששמה', 'שקוראים', 'קוראים', 'עוד', 'הן', 'זה', 'זו', 'זאת', 'אלה', 'אלו', 'היו', 'היה', 'הייתה', 'היתה', 'אחד', 'אחת', 'שתיים', 'שניים']) FILL.add(w);
const COP = new Set(['הוא', 'היא', 'הם', 'הן', 'זה', 'זו', 'זאת', 'אלה', 'אלו']);
type RelKind = 'sibling' | 'kidsOf' | 'childOf' | 'married';
const REL: Record<string, [RelKind, Gender, boolean]> = {
  אח: ['sibling', 'm', false], אחות: ['sibling', 'f', false], אחים: ['sibling', null, true], אחיות: ['sibling', 'f', true],
  בן: ['kidsOf', 'm', false], בת: ['kidsOf', 'f', false], ילד: ['kidsOf', 'm', false], ילדה: ['kidsOf', 'f', false],
  ילדים: ['kidsOf', null, true], ילדות: ['kidsOf', 'f', true], בנים: ['kidsOf', 'm', true], בנות: ['kidsOf', 'f', true],
  אבא: ['childOf', 'm', false], אמא: ['childOf', 'f', false], אימא: ['childOf', 'f', false], הורים: ['childOf', null, true], הורה: ['childOf', null, false],
  בעל: ['married', 'm', false], אישה: ['married', 'f', false], אשה: ['married', 'f', false],
};
const POSS: Record<string, [RelKind, Gender, boolean]> = { בעלה: ['married', 'm', false], אשתו: ['married', 'f', false] };
const relOf = (w: string): { rel: [RelKind, Gender, boolean]; he: boolean } | null =>
  POSS[w] ? { rel: POSS[w], he: true } : REL[w] ? { rel: REL[w], he: w === 'הורים' || w === 'הורה' ? false : false } : w.startsWith('ה') && REL[w.slice(1)] && w !== 'הורים' && w !== 'הורה' ? { rel: REL[w.slice(1)], he: true } : w === 'ההורים' ? { rel: REL['הורים'], he: true } : null;

/** ids שומר מזהה קבוע לכל שם, כדי שהעץ לא יקפוץ בזמן שהסיפור עוד נכתב. */
/** about: אדם שעליו מספרים. משפט בלי שם, כמו "מקצוע מהנדס" או "סבא של גיל", מתייחס אליו. */
/** ניסוחי בן זוג שנכתבים בדרך אחרת, מתורגמים ל"X נשוי ל-Y" שהפרסר כבר מבין */
const NAME = "([^\\s,.]+(?: [^\\s,.]+)?)";
/** מין של בן או בת הזוג לפי המילה עצמה: "בת הזוג של יוני היא מושון" → מושון נקבה. בלי ניחוש לפי השם. */
export function partnerGenders(text: string): [string, Gender][] {
  const out: [string, Gender][] = [];
  for (const m of text.matchAll(new RegExp(`(בן|בת) הזוג של ${NAME} (?:הוא|היא) ${NAME}`, 'g'))) out.push([m[3], m[1] === 'בת' ? 'f' : 'm']);
  for (const m of text.matchAll(new RegExp(`${NAME} (?:הוא|היא) (בן|בת) הזוג של ${NAME}`, 'g'))) out.push([m[1], m[2] === 'בת' ? 'f' : 'm']);
  return out;
}
/** שמות פרטיים נפוצים, לניחוש מין כשהטקסט לא כתב אותו. הניחוש מסומן בסיכום לאישור, ולא נשמר כעובדה בלי אישור. */
const FEMALE_NAMES = new Set(['ענת','אבישג','יפעת','תמר','נועה','מיכל','שירה','רות','מירב','דנה','יעל','ליאור','הדס','אורה','שרה','רחל','לאה','מירי','ענבל','טל','אביגיל','נירית','רונית','הילה','סיגל','ורד','אסתר','יהודית','שולמית','מרים','אלה','ליהי','שני','נעמי','אורנה','רבקה','חנה','דפנה','אסנת','כרמל','אילנה','ציפורה','פנינה','גלית','מורן','אורית']);
const MALE_NAMES = new Set(['נתן','יוני','מושון','יוהד','עילאי','לוטם','דוד','משה','אבי','יוסי','רון','אורי','גיל','דניאל','יוסף','עומר','איתי','אלון','אריאל','ניר','ברק','בני','שמעון','מתן','צבי','יעקב','יצחק','אברהם','אהרון','שלמה','אליהו','מאיר','חיים','אלי','אילן','רועי','ערן']);
/** מין לפי השם הפרטי בלבד. מחזיר null כשלא ברור. */
export function genderByName(name: string): Gender {
  const first = name.trim().split(/\s+/)[0] ?? '';
  if (FEMALE_NAMES.has(first) && !MALE_NAMES.has(first)) return 'f';
  if (MALE_NAMES.has(first) && !FEMALE_NAMES.has(first)) return 'm';
  return null;
}

export function normalizeMates(text: string): string {
  let t = text;
  // "בן הזוג של יוני הוא מושון" / "בת הזוג של יוני היא מושון" → "מושון נשוי ליוני"
  t = t.replace(new RegExp(`(?:בן|בת) הזוג של ${NAME} (?:הוא|היא) ${NAME}`, 'g'), (_, y, x) => `${x} נשוי ל${y}`);
  // "מושון הוא בן הזוג של יוני" / "מושון הוא בעל של יוני" → "מושון נשוי ליוני"
  t = t.replace(new RegExp(`${NAME} (?:הוא|היא) (?:בן|בת) הזוג של ${NAME}`, 'g'), (_, x, y) => `${x} נשוי ל${y}`);
  return t;
}

export function parseStory(rawText: string, existing: Person[], ids: Map<string, string>, about?: string | null): Story {
  const text = normalizeMates(rawText);
  const byId = new Map(existing.map((p) => [p.id, { ...p }]));
  const byName = new Map<string, Person>();
  for (const p of byId.values()) if (!byName.has(p.name)) byName.set(p.name, p);
  const touched = new Set<string>();
  const added: string[] = [];
  const lines: string[] = [];
  const unknown: string[] = [];
  const sibs: [Person, Person][] = [];
  let first: string | null = null;

  const get = (raw: string): Person | null => {
    const name = raw.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name || isNum(name)) return null;
    let p = byName.get(name);
    if (!p) {
      if (!ids.has(name)) ids.set(name, newId());
      p = blank({ name, id: ids.get(name)! });
      byId.set(p.id, p); byName.set(name, p); added.push(p.id);
    }
    return p;
  };
  const touch = (p: Person) => { touched.add(p.id); };
  const wed = (a: Person, b: Person) => {
    if (a.id === b.id) return;
    a.partner_id = b.id; b.partner_id = a.id; touch(a); touch(b);
  };
  const setParents = (c: Person, ps: Person[]) => {
    for (const par of ps) {
      if (par.id === c.id || c.parent_a === par.id || c.parent_b === par.id) continue;
      if (!c.parent_a) c.parent_a = par.id; else if (!c.parent_b) c.parent_b = par.id;
    }
    touch(c);
  };
  const known = (name: string) => byName.has(name);
  const unV = (w: string, i: number) => (i > 0 && w.length > 2 && w.startsWith('ו') && !known(w) ? w.slice(1) : w);

  /** רשימת ילדים או אחים. בלי פסיקים כל מילה היא שם, ועם פסיקים שם יכול להיות בן שתי מילים. */
  const list = (raw: string[]): string[] => {
    const args = [...raw];
    while (args[0] === ',') args.shift();
    while (args[args.length - 1] === ',') args.pop(); // פסיק בסוף שייך למשפט הבא, לא לרשימה
    const words = args.filter((w) => !FILL.has(w) && !isNum(w));
    if (!args.includes(',')) {
      const out: string[] = [];
      for (let i = 0; i < words.length; i++) {
        const two = i + 1 < words.length ? `${unV(words[i], i)} ${words[i + 1]}` : '';
        if (two && known(two)) { out.push(two); i++; } else out.push(unV(words[i], i));
      }
      return out;
    }
    const out: string[] = [];
    let cur: string[] = [];
    words.forEach((w, i) => {
      const split = w === ',' || (i > 0 && w.startsWith('ו') && w.length > 2 && !known(w));
      if (split) { if (cur.length) out.push(cur.join(' ')); cur = w === ',' ? [] : [w.slice(1)]; } else cur.push(w);
    });
    if (cur.length) out.push(cur.join(' '));
    return out;
  };
  /** שני הורים לכל היותר, מופרדים ב"ו". שם יכול להיות בן שתי מילים: "יהודית ועובדיה דוד". */
  const pair = (args: string[]): string[] => {
    const out: string[] = [];
    let cur: string[] = [];
    args.filter((w) => !FILL.has(w)).forEach((w, i) => {
      const split = w === ',' || (i > 0 && w.startsWith('ו') && w.length > 2 && !known(w));
      if (split && out.length < 1) { if (cur.length) out.push(cur.join(' ')); cur = w === ',' ? [] : [w.slice(1)]; } else if (w !== ',') cur.push(w);
    });
    if (cur.length) out.push(cur.slice(0, 3).join(' '));
    return out.slice(0, 2);
  };

  let subject: Person | null = (about && byId.get(about)) || null;
  let couple: Person[] = [];
  const parentsFor = (who: Person | null): Person[] => {
    if (!who) return [];
    const partner = who.partner_id ? byId.get(who.partner_id) : undefined;
    return partner ? [who, partner] : [who];
  };

  const run = (o: Open) => {
    const s = o.subject;
    if (o.kind === 'married') {
      const words = o.args.filter((w) => w !== ',').slice(0, 3);
      if (!s || !words.length) return;
      if (!o.raw) words[0] = words[0].replace(/^ל-?/, '');
      // אחרי השם יכול לבוא המשך המשפט: עוצרים בשם המוכר הארוך ביותר, ואחרת במילה אחת
      let nm = words[0];
      for (let n = Math.min(3, words.length); n > 1; n--) if (known(words.slice(0, n).join(' '))) { nm = words.slice(0, n).join(' '); break; }
      if (o.raw === undefined && words.length > 1 && nm === words[0] && !known(words[0])) nm = words.join(' ');
      const p = get(nm);
      if (!p || p === s) return;
      if (o.og) p.gender = o.og;
      if (o.gender) s.gender = o.gender;
      wed(s, p); couple = [s, p]; subject = s;
      lines.push(`${s.name} ו${p.name} בני זוג`);
    } else if (o.kind === 'kids' || o.kind === 'kidsOf') {
      const ps = o.kind === 'kids' ? (couple.length ? couple : parentsFor(subject)) : parentsFor(s);
      const kids = list(o.args).map(get).filter((k): k is Person => !!k && !ps.includes(k));
      if (!ps.length) { if (kids.length) unknown.push(`של מי הילדים ${kids.map((k) => k.name).join(', ')}?`); return; }
      if (o.kind === 'kidsOf' && s && o.gender) { s.gender = o.gender; touch(s); }
      kids.forEach((k) => { if (o.og) k.gender = o.og; setParents(k, ps); });
      if (kids.length) lines.push(`הילדים של ${ps.map((p) => p.name).join(' ו')}: ${kids.map((k) => k.name).join(', ')}`);
    } else if (o.kind === 'childOf') {
      const ps = pair(o.args).map(get).filter((p): p is Person => !!p);
      if (!s || !ps.length) return;
      if (o.gender) s.gender = o.gender;
      if (o.og && ps.length === 1) ps[0].gender = o.og;
      if (ps.length === 2 && !ps[0].partner_id && !ps[1].partner_id) wed(ps[0], ps[1]);
      ps.forEach(touch); setParents(s, ps); subject = s;
      lines.push(`ההורים של ${s.name}: ${ps.map((p) => p.name).join(' ו')}`);
    } else if (o.kind === 'sibling') {
      const others = list(o.args).map(get).filter((p): p is Person => !!p && p !== s);
      if (!s || !others.length) return;
      if (o.gender) s.gender = o.gender;
      touch(s); others.forEach((x) => { if (o.og) x.gender = o.og; touch(x); sibs.push([s, x]); }); subject = s;
      lines.push(`האחים והאחיות של ${s.name}: ${others.map((p) => p.name).join(', ')}`);
    } else if (o.kind === 'great') {
      // נין של Y: X הוא ילד של נכד של Y. הנכד נלקח מהעץ, או מה שנאמר אחרי "דרך". הילד של Y שביניהם מתקבל רק אם הוא חד-משמעי.
      const cutAt = o.args.indexOf('דרך');
      const root = list(cutAt >= 0 ? o.args.slice(0, cutAt) : o.args).map(get).find((p): p is Person => !!p && p !== s) ?? null;
      if (!s || !root) return;
      if (o.gender) s.gender = o.gender;
      touch(s); subject = s;
      const kidsOfP = (p: Person) => [...byId.values()].filter((c) => c.id !== s.id && (c.parent_a === p.id || c.parent_b === p.id));
      const viaWords = cutAt >= 0 ? o.args.slice(cutAt + 1).filter((w) => w !== ',' && !FILL.has(w)).slice(0, 3) : [];
      const grandKids = kidsOfP(root).flatMap(kidsOfP);
      const gc = viaWords.length ? byName.get(viaWords.join(' ')) ?? null : grandKids.length === 1 ? grandKids[0] : null;
      if (!gc || gc.id === root.id) {
        unknown.push(grandKids.length > 1 ? `${s.name} נין של ${root.name}: דרך מי? מוסיפים "דרך" ואת ההורה שלו, למשל "${s.name} נין של ${root.name} דרך ${grandKids[0].name}"` : `כדי למקם את ${s.name} כנין של ${root.name} צריך לומר דרך מי, למשל "${s.name} נין של ${root.name} דרך ..."`);
        return;
      }
      // הילד של Y שביניהם: מתוך ההורים של הנכד, או הילד היחיד של Y כשלנכד אין הורים
      const parents = [gc.parent_a, gc.parent_b].map((id) => (id ? byId.get(id) : undefined)).filter((p): p is Person => !!p);
      const mid = parents.find((p) => p.parent_a === root.id || p.parent_b === root.id) ?? (!parents.length && kidsOfP(root).length === 1 ? kidsOfP(root)[0] : null);
      if (!mid) {
        unknown.push(`${s.name} נין של ${root.name}: כדי לחבר את ${gc.name} לילד של ${root.name} צריך לומר את שמו`);
        return;
      }
      if (!parents.length) setParents(gc, [mid]);
      setParents(s, [gc]); touch(gc);
      lines.push(`${s.name}: ${s.gender === 'f' ? 'נינה' : 'נין'} של ${root.name}, דרך ${gc.name}`);
    } else if (o.kind === 'grand' || o.kind === 'grandOf') {
      // סבא או סבתא נמצאים שני דורות מעל הנכד, ולכן צריך לדעת מי ההורה שביניהם
      const cutAt = o.args.indexOf('מצד');
      const viaWords = cutAt >= 0 ? o.args.slice(cutAt + 1).filter((w) => w !== ',' && !FILL.has(w)).slice(0, 3) : [];
      const names = cutAt >= 0 ? o.args.slice(0, cutAt) : o.args;
      const others = (o.kind === 'grand' ? list(names) : pair(names)).map(get).filter((p): p is Person => !!p && p !== s);
      if (!s || !others.length) return;
      if (o.gender) s.gender = o.gender;
      touch(s); subject = s;
      const via = viaWords.length ? get(viaWords.join(' ')) : null;
      if (o.kind === 'grandOf' && others.length === 2 && !others[0].partner_id && !others[1].partner_id) wed(others[0], others[1]);
      for (const x of others) {
        const [gp, gc] = o.kind === 'grand' ? [s, x] : [x, s];
        const word = gp.gender === 'f' ? 'סבתא' : gp.gender === 'm' ? 'סבא' : 'סבא או סבתא';
        const pars = [gc.parent_a, gc.parent_b].map((id) => (id ? byId.get(id) : undefined)).filter((p): p is Person => !!p);
        let mid: Person | null = via ?? pars.find((p) => p.parent_a === gp.id || p.parent_b === gp.id) ?? null;
        if (!mid) {
          const free = pars.filter((p) => !p.parent_a && !p.parent_b);
          if (free.length === 1) mid = free[0];
          else { unknown.push(pars.length ? `${gp.name} ${word} של ${gc.name}: מצד מי? מוסיפים "מצד ${pars.map((p) => p.name).join('" או "מצד ')}"` : `כדי למקם את ${gp.name} מעל ${gc.name} צריך לומר מי ההורה שביניהם, למשל "${gp.name} ${word} של ${gc.name} מצד דנה"`); continue; }
        }
        if (mid.id === gp.id || mid.id === gc.id) continue;
        setParents(gc, [mid]); setParents(mid, [gp]); touch(gp);
        lines.push(`${gp.name}: ${word} של ${gc.name}, דרך ${mid.name}`);
      }
    } else if (o.kind === 'uncle' || o.kind === 'cousin') {
      // דוד הוא אח של הורה, ובן דוד הוא ילד של אח של הורה. לכן צריך לדעת דרך איזה הורה עובר הקשר
      const cutAt = o.args.indexOf('מצד');
      const vias = (cutAt >= 0 ? pair(o.args.slice(cutAt + 1)) : []).map(get).filter((p): p is Person => !!p);
      const others = list(cutAt >= 0 ? o.args.slice(0, cutAt) : o.args).map(get).filter((p): p is Person => !!p && p !== s);
      if (!s || !others.length) return;
      if (o.gender) s.gender = o.gender;
      touch(s); subject = s;
      const parentsIn = (c: Person) => [c.parent_a, c.parent_b].map((id) => (id ? byId.get(id) : undefined)).filter((p): p is Person => !!p);
      const narrow = (set: Person[]) => { const named = set.filter((p) => vias.includes(p)); return named.length ? named : set; };
      const share = (a: Person, b: Person) => !!a.parent_a && (a.parent_a === b.parent_a || a.parent_a === b.parent_b);
      for (const y of others) {
        let yPars = parentsIn(y);
        const extra = vias.filter((v) => !yPars.includes(v) && v !== s && v !== y);
        if (o.kind === 'uncle') {
          const word = s.gender === 'f' ? 'דודה' : 'דוד';
          if (!yPars.length && extra.length) { setParents(y, [extra[0]]); yPars = [extra[0]]; }
          if (yPars.some((q) => share(s, q))) { lines.push(`${s.name}: ${word} של ${y.name}`); continue; }
          let qs = narrow(yPars);
          if (qs.length > 1) { const r = qs.filter((q) => q.parent_a); if (r.length === 1) qs = r; }
          if (qs.length !== 1) { unknown.push(yPars.length ? `${s.name} ${word} של ${y.name}: מצד מי? מוסיפים "מצד ${yPars.map((p) => p.name).join('" או "מצד ')}"` : `כדי למקם את ${s.name} כ${word} של ${y.name} צריך לומר מי ההורה שביניהם, למשל "מצד דנה"`); continue; }
          sibs.push([s, qs[0]]); touch(qs[0]);
          lines.push(`${s.name}: ${word} של ${y.name}, ${s.gender === 'f' ? 'אחות' : 'אח'} של ${qs[0].name}`);
        } else {
          const word = s.gender === 'f' ? 'בת דודה' : 'בן דוד';
          let xPars = parentsIn(s);
          if (!xPars.length) { const mine = extra[0]; if (mine) { setParents(s, [mine]); xPars = [mine]; } }
          if (!xPars.length || !yPars.length) { const who = !xPars.length ? s : y; unknown.push(`כדי למקם את ${s.name} כ${word} של ${y.name} צריך לומר מי ההורים של ${who.name}`); continue; }
          if (xPars.some((p) => yPars.some((q) => share(p, q)))) { lines.push(`${s.name}: ${word} של ${y.name}`); continue; }
          let ps = narrow(xPars), qs = narrow(yPars);
          // בלי "מצד": אם רק לאחד מכל זוג הורים יש כבר הורים בעץ, הקשר עובר דרכו
          const rooted = (set: Person[]) => { const r = set.filter((p) => p.parent_a); return r.length === 1 ? r : set; };
          if (ps.length > 1) ps = rooted(ps);
          if (qs.length > 1) qs = rooted(qs);
          if (ps.length !== 1 || qs.length !== 1) { unknown.push(`${s.name} ${word} של ${y.name}: דרך מי? מוסיפים "מצד" ואת שני ההורים שהם אחים, למשל "מצד ${xPars[0].name} ו${yPars[0].name}"`); continue; }
          sibs.push([ps[0], qs[0]]); touch(ps[0]); touch(qs[0]);
          lines.push(`${s.name}: ${word} של ${y.name}, דרך ${ps[0].name} ו${qs[0].name}`);
        }
      }
    } else if (o.kind === 'job') {
      const words: string[] = [];
      for (const w of o.args) { if (w === ',' || known(w) || words.length >= 4) break; if (!FILL.has(w) || words.length) words.push(w); }
      const job = words.join(' ').replace(/^כ-?(?=[א-ת]{3})/, '').trim().slice(0, 80);
      if (!s || !job) return;
      if (o.gender) s.gender = o.gender;
      s.job = job; touch(s); subject = s;
      lines.push(`${s.name}: מקצוע, ${job}`);
    } else if (o.kind === 'lives') {
      const words: string[] = [];
      for (const w of o.args) { if (w === ',' || (words.length && known(w))) break; words.push(w); }
      const place = words.join(' ').replace(/^ב-?/, '').trim();
      const who = couple.length ? couple : subject ? [subject] : [];
      if (!place || !who.length) return;
      who.forEach((p) => { if (!p.note) { p.note = `${who.length > 1 ? 'גרים' : 'מקום מגורים:'} ${who.length > 1 ? 'ב' : ''}${place}`; touch(p); } });
      lines.push(`${who.map((p) => p.name).join(' ו')}: ${who.length > 1 ? 'גרים ב' : 'מקום מגורים, '}${place}`);
    }
  };

  // תאריכים יוצאים קודם, כדי שנקודה בתוך תאריך לא תיחשב סוף משפט
  const dates: string[] = [];
  const yearOnly = new Set<number>();
  let src = ' ' + text.replace(/["״׳']/g, '').replace(/([א-ת])(\d)/g, '$1 $2') + ' ';
  src = src.replace(/(נולדה?|ילידת?)\s+ב?-?(?=(?:19|20)\d{2})/g, '');
  for (const [re, f] of DATE_RES) {
    const g = new RegExp(re.source, 'g');
    const bare = re === DATE_RES[3][0];
    src = src.replace(g, (...m) => { const v = f(m as unknown as RegExpMatchArray); if (!v) return m[0]; dates.push(v); if (bare) yearOnly.add(dates.length - 1); return ` §${dates.length - 1} `; });
  }
  const tok = src.replace(/(^|\s)([לבו])-(?=[א-ת])/g, '$1$2').replace(/[;\n.!?]+/g, ' . ').replace(/[,،:]/g, ' , ').split(/\s+/).filter(Boolean);

  let open: Open | null = null;
  let cmd = false;
  const MARRY = new Set(['נשואה', 'נשוי', 'התחתנה', 'התחתן', 'מתחתנת', 'מתחתן']);
  let buf: string[] = [];
  const close = () => { if (open) { open.args.push(...buf); run(open); } else if (buf.filter((w) => w !== ',' && !FILL.has(w)).length > 1) unknown.push(buf.filter((w) => w !== ',').join(' ')); open = null; buf = []; };
  /** מי הנושא: הסיומת הארוכה ביותר של המילים שקדמו שהיא שם מוכר, ואחרת המילה האחרונה. */
  const takeSubject = (): Person | null => {
    // פסיק אחרי משפט פתוח סוגר אותו: מה שבא אחריו בלי שם מתייחס לאותו אדם
    if (open && buf[buf.length - 1] === ',') return subject;
    const words = buf.filter((w) => w !== ',');
    if (!words.length) return subject;
    for (let n = Math.min(3, words.length); n >= 1; n--) {
      const name = words.slice(-n).join(' ');
      if (known(name)) { cut(n); return byName.get(name)!; }
    }
    // שם חדש בן שתי מילים שמתחיל את המשפט ("מושון חסון נשוי ליוני"): כל הפסוקית היא השם
    if (words.length === 2 && !FILL.has(words[0]) && !isNum(words[0]) && !relOf(words[0])) { cut(2); return get(words.join(' ')); }
    const last = unV(words[words.length - 1], words.length - 1);
    cut(1);
    return FILL.has(last) ? subject : get(last);
  };
  const cut = (n: number) => { let left = n; while (left && buf.length) { if (buf.pop() !== ',') left--; } while (buf[buf.length - 1] === ',') buf.pop(); };
  const dropFill = (set: Set<string>) => { while (buf.length && (set.has(buf[buf.length - 1]) || isNum(buf[buf.length - 1]))) buf.pop(); };
  const start = (kind: Kind, gender: Gender, needsSubject: boolean) => {
    const s = needsSubject ? takeSubject() : subject;
    close();
    if (s && !first) first = s.id;
    if (needsSubject && s) subject = s;
    open = { kind, subject: s, gender, args: [] };
  };

  for (let i = 0; i < tok.length; i++) {
    let w = tok[i];
    const next = tok[i + 1] ?? '';
    if (w === '.') { close(); cmd = false; continue; }
    // "ולנתן יש אחות": ו' החיבור לפני ל' השייכות
    if (w.length > 3 && w.startsWith('ול') && !known(w) && (known(w.slice(2)) || known(`${w.slice(2)} ${next}`))) w = w.slice(1);
    // "ובעל נתן", "ואמא של ענת היא יהודית": מילת קרבה עם ו' פותחת פסוקית חדשה על אותו אדם
    if (w.length > 2 && w.startsWith('ו') && !known(w) && relOf(w.slice(1))) {
      const bare = w.slice(1), RR = relOf(bare)!;
      if (next === 'של') { close(); w = bare; }
      else if (subject && bare !== 'בן' && bare !== 'בת' && next && next !== ',' && next !== '.') {
        const S: Person = subject;
        close();
        let j = i;
        while (tok[j + 1] && isNum(tok[j + 1])) j++;
        open = { kind: RR.rel[0], subject: S, gender: null, og: RR.rel[1], raw: true, args: [] };
        i = j; continue;
      }
    }
    if (w.startsWith('§')) {
      dropFill(BORN);
      // אחרי מקצוע בלי פסיק, התאריך שייך לאותו אדם ולא למילה האחרונה של המקצוע
      const jobOpen = open?.kind === 'job' && !buf.includes(',') ? open.subject : null;
      const words = jobOpen ? [] : buf.filter((x) => x !== ',');
      let who: Person | null = null;
      for (let n = Math.min(3, words.length); n >= 1 && !who; n--) { const name = words.slice(-n).join(' '); if (known(name)) who = byName.get(name)!; }
      if (!who && words.length) who = get(unV(words[words.length - 1], words.length - 1));
      who ??= jobOpen ?? subject;
      if (who) { const di = Number(w.slice(1)); who.birth_date = dates[di]; who.birth_approx = yearOnly.has(di); touch(who); lines.push(who.birth_approx ? `${who.name}: שנת לידה ${dates[di].slice(0, 4)}` : `${who.name}: תאריך לידה ${showDate(who.birth_date)}`); if (!first) first = who.id; }
      continue;
    }
    if (CMD.has(w)) cmd = true;
    const prev = tok[i - 1] ?? '';
    // "לענת יש 2 אחיות אבישג ויפעת", "תוסיף לענת בעל נתן"
    if (w.length > 2 && w.startsWith('ל') && !known(w) && !FILL.has(w) && !MARRY.has(prev)) {
      const r = w.slice(1), two = `${r} ${next}`;
      let j = i + (known(two) ? 2 : 1);
      while (tok[j] && (isNum(tok[j]) || (FILL.has(tok[j]) && tok[j] !== 'עם' && tok[j] !== 'את'))) j++;
      const R = tok[j] ? relOf(tok[j]) : null;
      if (R && tok[j + 1] !== 'של' && (known(r) || known(two) || cmd || tok[i + 1] === 'יש')) {
        close();
        const S = get(known(two) ? two : r);
        if (S) { subject = S; if (!first) first = S.id; open = { kind: R.rel[0], subject: S, gender: null, og: R.rel[1], raw: true, args: [] }; i = j; continue; }
      }
    }
    const R = relOf(w);
    if (R && !((w === 'בן' || w === 'בת') && (next === 'דוד' || next === 'דודה' || next === 'זוג'))) {
      const [kind, og, plural] = R.rel;
      // "תוסיף 2 אחיות לענת אבישג ויפעת"
      let k = i + 1;
      while (tok[k] && (isNum(tok[k]) || CMD.has(tok[k]))) k++;
      const lt = tok[k] ?? '';
      if (lt.length > 2 && lt.startsWith('ל') && !known(lt) && !FILL.has(lt)) {
        const r = lt.slice(1), two = `${r} ${tok[k + 1] ?? ''}`;
        if (known(r) || known(two) || cmd) {
          dropFill(FILL); close();
          const S = get(known(two) ? two : r);
          if (S) { subject = S; if (!first) first = S.id; open = { kind, subject: S, gender: null, og, raw: true, args: [] }; i = k + (known(two) ? 1 : 0); continue; }
        }
      }
      if (next === 'של') {
        const n1 = tok[i + 2] ?? '', n2 = `${n1} ${tok[i + 3] ?? ''}`;
        const len = known(n2) ? 2 : 1;
        const after = tok[i + 2 + len] ?? '';
        const nameish = (t: string) => !!t && t !== ',' && t !== '.' && !t.startsWith('§') && !FILL.has(t) && !isNum(t) && !relOf(t);
        const formB = COP.has(after) ? !COP.has(prev) : (R.he || plural) ? (!nameish(prev) && !COP.has(prev)) || (plural && nameish(after)) : false;
        if (n1 && n1 !== ',' && n1 !== '.' && formB) {
          // "האחיות של ענת הן אבישג ויפעת", "הבעל של ענת הוא נתן"
          dropFill(FILL); close();
          const S = get(len === 2 ? n2 : n1);
          if (S) { subject = S; if (!first) first = S.id; open = { kind, subject: S, gender: null, og, raw: true, args: [] }; i += 1 + len + (COP.has(after) ? 1 : 0); continue; }
        } else if (n1 && plural) {
          // "אבישג ויפעת אחיות של ענת": מי שנמנו לפני המילה הם האחיות
          const cutAt = buf.lastIndexOf(',');
          const mine = buf.splice(cutAt + 1);
          close();
          const S = get(len === 2 ? n2 : n1);
          if (S) { subject = S; if (!first) first = S.id; run({ kind, subject: S, gender: null, og, raw: true, args: mine }); i += 1 + len; continue; }
        } else if (n1 && (R.he || kind === 'married' || w === 'ילד' || w === 'ילדה')) {
          // "נתן הוא הבעל של ענת", "אבישג היא האחות של ענת"
          dropFill(FILL);
          const back: Kind = kind === 'kidsOf' ? 'childOf' : kind === 'childOf' ? 'kidsOf' : kind;
          start(back, og, true);
          if (open) (open as Open).raw = true;
          i++; continue;
        }
      }
    }
    if (MARRY.has(w) && next === 'עם') { dropFill(FILL); start('married', w.endsWith('ה') || w.endsWith('ת') ? 'f' : 'm', true); if (open) (open as Open).raw = true; i++; continue; }
    if (w === 'נשואים' || w === 'התחתנו' || (w === 'בני' && next === 'זוג')) {
      const two = pair(buf.splice(buf.lastIndexOf(',') + 1)).map(get).filter((p): p is Person => !!p);
      close();
      if (two.length === 2) { wed(two[0], two[1]); couple = two; subject = two[0]; if (!first) first = two[0].id; lines.push(`${two[0].name} ו${two[1].name} בני זוג`); }
      if (w === 'בני') i++;
      continue;
    }
    if ((w === 'נשואה' || w === 'נשוי') && next.startsWith('ל')) { start('married', w === 'נשואה' ? 'f' : 'm', true); continue; }
    if (['בת', 'בן', 'הבת', 'הבן', 'בתם', 'בנם'].includes(w) && next === 'של') { start('childOf', w.includes('בת') ? 'f' : 'm', true); i++; continue; }
    if (['אחות', 'אח', 'אחותה', 'אחיה', 'אחיו', 'אחותו'].includes(w) && next === 'של') { start('sibling', w.startsWith('אחות') ? 'f' : 'm', true); i++; continue; }
    if ((w === 'בן' || w === 'בת') && (next === 'דוד' || next === 'דודה') && tok[i + 2] === 'של') { start('cousin', w === 'בת' ? 'f' : 'm', true); i += 2; continue; }
    if ((w === 'דוד' || w === 'דודה') && next === 'של' && !known(`${buf[buf.length - 1] ?? ''} ${w}`)) { start('uncle', w === 'דודה' ? 'f' : 'm', true); i++; continue; }
    if (['סבא', 'סבתא', 'סב'].includes(w) && next === 'של') { start('grand', w === 'סבתא' ? 'f' : 'm', true); i++; continue; }
    if (['נכד', 'נכדה', 'הנכד', 'הנכדה'].includes(w) && next === 'של') { start('grandOf', w.endsWith('ה') ? 'f' : 'm', true); i++; continue; }
    if (['נין', 'נינה', 'הנין', 'הנינה'].includes(w) && next === 'של') { start('great', w.endsWith('ה') ? 'f' : 'm', true); i++; continue; }
    if (['אמא', 'אימא', 'אבא'].includes(w) && next === 'של') { start('kidsOf', w === 'אבא' ? 'm' : 'f', true); i++; continue; }
    if (KIDS.has(w)) {
      dropFill(FILL);
      if (next === 'של') {
        close();
        const name = tok[i + 2] ?? '';
        const two = `${name} ${tok[i + 3] ?? ''}`;
        const s = known(two) ? byName.get(two)! : get(name);
        i += known(two) ? 3 : 2;
        open = { kind: 'kidsOf', subject: s, gender: null, args: [] };
        if (s) subject = s;
      } else start('kids', null, false);
      continue;
    }
    if (JOB.has(w) && next === 'של') {
      close();
      const nm = tok[i + 2] ?? '', two = `${nm} ${tok[i + 3] ?? ''}`;
      const q = known(two) ? byName.get(two)! : get(nm);
      i += known(two) ? 3 : 2;
      if (q) { subject = q; open = { kind: 'job', subject: q, gender: null, args: [] }; }
      continue;
    }
    if (JOB.has(w)) { start('job', null, true); continue; }
    if ((w === 'עובד' || w === 'עובדת') && next.startsWith('כ') && next.length > 3) { start('job', w === 'עובדת' ? 'f' : 'm', true); continue; }
    if (LIVES.has(w) && next.startsWith('ב')) { start('lives', null, false); continue; }
    buf.push(w);
  }
  close();

  // אחים חולקים הורים: מי שחסרים לו הורים מקבל אותם מהאח או מהאחות
  for (let round = 0; round < 3; round++) {
    for (const [a, b] of sibs) {
      const from = a.parent_a ? a : b.parent_a ? b : null;
      if (!from) continue;
      const to = from === a ? b : a;
      setParents(to, [from.parent_a, from.parent_b].map((id) => (id ? byId.get(id) : undefined)).filter((p): p is Person => !!p));
    }
  }
  // אחים בלי הורים בעץ: נוסף הורה זמני שמחזיק אותם יחד, ואפשר לתת לו שם אחר כך
  let temp = false;
  for (const [a, b] of sibs) {
    if (a.parent_a || b.parent_a) { const from = a.parent_a ? a : b; setParents(from === a ? b : a, [from.parent_a, from.parent_b].map((id) => (id ? byId.get(id) : undefined)).filter((p): p is Person => !!p)); continue; }
    const par = get(`ההורים של ${a.name}`);
    if (!par) continue;
    setParents(a, [par]); setParents(b, [par]); touch(par); temp = true;
  }
  if (temp) lines.push('נוסף הורה זמני מעל האחים, כדי לחבר אותם. אפשר לשנות לו את השם בעץ');
  // ילד שרשום לו הורה אחד מקבל גם את בן או בת הזוג של ההורה
  for (const id of touched) {
    const c = byId.get(id)!;
    const par = c.parent_a ? byId.get(c.parent_a) : undefined;
    if (par?.partner_id && !c.parent_b && par.partner_id !== c.id) c.parent_b = par.partner_id;
  }

  const people = [...byId.values()];
  // מין שלא נכתב בטקסט: ניחוש לפי השם הפרטי, מסומן בסיכום לאישור
  for (const id of added) { const q = byId.get(id); if (q && !q.gender) { const g = genderByName(q.name); if (g) { q.gender = g; lines.push(`${q.name}: ${g === 'f' ? 'נקבה' : 'זכר'} לפי השם, לאישור`); } } }
  // מין שנכתב במפורש במילה "בן/בת הזוג" גובר על ברירת המחדל של בן הזוג
  for (const [name, g] of partnerGenders(rawText)) { const q = people.find((x) => x.name === name); if (q && q.gender !== g) { q.gender = g; touch(q); } }
  return { people, changed: people.filter((p) => touched.has(p.id) || added.includes(p.id)), added, lines, unknown: [...new Set(unknown)], first };
}

/** מה חסר לאדם כדי שהעץ יהיה שימושי. */
export type Miss = 'gender' | 'birth' | 'job' | 'photo';
export const MISS_HE: Record<Miss, string> = { gender: 'לשון פנייה', birth: 'תאריך לידה', job: 'עיסוק', photo: 'תמונה' };
export function missing(p: Person): Miss[] {
  const out: Miss[] = [];
  if (!p.gender) out.push('gender');
  if (!p.birth_date) out.push('birth');
  // מקצוע מבקשים רק ממבוגרים: מי שיש לו בן או בת זוג, או שגילו 21 ומעלה
  const adult = !!p.partner_id || (!!p.birth_date && Date.now() - Date.parse(p.birth_date) > 21 * 365.25 * 864e5);
  if (adult && !p.job) out.push('job');
  if (!p.has_photo) out.push('photo');
  return out;
}
