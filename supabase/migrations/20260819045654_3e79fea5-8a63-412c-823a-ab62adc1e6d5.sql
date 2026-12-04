DELETE FROM public.teams t WHERE t.owner_id IN (SELECT id FROM auth.users WHERE email LIKE '%@pathforge-test.dev');
DELETE FROM auth.users WHERE email LIKE '%@pathforge-test.dev';