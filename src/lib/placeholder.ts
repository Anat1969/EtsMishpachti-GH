// צללית ניטרלית לאדם בלי תמונה: גוף אחיד בצבע אחד, בלי פנים ובלי פרטי לבוש.
// הגיל קובע את הגודל, והמין קובע את פרופורציות הכתפיים והירכיים. הכול נבנה במכשיר,
// בלי שם, בלי תמונה ובלי שליחה לשום שירות.
import { ageOf } from './kin';
import type { Person } from './api';

const FILL = '#A39B8A';

// שלוש דרגות גודל לפי גיל, ודרגה רביעית לזקן: נין (עד 5), נכד (6 עד 12), נער (13 עד 20), מבוגר (21 עד 64).
// זקן (65 ומעלה) מקבל גוף שמוטה מעט קדימה. המיון לפי גיל, לא לפי דרגת קרבה בעץ.
function scaleOf(years: number | null): number {
  if (years === null) return 1;
  if (years < 6) return 0.62;
  if (years < 13) return 0.76;
  if (years < 21) return 0.9;
  return 1;
}
const isElder = (years: number | null): boolean => years !== null && years >= 65;

// גוף מבוגר, רגליו על y=150 וראשו בראש המסגרת. נקבה: כתפיים צרות וירכיים רחבות
function bodyPath(female: boolean): string {
  const torso = female
    ? 'M40 56 Q40 50 49 50 L71 50 Q80 50 80 56 L76 90 Q84 100 84 112 L81 150 L65 150 L62 118 L58 118 L55 150 L39 150 L36 112 Q36 100 44 90 Z'
    : 'M36 56 Q36 50 46 50 L74 50 Q84 50 84 56 L86 92 Q86 104 79 112 L81 150 L65 150 L62 116 L58 116 L55 150 L39 150 L41 112 Q34 104 34 92 Z';
  return `${torso}`;
}

// מחזיר SVG שקוף ברקע, בצבע אחיד, בלי פרטים
export function placeholderSvg(p: Person, now = new Date()): string {
  const age = ageOf(p.birth_date, now);
  const years = age ? age.years : null;
  const s = scaleOf(years);
  const female = p.gender === 'f';
  // זקן: הראש מוטה קדימה מעט, והגוף נשאר על הקרקע
  const head = `<circle cx="60" cy="32" r="13" transform="${isElder(years) ? 'translate(5 4)' : ''}"/>`;
  const neck = `<rect x="54" y="42" width="12" height="11" rx="3" transform="${isElder(years) ? 'translate(5 4)' : ''}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 160">`
    + `<g fill="${FILL}" transform="translate(60 150) scale(${s}) translate(-60 -150)">`
    + `${head}${neck}<path d="${bodyPath(female)}"/>`
    + `</g></svg>`;
}

const cache = new Map<string, string>();
// כתובת תמונה לאדם בלי תמונה. נשמרת במטמון לפי מין וגיל
export function placeholderUrl(p: Person): string {
  const age = ageOf(p.birth_date);
  const key = `${p.gender === 'f' ? 'f' : 'm'}:${scaleOf(age ? age.years : null)}:${isElder(age ? age.years : null)}`;
  let url = cache.get(key);
  if (!url) { url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(placeholderSvg(p)); cache.set(key, url); }
  return url;
}
