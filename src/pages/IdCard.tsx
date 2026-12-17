import { useRef, useState } from 'react';
import type { Person } from '../lib/api';
import { hebDate, readId, type Extra, type IdData } from '../lib/idcard';

const FIELDS: [keyof IdData, string][] = [['given', 'שם פרטי'], ['family', 'שם משפחה'], ['birth', 'תאריך לידה'], ['bhe', 'תאריך עברי'], ['addr', 'כתובת'], ['father', 'שם האב'], ['mother', 'שם האם'], ['place', 'מקום לידה']];

/** קריאת תעודת זהות לתוך הכרטיס: מצלמים או מעלים, רואים מה נקרא, מתקנים, ורק אז שומרים. */
export function IdCard({ p, onSave }: { p: Person; onSave: (d: Partial<Person>) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState('');
  const [err, setErr] = useState('');
  const [got, setGot] = useState<IdData | null>(null);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setErr(''); setGot(null); setStep('מכין את התמונה');
    try { setGot(await readId(f, setStep)); }
    catch { setErr('לא הצלחתי לקרוא את התמונה. אפשר לנסות צילום חד יותר, או למלא את השדות ביד.'); }
    setStep('');
  };
  const save = () => {
    if (!got) return;
    const t = (v: string) => v.trim();
    const full = [t(got.given), t(got.family)].filter(Boolean).join(' ');
    const extra: Extra = { ...(p.extra ?? {}) };
    const put = (k: 'full' | 'addr' | 'bhe' | 'father' | 'mother' | 'place', v: string, max: number) => { if (t(v)) extra[k] = t(v).slice(0, max); };
    put('full', full, 80); put('addr', got.addr, 160); put('bhe', got.bhe, 40); put('father', got.father, 60); put('mother', got.mother, 60); put('place', got.place, 60);
    const okDate = /^\d{4}-\d{2}-\d{2}$/.test(got.birth) && got.birth >= '1850-01-01' && got.birth <= new Date().toISOString().slice(0, 10);
    onSave({ extra, ...(okDate ? { birth_date: got.birth, birth_approx: false } : {}), ...(p.name === 'חדש' && t(got.given) ? { name: t(got.given).slice(0, 60) } : {}) });
    setGot(null);
  };

  return (
    <div className="idcard">
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      {!got && <button type="button" className="press txt idcard-btn" disabled={!!step} onClick={() => file.current?.click()}>{step ? `${step}...` : 'קריאה מתעודת זהות'}</button>}
      {!got && !step && <p className="idcard-note">מצלמים או מעלים תמונה של התעודה או של הספח. הקריאה נעשית במכשיר שלכם. התמונה ומספר הזהות לא נשמרים.</p>}
      {err && <p className="err">{err}</p>}
      {got && (
        <div className="idcard-got" role="group" aria-label="מה נקרא מהתעודה">
          <p className="idcard-title">מה קראתי. בדקו ותקנו לפני השמירה:</p>
          {FIELDS.map(([k, label]) => (
            <label key={k}><span>{label}</span>
              <input className={`field${k === 'birth' ? ' num' : ''}`} type={k === 'birth' ? 'date' : 'text'} value={got[k]} aria-label={`${label} מהתעודה`}
                onChange={(e) => setGot({ ...got, [k]: e.target.value, ...(k === 'birth' ? { bhe: hebDate(e.target.value) || got.bhe } : {}) })} />
            </label>
          ))}
          <div className="idcard-acts">
            <button type="button" className="btn lead" onClick={save}>שמירה בכרטיס</button>
            <button type="button" className="press txt" onClick={() => setGot(null)}>ביטול</button>
          </div>
        </div>
      )}
    </div>
  );
}
