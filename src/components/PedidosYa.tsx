import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Categoria, Comanda, MapeoExterno, NuevaComanda, PedidoExterno, Producto } from '../types'
import { repo } from '../data'
import { mensajeError, useApp } from '../store/app'
import { hora, money } from '../lib/format'
import { asociarItems, faltantes, interpretarPedido, normalizar, parsearTicket, TICKET_EJEMPLO, type ItemAsociado } from '../lib/pedidosya'
import { Btn, Confirmar, inputCls } from './ui'

const ESTADOS: Record<PedidoExterno['estado'], { label: string; cls: string }> = {
  pendiente: { label: 'Esperando', cls: 'bg-muzza-claro text-tinta' },
  procesando: { label: 'Procesando', cls: 'bg-muzza-claro text-tinta' },
  importado: { label: 'Importado', cls: 'bg-albahaca-claro text-albahaca' },
  error: { label: 'Revisar', cls: 'bg-tomate text-white' },
  ignorado: { label: 'Ignorado', cls: 'bg-linea text-gris' },
}

type Pestana = 'pedidos' | 'asociados' | 'probar'

/** Importación automática de pedidos de PedidosYa */
export function PedidosYa({ onClose, embebido }: { onClose?: () => void; embebido?: boolean }) {
  const { pedidosExternos, cargarExternos, procesarExternos } = useApp()
  const [pestana, setPestana] = useState<Pestana>('pedidos')
  const errores = (pedidosExternos ?? []).filter(p => p.estado === 'error').length

  useEffect(() => { cargarExternos() }, [cargarExternos])

  const secciones = [['pedidos', `Pedidos${errores ? ` (${errores} a revisar)` : ''}`], ['asociados', 'Productos asociados'], ['probar', 'Probar un ticket']] as const
  const contenido = pedidosExternos === null ? (
    <p className="rounded-xl bg-muzza-claro p-4">Falta actualizar la base de datos: corré en Supabase la migración <b>0010_spool_y_pedidosya.sql</b>.</p>
  ) : pestana === 'pedidos' ? <ListaPedidos pedidos={pedidosExternos} onCambio={async () => { await procesarExternos(); await cargarExternos() }} />
    : pestana === 'asociados' ? <Asociados />
    : <Probar />
  // Dentro de Administración (se puede entrar con la caja cerrada)
  if (embebido) return (
    <div className="mx-auto max-w-5xl px-4 py-5">
      <nav className="mb-4 flex flex-wrap gap-1 rounded-lg bg-superficie p-1 ring-1 ring-linea" aria-label="Secciones de PedidosYa">
        {secciones.map(([k, l]) => (
          <button key={k} onClick={() => setPestana(k)} aria-current={pestana === k}
            className={`h-9 rounded-md px-3 font-semibold ${pestana === k ? 'bg-albahaca text-sobre-albahaca' : 'text-tinta hover:bg-harina'}`}>{l}</button>
        ))}
      </nav>
      {contenido}
    </div>
  )
  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-harina">
      <header className="flex flex-wrap items-center gap-3 bg-barra px-4 py-3 text-white">
        <button onClick={onClose} className="h-10 rounded-lg bg-white/15 px-3 font-semibold hover:bg-white/25">Volver</button>
        <h1 className="font-cond text-3xl font-bold leading-none">Pedidos PedidosYa</h1>
        <nav className="flex flex-wrap gap-1 rounded-lg bg-white/10 p-1 sm:ml-auto" aria-label="Secciones">
          {secciones.map(([k, l]) => (
            <button key={k} onClick={() => setPestana(k)} aria-current={pestana === k}
              className={`h-9 rounded-md px-3 font-semibold ${pestana === k ? 'bg-albahaca text-sobre-albahaca' : 'text-white/85 hover:text-white'}`}>{l}</button>
          ))}
        </nav>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl px-4 py-5">
          {contenido}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------
function ListaPedidos({ pedidos, onCambio }: { pedidos: PedidoExterno[]; onCambio: () => Promise<void> }) {
  const { comandas, caja, avisar } = useApp()
  const [abierto, setAbierto] = useState<string | null>(() => pedidos.find(p => p.estado === 'error')?.id ?? null)
  const [ignorar, setIgnorar] = useState<PedidoExterno | null>(null)

  const intentar = async (f: () => Promise<unknown>, ok?: string) => {
    try { await f(); if (ok) avisar(ok); await onCambio() } catch (e) { avisar(mensajeError(e), 'error') }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h2 className="font-cond text-3xl font-bold">Pedidos recibidos</h2>
          <p className="text-[15px] text-gris">
            Los manda el programa de Windows cuando GoWin imprime un pedido. Se cargan solos como comanda (canal PedidosYa) mientras la caja está abierta.
          </p>
        </div>
      </div>
      {!caja && <p className="rounded-xl bg-muzza-claro p-3 text-[15px]">La caja está cerrada: los pedidos quedan esperando hasta que se abra.</p>}
      <ul className="space-y-2">
        {pedidos.map(p => {
          const est = ESTADOS[p.estado]
          const c = comandas.find(x => x.id === p.comandaId)
          const t = parsearTicket(p.texto)
          const ver = abierto === p.id
          return (
            <li key={p.id} className="rounded-xl bg-superficie ring-1 ring-linea">
              <button onClick={() => setAbierto(ver ? null : p.id)} aria-expanded={ver} className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left">
                <span className="w-12 text-sm tabular-nums text-gris">{hora(p.createdAt)}</span>
                <span className={`rounded px-2 py-0.5 text-xs font-bold ${est.cls}`}>{est.label}</span>
                <span className="font-semibold">{p.numeroExterno || t.numero ? `#${p.numeroExterno || t.numero}` : 'Sin número'}</span>
                <span className="min-w-0 flex-1 truncate text-gris">{t.cliente ?? ''}{p.error && p.estado !== 'importado' ? ` · ${p.error}` : ''}</span>
                {c && <span className="text-sm font-semibold">Comanda #{c.numero}</span>}
                {t.total != null && <span className="font-cond text-xl font-bold tabular-nums">{money(t.total)}</span>}
              </button>
              {ver && (
                <div className="space-y-3 border-t border-linea p-4">
                  {p.estado === 'error' && <Asociador pedido={p} onListo={() => intentar(() => repo.marcarPedidoExterno(p.id, 'pendiente'), 'Reintentando…')} />}
                  {p.estado === 'importado' && <CorregirImportado pedido={p} comanda={c} />}
                  <details open={p.estado !== 'error'}>
                    <summary className="cursor-pointer text-sm font-semibold text-gris">Ticket capturado</summary>
                    <pre className="mt-2 max-h-80 overflow-auto rounded-lg bg-harina p-3 font-mono text-[13px] leading-snug whitespace-pre-wrap">{p.texto}</pre>
                  </details>
                  <div className="flex flex-wrap gap-2">
                    {(p.estado === 'error' || p.estado === 'ignorado') && <Btn onClick={() => intentar(() => repo.marcarPedidoExterno(p.id, 'pendiente'), 'Reintentando…')}>Reintentar</Btn>}
                    {(p.estado === 'error' || p.estado === 'pendiente') && <Btn tono="fantasma" onClick={() => setIgnorar(p)}>Ignorar este pedido</Btn>}
                  </div>
                </div>
              )}
            </li>
          )
        })}
        {!pedidos.length && (
          <li className="rounded-xl bg-superficie p-8 text-center text-gris ring-1 ring-linea">
            Todavía no llegó ningún pedido. Activá la importación en el programa de Windows (sección "Importación automática de pedidos").
          </li>
        )}
      </ul>
      {ignorar && (
        <Confirmar texto="¿Ignorar este pedido?" detalle="No se carga en la caja. Usalo si es un pedido de prueba o si ya lo cargaste a mano." accion="Ignorar"
          onNo={() => setIgnorar(null)} onSi={() => { const p = ignorar; setIgnorar(null); intentar(() => repo.marcarPedidoExterno(p.id, 'ignorado', 'Ignorado a mano'), 'Pedido ignorado') }} />
      )}
    </div>
  )
}

/** Para un pedido con productos que no se reconocieron: elegir a qué producto corresponde cada uno */
function Asociador({ pedido, onListo }: { pedido: PedidoExterno; onListo: () => void }) {
  const { catalogo, avisar } = useApp()
  const [mapeos, setMapeos] = useState<MapeoExterno[] | null>(null)
  const [eleccion, setEleccion] = useState<Record<string, { productoId?: string; variante?: 'entera' | 'mitad'; ignorar?: boolean }>>({})
  const [guardando, setGuardando] = useState(false)
  useEffect(() => { repo.listMapeos().then(setMapeos).catch(() => setMapeos([])) }, [])

  const items = useMemo(() => mapeos ? asociarItems(parsearTicket(pedido.texto).items, catalogo.productos, mapeos) : [], [mapeos, pedido.texto, catalogo.productos])
  const faltan = faltantes(items)
  // Si acá se reconocen pero el servidor no pudo (ej.: nombre parecido), se confirman a mano:
  // al guardarlos quedan asociados y el servidor ya los toma siempre
  const confirmar = !faltan.length
  const sinReconocer = confirmar ? items.filter(i => !i.ignorar && i.producto && i.como !== 'asociado') : faltan
  const valorDe = (i: ItemAsociado) => eleccion[normalizar(i.nombre)] ?? (confirmar && i.producto ? { productoId: i.producto.id, variante: i.variante } : {})
  if (!mapeos) return null
  if (!items.length) return <p className="rounded-lg bg-tomate-claro p-3 text-[15px] text-tomate">{pedido.error ?? 'No se encontraron productos en el ticket.'} Si el formato del ticket es distinto, mandame una foto para ajustar la lectura.</p>
  if (!sinReconocer.length) return (
    <p className="rounded-lg bg-albahaca-claro p-3 text-[15px]">
      Ahora todos los productos de este pedido ya se reconocen (se asociaron después de que llegó). Tocá <b>Reintentar</b> para cargarlo.
    </p>
  )

  const completo = sinReconocer.every(i => { const e = valorDe(i); return e.ignorar || e.productoId })
  const guardar = async () => {
    setGuardando(true)
    try {
      for (const i of sinReconocer) {
        const e = valorDe(i)
        await repo.guardarMapeo({ canal: 'pedidosya', texto: normalizar(i.nombre), productoId: e.productoId, variante: e.variante, ignorar: !!e.ignorar })
      }
      avisar('Productos asociados: la próxima vez se reconocen solos')
      onListo()
    } catch (e) { avisar(mensajeError(e), 'error') }
    setGuardando(false)
  }

  return (
    <div className="space-y-3 rounded-xl bg-tomate-claro/60 p-4">
      <p className="font-semibold">{confirmar
        ? 'Estos productos no se pudieron cargar solos. Confirmá (o cambiá) a cuál de tu menú corresponden (se guarda para siempre):'
        : 'Estos productos de PedidosYa no se reconocieron. Elegí a cuál de tu menú corresponden (se guarda para siempre):'}</p>
      {sinReconocer.map(i => (
        <FilaAsociar key={i.nombre} item={i} productos={catalogo.productos} valor={valorDe(i)}
          onChange={v => setEleccion(e => ({ ...e, [normalizar(i.nombre)]: v }))} />
      ))}
      <Btn tono="albahaca" disabled={!completo || guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar y cargar el pedido'}</Btn>
    </div>
  )
}

/** Pedido ya importado con algún producto mal asociado: se corrige la asociación (para siempre) y la comanda */
function CorregirImportado({ pedido, comanda }: { pedido: PedidoExterno; comanda?: Comanda }) {
  const { catalogo, avisar, sesion, refrescar } = useApp()
  const [abierto, setAbierto] = useState(false)
  const [mapeos, setMapeos] = useState<MapeoExterno[] | null>(null)
  const [eleccion, setEleccion] = useState<Record<string, { productoId?: string; variante?: 'entera' | 'mitad'; ignorar?: boolean }>>({})
  const [guardando, setGuardando] = useState(false)
  useEffect(() => { if (abierto && !mapeos) repo.listMapeos().then(setMapeos).catch(() => setMapeos([])) }, [abierto, mapeos])
  const items = useMemo(() => mapeos ? asociarItems(parsearTicket(pedido.texto).items, catalogo.productos, mapeos) : [], [mapeos, pedido.texto, catalogo.productos])
  if (!sesion?.puedeDescontar) return null
  if (!abierto) return <Btn onClick={() => setAbierto(true)}>Corregir productos</Btn>
  if (!mapeos) return null
  const valorDe = (i: ItemAsociado) => eleccion[normalizar(i.nombre)] ?? (i.ignorar ? { ignorar: true } : i.producto ? { productoId: i.producto.id, variante: i.variante } : {})
  const completo = items.every(i => { const e = valorDe(i); return e.ignorar || e.productoId })
  const editable = !!comanda // solo comandas de la caja abierta

  const guardar = async () => {
    setGuardando(true)
    try {
      const nuevos: MapeoExterno[] = [...mapeos]
      for (const i of items) {
        const e = valorDe(i)
        const cambio = e.ignorar ? !i.ignorar : e.productoId !== i.producto?.id || (e.variante ?? undefined) !== (i.variante ?? undefined)
        if (!cambio) continue
        const m = { canal: 'pedidosya' as const, texto: normalizar(i.nombre), productoId: e.productoId, variante: e.variante, ignorar: !!e.ignorar }
        await repo.guardarMapeo(m)
        const k = nuevos.findIndex(x => x.texto === m.texto)
        if (k >= 0) nuevos[k] = { ...nuevos[k], ...m }; else nuevos.push(m as MapeoExterno)
      }
      if (comanda) {
        const r = interpretarPedido(pedido.texto, catalogo.productos, nuevos)
        if (r.error || !r.importacion) throw new Error(r.error ?? 'No se pudo volver a leer el pedido')
        const imp = r.importacion
        const datos: NuevaComanda = {
          ...comanda,
          items: imp.items.map((x, n) => ({ id: `c${n}`, productoId: x.productoId, descripcion: x.descripcion, variante: x.variante, cantidad: x.cantidad, precioUnit: x.precioUnit, nota: x.nota, componentes: [] })),
          subtotal: imp.subtotal, descuento: imp.descuento, adicional: imp.adicional, total: imp.total,
          pagos: comanda.estado === 'anulada' ? comanda.pagos : imp.pagos,
        }
        await repo.actualizarComanda(comanda.id, datos)
        await refrescar()
        avisar(`Comanda #${comanda.numero} corregida. La próxima vez se asocian solos`)
      } else {
        avisar('Asociación corregida: la próxima vez se reconocen bien. La comanda es de una caja cerrada y no se cambia')
      }
      setAbierto(false); setMapeos(null); setEleccion({})
    } catch (e) { avisar(mensajeError(e), 'error') }
    setGuardando(false)
  }

  return (
    <div className="space-y-3 rounded-xl bg-harina p-4">
      <p className="font-semibold">Elegí a qué producto de tu menú corresponde cada uno (se guarda para siempre):</p>
      {!editable && <p className="text-[15px] text-gris">La comanda es de una caja cerrada: se corrige la asociación para los próximos pedidos, pero esta comanda queda como está.</p>}
      {items.map(i => (
        <FilaAsociar key={i.nombre} item={i} productos={catalogo.productos} valor={valorDe(i)}
          onChange={v => setEleccion(e => ({ ...e, [normalizar(i.nombre)]: v }))} />
      ))}
      <div className="flex flex-wrap gap-2">
        <Btn tono="albahaca" disabled={!completo || guardando} onClick={guardar}>{guardando ? 'Guardando…' : editable ? 'Guardar y corregir la comanda' : 'Guardar asociación'}</Btn>
        <Btn tono="fantasma" onClick={() => { setAbierto(false); setEleccion({}) }}>Cancelar</Btn>
      </div>
    </div>
  )
}

function FilaAsociar({ item, productos, valor, onChange }: {
  item: ItemAsociado; productos: Producto[]; valor: { productoId?: string; variante?: 'entera' | 'mitad'; ignorar?: boolean }
  onChange: (v: { productoId?: string; variante?: 'entera' | 'mitad'; ignorar?: boolean }) => void
}) {
  const { catalogo } = useApp()
  const p = productos.find(x => x.id === valor.productoId)
  const sugeridos = item.sugerencias
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-superficie p-3 ring-1 ring-linea">
      <div className="min-w-[180px] flex-1">
        <div className="font-semibold">{item.cantidad} x {item.nombre}</div>
        {item.precio != null && <div className="text-sm text-gris">{money(item.precio)} en PedidosYa</div>}
      </div>
      <ElegirProducto categorias={catalogo.categorias} productos={productos} sugeridos={sugeridos} etiqueta={item.nombre}
        valor={valor.ignorar ? null : valor.productoId ?? ''}
        onChange={v => v === null ? onChange({ ignorar: true }) : onChange({ productoId: v || undefined, variante: undefined })} />
      {p && p.precioMitad != null && (
        <select aria-label={`Variante de ${item.nombre}`} value={valor.variante ?? 'entera'} onChange={e => onChange({ ...valor, variante: e.target.value as 'entera' | 'mitad' })}
          className="h-10 rounded-lg border border-linea bg-superficie px-2">
          <option value="entera">Entera</option><option value="mitad">Mitad</option>
        </select>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------
function Asociados() {
  const { menu, avisar } = useApp()
  const [mapeos, setMapeos] = useState<MapeoExterno[] | null>(null)
  const [nuevo, setNuevo] = useState<{ texto: string; productoId: string | null }>({ texto: '', productoId: '' })
  const [vuelta, setVuelta] = useState(0)
  const cargar = useCallback(async () => setMapeos(await repo.listMapeos()), [])
  useEffect(() => { cargar().catch(e => avisar(mensajeError(e), 'error')) }, [cargar, avisar])
  // Todos los productos del menú (también los que hoy no se ofrecen), agrupados por categoría
  const opciones = useMemo(() => {
    const cats = [...menu.categorias].sort((a, b) => a.orden - b.orden)
    return cats.map(c => ({ c, productos: menu.productos.filter(p => p.categoriaId === c.id && p.tipo !== 'extra').sort((a, b) => a.orden - b.orden) }))
      .filter(g => g.productos.length)
  }, [menu])
  const guardar = async (texto: string, productoId: string | null) => {
    if (productoId === '') return
    try {
      await repo.guardarMapeo({ canal: 'pedidosya', texto: normalizar(texto), productoId: productoId ?? undefined, ignorar: productoId === null })
      await cargar()
      avisar('Asociación guardada: los próximos pedidos la usan')
    } catch (e) { avisar(mensajeError(e), 'error') }
  }
  // valor: id del producto, '' sin elegir, null = se ignora
  const selectProducto = (valor: string | null, onChange: (v: string | null) => void, etiqueta: string) => (
    <ElegirProducto categorias={opciones.map(g => g.c)} productos={opciones.flatMap(g => g.productos)} etiqueta={etiqueta}
      valor={valor} onChange={onChange} />
  )
  return (
    <div className="space-y-3">
      <div>
        <h2 className="font-cond text-3xl font-bold">Productos asociados</h2>
        <p className="text-[15px] text-gris">Cómo se llama cada producto en PedidosYa y a cuál de tu menú corresponde. Sirve para todos los locales. Los que tienen el mismo nombre que en tu menú se reconocen solos; si se reconoce mal (por ejemplo, hay dos productos con el mismo nombre), asocialo acá y desde el próximo pedido se usa este.</p>
      </div>
      <form className="flex flex-wrap items-center gap-2 rounded-xl bg-superficie p-3 ring-1 ring-linea"
        onSubmit={async e => { e.preventDefault(); if (!nuevo.texto.trim()) return; await guardar(nuevo.texto, nuevo.productoId); setNuevo({ texto: '', productoId: '' }); setVuelta(v => v + 1) }}>
        <input value={nuevo.texto} onChange={e => setNuevo({ ...nuevo, texto: e.target.value })} placeholder="Nombre como viene en PedidosYa"
          aria-label="Nombre como viene en PedidosYa" className={`${inputCls} h-10 min-w-0 flex-1`} />
        <span className="text-gris">→</span>
        <span key={vuelta} className="contents">{selectProducto(nuevo.productoId, v => setNuevo({ ...nuevo, productoId: v }), 'el nombre nuevo')}</span>
        <Btn tono="albahaca" type="submit" disabled={!nuevo.texto.trim() || nuevo.productoId === ''}>Asociar</Btn>
      </form>
      <ul className="divide-y divide-linea rounded-xl bg-superficie ring-1 ring-linea">
        {mapeos?.map(m => (
          <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
            <span className="min-w-0 flex-1 font-mono text-[15px]">{m.texto}</span>
            <span className="text-gris">→</span>
            {selectProducto(m.ignorar ? null : m.productoId ?? '', v => guardar(m.texto, v), m.texto)}
            <button aria-label={`Quitar asociación de ${m.texto}`} title="Quitar (vuelve a reconocerse por el nombre)"
              onClick={async () => { try { await repo.eliminarMapeo(m.id); await cargar() } catch (e) { avisar(mensajeError(e), 'error') } }}
              className="size-8 rounded-full text-xl text-gris hover:bg-tomate-claro hover:text-tomate">×</button>
          </li>
        ))}
        {mapeos && !mapeos.length && <li className="px-4 py-8 text-center text-gris">Todavía no asociaste ningún producto. Cuando llegue un pedido con un producto que no se reconoce, lo asociás desde ahí.</li>}
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------------
function Probar() {
  const { catalogo, sucursalId, avisar, procesarExternos } = useApp()
  const [texto, setTexto] = useState(TICKET_EJEMPLO)
  const [mapeos, setMapeos] = useState<MapeoExterno[]>([])
  useEffect(() => { repo.listMapeos().then(setMapeos).catch(() => {}) }, [])
  const r = useMemo(() => interpretarPedido(texto, catalogo.productos, mapeos), [texto, catalogo.productos, mapeos])
  const t = r.ticket
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div>
        <h2 className="font-cond text-3xl font-bold">Probar un ticket</h2>
        <p className="mb-2 text-[15px] text-gris">Pegá el texto de un ticket (está en el programa, en "Último ticket capturado") para ver cómo se lee. No se carga nada.</p>
        <textarea id="ticket-prueba" value={texto} onChange={e => setTexto(e.target.value)} rows={22}
          className="w-full rounded-xl border border-linea bg-superficie p-3 font-mono text-[13px] leading-snug" />
        {repo.modo === 'demo' && sucursalId && (
          <Btn className="mt-2" onClick={async () => {
            const res = await repo.simularCaptura!(sucursalId, texto)
            avisar(res === 'nuevo' ? 'Ticket recibido como si viniera de GoWin' : 'Ese ticket ya había llegado (repetido)')
            await procesarExternos()
          }}>Simular que llegó este ticket</Btn>
        )}
      </div>
      <div className="space-y-3">
        <div className={`rounded-xl p-3 font-semibold ${r.error ? 'bg-tomate-claro text-tomate' : 'bg-albahaca-claro text-albahaca'}`}>
          {r.error ?? 'Se puede importar'}
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-xl bg-superficie p-4 text-[15px] ring-1 ring-linea">
          {([['Número', t.numero], ['Cliente', t.cliente], ['Teléfono', t.telefono], ['Dirección', t.direccion], ['Notas', t.notas],
            ['Tipo', t.retiro ? 'Retira en el local' : 'Delivery'], ['Pago', t.pago === 'efectivo' ? 'Efectivo (queda a cobrar)' : 'Online (cobrado)']] as const).map(([k, v]) => (
            <div key={k} className="contents"><dt className="text-gris">{k}</dt><dd className="font-medium">{v || '—'}</dd></div>
          ))}
        </dl>
        <ul className="divide-y divide-linea rounded-xl bg-superficie ring-1 ring-linea">
          {r.items.map((i, k) => (
            <li key={k} className="px-4 py-2.5">
              <div className="flex flex-wrap items-baseline gap-2">
                <b>{i.cantidad} x {i.nombre}</b>
                {i.precio != null && <span className="ml-auto tabular-nums">{money(i.precio)}</span>}
              </div>
              <div className={`text-sm ${i.producto || i.ignorar ? 'text-albahaca' : 'text-tomate'}`}>
                {i.ignorar ? 'Se ignora' : i.producto ? `→ ${i.producto.nombre}${i.variante === 'mitad' ? ' (mitad)' : ''} (${i.como === 'asociado' ? 'asociado' : i.como === 'nombre' ? 'mismo nombre' : 'nombre parecido'})` : 'No se reconoce'}
                {i.extras.length > 0 && <span className="text-gris"> · {i.extras.join(', ')}</span>}
              </div>
            </li>
          ))}
          {!r.items.length && <li className="px-4 py-6 text-center text-gris">No se encontraron productos.</li>}
        </ul>
        {r.importacion && (
          <dl className="grid grid-cols-[1fr_auto] gap-y-1 rounded-xl bg-superficie p-4 text-[15px] ring-1 ring-linea">
            <dt>Productos</dt><dd className="tabular-nums">{money(r.importacion.subtotal)}</dd>
            {r.importacion.costoEnvio > 0 && <><dt>Envío</dt><dd className="tabular-nums">{money(r.importacion.costoEnvio)}</dd></>}
            {r.importacion.adicional > 0 && <><dt>Adicional</dt><dd className="tabular-nums">{money(r.importacion.adicional)}</dd></>}
            {r.importacion.descuento > 0 && <><dt>Descuento</dt><dd className="tabular-nums">−{money(r.importacion.descuento)}</dd></>}
            <dt className="font-bold">Total</dt><dd className="font-bold tabular-nums">{money(r.importacion.total)}</dd>
          </dl>
        )}
      </div>
    </div>
  )
}

/**
 * Elegir un producto en dos pasos: primero la categoría y después el producto de esa categoría.
 * valor: id del producto, '' sin elegir, null = "no es un producto" (se ignora).
 */
function ElegirProducto({ categorias, productos, sugeridos = [], valor, onChange, etiqueta }: {
  categorias: Categoria[]; productos: Producto[]; sugeridos?: Producto[]; etiqueta: string
  valor: string | null; onChange: (v: string | null) => void
}) {
  const actual = valor ? productos.find(p => p.id === valor) : undefined
  const [cat, setCat] = useState<string>(() => valor === null ? '__ignorar' : actual?.categoriaId ?? (sugeridos.length ? '__parecidos' : ''))
  // Si cambia el producto de afuera (otra asociación), se acomoda la categoría
  useEffect(() => { if (actual && cat !== '__parecidos' && actual.categoriaId !== cat) setCat(actual.categoriaId) }, [actual?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const lista = cat === '__parecidos' ? sugeridos : productos.filter(p => p.categoriaId === cat)
  const conProductos = categorias.filter(c => productos.some(p => p.categoriaId === c.id))
  const cls = 'h-10 min-w-0 flex-1 rounded-lg border border-linea bg-superficie px-2'
  return (
    <div className="flex min-w-[260px] flex-[2] flex-wrap gap-2">
      <select aria-label={`Categoría para ${etiqueta}`} value={cat} className={`${cls} min-w-[150px]`}
        onChange={e => {
          const v = e.target.value
          setCat(v)
          if (v === '__ignorar') onChange(null)
          else if (valor === null || (actual && actual.categoriaId !== v)) onChange('')
        }}>
        <option value="">1. Elegí la categoría…</option>
        {sugeridos.length > 0 && <option value="__parecidos">Parecidos al nombre</option>}
        {conProductos.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        <option value="__ignorar">No es un producto (ignorar)</option>
      </select>
      {cat && cat !== '__ignorar' && (
        <select aria-label={`Producto para ${etiqueta}`} value={valor ?? ''} onChange={e => onChange(e.target.value)} className={`${cls} min-w-[170px]`}>
          <option value="">2. Elegí el producto…</option>
          {lista.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
      )}
    </div>
  )
}
