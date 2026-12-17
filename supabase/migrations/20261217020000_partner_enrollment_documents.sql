-- Private document submissions; only the authenticated server endpoint accesses these rows.
create table if not exists public.partner_enrollments (
 id uuid primary key default gen_random_uuid(),
 partner_id uuid not null references public.partner_accounts(id) on delete restrict,
 submitted_by uuid not null,
 form_kind text not null check (form_kind in ('trial','retail','cafe','food','gifting','white','bulk')),
 program_key text not null references public.partner_programs(program_key),
 form_version text not null default '4.0',
 file_name text not null,
 file_sha256 text not null,
 pdf_base64 text not null check (length(pdf_base64) <= 2100000),
 fields jsonb not null default '{}'::jsonb,
 screening jsonb not null default '{}'::jsonb,
 status text not null default 'submitted' check(status in ('submitted','needs_review','ready_to_pay','declined')),
 approval jsonb,
 order_id uuid unique references public.partner_store_orders(id) on delete restrict,
 notification_status text not null default 'pending' check(notification_status in ('pending','sent','failed')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(partner_id,form_kind,file_sha256)
);
alter table public.partner_enrollments enable row level security;
revoke all on public.partner_enrollments from public,anon,authenticated;
grant select,insert,update on public.partner_enrollments to service_role;
create index if not exists partner_enrollments_partner_created_idx on public.partner_enrollments(partner_id,created_at desc);
-- The order and its exact approved lines are committed together. Lock the submission to prevent duplicate orders.
create or replace function public.create_partner_enrollment_order(p_enrollment_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
 e public.partner_enrollments%rowtype;
 a public.partner_accounts%rowtype;
 new_order uuid;
 approval_items jsonb;
 item jsonb;
 item_sum bigint;
 subtotal integer;
 freight integer;
 amount integer;
 fulfillment text;
begin
 select * into e from public.partner_enrollments where id=p_enrollment_id for update;
 if not found then raise exception 'Enrollment not found'; end if;
 if e.order_id is not null then return e.order_id; end if;
 if e.status <> 'ready_to_pay' or e.approval is null then raise exception 'Enrollment is not approved for payment'; end if;
 select * into a from public.partner_accounts where id=e.partner_id;
 if not found or a.auth_access_enabled is not true or a.relationship_status not in ('approved','onboarding','active_opening','active_ongoing','optimize') then raise exception 'Partner access is not active'; end if;
 if not exists(select 1 from public.partner_account_programs p where p.partner_id=e.partner_id and p.program_key=e.program_key and p.status='approved') then raise exception 'Program is not approved'; end if;
 approval_items:=e.approval->'items';
 if jsonb_typeof(approval_items) is distinct from 'array' or jsonb_array_length(approval_items)<1 then raise exception 'Approved order items required'; end if;
 subtotal:=(e.approval->>'subtotalCents')::integer;
 freight:=(e.approval->>'freightCents')::integer;
 amount:=(e.approval->>'totalCents')::integer;
 fulfillment:=e.approval->>'fulfillment';
 if fulfillment not in ('pickup','delivery') or subtotal<=0 or freight<0 or amount<>subtotal+freight then raise exception 'Invalid approved order totals'; end if;
 select sum((x->>'quantity')::bigint*(x->>'unit_price_cents')::bigint) into item_sum from jsonb_array_elements(approval_items) x;
 if item_sum is distinct from subtotal::bigint then raise exception 'Approved lines do not match subtotal'; end if;
 insert into public.partner_store_orders(order_no,partner_id,submitted_by,status,program_key,configuration_snapshot,fulfillment_method,needed_by,business_name,contact_name,email,phone,address_line1,city,state,zip,delivery_notes,request_notes,subtotal_cents,delivery_fee_cents,processing_fee_cents,total_cents)
 values('ENR-'||upper(replace(e.id::text,'-','')),e.partner_id,e.submitted_by,'awaiting_payment',e.program_key,
 jsonb_build_object('enrollment_id',e.id,'form_kind',e.form_kind,'form_version',e.form_version,'requested',jsonb_build_object('recurring',false)),
 fulfillment,case when e.approval->>'neededBy' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then (e.approval->>'neededBy')::date else null end,
 a.business_name,a.contact_name,a.email,a.phone,
 case when fulfillment='delivery' then a.address_line1 end,
 case when fulfillment='delivery' then a.city end,
 case when fulfillment='delivery' then a.state end,
 case when fulfillment='delivery' then a.zip end,
 case when fulfillment='delivery' then left(e.fields->>'delivery',1000) end,
 'Signed enrollment '||e.id::text||'. See Admin > Partner Commerce > Enrollments for PDF and exact specifications.',
 subtotal,freight,0,amount)
 returning id into new_order;
 for item in select * from jsonb_array_elements(approval_items) loop
 insert into public.partner_store_order_items(order_id,category,product_key,size_id,size_label,flavor_name,quantity,unit_price_cents,line_total_cents,details)
 values(new_order,item->>'category',item->>'product_key',item->>'size_id',item->>'size_label',item->>'flavor_name',
 (item->>'quantity')::integer,(item->>'unit_price_cents')::integer,(item->>'quantity')::integer*(item->>'unit_price_cents')::integer,coalesce(item->'details','{}'::jsonb));
 end loop;
 update public.partner_enrollments set order_id=new_order,updated_at=now() where id=e.id;
 return new_order;
end;
$$;
revoke all on function public.create_partner_enrollment_order(uuid) from public,anon,authenticated;
grant execute on function public.create_partner_enrollment_order(uuid) to service_role;

-- Blank partner templates remain private; do not publish them in the public GitHub repo.
create table if not exists public.partner_enrollment_templates (
 form_kind text primary key check (form_kind in ('trial','retail','cafe','food','gifting','white','bulk')),
 form_version text not null default '4.0',
 file_name text not null,
 pdf_base64 text not null check (length(pdf_base64) <= 2100000),
 file_sha256 text not null,
 updated_by uuid,
 updated_at timestamptz not null default now()
);
alter table public.partner_enrollment_templates enable row level security;
revoke all on public.partner_enrollment_templates from public,anon,authenticated;
grant select,insert,update on public.partner_enrollment_templates to service_role;
