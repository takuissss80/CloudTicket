-- =====================================================================
-- 0048: Deshacer la anulación de una comanda (anulada sin querer)
--   Al anular se guarda cómo estaba (estado, cobrada y pagos) en
--   comandas.antes_de_anular. restaurar_comanda la deja como estaba,
--   vuelve a descontar el stock y le devuelve los pagos.
--   Solo admin o encargado, y solo si la caja de la comanda sigue abierta.
-- Se puede correr más de una vez.
-- =====================================================================
alter table comandas add column if not exists antes_de_anular jsonb;

create or replace function anulada_borra_pagos() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update comandas set antes_de_anular = jsonb_build_object(
      'estado', old.estado,
      'cobrada', old.cobrada,
      'pagos', coalesce((select jsonb_agg(jsonb_build_object('forma', p.forma, 'monto', p.monto)) from pagos p where p.comanda_id = new.id), '[]'::jsonb))
   where id = new.id;
  delete from pagos where comanda_id = new.id;
  return null;
end $$;

create or replace function restaurar_comanda(p_comanda uuid)
returns void language plpgsql security definer set search_path = public as $$
declare c record; v_antes jsonb; v_estado text; i comanda_items;
begin
  select * into c from comandas where id = p_comanda;
  if c.id is null or not puede_sucursal(c.sucursal_id) then raise exception 'Comanda inexistente' using errcode = 'P0001'; end if;
  if not puede_descontar() then raise exception 'Solo el administrador o un encargado pueden deshacer una anulación' using errcode = 'P0001'; end if;
  if c.estado <> 'anulada' then raise exception 'La comanda no está anulada' using errcode = 'P0001'; end if;
  if c.caja_id is not null and not exists (select 1 from cajas where id = c.caja_id and estado = 'abierta') then
    raise exception 'No se puede: la caja de esa comanda ya está cerrada' using errcode = 'P0001';
  end if;
  v_antes := coalesce(c.antes_de_anular, '{}'::jsonb);
  v_estado := coalesce(v_antes->>'estado', 'entregado');
  if v_estado not in ('pendiente','en_preparacion','listo','en_camino','entregado') then v_estado := 'entregado'; end if;

  update comandas set estado = v_estado, antes_de_anular = null where id = p_comanda;
  -- Stock: se vuelve a descontar lo que la anulación había devuelto
  for i in select * from comanda_items where comanda_id = p_comanda loop
    if not exists (select 1 from stock_movimientos where comanda_item_id = i.id and tipo = 'venta') then
      perform descontar_item(i);
    end if;
  end loop;
  -- Pagos y cobrada como estaban
  if jsonb_array_length(coalesce(v_antes->'pagos', '[]'::jsonb)) > 0 then
    insert into pagos (comanda_id, forma, monto)
    select p_comanda, x->>'forma', (x->>'monto')::numeric from jsonb_array_elements(v_antes->'pagos') x;
  end if;
  update comandas set cobrada = coalesce((v_antes->>'cobrada')::boolean, false) where id = p_comanda;
end $$;
revoke execute on function restaurar_comanda(uuid) from public, anon;
grant execute on function restaurar_comanda(uuid) to authenticated;

notify pgrst, 'reload schema';
