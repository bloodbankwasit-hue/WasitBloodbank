-- حروف وحدات التريما (A/B/C): نفس رقم السحبة + حرف لكل قنينة
-- 1) العمود الجديد
alter table public.blood_donations add column if not exists unit_suffix text;

-- 2) القيد الفريد (إن كان موجوداً): يشمل الحرف حتى يُسمح بقنينتي صفائح بنفس الرقم (A و B)
do $$
begin
  if exists (select 1 from pg_indexes where schemaname='public' and indexname='blood_donations_bottle_active_key') then
    drop index public.blood_donations_bottle_active_key;
    create unique index blood_donations_bottle_active_key
      on public.blood_donations (bottle_number, coalesce(component_type,'دم كامل'), coalesce(unit_suffix,''))
      where is_deleted = false and bottle_number is not null
        and coalesce(status,'') not in ('dispatched','damaged','rejected_positive','separated');
  end if;
end $$;
