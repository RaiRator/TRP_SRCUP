// Supabase Edge Function: 방이 만들어지면 디스코드 채널에 알림(웹훅)을 보냅니다.
// Secrets: DISCORD_WEBHOOK_URL (필수), SITE_URL (선택, 기본 https://rairator.github.io/TRP_SRCUP/duel/), DISCORD_NOTIFY_ROLE_ID (선택, 멘션할 역할 ID)
// 방 생성 알림 + 이후 인원 갱신/삭제 동기화({sync:true}). 테이블 discord_msgs 필요(patch39).
// Deploy with "Verify JWT" ON (로그인한 사용자만 호출 가능).
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const MODE: Record<string, string> = { random: '랜덤 선곡', free: '일반 모드', queue: '대기열 모드', pick: '자선곡 듀얼' };

const SITE = () => (Deno.env.get('SITE_URL') || 'https://rairator.github.io/TRP_SRCUP/duel/').replace(/\/?$/, '/');

function embed(d: any) {
  const url = `${SITE()}?room=${d.id}`;
  const full = d.n >= d.slots, playing = d.status !== 'waiting';
  const state = playing ? '🎮 진행 중' : full ? '🈵 가득 참' : '🟢 대기 중';
  return {
    title: `🥁 ${playing ? '진행 중인 방' : '열린 방'} — ${d.name}`,
    url,
    description: `[▶ ${playing || full ? '관전으로 입장하기' : '바로 입장하기'}](${url})${d.locked ? '\n🔒 비밀번호가 필요한 방이에요.' : ''}`,
    color: playing ? 0x3b6dff : full ? 0x888888 : 0xe8554e,
    fields: [
      { name: '방장', value: String(d.host || '?'), inline: true },
      { name: '모드', value: MODE[d.mode] || d.mode, inline: true },
      { name: '인원', value: `${d.n} / ${d.slots}명${d.spec ? ` (관전 ${d.spec})` : ''}`, inline: true },
      { name: '상태', value: state, inline: true },
    ],
  };
}

// 저장된 모든 메시지를 현재 DB 상태와 맞춥니다(바뀐 것만 수정, 사라진 방은 삭제).
async function reconcile(hook: string) {
  const adm = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: msgs } = await adm.from('discord_msgs').select('*');
  let upd = 0, del = 0; const errs: string[] = [];
  for (const m of msgs || []) {
    const { data: r, error: re } = await adm.from('rooms').select('id,name,mode,locked,status,closed,config,host_id').eq('id', m.room_id).maybeSingle();
    if (re) { console.error('room lookup failed', re); errs.push('room: ' + re.message); continue; } // 조회 실패는 "방 없음"이 아니므로 아무것도 하지 않음
    const gone = !r || r.closed === true || r.status === 'done' || r.status === 'void';
    if (gone) {
      const x = await fetch(`${hook}/messages/${m.msg_id}`, { method: 'DELETE' });
      if (x.ok || x.status === 404) { await adm.from('discord_msgs').delete().eq('room_id', m.room_id); del++; }
      continue;
    }
    const { data: pl, error: pe } = await adm.from('room_players').select('profile_id,status').eq('room_id', r.id).in('status', ['joined', 'ready', 'spectator']);
    if (pe) { console.error('players lookup failed', pe); errs.push('players: ' + pe.message); continue; }
    const n = (pl || []).filter((p: any) => p.status !== 'spectator').length, spec = (pl || []).length - n;
    const { data: h } = await adm.from('profiles').select('display_name').eq('id', r.host_id).maybeSingle();
    const slots = 16 - (r.config?.closed?.length || 0);
    const d = { id: r.id, name: r.name || `${h?.display_name || '?'} 님의 방`, mode: r.mode, locked: r.locked, status: r.status, host: h?.display_name, n, spec, slots };
    const sig = `${n}|${spec}|${slots}|${r.status}|${d.host}|${d.name}`;
    if (sig === m.sig) continue;
    const x = await fetch(`${hook}/messages/${m.msg_id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ embeds: [embed(d)] }) });
    if (x.ok) { await adm.from('discord_msgs').update({ sig }).eq('room_id', m.room_id); upd++; }
    else if (x.status === 404) await adm.from('discord_msgs').delete().eq('room_id', m.room_id);
  }
  return { upd, del, errs };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const hook = Deno.env.get('DISCORD_WEBHOOK_URL');
  if (!hook) return json({ error: 'webhook not configured' }, 500);
  const body = await req.json().catch(() => ({}));
  if (body.sync) { try { return json({ ok: true, ...(await reconcile(hook)) }); } catch (e) { return json({ error: String(e) }, 500); } }

  const auth = req.headers.get('authorization') || '';
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const room = body.room;
  if (!room) return json({ error: 'missing room' }, 400);
  const { data, error } = await sb.rpc('notify_claim', { p_room: room });
  if (error) return json({ error: error.message }, 409);

  const role = Deno.env.get('DISCORD_NOTIFY_ROLE_ID');
  const name = data.name || `${data.host} 님의 방`;
  const payload = {
    content: role ? `<@&${role}>` : undefined,
    allowed_mentions: role ? { roles: [role] } : { parse: [] },
    embeds: [embed({ id: data.id, name, mode: data.mode, locked: data.locked, status: 'waiting', host: data.host, n: 1, spec: 0, slots: data.slots })],
  };
  const r = await fetch(hook + (hook.includes('?') ? '&' : '?') + 'wait=true', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  if (!r.ok) return json({ error: 'discord rejected' }, 502);
  try {
    const msg = await r.json();
    const adm = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const up = await adm.from('discord_msgs').upsert({ room_id: data.id, msg_id: msg.id, sig: `1|0|${data.slots}|waiting|${data.host}|${name}` });
    if (up.error) { console.error('discord_msgs upsert failed', up.error); return json({ ok: true, saved: false, warn: 'msg id not saved: ' + up.error.message }); }
  } catch (e) { console.error('discord msg id save failed', e); return json({ ok: true, saved: false, warn: 'msg id not saved: ' + String(e) }); }
  return json({ ok: true });
});
