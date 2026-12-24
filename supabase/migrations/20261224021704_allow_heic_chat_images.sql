-- iPhone camera photos may be HEIC/HEIF. Keep the private bucket's
-- existing 5 MiB limit and member-only object policies.
UPDATE storage.buckets
SET allowed_mime_types = ARRAY(
  SELECT DISTINCT unnest(
    COALESCE(allowed_mime_types, ARRAY[]::text[]) || ARRAY['image/heic', 'image/heif']
  )
)
WHERE id = 'chat-images';
