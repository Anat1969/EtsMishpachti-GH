// תמונות: מוקטנות במכשיר לפני העלאה, נשמרות במסד מאחורי קוד העץ, ונשמרות במטמון של המכשיר לפי גרסה.
import { useEffect, useState } from 'react';
import { getPhotos, type Person } from './api';

const mem = new Map<string, string>(); // מפתח: id@גרסה
const listeners = new Set<() => void>();
const key = (p: Pick<Person, 'id' | 'photo_v'>) => `${p.id}@${p.photo_v}`;

function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open('ets-photos', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('p');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet(k: string): Promise<string | undefined> {
  try {
    const db = await idb();
    return await new Promise((res) => {
      const q = db.transaction('p').objectStore('p').get(k);
      q.onsuccess = () => res(q.result as string | undefined);
      q.onerror = () => res(undefined);
    });
  } catch { return undefined; }
}
async function idbPut(k: string, v: string) {
  try { (await idb()).transaction('p', 'readwrite').objectStore('p').put(v, k); } catch { /* בלי מטמון קבוע */ }
}

export function rememberPhoto(p: Pick<Person, 'id' | 'photo_v'>, data: string) {
  mem.set(key(p), data);
  idbPut(key(p), data);
  listeners.forEach((f) => f());
}

let loading = false;
/** מביא את התמונות שחסרות, בקבוצות, בבקשה אחת לקבוצה. */
export async function ensurePhotos(code: string, people: Person[]) {
  if (loading) return;
  loading = true;
  try {
    const missing: Person[] = [];
    for (const p of people) {
      if (!p.has_photo || mem.has(key(p))) continue;
      const hit = await idbGet(key(p));
      if (hit) mem.set(key(p), hit); else missing.push(p);
    }
    listeners.forEach((f) => f());
    for (let i = 0; i < missing.length; i += 40) {
      const part = missing.slice(i, i + 40);
      const rows = await getPhotos(code, part.map((p) => p.id));
      for (const r of rows) {
        const p = part.find((x) => x.id === r.id);
        if (p) { mem.set(key(p), r.data); idbPut(key(p), r.data); }
      }
      listeners.forEach((f) => f());
    }
  } catch { /* בלי רשת: ראשי התיבות נשארים */ } finally { loading = false; }
}

export function usePhotoTick() {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set((n) => n + 1);
    listeners.add(f);
    return () => { listeners.delete(f); };
  }, []);
}
export const photoOf = (p: Person) => (p.has_photo ? mem.get(key(p)) : undefined);

/** חותך לריבוע ומקטין ל-320 פיקסלים. תמונה של 5MB הופכת לכ-25KB. */
export async function shrink(file: File, size = 320): Promise<string> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const side = Math.min(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  c.getContext('2d')!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 3, side, side, 0, 0, size, size);
  return c.toDataURL('image/jpeg', 0.82);
}
