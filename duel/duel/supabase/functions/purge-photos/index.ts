// Deletes result photos older than 30 days that no admin reviewed. Called daily by pg_cron with a shared secret header.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

Deno.serve(async (req) => {
  if (req.headers.get('x-cron-secret') !== Deno.env.get('CRON_SECRET')) return new Response('forbidden', { status: 403 });
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data, error } = await sb.rpc('purgeable_photos');
  if (error) return new Response(error.message, { status: 500 });
  if (!data || !data.length) return Response.json({ purged: 0 });
  const rm = await sb.storage.from('results').remove(data.map((r: { photo_path: string }) => r.photo_path));
  if (rm.error) return new Response(rm.error.message, { status: 500 });
  const gone = new Set((rm.data || []).map((o: { name: string }) => o.name));
  const ids = data.filter((r: { photo_path: string }) => gone.has(r.photo_path)).map((r: { id: string }) => r.id);
  if (ids.length) { const m = await sb.rpc('mark_purged', { p_ids: ids }); if (m.error) return new Response(m.error.message, { status: 500 }); }
  return Response.json({ purged: ids.length });
});
