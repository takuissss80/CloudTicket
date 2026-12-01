-- =====================================================================
-- 0039: Pedidos que entran por el gestor de Mercado Pago
--   Las comandas importadas de Mercado Pago quedan con canal 'mercadopago'
--   (antes entraban como 'pedidosya'). Así se ven en azul en el tablero y
--   el cierre de caja las separa como "Pedidos MercadoPago".
--   No confundir con la forma de pago "Mercado Pago".
-- Se puede correr más de una vez.
-- =====================================================================

alter table comandas drop constraint if exists comandas_canal_check;
alter table comandas add constraint comandas_canal_check check (canal in ('propio', 'pedidosya', 'mercadopago'));

create or replace function importar_pedido_externo_core(p_id uuid, p_datos jsonb) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare
  pe       pedidos_externos;
  v_caja   uuid;
  v_cuenta uuid;
  v_num    text := nullif(trim(p_datos->>'numero_externo'), '');
  v_com    uuid;
  -- De qué gestor vino: lo decide la lectura del ticket (PedidosYa o Mercado Pago)
  v_canal  text := case when p_datos->>'canal' = 'mercadopago' then 'mercadopago' else 'pedidosya' end;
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

-- Los que ya entraron de Mercado Pago (la observación empieza con "Mercado Pago #")
update comandas set canal = 'mercadopago'
 where canal = 'pedidosya' and observaciones like 'Mercado Pago #%';

-- Pantalla de clientes: solo pedidos propios de mostrador (sin PedidosYa ni Mercado Pago)
create or replace function pantalla_datos(p_codigo text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare p pantallas; s sucursales; v_caja uuid; r jsonb;
begin
  select * into p from pantallas where codigo = upper(trim(p_codigo));
  if p.id is null then raise exception 'Este enlace no existe o se cambió por uno nuevo' using errcode = 'P0001'; end if;
  select * into s from sucursales where id = p.sucursal_id;
  if not s.activa or s.plan <> 'pro' then raise exception 'Las pantallas son del plan PRO' using errcode = 'P0001'; end if;
  if p.ultimo_ping is null or p.ultimo_ping < now() - interval '1 minute' then
    update pantallas set ultimo_ping = now() where id = p.id;
  end if;
  select id into v_caja from cajas where sucursal_id = s.id and estado = 'abierta';

  r := jsonb_build_object(
    'pantalla', jsonb_build_object('id', p.id, 'tipo', p.tipo, 'nombre', p.nombre, 'orientacion', p.orientacion,
                                   'videos', p.videos, 'canal', p.canal),
    'sucursal', to_jsonb(s),
    'caja', (select jsonb_build_object('id', c.id, 'sucursal_id', c.sucursal_id, 'turno', c.turno, 'estado', c.estado,
                                       'abierta_at', c.abierta_at, 'dinero_inicial', c.dinero_inicial)
               from cajas c where c.id = v_caja),
    'hora', now());

  if p.tipo = 'clientes' then
    -- Solo el primer nombre de los pedidos de mostrador (nada de teléfonos ni montos)
    r := r || jsonb_build_object('comandas', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'caja_id', c.caja_id, 'numero', c.numero, 'tipo', c.tipo, 'estado', c.estado,
               'canal', c.canal, 'cliente_nombre', nullif(split_part(trim(coalesce(c.cliente_nombre, '')), ' ', 1), ''),
               'created_at', c.created_at, 'updated_at', c.updated_at, 'listo_at', c.listo_at, 'cocina_at', c.cocina_at,
               'total', 0, 'cobrada', false))
        from comandas c
       where c.caja_id = v_caja and c.tipo = 'mostrador' and coalesce(c.canal, 'propio') = 'propio'
         and c.estado in ('pendiente', 'en_preparacion', 'listo')), '[]'::jsonb));
  else
    -- Cocina: los pedidos completos (el ticket que imprime al marcar listo lleva dirección y teléfono)
    r := r || jsonb_build_object(
      'comandas', coalesce((
        select jsonb_agg(to_jsonb(c) || jsonb_build_object(
                 'comanda_items', coalesce((select jsonb_agg(to_jsonb(i) order by i.orden) from comanda_items i where i.comanda_id = c.id), '[]'::jsonb),
                 'pagos', coalesce((select jsonb_agg(jsonb_build_object('forma', g.forma, 'monto', g.monto)) from pagos g where g.comanda_id = c.id), '[]'::jsonb),
                 'repartidores', (select jsonb_build_object('nombre', x.nombre) from repartidores x where x.id = c.repartidor_id)))
          from comandas c
         where c.caja_id = v_caja and (c.estado = 'en_preparacion' or (c.listo_at > now() - interval '40 minutes' and c.estado <> 'anulada'))), '[]'::jsonb),
      'impresoras', coalesce((select jsonb_agg(to_jsonb(i) - 'token_hash' order by i.created_at) from impresoras i where i.sucursal_id = s.id and i.activa), '[]'::jsonb),
      'zonas', coalesce((select jsonb_agg(to_jsonb(z)) from zonas_delivery z where z.sucursal_id = s.id and z.activa), '[]'::jsonb),
      'armado_id', (select id from productos where cuenta_id = s.cuenta_id and upper(trim(codigo)) = 'ARMADO-MITAD' limit 1));
  end if;
  return r;
end $$;
grant execute on function pantalla_datos(text) to anon, authenticated;
