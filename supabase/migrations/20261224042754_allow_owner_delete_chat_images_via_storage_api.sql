-- Permit authenticated users to remove only chat-image objects attached to
-- messages they authored. Deletion is performed through the Supabase Storage API.
drop policy if exists "Users delete their own chat images" on storage.objects;
create policy "Users delete their own chat images"
on storage.objects for delete to authenticated
using (
  bucket_id='chat-images'
  and exists (
    select 1
    from public.chat_messages m
    where m.sender_id=(select auth.uid())
      and m.image_path=storage.objects.name
  )
);