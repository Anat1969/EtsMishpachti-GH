import { useMemo, useState } from 'react';
import type { Person } from '../lib/api';
import { Mic } from './Mic';

export interface Found { ids: string[]; sel: string | null }

/** חיפוש במילות מפתח בסרגל הראשי: שם, שם מלא, עיסוק, הערה, כתובת או שנת לידה. הבחירה מתבייתת על האדם ומשפחתו. */
export function Find({ people, onPick }: { people: Person[]; onPick: (f: Found) => void }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const by = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const hits = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return people.filter((p) => {
      const hay = [p.name, p.extra?.full, p.job, p.note, p.extra?.addr, p.birth_date?.slice(0, 4)].filter(Boolean).join(' ').toLowerCase();
      return words.every((w) => hay.includes(w));
    }).slice(0, 30);
  }, [q, people]);
  const sub = (p: Person) => {
    const g = p.gender === 'f' ? 'בת' : p.gender === 'm' ? 'בן' : 'בן/בת';
    const pars = [p.parent_a, p.parent_b].map((id) => (id ? by.get(id)?.name : '')).filter(Boolean);
    const mate = p.partner_id ? by.get(p.partner_id)?.name : '';
    return [pars.length ? `${g} של ${pars.join(' ו')}` : mate ? `${g} זוג של ${mate}` : '', p.job ?? ''].filter(Boolean).join(' · ');
  };
  // המשפחה הקרובה: האדם, בן הזוג, ההורים והילדים
  const family = (p: Person) => [p.id, p.partner_id, p.parent_a, p.parent_b, ...people.filter((k) => k.parent_a === p.id || k.parent_b === p.id).map((k) => k.id)].filter((x): x is string => !!x);
  const go = (f: Found) => { onPick(f); setOpen(false); setQ(''); (document.activeElement as HTMLElement | null)?.blur(); };
  return (
    <div className="bar-find" role="search" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <span className="with-mic">
        <input type="search" value={q} placeholder="חיפוש בעץ" aria-label="חיפוש בעץ: שם, עיסוק, כתובת או שנה" autoComplete="off"
          onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
          onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) go({ ids: family(hits[0]), sel: hits[0].id }); if (e.key === 'Escape') { setOpen(false); setQ(''); } }} />
        <Mic onText={(t) => { setQ(t.trim()); setOpen(true); }} />
      </span>
      {open && q.trim() && (
        <ul className="find-list" aria-label="תוצאות החיפוש">
          {hits.length === 0 && <li className="find-none">לא נמצא בעץ: {q.trim()}</li>}
          {hits.length > 1 && <li><button type="button" onClick={() => go({ ids: hits.map((p) => p.id), sel: null })}><b>כל {hits.length} התוצאות יחד</b><small>העץ מתמקד בכולם</small></button></li>}
          {hits.map((p, i) => (
            <li key={p.id}><button type="button" data-on={i === 0 || undefined} onClick={() => go({ ids: family(p), sel: p.id })}>{p.name}{sub(p) && <small>{sub(p)}</small>}</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
