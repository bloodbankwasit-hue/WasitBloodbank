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

-- حذف نهائي لسجل «مرفوض مؤقتاً» فقط (مدير أو من عنده صلاحية الاستقبال). يحفظ نسخة من السجل المحذوف في سجل التتبع.
create or replace function public.temp_reject_delete(p_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare ok boolean; r record;
begin
  select exists(select 1 from public.user_profiles u
                 where u.id = auth.uid() and coalesce(u.is_active, true)
                   and (u.role = 'admin' or to_jsonb(u.permissions) ? 'reception')) into ok;
  if not ok then raise exception 'غير مصرّح'; end if;
  select * into r from public.rejected_donors where id::text = p_id and rejection_type = 'مؤقت';
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  delete from public.rejected_donors where id::text = p_id and rejection_type = 'مؤقت';
  insert into public.audit_log (user_id, action, table_name, record_id, old_values)
  values (auth.uid(), 'DELETE', 'rejected_donors', r.id, to_jsonb(r));
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.temp_reject_delete(text) to authenticated;
