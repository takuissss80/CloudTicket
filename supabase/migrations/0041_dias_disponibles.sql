-- =====================================================================
-- 0041: Categorías y productos que se ofrecen solo algunos días
--   dias: días de la semana en que se ofrece (0 = domingo … 6 = sábado).
--   Vacío (null): todos los días. Fuera de esos días no aparece en la
--   pantalla de pedidos y PedidosYa no lo usa para reconocer productos.
--   El día "del negocio" cambia a las 6 de la mañana (la noche del martes
--   que pasa la medianoche sigue siendo martes).
-- Se puede correr más de una vez.
-- =====================================================================
alter table categorias add column if not exists dias smallint[];
alter table productos add column if not exists dias smallint[];
