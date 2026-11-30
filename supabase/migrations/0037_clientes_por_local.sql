-- =====================================================================
-- 0037: Clientes de cada local
--   * Cada cliente queda asociado al local donde se cargó (sucursal_id).
--   * El buscador del delivery muestra solo clientes de ese local: los
--     cargados ahí o los que alguna vez pidieron ahí.
--   * También encuentra a quien ya pidió aunque no tenga ficha de cliente
--     (pedidos viejos), buscando en las comandas del local.
--   * El teléfono se compara solo por sus números ("11 5555-1234" = "1155551234").
-- Se puede correr más de una vez.
-- =====================================================================

alter table clientes add column if not exists sucursal_id uuid references sucursales(id) on delete set null;
alter table clientes add column if not exists telefono_digitos text
  generated always as (nullif(regexp_replace(coalesce(telefono, ''), '\D', '', 'g'), '')) stored;
create index if not exists clientes_sucursal on clientes (sucursal_id);
create index if not exists clientes_tel_digitos on clientes (cuenta_id, telefono_digitos);
create index if not exists comandas_cliente on comandas (cliente_id, sucursal_id) where cliente_id is not null;

-- Clientes ya existentes: el local donde más pidieron (si nunca pidieron, el de su zona de delivery)
update clientes c set sucursal_id = coalesce(
  (select k.sucursal_id from comandas k where k.cliente_id = c.id
    group by k.sucursal_id order by count(*) desc, max(k.created_at) desc limit 1),
  (select z.sucursal_id from zonas_delivery z where z.id = c.zona_id)
)
where c.sucursal_id is null;

-- Buscador de clientes de un local. Corre con los permisos del usuario (RLS).
create or replace function buscar_clientes(p_sucursal uuid, p_telefono text default null, p_nombre text default null, p_direccion text default null)
returns table (id uuid, nombre text, telefono text, direccion text, entre_calles text, zona_id uuid, ultimo_pedido timestamptz)
language sql stable set search_path = public as $$
  with q as (
    select nullif(regexp_replace(coalesce(p_telefono, ''), '\D', '', 'g'), '') as tel,
           nullif(trim(coalesce(p_nombre, '')), '') as nom,
           nullif(trim(coalesce(p_direccion, '')), '') as dir
  ),
  fichas as (
    select c.id, c.nombre, c.telefono, c.direccion, c.entre_calles,
           -- la zona solo si es de este local
           (select z.id from zonas_delivery z where z.id = c.zona_id and z.sucursal_id = p_sucursal) as zona_id,
           (select max(k.created_at) from comandas k where k.cliente_id = c.id and k.sucursal_id = p_sucursal) as ultimo_pedido,
           c.telefono_digitos as digitos, c.created_at
      from clientes c, q
     where c.cuenta_id = mi_cuenta() and puede_sucursal(p_sucursal)
       and (c.sucursal_id = p_sucursal
            or exists (select 1 from comandas k where k.cliente_id = c.id and k.sucursal_id = p_sucursal))
       and (q.tel is null or c.telefono_digitos like '%' || q.tel || '%')
       and (q.nom is null or c.nombre ilike '%' || q.nom || '%')
       and (q.dir is null or c.direccion ilike '%' || q.dir || '%')
  ),
  -- Pedidos del local sin ficha de cliente (anteriores a que se guardaran, o cargados sin elegirlo)
  historial as (
    select distinct on (d.digitos)
           null::uuid as id, d.cliente_nombre as nombre, d.cliente_tel as telefono, d.direccion, d.entre_calles,
           d.zona_id, d.created_at as ultimo_pedido, d.digitos
      from (
        select k.*, regexp_replace(k.cliente_tel, '\D', '', 'g') as digitos
          from comandas k, q
         where k.sucursal_id = p_sucursal and puede_sucursal(p_sucursal) and k.cliente_id is null
           and k.cliente_tel is not null and k.cliente_nombre is not null
           and k.estado <> 'anulada' and k.created_at > now() - interval '1 year'
           and (q.tel is null or regexp_replace(k.cliente_tel, '\D', '', 'g') like '%' || q.tel || '%')
           and (q.nom is null or k.cliente_nombre ilike '%' || q.nom || '%')
           and (q.dir is null or k.direccion ilike '%' || q.dir || '%')
      ) d
     where length(d.digitos) >= 6
       and not exists (select 1 from fichas f where f.digitos = d.digitos)
     order by d.digitos, d.created_at desc
  )
  select id, nombre, telefono, direccion, entre_calles, zona_id, ultimo_pedido from (
    select id, nombre, telefono, direccion, entre_calles, zona_id, ultimo_pedido, coalesce(ultimo_pedido, created_at) as orden from fichas
    union all
    select id, nombre, telefono, direccion, entre_calles, zona_id, ultimo_pedido, ultimo_pedido from historial
  ) t
  order by orden desc nulls last
  limit 20
$$;
grant execute on function buscar_clientes(uuid, text, text, text) to authenticated;
