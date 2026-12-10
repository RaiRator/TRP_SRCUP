// 구글 시트(웹에 게시한 CSV)의 곡 정보를 songs 테이블에 반영합니다. 추가·수정만 하고 삭제는 하지 않습니다.
// 비밀값: SONGS_CSV_URL(시트 CSV 주소), CRON_SECRET. 하루 한 번 pg_cron이 호출합니다.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

function parseCsv(t: string): string[][] {
  const rows: string[][] = []; let r: string[] = [], c = '', q = false;
  t = t.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { r.push(c); c = ''; }
    else if (ch === '\n') { r.push(c); rows.push(r); r = []; c = ''; }
    else if (ch !== '\r') c += ch;
  }
  if (c || r.length) { r.push(c); rows.push(r); }
  return rows;
}
const CATS: [string, string[]][] = [['남코오리지널', ['남코 오리지널', '남코오리지널']], ['게임뮤직', ['게임 뮤직', '게임뮤직']], ['보컬로이드', ['보컬로이드']], ['버라이어티', ['버라이어티']], ['동요', ['동요/키즈', '동요', '키즈']], ['애니메이션', ['애니메이션']], ['클래식', ['클래식']], ['팝', ['J-POP/POPS', 'J-POP', 'POPS', '팝']]];
const catsOf = (raw: string) => { const t = raw.split('/').map((x) => x.trim()); return CATS.filter(([, ls]) => t.some((x) => ls.includes(x))).map(([k]) => k); };
const num = (v: string) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : null; };

Deno.serve(async (req) => {
  if (req.headers.get('x-cron-secret') !== Deno.env.get('CRON_SECRET')) return new Response('forbidden', { status: 403 });
  const res = await fetch(Deno.env.get('SONGS_CSV_URL')!);
  if (!res.ok) return new Response('csv fetch failed: ' + res.status, { status: 502 });
  const rows = parseCsv(await res.text()), head = rows[0] || [];
  const col = (name: string) => head.findIndex((h) => h.trim() === name);
  const iNo = col('songNo'), iJp = col('일본어제목'), iKo = col('한국어명칭(비공식)'), iCat = col('카테고리'), iOni = col('오니난이도'), iUra = col('우라난이도');
  // 서열등급: 머리글 이름이 있으면 그걸, 없으면 시트의 J·K 열(10·11번째)
  const rk = (name: string, fallback: number) => { const i = col(name); return i >= 0 ? i : fallback; };
  const iOniRk = rk('오니서열등급', 9), iUraRk = rk('우라서열등급', 10);
  // 영어 곡명(L열)·수록 타이틀(M열): 머리글에 '영어'/'수록'이 있으면 그걸, 없으면 L(12번째)·M(13번째) 열
  const find = (re: RegExp, fb: number) => { const i = head.findIndex((h) => re.test(h.trim())); return i >= 0 ? i : fb; };
  const iEn = find(/영어|english/i, 11), iPf = find(/수록/, 12);
  const platsOf = (raw: string) => ['NAC', 'DF', 'NS2'].filter((k) => raw.toUpperCase().includes(k));
  if ([iNo, iJp, iCat, iOni].some((i) => i < 0)) return new Response('unexpected header: ' + head.join('|'), { status: 422 });
  const out = [];
  for (const r of rows.slice(1)) {
    const no = num(r[iNo] ?? ''); if (no === null || !(r[iJp] ?? '').trim()) continue;
    out.push({ song_no: no, title: r[iJp].trim(), title_ko: (r[iKo] ?? '').trim() || null, title_en: (r[iEn] ?? '').trim() || null, platforms: platsOf(r[iPf] ?? ''), category: (r[iCat] ?? '').trim() || null, oni: num(r[iOni] ?? ''), ura: iUra >= 0 ? num(r[iUra] ?? '') : null,
      oni_rank: (r[iOniRk] ?? '').trim() || null, ura_rank: (r[iUraRk] ?? '').trim() || null, cats: catsOf(r[iCat] ?? '') });
  }
  if (out.length < 100) return new Response('too few rows, aborting: ' + out.length, { status: 422 });
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  for (let i = 0; i < out.length; i += 500) {
    const { error } = await sb.from('songs').upsert(out.slice(i, i + 500), { onConflict: 'song_no' });
    if (error) return new Response(error.message, { status: 500 });
  }
  return Response.json({ synced: out.length });
});
