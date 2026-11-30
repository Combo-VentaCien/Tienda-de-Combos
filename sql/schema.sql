-- VENTACIEN · Panel de Gestores · esquema + seguridad (ejecutar completo en Supabase > SQL Editor)
create table profiles(
  id uuid primary key references auth.users on delete cascade,
  nombre text not null default '', email text,
  rol text not null default 'gestor' check (rol in ('admin','gestor')),
  activo boolean not null default true, created_at timestamptz default now());
create table productos(
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(trim(nombre))>0),
  categoria text not null default 'General', presentacion text not null default '',
  imagen_url text, disponible boolean not null default true, created_at timestamptz default now());
create table producto_costos(  -- SOLO ADMIN
  producto_id uuid primary key references productos on delete cascade,
  costo_usd numeric(10,2) not null check (costo_usd>=0));
create table combos(
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(trim(nombre))>0), imagen_url text,
  precio_usd numeric(10,2) not null check (precio_usd>=0),
  disponible boolean not null default true, activo boolean not null default true);
create table combo_items(
  combo_id uuid references combos on delete cascade,
  producto_id uuid references productos on delete restrict,
  cantidad numeric(10,2) not null check (cantidad>0),
  primary key (combo_id, producto_id));
create table config_precios(   -- SOLO ADMIN
  id int primary key default 1 check (id=1),
  entrega_usd numeric not null default 2 check (entrega_usd>=0),
  margen_pct numeric not null default 20 check (margen_pct>=0),
  zelle_pct numeric not null default 5 check (zelle_pct>=0),
  ganancia_min_usd numeric not null default 10 check (ganancia_min_usd>=0),
  redondeo_usd numeric not null default 5 check (redondeo_usd>0));
insert into config_precios(id) values (1);

create function is_admin() returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from profiles where id=auth.uid() and rol='admin' and activo) $$;
create function is_staff() returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from profiles where id=auth.uid() and activo) $$;

create function handle_new_user() returns trigger language plpgsql security definer set search_path=public as
$$ begin insert into profiles(id,email,nombre) values (new.id,new.email,coalesce(split_part(new.email,'@',1),'')); return new; end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- Precio personalizado: único lugar donde se usan costos. El navegador solo recibe el precio final.
create function calcular_combo(items jsonb) returns numeric language plpgsql stable security definer set search_path=public as $$
declare c config_precios; base numeric:=0; r record; k numeric; found_p boolean; p1 numeric; p2 numeric; f numeric;
begin
  if not is_staff() then raise exception 'NO AUTORIZADO'; end if;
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
revoke all on function calcular_combo(jsonb) from public, anon;
grant execute on function calcular_combo(jsonb) to authenticated;

alter table profiles enable row level security;       alter table productos enable row level security;
alter table producto_costos enable row level security; alter table combos enable row level security;
alter table combo_items enable row level security;     alter table config_precios enable row level security;

create policy p_sel on profiles for select to authenticated using (id=auth.uid() or is_admin());
create policy p_upd on profiles for update to authenticated using (is_admin()) with check (is_admin());
create policy pr_sel on productos for select to authenticated using (is_staff());
create policy pr_adm on productos for all to authenticated using (is_admin()) with check (is_admin());
create policy co_adm on producto_costos for all to authenticated using (is_admin()) with check (is_admin());
create policy cb_sel on combos for select to authenticated using (is_admin() or (is_staff() and activo));
create policy cb_adm on combos for all to authenticated using (is_admin()) with check (is_admin());
create policy ci_sel on combo_items for select to authenticated using (is_staff());
create policy ci_adm on combo_items for all to authenticated using (is_admin()) with check (is_admin());
create policy cf_adm on config_precios for all to authenticated using (is_admin()) with check (is_admin());
