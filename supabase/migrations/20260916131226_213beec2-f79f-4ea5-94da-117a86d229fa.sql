CREATE OR REPLACE FUNCTION public.guard_teacher_profile_verification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  is_privileged boolean;
BEGIN
  is_privileged := (auth.uid() IS NULL) OR public.is_admin();

  IF is_privileged THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.verified := false;
    NEW.verified_at := NULL;
  ELSE
    NEW.verified := OLD.verified;
    NEW.verified_at := OLD.verified_at;
    IF OLD.verified THEN
      NEW.school_id := OLD.school_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_teacher_profile_verification ON public.teacher_profiles;
CREATE TRIGGER guard_teacher_profile_verification
BEFORE INSERT OR UPDATE ON public.teacher_profiles
FOR EACH ROW EXECUTE FUNCTION public.guard_teacher_profile_verification();