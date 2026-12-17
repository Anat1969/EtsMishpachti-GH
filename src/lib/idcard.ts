// קריאת תעודת זהות: הכול במכשיר עצמו. התמונה לא נשלחת לשום שרת ולא נשמרת, ומספר הזהות לא נקרא לשדות.
export interface Extra { full?: string; addr?: string; bhe?: string; father?: string; mother?: string; place?: string; color?: 'red' | 'yellow' | 'green' | 'blue' }
export interface IdData { given: string; family: string; birth: string; bhe: string; addr: string; father: string; mother: string; place: string }

/** מספר באותיות: 5 הוא ה', 15 הוא ט"ו, 728 הוא תשכ"ח */
export function gem(n: number): string {
  const H = ['', 'ק', 'ר', 'ש', 'ת', 'תק', 'תר', 'תש', 'תת', 'תתק'], T = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'], U = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
  n %= 1000;
  const r = n % 100;
  const s = H[Math.floor(n / 100)] + (r === 15 ? 'טו' : r === 16 ? 'טז' : T[Math.floor(r / 10)] + U[r % 10]);
  return s.length > 1 ? `${s.slice(0, -1)}"${s.slice(-1)}` : `${s}'`;
}

/** התאריך העברי של תאריך לועזי. מי שנולד אחרי השקיעה שייך ליום העברי הבא, ולכן השדה נשאר פתוח לתיקון. */
export function hebDate(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  try {
    const parts = new Intl.DateTimeFormat('he-u-ca-hebrew', { day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(new Date(`${iso}T12:00:00`));
    const get = (t: string) => parts.find((x) => x.type === t)?.value ?? '';
    const d = Number(get('day')), y = Number(get('year'));
    if (!d || !y) return '';
    return `${gem(d)} ב${get('month')} ה${gem(y)}`;
  } catch { return ''; }
}

const MONTHS = 'תשרי|חשון|חשוון|מרחשון|מרחשוון|כסלו|טבת|שבט|אדר|ניסן|אייר|סיון|סיוון|תמוז|אב|אלול';
const clean = (v: string) => v.replace(/[|_~`*<>[\]{}=+]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s:.,-]+|[\s:.,-]+$/g, '');
const letters = (v: string) => (v.match(/[א-ת]/g) ?? []).length;

/** הופך את הטקסט שנקרא מהתמונה לשדות. heb: קריאה בעברית. digits: קריאה שנייה של ספרות בלבד, לתאריכים. */
export function parseId(heb: string, digits: string): IdData {
  const lines = heb.split('\n').map((l) => l.trim()).filter(Boolean);
  const isLabel = (l: string) => /^(שם|תאריך|מקום|כתובת|מען|מספר|מס'|ת\.?ז|המין|מין|לאום|אזרחות|בתוקף)/.test(l);
  const after = (re: RegExp): string => {
    const i = lines.findIndex((l) => re.test(l));
    if (i < 0) return '';
    const same = clean(lines[i].replace(re, ''));
    if (letters(same) >= 2) return same;
    const nx = lines[i + 1];
    return nx && !isLabel(nx) ? clean(nx) : '';
  };
  let family = after(/שם\s*ה?משפחה/), given = after(/ה?שם\s*ה?פרטי/);
  if (!given) {
    // התווית של השם הפרטי נקראת לפעמים משובשת: לוקחים את הערך שאחרי התווית "שם ..." שבאה אחרי שם המשפחה
    const i = lines.findIndex((l) => /שם\s*ה?משפחה/.test(l));
    const j = i < 0 ? -1 : lines.findIndex((l, k) => k > i + 1 && /^ה?שם(\s|$)/.test(l) && !/האב|האם|משפחה/.test(l));
    if (j > 0 && lines[j + 1] && !isLabel(lines[j + 1])) given = clean(lines[j + 1]);
  }
  const onlyName = (v: string) => clean(v.replace(/[^א-ת'"׳״ -]/g, ' '));
  family = onlyName(family); given = onlyName(given);
  // תאריך הלידה הוא המוקדם מבין התאריכים שבתעודה (האחרים: הנפקה ותוקף)
  const found: string[] = [];
  for (const m of `${digits}\n${heb}`.matchAll(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/g)) {
    const d = Number(m[1]), mo = Number(m[2]), y = Number(m[3]);
    if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12 && y >= 1880 && y <= new Date().getFullYear()) found.push(`${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  const birth = found.sort()[0] ?? '';
  const hm = heb.match(new RegExp(`([א-ת]{1,2}["'׳״]?[א-ת]?['׳]?)\\s*ב?-?(${MONTHS})(\\s+[אב]['׳]?)?\\s+(ה?['׳]?תש[א-ת]?["״']?[א-ת]?)`));
  // כשהתאריך הלועזי נקרא, העברי מחושב ממנו: זה אמין יותר מקריאת אותיות קטנות. בלי לועזי, מה שנקרא מהתמונה
  const bhe = hebDate(birth) || (hm ? clean(`${hm[1]} ב${hm[2]}${hm[3] ?? ''} ${hm[4]}`) : '');
  return { given, family, birth, bhe, addr: clean(after(/^(כתובת|מען)/).replace(/[^א-ת0-9'"׳״ /,-]/g, ' ')), father: onlyName(after(/שם\s*האב/)), mother: onlyName(after(/שם\s*האם/)), place: onlyName(after(/מקום\s*ה?לידה/)) };
}

/** קורא את התמונה במכשיר, בשני מעברים: עברית לטקסט, וספרות בלבד לתאריכים. */
export async function readId(file: File, onStep: (s: string) => void): Promise<IdData> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 2200 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const { createWorker } = await import('tesseract.js');
  onStep('קורא את הכתוב בעברית');
  const a = await createWorker('heb');
  const heb = (await a.recognize(c)).data.text;
  await a.terminate();
  onStep('קורא את התאריכים');
  const b = await createWorker('eng');
  await b.setParameters({ tessedit_char_whitelist: '0123456789./- ' });
  const digits = (await b.recognize(c)).data.text;
  await b.terminate();
  c.width = c.height = 0; // התמונה לא נשמרת
  return parseId(heb, digits);
}
