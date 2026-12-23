-- =====================================================================
-- 0045: Recargo por pagar con tarjeta de crédito
--   sucursales.recargo_credito: % que se suma al cobrar con crédito (0 = no).
--   comandas.recargo_credito / recargo_credito_porc: lo que se cobró de
--   recargo (en pesos, ya incluido en total) y con qué %.
--   El % del local lo cambia el administrador o un encargado de ese local.
-- Se puede correr más de una vez.
-- =====================================================================
alter table sucursales add column if not exists recargo_credito numeric(5,2) not null default 0;
alter table comandas add column if not exists recargo_credito numeric(12,2) not null default 0;
alter table comandas add column if not exists recargo_credito_porc numeric(5,2) not null default 0;

create or replace function set_recargo_credito(p_sucursal uuid, p_porc numeric)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not puede_descontar() or not puede_sucursal(p_sucursal) then
    raise exception 'Solo el administrador o un encargado del local pueden cambiar el recargo' using errcode = 'P0001';
  end if;
  if p_porc is null or p_porc < 0 or p_porc > 100 then
    raise exception 'El recargo va de 0 a 100 %%' using errcode = 'P0001';
  end if;
  update sucursales set recargo_credito = p_porc where id = p_sucursal;
end $$;
revoke execute on function set_recargo_credito(uuid, numeric) from public, anon;
grant execute on function set_recargo_credito(uuid, numeric) to authenticated;

notify pgrst, 'reload schema';
