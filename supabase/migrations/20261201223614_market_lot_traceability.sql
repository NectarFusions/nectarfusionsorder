alter table public.order_items add column if not exists market_lot_id uuid references public.nfos_lots(id);
create or replace function nfos_private.post_scanned_market_lot(p_order_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v record; loc record; remaining numeric; alloc numeric; available numeric;
begin
 for v in select oi.id,oi.qty,oi.market_lot_id,l.item_id,l.status,o.order_no,o.paid_at from public.order_items oi join public.orders o on o.id=oi.order_id join public.nfos_lots l on l.id=oi.market_lot_id where o.id=p_order_id and o.paid and oi.market_lot_id is not null loop
  perform pg_advisory_xact_lock(hashtext(v.market_lot_id::text));
  if exists(select 1 from public.nfos_inventory_transactions t where t.reference_type='consumer_order' and t.reference_id=v.id::text and t.movement_type='sale') then continue; end if;
  select coalesce(sum(b.on_hand),0) into available from public.nfos_lot_balances b join public.nfos_locations k on k.id=b.location_id where b.lot_id=v.market_lot_id and b.on_hand>0 and k.active and k.counts_as_company_inventory;
  if v.status not in ('available','depleted') or available<v.qty then
    perform nfos_private.channel_inventory_exception('consumer_order',v.order_no,v.id::text,v.item_id,v.qty,'Scanned lot requires reconciliation: '||v.market_lot_id::text||'; recorded available quantity '||available);
    continue;
  end if;
  remaining:=v.qty;
  for loc in select b.location_id,b.on_hand from public.nfos_lot_balances b join public.nfos_locations k on k.id=b.location_id where b.lot_id=v.market_lot_id and b.on_hand>0 and k.active and k.counts_as_company_inventory order by (k.location_type='market') desc,b.location_id loop
   exit when remaining<=0;
   alloc:=least(remaining,loc.on_hand);
   insert into public.nfos_inventory_transactions(occurred_at,item_id,lot_id,quantity,from_location_id,movement_type,reference_type,reference_id,source,notes)
   values(coalesce(v.paid_at,now()),v.item_id,v.market_lot_id,alloc,loc.location_id,'sale','consumer_order',v.id::text,'channel_auto',v.order_no||' · Scanned market lot');
   remaining:=remaining-alloc;
  end loop;
  perform nfos_private.refresh_lot_status(v.market_lot_id);
  perform nfos_private.sync_item_to_legacy_stock(v.item_id);
  perform nfos_private.resolve_channel_inventory_exception('consumer_order',v.id::text,'Posted exact scanned market lot.');
 end loop;
end;$$;
revoke all on function nfos_private.post_scanned_market_lot(uuid) from public,anon,authenticated;
create or replace function nfos_private.market_lot_paid_trigger() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.paid and not old.paid and new.method::text='market' then perform nfos_private.post_scanned_market_lot(new.id); end if;
 return new;
end;$$;
revoke all on function nfos_private.market_lot_paid_trigger() from public,anon,authenticated;
drop trigger if exists nfos_market_lot_paid on public.orders;
create trigger nfos_market_lot_paid after update of paid on public.orders for each row execute function nfos_private.market_lot_paid_trigger();
create or replace function nfos_private.sync_consumer_order_inventory_trigger() returns trigger language plpgsql security definer set search_path='' as $$
declare v_line record; v_item uuid;
begin
 if new.status::text='done' and new.fulfilled_at is not null and (old.status::text is distinct from new.status::text or old.fulfilled_at is distinct from new.fulfilled_at) then
  if new.paid then perform nfos_private.post_scanned_market_lot(new.id); end if;
  for v_line in select oi.* from public.order_items oi where oi.order_id=new.id and oi.item_kind='honey' and oi.market_lot_id is null loop
   v_item:=nfos_private.map_finished_item(v_line.flavor_id,v_line.size_id,v_line.type::text);
   if v_item is null then perform nfos_private.channel_inventory_exception('consumer_order',new.order_no,v_line.id::text,null,v_line.qty,format('Could not map %s / %s / %s to an NFOS finished-good SKU.',v_line.flavor_name,v_line.size_id,v_line.type::text));
   else perform nfos_private.consume_external_sale_fifo('consumer_order',new.order_no,v_line.id::text,v_item,v_line.qty,new.fulfilled_at,'Fulfilled consumer order'); end if;
  end loop;
 end if;
 return new;
end;$$;
CREATE OR REPLACE FUNCTION public.place_market_scan_order(p_items jsonb, p_request_id uuid, p_market_date_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(order_no text, token uuid, total_cents integer, requires_prepay boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  p_method fulfil_kind := 'market';
  p_address text := null;
  p_zip text := null;
  p_day date := null;
  v_bundle      jsonb := (select value from settings where key = 'bundle');
  v_free_ship   int   := ((select value from settings where key='shipping')->>'free_over_cents')::int;
  v_zone        zones%rowtype;
  v_subtotal    int := 0;
  v_fee         int := 0;
  v_bundle_qty  int := 0;
  v_bundles     int := 0;
  v_loose       int := 0;
  v_bundle_size text := v_bundle->>'size_id';
  v_bundle_cnt  int  := (v_bundle->>'count')::int;
  v_bundle_px   int  := (v_bundle->>'price_cents')::int;
  v_cust        uuid;
  v_flagged     boolean := false;
  v_prepay      boolean := false;
  v_order       orders%rowtype;
  v_item        jsonb;
  v_req         record;
  v_stock       stock%rowtype;
  v_has_gift_box boolean := false;
  v_stock_before jsonb := '{}'::jsonb;
begin
  if p_request_id is null then raise exception 'Missing checkout request'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_request_id::text, 0));
  select * into v_order from orders o where o.token=p_request_id;
  if found then
    if v_order.method <> 'market' or coalesce(v_order.notes,'') <> '[NF_IN_PERSON_MARKET]' then raise exception 'Invalid checkout request'; end if;
    return query select v_order.order_no,v_order.token,v_order.total_cents,v_order.requires_prepay;
    return;
  end if;
  if p_market_date_id is not null and not exists (
    select 1 from public.nfos_market_sessions m where m.market_date_id=p_market_date_id and m.status='open'
      and m.market_day=(now() at time zone 'America/Detroit')::date
  ) then raise exception 'That market session is no longer open'; end if;
  if p_market_date_id is null and exists (
    select 1 from public.nfos_market_sessions m where m.market_date_id is not null and m.status='open'
      and m.market_day=(now() at time zone 'America/Detroit')::date
  ) then raise exception 'Select your active market'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)>50 then raise exception 'Invalid cart'; end if;
  if exists (select 1 from jsonb_array_elements(p_items) i
    left join public.flavors f on f.id=(i->>'flavor_id')::uuid
    where f.id is null or f.active is false or coalesce(i->>'qty','') !~ '^[1-9][0-9]?$'
      or coalesce(i->>'size_id','') not in ('4oz','7oz','1lb','gift-bear-6oz','gift-bear-13oz','gift-tin-red-tartan','gift-tin-winter-holly','gift-tin-candy-cane-green')
      or coalesce(i->>'type','') not in ('regular','spun')
      or (i ? 'market_scanned' and (i->'market_scanned' is distinct from 'true'::jsonb or (i->>'size_id') not in ('4oz','7oz','1lb','gift-bear-6oz','gift-bear-13oz')))
      or ((i->>'size_id') like 'gift-%' and i->>'type' <> 'regular')
      or ((i->>'size_id')='gift-bear-6oz' and not (coalesce(i->'gift_box','false'::jsonb)='true'::jsonb or i ? 'bear_pair'))
      or (i ? 'market_bear_gift' and ((i->>'size_id') <> 'gift-bear-13oz' or i->'market_bear_gift' is distinct from 'true'::jsonb))
      or ((i->>'size_id')='gift-bear-13oz' and lower(btrim(f.name)) <> 'original')
      or ((i->>'size_id')='gift-bear-6oz' and lower(btrim(f.name)) not in ('original','wild cranberry'))
  ) then raise exception 'Invalid market cart item'; end if;
  if exists (select 1 from jsonb_array_elements(p_items) i where i ? 'lot_id' and not exists (select 1 from public.nfos_lots l join public.nfos_items f on f.id=l.item_id where l.id=(i->>'lot_id')::uuid and f.active and f.item_type='finished_good' and f.legacy_flavor_id=(i->>'flavor_id')::uuid and f.legacy_size_id=i->>'size_id' and coalesce(f.legacy_texture,'regular')=i->>'type' and l.status in ('available','depleted'))) then raise exception 'Scanned lot is restricted or does not match the selected product'; end if;
  if jsonb_array_length(coalesce(p_items,'[]'::jsonb)) = 0 then raise exception 'Your cart is empty'; end if;

  -- Boxed and plain bears draw from the same counted inventory.
  if exists (select 1 from jsonb_array_elements(p_items) i where i->'gift_box' = 'true'::jsonb) then
    if exists (select 1 from jsonb_array_elements(p_items) i
      where coalesce(i->>'qty','') !~ '^[1-9][0-9]*$'
        or (i->'gift_box' = 'true'::jsonb and
            (i->>'size_id' is distinct from 'gift-bear-6oz' or i->>'type' is distinct from 'regular'))) then
      raise exception 'Invalid gift box selection or quantity.';
    end if;
    v_has_gift_box := true;
  end if;

  -- Validate both components before applying the pair price or shipping offer.
  if exists (select 1 from jsonb_array_elements(p_items) i where i ? 'bear_pair') then
    if exists (
      select 1 from jsonb_array_elements(p_items) i
      left join flavors f on f.id = (i->>'flavor_id')::uuid
      where coalesce(i->>'qty','') !~ '^[1-9][0-9]*$'
        or (i ? 'bear_pair' and (
          i->>'size_id' is distinct from 'gift-bear-6oz' or i->>'type' is distinct from 'regular'
          or i->'gift_box' = 'true'::jsonb
          or coalesce(i->>'bear_pair','') not in ('raw','cranberry')
          or lower(trim(f.name)) is distinct from
             case i->>'bear_pair' when 'raw' then 'original' when 'cranberry' then 'wild cranberry' end
        ))
    ) or (select sum(case i->>'bear_pair' when 'raw' then (i->>'qty')::int
                        when 'cranberry' then -(i->>'qty')::int else 0 end)
          from jsonb_array_elements(p_items) i) <> 0 then
      raise exception 'Each bear bundle requires one raw and one cranberry 6 oz bear.';
    end if;
    v_has_gift_box := true;
  end if;


  -- nf-holiday-tin-cart-v1: exact tin sizes, assortments and container choices.
  if exists (select 1 from jsonb_array_elements(p_items) i
    where (i->>'size_id') in ('gift-tin-red-tartan','gift-tin-winter-holly','gift-tin-candy-cane-green')) then
    if exists (
      select 1 from jsonb_array_elements(p_items) i
      left join public.flavors f on f.id=(i->>'flavor_id')::uuid
      where (i->>'size_id') in ('gift-tin-red-tartan','gift-tin-winter-holly','gift-tin-candy-cane-green')
        and (
          i->>'type' is distinct from 'regular'
          or lower(btrim(f.name)) is distinct from 'original'
          or coalesce(i->>'tin_assortment','') not in ('Holiday Honey Assortment','Cozy Christmas Tin','Tea Lover’s Tin','Sweet Heat Tin')
          or coalesce(i->>'tin_container','') not in ('2 oz glass hexagon jars','2 oz plastic bears')
          or i ? 'gift_box' or i ? 'bear_pair'
          or coalesce(i->>'qty','') !~ '^[1-9][0-9]*$'
        )
    ) then raise exception 'Invalid holiday gift tin selection'; end if;
    v_has_gift_box := true;
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) i
    where (i ? 'tin_assortment' or i ? 'tin_container')
      and coalesce(i->>'size_id','') not in
        ('gift-tin-red-tartan','gift-tin-winter-holly','gift-tin-candy-cane-green')) then
    raise exception 'Tin options only allowed with a holiday gift tin';
  end if;

  -- Lock each requested inventory row in a stable order.
  -- This prevents two customers from buying the same final jar.
  for v_req in
    select
      (x.flavor_id)::uuid as flavor_id,
      x.size_id,
      (x.type)::honey_type as type,
      sum(x.qty)::int as qty,
      sum(case when x.market_scanned is true then 0 else x.qty end)::int as normal_qty
    from jsonb_to_recordset(p_items) as x(
      flavor_id text,
      size_id text,
      type text,
      qty int,
      market_scanned boolean
    )
    group by x.flavor_id, x.size_id, x.type
    order by x.flavor_id, x.size_id, x.type
  loop
    if v_req.qty is null or v_req.qty <= 0 then
      raise exception 'Jar quantities must be greater than zero.';
    end if;

    select *
      into v_stock
    from stock s
    where s.flavor_id = v_req.flavor_id
      and s.size_id = v_req.size_id
      and s.type = v_req.type
    for update;

    if not found then raise exception 'This product size is not configured.'; end if;
    if v_req.normal_qty > 0 and (not v_stock.in_stock or (v_stock.on_hand is not null and v_stock.on_hand < v_req.normal_qty)) then
      raise exception 'One of those jars just sold out. Please refresh.';
    end if;
    -- A recognized market scan represents an item physically selected by the buyer.
    -- Preserve original availability for cancellation and record counted discrepancies.
    v_stock_before := v_stock_before || jsonb_build_object(v_req.flavor_id::text || '|' || v_req.size_id || '|' || v_req.type::text, v_stock.in_stock);
  end loop;

  -- Preserve existing price calculation.
  for v_item in select * from jsonb_array_elements(p_items) loop
    if (v_item->>'size_id') = v_bundle_size then
      v_bundle_qty := v_bundle_qty + (v_item->>'qty')::int;
    else
      v_subtotal := v_subtotal
        + (v_item->>'qty')::int * case when v_item->>'bear_pair' = 'raw' then 1950 when v_item->>'bear_pair' = 'cranberry' then 1949 when v_item->>'size_id' = 'gift-bear-6oz' and v_item->'gift_box' = 'true'::jsonb then 2899 else (select price_cents from sizes where id = v_item->>'size_id') end;
    end if;
  end loop;

  v_bundles  := v_bundle_qty / v_bundle_cnt;
  v_loose    := v_bundle_qty % v_bundle_cnt;
  v_subtotal := v_subtotal
    + v_bundles * v_bundle_px
    + v_loose * (select price_cents from sizes where id = v_bundle_size);

  if p_method = 'delivery' then
    select * into v_zone from zones z where p_zip = any(z.zips);
    if v_zone.id is null then raise exception 'We do not deliver to %', p_zip; end if;
    if v_subtotal < v_zone.minimum_cents then
      raise exception 'Delivery minimum for % is $%', v_zone.name, (v_zone.minimum_cents/100.0);
    end if;
    if p_day is null then raise exception 'Pick a delivery day'; end if;
    if p_day < current_date then raise exception 'That day has passed'; end if;
    if not (extract(dow from p_day)::int = any(v_zone.days)) then
      raise exception 'We do not deliver to % on that day', v_zone.name;
    end if;
    if exists (select 1 from blocked_dates b where b.day = p_day) then
      raise exception 'We are not delivering that day';
    end if;
    if btrim(coalesce(p_address,'')) = '' then raise exception 'Address is required'; end if;
    v_fee := case when v_subtotal >= v_zone.free_over_cents then 0 else v_zone.fee_cents end;

  elsif p_method = 'ship' then
    if btrim(coalesce(p_address,'')) = '' then raise exception 'Address is required'; end if;
    if not v_has_gift_box and v_subtotal < v_free_ship and not coalesce(
      ((select value from settings where key='shipping')->>'small_order_enabled')::boolean, false
    ) then
      raise exception 'Shipping is only offered on orders over $%', (v_free_ship/100.0);
    end if;
    v_fee := public.michigan_shipping_fee_cents(p_items, v_subtotal, v_free_ship, p_zip);
    if v_has_gift_box then v_fee := 0; end if;

  elsif p_method = 'market' then
    -- In-person QR sales are allowed without a scheduled pickup appointment.
    v_fee := 0;
  end if;

  insert into orders (
    token, order_no, customer_id, method, subtotal_cents, fee_cents, total_cents,
    market_date_id, name, phone, email, notes, requires_prepay, market_scan_stock_before
  ) values (
    p_request_id, next_order_no(), null, 'market', v_subtotal, 0, v_subtotal,
    p_market_date_id, 'In-person market customer', '', '', '[NF_IN_PERSON_MARKET]', true, v_stock_before
  ) returning * into v_order;

  insert into order_items (order_id, flavor_id, flavor_name, size_id, size_label, type, qty, unit_cents, market_lot_id)
  select
    v_order.id,
    (item->>'flavor_id')::uuid,
    (select name from flavors where id = (item->>'flavor_id')::uuid),
    item->>'size_id',
    (select label from sizes where id = item->>'size_id') || case when item ? 'bear_pair' then ' · Raw + Cranberry Bundle' when item->'gift_box' = 'true'::jsonb then ' with Gift Box' when item->'market_bear_gift' = 'true'::jsonb then ' Gift Set' else '' end ||
      case when item ? 'tin_assortment'
        then ' · ' || (item->>'tin_assortment') || ' · ' || (item->>'tin_container')
        else '' end,
    (item->>'type')::honey_type,
    (item->>'qty')::int,
    case when item->>'bear_pair' = 'raw' then 1950 when item->>'bear_pair' = 'cranberry' then 1949 when item->>'size_id' = 'gift-bear-6oz' and item->'gift_box' = 'true'::jsonb then 2899 else (select price_cents from sizes where id = item->>'size_id') end,
    nullif(item->>'lot_id','')::uuid
  from jsonb_array_elements(p_items) as item;

  -- Deduct exact counted inventory. NULL quantities remain uncounted/legacy.
  for v_req in
    select
      (x.flavor_id)::uuid as flavor_id,
      x.size_id,
      (x.type)::honey_type as type,
      sum(x.qty)::int as qty
    from jsonb_to_recordset(p_items) as x(
      flavor_id text,
      size_id text,
      type text,
      qty int
    )
    group by x.flavor_id, x.size_id, x.type
  loop
    update stock
    set
      on_hand = case
        when on_hand is null then null
        else on_hand - v_req.qty
      end,
      in_stock = case
        when on_hand is null then in_stock
        else in_stock and (on_hand - v_req.qty) > 0
      end
    where flavor_id = v_req.flavor_id
      and size_id = v_req.size_id
      and type = v_req.type;
  end loop;

  update orders
  set inventory_committed_at = now()
  where id = v_order.id;

  return query
  select v_order.order_no, v_order.token, v_order.total_cents, v_order.requires_prepay;
end
$function$;
revoke all on function public.place_market_scan_order(jsonb,uuid,uuid) from public, anon, authenticated;
grant execute on function public.place_market_scan_order(jsonb,uuid,uuid) to service_role;
