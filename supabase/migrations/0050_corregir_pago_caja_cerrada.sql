-- =====================================================================
-- 0050: Corregir la forma de pago de una comanda de una caja ya cerrada
--   (solo el administrador). Se recalcula el cierre guardado de esa caja
--   (teórico y diferencia, el dinero contado no cambia). Si se pide, la
--   diferencia de efectivo se arrastra al dinero inicial de la caja
--   siguiente del local (y se recalcula su cierre si también está cerrada).
-- Se puede correr más de una vez.
-- =====================================================================
create or replace function recalcular_cierre(p_caja uuid)
returns void language plpgsql security definer set search_path = public as $$
declare t record;
begin
  if not exists (select 1 from cajas where id = p_caja and estado = 'cerrada') then return; end if;
  select * into t from totales_caja(p_caja);
  update cajas set
    cant_comandas = t.cant_comandas, cant_anuladas = t.cant_anuladas, total_ventas = t.total_ventas,
    ventas_efectivo = t.ventas_efectivo, total_ingresos = t.total_ingresos, total_gastos = t.total_gastos,
    total_egresos = t.total_egresos, total_sueldos = t.total_sueldos, efectivo_teorico = t.efectivo_teorico,
    diferencia = case when dinero_cierre is null then null else dinero_cierre - t.efectivo_teorico end
  where id = p_caja;
end $$;
revoke execute on function recalcular_cierre(uuid) from public, anon, authenticated;

create or replace function corregir_pagos_comanda(p_comanda uuid, p_pagos jsonb, p_arrastrar boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c record; k record; v_antes numeric; v_despues numeric; v_suma numeric; v_sig uuid;
begin
  if not es_admin() then raise exception 'Solo el administrador puede corregir comandas de cajas cerradas' using errcode = 'P0001'; end if;
  select * into c from comandas where id = p_comanda;
  if c.id is null or not puede_sucursal(c.sucursal_id) then raise exception 'Comanda inexistente' using errcode = 'P0001'; end if;
  if c.estado = 'anulada' then raise exception 'La comanda está anulada' using errcode = 'P0001'; end if;
  select coalesce(sum((x->>'monto')::numeric), 0) into v_suma from jsonb_array_elements(p_pagos) x;
  if jsonb_array_length(p_pagos) = 0 or abs(v_suma - c.total) > 0.5 then
    raise exception 'Los pagos tienen que sumar el total de la comanda' using errcode = 'P0001';
  end if;
  select * into k from cajas where id = c.caja_id;
  select coalesce(sum(monto), 0) into v_antes from pagos where comanda_id = p_comanda and forma = 'efectivo';

  delete from pagos where comanda_id = p_comanda;
  insert into pagos (comanda_id, forma, monto)
  select p_comanda, x->>'forma', (x->>'monto')::numeric from jsonb_array_elements(p_pagos) x where (x->>'monto')::numeric > 0;
  update comandas set cobrada = true where id = p_comanda;
  select coalesce(sum(monto), 0) into v_despues from pagos where comanda_id = p_comanda and forma = 'efectivo';

  perform recalcular_cierre(k.id);

  if p_arrastrar and v_despues <> v_antes then
    select id into v_sig from cajas where sucursal_id = k.sucursal_id and abierta_at > k.abierta_at order by abierta_at limit 1;
    if v_sig is not null then
      update cajas set dinero_inicial = coalesce(dinero_inicial, 0) + (v_despues - v_antes) where id = v_sig;
      perform recalcular_cierre(v_sig);
    end if;
  end if;
  return jsonb_build_object('diferencia_efectivo', v_despues - v_antes, 'caja_siguiente', v_sig);
end $$;
revoke execute on function corregir_pagos_comanda(uuid, jsonb, boolean) from public, anon;
grant execute on function corregir_pagos_comanda(uuid, jsonb, boolean) to authenticated;

notify pgrst, 'reload schema';
