import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../App';
import { blank, type Person } from '../lib/api';
import { ageOf, ageText, childrenOf, cousinsKids, daysToBirthday, indexOf, parentsOf, parseQuick, pathBetween, relation } from '../lib/kin';
import { CARD_H, CARD_W, layoutTree } from '../lib/layout';
import { photoOf, shrink, usePhotoTick } from '../lib/photos';
import { placeholderUrl } from '../lib/placeholder';
import { Mic } from './Mic';
import { IdCard } from './IdCard';
import { hebDate, type Extra } from '../lib/idcard';
import { birthText, missing, MISS_HE, parseBirth, parseStory } from '../lib/story';

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('');
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

// כשנכנסים לכרטיס לעריכה: זום קרוב לכרטיס, בלי לחרוג ממנו
const EDIT_K = 1.1;

export function Tree() {
  const s = useStore();
  usePhotoTick();
  const { me } = s;
  const base = s.people;
  // סיפור המשפחה: הטקסט מפוענח תוך כדי, והאנשים החדשים נכנסים לעץ אחד אחד
  const storyOn = !s.readOnly && (s.mode === 'story' || (s.loaded && base.length === 0));
  const [text, setText] = useState('');
  const [live, setLive] = useState('');
  const [about, setAbout] = useState<string | null>(null); // על מי מספרים עכשיו
  const ids = useRef(new Map<string, string>());
  useEffect(() => { const t = setTimeout(() => setLive(text), 450); return () => clearTimeout(t); }, [text]);
  const draft = useMemo(() => (storyOn ? parseStory(live, base, ids.current, about) : null), [storyOn, live, base, about]);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const n = draft?.added.length ?? 0;
    if (shown === n) return;
    if (shown > n) { setShown(n); return; }
    const t = setTimeout(() => setShown(shown + 1), 420);
    return () => clearTimeout(t);
  }, [draft, shown]);
  const people = useMemo(() => {
    if (!draft) return base;
    const hide = new Set(draft.added.slice(shown));
    return draft.people.filter((p) => !hide.has(p.id));
  }, [draft, base, shown]);
  const baseIds = useMemo(() => new Set(base.map((p) => p.id)), [base]);
  const skipped = useRef(new Set<string>());
  const L = useMemo(() => layoutTree(people), [people]);
  const ix = useMemo(() => indexOf(people), [people]);
  const [sel, setSel] = useState<string | null>(null);
  const [curGen, setCurGen] = useState(0);
  const [undo, setUndo] = useState<Person | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const view = useRef({ x: 0, y: 0, k: 1 });
  const dragged = useRef(false);
  // עריכה בתוך העץ: לוחצים על מסגרת וכותבים. תמונה נכנסת בלחיצה, בגרירה או בהדבקה
  const [editOn, setEditOn] = useState(false);
  const [act, setAct] = useState<string | null>(null); // הכרטיס שסביבו מוצגות ידיות ההוספה
  const [ed, setEd] = useState<{ id: string; f: 'name' | 'birth' | 'job' } | null>(null);
  const [dropId, setDropId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [back, setBack] = useState<{ text: string; prev: Person[] } | null>(null); // ביטול של העברת כרטיס
  const editRef = useRef(false); editRef.current = editOn && !s.readOnly && !storyOn;
  const ghost = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; title: string; items: { label: string; run: () => void }[] } | null>(null);
  const dropCb = useRef<(from: string, to: string | null, x: number, y: number, zone: Zone) => void>(() => {});
  const fileIn = useRef<HTMLInputElement>(null);
  const photoFor = useRef<string | null>(null);
  const hover = useRef<string | null>(null);
  useEffect(() => { if (!back) return; const t = setTimeout(() => setBack(null), 9000); return () => clearTimeout(t); }, [back]);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(''), 5000); return () => clearTimeout(t); }, [note]);
  const putPhoto = useCallback(async (id: string, f: File | undefined | null) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) { setNote('אפשר להכניס רק קובץ תמונה.'); return; }
    try { await s.uploadPhoto(id, await shrink(f)); setNote('התמונה נשמרה.'); } catch { setNote('התמונה לא נשמרה. בדקו את הרשת ונסו שוב.'); }
  }, [s]);

  const path = useMemo(() => pathBetween(me, sel, people), [me, sel, people]);
  const onPath = useMemo(() => new Set(path), [path]);
  const steps = useMemo(() => new Set(path.slice(1).map((id, i) => [path[i], id].sort().join('|'))), [path]);

  const apply = useCallback((glide = false) => {
    const el = stage.current, w = wrap.current;
    if (!el || !w) return;
    const v = view.current;
    el.classList.toggle('glide', glide);
    el.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.k})`;
    const mid = (w.clientHeight / 2 - v.y) / v.k;
    const g = L.gens.reduce((best, cur) => (Math.abs(cur.y + CARD_H / 2 - mid) < Math.abs(best.y + CARD_H / 2 - mid) ? cur : best), L.gens[0]);
    if (g) setCurGen(g.gen);
  }, [L]);

  // מכניס מלבן למסך. סרגל הדורות (מימין) וכלי ההגדלה (למטה) לא מכסים אותו.
  const frame = useCallback((x0: number, y0: number, x1: number, y1: number, maxK: number, glide = true) => {
    const w = wrap.current;
    if (!w) return;
    const wide = w.clientWidth > 700;
    const big = !!w.querySelector('.tell'); // כפתור הסיפור הגדול: למעלה במחשב, למטה בנייד
    const bar = w.querySelector<HTMLElement>('.tools')?.offsetHeight ?? 0; // שורת הכלים למטה, גובהה משתנה (למשל עם שורת ההוספה)
    const pad = { l: 24, r: wide ? 124 : 24, t: wide ? (big ? 96 : 24) : 60, b: Math.max(!wide && big ? 132 : 64, bar + 16) };
    const W = w.clientWidth - pad.l - pad.r, H = w.clientHeight - pad.t - pad.b;
    const k = clamp(Math.min(W / (x1 - x0), H / (y1 - y0)), 0.12, maxK);
    view.current = { k, x: pad.l + W / 2 - ((x0 + x1) / 2) * k, y: pad.t + H / 2 - ((y0 + y1) / 2) * k };
    apply(glide);
  }, [apply]);
  const fit = useCallback((glide = true) => frame(0, 0, L.width, L.height, 1, glide), [L, frame]);
  const frameIds = useCallback((ids: string[], maxK: number) => {
    const at = ids.filter((x) => L.pos.has(x)).map((x) => L.pos.get(x)!);
    if (!at.length) return;
    frame(Math.min(...at.map((a) => a.x)), Math.min(...at.map((a) => a.y)), Math.max(...at.map((a) => a.x)) + CARD_W, Math.max(...at.map((a) => a.y)) + CARD_H, maxK);
  }, [L, frame]);

  const focusPerson = useCallback((id: string, minK = 0.85) => {
    const w = wrap.current, p = L.pos.get(id);
    if (!w || !p) return;
    const k = Math.max(view.current.k, minK);
    view.current = { k, x: w.clientWidth / 2 - (p.x + CARD_W / 2) * k, y: w.clientHeight / 2 - (p.y + CARD_H / 2) * k };
    apply(true);
  }, [L, apply]);

  // עולים ויורדים בדורות: השורה עוברת למרכז, וההגדלה נשארת קריאה
  const focusGen = useCallback((gen: number) => {
    const w = wrap.current, g = L.gens[clamp(gen, 0, L.gens.length - 1)];
    if (!w || !g) return;
    const v = view.current;
    const k = Math.max(v.k, 0.7);
    const cx = (w.clientWidth / 2 - v.x) / v.k;
    const row = people.filter((p) => L.pos.get(p.id)?.gen === g.gen).map((p) => L.pos.get(p.id)!.x + CARD_W / 2);
    const nearest = row.reduce((b, x) => (Math.abs(x - cx) < Math.abs(b - cx) ? x : b), row[0] ?? cx);
    view.current = { k, x: w.clientWidth / 2 - nearest * k, y: w.clientHeight / 2 - (g.y + CARD_H / 2) * k };
    apply(true);
  }, [L, people, apply]);

  // בחירה באדם: אם הוא או הקו אליו לא נכנסים למסך, המסך זז אליו בלי לשנות זום
  useLayoutEffect(() => {
    const w = wrap.current;
    if (!sel || !w || !L.pos.has(sel)) return;
    const ids = path.length ? path : [sel];
    const v = view.current, r = w.clientWidth > 700 ? 124 : 24;
    const inside = ids.every((id) => {
      const a = L.pos.get(id);
      if (!a) return true;
      const x = a.x * v.k + v.x, y = a.y * v.k + v.y;
      return x >= 8 && y >= 8 && x + CARD_W * v.k <= w.clientWidth - r && y + CARD_H * v.k <= w.clientHeight - 8;
    });
    // לא מקטינים את הזום: רק מזיזים את המסך כך שהאדם הנבחר ייכנס לתוכו
    if (!inside) focusPerson(sel, 0);
  }, [sel, path]); // eslint-disable-line react-hooks/exhaustive-deps

  // מזיזים את המסך בלי לשנות זום, אל מרכז האנשים שנוספו זה עתה (מעל הסרגל התחתונה)
  const panTo = useCallback((ids: string[]) => {
    const w = wrap.current;
    const at = ids.filter((x) => L.pos.has(x)).map((x) => L.pos.get(x)!);
    if (!w || !at.length) return;
    const x0 = Math.min(...at.map((a) => a.x)), x1 = Math.max(...at.map((a) => a.x)) + CARD_W;
    const y0 = Math.min(...at.map((a) => a.y)), y1 = Math.max(...at.map((a) => a.y)) + CARD_H;
    const k = view.current.k;
    const bar = document.querySelector<HTMLElement>('.tools')?.offsetHeight ?? 0; // שורת הכלים למטה
    const cy = (w.clientHeight - bar) / 2;
    view.current = { k, x: w.clientWidth / 2 - ((x0 + x1) / 2) * k, y: cy - ((y0 + y1) / 2) * k };
    apply(true);
  }, [L, apply]);

  // הזום נשמר בין הוספות ועריכות. מסך מתאים מחדש רק בטעינה הראשונה
  const count = useRef(0);
  const known = useRef<Set<string>>(new Set());
  useLayoutEffect(() => {
    if (!people.length) return;
    const fresh = people.filter((p) => !known.current.has(p.id)).map((p) => p.id);
    if (count.current === 0) { me && L.pos.has(me) && L.width > (wrap.current?.clientWidth ?? 0) * 1.6 ? focusPerson(me, 0.7) : fit(false); }
    else if (fresh.length) panTo(fresh);
    else apply();
    count.current = people.length;
    known.current = new Set(people.map((p) => p.id));
  }, [L]); // eslint-disable-line react-hooks/exhaustive-deps

  // גרירה, צביטה וגלגלת
  useEffect(() => {
    const w = wrap.current;
    if (!w) return;
    const pts = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let card: string | null = null, cardName = '', over: string | null = null, zone: Zone = 'down';
    let pend: string | null = null, hold = 0; // מגע במצב תצוגה: לחיצה ארוכה מרימה את הכרטיס
    const ZONE_HE: Record<Zone, string> = { up: 'הורה של', down: 'ילד/ה של', mate: 'בן/בת זוג של', sib: 'אח/ות של', left: 'משמאל ל', right: 'מימין ל' };
    const mark = (id: string | null, z?: Zone) => { w.querySelectorAll('[data-over]').forEach((x) => x.removeAttribute('data-over')); if (id) w.querySelector(`.card-slot[data-pid="${id}"]`)?.setAttribute('data-over', z ?? ''); };
    const say = (x: number, y: number, txt: string) => { w.setAttribute('data-dragging', ''); const g = ghost.current; if (g) { g.style.display = 'block'; g.textContent = txt; g.style.transform = `translate(${x + 12}px,${y + 12}px)`; } };
    const zoomAt = (cx: number, cy: number, f: number) => {
      if (editRef.current) return; // בזמן עריכה הזום קבוע, כדי שהכרטיס לא יזוז מתחת לאצבע
      const v = view.current, r = w.getBoundingClientRect();
      const k = clamp(v.k * f, 0.12, 2.5), px = cx - r.left, py = cy - r.top;
      view.current = { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
      apply();
    };
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('.panel, .rail, .tools, .strip, .toast, .menu, .plus, .card-del, input')) return;
      // במצב עריכה גרירה שמתחילה על כרטיס מזיזה את הכרטיס, ולא את המסך
      // גרירה שמתחילה על כרטיס מזיזה את הכרטיס, ולא את המסך. במגע במצב תצוגה: רק אחרי לחיצה ארוכה
      const slot = !t.closest('.card-tell') ? t.closest<HTMLElement>('.card-slot[data-drag]') : null;
      const id = slot?.dataset.pid ?? null;
      cardName = slot?.querySelector('.card-name')?.textContent ?? ''; over = null; card = null; pend = null; clearTimeout(hold);
      if (id && pts.size === 0) {
        if (e.pointerType === 'mouse' || editRef.current) card = id;
        else { pend = id; const x = e.clientX, y = e.clientY; hold = window.setTimeout(() => { if (pend && moved <= 6) { card = pend; dragged.current = true; navigator.vibrate?.(15); say(x, y, `${cardName}: גוררים אל המקום הנכון`); } pend = null; }, 380); }
      }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = 0; dragged.current = false;
    };
    const move = (e: PointerEvent) => {
      const prev = pts.get(e.pointerId);
      if (!prev) return;
      if (pts.size === 2) {
        const other = [...pts.entries()].find(([id]) => id !== e.pointerId)![1];
        const d0 = Math.hypot(prev.x - other.x, prev.y - other.y), d1 = Math.hypot(e.clientX - other.x, e.clientY - other.y);
        if (d0 > 0) zoomAt((e.clientX + other.x) / 2, (e.clientY + other.y) / 2, d1 / d0);
        dragged.current = true;
      } else if (card) {
        moved += Math.abs(e.clientX - prev.x) + Math.abs(e.clientY - prev.y);
        if (moved > 6) {
          dragged.current = true;
          const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.card-slot[data-drag]') as HTMLElement | null;
          const id = el?.dataset.pid ?? null;
          const next = id && id !== card ? id : null;
          let z: Zone = zone;
          if (next && el) {
            // איפה על הכרטיס משחררים: למעלה הורה, למטה ילד, בצדדים אח או בן זוג
            const r = el.getBoundingClientRect(), fy = (e.clientY - r.top) / r.height, fx = (e.clientX - r.left) / r.width;
            // בין אחים הצדדים קובעים את הסדר: משמאל או מימין
            const mine = w.querySelector<HTMLElement>(`.card-slot[data-pid="${card}"]`)?.dataset.par;
            const sibs = !!mine && mine === el.dataset.par;
            z = fy < 0.28 ? 'up' : fy > 0.72 ? 'down' : sibs ? (fx > 0.5 ? 'right' : 'left') : fx > 0.5 ? 'mate' : 'sib';
          }
          if (next !== over || z !== zone) { over = next; zone = z; mark(over, zone); }
          say(e.clientX, e.clientY, over ? `${cardName}: ${ZONE_HE[zone]}${zone === 'left' || zone === 'right' ? '' : ' '}${el?.querySelector('.card-name')?.textContent ?? ''}` : cardName);
        }
      } else {
        moved += Math.abs(e.clientX - prev.x) + Math.abs(e.clientY - prev.y);
        if (moved > 6) {
          dragged.current = true;
          view.current.x += e.clientX - prev.x; view.current.y += e.clientY - prev.y;
          apply();
        }
      }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    const up = (e: PointerEvent) => {
      pts.delete(e.pointerId); pend = null; clearTimeout(hold);
      if (card && dragged.current) {
        if (ghost.current) ghost.current.style.display = 'none';
        mark(null);
        w.removeAttribute('data-dragging');
        if (e.type === 'pointerup') dropCb.current(card, over, e.clientX, e.clientY, zone);
      }
      card = null; over = null;
    };
    const wheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('.panel')) return;
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0016));
    };
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      if (e.key === 'ArrowUp') { e.preventDefault(); focusGen(curGenRef.current - 1); }
      if (e.key === 'ArrowDown') { e.preventDefault(); focusGen(curGenRef.current + 1); }
    };
    w.addEventListener('pointerdown', down);
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    w.addEventListener('wheel', wheel, { passive: false });
    addEventListener('keydown', key);
    return () => {
      w.removeEventListener('pointerdown', down); removeEventListener('pointermove', move);
      removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      w.removeEventListener('wheel', wheel); removeEventListener('keydown', key);
    };
  }, [apply, focusGen]);
  const curGenRef = useRef(0);
  curGenRef.current = curGen;

  const kids = useMemo(() => cousinsKids(me, people), [me, people]);
  const birthdays = useMemo(() => people
    .map((p) => ({ p, d: p.birth_approx ? null : daysToBirthday(p.birth_date) }))
    .filter((x): x is { p: Person; d: number } => x.d !== null && x.d <= 30)
    .sort((a, b) => a.d - b.d).slice(0, 3), [people]);

  const selected = sel ? ix.get(sel) ?? null : null;
  const selRef = useRef<string | null>(null); selRef.current = sel;
  const edRef = useRef<string | null>(null); edRef.current = ed?.id ?? null;
  useEffect(() => {
    if (s.readOnly) return;
    const paste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'));
      if (!f) return;
      e.preventDefault();
      const id = edRef.current ?? selRef.current ?? hover.current;
      if (id) putPhoto(id, f); else setNote('כדי להדביק תמונה: עומדים עם העכבר על אדם, או פותחים את הכרטיס שלו, ואז מדביקים.');
    };
    addEventListener('paste', paste);
    return () => removeEventListener('paste', paste);
  }, [s.readOnly, putPhoto]);
  // עריכת המבנה בעץ עצמו: הוספה ליד כרטיס, מחיקה, והעברת כרטיס בגרירה
  const isUnder = (x: string, top: string) => { const seen = new Set<string>(); const q = [top]; while (q.length) { const id = q.pop()!; if (id === x) return true; if (seen.has(id)) continue; seen.add(id); for (const k of childrenOf(id, base)) q.push(k.id); } return false; };
  const addNear = (p: Person, kind: 'parent' | 'child' | 'partner' | 'sibling') => {
    let q: Person;
    if (kind === 'child') { q = blank({ name: 'חדש', parent_a: p.id, parent_b: p.partner_id }); s.saveMany([q]); }
    else if (kind === 'sibling') {
      if (!p.parent_a && !p.parent_b) {
        // אין הורים בעץ: נוסף הורה זמני שמחזיק את האחים יחד, כמו במנוע הסיפור
        const par = blank({ name: `ההורים של ${p.name}` });
        q = blank({ name: 'חדש', parent_a: par.id });
        s.saveMany([par, q, { ...p, parent_a: par.id }]);
        setNote(`נוסף הורה זמני מעל ${p.name}, כדי לחבר את האחים. אפשר לשנות לו את השם.`);
      } else { q = blank({ name: 'חדש', parent_a: p.parent_a, parent_b: p.parent_b }); s.saveMany([q]); }
    } else if (kind === 'partner') {
      if (p.partner_id) { setNote(`ל${p.name} כבר יש בן או בת זוג בעץ.`); return; }
      q = blank({ name: 'חדש', partner_id: p.id });
      s.saveMany([q, ...childrenOf(p.id, base).filter((k) => !k.parent_a || !k.parent_b).map((k) => (k.parent_a === p.id ? { ...k, parent_b: q.id } : { ...k, parent_a: q.id }))]);
    } else {
      if (p.parent_a && p.parent_b) { setNote(`ל${p.name} כבר רשומים שני הורים.`); return; }
      const other = base.find((x) => x.id === (p.parent_a ?? p.parent_b));
      q = blank({ name: 'חדש', partner_id: other && !other.partner_id ? other.id : null });
      const link = (k: Person) => (k.parent_a ? { ...k, parent_b: q.id } : { ...k, parent_a: q.id });
      const sibs = other ? childrenOf(other.id, base).filter((k) => k.id !== p.id && (!k.parent_a || !k.parent_b)) : [];
      s.saveMany([q, link(p), ...sibs.map(link)]);
    }
    setEd({ id: q.id, f: 'name' }); // השם נפתח מיד להקלדה
  };
  const del = (p: Person) => {
    if (!confirm(`למחוק את ${p.name} מהעץ? אפשר לבטל מיד אחרי.`)) return;
    s.remove(p.id); setUndo(p); setTimeout(() => setUndo((u) => (u?.id === p.id ? null : u)), 9000);
  };
  dropCb.current = (from, to, x, y, zone) => {
    const A = base.find((p) => p.id === from);
    if (!A) return;
    if (!to) {
      const items: { label: string; run: () => void }[] = [];
      const partner = base.find((p) => p.id === A.partner_id);
      if (A.parent_a || A.parent_b) items.push({ label: 'לנתק מההורים', run: () => s.save({ ...A, parent_a: null, parent_b: null }) });
      if (partner) items.push({ label: `לנתק מ${partner.name}`, run: () => s.save({ ...A, partner_id: null }) });
      if (items.length) setMenu({ x, y, title: `${A.name}: לאן?`, items });
      else setNote('כדי להעביר כרטיס, גוררים אותו אל כרטיס אחר ומשחררים.');
      return;
    }
    const B = base.find((p) => p.id === to);
    if (!B) return;
    // משחררים על אזור בכרטיס, והקשר נקבע מיד. אפשר לבטל מההודעה
    const done = (text: string, next: Person[]) => { const prev = next.map((n) => base.find((p) => p.id === n.id)).filter((p): p is Person => !!p); s.saveMany(next); setBack({ text, prev }); };
    const mate = base.find((p) => p.id === B.partner_id && p.id !== A.id);
    if (zone === 'left' || zone === 'right') {
      // סדר ידני בין אחים: כל האחים מקבלים מספר לפי המקום החדש. העץ נקרא מימין לשמאל, ולכן הראשון הוא הימני
      const row = base.filter((p) => parKey(p) === parKey(B) && p.id !== A.id)
        .sort((p, q) => (L.pos.get(p.id)?.x ?? 0) - (L.pos.get(q.id)?.x ?? 0));
      row.splice(row.findIndex((p) => p.id === B.id) + (zone === 'right' ? 1 : 0), 0, A);
      done(`${A.name}: ${zone === 'right' ? 'מימין' : 'משמאל'} ל${B.name}`, row.map((p, i) => ({ ...p, sort: row.length - 1 - i })).filter((p) => p.sort !== base.find((x) => x.id === p.id)?.sort));
    } else if (zone === 'down') {
      if (isUnder(B.id, A.id)) { setNote(`${B.name} נמצא מתחת ל${A.name}, ולכן אי אפשר להפוך את הסדר.`); return; }
      done(`${A.name}: ילד/ה של ${B.name}${mate ? ' ו' + mate.name : ''}`, [{ ...A, parent_a: B.id, parent_b: mate?.id ?? null }]);
    } else if (zone === 'up') {
      if (isUnder(A.id, B.id)) { setNote(`${A.name} נמצא מתחת ל${B.name}, ולכן אי אפשר להפוך את הסדר.`); return; }
      if (B.parent_a === A.id || B.parent_b === A.id) return;
      if (B.parent_a && B.parent_b) { setNote(`ל${B.name} כבר רשומים שני הורים. קודם גוררים את ${B.name} לשטח ריק ומנתקים.`); return; }
      // ההורה החדש מצטרף גם לאחים שיש להם אותו הורה יחיד
      const one = B.parent_a ?? B.parent_b;
      const kids = one ? childrenOf(one, base).filter((k) => !(k.parent_a && k.parent_b)) : [B];
      done(`${A.name}: הורה של ${kids.map((k) => k.name).join(', ')}`, kids.map((k) => (k.parent_a ? { ...k, parent_b: A.id } : { ...k, parent_a: A.id })));
    } else if (zone === 'mate') {
      if (B.partner_id && B.partner_id !== A.id) { setNote(`ל${B.name} כבר יש בן או בת זוג בעץ.`); return; }
      if (B.partner_id === A.id) return;
      const ex = base.find((p) => p.id === A.partner_id);
      done(`${A.name} ו${B.name} בני זוג`, [{ ...A, partner_id: B.id }, { ...B, partner_id: A.id }, ...(ex ? [{ ...ex, partner_id: null }] : [])]);
    } else {
      if (isUnder(B.id, A.id)) { setNote(`${B.name} נמצא מתחת ל${A.name}, ולכן הם לא יכולים להיות אחים.`); return; }
      if (!B.parent_a && !B.parent_b) {
        const par = blank({ name: `ההורים של ${B.name}` });
        s.saveMany([par, { ...A, parent_a: par.id, parent_b: null }, { ...B, parent_a: par.id }]);
        setNote(`${A.name} ו${B.name} אחים. נוסף מעליהם הורה זמני, ואפשר לשנות לו את השם.`);
      } else done(`${A.name}: אח/ות של ${B.name}`, [{ ...A, parent_a: B.parent_a, parent_b: B.parent_b }]);
    }
  };
  const saveCell = (p: Person, f: 'name' | 'birth' | 'job', raw: string) => {
    setEd(null);
    const v = raw.trim();
    if (f === 'name') { if (v && v !== p.name) s.save({ ...p, name: v.slice(0, 60) }); return; }
    if (f === 'job') { if (v !== (p.job ?? '')) s.save({ ...p, job: v.slice(0, 80) || null }); return; }
    if (!v) { if (p.birth_date) s.save({ ...p, birth_date: null, birth_approx: false }); return; }
    // תאריך מלא, שנה, או גיל: מגיל נגזרת שנת הלידה
    const d = parseBirth(v);
    if (!d) { setNote(`לא הבנתי את "${v}". כותבים תאריך כמו 1.7.2007, שנה, או גיל.`); return; }
    if (d.date !== p.birth_date || d.approx !== !!p.birth_approx) s.save({ ...p, birth_date: d.date, birth_approx: d.approx });
    if (d.approx) setNote('נרשמה שנת הלידה בלבד, בלי יום הולדת. כשיודעים את התאריך המלא, לוחצים שוב ומעדכנים.');
  };
  const pick = (id: string) => { if (!dragged.current && !storyOn) { setSel(id); } };

  // חיפוש מהסרגל הראשי: מתבייתים על האדם והמשפחה שלו, או על כל התוצאות יחד
  useEffect(() => {
    const f = s.find;
    if (!f || !L.pos.size) return;
    s.setFind(null);
    if (f.sel) { setSel(f.sel); setTimeout(() => frameIds(f.ids, 1), 60); } else { setSel(null); frameIds(f.ids, 1); }
  }, [s, L, frameIds]);
  const tell = (id: string | null) => { setSel(null); setAbout(id); setText(''); setLive(''); s.setMode('story'); if (id) setTimeout(() => focusPerson(id), 60); };
  const aboutP = about ? base.find((p) => p.id === about) ?? null : null;

  const commit = () => {
    if (!draft || !draft.changed.length) return;
    // קודם האנשים עצמם, ורק אחר כך הקשרים ביניהם: השרת לא מקבל קשר לאדם שעוד לא נשמר
    const bare = draft.changed.filter((p) => draft.added.includes(p.id)).map((p) => ({ ...p, parent_a: null, parent_b: null, partner_id: null }));
    s.saveMany([...bare, ...draft.changed]);
    if (!s.me && draft.first) s.setMe(draft.first);
    setText(''); setLive(''); setShown(0); setAbout(null); ids.current = new Map();
    s.setMode('fill');
  };
  // השלמת פרטים: אדם אחרי אדם, לפי מה שחסר
  const nextFill = useCallback(() => {
    const todo = base.find((p) => missing(p).length > 0 && !skipped.current.has(p.id));
    if (todo) { setSel(todo.id); focusPerson(todo.id); } else { setSel(null); s.setMode('done'); }
  }, [base, focusPerson, s]);
  useEffect(() => { if (s.mode === 'fill' && !storyOn && (!sel || !ix.has(sel))) nextFill(); }, [s.mode, storyOn]); // eslint-disable-line react-hooks/exhaustive-deps
  const panelOpen = storyOn || !!selected;

  // האדם שסביבו מוצגת שורת ההוספה בסרגל: האחרון שהעכבר או האצבע עליו
  const actP = act ? base.find((p) => p.id === act) ?? null : null;
  const actOk = !!actP && !s.readOnly && !storyOn && !ed && baseIds.has(actP.id);

  return (
    <div className={`tree ${panelOpen ? 'has-panel' : ''}`}>
      <div className="strip">
        {s.tree?.name && <span className="label strip-tree">{s.tree.name}</span>}
        <h1 className="strip-title">
          {!people.length ? <>העץ מתחיל <mark className="insight">מסיפור אחד</mark></> : me && kids.length > 0 ? (
            <><span className="num">{kids.length}</span> ילדים של בני דודים, ל־<span className="num">{kids.filter((p) => p.has_photo).length}</span> מהם <mark className="insight">יש פנים</mark></>
          ) : (
            <><span className="num">{people.length}</span> אנשים ב־<span className="num">{L.gens.length}</span> דורות, ל־<span className="num">{people.filter((p) => p.has_photo).length}</span> <mark className="insight">יש פנים</mark></>
          )}
        </h1>
        <p className="strip-sub">
          {ed && !storyOn ? `עורכים את ${people.find((q) => q.id === ed.id)?.name ?? ''}. Enter שומר, Esc מבטל.` : storyOn ? 'אנשים בקו מקווקו עוד לא נשמרו. "הוספה לעץ" שומרת אותם.' : editOn && !s.readOnly ? 'מצב עריכה: לוחצים על מסגרת וכותבים. גוררים כרטיס ומשחררים על כרטיס אחר: למעלה הורה, למטה ילד, בצדדים אח או בן זוג. בין אחים הצד קובע את הסדר.' : me && s.readOnly ? 'לחיצה על אדם מסמנת את הקו ביניכם.' : me ? 'לחיצה על אדם מסמנת את הקו ביניכם. גוררים כרטיס אל כרטיס אחר כדי לחבר אותו במקום הנכון. סביב הכרטיס: + להוספה.' : s.readOnly ? 'לחיצה על אדם פותחת את הפרטים שלו.' : 'לחיצה על אדם פותחת את הפרטים שלו. גוררים כרטיס אל כרטיס אחר כדי לחבר אותו במקום הנכון. סביב הכרטיס: + להוספה.'}
        </p>
      </div>

      <div className="canvas" ref={wrap} onDragOver={(e) => { if (!s.readOnly) e.preventDefault(); }} onDrop={(e) => e.preventDefault()}>
        <input ref={fileIn} type="file" accept="image/*" hidden onChange={(e) => { if (photoFor.current) putPhoto(photoFor.current, e.target.files?.[0]); e.target.value = ''; }} />
        <div className="stage" ref={stage} style={{ width: L.width, height: L.height }}>
          <svg className="lines" width={L.width} height={L.height} aria-hidden="true">
            {L.edges.map((e) => {
              const hot = onPath.has(e.to) && e.from.some((f) => steps.has([f, e.to].sort().join('|')));
              return <path key={e.key} d={e.d} className={hot ? 'hot' : ''} />;
            })}
            {L.pairs.map((p) => <line key={p.key} x1={p.x1} x2={p.x2} y1={p.y} y2={p.y} className={steps.has(p.key) ? 'hot' : ''} />)}
          </svg>
          {people.map((p) => {
            const at = L.pos.get(p.id);
            if (!at) return null;
            const img = photoOf(p);
            const bd = p.birth_approx ? null : daysToBirthday(p.birth_date);
            const rel = relation(me, p.id, ix);
            const canTell = !s.readOnly && !storyOn && baseIds.has(p.id);
            const can = canTell && editOn; // מסגרות נערכות רק במצב עריכה
            const cell = (f: 'name' | 'birth' | 'job') => ed?.id === p.id && ed.f === f;
            const begin = (f: 'name' | 'birth' | 'job') => (can ? (e: React.MouseEvent) => { e.stopPropagation(); if (!dragged.current) { setEd({ id: p.id, f }); setSel(p.id); focusPerson(p.id, EDIT_K); } } : undefined);
            const input = (f: 'name' | 'birth' | 'job', cls: string, val: string, hint: string, label: string) => (
              <input className={`${cls} card-in`} autoFocus onFocus={(e) => e.target.select()} defaultValue={val} placeholder={hint} aria-label={`${label}: ${p.name}`} maxLength={80}
                onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEd(null); }}
                onBlur={(e) => { if (edRef.current === p.id) saveCell(p, f, e.target.value); }} />
            );
            return (
              <div key={p.id} className="card-slot" data-pid={p.id} data-can={can || undefined} data-drag={canTell || undefined} data-par={parKey(p) || undefined} style={{ left: at.x, top: at.y }} data-act={(canTell && act === p.id && !ed) || undefined} onPointerEnter={() => { hover.current = p.id; if (canTell) setAct(p.id); }}
                onDragOver={canTell ? (e) => { e.preventDefault(); e.stopPropagation(); if (dropId !== p.id) setDropId(p.id); } : undefined}
                onDragLeave={canTell ? () => setDropId(null) : undefined}
                onDrop={canTell ? (e) => { e.preventDefault(); e.stopPropagation(); setDropId(null); putPhoto(p.id, e.dataTransfer.files?.[0]); } : undefined}>
              <div role="button" tabIndex={0} className="card" data-id={p.id} data-edit={can || undefined} data-drop={dropId === p.id || undefined}
                onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget && !can) pick(p.id); }}
                data-draft={!baseIds.has(p.id) || undefined} data-me={p.id === me || undefined} data-sel={p.id === sel || undefined} data-ed={ed?.id === p.id || undefined} data-path={onPath.has(p.id) || undefined}
                onClick={() => { if (!can) pick(p.id); else if (!dragged.current) { setSel(p.id); focusPerson(p.id, EDIT_K); } }} aria-label={`${p.name}${rel ? ', ' + rel : ''}`}>
                <span className="card-photo" onClick={can ? (e) => { e.stopPropagation(); if (!dragged.current) { photoFor.current = p.id; fileIn.current?.click(); } } : undefined}>
                  {img ? <img src={img} alt="" draggable={false} /> : <img className="card-ph" src={placeholderUrl(p)} alt="" draggable={false} />}
                  {bd !== null && bd <= 7 && <span className="card-bday" title="יום הולדת השבוע" />}
                  {can && <span className="card-cam">{dropId === p.id ? 'לשחרר כאן' : img ? 'החלפת תמונה' : 'הוספת תמונה'}</span>}
                </span>
                {cell('name') ? input('name', 'card-name', p.name, 'שם', 'שם') : <span className="card-name" onClick={begin('name')}>{p.name}</span>}
                {cell('birth') ? input('birth', 'card-age', birthText(p), '1.7.2007 או גיל', 'תאריך לידה או גיל') : <span className="card-age" onClick={begin('birth')} data-empty={!p.birth_date || undefined}>{p.birth_date ? <><span className="num">{birthText(p)}</span> · {ageText(p)}{p.birth_approx ? ' בערך' : ''}</> : 'יום הולדת וגיל'}</span>}
                {cell('job') ? input('job', 'card-job', p.job ?? '', 'עיסוק', 'עיסוק') : <span className="card-job" onClick={begin('job')} data-empty={!p.job || undefined}>{p.job || 'עיסוק'}</span>}
                <span className="card-rel">{rel || ' '}</span>
                {p.extra?.color && <span className="card-hue" style={{ background: COLORS.find(([c]) => c === p.extra?.color)?.[2] }} title={`הצבע במוקף אידיוטים: ${COLORS.find(([c]) => c === p.extra?.color)?.[1]}`} />}
              </div>
                
              {canTell && (
                <button type="button" className="card-tell" aria-label={`ספרו על ${p.name}`} title={`ספרו על ${p.name}`} onClick={() => { if (!dragged.current) tell(p.id); }}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v11M8 7v4a4 4 0 008 0V7a4 4 0 00-8 0zM5 11a7 7 0 0014 0M12 18v3" /></svg>
                </button>
              )}
              </div>
            );
          })}
        </div>

        <nav className="rail" aria-label="דורות">
          <button type="button" className="press sq" onClick={() => focusGen(curGen - 1)} disabled={curGen === 0} aria-label="דור אחד למעלה">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 15l7-7 7 7" /></svg>
          </button>
          <ol>
            {L.gens.map((g) => (
              <li key={g.gen}>
                <button type="button" className="rail-gen" aria-current={g.gen === curGen || undefined} onClick={() => focusGen(g.gen)}>
                  <b>דור <span className="num">{g.gen + 1}</span></b>
                  <small className="num">{g.from ? (g.from === g.to ? g.from : `${g.from}–${g.to}`) : ''}</small>
                  <small><span className="num">{g.count}</span> אנשים</small>
                </button>
              </li>
            ))}
          </ol>
          <button type="button" className="press sq" onClick={() => focusGen(curGen + 1)} disabled={curGen >= L.gens.length - 1} aria-label="דור אחד למטה">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l7 7 7-7" /></svg>
          </button>
        </nav>

        {!people.length && <p className="canvas-hint">כאן ייבנה העץ, אדם אחרי אדם.</p>}

        <div className="tools">
          {actP && actOk && (
            <div className="famline" role="group" aria-label={`הוספה ל${actP.name}`}>
              <span className="famline-name">{actP.name}:</span>
              {!(actP.parent_a && actP.parent_b) && <button type="button" className="press txt" aria-label={`הוספת הורה ל${actP.name}`} onClick={() => addNear(actP, 'parent')}>+ הורה</button>}
              <button type="button" className="press txt" aria-label={`הוספת ילד או ילדה ל${actP.name}`} onClick={() => addNear(actP, 'child')}>+ ילד/ה</button>
              <button type="button" className="press txt" aria-label={`הוספת אח או אחות ל${actP.name}`} onClick={() => addNear(actP, 'sibling')}>+ אח/ות</button>
              {!actP.partner_id && <button type="button" className="press txt" aria-label={`הוספת בן או בת זוג ל${actP.name}`} onClick={() => addNear(actP, 'partner')}>+ בן/בת זוג</button>}
              {editOn && <button type="button" className="press txt danger" aria-label={`מחיקה: ${actP.name}`} onClick={() => del(actP)}>מחיקה</button>}
            </div>
          )}
          <button type="button" className="press sq" aria-label="הגדלה" onClick={() => { const w = wrap.current!; const v = view.current; const k = clamp(v.k * 1.3, 0.12, 2.5); view.current = { k, x: w.clientWidth / 2 - ((w.clientWidth / 2 - v.x) * k) / v.k, y: w.clientHeight / 2 - ((w.clientHeight / 2 - v.y) * k) / v.k }; apply(true); }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          </button>
          <button type="button" className="press sq" aria-label="הקטנה" onClick={() => { const w = wrap.current!; const v = view.current; const k = clamp(v.k / 1.3, 0.12, 2.5); view.current = { k, x: w.clientWidth / 2 - ((w.clientWidth / 2 - v.x) * k) / v.k, y: w.clientHeight / 2 - ((w.clientHeight / 2 - v.y) * k) / v.k }; apply(true); }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
          </button>
          <button type="button" className="press txt" onClick={() => fit()}>כל העץ</button>
          {!s.readOnly && !storyOn && (
            <span className="seg" role="group" aria-label="מצב העץ">
              <button type="button" className="press txt" aria-pressed={!editOn} onClick={() => { setEditOn(false); setEd(null); }}>תצוגה</button>
              <button type="button" className="press txt" aria-pressed={editOn} onClick={() => { setEditOn(true); setSel(null); }}>עריכה</button>
            </span>
          )}
          {me && L.pos.has(me) && <button type="button" className="press txt" onClick={() => { setSel(null); focusPerson(me); }}>אני</button>}
        </div>

        {!s.readOnly && !storyOn && !selected && (
          <button type="button" className="tell" onClick={() => tell(null)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v11M8 7v4a4 4 0 008 0V7a4 4 0 00-8 0zM5 11a7 7 0 0014 0M12 18v3" /></svg>
            <span><b>ספרו את הסיפור</b><small>בונה את העץ ומשלים פרטים: שם, תאריך לידה, עיסוק</small></span>
          </button>
        )}

        {birthdays.length > 0 && !selected && (
          <aside className="bdays" aria-label="ימי הולדת קרובים">
            <span className="label">ימי הולדת ב־30 הימים הקרובים</span>
            {birthdays.map(({ p, d }) => {
              const a = ageOf(p.birth_date);
              return (
                <button key={p.id} type="button" className="bday" onClick={() => { setSel(p.id); focusPerson(p.id); }}>
                  <b>{p.name}</b> {d === 0 ? 'היום' : d === 1 ? 'מחר' : <>בעוד <span className="num">{d}</span> ימים</>}
                  {a && <>, גיל <span className="num">{a.years + (d === 0 ? 0 : 1)}</span></>}
                </button>
              );
            })}
          </aside>
        )}

        <div className="ghost" ref={ghost} aria-hidden="true" />
        {menu && (
          <>
            <div className="menu-back" onClick={() => setMenu(null)} />
            <div className="menu" role="menu" aria-label={menu.title} style={{ left: Math.max(8, Math.min(menu.x - 120, innerWidth - 268)), top: Math.max(8, Math.min(menu.y + 8, innerHeight - 60 - menu.items.length * 44 - 44)) }}>
              <span className="label">{menu.title}</span>
              {menu.items.map((it) => <button key={it.label} type="button" role="menuitem" onClick={() => { setMenu(null); it.run(); }}>{it.label}</button>)}
              <button type="button" className="menu-no" onClick={() => setMenu(null)}>ביטול</button>
            </div>
          </>
        )}
        {note && !undo && !back && <div className="toast" role="status">{note}</div>}
        {back && !undo && (
          <div className="toast" role="status">
            <span>{back.text}</span>
            <button type="button" className="press txt" onClick={() => { s.saveMany(back.prev); setBack(null); }}>ביטול</button>
          </div>
        )}
        {undo && (
          <div className="toast" role="status">
            {undo.name} נמחק מהעץ.
            <button type="button" className="press txt" onClick={() => { s.restore(undo); setUndo(null); }}>ביטול</button>
          </div>
        )}
      </div>

      {storyOn && draft && (
        <aside className="panel story" aria-label="סיפור המשפחה">
          {base.length > 0 && (
            <button type="button" className="panel-x press sq" onClick={() => { s.setMode(null); setText(''); setLive(''); setAbout(null); }} aria-label="סגירה">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          )}
          <h2>{aboutP ? `הסיפור של ${aboutP.name}` : 'סיפור המשפחה'}</h2>
          <p className="story-lead">{aboutP ? <>מספרים על {aboutP.name} בלי לחזור על השם: תאריך לידה, עיסוק, ושל מי זה הבן, האבא או הסבא. <strong>כל אחד נכנס למקום שלו בעץ.</strong></> : <>מספרים כמו לחבר: מי נשוי למי, מי הילדים, מי ההורים והאחים, מי הסבים, מתי נולדו ובמה עוסקים. אפשר לספר על כל אחד בעץ, גם על ענף אחר. <strong>העץ נבנה ומתמלא תוך כדי.</strong></>}</p>
          <Mic long label="הקלטה" onText={(t) => setText((cur) => (cur ? cur + ' ' : '') + t)} />
          <textarea className="field story-text" value={text} onChange={(e) => setText(e.target.value)} aria-label="סיפור המשפחה"
            placeholder={aboutP ? 'לדוגמה: נולד 3.5.1970, מקצוע מהנדס, נשוי לדנה, אבא של נועה ואיתי, בן של רות ומשה, סבא של גיל מצד נועה' : 'לדוגמה: דנה נשואה ליואב עם 2 ילדים נועה ואיתי, גרים בחיפה, נועה 3.5.2015, איתי 2018, דנה בת של רות ומשה, רות סבתא של נועה'} />
          {draft.lines.length > 0 && (
            <div className="story-got">
              <span className="label">מה הבנתי</span>
              <ol>{draft.lines.map((l, i) => <li key={i}>{l}</li>)}</ol>
            </div>
          )}
          {draft.unknown.map((u) => <p key={u} className="err">לא הבנתי: {u}</p>)}
          <p className="story-how">מספרים בחופשיות, למשל: <b>תוסיף 2 אחיות לענת, אבישג ויפעת</b>. <b>לענת יש בעל נתן ושלושה ילדים</b>. <b>ההורים של ענת הם יהודית ועובדיה</b>. <b>נתן הוא הבעל של ענת</b>. העץ מבין גם: נשואה ל, בת של, אחות של, סבא של, נכד של, דוד של, בן דוד של, גרים ב, מקצוע, ותאריך לידה אחרי השם.</p>
          <button type="button" className="btn lead story-go" disabled={!draft.changed.length} onClick={commit}>
            {draft.changed.length ? <>הוספה לעץ: <span className="num">{draft.added.length}</span> אנשים חדשים</> : 'הוספה לעץ'}
          </button>
        </aside>
      )}

      {selected && !storyOn && (
        <Panel key={selected.id} p={selected} path={path} fill={s.mode === 'fill'} onTell={() => tell(selected.id)}
          onNext={() => { skipped.current.add(selected.id); nextFill(); }}
          onClose={() => { setSel(null); if (s.mode === 'fill') s.setMode(null); }} onGo={(id) => { setSel(id); focusPerson(id); }}
          onDeleted={(p) => { setSel(null); setUndo(p); setTimeout(() => setUndo((u) => (u?.id === p.id ? null : u)), 9000); }} />
      )}
    </div>
  );
}

/** מפתח ההורים, בלי תלות בסדר שבו נרשמו */
const parKey = (p: Person) => [p.parent_a, p.parent_b].filter(Boolean).sort().join('|');
const COLORS: [NonNullable<Extra['color']>, string, string][] = [['red', 'אדום', '#C0392B'], ['yellow', 'צהוב', '#E2B100'], ['green', 'ירוק', '#2E8B57'], ['blue', 'כחול', '#2F6DB5']];
type Zone = 'up' | 'down' | 'mate' | 'sib' | 'left' | 'right';
type Mode = 'kids' | 'partner' | 'parent';

function Panel({ p, path, fill, onTell, onNext, onClose, onGo, onDeleted }: { p: Person; path: string[]; fill: boolean; onTell: () => void; onNext: () => void; onClose: () => void; onGo: (id: string) => void; onDeleted: (p: Person) => void }) {
  const s = useStore();
  const ix = useMemo(() => indexOf(s.people), [s.people]);
  const [mode, setMode] = useState<Mode | null>(null);
  const [text, setText] = useState('');
  const [photoErr, setPhotoErr] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const img = photoOf(p);
  const rel = relation(s.me, p.id, ix);
  const parents = parentsOf(p, ix);
  const kids = childrenOf(p.id, s.people);
  const partner = p.partner_id ? ix.get(p.partner_id) : undefined;
  const ro = s.readOnly;
  const patch = (d: Partial<Person>) => s.save({ ...p, ...d });
  const ex: Extra = p.extra ?? {};
  const patchEx = (k: keyof Extra, v: string) => { const next: Extra = { ...ex }; if (v) (next as Record<string, string>)[k] = v; else delete next[k]; patch({ extra: next }); };
  const bhe = ex.bhe || (p.birth_approx ? '' : hebDate(p.birth_date));
  const exRow = (k: 'full' | 'addr' | 'bhe' | 'father' | 'mother', label: string, val: string, max: number) => (
    <div><dt>{label}</dt><dd><span className="with-mic">
      <input key={`${k}:${val}`} className="field" defaultValue={val} readOnly={ro} maxLength={max} aria-label={label}
        onBlur={(e) => { const v = e.target.value.trim(); if (v !== val) patchEx(k, v); }} />
      {!ro && <Mic onText={(t) => patchEx(k, t.trim().slice(0, max))} />}
    </span></dd></div>
  );

  const add = () => {
    const rows = parseQuick(text);
    if (!rows.length || !mode) return;
    if (mode === 'kids') {
      s.saveMany(rows.map((r) => blank({ ...r, parent_a: p.id, parent_b: p.partner_id })));
    } else if (mode === 'partner') {
      const q = blank({ ...rows[0], partner_id: p.id });
      // ילדים שרשום להם הורה אחד מקבלים גם את בן או בת הזוג
      s.saveMany([q, ...kids.filter((k) => !k.parent_a || !k.parent_b).map((k) => (k.parent_a === p.id ? { ...k, parent_b: q.id } : { ...k, parent_a: q.id }))]);
      onGo(q.id);
    } else {
      const other = parents[0];
      const q = blank({ ...rows[0], partner_id: other && !other.partner_id ? other.id : null });
      const sibs = other ? childrenOf(other.id, s.people).filter((k) => k.id !== p.id && (!k.parent_a || !k.parent_b)) : [];
      const link = (k: Person) => (k.parent_a ? { ...k, parent_b: q.id } : { ...k, parent_a: q.id });
      s.saveMany([q, link(p), ...sibs.map(link)]);
    }
    setText(''); setMode(null);
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setPhotoErr('');
    try { await s.uploadPhoto(p.id, await shrink(f)); } catch { setPhotoErr('התמונה לא נשמרה. בדקו את הרשת ונסו שוב.'); }
  };

  const hint: Record<Mode, string> = {
    kids: 'כמה ילדים בשורה אחת: דנה 12.3.2015, יואב 2018, נועה',
    partner: 'שם, ואפשר גם תאריך לידה',
    parent: 'שם, ואפשר גם שנת לידה',
  };

  return (
    <aside className="panel" aria-label={`פרטים: ${p.name}`}>
      <button type="button" className="panel-x press sq" onClick={onClose} aria-label="סגירה">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>

      <div className="panel-head">
        <button type="button" className="panel-photo" data-missing={(fill && !p.has_photo) || undefined} onClick={() => !ro && file.current?.click()} disabled={ro} aria-label={img ? 'החלפת תמונה' : 'העלאת תמונה'}>
          {img ? <img src={img} alt={p.name} /> : <span className="card-init">{initials(p.name)}</span>}
          {!ro && <span className="panel-photo-cta">{img ? 'החלפה' : 'תמונה'}</span>}
        </button>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
        <div className="panel-id">
          <span className="with-mic">
            <input className="panel-name" defaultValue={p.name} readOnly={ro} maxLength={60} aria-label="שם"
              onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== p.name) patch({ name: v }); else e.target.value = p.name; }} />
            {!ro && <Mic onText={(t) => t.trim() && patch({ name: t.trim().slice(0, 60) })} />}
          </span>
          {rel && <p className="panel-rel"><mark className="insight">{rel === 'אני' ? 'זה אני' : `בשבילך: ${rel}`}</mark></p>}
          <p className="panel-age">{ageText(p) || 'אין תאריך לידה'}</p>
        </div>
      </div>
      {photoErr && <p className="err">{photoErr}</p>}
      {!ro && (
        <button type="button" className="btn lead tell-one" onClick={onTell}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v11M8 7v4a4 4 0 008 0V7a4 4 0 00-8 0zM5 11a7 7 0 0014 0M12 18v3" /></svg>
          ספרו על {p.name}
        </button>
      )}

      {path.length > 2 && (
        <ol className="chain" aria-label="הקו ביניכם">
          {path.map((id, i) => (
            <li key={id}><button type="button" onClick={() => onGo(id)}>{i === 0 ? 'אני' : ix.get(id)?.name}</button></li>
          ))}
        </ol>
      )}

      <dl className="facts">
        <div data-missing={(fill && !p.birth_date) || undefined}><dt>תאריך לידה</dt><dd className="with-mic">
          <input key={p.birth_date ?? 'none'} className="field num" type="date" defaultValue={p.birth_date ?? ''} readOnly={ro} max={new Date().toISOString().slice(0, 10)} min="1850-01-01" aria-label="תאריך לידה"
            onChange={(e) => { const v = e.target.value; if (v !== (p.birth_date ?? '') && (!v || (v >= '1850-01-01' && v <= new Date().toISOString().slice(0, 10)))) patch({ birth_date: v || null, birth_approx: false }); }} />
        
          {!ro && <Mic onText={(t) => { const v = parseBirth(t); if (v) patch({ birth_date: v.date, birth_approx: v.approx }); }} />}
        </dd></div>
        <div data-missing={(fill && !p.gender) || undefined}><dt>לשון פנייה</dt><dd className="chips">
          {(['f', 'm'] as const).map((g) => (
            <button key={g} type="button" className="chip" aria-pressed={p.gender === g} disabled={ro} onClick={() => patch({ gender: p.gender === g ? null : g })}>{g === 'f' ? 'בת' : 'בן'}</button>
          ))}
        </dd></div>
        {parents.length > 0 && <div><dt>הורים</dt><dd>{parents.map((q) => <button key={q.id} type="button" className="lnk" onClick={() => onGo(q.id)}>{q.name}</button>)}</dd></div>}
        {partner && <div><dt>בן או בת זוג</dt><dd><button type="button" className="lnk" onClick={() => onGo(partner.id)}>{partner.name}</button></dd></div>}
        {kids.length > 0 && <div><dt>ילדים</dt><dd>{kids.map((q) => <button key={q.id} type="button" className="lnk" onClick={() => onGo(q.id)}>{q.name}</button>)}</dd></div>}
        <div data-missing={(fill && missing(p).includes('job')) || undefined}><dt>עיסוק</dt><dd>
          <span className="with-mic">
            <input key={p.job ?? 'nojob'} className="field" defaultValue={p.job ?? ''} readOnly={ro} maxLength={80} aria-label="עיסוק"
              onBlur={(e) => { const v = e.target.value.trim(); if (v !== (p.job ?? '')) patch({ job: v || null }); }} />
            {!ro && <Mic onText={(t) => patch({ job: t.trim().slice(0, 80) || null })} />}
          </span>
        </dd></div>
        <div><dt>הערה</dt><dd>
          <span className="with-mic">
            <input className="field" defaultValue={p.note ?? ''} readOnly={ro} maxLength={300} placeholder={ro ? '' : 'איפה גרים, ומה עוד כדאי לדעת'} aria-label="הערה"
              onBlur={(e) => { const v = e.target.value.trim(); if (v !== (p.note ?? '')) patch({ note: v || null }); }} />
            {!ro && <Mic onText={(t) => patch({ note: t.trim().slice(0, 300) || null })} />}
          </span>
        </dd></div>
      </dl>
      <p className="more-title">פרטים נוספים, לא מוצגים בעץ</p>
      <dl className="facts">
        {exRow('full', 'שם מלא', ex.full ?? '', 80)}
        {exRow('bhe', 'תאריך עברי', bhe, 40)}
        {exRow('addr', 'כתובת', ex.addr ?? '', 160)}
        {(ex.father || ex.mother) && exRow('father', 'שם האב', ex.father ?? '', 60)}
        {(ex.father || ex.mother) && exRow('mother', 'שם האם', ex.mother ?? '', 60)}
        <div><dt>הצבע שלי</dt><dd className="chips">
          {COLORS.map(([c, he, hex]) => (
            <button key={c} type="button" className="chip" aria-pressed={ex.color === c} disabled={ro} onClick={() => patchEx('color', ex.color === c ? '' : c)}><span className="swatch" style={{ background: hex }} />{he}</button>
          ))}
        </dd></div>
      </dl>
      <p className="idiot">הצבע נקבע בשאלון של "מוקף אידיוטים". <a href="https://idiot-mukaf.vercel.app" target="_blank" rel="noopener noreferrer">למילוי השאלון</a>, ואז מסמנים כאן את הצבע שיצא.</p>
      {!ro && <IdCard p={p} onSave={patch} />}


      {ro ? <p className="panel-note">זה עץ לדוגמה, עם משפחה בדויה. בעץ שלך כל שדה כאן נערך ונשמר מיד.</p> : (
        <>
          <div className="adds">
            <span className="label">הוספה ליד {p.name}</span>
            <div className="chips">
              <button type="button" className="chip" aria-pressed={mode === 'kids'} onClick={() => setMode(mode === 'kids' ? null : 'kids')}>ילדים</button>
              {!partner && <button type="button" className="chip" aria-pressed={mode === 'partner'} onClick={() => setMode(mode === 'partner' ? null : 'partner')}>בן או בת זוג</button>}
              {parents.length < 2 && <button type="button" className="chip" aria-pressed={mode === 'parent'} onClick={() => setMode(mode === 'parent' ? null : 'parent')}>הורה</button>}
            </div>
            {mode && (
              <form className="add-form" onSubmit={(e) => { e.preventDefault(); add(); }}>
                <span className="with-mic">
                  <input className="field" value={text} onChange={(e) => setText(e.target.value)} placeholder={hint[mode]} autoFocus aria-label={hint[mode]} />
                  <Mic onText={(t) => setText((cur) => (cur ? cur + ', ' : '') + t)} />
                </span>
                <button type="submit" className="btn" disabled={!parseQuick(text).length}>
                  {mode === 'kids' && parseQuick(text).length > 1 ? <>הוספת <span className="num">{parseQuick(text).length}</span> ילדים</> : 'הוספה'}
                </button>
              </form>
            )}
          </div>
          {fill && (
            <div className="fill-next">
              <span>{missing(p).length ? `חסר: ${missing(p).map((m) => MISS_HE[m]).join(', ')}` : 'הכול מלא'}</span>
              <button type="button" className="btn lead" onClick={onNext}>הבא</button>
            </div>
          )}
          <div className="panel-foot">
            {s.me !== p.id && <button type="button" className="press txt" onClick={() => s.setMe(p.id)}>זה אני</button>}
            <button type="button" className="press txt danger" onClick={() => { if (confirm(`למחוק את ${p.name} מהעץ? אפשר לבטל מיד אחרי.`)) { s.remove(p.id); onDeleted(p); } }}>מחיקה</button>
            {p.updated_by && <small>עודכן על ידי {p.updated_by}</small>}
          </div>
        </>
      )}
    </aside>
  );
}
