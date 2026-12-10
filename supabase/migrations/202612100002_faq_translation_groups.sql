-- Link localized FAQ records to their canonical source FAQ.
alter table public.faqs
  add column if not exists translation_of uuid references public.faqs(id) on delete set null;

create index if not exists faqs_translation_of_locale_idx
  on public.faqs (translation_of, locale, status);

create unique index if not exists faqs_translation_group_locale_unique
  on public.faqs (translation_of, locale)
  where translation_of is not null;
