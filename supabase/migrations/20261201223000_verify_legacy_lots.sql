-- Convert a verified opening-stock lot in place without adjusting inventory.
alter table public.nfos_lots add column if not exists original_lot_code text;
CREATE OR REPLACE FUNCTION public.nfos_standardize_new_lot()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_name text; v_abbr text; v_prefix text; v_original text; v_code text; v_n integer:=1; v_day date;
begin
 if tg_op='UPDATE' then
   if new.lot_code is not distinct from old.lot_code then return new; end if;
   if not coalesce(public.nf_is_admin(),false) or old.lot_code not like 'LEGACY-%' or new.lot_code is not null or new.item_id is distinct from old.item_id or new.production_date is null or new.production_date>(now() at time zone 'America/Detroit')::date then
     raise exception 'Only a verified legacy lot can receive a new internal code.';
   end if;
   if not exists(select 1 from public.nfos_items where id=old.item_id and item_type='finished_good') then raise exception 'Only legacy finished products can be converted'; end if;
   new.original_lot_code:=old.lot_code;
   new.barcode_value:=old.barcode_value;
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
 if tg_op='INSERT' then new.barcode_value:=v_code; end if;
 return new;
end; $function$;
create or replace function public.nfos_verify_legacy_lot(p_lot_id uuid,p_production_date date,p_evidence text)
returns public.nfos_lots language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_lot public.nfos_lots%rowtype;
begin
 if not coalesce(public.nf_is_admin(),false) then raise exception 'Admin access required'; end if;
 if p_production_date is null or p_production_date>(now() at time zone 'America/Detroit')::date then raise exception 'Enter the verified production date'; end if;
 if nullif(btrim(p_evidence),'') is null then raise exception 'Record how the original batch was verified'; end if;
 select * into v_lot from public.nfos_lots where id=p_lot_id for update;
 if not found or v_lot.lot_code not like 'LEGACY-%' then raise exception 'This is not an unverified legacy lot'; end if;
 update public.nfos_lots set lot_code=null,production_date=p_production_date,
 notes=concat_ws(E'\n',nullif(notes,''),'Legacy batch verified by admin: '||btrim(p_evidence))
 where id=p_lot_id returning * into v_lot;
 return v_lot;
end; $$;
revoke all on function public.nfos_verify_legacy_lot(uuid,date,text) from public,anon;
grant execute on function public.nfos_verify_legacy_lot(uuid,date,text) to authenticated;
