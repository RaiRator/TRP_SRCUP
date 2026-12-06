// Supabase Edge Function: deletes result photos 24h after upload (unless an open report exists).
// Set secret PURGE_TOKEN, deploy with "Verify JWT" off, and call hourly with: Authorization: Bearer <PURGE_TOKEN>
import { createClient } from 'npm:@supabase/supabase-js@2';

Deno.serve(async (req) => {
  if (req.headers.get('authorization') !== `Bearer ${Deno.env.get('PURGE_TOKEN')}`) {
    return new Response('unauthorized', { status: 401 });
  }
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data, error } = await sb.rpc('purgeable_photos');
  if (error) return new Response(error.message, { status: 500 });
  const rows = (data ?? []) as { id: string; photo_path: string }[];
  if (!rows.length) return Response.json({ purged: 0 });
  const rm = await sb.storage.from('results').remove(rows.map((r) => r.photo_path));
  if (rm.error) return new Response(rm.error.message, { status: 500 });
  const mk = await sb.rpc('mark_purged', { p_ids: rows.map((r) => r.id) });
  if (mk.error) return new Response(mk.error.message, { status: 500 });
  return Response.json({ purged: rows.length });
});
