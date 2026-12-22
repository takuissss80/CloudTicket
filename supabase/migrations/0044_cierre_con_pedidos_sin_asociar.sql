-- =====================================================================
-- 0044: No se puede cerrar la caja con pedidos de PedidosYa (o Rappi /
--   Mercado Pago) sin asociar. Si se cerraba igual, al asociarlos al día
--   siguiente la comanda caía en la caja nueva y no en la del día.
-- Se puede correr más de una vez.
-- =====================================================================
create or replace function cerrar_caja(p_caja uuid, p_dinero_cierre numeric, p_observaciones text default null)
returns void language plpgsql security definer set search_path = public as $$
declare t record; v_suc uuid; v_sin int;
begin
  select sucursal_id into v_suc from cajas where id = p_caja and estado = 'abierta';
  if v_suc is null then raise exception 'La caja no está abierta'; end if;
  if not puede_sucursal(v_suc) then raise exception 'Sin acceso a ese local'; end if;
  select count(*) into v_sin from pedidos_externos where sucursal_id = v_suc and estado = 'error';
  if v_sin > 0 then
    raise exception 'No se puede cerrar la caja: hay % pedido(s) de PedidosYa sin cargar. Asocialos en PedidosYa y después cerrá la caja.', v_sin;
  end if;
  insert into pagos (comanda_id, forma, monto)
  select c.id, 'efectivo', c.total
    from comandas c
   where c.caja_id = p_caja and c.estado <> 'anulada' and c.total > 0
     and not exists (select 1 from pagos p where p.comanda_id = c.id and p.monto > 0);
  select * into t from totales_caja(p_caja);
  update cajas set
    estado = 'cerrada', cerrada_at = now(), cerrada_por = auth.uid(),
    cerrada_por_usuario = (select usuario from perfiles where user_id = auth.uid()),
    observaciones = nullif(trim(p_observaciones), ''),
    cant_comandas = t.cant_comandas, cant_anuladas = t.cant_anuladas, total_ventas = t.total_ventas,
    ventas_efectivo = t.ventas_efectivo, total_ingresos = t.total_ingresos, total_gastos = t.total_gastos,
    total_egresos = t.total_egresos, total_sueldos = t.total_sueldos, efectivo_teorico = t.efectivo_teorico,
    dinero_cierre = p_dinero_cierre, diferencia = p_dinero_cierre - t.efectivo_teorico
  where id = p_caja;
end $$;
