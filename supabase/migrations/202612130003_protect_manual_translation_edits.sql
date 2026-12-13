-- Database-level protection closes the race between an in-flight AI job and a human edit.
create or replace function public.protect_human_translation_edits()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and old.is_human_edited = true
     and new.is_human_edited = false then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_human_translation_edits on public.site_translations;
create trigger protect_human_translation_edits
before update on public.site_translations
for each row
execute function public.protect_human_translation_edits();
