CREATE OR REPLACE FUNCTION public.nf_holiday_collection_discount_cents(p_items jsonb)
RETURNS integer
LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path TO ''
AS $$
  SELECT (coalesce(sum((i->>'qty')::integer),0)::integer / 2) * 500
  FROM pg_catalog.jsonb_array_elements(p_items) i
  WHERE i->>'size_id' IN ('gift-collection-tea','gift-collection-coffee','gift-collection-bbq','gift-collection-sweet-heat')
$$;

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
          or coalesce(i->>'tin_assortment','') not in ('Cozy Christmas Tin','Tea Lover’s Tin','Sweet Heat Tin','Holiday Honey Assortment')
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

  -- Online 13 oz holiday bear sets require a complete gift presentation.
  if exists (
    select 1 from jsonb_array_elements(p_items) i
    where i->>'size_id' = 'gift-bear-13oz' and (
      coalesce(i->>'bear_mug','') not in ('Red','Green')
      or coalesce(i->>'bear_bow','') not in ('White','Gold','Red','Green')
      or coalesce(i->>'bear_ribbon','') not in ('Red','Gold')
      or i->>'type' is distinct from 'regular'
      or not exists (select 1 from public.flavors f where f.id=(i->>'flavor_id')::uuid and lower(btrim(f.name))='original')
    )
  ) then raise exception 'Please select the mug, bow and ribbon for your 13 oz holiday bear.'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) i
    where (i ? 'bear_mug' or i ? 'bear_bow' or i ? 'bear_ribbon') and i->>'size_id' is distinct from 'gift-bear-13oz'
  ) then raise exception 'Holiday bear gift options only apply to the 13 oz gift.'; end if;

  -- 5.5 oz snow globe gift: counted globe SKU and approved card.
  if exists (select 1 from jsonb_array_elements(p_items) i where i->>'size_id' like 'gift-globe-%') then
    if exists (
      select 1 from jsonb_array_elements(p_items) i
      where i->>'size_id' like 'gift-globe-%' and (
        i->>'size_id' not in ('gift-globe-snowman','gift-globe-gingerbread','gift-globe-dog','gift-globe-santa','gift-globe-nutcracker')
        or coalesce(i->>'globe_card','') not in ('Peace','Merry Christmas','Merry and Bright','Gold Bow')
        or i->>'type' is distinct from 'regular'
        or coalesce(i->>'qty','') !~ '^[1-9][0-9]*$'
        or i ? 'gift_box' or i ? 'bear_pair'
        or not exists (select 1 from public.flavors f where f.id=(i->>'flavor_id')::uuid and lower(btrim(f.name))='original')
      )
    ) then raise exception 'Please choose a valid snow globe and holiday card.'; end if;
    v_has_gift_box := true;
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) i where i ? 'globe_card' and coalesce(i->>'size_id','') not like 'gift-globe-%') then
    raise exception 'Card choices only apply to snow globe honey gifts.';
  end if;

  -- Counted holiday honey collection SKUs: fixed-price assortments, no presentation options.
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_items) i
    WHERE i->>'size_id' LIKE 'gift-collection-%' AND (
      i->>'size_id' NOT IN ('gift-collection-tea','gift-collection-coffee','gift-collection-bbq','gift-collection-sweet-heat')
      OR i->>'type' IS DISTINCT FROM 'regular'
      OR coalesce(i->>'qty','') !~ '^[1-9][0-9]*$'
      OR i ? 'gift_box' OR i ? 'bear_pair' OR i ? 'tin_assortment' OR i ? 'tin_container' OR i ? 'globe_card'
      OR NOT EXISTS (SELECT 1 FROM public.flavors f WHERE f.id=(i->>'flavor_id')::uuid AND lower(btrim(f.name))='original' AND f.active IS TRUE)
      OR NOT EXISTS (SELECT 1 FROM public.sizes s WHERE s.id=i->>'size_id' AND s.price_cents=3000)
    )
  ) THEN RAISE EXCEPTION 'Invalid holiday honey collection selection.'; END IF;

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
    if (v_req.size_id like 'gift-globe-%' OR v_req.size_id IN ('gift-collection-tea','gift-collection-coffee','gift-collection-bbq','gift-collection-sweet-heat')) and v_stock.on_hand is null then
      raise exception 'Gift inventory is unavailable.';
    end if;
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
    + v_loose * (select price_cents from sizes where id = v_bundle_size)
    - public.nf_holiday_collection_discount_cents(p_items);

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
    CASE WHEN item->>'size_id' IN ('gift-collection-tea','gift-collection-coffee','gift-collection-bbq','gift-collection-sweet-heat') THEN 'Assorted Michigan Raw Honey' ELSE (select name from flavors where id = (item->>'flavor_id')::uuid) END,
    item->>'size_id',
    (select label from sizes where id = item->>'size_id') || case when item ? 'bear_pair' then ' · Raw + Cranberry Bundle' when item->'gift_box' = 'true'::jsonb then ' with Gift Box' else '' end ||
      case when item ? 'tin_assortment'
        then ' · ' || (item->>'tin_assortment') || ' · ' || (item->>'tin_container')
        else '' end ||
      case when item->>'size_id' = 'gift-bear-13oz'
        then ' · ' || (item->>'bear_mug') || ' mug · ' || (item->>'bear_bow') || ' bow · ' || (item->>'bear_ribbon') || ' ribbon'
        else '' end ||
      case when item->>'size_id' like 'gift-globe-%' then ' · ' || (item->>'globe_card') || ' card' else '' end,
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

-- Initial confirmed counts: 7 Tea, 6 Coffee, 7 BBQ, 5 Sweet Heat.
INSERT INTO public.sizes (id,label,price_cents,sort) VALUES
 ('gift-collection-tea','Tea Lovers Holiday Collection (6 x 2 oz)',3000,870),
 ('gift-collection-coffee','Coffee Lovers Holiday Collection (6 x 2 oz)',3000,871),
 ('gift-collection-bbq','BBQ Lovers Holiday Collection (6 x 2 oz)',3000,872),
 ('gift-collection-sweet-heat','Sweet Heat Holiday Collection (6 x 2 oz)',3000,873)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.stock (flavor_id,size_id,type,in_stock,on_hand)
SELECT f.id,v.size_id,'regular'::public.honey_type,v.quantity>0,v.quantity
FROM public.flavors f
CROSS JOIN (VALUES ('gift-collection-tea',7),('gift-collection-coffee',6),('gift-collection-bbq',7),('gift-collection-sweet-heat',5)) v(size_id,quantity)
WHERE lower(btrim(f.name))='original' AND f.active IS TRUE
ON CONFLICT (flavor_id,size_id,type) DO NOTHING;
