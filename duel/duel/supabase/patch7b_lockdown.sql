-- Run ONLY after the verify-guild edge function is deployed and config.js has USE_VERIFY_FUNCTION: true.
-- Stops browsers from registering themselves with a self-reported "I am in the guild" flag.
revoke execute on function ensure_profile(text,text,boolean) from public, anon, authenticated;
