export type Variante = 'entera' | 'mitad' | 'unica'
export type Coccion = 'horno' | 'frita'
export type TipoComanda = 'mostrador' | 'delivery'
export type EstadoComanda = 'pendiente' | 'en_preparacion' | 'listo' | 'en_camino' | 'entregado' | 'anulada'
export type FormaPago = 'efectivo' | 'mercado_pago' | 'tarjeta' | 'credito' | 'transferencia' | 'pedidosya' | 'rappi'

/** Por dónde entró el pedido */
/** propio: cargado en el local. pedidosya / mercadopago: entró por el gestor de pedidos de esa app */
export type CanalVenta = 'propio' | 'pedidosya' | 'mercadopago' | 'rappi'

/** admin: toda la cuenta. local: un local. general: encargado general (todos los locales, sin caja ni reportes) */
export type Rol = 'admin' | 'local' | 'general'

/** Plan de la cuenta: Principal (sin pantallas de cocina y de clientes) o PRO (todo) */
export type Plan = 'principal' | 'pro'
export const NOMBRE_PLAN: Record<Plan, string> = { principal: 'Principal', pro: 'PRO' }

export interface Sesion {
  userId: string
  usuario: string
  rol: Rol
  cuentaId: string
  cuentaNombre: string
  /** Plan de la cuenta (el que toma un local nuevo). Lo que vale es el plan de cada local */
  plan: Plan
  /** Usuarios de local (para el encargado general: el local con el que arranca) */
  sucursalId?: string
  /** Admin o encargado: puede cargar descuentos y adicionales a mano */
  puedeDescontar: boolean
  /** Usuario de Producción (fábrica): solo ve pedidos y stock de todos los locales */
  esProduccion?: boolean
}

export type TipoUsuario = 'comun' | 'encargado' | 'produccion' | 'general'

/** Un valor que puede ser un monto fijo o un porcentaje */
export type TipoValor = 'monto' | 'porc'

export interface Sucursal {
  id: string
  nombre: string
  esPrincipal: boolean
  activa: boolean
  /** Recargo automático a los pedidos de delivery */
  recargoDelivery: number
  recargoDeliveryTipo: TipoValor
  /** % que se suma a lo que se paga con tarjeta de crédito (0 = sin recargo) */
  recargoCredito: number
  /** Pantalla de cocina: los pedidos pasan por cocina antes de entregarse */
  cocinaActiva: boolean
  /** Minutos en cocina para ponerse amarillo y rojo */
  cocinaAmarillo: number
  cocinaRojo: number
  /** Vencimiento de la suscripción del local (YYYY-MM-DD) */
  vence?: string
  /** Plan del local: PRO tiene pantalla de cocina y pantalla para clientes */
  plan: Plan
  /** El usuario común cierra la caja sin ver lo vendido ni el teórico */
  cierreCiegas: boolean
  /** Turnos de caja del local, ordenados por hora de inicio */
  turnos: TurnoCaja[]
  /** Pantalla para clientes: cómo está colgada la tele */
  pantallaOrientacion: OrientacionPantalla
  /** Videos que se pasan en loop al costado de la pantalla para clientes */
  pantallaVideos: VideoPantalla[]
}

export type OrientacionPantalla = 'horizontal' | 'vertical_izquierda' | 'vertical_derecha'

/** Una tele del local, con su enlace propio (cloudticket.com.ar/p/CODIGO): no necesita iniciar sesión */
export interface Pantalla {
  id: string
  sucursalId: string
  tipo: 'clientes' | 'cocina'
  nombre: string
  codigo: string
  orientacion: OrientacionPantalla
  videos: VideoPantalla[]
  ultimoPing?: string
}

/** Lo que recibe una tele al abrir su enlace */
export interface DatosPantalla {
  pantalla: Pantalla & { canal: string }
  sucursal: Sucursal
  caja: Caja | null
  comandas: Comanda[]
  impresoras: Impresora[]
  zonas: Zona[]
  armadoId?: string
  hora: string
}
export interface VideoPantalla { path: string; url: string; nombre: string }

export interface TurnoCaja {
  nombre: string
  /** Hora de inicio "HH:MM": sirve para ordenar y para sugerir el turno al abrir */
  desde: string
}

/** Cupón de descuento (lo crea el administrador) */
export interface Cupon {
  id: string
  codigo: string
  descripcion?: string
  tipo: 'porc' | 'monto'
  valor: number
  /** yyyy-mm-dd; sin fecha = desde ya / sin vencimiento */
  desde?: string
  hasta?: string
  activo: boolean
  /** Cuántas veces se puede usar (1 = cupón único). Sin valor = ilimitado */
  maxUsos?: number
  /** Nombre del lote si se generó junto con otros */
  lote?: string
}

/** Lo que el que toma pedidos ve de un cupón válido */
export type CuponAplicado = Pick<Cupon, 'id' | 'codigo' | 'tipo' | 'valor' | 'descripcion'>

export interface UsoCupon { usos: number; descontado: number }

export interface Usuario {
  userId: string
  usuario: string
  rol: Rol
  sucursalId?: string
  nombre?: string
  /** Usuario de local encargado (si no, común) */
  puedeDescontar?: boolean
  esProduccion?: boolean
}

export type UnidadIngrediente = 'un' | 'g' | 'ml'

export interface Ingrediente {
  id: string
  nombre: string
  unidad: UnidadIngrediente
  /** Costo por unidad, por kilo o por litro según la unidad */
  costo: number
  activo: boolean
}

export interface RecetaItem {
  ingredienteId: string
  /** En la unidad del ingrediente: unidades, gramos o mililitros */
  cantidad: number
}

export type ColorCategoria = 'blue' | 'red' | 'amber' | 'green' | 'orange' | 'pink' | 'violet' | 'sky' | 'teal' | 'lime' | 'brown' | 'gray' | 'black'

export interface Categoria {
  id: string
  nombre: string
  orden: number
  color: ColorCategoria
  activa: boolean
  /** Con valor: categoría propia de ese local */
  sucursalId?: string
  /** Con valor: va dentro de esa categoría (ej.: PIZZAS dentro de NAPOLES). Un solo nivel */
  padreId?: string
  /** Sus productos (y los de las categorías de adentro) incluyen el envío: el delivery sale sin costo de envío */
  incluyeEnvio?: boolean
  /** En los resúmenes, sus ventas se suman en esta otra categoría (ej.: PROMOS 14MIL → PIZZAS GRANDES) */
  contarComo?: string | null
  /** Días en que se ofrece (0 = domingo … 6 = sábado). Vacío: todos */
  dias?: number[] | null
  /** Desactivada pero activada por un rato: se ofrece hasta esta hora */
  activaHasta?: string | null
}

export interface PromoFijo {
  productoId: string
  cantidad: number
  variante: Variante
}

export interface PromoSlot {
  id: string
  nombre: string
  categoriaId: string
  /** Máximo a elegir (o exacto si no hay mínimo) */
  cantidad: number
  /** Si está, se puede elegir de `minimo` a `cantidad` (ej.: de 1 a 4 sabores) */
  minimo?: number
  /** Si está, se elige entre estos productos (de cualquier categoría) en vez de la categoría entera */
  productos?: string[]
}

export interface Producto {
  id: string
  categoriaId: string
  tipo: 'producto' | 'extra' | 'promo'
  codigo?: string
  nombre: string
  descripcion?: string
  precio: number
  precioMitad?: number
  admiteCoccion: boolean
  incluyeEnvio: boolean
  orden: number
  activo: boolean
  /** Días en que se ofrece (0 = domingo … 6 = sábado). Vacío: todos */
  dias?: number[] | null
  /** Desactivado pero activado por un rato: se ofrece hasta esta hora */
  activoHasta?: string | null
  /** Con valor: producto propio de ese local. Sin valor: menú madre */
  sucursalId?: string
  fijos: PromoFijo[]
  slots: PromoSlot[]
  receta: RecetaItem[]
  /** Solo en el catálogo resuelto de un local */
  agotado?: boolean
}

/** Ajustes de un local sobre un producto del menú madre (sin valor = usa el del menú madre) */
export interface AjusteLocal {
  productoId: string
  precio?: number
  precioMitad?: number
  oculto: boolean
  agotado: boolean
}

export interface Zona {
  id: string
  nombre: string
  costo: number
}

export interface Cliente {
  /** Vacío: alguien que ya pidió en el local pero no tiene ficha de cliente (se crea al guardar el pedido) */
  id: string
  nombre: string
  telefono?: string
  direccion?: string
  entreCalles?: string
  zonaId?: string
  /** Local donde se cargó */
  sucursalId?: string
  /** Último pedido en el local donde se buscó */
  ultimoPedido?: string
}

/** Totales de una caja (en vivo o la foto guardada al cerrar) */
export interface TotalesCaja {
  cantComandas: number
  cantAnuladas: number
  totalVentas: number
  /** Efectivo cobrado, ya sin el vuelto */
  ventasEfectivo: number
  totalIngresos: number
  totalGastos: number
  totalEgresos: number
  totalSueldos: number
  /** inicio + efectivo + ingresos - gastos - egresos - sueldos */
  efectivoTeorico: number
}

export interface Caja {
  id: string
  turno: string
  estado: 'abierta' | 'cerrada'
  abiertaAt: string
  cerradaAt?: string
  dineroInicial: number
  abiertaPor?: string
  cerradaPor?: string
  observaciones?: string
  /** Solo cajas cerradas */
  totales?: TotalesCaja
  dineroCierre?: number
  diferencia?: number
}

export type TipoMovimiento = 'ingreso' | 'gasto' | 'egreso' | 'sueldo'

export interface MovimientoCaja {
  id: string
  tipo: TipoMovimiento
  tipoGastoId?: string
  tipoGastoNombre?: string
  concepto: string
  monto: number
  creadoPor?: string
  createdAt: string
}

export interface TipoGasto {
  id: string
  nombre: string
}

export const TIPOS_MOVIMIENTO: { key: TipoMovimiento; label: string; ayuda: string }[] = [
  { key: 'gasto', label: 'Gasto', ayuda: 'Se pagó algo con la plata de la caja: motos, proveedores, servicios' },
  { key: 'egreso', label: 'Retiro', ayuda: 'Se sacó efectivo de la caja (al cofre o al dueño)' },
  { key: 'ingreso', label: 'Ingreso', ayuda: 'Entró efectivo que no es una venta: cambio, aporte' },
  { key: 'sueldo', label: 'Sueldo', ayuda: 'Pago de sueldo o adelanto en efectivo' },
]

export interface Componente {
  /** Para descontar stock con la receta del producto */
  productoId?: string
  descripcion: string
  cantidad: number
  variante?: Variante
  coccion?: Coccion
}

export interface ItemComanda {
  /** id local del renglón (antes de guardar) o id de base */
  id: string
  productoId?: string
  descripcion: string
  variante?: Variante
  coccion?: Coccion
  cantidad: number
  precioUnit: number
  nota?: string
  componentes: Componente[]
}

export interface Pago {
  forma: FormaPago
  monto: number
}

export interface Comanda {
  id: string
  cajaId: string
  numero: number
  tipo: TipoComanda
  estado: EstadoComanda
  clienteId?: string
  clienteNombre?: string
  clienteTel?: string
  direccion?: string
  entreCalles?: string
  zonaId?: string
  costoEnvio: number
  subtotal: number
  /** Descuento total (manual + cupón) */
  descuento: number
  adicional: number
  /** Recargo por pagar con tarjeta de crédito (en pesos, incluido en total) y su % */
  recargoCredito?: number
  recargoCreditoPorc?: number
  total: number
  /** Por dónde entró (propio o PedidosYa) y el número de pedido externo */
  canal?: CanalVenta
  externoId?: string
  /** Cupón usado y cuánto descontó (está incluido en descuento) */
  cuponId?: string
  cuponCodigo?: string
  descuentoCupon: number
  observaciones?: string
  horaEntrega?: string
  cobrada: boolean
  pagos: Pago[]
  items: ItemComanda[]
  /** Delivery: moto asignada y cuándo salió */
  repartidorId?: string
  repartidorNombre?: string
  asignadaAt?: string
  entregadaAt?: string
  /** Cocina: cuándo entró y cuándo quedó listo */
  cocinaAt?: string
  listoAt?: string
  /** Solo en reportes */
  sucursalId?: string
  createdAt: string
  updatedAt: string
}

/** Datos para crear una comanda (sin campos que asigna el sistema) */
export type NuevaComanda = Omit<Comanda, 'id' | 'numero' | 'estado' | 'createdAt' | 'updatedAt' | 'cajaId' | 'sucursalId' | 'repartidorId' | 'repartidorNombre' | 'asignadaAt' | 'entregadaAt' | 'cocinaAt' | 'listoAt'>

/** Moto / repartidor de un local */
export interface Repartidor {
  id: string
  nombre: string
  dni?: string
  telefono?: string
  activo: boolean
}

export type FormatoTicket = 'chico' | 'normal' | 'grande'

export interface Impresora {
  id: string
  nombre: string
  imprimeMostrador: boolean
  imprimeDelivery: boolean
  copias: number
  ancho: number
  /** Tamaño de letra del ticket */
  formato?: FormatoTicket
  /** false: la comandera imprime sin precios ni totales (p. ej. cocina) */
  mostrarPrecios?: boolean
  ultimoPing?: string
  /** Tiene token generado (vinculada o esperando que el programa se conecte) */
  conToken?: boolean
  /** Lo reporta el programa de Windows */
  impresoraWindows?: string
  pcNombre?: string
  versionPrograma?: string
  vinculadaAt?: string
}

export type LineaTicket =
  | { t: 'text'; text: string; size?: 'small' | 'normal' | 'tall' | 'large' | 'xl'; bold?: boolean; align?: 'left' | 'center' | 'right'; invert?: boolean }
  | { t: 'line'; char?: string }
  | { t: 'feed'; n: number }
  | { t: 'cut' }

export type TipoPrintJob = 'comanda' | 'reimpresion' | 'anulacion' | 'cuenta' | 'prueba' | 'cierre'

export interface PrintJob {
  id: string
  impresoraId: string
  comandaId?: string
  tipo: TipoPrintJob
  contenido: LineaTicket[]
  copias: number
  estado: 'pendiente' | 'imprimiendo' | 'impreso' | 'error'
  intentos: number
  error?: string
  createdAt: string
  printedAt?: string
}

export const ESTADOS: { key: EstadoComanda; label: string }[] = [
  { key: 'pendiente', label: 'Pendiente' },
  { key: 'en_preparacion', label: 'En preparación' },
  { key: 'listo', label: 'Listo' },
  { key: 'en_camino', label: 'En camino' },
  { key: 'entregado', label: 'Entregado' },
  { key: 'anulada', label: 'Anulada' },
]

export const FORMAS_PAGO: { key: FormaPago; label: string }[] = [
  { key: 'efectivo', label: 'Efectivo' },
  { key: 'mercado_pago', label: 'Mercado Pago' },
  { key: 'tarjeta', label: 'Tarjeta' },
  { key: 'credito', label: 'Crédito' },
  { key: 'transferencia', label: 'Transferencia' },
  { key: 'pedidosya', label: 'PedidosYa (online)' },
  { key: 'rappi', label: 'Rappi (online)' },
]

// ---------------------------------------------------------------------
// Stock
// ---------------------------------------------------------------------
export interface StockItem {
  ingredienteId: string
  /** En la unidad base del ingrediente (un / g / ml) */
  cantidad: number
  minimo: number
}

export type TipoMovStock = 'ingreso' | 'venta' | 'ajuste' | 'decomiso'

export interface StockMovimiento {
  id: string
  sucursalId: string
  ingredienteId: string
  tipo: TipoMovStock
  /** Positiva suma, negativa resta */
  cantidad: number
  costo?: number
  ingresoId?: string
  comandaId?: string
  motivo?: string
  creadoPor?: string
  createdAt: string
}

export interface IngresoMercaderia {
  id: string
  sucursalId: string
  proveedor?: string
  comprobante?: string
  observaciones?: string
  total: number
  pagadoConCaja: boolean
  creadoPor?: string
  createdAt: string
  items: { ingredienteId: string; cantidad: number; costo: number }[]
}

export interface NuevoIngreso {
  items: { ingredienteId: string; cantidad: number; costo: number }[]
  proveedor?: string
  comprobante?: string
  observaciones?: string
  actualizarCosto: boolean
  pagarConCaja: boolean
}

/** Movimiento de caja con los datos de su caja, para reportes */
export interface MovimientoReporte extends MovimientoCaja {
  sucursalId: string
  cajaTurno: string
  cajaFecha: string
}

// ---------------------------------------------------------------------
// Importación automática de pedidos (PedidosYa)
// ---------------------------------------------------------------------
export type EstadoPedidoExterno = 'pendiente' | 'procesando' | 'importado' | 'error' | 'ignorado'

/** Ticket que capturó el programa de Windows */
export interface PedidoExterno {
  id: string
  canal: CanalVenta
  texto: string
  formato: 'texto' | 'imagen'
  numeroExterno?: string
  estado: EstadoPedidoExterno
  error?: string
  /** Lo que se interpretó (o se importó) */
  datos?: unknown
  comandaId?: string
  createdAt: string
  procesadoAt?: string
}

/** "Así se llama en PedidosYa" -> producto del menú (o ignorar la línea) */
export interface MapeoExterno {
  id: string
  canal: CanalVenta
  texto: string
  productoId?: string
  variante?: 'entera' | 'mitad'
  ignorar: boolean
}

/** Lo que se manda a importar_pedido_externo() */
export interface ImportacionPedido {
  tipo: TipoComanda
  clienteNombre?: string
  clienteTel?: string
  direccion?: string
  observaciones?: string
  numeroExterno?: string
  subtotal: number
  costoEnvio: number
  descuento: number
  adicional: number
  total: number
  cobrada: boolean
  /** De qué gestor vino */
  canal?: 'pedidosya' | 'mercadopago' | 'rappi'
  items: { productoId?: string; descripcion: string; variante?: Variante; cantidad: number; precioUnit: number; nota?: string }[]
  pagos: Pago[]
}

// ---------------------------------------------------------------------
// Pedido a fábrica
// ---------------------------------------------------------------------
export type EstadoPedidoFabrica = 'pendiente' | 'recibido' | 'anulado'
export interface PedidoFabricaItem {
  id: string
  ingredienteId?: string
  /** Producto del menú (no suma al stock al recibirlo) */
  productoId?: string
  nombre: string
  unidad: UnidadIngrediente
  /** Se pidió por presentación (ej.: "Paquete"): cantidad y recibido van en presentaciones */
  presentacion?: string
  /** Unidades (de la unidad del ingrediente) que trae cada presentación; 1 = sin presentación */
  factor: number
  cantidad: number
  /** Lo que llegó (al recibir). 0 = no llegó */
  recibido?: number
}
/** Fila de la planilla de fábrica. clave: id del ingrediente, o "p:" + id del producto */
export interface PlanillaFabricaItem {
  clave: string
  presentacion?: string
  factor: number
}

export interface PedidoFabrica {
  id: string
  sucursalId: string
  numero: number
  /** Fecha del pedido (YYYY-MM-DD) */
  fecha: string
  notas?: string
  estado: EstadoPedidoFabrica
  creadoPor?: string
  createdAt: string
  recibidoAt?: string
  recibidoPor?: string
  items: PedidoFabricaItem[]
}

// ---- Administrador general de CloudTicket
export interface SaLocal {
  id: string
  nombre: string
  vence?: string
  plan: Plan
  activa: boolean
  esPrincipal: boolean
  createdAt: string
}
export interface SaCuenta {
  id: string
  nombre: string
  plan: Plan
  createdAt: string
  locales: SaLocal[]
  usuarios: Usuario[]
}
