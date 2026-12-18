-- Nationwide retail shipping with published USPS origin-486 zone groups.
-- Preserve the existing Michigan threshold and gift promotions in place_order.
-- No payment/processing fees or additional surcharges.
CREATE OR REPLACE FUNCTION public.michigan_shipping_fee_cents(p_items jsonb, p_subtotal integer, p_free_over integer, p_zip text)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  v_flat integer;
  v_zip text := btrim(coalesce(p_zip,''));
  v_zone integer;
  v_group integer;
  v_rates integer[][];
  v_small integer := 0;
  v_large integer := 0;
  v_gifts integer := 0;
  v_sets integer;
  v_n4 integer;
  v_n7 integer;
  v_n integer;
  v_tier integer;
  v_fee integer := 0;
BEGIN
  IF v_zip !~ '^[0-9]{5}$' THEN
    RAISE EXCEPTION 'Enter a valid US ZIP code.';
  END IF;
  SELECT zone INTO v_zone
  FROM (VALUES
    (5,5,5),
    (10,11,5),
    (12,12,4),
    (13,49,5),
    (50,54,4),
    (55,55,5),
    (56,57,4),
    (58,66,5),
    (67,83,4),
    (84,84,5),
    (85,89,4),
    (100,116,4),
    (117,117,5),
    (118,118,4),
    (119,119,5),
    (120,140,4),
    (141,143,3),
    (144,160,4),
    (161,161,3),
    (162,162,4),
    (163,165,3),
    (166,212,4),
    (214,217,4),
    (218,218,5),
    (219,232,4),
    (233,238,5),
    (239,268,4),
    (270,271,4),
    (272,273,5),
    (274,274,4),
    (275,285,5),
    (286,288,4),
    (289,320,5),
    (321,321,6),
    (322,326,5),
    (327,339,6),
    (341,342,6),
    (344,344,6),
    (346,347,6),
    (349,349,6),
    (350,352,5),
    (354,369,5),
    (370,373,4),
    (374,375,5),
    (376,379,4),
    (380,381,5),
    (382,382,4),
    (383,384,5),
    (385,385,4),
    (386,399,5),
    (400,418,4),
    (420,427,4),
    (430,430,3),
    (431,431,4),
    (432,436,3),
    (437,437,4),
    (438,438,3),
    (439,439,4),
    (440,449,3),
    (450,452,4),
    (453,455,3),
    (456,457,4),
    (458,458,3),
    (459,459,4),
    (460,460,3),
    (461,462,4),
    (463,469,3),
    (470,472,4),
    (473,473,3),
    (474,478,4),
    (479,479,3),
    (480,485,2),
    (486,487,1),
    (488,490,2),
    (491,491,3),
    (492,497,2),
    (498,499,3),
    (500,510,4),
    (511,511,5),
    (512,515,4),
    (516,516,5),
    (520,528,4),
    (530,532,3),
    (534,535,3),
    (537,537,3),
    (538,538,4),
    (539,539,3),
    (540,540,4),
    (541,545,3),
    (546,548,4),
    (549,549,3),
    (550,551,4),
    (553,564,4),
    (565,565,5),
    (566,566,4),
    (567,567,5),
    (570,577,5),
    (580,588,5),
    (590,597,6),
    (598,599,7),
    (600,611,3),
    (612,612,4),
    (613,613,3),
    (614,620,4),
    (622,631,4),
    (633,639,4),
    (640,641,5),
    (644,644,4),
    (645,645,5),
    (646,646,4),
    (647,649,5),
    (650,654,4),
    (655,658,5),
    (660,662,5),
    (664,678,5),
    (679,679,6),
    (680,681,5),
    (683,693,5),
    (700,701,6),
    (703,703,6),
    (704,704,5),
    (705,706,6),
    (707,707,5),
    (708,708,6),
    (710,714,5),
    (716,731,5),
    (733,733,6),
    (734,734,5),
    (735,735,6),
    (736,738,5),
    (739,739,6),
    (740,741,5),
    (743,749,5),
    (750,753,6),
    (754,756,5),
    (757,770,6),
    (772,784,6),
    (785,785,7),
    (786,797,6),
    (798,799,7),
    (800,806,6),
    (807,807,5),
    (808,816,6),
    (820,831,6),
    (832,833,7),
    (834,834,6),
    (835,838,7),
    (840,840,6),
    (841,844,7),
    (845,845,6),
    (846,847,7),
    (850,853,7),
    (855,857,7),
    (859,860,7),
    (863,865,7),
    (870,871,6),
    (873,873,7),
    (874,875,6),
    (876,876,7),
    (877,877,6),
    (878,880,7),
    (881,884,6),
    (885,885,7),
    (889,891,7),
    (893,894,7),
    (895,895,8),
    (897,897,8),
    (898,898,7),
    (900,908,8),
    (910,928,8),
    (930,961,8),
    (967,968,8),
    (970,970,7),
    (971,976,8),
    (977,979,7),
    (980,986,8),
    (988,994,7),
    (995,999,8)
  ) AS zones(first_prefix,last_prefix,zone)
  WHERE left(v_zip,3)::integer BETWEEN first_prefix AND last_prefix;
  IF v_zone IS NULL THEN
    RAISE EXCEPTION 'Shipping is available to the 50 US states and DC.';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items)=0 THEN
    RAISE EXCEPTION 'Invalid shipping cart.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_items) AS e(item)
    WHERE jsonb_typeof(item->'qty') IS DISTINCT FROM 'number'
       OR coalesce(item->>'qty','') !~ '^[1-9][0-9]{0,2}$'
  ) THEN
    RAISE EXCEPTION 'Jar quantities must be positive whole numbers (up to 999 per item).';
  END IF;
  IF p_subtotal IS NULL OR p_subtotal < 0 OR p_free_over IS NULL OR p_free_over <= 0 THEN
    RAISE EXCEPTION 'Shipping pricing is unavailable.';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_items) e(item) WHERE item->>'size_id' LIKE 'bulk-%') THEN
    RAISE EXCEPTION 'Bulk honey is available for market pickup or local delivery only.';
  END IF;
  IF v_zip ~ '^(48|49)[0-9]{3}$' THEN
    IF p_subtotal >= p_free_over THEN RETURN 0; END IF;
    SELECT (value->>'flat_fee_cents')::integer INTO v_flat FROM public.settings WHERE key='shipping';
    IF v_flat IS NULL OR v_flat < 0 OR v_flat > 10000 THEN
      RAISE EXCEPTION 'Flat shipping pricing is unavailable.';
    END IF;
    RETURN v_flat;
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_items) e(item)
    WHERE coalesce(item->>'size_id','') NOT IN ('4oz','7oz','gift-collection-tea','gift-collection-coffee','gift-collection-bbq','gift-collection-sweet-heat')
  ) THEN
    RAISE EXCEPTION 'Outside Michigan, only 4 oz jars, 7 oz jars and Holiday Honey Collections can ship.';
  END IF;
  SELECT
    coalesce(sum((item->>'qty')::integer) FILTER(WHERE item->>'size_id'='4oz'),0),
    coalesce(sum((item->>'qty')::integer) FILTER(WHERE item->>'size_id'='7oz'),0),
    coalesce(sum((item->>'qty')::integer) FILTER(WHERE item->>'size_id' IN ('gift-collection-tea','gift-collection-coffee','gift-collection-bbq','gift-collection-sweet-heat')),0)
  INTO v_small,v_large,v_gifts
  FROM jsonb_array_elements(p_items) e(item);
  v_group := CASE WHEN v_zone <= 4 THEN 1 WHEN v_zone <= 6 THEN 2 ELSE 3 END;
  v_rates := ARRAY[[895,995,1095],[995,1095,1195],[1195,1595,1795],[1295,1795,1995]];
  -- Pack up to four collections with up to three 4 oz jars; no assumed gift+7 oz fit.
  WHILE v_gifts > 0 LOOP
    v_sets := least(4,v_gifts); v_n4 := least(3,v_small);
    v_tier := CASE WHEN v_sets=1 AND v_n4=0 THEN 3 ELSE 4 END;
    v_fee := v_fee + v_rates[v_tier][v_group];
    v_gifts := v_gifts-v_sets; v_small := v_small-v_n4;
  END LOOP;
  WHILE v_large > 0 LOOP
    v_n7 := least(6,v_large); v_n4 := least(6-v_n7,v_small); v_n := v_n7+v_n4;
    v_tier := CASE WHEN v_n=1 THEN 1 WHEN v_n=2 THEN 2 WHEN v_n<=3 OR (v_n7=1 AND v_n4=3) THEN 3 ELSE 4 END;
    v_fee := v_fee + v_rates[v_tier][v_group];
    v_large := v_large-v_n7; v_small := v_small-v_n4;
  END LOOP;
  WHILE v_small > 0 LOOP
    v_n := least(8,v_small);
    v_tier := CASE WHEN v_n=1 THEN 1 WHEN v_n=2 THEN 2 WHEN v_n=3 THEN 3 ELSE 4 END;
    v_fee := v_fee + v_rates[v_tier][v_group];
    v_small := v_small-v_n;
  END LOOP;
  RETURN v_fee;
END;
$function$;
