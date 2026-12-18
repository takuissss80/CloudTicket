-- =====================================================================
-- 0043: Pedidos de Rappi
--   Las comandas que imprime el portal de Rappi entran con canal 'rappi'
--   (cartel naranja en el tablero, "Pedidos Rappi" en el cierre de caja).
-- Se puede correr más de una vez.
-- =====================================================================

alter table comandas drop constraint if exists comandas_canal_check;
alter table comandas add constraint comandas_canal_check check (canal in ('propio', 'pedidosya', 'mercadopago', 'rappi'));

create or replace function importar_pedido_externo_core(p_id uuid, p_datos jsonb) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare
  pe       pedidos_externos;
  v_caja   uuid;
  v_cuenta uuid;
  v_num    text := nullif(trim(p_datos->>'numero_externo'), '');
  v_com    uuid;
  -- De qué gestor vino: lo decide la lectura del ticket (PedidosYa o Mercado Pago)
  v_canal  text := case when p_datos->>'canal' in ('mercadopago', 'rappi') then p_datos->>'canal' else 'pedidosya' end;
begin
  select * into pe from pedidos_externos where id = p_id for update;
  if not found then
    raise exception 'Pedido no encontrado' using errcode = 'P0001';
  end if;
  if pe.estado in ('importado', 'ignorado') then
    return pe.comanda_id;  -- otra PC ya lo importó
  end if;

  -- El mismo número de pedido ya entró (p. ej. GoWin lo imprimió dos veces con distinta hora)
  if v_num is not null and exists (
    select 1 from pedidos_externos x
     where x.sucursal_id = pe.sucursal_id and x.canal = pe.canal and x.numero_externo = v_num
       and coalesce(x.datos->>'canal', 'pedidosya') = v_canal
       and x.id <> pe.id and x.estado = 'importado') then
    update pedidos_externos set estado = 'ignorado', error = 'Pedido repetido: ya se importó el ' || v_num,
           procesado_at = now(), datos = p_datos
     where id = pe.id;
    return null;
  end if;

  select id into v_caja from cajas where sucursal_id = pe.sucursal_id and estado = 'abierta';
  if v_caja is null then
    raise exception 'No hay caja abierta: abrí la caja para importar el pedido' using errcode = 'P0001';
  end if;
  select cuenta_id into v_cuenta from sucursales where id = pe.sucursal_id;

  perform set_config('app.importando', '1', true);

  insert into comandas (caja_id, numero, tipo, cliente_nombre, cliente_tel, direccion, observaciones,
                        costo_envio, subtotal, descuento, adicional, total, cobrada, canal, externo_id, creada_por)
  values (v_caja, 0,
          case when p_datos->>'tipo' = 'mostrador' then 'mostrador' else 'delivery' end,
          left(p_datos->>'cliente_nombre', 120), left(p_datos->>'cliente_tel', 40), left(p_datos->>'direccion', 200),
          left(p_datos->>'observaciones', 500),
          greatest(0, coalesce((p_datos->>'costo_envio')::numeric, 0)),
          greatest(0, coalesce((p_datos->>'subtotal')::numeric, 0)),
          greatest(0, coalesce((p_datos->>'descuento')::numeric, 0)),
          greatest(0, coalesce((p_datos->>'adicional')::numeric, 0)),
          greatest(0, coalesce((p_datos->>'total')::numeric, 0)),
          coalesce((p_datos->>'cobrada')::boolean, false),
          v_canal, v_num, auth.uid())
  returning id into v_com;

  insert into comanda_items (comanda_id, producto_id, descripcion, variante, cantidad, precio_unit, subtotal, nota, orden)
  select v_com,
         (select p.id from productos p where p.id = nullif(it->>'producto_id', '')::uuid and p.cuenta_id = v_cuenta),
         left(coalesce(it->>'descripcion', 'Producto'), 200),
         case when it->>'variante' in ('entera', 'mitad', 'unica') then it->>'variante' end,
         greatest(0.01, coalesce((it->>'cantidad')::numeric, 1)),
         greatest(0, coalesce((it->>'precio_unit')::numeric, 0)),
         greatest(0.01, coalesce((it->>'cantidad')::numeric, 1)) * greatest(0, coalesce((it->>'precio_unit')::numeric, 0)),
         left(it->>'nota', 300),
         ord::int
    from jsonb_array_elements(coalesce(p_datos->'items', '[]'::jsonb)) with ordinality as t(it, ord);

  insert into pagos (comanda_id, forma, monto)
  select v_com, left(coalesce(pg->>'forma', 'efectivo'), 30), greatest(0, coalesce((pg->>'monto')::numeric, 0))
    from jsonb_array_elements(coalesce(p_datos->'pagos', '[]'::jsonb)) as t(pg)
   where coalesce((pg->>'monto')::numeric, 0) > 0;

  update pedidos_externos set estado = 'importado', comanda_id = v_com, numero_externo = v_num,
         datos = p_datos, error = null, procesado_at = now()
   where id = pe.id;

  perform set_config('app.importando', '', true);
  return v_com;
end $$;
revoke execute on function importar_pedido_externo_core(uuid, jsonb) from public, anon, authenticated;
