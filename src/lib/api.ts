import type { Extra } from './idcard';
// שכבת הנתונים: מקור אחד. כל כתיבה נשלחת לענן מיד, ומה שלא הגיע נשלח שוב בפתיחה הבאה.
const URL_BASE = 'https://ktqmwpbzcnzkhjskqisy.supabase.co/rest/v1/rpc/';
const KEY = 'sb_publishable_IkreG7naPa1h-d4kGp1gpA_sLU4tg5q';

export type Gender = 'm' | 'f' | null;
export interface Person {
  id: string;
  name: string;
  gender: Gender;
  birth_date: string | null;
  parent_a: string | null;
  parent_b: string | null;
  partner_id: string | null;
  note: string | null;
  job?: string | null;
  extra?: Extra | null; // פרטים שלא מוצגים בעץ: שם מלא, כתובת, תאריך עברי, שמות ההורים מהתעודה
  sort?: number | null; // סדר ידני בין אחים, משמאל לימין. ריק: לפי תאריך לידה
  birth_approx?: boolean; // ידועה רק שנת הלידה: אין יום הולדת, והגיל בערך
  has_photo: boolean;
  photo_v: number;
  updated_by: string | null;
}
export interface TreeInfo { name: string; is_demo: boolean }

async function rpc<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  const r = await fetch(URL_BASE + fn, {
    method: 'POST',
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    let msg = String(r.status);
    try { msg = (await r.json()).message || msg; } catch { /* גוף לא קריא */ }
    throw new Error(msg);
  }
  return r.json() as Promise<T>;
}

export const DEMO_CODE = 'demo';
const LS_CODE = 'ets.code';
const lsQueue = (code: string) => `ets.queue.${code.slice(0, 8)}`;
const lsCache = (code: string) => `ets.cache.${code.slice(0, 8)}`;
export const lsMe = (code: string) => `ets.me.${code.slice(0, 8)}`;

export const getCode = () => localStorage.getItem(LS_CODE);
export const setCode = (c: string | null) => (c ? localStorage.setItem(LS_CODE, c) : localStorage.removeItem(LS_CODE));

export function readCache(code: string): { tree: TreeInfo; people: Person[] } | null {
  try { return JSON.parse(localStorage.getItem(lsCache(code)) || 'null'); } catch { return null; }
}
function writeCache(code: string, data: { tree: TreeInfo; people: Person[] }) {
  try { localStorage.setItem(lsCache(code), JSON.stringify(data)); } catch { /* מכסה מלאה */ }
}

type Pending = { kind: 'save'; p: Person } | { kind: 'delete'; id: string; restore: boolean };
function readQueue(code: string): Pending[] {
  try { return JSON.parse(localStorage.getItem(lsQueue(code)) || '[]'); } catch { return []; }
}
function writeQueue(code: string, q: Pending[]) { localStorage.setItem(lsQueue(code), JSON.stringify(q)); }

async function send(code: string, op: Pending) {
  if (op.kind === 'save') await rpc('ets_save_person', { p_code: code, p: op.p });
  else await rpc('ets_delete_person', { p_code: code, p_id: op.id, p_restore: op.restore });
}

/** שולח את מה שנשאר בתור. מחזיר כמה פעולות עדיין ממתינות. */
export async function flush(code: string): Promise<number> {
  let q = readQueue(code);
  while (q.length) {
    try { await send(code, q[0]); } catch (e) {
      // שגיאת אימות מהשרת לא תעבור גם בפעם הבאה: מוותרים עליה. שגיאת רשת: מנסים שוב אחר כך.
      if (!(e instanceof Error) || !e.message.startsWith('ets:')) return q.length;
    }
    q = readQueue(code).slice(1);
    writeQueue(code, q);
  }
  return 0;
}

export async function createTree(name: string) {
  return rpc<{ code: string; name: string }>('ets_create_tree', { p_name: name });
}

export async function loadTree(code: string) {
  await flush(code);
  const data = await rpc<{ tree: TreeInfo; people: Person[] }>('ets_load', { p_code: code });
  writeCache(code, data);
  return data;
}

export function queueSave(code: string, p: Person) {
  const q = readQueue(code).filter((o) => !(o.kind === 'save' && o.p.id === p.id));
  q.push({ kind: 'save', p });
  writeQueue(code, q);
  return flush(code);
}
export function queueDelete(code: string, id: string, restore = false) {
  const q = readQueue(code);
  q.push({ kind: 'delete', id, restore });
  writeQueue(code, q);
  return flush(code);
}
export function cachePeople(code: string, tree: TreeInfo, people: Person[]) { writeCache(code, { tree, people }); }

export async function setPhoto(code: string, id: string, data: string) {
  return rpc<{ photo_v: number }>('ets_set_photo', { p_code: code, p_id: id, p_data: data });
}
export async function getPhotos(code: string, ids: string[]) {
  return rpc<{ id: string; data: string }[]>('ets_get_photos', { p_code: code, p_ids: ids });
}

export const newId = () => crypto.randomUUID();
export function blank(partial: Partial<Person> & { name: string }): Person {
  return {
    id: newId(), gender: null, birth_date: null, parent_a: null, parent_b: null, partner_id: null,
    note: null, job: null, has_photo: false, photo_v: 0, updated_by: null, ...partial,
  };
}
