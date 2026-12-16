import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../App';
import type { Person } from '../lib/api';
import { ageText, indexOf, parentsOf, relation } from '../lib/kin';
import { photoOf, usePhotoTick } from '../lib/photos';

const shuffle = <T,>(a: T[]) => a.map((v) => [Math.random(), v] as const).sort((x, y) => x[0] - y[0]).map((x) => x[1]);

export function Game() {
  const s = useStore();
  usePhotoTick();
  const ix = useMemo(() => indexOf(s.people), [s.people]);
  const pool = s.people.filter((p) => p.id !== s.me && photoOf(p));
  const [round, setRound] = useState<{ who: Person; options: Person[] } | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [score, setScore] = useState({ right: 0, total: 0 });
  const [seen, setSeen] = useState<string[]>([]);

  const next = () => {
    const fresh = pool.filter((p) => !seen.includes(p.id));
    const from = fresh.length ? fresh : pool;
    if (!fresh.length) setSeen([]);
    const who = shuffle(from)[0];
    const same = s.people.filter((p) => p.id !== who.id && p.id !== s.me && (who.gender ? p.gender === who.gender : true));
    const others = shuffle(same.length >= 3 ? same : s.people.filter((p) => p.id !== who.id)).slice(0, 3);
    setRound({ who, options: shuffle([who, ...others]) });
    setAnswer(null);
    setSeen((v) => [...v, who.id]);
  };
  useEffect(() => { if (!round && pool.length >= 2) next(); }, [pool.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (pool.length < 2) {
    return (
      <div className="game empty">
        <h1>כדי ללמוד פנים, צריך פנים</h1>
        <p>המשחק מתחיל כשיש בעץ לפחות <span className="num">2</span> תמונות. כרגע יש <span className="num">{pool.length}</span>.</p>
        <a className="btn" href="#/tree">הוספת תמונות בעץ</a>
      </div>
    );
  }
  if (!round) return null;
  const { who, options } = round;
  const rel = relation(s.me, who.id, ix);
  const parents = parentsOf(who, ix);
  const pick = (id: string) => {
    if (answer) return;
    setAnswer(id);
    setScore((v) => ({ right: v.right + (id === who.id ? 1 : 0), total: v.total + 1 }));
  };

  return (
    <div className="game">
      <div className="game-face"><img src={photoOf(who)} alt="מי זה" /></div>
      <div className="game-side">
        <span className="label">מי זה</span>
        <h1>{answer ? (answer === who.id ? <>נכון. <mark className="insight">{who.name}</mark></> : <>זה <mark className="insight">{who.name}</mark></>) : 'איך קוראים לי?'}</h1>
        <div className="game-options">
          {options.map((o) => (
            <button key={o.id} type="button" className="press opt" disabled={!!answer} data-state={answer ? (o.id === who.id ? 'right' : o.id === answer ? 'wrong' : 'off') : undefined} onClick={() => pick(o.id)}>{o.name}</button>
          ))}
        </div>
        {answer && (
          <div className="game-reveal">
            {rel && <p><strong>בשבילך:</strong> {rel}</p>}
            {ageText(who) && <p><strong>גיל:</strong> {ageText(who)}</p>}
            {parents.length > 0 && <p><strong>ההורים:</strong> {parents.map((p) => p.name).join(' ו')}</p>}
            <button type="button" className="btn" onClick={next} autoFocus>הבא</button>
          </div>
        )}
        <p className="game-score">זיהית <span className="num">{score.right}</span> מתוך <span className="num">{score.total}</span></p>
      </div>
    </div>
  );
}
