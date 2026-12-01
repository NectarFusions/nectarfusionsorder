-- Simple Back Room lot entry. Existing inventory ledger remains authoritative.
alter table public.nfos_lots add column if not exists production_date date;
alter table public.nfos_lots add column if not exists source_lot_ids uuid[] not null default '{}';
create or replace function public.nfos_quick_create_lot(
 p_item_id uuid, p_production_date date, p_quantity integer, p_source_lot_ids uuid[],
 p_notes text default null, p_existing boolean default false
) returns public.nfos_lots language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_item public.nfos_items%rowtype; v_lot public.nfos_lots%rowtype;
 v_loc uuid; v_name text; v_prefix text; v_code text; v_n integer:=1; v_unassigned numeric;
begin
 if not coalesce(public.nf_is_admin(),false) then raise exception 'Admin access required'; end if;
 if p_production_date is null or p_production_date > (now() at time zone 'America/Detroit')::date or p_quantity is null or p_quantity<=0 then raise exception 'Enter a valid production date and positive quantity'; end if;
 select * into v_item from public.nfos_items where id=p_item_id and active and item_type='finished_good' for update;
 if not found then raise exception 'Select an active finished product'; end if;
 select id into v_loc from public.nfos_locations where code='MAIN' and active;
 if v_loc is null then raise exception 'Main Inventory is unavailable'; end if;
 if coalesce(cardinality(p_source_lot_ids),0)=0 then raise exception 'Select the source honey and any infusion ingredient lots'; end if;
 if exists(select 1 from unnest(p_source_lot_ids) s(id) left join public.nfos_lots l on l.id=s.id left join public.nfos_items i on i.id=l.item_id where l.id is null or i.item_type not in ('material','finished_good') or l.status in ('hold','quarantined','rejected')) then raise exception 'Invalid or restricted source lot'; end if;
 if p_existing then
 select coalesce(sum(case when t.to_location_id=v_loc then t.quantity else 0 end-case when t.from_location_id=v_loc then t.quantity else 0 end),0)
 into v_unassigned from public.nfos_inventory_transactions t where t.item_id=p_item_id and t.lot_id is null;
 if v_unassigned<p_quantity then raise exception 'Only % unassigned units in Main Inventory; do not relabel another lot',greatest(v_unassigned,0); end if;
 end if;
 select name into v_name from public.flavors where id=v_item.legacy_flavor_id;
 v_name:=coalesce(v_name,v_item.name);
 v_prefix:='NF-'||to_char(p_production_date,'YYMMDD')||'-'||case lower(v_name)
 when 'original' then 'RAW' when 'raspberry' then 'RAS' when 'strawberry' then 'STR' when 'elderberry' then 'ELD' when 'madagascar vanilla' then 'VAN' when 'lemon' then 'LEM' when 'cinnamon' then 'CIN' when 'chipotle' then 'CHP' when 'wild cranberry' then 'CRA'
 else coalesce(nullif(left(regexp_replace(upper(v_name),'[^A-Z0-9]','','g'),3),''),'LOT') end||'-';
 perform pg_advisory_xact_lock(hashtextextended(v_prefix,0));
 loop
 v_code:=v_prefix||case when v_n<100 then lpad(v_n::text,2,'0') else v_n::text end;
 exit when not exists(select 1 from public.nfos_lots where lot_code=v_code);
 v_n:=v_n+1;
 end loop;
 insert into public.nfos_lots(item_id,lot_code,barcode_value,production_date,source_lot_ids,received_quantity,notes)
 values(p_item_id,v_code,v_code,p_production_date,p_source_lot_ids,p_quantity,p_notes) returning * into v_lot;
 -- Reclassify only existing unassigned units; do not modify storefront stock twice.
 if p_existing then
 insert into public.nfos_inventory_transactions(item_id,quantity,from_location_id,movement_type,reference_type,reference_id,source,notes,created_by)
 values(p_item_id,p_quantity,v_loc,'adjustment_remove','quick_lot',v_lot.id::text,'admin_quick_lot','Assign existing unassigned units',auth.uid());
 end if;
 perform public.nfos_record_inventory_movement(p_item_id,p_quantity,null,v_loc,case when p_existing then 'adjustment_add' else 'production_output' end,v_lot.id,'quick_lot',v_lot.id::text,null,p_notes,now(),'admin_quick_lot');
 return v_lot;
end; $$;
revoke all on function public.nfos_quick_create_lot(uuid,date,integer,uuid[],text,boolean) from public,anon;
grant execute on function public.nfos_quick_create_lot(uuid,date,integer,uuid[],text,boolean) to authenticated;
