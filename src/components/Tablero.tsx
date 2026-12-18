import { useEffect, useState } from 'react'
import type { Categoria, Comanda, TipoComanda } from '../types'
import { FORMAS_PAGO } from '../types'
import { useApp, useCocinaActiva } from '../store/app'
import { usePedido } from '../store/pedido'
import { hora, minutosDesde, money, nombreConVariante, normalizar } from '../lib/format'
import { marcasDeLocales } from '../lib/caja'
import { colorCategoria } from '../lib/colores'
import { ComandaDetalle } from './ComandaDetalle'
import { AsignarRepartidorModal, EntregarModal } from './Entrega'
import { MINUTOS_ALERTA_DELIVERY, NOMBRE_CANAL, TEXTO_ACCION, accionPendiente, esExterno, etiquetaEstado, minutosDelivery } from '../lib/estados'

function colorEstado(c: Comanda) {
  if (c.estado === 'anulada') return 'bg-gris text-papel'
  if (c.estado === 'entregado') return 'bg-linea text-gris'
  if (c.estado === 'en_preparacion') return 'bg-pizarra-claro text-pizarra'
  if (c.estado === 'listo') return 'bg-albahaca text-sobre-albahaca'
  if (c.tipo === 'delivery' && esExterno(c) && !c.repartidorId) return 'bg-muzza text-sobre-muzza'
  if (c.tipo === 'delivery') return c.repartidorId ? 'bg-pizarra text-white' : 'bg-tomate text-white'
  return 'bg-muzza text-sobre-muzza'
}

export type AccionTablero = { tipo: 'asignar' | 'entregar'; id: string }

/** ¿La comanda coincide con lo buscado? Número (#12 o 12), nombre, teléfono, dirección, moto, Nº de PedidosYa o lo pedido */
function coincide(c: Comanda, q: string) {
  const crudo = normalizar(q.trim())
  const t = crudo.replace(/^#/, '')
  if (!t) return true
  if (/^\d+$/.test(t)) {
    if (String(c.numero) === t) return true
    // "#12" o pocos dígitos: solo el número de comanda; con 4 o más también teléfono y Nº de PedidosYa
    if (crudo.startsWith('#') || t.length < 4) return false
    if ((c.clienteTel ?? '').replace(/\D/g, '').includes(t) || (c.externoId ?? '').includes(t)) return true
  }
  const texto = normalizar([c.clienteNombre, c.clienteTel, c.direccion, c.repartidorNombre, c.externoId,
    ...c.items.map(i => i.descripcion)].filter(Boolean).join(' '))
  return t.split(/\s+/).every(w => texto.includes(w))
}


/**
 * Marcas de cada comanda (categorías contenedoras de lo que se pidió), para los locales que trabajan
 * con más de una marca. Sin varias marcas visibles en el local devuelve null y no se muestra nada.
 */
function useMarcas() {
  const menu = useApp(s => s.menu)
  const visibles = new Set(marcasDeLocales([menu]))
  if (visibles.size < 2) return null
  const cat = new Map(menu.categorias.map(c => [c.id, c]))
  const prodCat = new Map(menu.productos.map(p => [p.id, p.categoriaId]))
  return (c: Comanda): Categoria[] => {
    const monto = new Map<string, number>()
    for (const it of c.items) {
      let k = cat.get(prodCat.get(it.productoId ?? '') ?? '')
      if (k?.padreId) k = cat.get(k.padreId)
      if (!k || !visibles.has(k.nombre)) continue
      monto.set(k.id, (monto.get(k.id) ?? 0) + it.precioUnit * it.cantidad + 0.001)
    }
    return [...monto].sort((a, b) => b[1] - a[1]).map(([id]) => cat.get(id)!)
  }
}

function TarjetaComanda({ c, marcas, onAbrir, onAccion, onQuitarMoto, ahora }: { c: Comanda; marcas?: Categoria[]; onAbrir: () => void; onAccion: (a: AccionTablero) => void; onQuitarMoto: () => void; ahora: number }) {
  const cocina = useCocinaActiva()
  const pasarACocina = useApp(s => s.pasarACocina)
  const [enviando, setEnviando] = useState(false)
  const accion = accionPendiente(c, cocina)
  const mins = minutosDesde(c.createdAt, ahora)
  const cerrada = c.estado === 'entregado' || c.estado === 'anulada'
  const demorada = !cerrada && mins >= 40
  const unidades = c.items.reduce((s, i) => s + i.cantidad, 0)
  const viaje = minutosDelivery(c, ahora)

  return (
    <article className={`ticket-edge relative bg-superficie shadow-sm transition ${cerrada ? 'opacity-55' : ''}`}>
      <button onClick={onAbrir} className="block w-full px-4 text-left">
        {!!marcas?.length && (
          <div className="mb-2 flex gap-1.5">
            {marcas.map(m => (
              <span key={m.id} className={`min-w-0 flex-1 truncate rounded-md px-2.5 py-1 text-center font-cond text-xl font-extrabold uppercase leading-tight tracking-wide`} style={{ background: colorCategoria(m.color).fondo, color: colorCategoria(m.color).texto }}>{m.nombre}</span>
            ))}
          </div>
        )}
        <div className="flex items-start gap-3">
          <span className={`font-cond text-5xl font-extrabold leading-[0.85] tabular-nums ${c.estado === 'anulada' ? 'line-through' : ''}`}>{c.numero}</span>
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="flex items-center gap-2">
              {esExterno(c) && <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-white ${c.canal === 'mercadopago' ? 'bg-[#009ee3]' : c.canal === 'rappi' ? 'bg-[#ff441f]' : 'bg-tomate'}`}>{NOMBRE_CANAL[c.canal ?? 'propio']}{c.externoId ? ` #${c.externoId}` : ''}</span>}
              <span className="truncate font-semibold">{c.clienteNombre || (c.tipo === 'mostrador' ? 'Mostrador' : 'Sin nombre')}</span>
            </div>
            {c.tipo === 'delivery' && <div className="truncate text-sm text-gris">{c.direccion}</div>}
            {c.tipo === 'mostrador' && c.clienteTel && <div className="truncate text-sm text-gris">Tel. {c.clienteTel}</div>}
          </div>
          <div className="text-right">
            <div className={`text-sm font-semibold tabular-nums ${demorada ? 'text-tomate' : 'text-gris'}`}>{hora(c.createdAt)}</div>
            {!cerrada && <div className={`text-xs tabular-nums ${demorada ? 'font-bold text-tomate' : 'text-gris'}`}>hace {mins}′</div>}
          </div>
        </div>

        <ul className="mt-2 border-t border-dashed border-linea pt-2 text-[15px] leading-snug">
          {c.items.slice(0, 4).map(i => (
            <li key={i.id} className="truncate"><b>{i.cantidad}</b> {nombreConVariante(i.descripcion, i.variante)}</li>
          ))}
          {c.items.length > 4 && <li className="text-gris">y {c.items.length - 4} más</li>}
        </ul>
      </button>

      {c.repartidorNombre && viaje != null && (
        <div className="px-4">
          <div className={`mt-2 flex items-center gap-2 rounded-lg py-1.5 pl-3 pr-2 ${c.entregadaAt ? 'bg-harina text-gris' : viaje >= MINUTOS_ALERTA_DELIVERY ? 'bg-tomate text-white' : 'bg-pizarra-claro text-pizarra'}`}>
            <span className="min-w-0 truncate font-semibold">Moto: {c.repartidorNombre}</span>
            {!cerrada && (
              <button type="button" onClick={onQuitarMoto} aria-label={`Quitar a ${c.repartidorNombre} y elegir otra moto`} title="Quitar esta moto"
                className="grid size-7 shrink-0 place-items-center rounded-full hover:bg-black/15">
                <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            )}
            <span className="ml-auto font-cond text-2xl font-bold tabular-nums">{c.entregadaAt ? `tardó ${viaje}′` : `${viaje}′`}</span>
          </div>
        </div>
      )}

      <button onClick={onAbrir} className="block w-full px-4 text-left">

        <div className="mt-2 flex items-center gap-2 border-t border-dashed border-linea pt-2">
          <span className={`rounded px-2 py-0.5 text-xs font-bold ${colorEstado(c)}`}>{etiquetaEstado(c)}</span>
          {c.horaEntrega && <span className="rounded bg-tomate-claro px-2 py-0.5 text-xs font-bold text-tomate">Para {c.horaEntrega}</span>}
          <span className="ml-auto text-sm text-gris">{unidades} u.</span>
          <span className="font-cond text-xl font-bold tabular-nums">{money(c.total)}</span>
          {!c.cobrada && c.estado !== 'anulada' && <span className="rounded bg-tomate px-1.5 py-0.5 text-xs font-bold text-white">A cobrar</span>}
          <IconosPago pagos={c.pagos} />
        </div>
      </button>
      {c.estado === 'en_preparacion' && (
        <div className="px-4 pt-2">
          <div className="flex h-11 items-center justify-center gap-2 rounded-lg bg-pizarra-claro font-cond text-lg font-bold text-pizarra">
            En cocina{c.cocinaAt ? ` hace ${minutosDesde(c.cocinaAt, ahora)}′` : ''}
          </div>
        </div>
      )}
      {accion && (
        <div className="px-4 pt-2">
          <button disabled={enviando}
            onClick={async () => {
              if (accion === 'cocina') { setEnviando(true); await pasarACocina(c); setEnviando(false) }
              else onAccion({ tipo: accion, id: c.id })
            }}
            className={`h-11 w-full rounded-lg font-cond text-lg font-bold disabled:opacity-60 ${accion === 'asignar' ? 'bg-tomate text-white hover:brightness-110' : accion === 'cocina' ? 'bg-pizarra text-white hover:brightness-110' : 'bg-albahaca text-sobre-albahaca hover:brightness-110'}`}>
            {TEXTO_ACCION[accion]}
          </button>
        </div>
      )}
    </article>
  )
}

export function Tablero() {
  const { comandas, quitarRepartidor } = useApp()
  const marcasDe = useMarcas()
  const nuevo = usePedido(s => s.nuevo)
  const [verCerradas, setVerCerradas] = useState(false)
  const [seleccion, setSeleccion] = useState<string | null>(null)
  const [accion, setAccion] = useState<AccionTablero | null>(null)
  const [ahora, setAhora] = useState(Date.now())
  const [busqueda, setBusqueda] = useState<Record<TipoComanda, string>>({ mostrador: '', delivery: '' })

  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 15000); return () => clearInterval(t) }, [])

  const visibles = comandas
    .filter(c => verCerradas || (c.estado !== 'entregado' && c.estado !== 'anulada'))
    .sort((a, b) => b.numero - a.numero)
  const cerradas = comandas.filter(c => c.estado === 'entregado' || c.estado === 'anulada').length
  const sel = comandas.find(c => c.id === seleccion)
  const accionSel = comandas.find(c => c.id === accion?.id)

  const columna = (tipo: TipoComanda) => {
    const q = busqueda[tipo]
    // Buscando, también aparecen las entregadas y anuladas de la caja
    const lista = q.trim()
      ? comandas.filter(c => c.tipo === tipo && coincide(c, q)).sort((a, b) => b.numero - a.numero)
      : visibles.filter(c => c.tipo === tipo)
    const abiertas = visibles.filter(c => c.tipo === tipo && c.estado !== 'entregado' && c.estado !== 'anulada').length
    return (
      <section className="min-w-0">
        <div className="mb-3 flex items-center gap-3">
          <h2 className={`font-cond text-3xl font-bold ${tipo === 'delivery' ? 'text-tomate' : 'text-pizarra'}`}>
            {tipo === 'delivery' ? 'Delivery' : 'Mostrador'}
          </h2>
          <span className="font-cond text-2xl font-bold text-gris tabular-nums">{abiertas}</span>
          <span className="relative ml-auto min-w-0 max-w-64 flex-1">
            <input type="search" value={q} aria-label={`Buscar pedido de ${tipo}`}
              onChange={e => setBusqueda(b => ({ ...b, [tipo]: e.target.value }))}
              onKeyDown={e => { if (e.key === 'Escape') setBusqueda(b => ({ ...b, [tipo]: '' })) }}
              placeholder="Buscar pedido"
              className="h-12 w-full rounded-xl border border-linea bg-superficie pl-10 pr-3 text-[15px] focus:outline-none focus:ring-2 focus:ring-pizarra" />
            <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-gris" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
              <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
            </svg>
          </span>
          <button onClick={() => nuevo(tipo)}
            className={`shrink-0 h-12 rounded-xl px-5 font-cond text-xl font-bold shadow-sm ${tipo === 'delivery' ? 'bg-tomate text-white' : 'bg-pizarra text-white'} hover:brightness-110`}>
            + Tomar pedido
          </button>
        </div>
        <div className="grid grid-cols-1 gap-3 2xl:grid-cols-2">
          {lista.map(c => <TarjetaComanda key={c.id} c={c} marcas={marcasDe?.(c)} ahora={ahora} onAbrir={() => setSeleccion(c.id)} onAccion={setAccion}
            onQuitarMoto={async () => { if (await quitarRepartidor(c)) setAccion({ tipo: 'asignar', id: c.id }) }} />)}
        </div>
        {!lista.length && q.trim() && (
          <p className="rounded-xl border-2 border-dashed border-linea py-10 text-center text-gris">Ningún pedido de {tipo} coincide con “{q.trim()}”.</p>
        )}
        {!lista.length && !q.trim() && (
          <button onClick={() => nuevo(tipo)} className="w-full rounded-xl border-2 border-dashed border-linea py-10 text-center text-gris hover:border-gris">
            No hay pedidos de {tipo} en curso. Tocá para cargar uno.
          </button>
        )}
      </section>
    )
  }

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-4">
      <div className="mb-4 flex justify-end">
        <label className="flex cursor-pointer items-center gap-2 text-[15px] text-gris">
          <input type="checkbox" className="size-4 accent-pizarra" checked={verCerradas} onChange={e => setVerCerradas(e.target.checked)} />
          Mostrar entregadas y anuladas ({cerradas})
        </label>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        {columna('mostrador')}
        {columna('delivery')}
      </div>
      {sel && <ComandaDetalle comanda={sel} onClose={() => setSeleccion(null)} onAccion={a => { setSeleccion(null); setAccion(a) }} />}
      {accionSel && accion?.tipo === 'asignar' && <AsignarRepartidorModal comanda={accionSel} onClose={() => setAccion(null)} />}
      {accionSel && accion?.tipo === 'entregar' && <EntregarModal comanda={accionSel} onClose={() => setAccion(null)} />}
    </div>
  )
}

/** Cómo paga el cliente: tarjeta (Mercado Pago, tarjeta, transferencia u online) o billete (efectivo) */
function IconosPago({ pagos }: { pagos: Comanda['pagos'] }) {
  const formas = pagos.filter(p => p.monto > 0).map(p => p.forma)
  const efectivo = formas.includes('efectivo')
  const tarjeta = formas.some(f => f !== 'efectivo')
  if (!efectivo && !tarjeta) return null
  const nombres = [...new Set(formas)].map(f => FORMAS_PAGO.find(x => x.key === f)?.label ?? f).join(' + ')
  return (
    <span className="flex shrink-0 items-center gap-1 text-tinta" title={nombres} aria-label={`Pago: ${nombres}`}>
      {tarjeta && (
        <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2.5" y="5" width="19" height="14" rx="2.5" /><path d="M2.5 9.5h19" /><path d="M6 15h4" />
        </svg>
      )}
      {efectivo && (
        <svg viewBox="0 0 24 24" className="size-6 text-albahaca" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2" y="6" width="20" height="12" rx="1.5" /><circle cx="12" cy="12" r="2.6" /><path d="M5.5 9.5v5M18.5 9.5v5" />
        </svg>
      )}
    </span>
  )
}
