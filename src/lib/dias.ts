/** Días de la semana en que se ofrece una categoría o un producto (0 = domingo … 6 = sábado) */
export const NOMBRES_DIA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'] as const
/** Orden para mostrar: de lunes a domingo */
export const ORDEN_DIAS = [1, 2, 3, 4, 5, 6, 0] as const

/**
 * Día del negocio en Argentina: cambia a las 6 de la mañana, así la noche que pasa la
 * medianoche sigue contando como el mismo día. Usa la hora de Argentina aunque corra en el servidor.
 */
export function diaDelNegocio(ahora = new Date()) {
  const partes = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Argentina/Buenos_Aires', weekday: 'short', hour: 'numeric', hourCycle: 'h23' })
    .formatToParts(ahora)
  const dia = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(partes.find(p => p.type === 'weekday')!.value)
  const hora = Number(partes.find(p => p.type === 'hour')!.value)
  return hora < 6 ? (dia + 6) % 7 : dia
}

/** ¿Se ofrece hoy? Sin días cargados: todos los días */
export const disponibleHoy = (dias: number[] | null | undefined, dia = diaDelNegocio()) => !dias?.length || dias.includes(dia)

/** "Mar y Jue", "Lun a Vie"… para mostrar */
export function textoDias(dias: number[] | null | undefined) {
  if (!dias?.length || dias.length === 7) return 'Todos los días'
  return ORDEN_DIAS.filter(d => dias.includes(d)).map(d => NOMBRES_DIA[d]).join(', ')
}
