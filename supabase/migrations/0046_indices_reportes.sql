-- =====================================================================
-- 0046: Índices para que los reportes grandes no se corten por tiempo
--   (canceling statement due to statement timeout). Al traer las comandas
--   con sus productos y pagos, la base recorría las tablas enteras.
-- Se puede correr más de una vez.
-- =====================================================================
create index if not exists comanda_items_comanda on comanda_items (comanda_id);
create index if not exists pagos_comanda on pagos (comanda_id);
create index if not exists caja_movimientos_caja on caja_movimientos (caja_id, created_at);
analyze comandas; analyze comanda_items; analyze pagos;
