-- Reading Lab accounts, classroom enrollment, secure progress storage, and
-- Florida B.E.S.T. benchmark snapshots.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 2 and 80),
  role text not null default 'student' check (role in ('student', 'teacher')),
  grade_level smallint check (grade_level in (9, 10)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.teacher_invites (
  id bigint generated always as identity primary key,
  code_hash bytea not null unique,
  label text,
  expires_at timestamptz,
  used_at timestamptz,
  used_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.classrooms (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 80),
  grade_level smallint check (grade_level in (9, 10)),
  join_code text not null default upper(substr(encode(extensions.gen_random_bytes(6), 'hex'), 1, 8)),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  unique (join_code)
);

create table if not exists public.enrollments (
  classroom_id uuid not null references public.classrooms(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (classroom_id, student_id)
);

create table if not exists public.progress_attempts (
  student_id uuid not null references public.profiles(id) on delete cascade,
  grade smallint not null check (grade in (9, 10)),
  activity_id text not null check (char_length(activity_id) between 1 and 120),
  activity_title text not null,
  activity_type text not null,
  activity_stage smallint check (activity_stage between 1 and 6),
  current_level smallint check (current_level between 1 and 6),
  questions_answered integer not null default 0 check (questions_answered >= 0),
  questions_correct integer not null default 0 check (questions_correct >= 0),
  questions_total integer not null default 0 check (questions_total >= 0),
  completed boolean not null default false,
  standard_results jsonb not null default '{}'::jsonb,
  run_state jsonb not null default '{}'::jsonb,
  client_updated_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (student_id, grade, activity_id),
  check (jsonb_typeof(standard_results) = 'object'),
  check (jsonb_typeof(run_state) = 'object')
);

create table if not exists public.progress_events (
  id bigint generated always as identity primary key,
  student_id uuid not null references public.profiles(id) on delete cascade,
  grade smallint not null check (grade in (9, 10)),
  activity_id text not null,
  activity_title text not null,
  activity_stage smallint,
  current_level smallint,
  questions_answered integer not null,
  questions_correct integer not null,
  questions_total integer not null,
  completed boolean not null,
  standard_results jsonb not null default '{}'::jsonb,
  recorded_at timestamptz not null default now()
);

create index if not exists enrollments_student_idx on public.enrollments(student_id);
create index if not exists classrooms_teacher_idx on public.classrooms(teacher_id);
create index if not exists progress_attempts_student_updated_idx
  on public.progress_attempts(student_id, updated_at desc);
create index if not exists progress_events_student_recorded_idx
  on public.progress_events(student_id, recorded_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.protect_progress_from_stale_updates()
returns trigger
language plpgsql
as $$
begin
  if new.client_updated_at < old.client_updated_at then
    return old;
  end if;
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_grade smallint;
begin
  if coalesce(new.raw_user_meta_data ->> 'grade_level', '') in ('9', '10') then
    requested_grade := (new.raw_user_meta_data ->> 'grade_level')::smallint;
  end if;

  insert into public.profiles (id, display_name, role, grade_level)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1)),
    'student',
    requested_grade
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create or replace function public.capture_progress_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT'
     or new.questions_answered is distinct from old.questions_answered
     or new.questions_correct is distinct from old.questions_correct
     or new.completed is distinct from old.completed
     or new.current_level is distinct from old.current_level then
    insert into public.progress_events (
      student_id, grade, activity_id, activity_title, activity_stage, current_level,
      questions_answered, questions_correct, questions_total, completed, standard_results
    ) values (
      new.student_id, new.grade, new.activity_id, new.activity_title, new.activity_stage, new.current_level,
      new.questions_answered, new.questions_correct, new.questions_total, new.completed, new.standard_results
    );
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists progress_attempts_protect_stale on public.progress_attempts;
create trigger progress_attempts_protect_stale
  before update on public.progress_attempts
  for each row execute function public.protect_progress_from_stale_updates();

drop trigger if exists progress_attempts_capture_event on public.progress_attempts;
create trigger progress_attempts_capture_event
  after insert or update on public.progress_attempts
  for each row execute function public.capture_progress_event();

create or replace function public.claim_teacher_invite(invite_code text)
returns public.profiles
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  matched_invite public.teacher_invites;
  claimed_profile public.profiles;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;

  select * into matched_invite
  from public.teacher_invites
  where code_hash = extensions.digest(upper(trim(invite_code)), 'sha256')
    and used_at is null
    and (expires_at is null or expires_at > now())
  for update;

  if matched_invite.id is null then
    raise exception 'That teacher invite is invalid, expired, or already used.';
  end if;

  update public.teacher_invites
  set used_at = now(), used_by = auth.uid()
  where id = matched_invite.id;

  update public.profiles
  set role = 'teacher', grade_level = null
  where id = auth.uid()
  returning * into claimed_profile;

  return claimed_profile;
end;
$$;

create or replace function public.join_classroom(class_code text)
returns public.classrooms
language plpgsql
security definer
set search_path = public
as $$
declare
  target_class public.classrooms;
  joined_class public.classrooms;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'student') then
    raise exception 'Only student accounts can join a class.';
  end if;

  select * into target_class
  from public.classrooms
  where upper(join_code) = upper(trim(class_code)) and not archived;

  if target_class.id is null then
    raise exception 'Class code not found.';
  end if;

  insert into public.enrollments (classroom_id, student_id)
  values (target_class.id, auth.uid())
  on conflict do nothing;

  select * into joined_class from public.classrooms where id = target_class.id;
  return joined_class;
end;
$$;

create or replace function public.leave_classroom(classroom uuid)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.enrollments
  where classroom_id = classroom and student_id = auth.uid();
$$;

create or replace function public.is_class_teacher(classroom uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.classrooms c
    where c.id = classroom and c.teacher_id = auth.uid()
  );
$$;

create or replace function public.is_class_student(classroom uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.enrollments e
    where e.classroom_id = classroom and e.student_id = auth.uid()
  );
$$;

create or replace function public.teacher_can_view_student(student uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.enrollments e
    join public.classrooms c on c.id = e.classroom_id
    where e.student_id = student and c.teacher_id = auth.uid()
  );
$$;

alter table public.profiles enable row level security;
alter table public.teacher_invites enable row level security;
alter table public.classrooms enable row level security;
alter table public.enrollments enable row level security;
alter table public.progress_attempts enable row level security;
alter table public.progress_events enable row level security;

drop policy if exists profiles_read_self_or_enrolled on public.profiles;
create policy profiles_read_self_or_enrolled on public.profiles
for select to authenticated
using (
  id = auth.uid()
  or public.teacher_can_view_student(id)
);

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
for update to authenticated
using (id = auth.uid())
with check (id = auth.uid());

drop policy if exists classrooms_read_member on public.classrooms;
create policy classrooms_read_member on public.classrooms
for select to authenticated
using (
  teacher_id = auth.uid()
  or public.is_class_student(id)
);

drop policy if exists classrooms_teacher_insert on public.classrooms;
create policy classrooms_teacher_insert on public.classrooms
for insert to authenticated
with check (
  teacher_id = auth.uid()
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'teacher')
);

drop policy if exists classrooms_teacher_update on public.classrooms;
create policy classrooms_teacher_update on public.classrooms
for update to authenticated
using (teacher_id = auth.uid())
with check (teacher_id = auth.uid());

drop policy if exists classrooms_teacher_delete on public.classrooms;
create policy classrooms_teacher_delete on public.classrooms
for delete to authenticated
using (teacher_id = auth.uid());

drop policy if exists enrollments_read_member on public.enrollments;
create policy enrollments_read_member on public.enrollments
for select to authenticated
using (
  student_id = auth.uid()
  or public.is_class_teacher(classroom_id)
);

drop policy if exists progress_student_read on public.progress_attempts;
create policy progress_student_read on public.progress_attempts
for select to authenticated
using (student_id = auth.uid());

drop policy if exists progress_teacher_read on public.progress_attempts;
create policy progress_teacher_read on public.progress_attempts
for select to authenticated
using (
  public.teacher_can_view_student(student_id)
);

drop policy if exists progress_student_insert on public.progress_attempts;
create policy progress_student_insert on public.progress_attempts
for insert to authenticated
with check (
  student_id = auth.uid()
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'student')
);

drop policy if exists progress_student_update on public.progress_attempts;
create policy progress_student_update on public.progress_attempts
for update to authenticated
using (student_id = auth.uid())
with check (student_id = auth.uid());

drop policy if exists progress_student_delete on public.progress_attempts;
create policy progress_student_delete on public.progress_attempts
for delete to authenticated
using (student_id = auth.uid());

drop policy if exists events_student_read on public.progress_events;
create policy events_student_read on public.progress_events
for select to authenticated
using (student_id = auth.uid());

drop policy if exists events_teacher_read on public.progress_events;
create policy events_teacher_read on public.progress_events
for select to authenticated
using (
  public.teacher_can_view_student(student_id)
);

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, grade_level) on public.profiles to authenticated;

revoke all on public.teacher_invites from anon, authenticated;

revoke all on public.classrooms from anon, authenticated;
grant select, insert, update, delete on public.classrooms to authenticated;

revoke all on public.enrollments from anon, authenticated;
grant select on public.enrollments to authenticated;

revoke all on public.progress_attempts from anon, authenticated;
grant select, insert, update, delete on public.progress_attempts to authenticated;

revoke all on public.progress_events from anon, authenticated;
grant select on public.progress_events to authenticated;

revoke all on function public.claim_teacher_invite(text) from public, anon;
revoke all on function public.join_classroom(text) from public, anon;
revoke all on function public.leave_classroom(uuid) from public, anon;
revoke all on function public.is_class_teacher(uuid) from public, anon;
revoke all on function public.is_class_student(uuid) from public, anon;
revoke all on function public.teacher_can_view_student(uuid) from public, anon;
grant execute on function public.claim_teacher_invite(text) to authenticated;
grant execute on function public.join_classroom(text) to authenticated;
grant execute on function public.leave_classroom(uuid) to authenticated;
grant execute on function public.is_class_teacher(uuid) to authenticated;
grant execute on function public.is_class_student(uuid) to authenticated;
grant execute on function public.teacher_can_view_student(uuid) to authenticated;
