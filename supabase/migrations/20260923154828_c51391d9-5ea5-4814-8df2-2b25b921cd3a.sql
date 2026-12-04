DROP POLICY IF EXISTS "lor-letters no client insert" ON storage.objects;
CREATE POLICY "lor-letters no client insert"
  ON storage.objects AS RESTRICTIVE FOR INSERT
  TO authenticated, anon
  WITH CHECK (bucket_id <> 'lor-letters');

DROP POLICY IF EXISTS "Anyone can read avatar files" ON storage.objects;
CREATE POLICY "Users can read their own avatar files"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'avatars' AND (auth.uid())::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Interviewer portraits are public" ON storage.objects;