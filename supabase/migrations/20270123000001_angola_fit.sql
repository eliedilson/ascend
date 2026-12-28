-- ASCEND: a better fit for Angola.
-- Run after 20270122000001_week_recap.sql.
--
--   * Ways to pay for premium, each with its own details: Multicaixa Express, a bank
--     transfer by IBAN, Unitel Money, Afrimoney. Members see them as a list they can copy
--     from; the receipt-and-approve flow is unchanged.
--   * A new dream starts in kwanza, like the money log. Existing dreams keep their currency.
--   * Money that came in can be filed under "kixikila".
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270123000001_angola_fit.sql', 'Local payment methods and kwanza defaults', 'public.premium_pay_methods')
on conflict (file) do update set marker = excluded.marker;

-- ───────────────────────────── Kwanza first ─────────────────────────────
alter table public.dreams alter column currency set default 'AOA';

alter table public.money_entries drop constraint if exists money_category_fits_kind;
alter table public.money_entries add constraint money_category_fits_kind check (
  case kind
    when 'expense' then category in ('food', 'transport', 'housing', 'bills', 'phone', 'health', 'education', 'family',
                                     'giving', 'leisure', 'clothing', 'business', 'debt', 'other')
    when 'income' then category in ('salary', 'business_income', 'side_work', 'support', 'kixikila', 'other_income')
    else category = 'savings'
  end);

-- ───────────────────────────── Ways to pay ─────────────────────────────
create table if not exists public.premium_pay_methods (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('multicaixa_express', 'bank_transfer', 'unitel_money', 'afrimoney', 'other')),
  -- The bank's name, or what to call an "other" method.
  label text check (label is null or char_length(label) <= 60),
  -- Whose account it is, as the payer will see it when confirming.
  holder text not null check (char_length(holder) between 2 and 80),
  -- The phone number, IBAN or account number, without spaces.
  number text not null check (number ~ '^[A-Z0-9+]{5,40}$'),
  note text check (note is null or char_length(note) <= 200),
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.premium_pay_methods enable row level security;
revoke all on public.premium_pay_methods from public, anon, authenticated;
grant select on public.premium_pay_methods to authenticated;
-- Members read the methods in use once subscriptions are on; admins read all of them.
drop policy if exists "premium_pay_methods: readable while on" on public.premium_pay_methods;
create policy "premium_pay_methods: readable while on" on public.premium_pay_methods
  for select to authenticated
  using ((active and exists (select 1 from public.premium_config c where c.enabled)) or (select public.is_platform_admin()));

create or replace function public.admin_save_pay_method(p_id uuid, p_kind text, p_label text, p_holder text, p_number text, p_note text, p_active boolean, p_sort integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  v_label text := nullif(btrim(coalesce(p_label, '')), '');
  v_holder text := btrim(coalesce(p_holder, ''));
  v_number text := upper(regexp_replace(coalesce(p_number, ''), '[\s.\-]', '', 'g'));
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_sort integer := least(greatest(coalesce(p_sort, 0), -1000), 1000);
  v_id uuid := p_id;
begin
  if p_kind is null or p_kind not in ('multicaixa_express', 'bank_transfer', 'unitel_money', 'afrimoney', 'other') then
    raise exception 'choose the kind of payment' using errcode = 'P0001';
  end if;
  if char_length(v_holder) not between 2 and 80 then
    raise exception 'write the name the account is in' using errcode = 'P0001';
  end if;
  if p_kind = 'other' and v_label is null then
    raise exception 'give this way of paying a name' using errcode = 'P0001';
  end if;
  if char_length(coalesce(v_label, '')) > 60 then
    raise exception 'keep the name under 60 characters' using errcode = 'P0001';
  end if;
  if char_length(coalesce(v_note, '')) > 200 then
    raise exception 'keep the note under 200 characters' using errcode = 'P0001';
  end if;
  if p_kind in ('multicaixa_express', 'unitel_money', 'afrimoney') and v_number !~ '^\+?[0-9]{9,15}$' then
    raise exception 'write the phone number with 9 to 15 digits' using errcode = 'P0001';
  end if;
  if p_kind = 'bank_transfer' and v_number !~ '^([A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}|[0-9]{8,30})$' then
    raise exception 'write the IBAN or the account number' using errcode = 'P0001';
  end if;
  -- An Angolan IBAN is AO, two check digits and 21 more digits.
  if p_kind = 'bank_transfer' and v_number like 'AO%' and v_number !~ '^AO[0-9]{23}$' then
    raise exception 'an Angolan IBAN is AO06 followed by 21 digits' using errcode = 'P0001';
  end if;
  if v_number !~ '^[A-Z0-9+]{5,40}$' then
    raise exception 'write the number with letters and digits only' using errcode = 'P0001';
  end if;

  if v_id is null then
    insert into public.premium_pay_methods (kind, label, holder, number, note, active, sort)
    values (p_kind, v_label, v_holder, v_number, v_note, coalesce(p_active, true), v_sort)
    returning id into v_id;
    perform public.log_admin(uid, 'pay_method_created', null, null, p_kind);
  else
    update public.premium_pay_methods
    set kind = p_kind, label = v_label, holder = v_holder, number = v_number, note = v_note, active = coalesce(p_active, true), sort = v_sort, updated_at = now()
    where id = v_id;
    if not found then raise exception 'that way of paying was not found' using errcode = 'P0001'; end if;
    perform public.log_admin(uid, 'pay_method_edited', null, null, p_kind);
  end if;
  return v_id;
end;
$$;

create or replace function public.admin_delete_pay_method(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  v_kind text;
begin
  delete from public.premium_pay_methods where id = p_id returning kind into v_kind;
  if v_kind is null then raise exception 'that way of paying was not found' using errcode = 'P0001'; end if;
  perform public.log_admin(uid, 'pay_method_deleted', null, null, v_kind);
end;
$$;

revoke execute on function public.admin_save_pay_method(uuid, text, text, text, text, text, boolean, integer), public.admin_delete_pay_method(uuid) from public, anon;
grant execute on function public.admin_save_pay_method(uuid, text, text, text, text, text, boolean, integer), public.admin_delete_pay_method(uuid) to authenticated;
