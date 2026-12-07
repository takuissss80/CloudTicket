-- =====================================================================
-- 0042: Activar una categoría o un producto por 24 horas
--   Si está desactivada pero activa_hasta / activo_hasta es futuro, se
--   ofrece igual; al pasar esa hora se desactiva sola (no hace falta nada más).
-- Se puede correr más de una vez.
-- =====================================================================
alter table categorias add column if not exists activa_hasta timestamptz;
alter table productos add column if not exists activo_hasta timestamptz;
