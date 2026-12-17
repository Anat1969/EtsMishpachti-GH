import { Find, type Found } from './pages/Find';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEMO_CODE, cachePeople, getCode, loadTree, lsMe, queueDelete, queueSave, readCache, setCode, setPhoto,
  type Person, type TreeInfo,
} from './lib/api';
import { ensurePhotos, rememberPhoto } from './lib/photos';
import { Cover } from './pages/Cover';
import { Open } from './pages/Open';
import { Tree } from './pages/Tree';
import { Game } from './pages/Game';
import { Guide } from './pages/Guide';

type Status = 'idle' | 'saving' | 'saved' | 'offline';
export type Mode = 'story' | 'fill' | 'done' | null;
interface Store {
  code: string | null;
  tree: TreeInfo | null;
  people: Person[];
  me: string | null;
  status: Status;
  loaded: boolean;
  readOnly: boolean;
  mode: Mode;
  setMode: (m: Mode) => void;
  find: Found | null;
  setFind: (f: Found | null) => void;
  setMe: (id: string | null) => void;
  save: (p: Person) => void;
  saveMany: (ps: Person[]) => void;
  remove: (id: string) => void;
  restore: (p: Person) => void;
  uploadPhoto: (id: string, data: string) => Promise<void>;
  enter: (code: string) => void;
  leave: () => void;
  inviteLink: () => string;
}
const Ctx = createContext<Store>(null as unknown as Store);
export const useStore = () => useContext(Ctx);

function useRoute() {
  const [hash, setHash] = useState(location.hash || '#/');
  useEffect(() => {
    const f = () => setHash(location.hash || '#/');
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return hash.replace(/^#/, '') || '/';
}

// קישור הזמנה: הקוד נשמר במכשיר ונמחק מיד משורת הכתובת.
function takeInvite(): string | null {
  const m = location.hash.match(/^#\/join\/([A-Za-z0-9]{4,64})$/);
  if (!m) return null;
  setCode(m[1]);
  history.replaceState(null, '', location.pathname + '#/tree');
  return m[1];
}

export function App() {
  const [code, setCodeState] = useState<string | null>(() => takeInvite() || getCode());
  const cached = code ? readCache(code) : null;
  const [tree, setTree] = useState<TreeInfo | null>(cached?.tree ?? null);
  const [people, setPeople] = useState<Person[]>(cached?.people ?? []);
  const [loaded, setLoaded] = useState(!!cached);
  const [status, setStatus] = useState<Status>('idle');
  const [me, setMeState] = useState<string | null>(() => (code ? localStorage.getItem(lsMe(code)) : null));
  const [mode, setMode] = useState<Mode>(null);
  const [find, setFind] = useState<Found | null>(null);
  const route = useRoute();
  const busy = useRef(0);

  const refresh = useCallback(async (c: string) => {
    if (busy.current) return; // לא דורסים עריכה שעוד בדרך לענן
    try {
      const data = await loadTree(c);
      if (busy.current) return;
      setTree(data.tree); setPeople(data.people); setLoaded(true);
      ensurePhotos(c, data.people);
    } catch (e) {
      if (e instanceof Error && e.message.includes('tree not found')) { setCode(null); setCodeState(null); location.hash = '#/open'; }
      else setStatus('offline');
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!code) return;
    refresh(code);
    const onFocus = () => document.visibilityState === 'visible' && refresh(code);
    const t = setInterval(onFocus, 30000);
    document.addEventListener('visibilitychange', onFocus);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onFocus); };
  }, [code, refresh]);

  const track = useCallback((job: Promise<number | void>) => {
    busy.current++;
    setStatus('saving');
    job.then((left) => setStatus(left ? 'offline' : 'saved'), () => setStatus('offline')).finally(() => { busy.current--; });
  }, []);

  const store = useMemo<Store>(() => {
    const myName = people.find((p) => p.id === me)?.name ?? null;
    const apply = (next: Person[]) => { setPeople(next); if (code && tree) cachePeople(code, tree, next); };
    const upsert = (list: Person[], p: Person) => {
      let next = list.some((x) => x.id === p.id) ? list.map((x) => (x.id === p.id ? p : x)) : [...list, p];
      // בני זוג הם קשר דו־כיווני, כמו במסד
      next = next.map((x) => {
        if (x.id === p.id) return x;
        if (x.id === p.partner_id) return { ...x, partner_id: p.id };
        if (x.partner_id === p.id || (p.partner_id && x.partner_id === p.partner_id)) return { ...x, partner_id: null };
        return x;
      });
      return next;
    };
    return {
      code, tree, people, me, status, loaded,
      readOnly: !!tree?.is_demo,
      mode, setMode, find, setFind,
      setMe: (id) => { setMeState(id); if (code) id ? localStorage.setItem(lsMe(code), id) : localStorage.removeItem(lsMe(code)); },
      save: (p) => {
        if (!code) return;
        const stamped = { ...p, updated_by: myName };
        apply(upsert(people, stamped));
        track(queueSave(code, stamped));
      },
      saveMany: (ps) => {
        if (!code) return;
        let next = people;
        for (const p of ps) next = upsert(next, { ...p, updated_by: myName });
        apply(next);
        track(ps.reduce<Promise<number | void>>((chain, p) => chain.then(() => queueSave(code, { ...p, updated_by: myName })), Promise.resolve()));
      },
      remove: (id) => { if (!code) return; apply(people.filter((p) => p.id !== id)); track(queueDelete(code, id)); },
      restore: (p) => { if (!code) return; apply(upsert(people, p)); track(queueDelete(code, p.id, true).then(() => queueSave(code, p))); },
      uploadPhoto: async (id, data) => {
        if (!code) return;
        busy.current++; setStatus('saving');
        try {
          const { photo_v } = await setPhoto(code, id, data);
          rememberPhoto({ id, photo_v }, data);
          apply(people.map((p) => (p.id === id ? { ...p, has_photo: true, photo_v } : p)));
          setStatus('saved');
        } catch (e) { setStatus('offline'); throw e; } finally { busy.current--; }
      },
      enter: (c) => {
        setCode(c); setCodeState(c);
        const hit = readCache(c);
        setTree(hit?.tree ?? null); setPeople(hit?.people ?? []); setLoaded(!!hit);
        setMeState(localStorage.getItem(lsMe(c))); setMode(null);
        location.hash = '#/tree';
      },
      leave: () => { setMode(null); setCode(null); setCodeState(null); setTree(null); setPeople([]); setMeState(null); location.hash = '#/open'; },
      inviteLink: () => `${location.origin}/#/join/${code}`,
    };
  }, [code, tree, people, me, status, loaded, track, mode, find]);

  // כפתור הלוגו מחזיק את פעולות המערכת
  const menu = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = menu.current as (HTMLElement & { items?: unknown; status?: string }) | null;
    if (!el) return;
    el.items = [
      ...(code && code !== DEMO_CODE ? [{ label: 'העתקת קישור הזמנה', onSelect: () => navigator.clipboard?.writeText(store.inviteLink()) }] : []),
      ...(code ? [{ label: 'בחירה מחדש של "אני"', onSelect: () => { store.setMe(null); location.hash = '#/tree'; } }] : []),
      ...(code ? [{ label: 'יציאה מהעץ במכשיר הזה', onSelect: () => { if (confirm('העץ יישאר בענן. כדי לחזור אליו צריך את קישור ההזמנה. לצאת?')) store.leave(); } }] : []),
    ];
    el.status = status === 'saved' ? 'נשמר' : status === 'saving' ? 'שומר' : status === 'offline' ? 'ממתין לרשת' : '';
  }, [code, status, store]);

  const page = route.startsWith('/tree') ? 'tree' : route.startsWith('/who') ? 'who' : route.startsWith('/open') ? 'open' : 'cover';
  useEffect(() => { if ((page === 'tree' || page === 'who') && !code) location.hash = '#/open'; }, [page, code]);
  const statusText = status === 'saved' ? 'נשמר' : status === 'saving' ? 'שומר' : status === 'offline' ? 'ממתין לרשת' : '';

  return (
    <Ctx.Provider value={store}>
      <div className={`shell page-${page}`}>
        <header className="bar">
          <a className="bar-brand" href="#/" aria-label="עץ משפחתי, לכריכה">
            <img src="/icon.svg" alt="" width="22" height="22" />
            <span>עץ משפחתי</span>
          </a>
          <nav className="bar-nav" aria-label="ניווט">
            <a href="#/open" aria-current={page === 'open' ? 'page' : undefined}>פתיחה</a>
            <a href="#/tree" aria-current={page === 'tree' ? 'page' : undefined}>העץ</a>
            <a href="#/who" aria-current={page === 'who' ? 'page' : undefined}>מי זה</a>
          </nav>
          {code && loaded && people.length > 0 && <Find people={people} onPick={(f) => { setFind(f); if (page !== 'tree') location.hash = '#/tree'; }} />}
          <span className="bar-status" role="status" data-state={status}>{statusText}</span>
          <ai-menu ref={menu} chat="https://claude.ai/code/session_018qeN1BiiHrLbkLwYx21KsC" />
        </header>
        <Guide page={page} />
        <main className="main">
          {page === 'cover' && <Cover />}
          {page === 'open' && <Open />}
          {page === 'tree' && code && <Tree />}
          {page === 'who' && code && <Game />}
        </main>
        <span className="sha num">{__SHA__}</span>
      </div>
    </Ctx.Provider>
  );
}
