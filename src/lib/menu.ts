import type { AjusteLocal, Categoria, Ingrediente, Producto, PromoSlot, RecetaItem, Variante, Zona } from '../types'
import type { Catalogo, MenuData, Repo } from '../data/repo'
import * as ejemplo from '../data/menu'
import { diaDelNegocio, disponibleHoy } from './dias'

/**
 * Arma el catálogo que ve un local: menú madre + productos propios,
 * con los precios del local, sin ocultos ni inactivos.
 */
export function resolverCatalogo(menu: MenuData, zonas: Zona[], sucursalId: string, dia = diaDelNegocio(), ahora = Date.now()): Catalogo {
  // Activa, o activada por un rato que todavía no venció
  const vigente = (activa: boolean, hasta?: string | null) => activa || (!!hasta && Date.parse(hasta) > ahora)
  const ajustes = new Map(menu.ajustes.map(a => [a.productoId, a]))
  // Contenedoras que en este local no agrupan: sus categorías quedan sueltas
  const sueltas = new Set(menu.categoriasSueltas ?? [])
  const cats = menu.categorias.map(c => (c.padreId && sueltas.has(c.padreId) ? { ...c, padreId: undefined } : c))
  const porId = new Map(cats.map(c => [c.id, c]))
  // Categorías del menú madre que este local no muestra (ni sus productos). Ocultar la de afuera oculta las de adentro.
  const ocultas = new Set((menu.categoriasOcultas ?? []).flatMap(id => [id, ...cats.filter(c => c.padreId === id).map(c => c.id)]))
  // Fuera de sus días, la categoría (y lo que tiene adentro) no se ofrece
  const hoy = (c?: Categoria) => !c || disponibleHoy(c.dias, dia)
  const enLocal = (c: Categoria) => vigente(c.activa, c.activaHasta) && hoy(c) && !ocultas.has(c.id) && (!c.sucursalId || c.sucursalId === sucursalId)
  const padreVisible = (c: Categoria) => { const p = c.padreId ? porId.get(c.padreId) : undefined; return !p || enLocal(p) }
  const envioGratis = (id: string) => {
    const c = porId.get(id)
    return !!c && (!!c.incluyeEnvio || !!(c.padreId && porId.get(c.padreId)?.incluyeEnvio))
  }
  const productos = menu.productos
    .filter(p => vigente(p.activo, p.activoHasta) && (!p.sucursalId || p.sucursalId === sucursalId) && !ocultas.has(p.categoriaId))
    .filter(p => !ajustes.get(p.id)?.oculto)
    .filter(p => {
      const c = porId.get(p.categoriaId)
      return disponibleHoy(p.dias, dia) && hoy(c) && hoy(c?.padreId ? porId.get(c.padreId) : undefined)
    })
    .map(p => {
      const a = ajustes.get(p.id)
      return {
        ...p,
        precio: a?.precio ?? p.precio,
        precioMitad: p.precioMitad == null ? undefined : a?.precioMitad ?? p.precioMitad,
        agotado: !!a?.agotado,
        // Envío gratis: lo marca la promo o su categoría (o la categoría de afuera)
        incluyeEnvio: p.incluyeEnvio || envioGratis(p.categoriaId),
      }
    })
  const conProductos = cats
    .filter(c => enLocal(c) && padreVisible(c))
    .filter(c => productos.some(p => p.categoriaId === c.id))
  // Las contenedoras (ej.: una marca) aparecen si tienen alguna categoría visible adentro
  const contenedoras = cats
    .filter(c => enLocal(c) && !conProductos.includes(c) && conProductos.some(h => h.padreId === c.id))
  const categorias = [...conProductos, ...contenedoras].sort((a, b) => a.orden - b.orden)
  return { categorias, productos, zonas }
}

/** Precio efectivo de un producto en un local */
export function precioEnLocal(p: Producto, a?: AjusteLocal) {
  return {
    precio: a?.precio ?? p.precio,
    precioMitad: p.precioMitad == null ? undefined : a?.precioMitad ?? p.precioMitad,
  }
}

// ---------------------------------------------------------------------
// Costos
// ---------------------------------------------------------------------

/** Divisor para pasar del costo cargado (por kg / litro / unidad) a la unidad de la receta */
export const divisorUnidad = (u: Ingrediente['unidad']) => (u === 'un' ? 1 : 1000)
export const unidadCorta = (u: Ingrediente['unidad']) => (u === 'un' ? 'u.' : u)
export const unidadCosto = (u: Ingrediente['unidad']) => (u === 'un' ? 'unidad' : u === 'g' ? 'kilo' : 'litro')

/** Une ingredientes repetidos de una receta sumando sus cantidades */
export function unirReceta(receta: RecetaItem[]): RecetaItem[] {
  const m = new Map<string, number>()
  for (const r of receta) if (r.cantidad > 0) m.set(r.ingredienteId, (m.get(r.ingredienteId) ?? 0) + r.cantidad)
  return [...m].map(([ingredienteId, cantidad]) => ({ ingredienteId, cantidad }))
}

export function costoReceta(receta: RecetaItem[], ingredientes: Ingrediente[]) {
  let total = 0
  for (const r of receta) {
    const i = ingredientes.find(x => x.id === r.ingredienteId)
    if (i) total += (r.cantidad * i.costo) / divisorUnidad(i.unidad)
  }
  return total
}

/**
 * Costo de un producto. Mitad = mitad de la receta.
 * Promos: costo de los fijos + promedio de lo que se puede elegir en cada grupo.
 */
export function costoProducto(p: Producto, productos: Producto[], ingredientes: Ingrediente[], variante: Variante = 'entera', profundidad = 0): number {
  if (profundidad > 3) return 0
  if (p.tipo !== 'promo') {
    const c = costoReceta(p.receta, ingredientes)
    return variante === 'mitad' ? c / 2 : c
  }
  let total = 0
  for (const f of p.fijos) {
    const x = productos.find(y => y.id === f.productoId)
    if (x) total += f.cantidad * costoProducto(x, productos, ingredientes, f.variante, profundidad + 1)
  }
  for (const s of p.slots) {
    const opciones = opcionesSlot(s, productos).filter(y => y.activo)
    if (!opciones.length) continue
    const prom = opciones.reduce((acc, y) => acc + costoProducto(y, productos, ingredientes, 'entera', profundidad + 1), 0) / opciones.length
    total += s.cantidad * prom
  }
  return total
}

/** Margen sobre el precio de venta, en % */
export const margen = (precio: number, costo: number) => (precio > 0 ? ((precio - costo) / precio) * 100 : 0)

// ---------------------------------------------------------------------
// Menú de ejemplo
// ---------------------------------------------------------------------

/** Carga el menú de ejemplo (ingredientes, categorías, productos y promos) en el menú madre */
export async function importarMenuEjemplo(repo: Repo, onProgreso?: (texto: string) => void) {
  const ing = new Map<string, string>()
  onProgreso?.('Cargando ingredientes')
  for (const i of ejemplo.ingredientes) {
    const g = await repo.guardarIngrediente({ nombre: i.nombre, unidad: i.unidad, costo: i.costo, activo: true })
    ing.set(i.key, g.id)
  }
  const cat = new Map<string, string>()
  onProgreso?.('Cargando categorías')
  for (const [orden, c] of ejemplo.categorias.entries()) {
    const g = await repo.guardarCategoria({ nombre: c.nombre, color: c.color, orden, activa: true })
    cat.set(c.key, g.id)
  }
  const prod = new Map<string, string>()
  // Primero los productos y extras, después las promos (que los referencian)
  const orden = [...ejemplo.productos.filter(p => p.tipo !== 'promo'), ...ejemplo.productos.filter(p => p.tipo === 'promo')]
  for (const [i, p] of orden.entries()) {
    onProgreso?.(`Cargando productos (${i + 1} de ${orden.length})`)
    const g = await repo.guardarProducto({
      categoriaId: cat.get(p.categoria)!,
      tipo: p.tipo ?? 'producto',
      codigo: p.codigo,
      nombre: p.nombre,
      descripcion: p.descripcion,
      precio: p.precio,
      precioMitad: p.precioMitad,
      admiteCoccion: !!p.coccion,
      incluyeEnvio: !!p.incluyeEnvio,
      orden: i,
      activo: true,
      receta: (p.receta ?? []).map(([k, cantidad]) => ({ ingredienteId: ing.get(k)!, cantidad })),
      fijos: (p.fijos ?? []).map(f => ({ productoId: prod.get(f.producto)!, cantidad: f.cantidad, variante: f.variante ?? 'entera' })),
      slots: (p.slots ?? []).map((s, j) => ({ id: `nuevo-${j}`, nombre: s.nombre, categoriaId: cat.get(s.categoria)!, cantidad: s.cantidad })),
    })
    prod.set(p.key, g.id)
  }
}

/** Mensaje cuando se quiere borrar un ingrediente que está en recetas */
export function errorIngredienteEnUso(productos: string[]) {
  const lista = productos.slice(0, 5).join(', ') + (productos.length > 5 ? ` y ${productos.length - 5} más` : '')
  return `No se puede eliminar: está en la receta de ${productos.length === 1 ? '' : `${productos.length} productos: `}${lista}. Sacalo de esas recetas primero.`
}

/** "NAPOLES › PIZZAS" para una categoría que va dentro de otra */
export function nombreCategoria(c: Categoria | undefined, categorias: Categoria[]) {
  if (!c) return ''
  const p = c.padreId ? categorias.find(x => x.id === c.padreId) : undefined
  return p ? `${p.nombre} › ${c.nombre}` : c.nombre
}

/** Categorías en orden de árbol: cada contenedora seguida de las que tiene adentro */
export function ordenArbol(categorias: Categoria[]): { c: Categoria; nivel: 0 | 1 }[] {
  const ids = new Set(categorias.map(c => c.id))
  const orden = (a: Categoria, b: Categoria) => a.orden - b.orden || a.nombre.localeCompare(b.nombre)
  const raiz = categorias.filter(c => !c.padreId || !ids.has(c.padreId)).sort(orden)
  return raiz.flatMap(r => [{ c: r, nivel: 0 as const }, ...categorias.filter(h => h.padreId === r.id).sort(orden).map(c => ({ c, nivel: 1 as const }))])
}

/** Productos que se pueden elegir en un grupo de promo: los elegidos a mano o los de la categoría */
export function opcionesSlot<T extends Pick<Producto, 'id' | 'categoriaId' | 'tipo'>>(s: PromoSlot, productos: T[]): T[] {
  if (s.productos?.length) {
    const orden = new Map(s.productos.map((id, i) => [id, i]))
    return productos.filter(y => orden.has(y.id) && y.tipo !== 'promo').sort((a, b) => orden.get(a.id)! - orden.get(b.id)!)
  }
  return productos.filter(y => y.categoriaId === s.categoriaId && y.tipo === 'producto')
}
