-- =====================================================================
-- 0049: Eliminar una caja abierta por error (solo el administrador)
--   Solo la última caja del local. Si tenía comandas o movimientos, se
--   pasan a la caja anterior del local, que queda abierta para seguir
--   (su cierre se rehace). Si no tenía nada, la anterior queda como estaba.
-- Se puede correr más de una vez.
-- =====================================================================
create or replace function eliminar_caja(p_caja uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c record; v_ant uuid; v_com int; v_mov int; v_reabierta boolean := false;
begin
  if not es_admin() then raise exception 'Solo el administrador puede eliminar cajas' using errcode = 'P0001'; end if;
  select * into c from cajas where id = p_caja;
  if c.id is null or not puede_sucursal(c.sucursal_id) then raise exception 'Caja inexistente' using errcode = 'P0001'; end if;
  if exists (select 1 from cajas where sucursal_id = c.sucursal_id and abierta_at > c.abierta_at) then
    raise exception 'Solo se puede eliminar la última caja del local' using errcode = 'P0001';
  end if;
  select id into v_ant from cajas where sucursal_id = c.sucursal_id and abierta_at < c.abierta_at order by abierta_at desc limit 1;
  select count(*) into v_com from comandas where caja_id = p_caja;
  select count(*) into v_mov from caja_movimientos where caja_id = p_caja;

  if v_com + v_mov > 0 then
    if v_ant is null then
      raise exception 'Esta caja tiene % comandas y no hay una caja anterior adonde pasarlas', v_com using errcode = 'P0001';
    end if;
    update comandas set caja_id = v_ant where caja_id = p_caja;
    update caja_movimientos set caja_id = v_ant where caja_id = p_caja;
  end if;

  delete from cajas where id = p_caja;

  -- Con comandas pasadas, la anterior se reabre (sus totales cambiaron y hay que cerrarla de nuevo)
  if v_com + v_mov > 0 then
    update cajas set estado = 'abierta', cerrada_at = null, cerrada_por = null, cerrada_por_usuario = null,
      cant_comandas = null, cant_anuladas = null, total_ventas = null, ventas_efectivo = null, total_ingresos = null,
      total_gastos = null, total_egresos = null, total_sueldos = null, efectivo_teorico = null,
      dinero_cierre = null, diferencia = null
    where id = v_ant;
    v_reabierta := true;
  end if;
  return jsonb_build_object('comandas', v_com, 'movimientos', v_mov, 'anterior_reabierta', v_reabierta);
end $$;
revoke execute on function eliminar_caja(uuid) from public, anon;
grant execute on function eliminar_caja(uuid) to authenticated;

notify pgrst, 'reload schema';
