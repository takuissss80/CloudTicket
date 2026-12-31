import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Caja, Comanda, FormaPago, MovimientoCaja, Pago } from '../types'
import { FORMAS_PAGO } from '../types'
import { repo } from '../data'
import { mensajeError, useApp, useNombreLocal } from '../store/app'
import { calcularTotales } from '../lib/caja'
import { etiquetaEstado } from '../lib/estados'
import { hora, money } from '../lib/format'
import { Btn, Confirmar, Modal, inputBase } from './ui'
import { construirTicket } from '../lib/ticket'
import { TicketPreview } from './TicketPreview'
import { ListaMovimientos, ResumenCaja, fechaLarga } from './Caja'

const colorDif = (d?: number) => (d == null ? 'text-gris' : d > -0.01 ? 'text-albahaca' : 'text-tomate') // sobra o justo: verde; falta: rojo
const textoDif = (d?: number) => (d == null ? '—' : Math.abs(d) < 0.01 ? '$0' : `${d > 0 ? '+' : '−'}${money(Math.abs(d))}`)

/** Historial de cajas de un local: lista y detalle (sin encabezado propio) */
export function HistorialPanel({ sucursalId, onReabierta }: { sucursalId: string; onReabierta?: () => void }) {
  const sucursalActual = useApp(s => s.sucursalId)
  const { avisar, refrescar, sucursalId: localActivo } = useApp()
  const [cajas, setCajas] = useState<Caja[] | null>(null)
  const [sel, setSel] = useState<Caja | null>(null)
  const [version, setVersion] = useState(0)

  const cargar = useCallback(async () => {
    try { setCajas(await repo.listCajas(sucursalId, 90)) } catch (e) { avisar(mensajeError(e), 'error') }
  }, [sucursalId, avisar])
  useEffect(() => { setCajas(null); setSel(null); cargar() }, [cargar])

  const esAdmin = useApp(s => s.sesion?.rol === 'admin')
  const eliminar = async (c: Caja) => {
    try {
      const r = await repo.eliminarCaja(c.id)
      avisar(r.comandas || r.movimientos
        ? `Caja eliminada. Sus ${r.comandas} comandas pasaron a la caja anterior, que quedó abierta`
        : 'Caja eliminada. Si hace falta, ahora podés reabrir la caja anterior')
      if (sucursalId === localActivo) await refrescar()
      setSel(null)
      await cargar()
    } catch (e) { avisar(mensajeError(e), 'error') }
  }

  const reabrir = async (c: Caja) => {
    try {
      await repo.reabrirCaja(c.id)
      avisar('Caja reabierta: seguís con la misma numeración')
      if (sucursalId === localActivo) await refrescar()
      setSel(null)
      await cargar()
      onReabierta?.()
    } catch (e) { avisar(mensajeError(e), 'error') }
  }

  if (sel) {
    return (
      <div>
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 pt-4">
          <Btn onClick={() => setSel(null)}>Volver a la lista</Btn>
          <h2 className="font-cond text-2xl font-bold">Caja {sel.turno.toLowerCase()}, {fechaLarga(sel.abiertaAt)}</h2>
        </div>
        <DetalleCaja key={`${sel.id}-${version}`} caja={sel} onCorregida={async () => {
          const l = await repo.listCajas(sucursalId, 90); setCajas(l); setSel(l.find(x => x.id === sel.id) ?? null); setVersion(v => v + 1)
          if (sucursalId === localActivo) await refrescar()
        }} delLocalActual={sucursalId === sucursalActual} esUltima={cajas?.[0]?.id === sel.id} hayAbierta={!!cajas?.some(c => c.estado === 'abierta')}
          onReabrir={() => reabrir(sel)} onEliminar={esAdmin ? () => eliminar(sel) : undefined} />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl p-4">
      {!cajas ? <p className="p-8 text-center text-gris">Cargando…</p> : !cajas.length ? (
        <p className="p-8 text-center text-gris">Todavía no hay cajas en este local.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-superficie ring-1 ring-linea">
          <table className="w-full min-w-[860px] text-left text-[15px]">
            <thead className="border-b border-linea text-sm text-gris">
              <tr>
                <th className="px-3 py-2 font-medium">Fecha</th>
                <th className="px-3 py-2 font-medium">Turno</th>
                <th className="px-3 py-2 font-medium">Estado</th>
                <th className="px-3 py-2 font-medium">Usuario</th>
                <th className="px-3 py-2 text-right font-medium">Comandas</th>
                <th className="px-3 py-2 text-right font-medium">Ventas</th>
                <th className="px-3 py-2 text-right font-medium">Teórico</th>
                <th className="px-3 py-2 text-right font-medium">Contado</th>
                <th className="px-3 py-2 text-right font-medium">Diferencia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-linea">
              {cajas.map(c => (
                <tr key={c.id} onClick={() => setSel(c)} className="cursor-pointer hover:bg-harina">
                  <td className="px-3 py-2.5 font-semibold">{fechaLarga(c.abiertaAt)}</td>
                  <td className="px-3 py-2.5">{c.turno}</td>
                  <td className="px-3 py-2.5">
                    <span className={`rounded px-2 py-0.5 text-xs font-bold ${c.estado === 'abierta' ? 'bg-albahaca text-sobre-albahaca' : 'bg-linea text-gris'}`}>{c.estado === 'abierta' ? 'Abierta' : 'Cerrada'}</span>
                  </td>
                  <td className="px-3 py-2.5 text-gris">{c.cerradaPor ?? c.abiertaPor ?? ''}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{c.totales?.cantComandas ?? ''}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{c.totales ? money(c.totales.totalVentas) : ''}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{c.totales ? money(c.totales.efectivoTeorico) : ''}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{c.dineroCierre != null ? money(c.dineroCierre) : ''}</td>
                  <td className={`px-3 py-2.5 text-right font-semibold tabular-nums ${colorDif(c.diferencia)}`}>{c.estado === 'cerrada' ? textoDif(c.diferencia) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/** Historial a pantalla completa (desde la caja) */
export function HistorialCajas({ onClose }: { onClose: () => void }) {
  const sucursalId = useApp(s => s.sucursalId)
  const local = useNombreLocal()
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-harina">
      <header className="flex flex-wrap items-center gap-3 bg-barra px-4 py-3 text-white">
        <button onClick={onClose} className="h-10 rounded-lg bg-white/15 px-3 font-semibold hover:bg-white/25">Volver</button>
        <h1 className="font-cond text-3xl font-bold leading-none">Historial de cajas de {local}</h1>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {sucursalId && <HistorialPanel sucursalId={sucursalId} onReabierta={onClose} />}
      </div>
    </div>
  )
}

function DetalleCaja({ caja, esUltima, hayAbierta, onReabrir, onEliminar, onCorregida, delLocalActual }: { caja: Caja; esUltima: boolean; hayAbierta: boolean; onReabrir: () => void; onEliminar?: () => void; onCorregida?: () => void; delLocalActual: boolean }) {
  const esAdmin = useApp(s => s.sesion?.rol === 'admin')
  const avisar = useApp(s => s.avisar)
  const imprimirCierre = useApp(s => s.imprimirCierre)
  const imprimirMovimiento = useApp(s => s.imprimirMovimiento)
  const hayImpresoras = useApp(s => s.impresoras.length > 0)
  const [imprimiendo, setImprimiendo] = useState(false)
  const [comandas, setComandas] = useState<Comanda[] | null>(null)
  const [movimientos, setMovimientos] = useState<MovimientoCaja[]>([])
  const [pestana, setPestana] = useState<'resumen' | 'comandas' | 'movimientos'>('resumen')
  const [viendo, setViendo] = useState<Comanda | null>(null)
  const [confirmar, setConfirmar] = useState(false)
  const [confirmarEliminar, setConfirmarEliminar] = useState(false)

  useEffect(() => {
    Promise.all([repo.listComandas(caja.id), repo.listMovimientos(caja.id)])
      .then(([c, m]) => { setComandas(c); setMovimientos(m) })
      .catch(e => avisar(mensajeError(e), 'error'))
  }, [caja.id, avisar])

  if (!comandas) return <p className="p-8 text-center text-gris">Cargando…</p>
  // Cerrada: la foto guardada al cerrar. Abierta: en vivo.
  const totales = caja.totales ?? calcularTotales(caja, comandas, movimientos)
  const puedeReabrir = caja.estado === 'cerrada' && esUltima && !hayAbierta

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <section className="space-y-1 rounded-xl bg-superficie p-4 text-[15px] ring-1 ring-linea">
        <p>Abierta a las <b>{hora(caja.abiertaAt)}</b>{caja.abiertaPor ? ` por ${caja.abiertaPor}` : ''}.</p>
        {caja.estado === 'cerrada' ? (
          <>
            <p>Cerrada {caja.cerradaAt ? <>el {fechaLarga(caja.cerradaAt)} a las <b>{hora(caja.cerradaAt)}</b></> : ''}{caja.cerradaPor ? ` por ${caja.cerradaPor}` : ''}.</p>
            {caja.dineroCierre != null
              ? <p>Dinero real de cierre <b>{money(caja.dineroCierre)}</b>. Diferencia <b className={colorDif(caja.diferencia)}>{textoDif(caja.diferencia)}</b></p>
              : <p className="font-semibold text-muzza">No se contó el efectivo al cerrar.</p>}
            {caja.observaciones && <p className="rounded-lg bg-muzza-claro p-2"><b>Obs:</b> {caja.observaciones}</p>}
          </>
        ) : <p className="font-semibold text-albahaca">La caja sigue abierta.</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          {delLocalActual && hayImpresoras && (
            <Btn className="mt-1" disabled={imprimiendo} onClick={async () => { setImprimiendo(true); await imprimirCierre(caja); setImprimiendo(false) }}>
              {imprimiendo ? 'Enviando…' : caja.estado === 'cerrada' ? 'Imprimir cierre' : 'Imprimir parcial'}
            </Btn>
          )}
          {puedeReabrir && <Btn className="mt-1" onClick={() => setConfirmar(true)}>Reabrir esta caja</Btn>}
          {onEliminar && esUltima && <Btn tono="tomate" className="mt-1" onClick={() => setConfirmarEliminar(true)}>Eliminar caja</Btn>}
        </div>
      </section>

      <div className="flex gap-1 rounded-xl bg-superficie p-1 ring-1 ring-linea" role="tablist">
        {([['resumen', 'Resumen'], ['comandas', `Comandas (${comandas.length})`], ['movimientos', `Gastos y retiros (${movimientos.length})`]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={pestana === k} onClick={() => setPestana(k)}
            className={`h-10 flex-1 rounded-lg font-semibold ${pestana === k ? 'bg-primario text-sobre-primario' : 'text-gris hover:bg-harina'}`}>{l}</button>
        ))}
      </div>

      {pestana === 'resumen' && <ResumenCaja caja={caja} totales={totales} comandas={comandas} />}
      {pestana === 'movimientos' && <ListaMovimientos movimientos={movimientos} onImprimir={delLocalActual && hayImpresoras ? m => imprimirMovimiento(m, caja) : undefined} />}
      {pestana === 'comandas' && (
        comandas.length ? (
          <ul className="divide-y divide-linea rounded-xl bg-superficie ring-1 ring-linea">
            {[...comandas].sort((a, b) => a.numero - b.numero).map(c => (
              <li key={c.id} role="button" tabIndex={0} onClick={() => setViendo(c)} onKeyDown={e => { if (e.key === 'Enter') setViendo(c) }}
                title="Ver el pedido"
                className={`flex cursor-pointer flex-wrap items-center gap-3 px-4 py-2.5 hover:bg-harina focus:bg-harina focus:outline-none ${c.estado === 'anulada' ? 'text-gris line-through' : ''}`}>
                <span className="w-10 font-cond text-2xl font-bold tabular-nums">{c.numero}</span>
                <span className="w-20 text-sm capitalize text-gris">{c.tipo}, {hora(c.createdAt)}</span>
                {c.canal === 'pedidosya' && <span className="shrink-0 rounded bg-tomate px-1.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-white">PedidosYa{c.externoId ? ` #${c.externoId}` : ''}</span>}
                {c.canal === 'mercadopago' && <span className="shrink-0 rounded bg-[#009ee3] px-1.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-white">MercadoPago{c.externoId ? ` #${c.externoId}` : ''}</span>}
                {c.canal === 'rappi' && <span className="shrink-0 rounded bg-[#ff441f] px-1.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-white">Rappi{c.externoId ? ` #${c.externoId}` : ''}</span>}
                <span className="min-w-0 flex-1 truncate">{c.clienteNombre || '—'}{c.repartidorNombre ? <span className="text-sm text-gris"> (moto {c.repartidorNombre})</span> : null}</span>
                <span className="text-sm text-gris">{c.pagos.map(p => FORMAS_PAGO.find(f => f.key === p.forma)?.label).join(' + ')}</span>
                <span className="text-xs font-bold">{etiquetaEstado(c)}{!c.cobrada && c.estado !== 'anulada' ? ', sin cobrar' : ''}</span>
                <b className="w-24 text-right tabular-nums">{money(c.total)}</b>
              </li>
            ))}
          </ul>
        ) : <p className="py-6 text-center text-gris">Esta caja no tuvo comandas.</p>
      )}

      {viendo && <VerComanda c={viendo} onClose={() => setViendo(null)}
        corregible={esAdmin && caja.estado === 'cerrada'} onCorregida={() => { setViendo(null); onCorregida?.() }} />}

      {confirmarEliminar && onEliminar && (
        <Confirmar texto="¿Eliminar esta caja?"
          detalle={comandas.length || movimientos.length
            ? `Tiene ${comandas.length} comandas y ${movimientos.length} movimientos: no se pierden, pasan a la caja anterior del local, que queda abierta para seguir y cerrarla de nuevo. La caja se borra y no se puede deshacer.`
            : 'No tiene comandas ni movimientos. La caja se borra y no se puede deshacer. Después podés reabrir la caja anterior.'}
          accion="Eliminar caja" tono="tomate" onNo={() => setConfirmarEliminar(false)}
          onSi={() => { setConfirmarEliminar(false); onEliminar() }} />
      )}
      {confirmar && (
        <Confirmar texto="¿Reabrir esta caja?" detalle="Seguís en la misma caja con la misma numeración. El cierre se borra y lo hacés de nuevo al terminar."
          accion="Reabrir caja" tono="pizarra" onNo={() => setConfirmar(false)}
          onSi={() => { setConfirmar(false); onReabrir() }} />
      )}
    </div>
  )
}

/** El pedido de una caja ya cerrada: solo para ver (sin editar ni cambiar estados) */
function VerComanda({ c, onClose, corregible, onCorregida }: { c: Comanda; onClose: () => void; corregible?: boolean; onCorregida?: () => void }) {
  const [corrigiendo, setCorrigiendo] = useState(false)
  const { impresoras, catalogo } = useApp()
  const sucursal = useNombreLocal()
  const imp = impresoras[0]
  const ticket = useMemo(() => construirTicket(c, {
    ancho: imp?.ancho ?? 48, tipo: 'comanda', zonas: catalogo.zonas, nombreLocal: sucursal,
    formato: imp?.formato, mostrarPrecios: true,
  }), [c, imp, catalogo.zonas, sucursal])
  const fila = (label: string, valor?: string | null) => valor ? (
    <div className="flex justify-between gap-3 py-1"><span className="text-gris">{label}</span><span className="text-right font-semibold">{valor}</span></div>
  ) : null
  return (
    <Modal
      titulo={<span>Comanda #{c.numero} <span className="font-sans text-lg font-semibold capitalize text-gris">{c.tipo}, {hora(c.createdAt)}</span></span>}
      onClose={onClose} ancho="max-w-4xl"
      pie={<Btn onClick={onClose}>Cerrar</Btn>}
    >
      <div className="grid gap-5 p-5 md:grid-cols-[1fr_auto]">
        <div className="space-y-3 text-[15px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-3 py-1 text-sm font-bold ${c.estado === 'anulada' ? 'bg-tomate text-white' : 'bg-harina ring-1 ring-linea'}`}>{etiquetaEstado(c)}</span>
            {c.canal === 'pedidosya' && <span className="rounded-full bg-tomate-claro px-3 py-1 text-sm font-bold">PedidosYa</span>}
            {c.canal === 'mercadopago' && <span className="rounded-full bg-[#009ee3] px-3 py-1 text-sm font-bold text-white">MercadoPago</span>}
            {c.canal === 'rappi' && <span className="rounded-full bg-[#ff441f] px-3 py-1 text-sm font-bold text-white">Rappi</span>}
            {!c.cobrada && c.estado !== 'anulada' && <span className="rounded-full bg-muzza-claro px-3 py-1 text-sm font-bold">Sin cobrar</span>}
          </div>
          <div className="rounded-xl bg-harina px-4 py-2 ring-1 ring-linea">
            {fila('Cliente', c.clienteNombre)}
            {fila('Teléfono', c.clienteTel)}
            {fila('Dirección', c.direccion)}
            {fila('Moto', c.repartidorNombre)}
            {fila('Salió', c.asignadaAt ? hora(c.asignadaAt) : null)}
            {fila('Entregado', c.entregadaAt ? hora(c.entregadaAt) : null)}
            {fila('Cupón', c.cuponCodigo)}
          </div>
          <div className="rounded-xl bg-harina px-4 py-2 ring-1 ring-linea">
            {c.pagos.length ? c.pagos.map(p => fila(FORMAS_PAGO.find(f => f.key === p.forma)?.label ?? p.forma, money(p.monto))).map((x, i) => <div key={i}>{x}</div>)
              : <p className="py-1 text-gris">Sin pagos registrados</p>}
            <div className="flex justify-between border-t border-linea pt-2 font-cond text-2xl font-bold"><span>Total</span><span>{money(c.total)}</span></div>
          </div>
          {corregible && c.estado !== 'anulada' && (corrigiendo
            ? <CorregirPagos c={c} onCancelar={() => setCorrigiendo(false)} onListo={() => onCorregida?.()} />
            : <Btn onClick={() => setCorrigiendo(true)}>Corregir forma de pago</Btn>)}
          {c.observaciones && <p className="rounded-xl bg-muzza-claro px-4 py-2"><b>Obs:</b> {c.observaciones}</p>}
        </div>
        <TicketPreview lineas={ticket} ancho={imp?.ancho ?? 48} />
      </div>
    </Modal>
  )
}

/** Admin: cambiar la forma de pago de una comanda de una caja cerrada; el cierre se recalcula */
function CorregirPagos({ c, onCancelar, onListo }: { c: Comanda; onCancelar: () => void; onListo: () => void }) {
  const avisar = useApp(s => s.avisar)
  const formas = FORMAS_PAGO.filter(f => !['pedidosya', 'rappi'].includes(f.key) || c.pagos.some(p => p.forma === f.key))
  const [pagos, setPagos] = useState<Pago[]>(c.pagos.length ? c.pagos.map(p => ({ forma: p.forma, monto: p.monto })) : [{ forma: 'efectivo', monto: c.total }])
  const [arrastrar, setArrastrar] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const suma = pagos.reduce((a, p) => a + (p.monto || 0), 0)
  const efvo = (l: Pago[]) => l.filter(p => p.forma === 'efectivo').reduce((a, p) => a + (p.monto || 0), 0)
  const difEfvo = efvo(pagos) - efvo(c.pagos)
  const cuadra = Math.abs(suma - c.total) < 0.5
  const set = (i: number, v: Partial<Pago>) => setPagos(l => l.map((p, k) => (k === i ? { ...p, ...v } : p)))
  const guardar = async () => {
    setGuardando(true)
    try {
      const r = await repo.corregirPagos(c.id, pagos.filter(p => p.monto > 0), arrastrar)
      avisar(r.diferenciaEfectivo
        ? `Forma de pago corregida. El efectivo de la caja ${r.diferenciaEfectivo > 0 ? 'sube' : 'baja'} ${money(Math.abs(r.diferenciaEfectivo))}${arrastrar ? ' (también el inicio de la caja siguiente)' : ''}`
        : 'Forma de pago corregida')
      onListo()
    } catch (e) { avisar(mensajeError(e), 'error') }
    setGuardando(false)
  }
  return (
    <div className="space-y-2 rounded-xl bg-harina p-4 ring-1 ring-linea">
      <p className="font-semibold">Corregir forma de pago</p>
      {pagos.map((p, i) => (
        <div key={i} className="flex items-center gap-2">
          <select aria-label="Forma de pago" value={p.forma} onChange={e => set(i, { forma: e.target.value as FormaPago })} className={`${inputBase} h-10 flex-1`}>
            {formas.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
          </select>
          <input aria-label="Monto" inputMode="decimal" value={p.monto || ''} onChange={e => set(i, { monto: Number(e.target.value.replace(/\./g, '').replace(',', '.')) || 0 })}
            className={`${inputBase} h-10 w-32 text-right`} />
          {pagos.length > 1 && <button type="button" aria-label="Quitar pago" className="px-2 text-xl text-gris hover:text-tomate" onClick={() => setPagos(l => l.filter((_, k) => k !== i))}>×</button>}
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-3 text-[15px]">
        <button type="button" className="font-semibold text-pizarra hover:underline" onClick={() => setPagos(l => [...l, { forma: 'mercado_pago', monto: Math.max(0, c.total - suma) }])}>+ Dividir pago</button>
        <span className={`ml-auto font-semibold ${cuadra ? 'text-albahaca' : 'text-tomate'}`}>{cuadra ? 'Suma el total' : `Faltan ${money(c.total - suma)}`}</span>
      </div>
      {difEfvo !== 0 && (
        <label className="flex cursor-pointer items-start gap-2 text-[15px]">
          <input type="checkbox" className="mt-0.5 size-5 accent-albahaca" checked={arrastrar} onChange={e => setArrastrar(e.target.checked)} />
          <span>Ajustar también el dinero inicial de la caja siguiente ({difEfvo > 0 ? '+' : '−'}{money(Math.abs(difEfvo))})</span>
        </label>
      )}
      <p className="text-sm text-gris">El cierre de esta caja se recalcula (teórico y diferencia). El dinero contado al cerrar no cambia. No se imprime nada.</p>
      <div className="flex gap-2">
        <Btn tono="albahaca" disabled={!cuadra || guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar'}</Btn>
        <Btn tono="fantasma" onClick={onCancelar}>Cancelar</Btn>
      </div>
    </div>
  )
}
