import { useState } from 'react';
import { useStore } from '../App';
import { DEMO_CODE } from '../lib/api';
import { missing } from '../lib/story';

/** המדריך: שורה אחת שאומרת מה הצעד הבא. בורדו שמור רק לו ולכפתור שהוא מצביע עליו. */
export function Guide({ page }: { page: string }) {
  const s = useStore();
  const [copied, setCopied] = useState(false);
  const todo = s.people.filter((p) => missing(p).length > 0).length;
  const go = (hash: string) => { location.hash = hash; };

  const lead = page === 'tree' ? 'btn guide-btn' : 'btn lead'; // בעץ הבורדו המלא שמור לכפתור הסיפור
  let n = 1, text = '', action: React.ReactNode = null;
  if (!s.code) {
    n = 1;
    text = page === 'open' ? 'כותבים שם לעץ, ולוחצים "פתיחת עץ".' : 'מתחילים בפתיחת עץ למשפחה.';
    if (page !== 'open') action = <button type="button" className={lead} onClick={() => go('#/open')}>פתיחת עץ</button>;
  } else if (s.code === DEMO_CODE) {
    n = 1;
    text = 'זה עץ לדוגמה, עם משפחה בדויה. מסתכלים, ואז פותחים עץ משלך.';
    const pick = !s.me && s.people.length > 0;
    if (pick) text = 'זה עץ לדוגמה. בוחרים מי "אני", ורואים מה כל אחד בשבילי.';
    action = pick ? (
      <select className="field lead-field who-me" value="" aria-label="מי אני בעץ" onChange={(e) => { s.setMe(e.target.value); go('#/tree'); }}>
        <option value="" disabled>בחירה</option>
        {[...s.people].sort((x, y) => x.name.localeCompare(y.name, 'he')).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    ) : <button type="button" className={lead} onClick={s.leave}>לעץ שלי</button>;
  } else if (!s.loaded) {
    return null;
  } else if (!s.people.length || s.mode === 'story') {
    n = 2;
    text = page === 'tree' ? 'מספרים את סיפור המשפחה, בהקלטה או בהקלדה. העץ נבנה תוך כדי.' : 'עכשיו מספרים את סיפור המשפחה, והעץ נבנה לבד.';
    if (page !== 'tree') action = <button type="button" className={lead} onClick={() => { s.setMode('story'); go('#/tree'); }}>לסיפור</button>;
  } else if (!s.me) {
    n = 3;
    text = 'מי את או אתה בעץ? כך יופיע מתחת לכל אדם הקשר אליך.';
    action = (
      <select className="field lead-field who-me" value="" aria-label="מי אני בעץ" onChange={(e) => { s.setMe(e.target.value); go('#/tree'); }}>
        <option value="" disabled>בחירה</option>
        {[...s.people].sort((a, b) => a.name.localeCompare(b.name, 'he')).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    );
  } else if (todo > 0 && s.mode !== 'done') {
    n = 4;
    text = s.mode === 'fill' ? 'משלימים אדם אחרי אדם: לשון פנייה, תאריך לידה, מקצוע ותמונה. "הבא" עובר לאדם הבא.' : `חסרים פרטים ל־${todo} אנשים: תאריך לידה, מקצוע או תמונה. משלימים אחד אחד, או מספרים בסיפור.`;
    if (s.mode !== 'fill') action = (
      <>
        <button type="button" className={lead} onClick={() => { s.setMode('fill'); go('#/tree'); }}>משלימים</button>
        <button type="button" className="press txt" onClick={() => s.setMode('done')}>אחר כך</button>
      </>
    );
  } else {
    n = 5;
    text = copied ? 'הקישור הועתק. מדביקים אותו בקבוצת הוואטסאפ של המשפחה.' : 'שולחים את קישור ההזמנה, וכל ענף מוסיף את הסיפור שלו.';
    action = <button type="button" className={lead} onClick={() => { navigator.clipboard?.writeText(s.inviteLink()); setCopied(true); }}>{copied ? 'העתקה שוב' : 'העתקת קישור ההזמנה'}</button>;
  }

  return (
    <div className="guide" role="status" aria-label="הצעד הבא">
      <span className="guide-step">הצעד הבא <span className="num">{n}</span> מתוך <span className="num">5</span></span>
      <span className="guide-text">{text}</span>
      <span className="guide-act">{action}</span>
    </div>
  );
}
