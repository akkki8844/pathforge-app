CREATE OR REPLACE FUNCTION public.is_class_member(_class_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.class_members cm WHERE cm.class_id = _class_id AND cm.student_id = auth.uid());
$$;
REVOKE ALL ON FUNCTION public.is_class_member(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_class_member(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_class_teacher(_class_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.classes c WHERE c.id = _class_id AND c.teacher_id = auth.uid());
$$;
REVOKE ALL ON FUNCTION public.is_class_teacher(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_class_teacher(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Students read classes they belong to" ON public.classes;
CREATE POLICY "Students read classes they belong to" ON public.classes
FOR SELECT TO authenticated USING (public.is_class_member(id));

DROP POLICY IF EXISTS "Teacher manages members of own classes" ON public.class_members;
CREATE POLICY "Teacher manages members of own classes" ON public.class_members
FOR ALL TO authenticated USING (public.is_class_teacher(class_id)) WITH CHECK (public.is_class_teacher(class_id));

DROP POLICY IF EXISTS announcements_select ON public.announcements;
CREATE POLICY announcements_select ON public.announcements
FOR SELECT TO authenticated USING (
  is_active
  AND (expires_at IS NULL OR expires_at > now())
  AND (
    author_id = auth.uid()
    OR (scope = 'team' AND (is_team_member(team_id) OR can_view_team_metadata(team_id)))
    OR (scope = 'class' AND (public.is_class_member(class_id) OR public.is_class_teacher(class_id)))
    OR (scope = 'school' AND (
      EXISTS (SELECT 1 FROM public.onboarding_data od WHERE od.user_id = auth.uid() AND od.school_id = announcements.school_id)
      OR teacher_school_id(auth.uid()) = announcements.school_id
    ))
  )
);