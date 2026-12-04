create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (
    id,
    email,
    full_name,
    track,
    university,
    class_level,
    target_exam,
    gpa_scale,
    current_gpa,
    target_gpa
  )
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'name', split_part(coalesce(new.email, 'Student'), '@', 1)),
    case
      when new.raw_user_meta_data->>'track' = 'exam_prep' then 'exam_prep'
      else 'university'
    end,
    coalesce(new.raw_user_meta_data->>'university', ''),
    coalesce(new.raw_user_meta_data->>'class_level', ''),
    coalesce(new.raw_user_meta_data->>'target_exam', ''),
    coalesce(new.raw_user_meta_data->>'gpa_scale', '5.0'),
    coalesce(new.raw_user_meta_data->>'current_gpa', '0.00'),
    coalesce(new.raw_user_meta_data->>'target_gpa', '0.00')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

update public.profiles as profile
set
  track = case
    when auth_user.raw_user_meta_data->>'track' = 'exam_prep' then 'exam_prep'
    when auth_user.raw_user_meta_data->>'track' = 'university' then 'university'
    else profile.track
  end,
  class_level = coalesce(nullif(auth_user.raw_user_meta_data->>'class_level', ''), profile.class_level),
  target_exam = coalesce(nullif(auth_user.raw_user_meta_data->>'target_exam', ''), profile.target_exam)
from auth.users as auth_user
where profile.id = auth_user.id
  and auth_user.raw_user_meta_data->>'track' in ('university', 'exam_prep');
