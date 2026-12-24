-- Restrict helper RPC execution to authenticated users.
-- Trigger invocation is unaffected; client RPC callers must be signed in.
REVOKE ALL ON FUNCTION public.guardian_block_restricted_chat_send() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guardian_block_restricted_chat_send() TO authenticated;

REVOKE ALL ON FUNCTION public.is_chat_eligible() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_chat_eligible() TO authenticated;

REVOKE ALL ON FUNCTION public.is_connection_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_connection_member(uuid) TO authenticated;
