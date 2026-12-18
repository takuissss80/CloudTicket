import { useCallback, useEffect, useMemo, useState } from 'react'
import { calcularTotales, marcasDeLocales, TURNOS, ventasPorGrupo } from '../lib/caja'
import { VentaPorMarca } from './VentaPorMarca'
import { fecha, hora, money } from '../lib/format'
import { isoDia } from '../lib/reportes'
import type { Caja, Categoria, Comanda, MovimientoCaja, Producto, Sucursal } from '../types'
import { useRepo } from './cuentas'
import {
  Aviso, BarraSegmentada, BotonRecargar, Cargando, Cifra, pct, SelectorLocal, selectCls, Tarjeta, useLocalElegido, useSucursales,
} from './comunes'

interface Datos {
  comandas: Comanda[]
  movimientos: (MovimientoCaja & { local: string })[]
  cajasDia: (Caja & { local: string })[]
  /** Caja abierta ahora de cada local, con su efectivo calculado */
  abiertas: { local: string; caja: Caja; efectivo: number }[]
  categorias: Categoria[]
  productos: Producto[]
  /** Marcas (categorías contenedoras) que tienen estos locales */
  marcas: string[]
}

const NOMBRE_MOV: Record<MovimientoCaja['tipo'], string> = { gasto: 'Gasto', egreso: 'Retiro', ingreso: 'Ingreso', sueldo: 'Sueldo' }

const fmtCant = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','))

export function Inicio() {
  const repo = useRepo()
  const { lista, error: errLocales } = useSucursales()
  const local = useLocalElegido(lista, true)
  const [dia, setDia] = useState(() => isoDia(new Date()))
  // 'ultima': la caja abierta de cada local o, si está cerrada, la última que se trabajó
  const [turno, setTurno] = useState('ultima')
  const [datos, setDatos] = useState<Datos | null>(null)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')
  const idsKey = local.ids.join(',')

  const cargar = useCallback(async () => {
    if (!lista || !idsKey) return
    const ids = idsKey.split(',')
    setCargando(true); setError('')
    try {
      const nombre = (id: string) => lista.find((s: Sucursal) => s.id === id)?.nombre ?? ''
      const porLocal = await Promise.all(ids.map(async id => {
        const [cajas, menu] = await Promise.all([repo.listCajas(id, 40), repo.getMenu(id)])
        const abierta = cajas.find(c => c.estado === 'abierta')
        const ultima = abierta ?? cajas[0]
        const delDia = turno === 'ultima'
          ? (ultima ? [ultima] : [])
          : cajas.filter(c => isoDia(new Date(c.abiertaAt)) === dia && (turno === 'todos' || c.turno === turno))
        const aCargar = [...new Set([...delDia, ...(abierta ? [abierta] : [])])]
        const detalle = await Promise.all(aCargar.map(async c => {
          const [comandas, movimientos] = await Promise.all([repo.listComandas(c.id), repo.listMovimientos(c.id)])
          return { caja: c, comandas, movimientos }
        }))
        const delDiaIds = new Set(delDia.map(c => c.id))
        const sel = detalle.filter(d => delDiaIds.has(d.caja.id))
        const ab = abierta && detalle.find(d => d.caja.id === abierta.id)
        return {
          comandas: sel.flatMap(d => d.comandas),
          movimientos: sel.flatMap(d => d.movimientos.map(m => ({ ...m, local: nombre(id) }))),
          cajasDia: delDia.map(c => ({ ...c, local: nombre(id) })),
          abiertas: ab ? [{ local: nombre(id), caja: ab.caja, efectivo: calcularTotales(ab.caja, ab.comandas, ab.movimientos).efectivoTeorico }] : [],
          menu,
        }
      }))
      const unico = <T extends { id: string }>(l: T[]) => [...new Map(l.map(x => [x.id, x])).values()]
      setDatos({
        comandas: porLocal.flatMap(p => p.comandas),
        movimientos: porLocal.flatMap(p => p.movimientos),
        cajasDia: porLocal.flatMap(p => p.cajasDia),
        abiertas: porLocal.flatMap(p => p.abiertas),
        categorias: unico(porLocal.flatMap(p => p.menu.categorias)),
        productos: unico(porLocal.flatMap(p => p.menu.productos)),
        marcas: marcasDeLocales(porLocal.map(p => p.menu)),
      })
    } catch (e) {
      setError((e as Error).message)
    } finally { setCargando(false) }
  }, [repo, lista, idsKey, turno === 'ultima' ? '' : dia, turno]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { void cargar() }, [cargar])

  // Turnos de los locales elegidos (cada local puede tener los suyos)
  const turnosLocales = useMemo(() => {
    const l = (lista ?? []).filter(s => local.ids.includes(s.id)).flatMap(s => s.turnos ?? []).sort((a, b) => a.desde.localeCompare(b.desde)).map(t => t.nombre)
    return l.length ? [...new Set(l)] : TURNOS
  }, [lista, idsKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const r = useMemo(() => (datos ? resumir(datos) : null), [datos])
  // Si los locales tienen más de una marca, la venta va siempre discriminada
  const marcas = useMemo(() => (datos && datos.marcas.length > 1 ? ventasPorGrupo(datos.comandas, datos.categorias, datos.productos, datos.marcas) : []), [datos])
  const hoy = isoDia(new Date())
  // En "Última caja" el día que se ve es el de esa caja
  const diaVisible = turno === 'ultima' && datos?.cajasDia.length
    ? isoDia(new Date([...datos.cajasDia].sort((a, b) => b.abiertaAt.localeCompare(a.abiertaAt))[0].abiertaAt))
    : dia

  if (errLocales) return <Aviso>{errLocales}</Aviso>
  if (!lista) return <Cargando />

  return (
    <div className="space-y-3">
      <SelectorLocal lista={lista} valor={local.valor} onChange={local.elegir} permitirTodos />

      <div className="flex gap-2">
        <label className="relative min-w-0 flex-[1.2]">
          <span className="sr-only">Día</span>
          <input type="date" value={diaVisible} max={hoy} className={`${selectCls} num`}
            onChange={e => { if (!e.target.value) return; setDia(e.target.value); if (turno === 'ultima') setTurno('todos') }} />
        </label>
        <label className="min-w-0 flex-1">
          <span className="sr-only">Turno</span>
          <select value={turno} onChange={e => setTurno(e.target.value)} className={selectCls}>
            <option value="ultima">Última caja</option>
            <option value="todos">Todo el día</option>
            {turnosLocales.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <BotonRecargar onClick={() => void cargar()} cargando={cargando} />
      </div>

      {error && <Aviso>{error}</Aviso>}
      {!r ? <Cargando /> : (
        <>
          {turno === 'ultima' && datos!.cajasDia.length > 0 && (
            <p className="px-1 text-center text-[14px] text-gris">
              {datos!.cajasDia.map(c => `${datos!.cajasDia.length > 1 ? `${c.local}: ` : ''}caja ${c.turno.toLowerCase()} del ${fecha(c.abiertaAt)}${c.estado === 'abierta' ? ' (abierta)' : ' (cerrada)'}`).join(' · ')}
            </p>
          )}
          <Tarjeta titulo="Facturación">
            <div className="text-center">
              <div className="num font-cond text-[40px] font-bold leading-none text-albahaca">{money(r.total)}</div>
              <div className="num mt-1.5 text-[14px] text-gris">Sin cobrar {money(r.sinCobrar)} · Total {money(r.total + r.sinCobrar)}</div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Cifra valor={r.cantidad} label="Comandas" detalle={r.anuladas ? `${r.anuladas} anuladas` : undefined} />
              <Cifra valor={money(Math.round(r.ticketPromedio))} label="Ticket promedio" />
              <Cifra valor={money(r.mov.gasto.total)} label={`Gastos (${r.mov.gasto.n})`} />
              <Cifra valor={money(r.mov.egreso.total)} label={`Retiros (${r.mov.egreso.n})`} />
              <Cifra valor={money(r.mov.ingreso.total)} label={`Ingresos (${r.mov.ingreso.n})`} />
              <Cifra valor={money(r.mov.sueldo.total)} label={`Sueldos (${r.mov.sueldo.n})`} />
            </div>
            {datos!.cajasDia.length === 0 && (
              <p className="mt-3 text-center text-[13px] text-gris">{turno === 'ultima' ? 'Todavía no hay cajas.' : `No hubo caja ${turno === 'todos' ? '' : `de turno ${turno.toLowerCase()} `}ese día.`}</p>
            )}
          </Tarjeta>

          <VentaPorMarca grupos={marcas} />

          <Tarjeta titulo="Gastos y movimientos">
            {datos!.movimientos.length === 0 ? <p className="py-3 text-center text-[14px] text-gris">No se cargaron gastos ni retiros</p> : (
              <ul className="divide-y divide-linea">
                {[...datos!.movimientos].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(m => (
                  <li key={m.id} className="flex items-start gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="text-[15px] font-semibold leading-snug text-tinta">{m.concepto || m.tipoGastoNombre || NOMBRE_MOV[m.tipo]}</div>
                      <div className="text-[13px] text-gris">
                        {NOMBRE_MOV[m.tipo]}{m.tipoGastoNombre && m.concepto ? ` · ${m.tipoGastoNombre}` : ''} · {hora(m.createdAt)}hs{m.creadoPor ? ` · ${m.creadoPor}` : ''}{local.ids.length > 1 ? ` · ${m.local}` : ''}
                      </div>
                    </div>
                    <div className={`num shrink-0 font-cond text-[20px] font-bold ${m.tipo === 'ingreso' ? 'text-albahaca' : 'text-tinta'}`}>{m.tipo === 'ingreso' ? '+' : '−'}{money(m.monto)}</div>
                  </li>
                ))}
              </ul>
            )}
          </Tarjeta>

          <Tarjeta titulo="Orígenes de pedidos">
            <div className="grid grid-cols-3 gap-2">
              {r.origenes.map(o => (
                <div key={o.key} className="rounded-xl border border-linea bg-papel px-2 py-2.5 text-center">
                  <div className="mx-auto mb-1 h-1 w-8 rounded-full" style={{ background: o.color }} />
                  <div className="num font-cond text-[26px] font-bold leading-none text-tinta">{o.valor}</div>
                  <div className="mt-1 text-[12px] font-semibold uppercase tracking-wide text-gris">{o.corto}</div>
                  <div className="num text-[12px] text-gris">{pct(o.valor, r.cantidad)}%</div>
                  <div className="num text-[12px] font-semibold text-tinta">{money(o.monto)}</div>
                </div>
              ))}
            </div>
          </Tarjeta>

          <Tarjeta titulo="Tipo de pedidos">
            <BarraSegmentada segmentos={r.origenes.map(o => ({ ...o, detalle: money(o.monto) }))} />
          </Tarjeta>

          <Tarjeta titulo="Estado de pedidos">
            <BarraSegmentada segmentos={r.estados} />
          </Tarjeta>

          <Tarjeta titulo="Cantidades vendidas">
            {r.cantidades.length === 0 ? <p className="py-3 text-center text-[14px] text-gris">Sin ventas</p> : (
              <div className="grid grid-cols-2 gap-2">
                {r.cantidades.map(c => (
                  <div key={c.nombre} className="rounded-xl border border-linea bg-papel px-2 py-3 text-center">
                    <div className="num font-cond text-[28px] font-bold leading-none text-tinta">{fmtCant(c.cantidad)}</div>
                    <div className="mt-1 text-[13px] font-semibold uppercase leading-tight tracking-wide text-gris">{c.nombre}</div>
                    {c.enPromos > 0 && (
                      <div className="mt-1 text-[12px] leading-tight text-gris">
                        {c.cantidad > c.enPromos ? `${fmtCant(c.cantidad - c.enPromos)} sueltas · ` : ''}{fmtCant(c.enPromos)} en promos
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Tarjeta>

          <Tarjeta titulo="Estado de caja">
            {datos!.abiertas.length === 0 ? (
              <div className="text-center">
                <div className="font-cond text-[28px] font-bold text-gris">CAJA CERRADA</div>
                {r.ultimaCerrada && <p className="text-[14px] text-gris">Último cierre: {fecha(r.ultimaCerrada.cerradaAt!)} {hora(r.ultimaCerrada.cerradaAt!)}hs.</p>}
              </div>
            ) : datos!.abiertas.map(a => (
              <div key={a.caja.id} className="border-b border-linea pb-3 text-center last:border-0 last:pb-0 [&+&]:pt-3">
                {datos!.abiertas.length > 1 && <div className="text-[14px] font-semibold text-tinta">{a.local}</div>}
                <div className="font-cond text-[30px] font-bold leading-tight text-albahaca">CAJA ABIERTA</div>
                <p className="text-[14px] text-gris">
                  Turno {a.caja.turno.toLowerCase()} · apertura {fecha(a.caja.abiertaAt)} a las {hora(a.caja.abiertaAt)}hs.{a.caja.abiertaPor ? ` por ${a.caja.abiertaPor}` : ''}
                </p>
                <div className="mt-2 inline-block rounded-xl bg-papel px-4 py-2">
                  <div className="text-[13px] text-gris">Efectivo que debería haber</div>
                  <div className="num font-cond text-[24px] font-bold text-tinta">{money(a.efectivo)}</div>
                </div>
              </div>
            ))}
          </Tarjeta>
        </>
      )}
    </div>
  )
}

function resumir(d: Datos) {
  const validas = d.comandas.filter(c => c.estado !== 'anulada')
  const cobradas = validas.filter(c => c.cobrada)
  const total = cobradas.reduce((s, c) => s + c.total, 0)
  const sinCobrar = validas.filter(c => !c.cobrada).reduce((s, c) => s + c.total, 0)
  const bruto = validas.reduce((s, c) => s + c.total, 0)

  const mov = Object.fromEntries((['gasto', 'egreso', 'ingreso', 'sueldo'] as const).map(t => {
    const l = d.movimientos.filter(m => m.tipo === t)
    return [t, { n: l.length, total: l.reduce((s, m) => s + m.monto, 0) }]
  })) as Record<'gasto' | 'egreso' | 'ingreso' | 'sueldo', { n: number; total: number }>

  const grupo = (f: (c: Comanda) => boolean) => { const l = validas.filter(f); return { valor: l.length, monto: l.reduce((s, c) => s + c.total, 0) } }
  const origenes = [
    { key: 'mostrador', label: 'Mostrador', corto: 'Mostrador', color: 'var(--g-mostrador)', ...grupo(c => c.tipo === 'mostrador' && (c.canal ?? 'propio') === 'propio') },
    { key: 'delivery', label: 'Delivery propio', corto: 'Delivery', color: 'var(--g-delivery)', ...grupo(c => c.tipo === 'delivery' && (c.canal ?? 'propio') === 'propio') },
    { key: 'pedidosya', label: 'PedidosYa', corto: 'PedidosYa', color: 'var(--g-pedidosya)', ...grupo(c => c.canal === 'pedidosya') },
    { key: 'mercadopago', label: 'Pedidos MercadoPago', corto: 'MercadoPago', color: 'var(--g-mercadopago)', ...grupo(c => c.canal === 'mercadopago') },
    { key: 'rappi', label: 'Pedidos Rappi', corto: 'Rappi', color: 'var(--g-rappi)', ...grupo(c => c.canal === 'rappi') },
  ]

  const estados = [
    { key: 'entregado', label: 'Entregados', valor: d.comandas.filter(c => c.estado === 'entregado').length, color: 'var(--g-ok)' },
    { key: 'curso', label: 'En curso', valor: d.comandas.filter(c => c.estado !== 'entregado' && c.estado !== 'anulada').length, color: 'var(--g-curso)' },
    { key: 'anulada', label: 'Anulados', valor: d.comandas.length - validas.length, color: 'var(--g-anulada)' },
  ]

  // Cantidades por categoría del producto (la mitad de pizza cuenta 0,5).
  // Lo que viene dentro de una promo también se cuenta en su categoría (ej.: las pizzas de las promos
  // suman a "Pizzas grandes"), además de la promo en la suya.
  const prodPorId = new Map(d.productos.map(p => [p.id, p]))
  const prodPorNombre = new Map(d.productos.map(p => [p.nombre, p]))
  const catPorId = new Map(d.categorias.map(c => [c.id, c]))
  const porCat = new Map<string, { nombre: string; cantidad: number; enPromos: number; orden: number }>()
  const sumarCat = (orig: (typeof d.categorias)[number] | undefined, cant: number, enPromo: boolean) => {
    // Categoría que se cuenta como otra (ej.: PROMOS 14MIL → PIZZAS GRANDES)
    const destino = orig?.contarComo ? catPorId.get(orig.contarComo) : undefined
    const cat = destino ?? orig
    if (destino) enPromo = true
    const k = cat?.id ?? 'otros'
    const f = porCat.get(k) ?? { nombre: cat?.nombre ?? 'Otros', cantidad: 0, enPromos: 0, orden: cat?.orden ?? 999 }
    f.cantidad += cant
    if (enPromo) f.enPromos += cant
    porCat.set(k, f)
  }
  const producto = (productoId: string | undefined, descripcion: string) =>
    (productoId && prodPorId.get(productoId)) || prodPorNombre.get(descripcion)
  const sumar = (productoId: string | undefined, descripcion: string, cant: number, enPromo: boolean) => {
    const p = producto(productoId, descripcion)
    sumarCat(p ? catPorId.get(p.categoriaId) : undefined, cant, enPromo)
  }
  for (const c of validas) for (const it of c.items) {
    sumar(it.productoId, it.descripcion, it.cantidad * (it.variante === 'mitad' ? 0.5 : 1), false)
    for (const comp of it.componentes ?? []) {
      sumar(comp.productoId, comp.descripcion, comp.cantidad * it.cantidad * (comp.variante === 'mitad' ? 0.5 : 1), true)
    }
    // Promo sin detalle (las que entran por PedidosYa o Mercado Pago): se cuenta lo que trae según cómo está armada
    const promo = producto(it.productoId, it.descripcion)
    if (!it.componentes?.length && promo?.tipo === 'promo') {
      for (const f of promo.fijos ?? []) sumar(f.productoId, '', f.cantidad * it.cantidad * (f.variante === 'mitad' ? 0.5 : 1), true)
      for (const sl of promo.slots ?? []) {
        // Elegidos a mano: la categoría del primero; si no, la categoría del lugar
        const p0 = sl.productos?.length ? prodPorId.get(sl.productos[0]) : undefined
        sumarCat(catPorId.get(p0?.categoriaId ?? sl.categoriaId), sl.cantidad * it.cantidad, true)
      }
    }
  }
  const cantidades = [...porCat.values()].sort((a, b) => a.orden - b.orden)

  const ultimaCerrada = d.cajasDia.filter(c => c.cerradaAt).sort((a, b) => b.cerradaAt!.localeCompare(a.cerradaAt!))[0]

  return {
    total, sinCobrar, cantidad: validas.length, anuladas: d.comandas.length - validas.length,
    ticketPromedio: validas.length ? bruto / validas.length : 0,
    mov, origenes, estados, cantidades, ultimaCerrada,
  }
}
