-- Remove the legacy parameter-order overload. PostgREST cannot resolve the two
-- create_company_team_invite signatures because they expose the same argument names.
-- Keep the canonical owner/email/token signature used by the current backend.
DROP FUNCTION public.create_company_team_invite(text, text, uuid);

NOTIFY pgrst, 'reload schema';
