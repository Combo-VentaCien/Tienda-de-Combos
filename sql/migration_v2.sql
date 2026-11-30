-- VENTACIEN v1 -> v2 (gestores sin login). Ejecutar UNA vez en Supabase > SQL Editor. Conserva productos, costos, combos y configuración.
create table admins(user_id uuid primary key references auth.users on delete cascade);
insert into admins select id from profiles where rol='admin' and activo;

create or replace function calcular_combo(items jsonb) returns numeric language plpgsql stable security definer set search_path=public as $$
declare c config_precios; base numeric:=0; r record; k numeric; found_p boolean; p1 numeric; p2 numeric; f numeric;
begin
  if jsonb_typeof(items)<>'array' or jsonb_array_length(items) not between 1 and 50 then raise exception 'COMBO INVALIDO'; end if;
  select * into c from config_precios where id=1;
  for r in select (e->>'producto_id')::uuid pid, (e->>'cantidad')::numeric q from jsonb_array_elements(items) e loop
    if r.q is null or r.q<=0 or r.q>1000 then raise exception 'CANTIDAD INVALIDA'; end if;
    select pc.costo_usd, true into k, found_p from productos p left join producto_costos pc on pc.producto_id=p.id
      where p.id=r.pid and p.disponible;
    if found_p is not true then raise exception 'PRODUCTO NO DISPONIBLE'; end if;
    if k is null then raise exception 'CONSULTAR ADMINISTRACIÓN'; end if;
    base := base + k*r.q;
    found_p := null;
  end loop;
  base := base + c.entrega_usd;
  f := 1 + c.zelle_pct/100;
  p1 := base*(1+c.margen_pct/100)*f;
  p2 := (base+c.ganancia_min_usd)*f;
  return ceil(greatest(p1,p2)/c.redondeo_usd)*c.redondeo_usd;
end $$;
revoke all on function calcular_combo(jsonb) from public;
grant execute on function calcular_combo(jsonb) to anon, authenticated;

drop policy if exists pr_sel on productos;   drop policy if exists pr_adm on productos;
drop policy if exists co_adm on producto_costos;
drop policy if exists cb_sel on combos;      drop policy if exists cb_adm on combos;
drop policy if exists ci_sel on combo_items; drop policy if exists ci_adm on combo_items;
drop policy if exists cf_adm on config_precios;
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists handle_new_user();
drop table profiles cascade;
drop function if exists is_admin();
drop function if exists is_staff();
create function is_admin() returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from admins where user_id=auth.uid()) $$;

alter table admins enable row level security;
create policy ad_sel on admins for select to authenticated using (user_id=auth.uid());
create policy pr_sel on productos for select to anon, authenticated using (true);
create policy cb_sel on combos for select to anon, authenticated using (activo or is_admin());
create policy ci_sel on combo_items for select to anon, authenticated using (true);
create policy pr_adm on productos for all to authenticated using (is_admin()) with check (is_admin());
create policy co_adm on producto_costos for all to authenticated using (is_admin()) with check (is_admin());
create policy cb_adm on combos for all to authenticated using (is_admin()) with check (is_admin());
create policy ci_adm on combo_items for all to authenticated using (is_admin()) with check (is_admin());
create policy cf_adm on config_precios for all to authenticated using (is_admin()) with check (is_admin());
-- Después: borra en Authentication > Users las cuentas de gestores antiguas (ya no se usan).
