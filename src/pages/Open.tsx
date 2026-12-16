import { useMemo, useState } from 'react';
import { useStore } from '../App';
import { DEMO_CODE, createTree } from '../lib/api';
import { cousinsKids, generations } from '../lib/kin';
import { Mic } from './Mic';

export function Open() {
  const s = useStore();
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const own = s.code && s.code !== DEMO_CODE;
  const gens = useMemo(() => new Set(generations(s.people).values()).size, [s.people]);
  const kids = useMemo(() => cousinsKids(s.me, s.people), [s.me, s.people]);
  const faces = s.people.filter((p) => p.has_photo).length;

  const create = async () => {
    const n = name.trim();
    if (!n || busy) return;
    setBusy(true); setErr('');
    try { const t = await createTree(n); s.enter(t.code); }
    catch { setErr('העץ לא נוצר. בדקו את הרשת ונסו שוב.'); }
    finally { setBusy(false); }
  };
  const invite = `הצטרפו לעץ המשפחתי שלנו. מוסיפים שם, תמונה ותאריך לידה של הילדים, בדקה: ${s.code ? s.inviteLink() : ''}`;

  return (
    <div className="open">
      <section className="open-lead">
        <span className="label">למה</span>
        <h1>בני הדודים מוכרים. <mark className="insight">הילדים שלהם, לא.</mark></h1>
        <p>עץ אחד משותף. כל ענף ממלא את עצמו, והעץ עונה לכל אחד על שאלה אחת: <strong>מי זה בשבילי</strong>.</p>

        {s.code && s.people.length > 0 ? (
          <div className="kpis">
            <div><b className="num">{s.people.length}</b><span>אנשים בעץ</span></div>
            <div><b className="num">{gens}</b><span>דורות</span></div>
            <div><b className="num">{faces}</b><span>עם תמונה</span></div>
            {s.me && <div><b className="num">{kids.length}</b><span>ילדים של בני דודים</span></div>}
          </div>
        ) : null}

        {own ? (
          <div className="invite">
            <span className="label">הזמנה למשפחה</span>
            <p>מי שמקבל את הקישור רואה את העץ ומוסיף את הענף שלו. <strong>בלי הרשמה ובלי סיסמה.</strong></p>
            <div className="invite-row">
              <button type="button" className="btn" onClick={() => { navigator.clipboard?.writeText(s.inviteLink()); setCopied(true); setTimeout(() => setCopied(false), 2500); }}>{copied ? 'הקישור הועתק' : 'העתקת קישור ההזמנה'}</button>
              <a className="press txt" href={`https://wa.me/?text=${encodeURIComponent(invite)}`} target="_blank" rel="noreferrer">שליחה בוואטסאפ</a>
              <a className="press txt" href="#/tree">אל העץ</a>
            </div>
            <small>הקישור הוא המפתח לעץ. שולחים אותו רק לבני משפחה.</small>
          </div>
        ) : (
          <form className="invite" onSubmit={(e) => { e.preventDefault(); create(); }}>
            <span className="label">עץ חדש</span>
            <div className="invite-row">
              <span className="with-mic">
                <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="שם המשפחה או שם העץ" maxLength={60} aria-label="שם העץ" />
                <Mic onText={setName} />
              </span>
              <button type="submit" className="btn lead" disabled={!name.trim() || busy}>{busy ? 'יוצר' : 'פתיחת עץ'}</button>
              {s.code !== DEMO_CODE && <button type="button" className="press txt" onClick={() => s.enter(DEMO_CODE)}>עץ לדוגמה</button>}
              {s.code === DEMO_CODE && <a className="press txt" href="#/tree">אל העץ לדוגמה</a>}
            </div>
            {err && <p className="err">{err}</p>}
            <small>קיבלת קישור הזמנה? פותחים אותו, והעץ נשמר במכשיר.</small>
          </form>
        )}
      </section>

      <ol className="open-steps">
        <li><span className="num">1</span><h2>מספרים, והעץ נבנה</h2><p>מקליטים או כותבים את סיפור המשפחה: <span className="eg">דנה נשואה ליואב עם 2 ילדים נועה ואיתי</span>. האנשים מופיעים בעץ תוך כדי.</p></li>
        <li><span className="num">2</span><h2>הגיל מתעדכן לבד</h2><p>מזינים תאריך לידה פעם אחת. הגיל מחושב בכל פתיחה, וימי ההולדת הקרובים מוצגים בעץ.</p></li>
        <li><span className="num">3</span><h2>העץ עונה "מי זה בשבילי"</h2><p>בוחרים "זה אני". מתחת לכל אדם מופיע הקשר אליך, והקו ביניכם מסומן בירוק.</p></li>
        <li><span className="num">4</span><h2>"מי זה": לומדים פנים</h2><p>תמונה, ארבעה שמות, ותשובה עם הקשר המשפחתי. כך השמות נשארים בזיכרון.</p></li>
      </ol>
      <section className="bst" aria-label="בעיה, פתרון, תובנה">
        <div data-tone="problem"><span className="label">הבעיה</span><p>במפגש משפחתי יש <strong>פנים בלי שם</strong>. לא נעים לשאול "של מי את?".</p></div>
        <div data-tone="solution"><span className="label">הפתרון</span><p>כל הורה מוסיף את הילדים שלו <strong>בשורה אחת</strong>, מהטלפון, בלי הרשמה.</p></div>
        <div data-tone="insight"><span className="label">התובנה</span><p>עץ שלם לא נזכר. <strong>קשר אחד</strong> נזכר: "הבת של אבי, בן הדוד".</p></div>
      </section>
      <nav className="pagemap" aria-label="מפת הדפים">
        <a className="press" href="#/tree"><span className="label">לשכל</span><b>העץ</b><span>גוררים, מגדילים, ועולים ויורדים בדורות.</span></a>
        <a className="press" href="#/who"><span className="label">ליצר</span><b>מי זה</b><span>תמונה, ארבעה שמות, והקשר המשפחתי בתשובה.</span></a>
        <a className="press" href="#/"><span className="label">לרגש</span><b>הכריכה</b><span>העץ כמפת קווים, והקו הארוך ביותר ממך.</span></a>
      </nav>
      <p className="open-src">ההשראה: מפת הרכבת התחתית של לונדון, הארי בק (Harry Beck), 1933. במפה כזו הקשר חשוב מהמרחק.</p>
    </div>
  );
}
