// תמונת מקום לאדם בלי תמונה: חלק תחתון של גוף, לפי מין וגיל, בסגנון דיו וצבעי מים בשכבות.
// היא נבנית במכשיר מהמין ומתאריך הלידה בלבד. בלי שם, בלי תמונה ובלי שליחה לשום שירות.
import { ageOf } from './kin';
import type { Person } from './api';

type Band = { hw: number; bottom: number; flare: number; name: string };

// לפי גיל: מתינוק עד מבוגר. מה שמשתנה הוא רוחב, אורך רגליים ומידת הזרם של החצאית
function bandOf(years: number | null): Band {
  if (years === null) return { hw: 24, bottom: 152, flare: 8, name: 'adult' };
  if (years < 6) return { hw: 15, bottom: 110, flare: 4, name: 'toddler' };
  if (years < 13) return { hw: 18, bottom: 126, flare: 5, name: 'child' };
  if (years < 21) return { hw: 21, bottom: 142, flare: 6, name: 'teen' };
  return { hw: 24, bottom: 152, flare: 8, name: 'adult' };
}

const INK = '#1b1b1b';
const CX = 60;

// מחזיר SVG שקוף ברקע. הכתם הוא שכבה חצי שקופה, והקו הוא קו עט כפול, כמו בדוגמה
export function placeholderSvg(p: Person, now = new Date()): string {
  const age = ageOf(p.birth_date, now);
  const b = bandOf(age ? age.years : null);
  const female = p.gender === 'f';
  const old = !!age && age.years >= 65;
  const top = 20;
  const L = CX - b.hw, R = CX + b.hw;
  const hemY = top + (b.bottom - top) * 0.72;
  const crotch = top + (b.bottom - top) * 0.5;

  const ink = (d: string, w = 1.3) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const mid = (top + b.bottom) / 2;
  const shoe = (x: number) => `<ellipse cx="${x}" cy="${b.bottom + 2}" rx="8" ry="3.8" fill="#7C8F3A" opacity="0.6"/>`
    + ink(`M${x - 8} ${b.bottom + 2} q8 -5 16 0`, 1.1);
  const shadow = `<ellipse cx="${CX}" cy="${b.bottom + 6}" rx="${b.hw + 8}" ry="4" fill="#C98A5C" opacity="0.4"/>`;

  let body: string;
  if (female) {
    // חצאית A עם הם מעוגל, ושתי רגליים דקות מתחתיה
    const skirt = `M${L} ${top} L${R} ${top} Q${R + 2} ${hemY - 10} ${R + b.flare} ${hemY} Q${CX} ${hemY + 3} ${L - b.flare} ${hemY} Q${L - 2} ${hemY - 10} ${L} ${top} Z`;
    const legs = `M${CX - 8} ${hemY} C${CX - 9} ${hemY + 14} ${CX - 7} ${b.bottom - 10} ${CX - 9} ${b.bottom} M${CX + 8} ${hemY} C${CX + 9} ${hemY + 14} ${CX + 7} ${b.bottom - 10} ${CX + 9} ${b.bottom}`;
    body = `<path d="${skirt}" fill="#D8482C" opacity="0.28" transform="translate(-3 2)"/>`
      + `<path d="${skirt}" fill="#C98A5C" opacity="0.4"/>`
      + ink(legs, 1.3)
      + ink(skirt) + ink(skirt, 0.7).replace('/>', ' transform="translate(1.5 0.5)"/>');
  } else {
    // מכנסיים: שתי רגליים מעוגלות, עם רווח ברור ביניהן מהמפשעה למטה
    const pants = `M${L} ${top} L${R} ${top} Q${R + 1} ${mid} ${R - 1} ${b.bottom} L${CX + 4} ${b.bottom} Q${CX + 3} ${crotch + 6} ${CX} ${crotch} Q${CX - 3} ${crotch + 6} ${CX - 4} ${b.bottom} L${L + 1} ${b.bottom} Q${L - 1} ${mid} ${L} ${top} Z`;
    body = `<path d="${pants}" fill="#3FB5B0" opacity="0.32" transform="translate(-3 2)"/>`
      + `<path d="${pants}" fill="#4EA6DC" opacity="0.5"/>`
      + ink(pants) + ink(pants, 0.7).replace('/>', ' transform="translate(1.5 0.5)"/>');
  }

  // אדם מבוגר: מקל הליכה צמוד לגוף, בצד ימין, כדי שיבינו את הגיל בלי פנים
  const cane = old ? ink(`M${R + 5} ${top + 30} C${R + 9} ${top + 44} ${R + 10} ${top + 70} ${R + 9} ${b.bottom}`, 1.2) + ink(`M${R + 5} ${top + 30} q-2 -4 -5 -1`, 1) : '';
  const accent = `<circle cx="${R - 4}" cy="${top + 6}" r="2.6" fill="#D8482C" opacity="0.8"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 160">${shadow}${body}${shoe(CX - 10)}${shoe(CX + 10)}${cane}${accent}</svg>`;
}

const cache = new Map<string, string>();
// כתובת תמונה לאדם בלי תמונה. נשמרת במטמון לפי מין וגיל, כדי שלא לבנות אותה שוב בכל רינדור
export function placeholderUrl(p: Person): string {
  const age = ageOf(p.birth_date);
  const key = `${p.gender === 'f' ? 'f' : 'm'}:${bandOf(age ? age.years : null).name}:${age && age.years >= 65 ? 'old' : ''}`;
  let url = cache.get(key);
  if (!url) { url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(placeholderSvg(p)); cache.set(key, url); }
  return url;
}
