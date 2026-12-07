-- =====================================================================
-- 0040: En los resúmenes, sumar las ventas de una categoría en otra
--   Ej.: "PROMOS 14MIL" tiene pizzas grandes a precio promo: con
--   contar_como = PIZZAS GRANDES, el resumen cuenta todas las pizzas juntas.
-- Se puede correr más de una vez.
-- =====================================================================
alter table categorias add column if not exists contar_como uuid references categorias(id) on delete set null;
