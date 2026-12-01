-- Shared lot numbering for all new internal lots. Historical and supplier codes are preserved.
create or replace function public.nfos_standardize_new_lot()
returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_name text; v_abbr text; v_prefix text; v_original text; v_code text; v_n integer:=1; v_day date;
begin
 if tg_op='UPDATE' then
   if new.lot_code is distinct from old.lot_code then raise exception 'Existing lot codes are immutable; retain printed labels and traceability.'; end if;
   return new;
 end if;
 select lower(btrim(coalesce(f.name,i.name))) into v_name
 from public.nfos_items i left join public.flavors f on f.id=i.legacy_flavor_id where i.id=new.item_id;
 if v_name is null then raise exception 'Unknown inventory item'; end if;
 v_abbr:=case v_name
 when 'original' then 'RAW' when 'michigan raw honey' then 'HON'
 when 'raspberry' then 'RAS' when 'strawberry' then 'STR' when 'elderberry' then 'ELD'
 when 'madagascar vanilla' then 'VAN' when 'lemon' then 'LEM' when 'cinnamon' then 'CIN'
 when 'chipotle' then 'CHP' when 'chipotle pepper' then 'CHP' when 'smoked chipotle blend' then 'CHP'
 when 'wild cranberry' then 'CRA' when 'cranberry' then 'CRA'
 when 'applewood' then 'APP' when 'smoked applewood' then 'APP'
 when 'blueberry' then 'BLU' when 'bulk infused selection' then 'BLK'
 when 'cocoa' then 'COC' when 'dragon fruit' then 'DRA' when 'espresso' then 'ESP'
 when 'hot thai chili' then 'THA' when 'thai pepper' then 'THA'
 when 'jalapeño lime' then 'JAL' when 'jalapeño pepper' then 'JAL'
 when 'passion fruit' then 'PAS' when 'peach' then 'PEA'
 when 'pumpkin spice' then 'PUM' when 'pumpkin pie spice' then 'PUM'
 when 'ginger' then 'GIN' when 'lime' then 'LIM' when 'pomegranate' then 'POM' when 'turmeric' then 'TUR'
 else rpad(coalesce(nullif(left(regexp_replace(upper(v_name),'[^A-Z0-9]','','g'),3),''),'LOT'),3,'X') end;
 v_day:=coalesce(new.production_date,(new.received_at at time zone 'America/Detroit')::date,(now() at time zone 'America/Detroit')::date);
 v_prefix:='NF-'||to_char(v_day,'YYMMDD')||'-'||v_abbr||'-';
 v_original:=nullif(btrim(new.lot_code),'');
 perform pg_advisory_xact_lock(hashtextextended(v_prefix,0));
 -- An explicitly selected existing standardized receipt lot can be reused by the existing upsert.
 if new.production_date is null and v_original ~ '^NF-[0-9]{6}-[A-Z0-9]{3}-[0-9]{2,}$' and exists(select 1 from public.nfos_lots l where l.item_id=new.item_id and l.lot_code=v_original) then
   new.lot_code:=v_original;
   new.barcode_value:=(select l.barcode_value from public.nfos_lots l where l.item_id=new.item_id and l.lot_code=v_original);
   return new;
 end if;
 loop
   v_code:=v_prefix||case when v_n<100 then lpad(v_n::text,2,'0') else v_n::text end;
   exit when not exists(select 1 from public.nfos_lots where lot_code=v_code or barcode_value=v_code);
   v_n:=v_n+1;
 end loop;
 if v_original is not null and v_original<>v_code then
   new.notes:=concat_ws(E'\n',nullif(new.notes,''),'Original entry reference: '||v_original);
 end if;
 new.lot_code:=v_code;
 new.barcode_value:=v_code;
 return new;
end; $$;
drop trigger if exists nfos_standardize_lot_number on public.nfos_lots;
create trigger nfos_standardize_lot_number before insert or update of lot_code on public.nfos_lots for each row execute function public.nfos_standardize_new_lot();
CREATE OR REPLACE FUNCTION public.nfos_quick_create_lot(p_item_id uuid, p_production_date date, p_quantity integer, p_source_lot_ids uuid[], p_notes text DEFAULT NULL::text, p_existing boolean DEFAULT false)
 RETURNS nfos_lots
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
 insert into public.nfos_lots(item_id,lot_code,barcode_value,production_date,source_lot_ids,received_quantity,notes)
 values(p_item_id,null,null,p_production_date,p_source_lot_ids,p_quantity,p_notes) returning * into v_lot;
 -- Reclassify only existing unassigned units; do not modify storefront stock twice.
 if p_existing then
 insert into public.nfos_inventory_transactions(item_id,quantity,from_location_id,movement_type,reference_type,reference_id,source,notes,created_by)
 values(p_item_id,p_quantity,v_loc,'adjustment_remove','quick_lot',v_lot.id::text,'admin_quick_lot','Assign existing unassigned units',auth.uid());
 end if;
 perform public.nfos_record_inventory_movement(p_item_id,p_quantity,null,v_loc,case when p_existing then 'adjustment_add' else 'production_output' end,v_lot.id,'quick_lot',v_lot.id::text,null,p_notes,now(),'admin_quick_lot');
 return v_lot;
end; $function$;

CREATE OR REPLACE FUNCTION public.nfos_receive_item(p_item_id uuid, p_location_id uuid, p_quantity numeric, p_lot_code text DEFAULT NULL::text, p_supplier_id uuid DEFAULT NULL::uuid, p_supplier_lot_code text DEFAULT NULL::text, p_total_cost numeric DEFAULT NULL::numeric, p_received_at timestamp with time zone DEFAULT now(), p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_lot_id uuid;
  v_lot_code text;
  v_tx_id uuid;
  v_unit_cost numeric;
  v_track_lots boolean;
begin
  if not public.nf_is_admin() then
    raise exception 'Admin access required.';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantity must be greater than zero.';
  end if;

  select track_lots into v_track_lots
  from public.nfos_items
  where id = p_item_id;

  if not found then
    raise exception 'Item not found.';
  end if;

  if coalesce(v_track_lots,false) then
    v_lot_code := coalesce(
      nullif(btrim(p_lot_code),''),
      'LOT-' || to_char(coalesce(p_received_at,now()), 'YYYYMMDD') || '-' ||
      upper(substr(replace(gen_random_uuid()::text,'-',''),1,6))
    );

    insert into public.nfos_lots (
      item_id,
      lot_code,
      supplier_id,
      supplier_lot_code,
      received_at,
      received_quantity,
      received_total_cost,
      notes
    )
    values (
      p_item_id,
      v_lot_code,
      p_supplier_id,
      nullif(btrim(p_supplier_lot_code),''),
      coalesce(p_received_at, now()),
      p_quantity,
      p_total_cost,
      p_notes
    )
    on conflict (item_id, lot_code) do update
    set
      supplier_id = coalesce(excluded.supplier_id, public.nfos_lots.supplier_id),
      supplier_lot_code = coalesce(excluded.supplier_lot_code, public.nfos_lots.supplier_lot_code),
      received_quantity = coalesce(public.nfos_lots.received_quantity,0) + excluded.received_quantity,
      received_total_cost = coalesce(public.nfos_lots.received_total_cost,0) + coalesce(excluded.received_total_cost,0),
      updated_at = now()
    returning id,lot_code into v_lot_id,v_lot_code;
  end if;

  if p_total_cost is not null then
    v_unit_cost := p_total_cost / p_quantity;
  end if;

  v_tx_id := public.nfos_record_inventory_movement(
    p_item_id,
    p_quantity,
    null,
    p_location_id,
    'receipt',
    v_lot_id,
    'receiving',
    null,
    v_unit_cost,
    p_notes,
    p_received_at,
    'admin_receive'
  );

  return jsonb_build_object(
    'transaction_id', v_tx_id,
    'lot_id', v_lot_id,
    'lot_code', v_lot_code
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.nfos_complete_batch(p_batch_id uuid, p_inputs jsonb, p_outputs jsonb, p_actual_bulk_yield numeric DEFAULT NULL::numeric, p_yield_unit text DEFAULT NULL::text, p_include_packaging_bom boolean DEFAULT true, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_batch public.nfos_production_batches%rowtype;
  v_recipe public.nfos_recipes%rowtype;
  v_recipe_input record;
  v_input record;
  v_output record;
  v_pack record;
  v_item public.nfos_items%rowtype;
  v_lot public.nfos_lots%rowtype;
  v_base_input public.nfos_recipe_inputs%rowtype;
  v_base_item public.nfos_items%rowtype;
  v_base_entered_quantity numeric;
  v_base_entered_unit text;
  v_base_in_basis numeric;
  v_actual_stock_quantity numeric;
  v_expected_quantity numeric;
  v_location uuid;
  v_available numeric := 0;
  v_tx uuid;
  v_output_lot uuid;
  v_output_lot_code text;
  v_required_qc integer := 0;
  v_completed_yield numeric := 0;
  v_order public.nfos_production_orders%rowtype;
  v_input_count integer := 0;
  v_output_count integer := 0;
begin
  if not public.nf_is_admin() then raise exception 'Admin access required.'; end if;

  select * into v_batch
  from public.nfos_production_batches
  where id = p_batch_id
  for update;

  if v_batch.id is null then raise exception 'Batch not found.'; end if;
  if v_batch.status = 'completed' then raise exception 'Batch is already completed.'; end if;
  if v_batch.status = 'cancelled' then raise exception 'Cancelled batches cannot be completed.'; end if;

  select * into v_recipe
  from public.nfos_recipes
  where id = v_batch.recipe_id;

  select * into v_base_input
  from public.nfos_recipe_inputs
  where recipe_id=v_batch.recipe_id and is_base
  limit 1;

  if v_base_input.id is null then
    raise exception 'The recipe must define one base ingredient before production can be completed.';
  end if;

  select * into v_base_item
  from public.nfos_items
  where id=v_base_input.item_id;

  select
    x.quantity,
    coalesce(nullif(btrim(x.unit),''),v_base_item.stocking_unit)
  into v_base_entered_quantity,v_base_entered_unit
  from jsonb_to_recordset(coalesce(p_inputs,'[]'::jsonb))
    as x(recipe_input_id text,item_id text,lot_id text,location_id text,quantity numeric,unit text,notes text)
  where
    (nullif(x.recipe_input_id,'') is not null and x.recipe_input_id::uuid=v_base_input.id)
    or
    (nullif(x.recipe_input_id,'') is null and nullif(x.item_id,'') is not null and x.item_id::uuid=v_base_input.item_id)
  limit 1;

  if v_base_entered_quantity is null or v_base_entered_quantity <= 0 then
    raise exception 'Record the actual amount of the base ingredient used in this batch.';
  end if;

  v_base_in_basis := public.nfos_convert_weight(
    v_base_entered_quantity,
    v_base_entered_unit,
    v_recipe.basis_unit
  );

  select count(*) into v_required_qc
  from public.nfos_recipe_quality_specs
  where recipe_id = v_batch.recipe_id and required;

  if v_required_qc > 0 and v_batch.quality_status <> 'passed' then
    raise exception 'Required quality checks must pass before this batch can be completed.';
  end if;

  if v_required_qc = 0 then
    update public.nfos_production_batches
    set quality_status = 'passed'
    where id = p_batch_id;
  end if;

  if jsonb_typeof(coalesce(p_outputs,'[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_outputs,'[]'::jsonb)) = 0 then
    raise exception 'At least one finished output is required.';
  end if;

  -- Every recipe input is reconciled against the actual base amount.
  for v_recipe_input in
    select
      ri.*,
      i.name as item_name,
      i.stocking_unit as item_stocking_unit,
      i.track_lots as item_track_lots,
      i.item_type as item_type
    from public.nfos_recipe_inputs ri
    join public.nfos_items i on i.id=ri.item_id
    where ri.recipe_id=v_batch.recipe_id
    order by ri.is_base desc,ri.phase,ri.sequence
  loop
    v_input := null;

    select
      case when nullif(x.recipe_input_id,'') is null then null else x.recipe_input_id::uuid end as recipe_input_id,
      x.item_id::uuid as item_id,
      case when nullif(x.lot_id,'') is null then null else x.lot_id::uuid end as lot_id,
      case when nullif(x.location_id,'') is null then v_batch.production_location_id else x.location_id::uuid end as location_id,
      x.quantity::numeric as quantity,
      coalesce(nullif(btrim(x.unit),''),v_recipe_input.item_stocking_unit) as unit,
      x.notes
    into v_input
    from jsonb_to_recordset(coalesce(p_inputs,'[]'::jsonb))
      as x(recipe_input_id text,item_id text,lot_id text,location_id text,quantity numeric,unit text,notes text)
    where
      (nullif(x.recipe_input_id,'') is not null and x.recipe_input_id::uuid=v_recipe_input.id)
      or
      (nullif(x.recipe_input_id,'') is null and x.item_id::uuid=v_recipe_input.item_id)
    limit 1;

    if v_input.quantity is null then
      if v_recipe_input.required then
        raise exception 'Actual usage is required for %.',v_recipe_input.item_name;
      else
        continue;
      end if;
    end if;

    if v_input.quantity <= 0 then
      raise exception 'Every recorded input quantity must be greater than zero.';
    end if;

    select * into v_item
    from public.nfos_items
    where id=v_recipe_input.item_id
    for update;

    if lower(v_input.unit)=lower(v_item.stocking_unit) then
      v_actual_stock_quantity := v_input.quantity;
    else
      v_actual_stock_quantity := public.nfos_convert_weight(
        v_input.quantity,
        v_input.unit,
        v_item.stocking_unit
      );
    end if;

    if v_recipe_input.is_base then
      v_expected_quantity := v_actual_stock_quantity;
    elsif v_recipe_input.calculation_method='percent_of_base_weight' then
      v_expected_quantity := public.nfos_convert_weight(
        v_base_entered_quantity,
        v_base_entered_unit,
        v_item.stocking_unit
      ) * v_recipe_input.rate_percent / 100;
    else
      v_expected_quantity := v_recipe_input.quantity * v_base_in_basis / v_recipe.basis_quantity;
    end if;

    if v_item.track_lots and v_input.lot_id is null then
      raise exception 'Lot selection is required for tracked item %.', v_item.name;
    end if;

    if v_input.lot_id is not null then
      select * into v_lot
      from public.nfos_lots
      where id=v_input.lot_id and item_id=v_item.id
      for update;

      if v_lot.id is null then raise exception 'Selected lot does not belong to %.',v_item.name; end if;
      if v_lot.status not in ('available','depleted') then
        raise exception 'Lot % is not available for production.',v_lot.lot_code;
      end if;
    end if;

    select coalesce(sum(z.delta),0)
    into v_available
    from (
      select tx.quantity as delta
      from public.nfos_inventory_transactions tx
      where tx.item_id=v_item.id
        and tx.to_location_id=v_input.location_id
        and (v_input.lot_id is null or tx.lot_id=v_input.lot_id)
      union all
      select -tx.quantity as delta
      from public.nfos_inventory_transactions tx
      where tx.item_id=v_item.id
        and tx.from_location_id=v_input.location_id
        and (v_input.lot_id is null or tx.lot_id=v_input.lot_id)
    ) z;

    if v_available < v_actual_stock_quantity then
      raise exception 'Insufficient % inventory. Required %, available %.',
        v_item.name,v_actual_stock_quantity,v_available;
    end if;

    v_tx := public.nfos_record_inventory_movement(
      v_item.id,
      v_actual_stock_quantity,
      v_input.location_id,
      null,
      'production_consume',
      v_input.lot_id,
      'production_batch',
      p_batch_id::text,
      null,
      coalesce(nullif(btrim(v_input.notes),''),'Consumed by ' || v_batch.batch_code),
      now(),
      'production'
    );

    insert into public.nfos_batch_inputs(
      batch_id,recipe_input_id,item_id,lot_id,location_id,
      quantity,unit,entered_quantity,entered_unit,expected_quantity,variance_quantity,
      inventory_transaction_id,notes
    )
    values(
      p_batch_id,v_recipe_input.id,v_item.id,v_input.lot_id,v_input.location_id,
      v_actual_stock_quantity,v_item.stocking_unit,
      v_input.quantity,v_input.unit,
      v_expected_quantity,
      (v_actual_stock_quantity-v_expected_quantity),
      v_tx,nullif(btrim(v_input.notes),'')
    );

    perform public.nfos_refresh_lot_status(v_input.lot_id);
    v_input_count := v_input_count + 1;
  end loop;

  -- Automatically consume packaging BOM components for the finished outputs.
  if coalesce(p_include_packaging_bom,true) then
    for v_pack in
      select
        bom.component_item_id as item_id,
        sum(bom.quantity_per_unit * x.quantity)::numeric as quantity
      from jsonb_to_recordset(p_outputs)
        as x(item_id uuid,location_id uuid,quantity numeric,lot_code text,notes text)
      join public.nfos_sku_bom_items bom on bom.finished_item_id=x.item_id
      where bom.required
      group by bom.component_item_id
    loop
      select * into v_item
      from public.nfos_items
      where id=v_pack.item_id
      for update;

      if v_item.id is null then raise exception 'Packaging BOM component not found.'; end if;
      if v_item.track_lots then
        raise exception 'Tracked packaging item % must be entered explicitly with a lot.',v_item.name;
      end if;

      select coalesce(sum(z.delta),0)
      into v_available
      from (
        select tx.quantity as delta
        from public.nfos_inventory_transactions tx
        where tx.item_id=v_pack.item_id
          and tx.to_location_id=v_batch.production_location_id
        union all
        select -tx.quantity as delta
        from public.nfos_inventory_transactions tx
        where tx.item_id=v_pack.item_id
          and tx.from_location_id=v_batch.production_location_id
      ) z;

      if v_available < v_pack.quantity then
        raise exception 'Insufficient % packaging. Required %, available %.',
          v_item.name,v_pack.quantity,v_available;
      end if;

      v_tx := public.nfos_record_inventory_movement(
        v_pack.item_id,v_pack.quantity,v_batch.production_location_id,null,
        'production_consume',null,'production_batch',p_batch_id::text,null,
        'Packaging BOM consumed by ' || v_batch.batch_code,now(),'production_bom'
      );

      insert into public.nfos_batch_inputs(
        batch_id,item_id,lot_id,location_id,quantity,unit,
        entered_quantity,entered_unit,expected_quantity,variance_quantity,
        inventory_transaction_id,notes
      )
      values(
        p_batch_id,v_pack.item_id,null,v_batch.production_location_id,
        v_pack.quantity,v_item.stocking_unit,
        v_pack.quantity,v_item.stocking_unit,v_pack.quantity,0,
        v_tx,'Auto-consumed from packaging BOM.'
      );

      v_input_count := v_input_count + 1;
    end loop;
  end if;

  -- Create finished lots and receive finished goods.
  for v_output in
    select
      x.item_id::uuid as item_id,
      coalesce(x.location_id::uuid,v_batch.production_location_id) as location_id,
      x.quantity::numeric as quantity,
      nullif(btrim(x.lot_code),'') as lot_code,
      x.notes
    from jsonb_to_recordset(p_outputs)
      as x(item_id text,location_id text,quantity numeric,lot_code text,notes text)
  loop
    if v_output.quantity is null or v_output.quantity <= 0 then
      raise exception 'Every output quantity must be greater than zero.';
    end if;

    select * into v_item
    from public.nfos_items
    where id=v_output.item_id
    for update;

    if v_item.id is null then raise exception 'Output item not found.'; end if;
    if v_item.item_type <> 'finished_good' then raise exception 'Production outputs must be finished goods.'; end if;

    if v_recipe.legacy_flavor_id is not null
       and v_item.legacy_flavor_id is distinct from v_recipe.legacy_flavor_id then
      raise exception 'Output % does not match the recipe flavor.',v_item.name;
    end if;

    v_location := coalesce(v_output.location_id,v_batch.production_location_id);
    if not exists(select 1 from public.nfos_locations where id=v_location and active) then
      raise exception 'Output location is invalid.';
    end if;

    v_output_lot_code := coalesce(v_output.lot_code,v_batch.batch_code);

    insert into public.nfos_lots(
      item_id,lot_code,received_at,received_quantity,status,notes,production_date
    )
    values(
      v_output.item_id,v_output_lot_code,now(),v_output.quantity,
      'available','Finished by production batch ' || v_batch.batch_code,(now() at time zone 'America/Detroit')::date
    )
    on conflict(item_id,lot_code) do update
    set
      received_quantity=coalesce(public.nfos_lots.received_quantity,0)+excluded.received_quantity,
      status='available',
      notes=coalesce(public.nfos_lots.notes,excluded.notes),
      updated_at=now()
    returning id into v_output_lot;

    v_tx := public.nfos_record_inventory_movement(
      v_output.item_id,v_output.quantity,null,v_location,
      'production_output',v_output_lot,'production_batch',p_batch_id::text,null,
      coalesce(nullif(btrim(v_output.notes),''),'Finished by ' || v_batch.batch_code),
      now(),'production'
    );

    insert into public.nfos_batch_outputs(
      batch_id,item_id,lot_id,location_id,quantity,unit,
      inventory_transaction_id,notes
    )
    values(
      p_batch_id,v_output.item_id,v_output_lot,v_location,
      v_output.quantity,v_item.stocking_unit,v_tx,nullif(btrim(v_output.notes),'')
    );

    v_output_count := v_output_count + 1;
  end loop;

  update public.nfos_production_batches
  set
    status='completed',
    quality_status='passed',
    actual_bulk_yield=coalesce(p_actual_bulk_yield,v_batch.planned_quantity),
    yield_unit=coalesce(nullif(btrim(p_yield_unit),''),v_batch.planned_unit),
    completed_at=now(),
    completed_by=auth.uid(),
    notes=concat_ws(E'\n',nullif(notes,''),nullif(btrim(p_notes),''))
  where id=p_batch_id;

  if v_batch.production_order_id is not null then
    select * into v_order
    from public.nfos_production_orders
    where id=v_batch.production_order_id
    for update;

    select coalesce(sum(actual_bulk_yield),0)
    into v_completed_yield
    from public.nfos_production_batches
    where production_order_id=v_batch.production_order_id
      and status='completed'
      and yield_unit=v_order.planned_unit;

    update public.nfos_production_orders
    set status=case when v_completed_yield >= planned_quantity then 'completed' else 'in_progress' end
    where id=v_batch.production_order_id;
  end if;

  return jsonb_build_object(
    'batch_id',p_batch_id,
    'batch_code',v_batch.batch_code,
    'status','completed',
    'inputs_recorded',v_input_count,
    'outputs_recorded',v_output_count
  );
end;
$function$;

