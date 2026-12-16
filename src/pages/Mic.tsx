import { useRef, useState } from 'react';

// הקלטה במקום הקלדה: תמלול לעברית לתוך השדה. בדפדפן בלי תמיכה הכפתור לא מוצג.
type Rec = { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void; start: () => void; stop: () => void };
const Ctor: (new () => Rec) | undefined =
  typeof window !== 'undefined' ? ((window as unknown as Record<string, unknown>).SpeechRecognition || (window as unknown as Record<string, unknown>).webkitSpeechRecognition) as never : undefined;

export function Mic({ onText }: { onText: (text: string) => void }) {
  const [on, setOn] = useState(false);
  const rec = useRef<Rec | null>(null);
  if (!Ctor) return null;
  const toggle = () => {
    if (on) { rec.current?.stop(); return; }
    const r = new Ctor();
    r.lang = 'he-IL';
    r.interimResults = false;
    r.onresult = (e) => onText(Array.from(e.results).map((x) => x[0].transcript).join(' '));
    r.onend = () => setOn(false);
    r.onerror = () => setOn(false);
    rec.current = r;
    setOn(true);
    r.start();
  };
  return (
    <button type="button" className="mic" aria-pressed={on} aria-label={on ? 'עצירת ההקלטה' : 'הקלטה במקום הקלדה'} onClick={toggle}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v11M8 7v4a4 4 0 008 0V7a4 4 0 00-8 0zM5 11a7 7 0 0014 0M12 18v3" /></svg>
    </button>
  );
}
