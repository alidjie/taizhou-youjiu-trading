-- Allow Simplified Chinese translations in the shared site translation table.
alter table public.site_translations
  drop constraint if exists site_translations_locale_check;

alter table public.site_translations
  add constraint site_translations_locale_check
  check (locale in ('zh','fr','de','es','ar','ru','pt'));
