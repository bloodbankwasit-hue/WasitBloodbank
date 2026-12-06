-- المرفوضون مؤقتاً: أعمدة جديدة (آمن للتكرار — لا يحذف ولا يغيّر أي بيانات موجودة)
alter table public.rejected_donors add column if not exists national_id    text;
alter table public.rejected_donors add column if not exists mobile         text;
alter table public.rejected_donors add column if not exists rejection_days integer;
alter table public.rejected_donors add column if not exists lifted_at      timestamptz;
alter table public.rejected_donors add column if not exists lift_note      text;

-- ربط بسجل المتبرعين: نفس نوع donors.id تلقائياً
do $$
declare t text;
begin
  select format_type(a.atttypid, a.atttypmod) into t
  from pg_attribute a
  where a.attrelid = 'public.donors'::regclass and a.attname = 'id' and not a.attisdropped;
  execute 'alter table public.rejected_donors add column if not exists donor_id ' || t;
end $$;

create index if not exists rejected_donors_nid_idx    on public.rejected_donors (national_id) where national_id is not null;
create index if not exists rejected_donors_mobile_idx on public.rejected_donors (mobile)      where mobile is not null;
create index if not exists rejected_donors_donor_idx  on public.rejected_donors (donor_id)    where donor_id is not null;
