-- =====================================================================
-- 0047: Ajustar el stock a lo contado: solo el administrador o un encargado.
--   El usuario común puede cargar decomisos y mercadería.
-- Se puede correr más de una vez.
-- =====================================================================
create or replace function ajustar_stock(p_sucursal uuid, p_ingrediente uuid, p_tipo text, p_cantidad numeric, p_motivo text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_actual numeric; v_delta numeric;
begin
  if not puede_sucursal(p_sucursal) then raise exception 'Sin acceso a ese local'; end if;
  if p_tipo = 'ajuste' and not puede_descontar() then raise exception 'Solo el administrador o un encargado pueden ajustar el stock' using errcode = 'P0001'; end if;
  if not exists (select 1 from ingredientes where id = p_ingrediente and cuenta_id = mi_cuenta()) then raise exception 'Ingrediente inválido'; end if;
  select cantidad into v_actual from stock where sucursal_id = p_sucursal and ingrediente_id = p_ingrediente;
  v_actual := coalesce(v_actual, 0);
  if p_tipo = 'ajuste' then
    if p_cantidad is null or p_cantidad < 0 then raise exception 'La cantidad contada no puede ser negativa'; end if;
    v_delta := p_cantidad - v_actual;
  elsif p_tipo = 'decomiso' then
    if p_cantidad is null or p_cantidad <= 0 then raise exception 'La cantidad a decomisar tiene que ser mayor a cero'; end if;
    v_delta := -p_cantidad;
  else
    raise exception 'Tipo de ajuste inválido';
  end if;
  if v_delta = 0 then return; end if;
  insert into stock_movimientos (sucursal_id, ingrediente_id, tipo, cantidad, motivo, creado_por_usuario)
  values (p_sucursal, p_ingrediente, p_tipo, v_delta, nullif(trim(p_motivo), ''), (select usuario from perfiles where user_id = auth.uid()));
  perform mover_stock(p_sucursal, p_ingrediente, v_delta);
end $$;
