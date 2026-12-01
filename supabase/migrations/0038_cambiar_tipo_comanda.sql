-- =====================================================================
-- 0038: Pasar un pedido de mostrador a delivery (y al revés)
--   Cualquier usuario del local puede hacerlo (no hace falta ser encargado).
--   Ajusta el envío, el total y el pago; al pasar a mostrador se saca la moto.
-- Se puede correr más de una vez.
-- =====================================================================

-- El control de "solo encargados modifican comandas" deja pasar los cambios
-- que hace esta función (marca la transacción con cloudticket.cambio_tipo).
create or replace function proteger_comanda() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Sin usuario (Supabase / tareas del servidor) o admin/encargado: sin restricción
  if auth.uid() is null or puede_descontar() then return new; end if;
  -- Cambio de mostrador/delivery hecho por cambiar_tipo_comanda()
  if current_setting('cloudticket.cambio_tipo', true) = new.id::text then return new; end if;

  if new.estado is distinct from old.estado and (new.estado = 'anulada' or old.estado = 'anulada') then
    raise exception 'Solo el administrador o un encargado pueden anular comandas' using errcode = 'P0001';
  end if;

  if (new.tipo, new.cliente_id, new.cliente_nombre, new.cliente_tel, new.direccion, new.entre_calles, new.zona_id,
      new.costo_envio, new.subtotal, new.descuento, new.adicional, new.total, new.observaciones, new.hora_entrega,
      new.cupon_id, new.caja_id)
     is distinct from
     (old.tipo, old.cliente_id, old.cliente_nombre, old.cliente_tel, old.direccion, old.entre_calles, old.zona_id,
      old.costo_envio, old.subtotal, old.descuento, old.adicional, old.total, old.observaciones, old.hora_entrega,
      old.cupon_id, old.caja_id) then
    raise exception 'Solo el administrador o un encargado pueden modificar comandas' using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace function cambiar_tipo_comanda(
  p_comanda uuid, p_tipo text,
  p_cliente_nombre text default null, p_cliente_tel text default null,
  p_direccion text default null, p_entre_calles text default null,
  p_zona uuid default null, p_costo_envio numeric default 0
) returns void
language plpgsql security definer set search_path = public as $$
declare
  c comandas;
  v_envio numeric;
  v_total numeric;
  v_dif numeric;
  v_pago uuid;
begin
  select * into c from comandas where id = p_comanda for update;
  if not found or not puede_sucursal(c.sucursal_id) then
    raise exception 'No se encontró el pedido' using errcode = 'P0001';
  end if;
  if p_tipo not in ('mostrador', 'delivery') then raise exception 'Tipo inválido'; end if;
  if c.tipo = p_tipo then return; end if;
  if c.estado in ('entregado', 'anulada') then
    raise exception 'El pedido ya está %', case when c.estado = 'anulada' then 'anulado' else 'entregado' end using errcode = 'P0001';
  end if;
  -- El encargado general opera solo cajas abiertas
  if not exists (select 1 from cajas where id = c.caja_id and estado = 'abierta') then
    raise exception 'La caja de ese pedido está cerrada' using errcode = 'P0001';
  end if;
  if p_tipo = 'delivery' and coalesce(trim(p_direccion), '') = '' then
    raise exception 'Falta la dirección del envío' using errcode = 'P0001';
  end if;
  if p_zona is not null and not exists (select 1 from zonas_delivery z where z.id = p_zona and z.sucursal_id = c.sucursal_id) then
    p_zona := null;
  end if;

  v_envio := case when p_tipo = 'delivery' then greatest(0, coalesce(p_costo_envio, 0)) else 0 end;
  v_total := greatest(0, c.total - c.costo_envio + v_envio);
  v_dif := v_total - c.total;

  perform set_config('cloudticket.cambio_tipo', c.id::text, true);
  update comandas set
    tipo = p_tipo,
    cliente_nombre = coalesce(nullif(trim(p_cliente_nombre), ''), cliente_nombre),
    cliente_tel = coalesce(nullif(trim(p_cliente_tel), ''), cliente_tel),
    direccion = case when p_tipo = 'delivery' then trim(p_direccion) else null end,
    entre_calles = case when p_tipo = 'delivery' then nullif(trim(coalesce(p_entre_calles, '')), '') else null end,
    zona_id = case when p_tipo = 'delivery' then p_zona else null end,
    costo_envio = v_envio,
    total = v_total,
    -- A mostrador: sin moto (si había salido, vuelve a listo o pendiente)
    repartidor_id = case when p_tipo = 'mostrador' then null else repartidor_id end,
    asignada_at = case when p_tipo = 'mostrador' then null else asignada_at end,
    estado = case when p_tipo = 'mostrador' and estado = 'en_camino'
                  then case when listo_at is not null then 'listo' else 'pendiente' end
                  else estado end,
    updated_at = now()
  where id = c.id;
  perform set_config('cloudticket.cambio_tipo', '', true);

  -- El pago acompaña al nuevo total (se ajusta el pago más grande)
  if v_dif <> 0 then
    select id into v_pago from pagos where comanda_id = c.id order by monto desc limit 1;
    if v_pago is not null then
      update pagos set monto = greatest(0, monto + v_dif) where id = v_pago;
    end if;
  end if;
end $$;
grant execute on function cambiar_tipo_comanda(uuid, text, text, text, text, text, uuid, numeric) to authenticated;
