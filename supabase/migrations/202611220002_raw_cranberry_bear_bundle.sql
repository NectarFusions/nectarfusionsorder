do $guard$ begin
  if (select md5(prosrc) from pg_proc where oid='public.place_order(jsonb,fulfil_kind,text,text,text,text,text,text,date,uuid)'::regprocedure) <> '467681cf59d919ca4eedcdc86e3b3816' then raise exception 'Order function changed. Review migration before applying.'; end if;
end $guard$;
CREATE OR REPLACE FUNCTION public.place_order(p_items jsonb, p_method fulfil_kind, p_name text, p_phone text, p_email text, p_address text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_zip text DEFAULT NULL::text, p_day date DEFAULT NULL::date, p_market_date_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(order_no text, token uuid, total_cents integer, requires_prepay boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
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
begin
  if btrim(coalesce(p_name,''))  = '' then raise exception 'Name is required';  end if;
  if btrim(coalesce(p_phone,'')) = '' then raise exception 'Phone is required'; end if;
  if btrim(coalesce(p_email,'')) = '' then raise exception 'Email is required'; end if;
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

  -- Lock each requested inventory row in a stable order.
  -- This prevents two customers from buying the same final jar.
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

    if not found or not coalesce(v_stock.in_stock, false) then
      raise exception 'One of those jars just sold out. Please refresh.';
    end if;

    -- NULL on_hand preserves legacy "unlimited/not counted yet" rows.
    -- Once an Admin enters a number, exact quantity enforcement begins.
    if v_stock.on_hand is not null and v_stock.on_hand < v_req.qty then
      raise exception 'Only % of one selected jar remain. Please refresh your cart.', v_stock.on_hand;
    end if;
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
    if p_market_date_id is null then raise exception 'Pick a market'; end if;
    if not exists (select 1 from market_dates m where m.id = p_market_date_id and m.day >= current_date) then
      raise exception 'That market has passed';
    end if;
    v_fee := 0;
  end if;

  select c.flagged into v_flagged from customers c where c.phone = btrim(p_phone);

  insert into customers (phone, email, name)
  values (btrim(p_phone), btrim(p_email), btrim(p_name))
  on conflict (phone) do update set email = excluded.email, name = excluded.name
  returning id into v_cust;

  v_prepay := (p_method in ('delivery','ship')) or (p_method = 'market' and coalesce(v_flagged,false));

  insert into orders (
    order_no, customer_id, method, subtotal_cents, fee_cents, total_cents,
    market_date_id, zone_id, delivery_day, name, phone, email, address, notes, requires_prepay
  ) values (
    next_order_no(), v_cust, p_method, v_subtotal, v_fee, v_subtotal + v_fee,
    p_market_date_id, v_zone.id, p_day,
    btrim(p_name), btrim(p_phone), btrim(p_email), p_address, p_notes, v_prepay
  ) returning * into v_order;

  insert into order_items (order_id, flavor_id, flavor_name, size_id, size_label, type, qty, unit_cents)
  select
    v_order.id,
    (item->>'flavor_id')::uuid,
    (select name from flavors where id = (item->>'flavor_id')::uuid),
    item->>'size_id',
    (select label from sizes where id = item->>'size_id') || case when item ? 'bear_pair' then ' · Raw + Cranberry Bundle' when item->'gift_box' = 'true'::jsonb then ' with Gift Box' else '' end,
    (item->>'type')::honey_type,
    (item->>'qty')::int,
    case when item->>'bear_pair' = 'raw' then 1950 when item->>'bear_pair' = 'cranberry' then 1949 when item->>'size_id' = 'gift-bear-6oz' and item->'gift_box' = 'true'::jsonb then 2899 else (select price_cents from sizes where id = item->>'size_id') end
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
        else (on_hand - v_req.qty) > 0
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
$function$
;
