DROP POLICY IF EXISTS "Users create own interview turns" ON public.interview_turns;
CREATE POLICY "Users create own interview turns"
  ON public.interview_turns FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.interview_sessions s
      WHERE s.id = session_id AND s.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users delete own interview turns" ON public.interview_turns;
CREATE POLICY "Users delete own interview turns"
  ON public.interview_turns FOR DELETE
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.interview_sessions s
      WHERE s.id = session_id AND s.user_id = auth.uid()
    )
  );