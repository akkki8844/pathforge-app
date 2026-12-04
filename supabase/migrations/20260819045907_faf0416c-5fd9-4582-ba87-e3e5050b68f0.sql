ALTER FUNCTION public.delete_email(text, bigint) SET search_path = pgmq, public, pg_temp;
ALTER FUNCTION public.enqueue_email(text, jsonb) SET search_path = pgmq, public, pg_temp;
ALTER FUNCTION public.move_to_dlq(text, text, bigint, jsonb) SET search_path = pgmq, public, pg_temp;
ALTER FUNCTION public.read_email_batch(text, integer, integer) SET search_path = pgmq, public, pg_temp;

DROP POLICY IF EXISTS "Uploaders update their attachments" ON storage.objects;
CREATE POLICY "Uploaders update their attachments"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'comms-attachments' AND owner = auth.uid() AND public.is_conversation_member(((storage.foldername(name))[1])::uuid))
WITH CHECK (bucket_id = 'comms-attachments' AND owner = auth.uid() AND public.is_conversation_member(((storage.foldername(name))[1])::uuid));