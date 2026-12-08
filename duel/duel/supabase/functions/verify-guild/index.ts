// Supabase Edge Function: verifies Discord guild membership on the server, then registers the profile.
// Secrets needed: DISCORD_GUILD_ID. (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.)
// Deploy with "Verify JWT" ON (default): the caller must be a logged-in user.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const jwt = (req.headers.get('authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await admin.auth.getUser(jwt);
  if (!user) return json({ error: 'unauthorized' }, 401);

  const { provider_token } = await req.json().catch(() => ({}));
  if (!provider_token) return json({ error: 'missing discord token' }, 400);
  const auth = { headers: { Authorization: `Bearer ${provider_token}` } };
  const [meRes, gRes] = await Promise.all([
    fetch('https://discord.com/api/users/@me', auth),
    fetch('https://discord.com/api/users/@me/guilds', auth),
  ]);
  if (!meRes.ok || !gRes.ok) return json({ error: 'discord check failed' }, 401);
  const me = await meRes.json();
  const guilds = await gRes.json();

  const linked = user.user_metadata?.provider_id ?? user.user_metadata?.sub;
  if (linked && String(linked) !== String(me.id)) return json({ error: 'token does not match user' }, 403);
  if (!guilds.some((g: { id: string }) => g.id === Deno.env.get('DISCORD_GUILD_ID'))) {
    return json({ error: 'not a guild member' }, 403);
  }
  // SR컵 서버에서 쓰는 별명(서버 닉네임)을 우선 사용. 별명이 없으면 디스코드 표시 이름. (guilds.members.read 권한이 없으면 건너뜀)
  let nick: string | null = null;
  try {
    const mr = await fetch(`https://discord.com/api/users/@me/guilds/${Deno.env.get('DISCORD_GUILD_ID')}/member`, auth);
    if (mr.ok) { const gm = await mr.json(); nick = gm.nick || null; }
  } catch (_) { /* 별명을 못 가져오면 기본 이름 사용 */ }
  const { data, error } = await admin.rpc('register_profile', {
    p_uid: user.id, p_discord_id: String(me.id), p_name: nick || me.global_name || me.username || 'user',
  });
  if (error) return json({ error: error.message }, 500);
  return json({ profile: data });
});
