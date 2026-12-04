INSERT INTO public.onboarding_data (user_id, onboarding_completed, grade, high_school_name, country, curriculum, intended_major, application_year, extracurricular_level)
VALUES ('740e16d2-c609-4800-9ef6-cd94cf4ae401', true, '11th Grade', 'QA Test School', 'India', 'IB', 'Computer Science', '2027', 'moderate')
ON CONFLICT (user_id) DO UPDATE SET onboarding_completed = true;