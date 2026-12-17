// בדיקת קצה לקצה מול vite preview, עם שרת מדומה במקום Supabase.
// הרצה: npm run build && npm run preview & node tests/e2e.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.env.BASE || 'http://localhost:4173';
const SHOTS = path.join(__dirname, 'shots');
const demo = JSON.parse(fs.readFileSync(path.join(__dirname, 'demo.json'), 'utf8'));
const NETA = demo.people.find((p) => p.name === 'נטע').id;
const NOA = demo.people.find((p) => p.name === 'נועה').id;
const stub = (name) => { const f = path.join(__dirname, 'stubs', name); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; };

let fail = 0;
const ok = (cond, what) => { console.log((cond ? 'עבר  ' : 'נכשל ') + what); if (!cond) fail++; };

// שרת מדומה: עץ אחד בזיכרון, משותף לכל ה"מכשירים" בבדיקה
function cloud() {
  const trees = { demo: { tree: demo.tree, people: JSON.parse(JSON.stringify(demo.people)) } };
  const photos = {};
  const calls = [];
  const handle = (fn, b) => {
    calls.push(fn);
    if (fn === 'ets_create_tree') { trees.fam = { tree: { name: b.p_name, is_demo: false }, people: [] }; return { code: 'fam12345', name: b.p_name }; }
    const t = trees[b.p_code === 'fam12345' ? 'fam' : b.p_code];
    if (!t) return { error: 'ets: tree not found' };
    if (fn === 'ets_load') return t;
    if (fn === 'ets_save_person') {
      const i = t.people.findIndex((p) => p.id === b.p.id);
      if (i >= 0) t.people[i] = b.p; else t.people.push(b.p);
      if (b.p.partner_id) { const q = t.people.find((p) => p.id === b.p.partner_id); if (q) q.partner_id = b.p.id; }
      return b.p;
    }
    if (fn === 'ets_delete_person') { if (!b.p_restore) t.people = t.people.filter((p) => p.id !== b.p_id); return { ok: true }; }
    if (fn === 'ets_set_photo') { photos[b.p_id] = b.p_data; const p = t.people.find((x) => x.id === b.p_id); p.has_photo = true; p.photo_v = Date.now(); return { photo_v: p.photo_v }; }
    if (fn === 'ets_get_photos') return b.p_ids.filter((id) => photos[id]).map((id) => ({ id, data: photos[id] }));
    return { error: 'unknown' };
  };
  return { handle, calls, trees };
}

async function device(browser, srv, viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, locale: 'he-IL', deviceScaleFactor: 1, ...opts });
  await ctx.route('**/rest/v1/rpc/*', async (route) => {
    const fn = route.request().url().split('/').pop();
    const out = srv.handle(fn, route.request().postDataJSON());
    if (out && out.error) return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: out.error }) });
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
  });
  await ctx.route('https://appofapp-gh.vercel.app/*', (route) => {
    const name = route.request().url().split('/').pop();
    route.fulfill({ status: 200, contentType: 'application/javascript', body: stub(name) });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { ctx, page, errors };
}
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const overflowing = (page) => page.evaluate(() => [...document.querySelectorAll('.card-name, .strip-title, .panel-rel, .opt, h1')].filter((e) => e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).textOverflow !== 'ellipsis').length);

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  const srv = cloud();

  // 1. כריכה ופתיחה
  const A = await device(browser, srv, { width: 1440, height: 900 });
  await A.page.goto(BASE + '/#/');
  await A.page.waitForTimeout(5000);
  await A.page.screenshot({ path: path.join(SHOTS, 'cover-1440.png') });
  ok(await A.page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1), 'הכריכה במסך אחד, בלי גלילה');
  await A.page.goto(BASE + '/#/open');
  await A.page.waitForSelector('.open-lead h1');
  await A.page.screenshot({ path: path.join(SHOTS, 'open-1440.png') });

  // 2. עץ לדוגמה: קריאה בלבד, קרבה וקו
  await A.page.getByRole('button', { name: 'עץ לדוגמה' }).click();
  await A.page.waitForSelector('.card');
  ok((await A.page.locator('.card').count()) === 24, 'העץ לדוגמה מציג 24 אנשים');
  await A.page.locator('select.who-me').selectOption(NETA);
  await A.page.waitForTimeout(600);
  ok((await A.page.locator('.strip-title').innerText()).startsWith('5'), 'הכותרת מחושבת: 5 ילדים של בני דודים');
  ok((await A.page.locator(`.card[data-id="${NOA}"] .card-rel`).innerText()) === 'בת של בן דוד', 'נועה היא "בת של בן דוד"');
  await A.page.getByRole('button', { name: 'כל העץ' }).click();
  await A.page.waitForTimeout(600);
  await A.page.locator(`.card[data-id="${NOA}"]`).click();
  await A.page.waitForSelector('.panel');
  await A.page.waitForTimeout(700);
  ok((await A.page.locator('.lines .hot').count()) >= 4, 'הקו ביני לבין נועה מסומן');
  ok((await A.page.locator('.chain li').count()) === 6, 'שרשרת הקשר: אני, אמא, סבא או סבתא, דודה, בן דוד, נועה');
  ok((await A.page.locator('.panel .chip:not([disabled])').count()) === 0 && (await A.page.locator('.adds').count()) === 0, 'בעץ לדוגמה אין עריכה');
  await A.page.screenshot({ path: path.join(SHOTS, 'tree-1440.png') });
  ok(await overflowing(A.page) === 0, 'אין טקסט שבורח ממסגרת בעץ');
  // דורות: למעלה ולמטה
  await A.page.locator('.panel-x').click();
  await A.page.getByRole('button', { name: 'דור אחד למעלה' }).click();
  await A.page.waitForTimeout(600);
  const g1 = await A.page.locator('.rail-gen[aria-current]').innerText();
  await A.page.getByRole('button', { name: 'דור אחד למטה' }).click();
  await A.page.waitForTimeout(600);
  const g2 = await A.page.locator('.rail-gen[aria-current]').innerText();
  ok(g1 !== g2, `עולים ויורדים בדורות (${g1.split('\n')[0]} ואז ${g2.split('\n')[0]})`);
  // גלגלת: הגדלה
  const before = await A.page.locator('.stage').evaluate((e) => e.style.transform);
  await A.page.mouse.move(600, 500); await A.page.mouse.wheel(0, -400);
  await A.page.mouse.down(); await A.page.mouse.move(700, 560, { steps: 4 }); await A.page.mouse.up();
  ok(before !== await A.page.locator('.stage').evaluate((e) => e.style.transform), 'גלגלת מגדילה וגרירה מזיזה');
  ok((await A.page.locator('aside.panel').count()) === 0, 'גרירה לא פותחת כרטיס בטעות');

  // 3. עץ חדש: מספרים סיפור, העץ נבנה, משלימים פרטים, ומכשיר שני רואה
  const STORY = 'ענת נשואה לנתן עם 3 ילדים יוהד עילאי ולוטם, גרים בהר אדר, יוהד 1.7.2007, עילאי26.10.2008 לוטם 9.7.2011, ענת בת של יהודית ועובדיה דוד, ענת אחות של אבישג ויפעת';
  await A.page.goto(BASE + '/#/open');
  await A.page.evaluate(() => { localStorage.clear(); });
  await A.page.reload();
  ok((await A.page.locator('.guide').innerText()).includes('פתיחת עץ'), 'המדריך מוביל: קודם פותחים עץ');
  await A.page.getByLabel('שם העץ').fill('משפחת בדיקה');
  await A.page.getByRole('button', { name: 'פתיחת עץ' }).click();
  await A.page.waitForSelector('.story');
  await A.page.screenshot({ path: path.join(SHOTS, 'empty-1440.png') });
  ok((await A.page.locator('.guide').innerText()).includes('סיפור'), 'המדריך מוביל: עכשיו מספרים את הסיפור');
  await A.page.getByLabel('סיפור המשפחה').last().fill(STORY);
  await A.page.waitForFunction(() => document.querySelectorAll('.card').length >= 4);
  await A.page.screenshot({ path: path.join(SHOTS, 'story-building-1440.png') });
  ok((await A.page.locator('.card').count()) < 9, 'העץ נבנה בהדרגה מול העיניים');
  await A.page.waitForFunction(() => document.querySelectorAll('.card[data-draft]').length === 9);
  await A.page.waitForTimeout(600);
  await A.page.screenshot({ path: path.join(SHOTS, 'story-1440.png') });
  ok((await A.page.locator('.story-got li:not(:has-text("לאישור"))').count()) === 8 && (await A.page.locator('.story .err').count()) === 0, 'הסיפור הובן במלואו: 8 עובדות, בלי שאלות פתוחות');
  ok(srv.trees.fam.people.length === 0, 'לפני "הוספה לעץ" שום דבר לא נשמר');
  await A.page.locator('.story-go').click();
  await A.page.waitForFunction(() => document.querySelector('.bar-status')?.textContent === 'נשמר');
  const fam = () => srv.trees.fam.people;
  const by = (n) => fam().find((p) => p.name === n);
  ok(fam().length === 9, 'נשמרו בענן 9 אנשים מהסיפור');
  ok(by('יוהד').birth_date === '2007-07-01' && by('עילאי').birth_date === '2008-10-26' && by('לוטם').birth_date === '2011-07-09', 'שלושת תאריכי הלידה נקלטו');
  ok(by('לוטם').parent_a === by('ענת').id && by('לוטם').parent_b === by('נתן').id && by('ענת').partner_id === by('נתן').id, 'ענת ונתן בני זוג, ולוטם הילדה שלהם');
  ok(by('אבישג').parent_a === by('יהודית').id && by('ענת').parent_b === by('עובדיה דוד').id && !!by('עובדיה דוד'), 'ההורים והאחיות חוברו, כולל שם בן שתי מילים');
  ok((by('ענת').note || '').includes('הר אדר'), 'מקום המגורים נשמר');
  // השלמת פרטים: המדריך עובר אדם אחרי אדם
  await A.page.waitForSelector('.fill-next');
  ok((await A.page.locator('.panel-name').inputValue()) === 'ענת' && (await A.page.locator('.fill-next').innerText()).includes('תאריך לידה'), 'השלמות: מתחילים מענת, וכתוב מה חסר לה');
  await A.page.screenshot({ path: path.join(SHOTS, 'fill-1440.png') });
  const png = Buffer.from((await A.page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 500; const x = c.getContext('2d'); x.fillStyle = '#c9b8a4'; x.fillRect(0, 0, 400, 500); x.fillStyle = '#6b4f3a'; x.beginPath(); x.arc(200, 210, 110, 0, 7); x.fill(); return c.toDataURL('image/png'); })).split(',')[1], 'base64');
  await A.page.locator('.panel-head input[type=file]').setInputFiles({ name: 'face.png', mimeType: 'image/png', buffer: png });
  await A.page.waitForSelector('.panel-photo img');
  ok(srv.calls.includes('ets_set_photo'), 'התמונה הוקטנה ונשלחה לענן');
  await A.page.locator('.fill-next .lead').click();
  await A.page.waitForFunction(() => document.querySelector('.panel-name')?.value === 'נתן');
  ok(true, '"הבא" עובר לאדם הבא שחסרים לו פרטים');
  ok(await A.page.locator('.tell-one').isVisible(), 'בכרטיס של כל אדם יש כפתור בורדו: ספרו על');
  ok((await A.page.locator('.bar-brand').innerText()).trim() === 'עץ משפחתי' && (await A.page.locator('.strip-tree').innerText()).includes('משפחת'), 'בסרגל שם האפליקציה, ושם העץ בשורת הכותרת');
  await A.page.getByRole('button', { name: 'כל העץ' }).click(); await A.page.waitForTimeout(600);
  await A.page.locator(`.card[data-id="${by('יוהד').id}"]`).click();
  await A.page.waitForFunction(() => document.querySelector('.panel-name')?.value === 'יוהד');
  // "יוהד" נקבע כזכר לפי השם הפרטי (הצעה, ללא אישור נוסף), ולכן הקשר מוצג "בן" ולא "בן/בת"
  ok((await A.page.locator('.panel-rel').innerText()).includes('בן'), 'לפי השם הקשר מוצג "בן"');
  ok(/^בן \d+$/.test(await A.page.locator('.panel-age').innerText()), 'הגיל מחושב מתאריך הלידה: ' + await A.page.locator('.panel-age').innerText());
  // הוספה מהירה ליד אדם, ומחיקה עם אישור וביטול
  await A.page.getByRole('button', { name: 'כל העץ' }).click(); await A.page.waitForTimeout(600);
  await A.page.locator(`.card[data-id="${by('אבישג').id}"]`).click();
  await A.page.waitForFunction(() => document.querySelector('.panel-name')?.value === 'אבישג');
  await A.page.getByRole('button', { name: 'ילדים', exact: true }).click();
  await A.page.locator('.add-form input').fill('רון 2015, מיה');
  await A.page.locator('.add-form button[type=submit]').click();
  await A.page.waitForFunction(() => document.querySelectorAll('.card').length === 11);
  ok(true, 'הוספה מהירה: שני ילדים בשורה אחת');
  await A.page.locator(`.card[data-id="${by('יפעת').id}"]`).click();
  await A.page.waitForFunction(() => document.querySelector('.panel-name')?.value === 'יפעת');
  A.page.once('dialog', (d) => d.accept());
  await A.page.getByRole('button', { name: 'מחיקה' }).click();
  await A.page.waitForFunction(() => document.querySelectorAll('.card').length === 10);
  await A.page.locator('.toast button').click();
  await A.page.waitForFunction(() => document.querySelectorAll('.card').length === 11);
  ok(true, 'מחיקה מבקשת אישור, ואפשר לבטל אותה');
  await A.page.waitForFunction(() => document.querySelector('.bar-status')?.textContent === 'נשמר');

  // מכשיר שני ונקי, נייד, נכנס מקישור ההזמנה
  const B = await device(browser, srv, { width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  await B.page.goto(BASE + '/#/join/fam12345');
  await B.page.waitForSelector('.card');
  ok((await B.page.locator('.card').count()) === 11, 'מכשיר שני רואה את מה שנשמר במכשיר הראשון');
  ok(!(await B.page.url()).includes('fam12345'), 'קוד העץ נמחק משורת הכתובת');
  await B.page.waitForSelector('.card-photo img');
  ok(true, 'התמונה מגיעה גם למכשיר השני');
  ok(await noSideScroll(B.page), 'נייד: בלי גלילה אופקית בעץ');
  ok(await B.page.locator('.tell').isVisible(), 'נייד: כפתור הסיפור הגדול מוצג בעץ');
  await B.page.screenshot({ path: path.join(SHOTS, 'tell-390.png') });
  await B.page.setViewportSize({ width: 1440, height: 900 }); await B.page.waitForTimeout(500);
  await B.page.getByRole('button', { name: 'כל העץ' }).click(); await B.page.waitForTimeout(600);
  await B.page.screenshot({ path: path.join(SHOTS, 'tell-1440.png') });
  const c0 = B.page.locator('.card-slot').first();
  ok((await c0.locator('.card-photo, .card-name, .card-age, .card-job').count()) === 4, 'לכל אדם ארבע מסגרות: תמונה, שם, יום הולדת וגיל, עיסוק');
  await B.page.locator('.card-slot', { has: B.page.locator('.card-name', { hasText: /^נתן$/ }) }).locator('.card-tell').click();
  await B.page.waitForFunction(() => document.querySelector('.story h2')?.textContent === 'הסיפור של נתן');
  await B.page.locator('textarea.story-text').fill('מקצוע מהנדס, בן של משה ורחל, סבא של גיל מצד יוהד');
  await B.page.waitForFunction(() => document.querySelectorAll('.card[data-draft]').length === 3);
  const got = await B.page.locator('.story-got').innerText();
  ok(got.includes('נתן: מקצוע, מהנדס') && got.includes('ההורים של נתן: משה ורחל') && got.includes('נתן: סבא של גיל, דרך יוהד'), 'סיפור על אדם אחד: עיסוק, הורים מעליו ונכד שני דורות מתחתיו');
  await B.page.waitForTimeout(900);
  await B.page.screenshot({ path: path.join(SHOTS, 'tell-one-1440.png') });
  await B.page.locator('.story .panel-x').click();
  // עריכה בתוך העץ: לוחצים על מסגרת וכותבים
  const slot = (name) => B.page.locator('.card-slot', { has: B.page.locator('.card-name', { hasText: new RegExp('^' + name + '$') }) });
  await B.page.getByRole('button', { name: 'כל העץ' }).click(); await B.page.waitForTimeout(600);
  await B.page.getByRole('button', { name: 'עריכה', exact: true }).click();
  await slot('נתן').locator('.card-job').click();
  await B.page.locator('input.card-job').fill('מהנדס תוכנה'); await B.page.keyboard.press('Enter');
  await B.page.waitForFunction(() => [...document.querySelectorAll('span.card-job')].some((x) => x.textContent === 'מהנדס תוכנה'));
  ok(true, 'עריכה בעץ: לחיצה על מסגרת העיסוק, הקלדה ו-Enter שומרים');
  await slot('נתן').locator('.card-age').click();
  await B.page.locator('input.card-age').fill('3.5.1968'); await B.page.keyboard.press('Enter');
  await B.page.waitForFunction(() => [...document.querySelectorAll('span.card-age')].some((x) => x.textContent.includes('3.5.1968')));
  await slot('יפעת').locator('.card-age').click();
  await B.page.locator('input.card-age').fill('50'); await B.page.keyboard.press('Enter');
  const yr = new Date().getFullYear() - 50;
  await B.page.waitForFunction((y) => [...document.querySelectorAll('span.card-age')].some((x) => x.textContent.startsWith(y + ' ') && x.textContent.includes('בערך')), yr);
  ok(!(await B.page.locator('.bdays').innerText().catch(() => '')).includes('יפעת'), 'שנת לידה בלבד לא יוצרת יום הולדת מדומה');
  ok(true, 'עריכה בעץ: תאריך מלא נשמר, ומגיל נגזרת שנת הלידה');
  await slot('יפעת').locator('.card-name').click();
  await B.page.locator('input.card-name').fill('יפעת כהן'); await B.page.keyboard.press('Enter');
  await slot('יפעת כהן').waitFor();
  ok(true, 'עריכה בעץ: שינוי שם');
  const face = Buffer.from((await B.page.evaluate(() => { const c = document.createElement('canvas'); c.width = 300; c.height = 300; const x = c.getContext('2d'); x.fillStyle = '#89a'; x.fillRect(0, 0, 300, 300); return c.toDataURL('image/png'); })).split(',')[1], 'base64');
  const [chooser] = await Promise.all([B.page.waitForEvent('filechooser'), slot('נתן').locator('.card-photo').click()]);
  await chooser.setFiles({ name: 'f.png', mimeType: 'image/png', buffer: face });
  await slot('נתן').locator('.card-photo img').waitFor();
  ok(true, 'עריכה בעץ: לחיצה על מסגרת התמונה פותחת בחירת קובץ או מצלמה');
  const dropOn = async (name, type) => {
    const h = await slot(name).elementHandle();
    await B.page.evaluate(async ([el, b64, type]) => {
      const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const dt = new DataTransfer(); dt.items.add(new File([u], 'd.png', { type: 'image/png' }));
      if (type === 'drop') { el.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt })); el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })); }
      else { el.dispatchEvent(new PointerEvent('pointerover', { bubbles: true })); el.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false })); window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }
    }, [h, face.toString('base64'), type]);
    await slot(name).locator('.card-photo img').waitFor();
  };
  await dropOn('יוהד', 'drop');
  ok(true, 'גרירת קובץ תמונה אל הכרטיס שומרת אותה');
  await B.page.getByRole('button', { name: 'כל העץ' }).click(); await B.page.waitForTimeout(600);
  await slot('עילאי').locator('.card-name').click(); await B.page.keyboard.press('Escape'); await B.page.waitForTimeout(300);
  await dropOn('עילאי', 'paste');
  ok(true, 'הדבקת תמונה כשהעכבר על אדם שומרת אותה');
  // עריכת המבנה בעץ: הוספה, העברה בגרירה, ניתוק ומחיקה
  await B.page.getByRole('button', { name: 'כל העץ' }).click(); await B.page.waitForTimeout(500);
  await slot('נתן').hover();
  await slot('נתן').hover(); await B.page.getByRole('button', { name: 'הוספת ילד או ילדה לנתן' }).hover(); await B.page.waitForTimeout(200);
  await B.page.screenshot({ path: path.join(SHOTS, 'plus-1440.png') });
  // הוספה בעריכה לא משנה את הזום (הקנה מידה נשמר), גם אם המסך זז
  const scaleOf = () => B.page.evaluate(() => (document.querySelector('.stage')?.style.transform.match(/scale\(([\d.]+)\)/) || [])[1]);
  const kBefore = await scaleOf();
  await slot('נתן').hover(); await B.page.getByRole('button', { name: 'הוספת ילד או ילדה לנתן' }).click();
  await B.page.locator('input.card-name').fill('תמר'); await B.page.keyboard.press('Enter');
  await slot('תמר').waitFor(); await B.page.waitForTimeout(400);
  ok((await scaleOf()) === kBefore, 'הוספת ילד בעריכה משאירה את אותו קנה מידה');
  ok(by('תמר') && by('תמר').parent_a === by('נתן').id && by('תמר').parent_b === by('ענת').id, 'ידית "+ ילד" מתחת לכרטיס מוסיפה ילד לשני ההורים, והשם נפתח להקלדה');
  await B.page.getByRole('button', { name: 'כל העץ' }).click(); await B.page.waitForTimeout(600);
  await slot('יפעת כהן').hover();
  await slot('יפעת כהן').hover(); await B.page.getByRole('button', { name: /^הוספת בן או בת זוג/ }).click();
  await B.page.locator('input.card-name').fill('דני'); await B.page.keyboard.press('Enter');
  await slot('דני').waitFor(); await B.page.waitForTimeout(400);
  ok(by('דני').partner_id === by('יפעת כהן').id, 'ידית "+ בן/בת זוג" לצד הכרטיס מוסיפה בן או בת זוג');
  await B.page.getByRole('button', { name: 'כל העץ' }).click(); await B.page.waitForTimeout(600);
  // גרירה אל אזור בכרטיס: למעלה הורה, למטה ילד, ימין בן זוג, שמאל אח
  const AT = { up: [0.5, 0.1], down: [0.5, 0.9], mate: [0.8, 0.5], sib: [0.2, 0.5], left: [0.2, 0.5], right: [0.8, 0.5] };
  const drag = async (from, to, zone) => {
    const a = await slot(from).locator('.card-photo').boundingBox();
    await B.page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await B.page.mouse.down();
    if (to) { const b = await slot(to).boundingBox(); const [fx, fy] = AT[zone]; await B.page.mouse.move(a.x + 20, a.y + 20, { steps: 3 }); await B.page.mouse.move(b.x + b.width * fx, b.y + b.height * fy, { steps: 8 }); }
    else await B.page.mouse.move(a.x + a.width / 2 + 6, a.y - 60, { steps: 6 });
    if (to === 'אבישג' && zone === 'down') await B.page.screenshot({ path: path.join(SHOTS, 'drag-1440.png') });
    await B.page.mouse.up(); await B.page.waitForTimeout(500);
  };
  const fit = async () => { await B.page.getByRole('button', { name: 'כל העץ' }).click(); await B.page.waitForTimeout(600); };
  await drag('תמר', 'אבישג', 'down');
  ok(by('תמר').parent_a === by('אבישג').id, 'גרירה אל תחתית כרטיס מחברת מיד כילד שלו, בלי תפריט');
  await B.page.locator('.toast').getByRole('button', { name: 'ביטול' }).click(); await B.page.waitForTimeout(500);
  ok(by('תמר').parent_a === by('נתן').id, 'ביטול מחזיר את הכרטיס למקום הקודם');
  await fit(); await drag('תמר', 'אבישג', 'down'); await fit();
  await drag('תמר', null);
  await B.page.getByRole('menuitem', { name: 'לנתק מההורים' }).click(); await B.page.waitForTimeout(500);
  ok(!by('תמר').parent_a && !by('תמר').parent_b, 'גרירה לשטח ריק מנתקת מההורים');
  // כרטיס מנותק מתחבר לעץ בכל אחד מהמקומות
  await fit(); await drag('תמר', 'אבישג', 'sib');
  ok(by('תמר').parent_a === by('אבישג').parent_a && !!by('תמר').parent_a, 'גרירה אל צד הכרטיס מחברת כאח או אחות, עם אותם הורים');
  await fit(); await drag('תמר', null);
  await B.page.getByRole('menuitem', { name: 'לנתק מההורים' }).click(); await B.page.waitForTimeout(500);
  await fit(); await drag('תמר', 'אבישג', 'mate');
  ok(by('תמר').partner_id === by('אבישג').id && by('אבישג').partner_id === by('תמר').id, 'גרירה אל הצד השני מחברת כבן או בת זוג');
  await B.page.locator('.toast').getByRole('button', { name: 'ביטול' }).click(); await B.page.waitForTimeout(500);
  ok(!by('תמר').partner_id && !by('אבישג').partner_id, 'ביטול מנתק את בני הזוג');
  await B.page.getByRole('button', { name: 'תצוגה', exact: true }).click();
  await fit(); await drag('תמר', 'יוהד', 'up');
  ok([by('יוהד').parent_a, by('יוהד').parent_b].includes(by('תמר').id) === false, 'למי שיש שני הורים לא מוסיפים הורה שלישי');
  await fit(); await drag('תמר', 'אבישג', 'up');
  ok([by('אבישג').parent_a, by('אבישג').parent_b].includes(by('תמר').id) === false, 'גם במצב תצוגה: שני הורים נשארים שניים');
  await fit(); await drag('תמר', 'נתן', 'down');
  ok(by('תמר').parent_a === by('נתן').id && by('תמר').parent_b === by('ענת').id, 'גרירה פועלת גם במצב תצוגה, והילד מתחבר לשני בני הזוג');
  // בזמן עריכה הזום לא משתנה, גם בגלגלת
  const stageT = () => B.page.evaluate(() => document.querySelector('.stage')?.style.transform ?? '');
  await B.page.getByRole('button', { name: 'עריכה', exact: true }).click(); await B.page.waitForTimeout(200);
  const zBefore = await stageT();
  await B.page.mouse.move(600, 500); await B.page.mouse.wheel(0, -300); await B.page.waitForTimeout(300);
  ok((await stageT()) === zBefore, 'בזמן עריכה גלגלת העכבר לא משנה זום');
  // לחיצה על שם בכרטיס בעריכה מתקרבת אליו ומסמנת אותו כנערך
  await B.page.getByRole('button', { name: 'כל העץ' }).click(); await B.page.waitForTimeout(500);
  await slot('נתן').locator('.card-name').click(); await B.page.waitForTimeout(500);
  const edK = await B.page.evaluate(() => Number((document.querySelector('.stage')?.style.transform.match(/scale\(([\d.]+)\)/) || [])[1]));
  ok(edK >= 1.09 && (await B.page.locator('.card[data-ed]').count()) === 1, 'לחיצה על שם בעריכה מתקרבת לכרטיס ומסמנת אותו');
  await B.page.keyboard.press('Escape'); await B.page.waitForTimeout(200);
  // יוני חסון ומושון חסון: בן הזוג מתחבר, ויוני לא נוצר פעמיים
  if (await B.page.getByRole('button', { name: 'סגירה' }).first().isVisible().catch(() => false)) await B.page.getByRole('button', { name: 'סגירה' }).first().click();
  await B.page.getByRole('button', { name: 'תצוגה', exact: true }).click();
  await B.page.locator('.tell').click();
  await B.page.locator('textarea.story-text').fill('מושון חסון הוא בן הזוג של יוני חסון');
  await B.page.waitForTimeout(1200);
  ok((await B.page.locator('.story-got').innerText()).includes('מושון חסון ויוני חסון בני זוג'), 'ניסוח "הוא בן הזוג של" מחבר בני זוג, בלי לשכפל את יוני');
  await B.page.locator('.story .panel-x').click();
  // סדר ידני בין אחים: גרירה אל צד של אח קובעת מי משמאל ומי מימין
  const xOf = async (n) => (await slot(n).boundingBox()).x;
  await fit(); await drag('תמר', 'יוהד', 'left'); await fit();
  ok((await xOf('תמר')) < (await xOf('יוהד')) && typeof by('תמר').sort === 'number', 'גרירה אל צד שמאל של אח ממקמת את הכרטיס משמאלו, והסדר נשמר');
  await drag('תמר', 'יוהד', 'right'); await fit();
  ok((await xOf('תמר')) > (await xOf('יוהד')) && by('תמר').parent_a === by('נתן').id, 'גרירה אל צד ימין מעבירה לימין, והאחים נשארים אחים');
  await B.page.screenshot({ path: path.join(SHOTS, 'order-1440.png') });
  await B.page.getByRole('button', { name: 'עריכה', exact: true }).click(); await fit();
  B.page.once('dialog', (d) => d.accept());
  await slot('תמר').hover(); await B.page.getByRole('button', { name: 'מחיקה: תמר' }).click(); await B.page.waitForTimeout(500);
  ok(!by('תמר') && (await slot('תמר').count()) === 0, 'מחיקה מתוך העץ, עם אישור');
  await B.page.locator('.toast').getByRole('button', { name: 'ביטול' }).click(); await B.page.waitForTimeout(500);
  ok(!!by('תמר'), 'ביטול מחזיר את מי שנמחק');
  await B.page.getByRole('button', { name: 'כל העץ' }).click(); await B.page.waitForTimeout(600);
  await B.page.screenshot({ path: path.join(SHOTS, 'edit-1440.png') });
  await B.page.getByRole('button', { name: 'תצוגה', exact: true }).click();
  if (await B.page.getByRole('button', { name: 'סגירה' }).first().isVisible().catch(() => false)) await B.page.getByRole('button', { name: 'סגירה' }).first().click();
  // ידיות ההוספה פועלות גם במצב תצוגה: אח בלי הורים בעץ מקבל הורה זמני
  await slot('דני').hover();
  await slot('דני').hover(); ok((await B.page.getByRole('button', { name: /^הוספת בן או בת זוג/ }).count()) === 0, 'למי שיש בן זוג אין ידית "+ בן/בת זוג"');
  await slot('דני').hover(); await B.page.getByRole('button', { name: /^הוספת אח או אחות/ }).click();
  await B.page.locator('input.card-name').waitFor(); await B.page.waitForTimeout(300); // השם נכתב רק כשהשדה כבר פתוח, אחרת נשאר "חדש"
  await B.page.locator('input.card-name').fill('רונן'); await B.page.keyboard.press('Enter');
  await slot('רונן').waitFor(); await B.page.waitForTimeout(400);
  for (let i = 0; i < 60 && !(by('רונן') && by('ההורים של דני')); i++) await B.page.waitForTimeout(100); // השמירה לענן מגיעה אחרי הכרטיס
  ok(by('ההורים של דני') && by('רונן').parent_a === by('ההורים של דני').id && by('דני').parent_a === by('ההורים של דני').id, 'ידית "+ אח/ות" במצב תצוגה: אח נוסף, ומעליו הורה זמני שמחבר');
  await slot('רונן').hover();
  await slot('רונן').hover(); await B.page.getByRole('button', { name: /^הוספת הורה/ }).click();
  await B.page.locator('input.card-name').waitFor(); await B.page.waitForTimeout(300);
  await B.page.locator('input.card-name').fill('אסתר'); await B.page.keyboard.press('Enter');
  await slot('אסתר').waitFor(); await B.page.waitForTimeout(400);
  ok(by('רונן').parent_b === by('אסתר').id && by('דני').parent_b === by('אסתר').id, 'ידית "+ הורה" מעל הכרטיס מוסיפה הורה שני לכל האחים');
  // הניסוח שלא הובן: בקשה חופשית להוסיף אחיות
  await B.page.locator('.tell').click();
  await B.page.locator('textarea.story-text').fill('תוסיף 2 אחיות לענת אבישג ויפעת כהן, ולנתן יש אחות מיכל');
  await B.page.waitForTimeout(1500);
  const free = await B.page.locator('.story-got').innerText();
  ok(free.includes('האחים והאחיות של ענת: אבישג, יפעת כהן') && free.includes('האחים והאחיות של נתן: מיכל'), 'הסיפור מבין בקשה חופשית: "תוסיף 2 אחיות ל..." ו"ל... יש אחות"');
  await B.page.screenshot({ path: path.join(SHOTS, 'free-1440.png') });
  // נין: בלי דרך מי, הסיפור לא מניח שרשרת משפחתית ושואל
  await B.page.locator('textarea.story-text').fill('נועם נין של נתן');
  await B.page.waitForTimeout(1500);
  const great = await B.page.locator('p.err').allInnerTexts();
  ok(great.some((t) => t.includes('נועם') && t.includes('דרך')), 'נין בלי דרך מי: הסיפור שואל "דרך מי" ולא מציב את נועם לבד');
  await B.page.locator('textarea.story-text').fill(''); await B.page.waitForTimeout(800); // בלי טיוטה שנשארת בעץ
  await B.page.locator('.story .panel-x').click();
  // חיפוש בסרגל הראשי מתביית על האדם ופותח את הכרטיס שלו
  const find = B.page.getByRole('searchbox', { name: /^חיפוש בעץ/ });
  await find.fill('נתן');
  await B.page.locator('.find-list').getByRole('button', { name: /^נתן/ }).first().click();
  await B.page.waitForSelector('aside.panel'); await B.page.waitForTimeout(700);
  ok((await B.page.locator('aside.panel').getAttribute('aria-label')) === 'פרטים: נתן', 'חיפוש בסרגל הראשי: בחירה בתוצאה פותחת את הכרטיס ומתמקדת במשפחה');
  await B.page.screenshot({ path: path.join(SHOTS, 'find-1440.png') });
  ok((await B.page.locator('aside.panel').getByLabel('תאריך עברי').inputValue()) === 'ה\' באייר התשכ"ח', 'התאריך העברי מחושב מתאריך הלידה');
  await B.page.locator('aside.panel').getByLabel('כתובת', { exact: true }).fill('הזית 4 הר אדר'); await B.page.keyboard.press('Tab'); await B.page.waitForTimeout(300);
  await B.page.locator('aside.panel').getByRole('button', { name: 'כחול' }).click(); await B.page.waitForTimeout(300);
  ok(by('נתן').extra.addr === 'הזית 4 הר אדר' && by('נתן').extra.color === 'blue', 'פרטים נוספים נשמרים בכרטיס: כתובת וצבע');
  ok((await slot('נתן').locator('.card-hue').count()) === 1 && (await slot('ענת').locator('.card-hue').count()) === 0, 'הצבע שסומן מופיע כפס בתחתית הכרטיס בעץ');
  ok((await B.page.locator('.idiot a').getAttribute('href')) === 'https://idiot-mukaf.vercel.app', 'קישור לשאלון של מוקף אידיוטים');
  // תעודת זהות לדוגמה נקראת במכשיר, מוצגת לאישור, ונשמרת בלי מספר הזהות
  await B.page.locator('.idcard input[type=file]').setInputFiles(path.join(__dirname, 'fixtures', 'id-sample.png'));
  await B.page.waitForSelector('.idcard-got', { timeout: 120000 });
  const idv = (l) => B.page.locator('.idcard-got').getByLabel(l + ' מהתעודה').inputValue();
  console.log('     נקרא מהתעודה:', await idv('שם פרטי'), '|', await idv('שם משפחה'), '|', await idv('תאריך לידה'), '|', await idv('תאריך עברי'), '|', await idv('כתובת'));
  ok((await idv('שם משפחה')) === 'ישראלי' && (await idv('תאריך לידה')) === '1968-05-03' && (await idv('כתובת')).includes('ירושלים'), 'תעודת זהות לדוגמה: שם, תאריך לידה וכתובת נקראים מהתמונה');
  await B.page.locator('aside.panel').evaluate((el) => el.scrollTo(0, el.scrollHeight)); await B.page.screenshot({ path: path.join(SHOTS, 'idcard-1440.png') });
  await B.page.locator('.idcard-got').getByRole('button', { name: 'שמירה בכרטיס' }).click(); await B.page.waitForTimeout(400);
  ok(by('נתן').extra.full.endsWith('ישראלי') && by('נתן').extra.addr.includes('ירושלים') && by('נתן').extra.color === 'blue' && !/\d{8,9}/.test(JSON.stringify(by('נתן').extra)), 'מה שאושר נשמר בפרטים הנוספים, בלי מספר זהות');
  await B.page.locator('aside.panel .panel-x').click();
  await find.fill('ירושלים');
  ok((await B.page.locator('.find-list').getByRole('button', { name: /^נתן/ }).count()) === 1, 'החיפוש מוצא גם לפי כתובת');
  await find.fill(''); await B.page.keyboard.press('Escape');
  await B.page.setViewportSize({ width: 390, height: 844 }); await B.page.waitForTimeout(300);
  await B.page.locator('.tell').tap();
  await B.page.locator('textarea.story-text').fill('אבישג נשואה לדן עם 2 ילדים נועם ושירה, אבישג מקצוע רופאה');
  await B.page.waitForTimeout(2600);
  await B.page.screenshot({ path: path.join(SHOTS, 'story-390.png') });
  ok(await noSideScroll(B.page), 'נייד: בלי גלילה אופקית בסיפור');
  ok((await B.page.locator('.story-got').innerText()).includes('אבישג: מקצוע, רופאה'), 'הסיפור משלים מקצוע לאדם שכבר בעץ');
  ok((await B.page.locator('.card[data-draft]').count()) === 3, 'נייד: הסיפור מוסיף שלושה אנשים בקו מקווקו ליד אבישג הקיימת');
  await B.page.reload(); await B.page.waitForSelector('.card');

  // נייד: העץ לדוגמה, כרטיס ומשחק
  await B.page.evaluate(() => { localStorage.setItem('ets.code', 'demo'); });
  await B.page.goto(BASE + '/#/tree'); await B.page.reload();
  await B.page.waitForSelector('.card');
  await B.page.locator('select.who-me').selectOption(NETA);
  await B.page.waitForTimeout(700);
  await B.page.screenshot({ path: path.join(SHOTS, 'tree-390.png') });
  await B.page.locator(`.card[data-id="${NETA}"]`).tap();
  await B.page.waitForSelector('.panel');
  await B.page.waitForTimeout(400);
  await B.page.screenshot({ path: path.join(SHOTS, 'panel-390.png') });
  ok(await noSideScroll(B.page), 'נייד: בלי גלילה אופקית עם כרטיס פתוח');
  await B.page.goto(BASE + '/#/who');
  await B.page.waitForSelector('.game');
  await B.page.screenshot({ path: path.join(SHOTS, 'who-empty-390.png') });
  await B.page.goto(BASE + '/#/open'); await B.page.waitForSelector('.open-lead h1');
  await B.page.screenshot({ path: path.join(SHOTS, 'open-390.png'), fullPage: true });
  ok(await noSideScroll(B.page), 'נייד: בלי גלילה אופקית בפתיחה');
  await B.page.goto(BASE + '/#/'); await B.page.waitForTimeout(5000);
  await B.page.screenshot({ path: path.join(SHOTS, 'cover-390.png') });

  // 4. משחק "מי זה" במחשב: מוסיפים תמונות לשניים מהילדים
  if (await A.page.getByRole('button', { name: 'סגירה' }).first().isVisible().catch(() => false)) await A.page.getByRole('button', { name: 'סגירה' }).first().click();
  await A.page.getByRole('button', { name: 'כל העץ' }).click(); await A.page.waitForTimeout(600);
  for (const n of ['יוהד', 'לוטם']) {
    await A.page.locator(`.card[data-id="${by(n).id}"]`).click();
    await A.page.waitForFunction((v) => document.querySelector('.panel-name')?.value === v, n);
    await A.page.locator('.panel-head input[type=file]').setInputFiles({ name: 'face.png', mimeType: 'image/png', buffer: png });
    await A.page.waitForSelector('.panel-photo img');
  }
  await A.page.goto(BASE + '/#/who');
  await A.page.waitForSelector('.game-options');
  await A.page.locator('.opt').first().click();
  await A.page.waitForSelector('.game-reveal');
  await A.page.screenshot({ path: path.join(SHOTS, 'who-1440.png') });
  ok((await A.page.locator('.game-score').innerText()).includes('מתוך 1'), 'המשחק סופר תשובות ומגלה את הקשר');

  ok(A.errors.length + B.errors.length === 0, 'אין שגיאות בדפדפן ' + [...A.errors, ...B.errors].join(' | '));
  await browser.close();
  console.log(fail ? `\n${fail} בדיקות נכשלו` : '\nכל הבדיקות עברו');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
