import { useMemo, useState } from 'react'
import type { Comanda } from '../types'
import { FORMAS_PAGO } from '../types'
import { TEXTO_ACCION, accionPendiente, etiquetaEstado, minutosDelivery } from '../lib/estados'
import type { AccionTablero } from './Tablero'
import { useApp, useCocinaActiva, useLocalActivo, useNombreLocal } from '../store/app'
import { calcularEnvio, usePedido } from '../store/pedido'
import { repo } from '../data'
import { construirTicket } from '../lib/ticket'
import { hora, money } from '../lib/format'
import { Btn, Campo, Confirmar, Modal, inputCls } from './ui'
import { TicketPreview } from './TicketPreview'

export function ComandaDetalle({ comanda, onClose, onAccion }: { comanda: Comanda; onClose: () => void; onAccion: (a: AccionTablero) => void }) {
  const { reimprimir, anular, restaurar, marcarCobrada, impresoras, catalogo, printJobs, sesion, pasarACocina, volverACocina } = useApp()
  const cocina = useCocinaActiva()
  // Modificar y anular: solo admin o encargado
  const encargado = !!sesion?.puedeDescontar
  const sucursal = useNombreLocal()
  const editar = usePedido(s => s.editar)
  const [confirmarAnular, setConfirmarAnular] = useState(false)
  const [confirmarRestaurar, setConfirmarRestaurar] = useState(false)
  // Pasar de mostrador a delivery o al revés: cualquier usuario del local
  const [cambiarTipo, setCambiarTipo] = useState(false)
  const c = comanda
  const accion = accionPendiente(c, cocina)
  const viaje = minutosDelivery(c)
  const anulada = c.estado === 'anulada'
  const puedeCambiarTipo = !anulada && c.estado !== 'entregado'

  const ticket = useMemo(() => construirTicket(c, {
    ancho: impresoras[0]?.ancho ?? 48, tipo: 'comanda', zonas: catalogo.zonas, nombreLocal: sucursal,
    formato: impresoras[0]?.formato, mostrarPrecios: impresoras[0]?.mostrarPrecios,
  }), [c, impresoras, catalogo.zonas, sucursal])

  const impresiones = printJobs.filter(j => j.comandaId === c.id)

  return (
    <Modal
      titulo={<span>Comanda #{c.numero} <span className="font-sans text-lg font-semibold capitalize text-gris">{c.tipo}, {hora(c.createdAt)}</span></span>}
      onClose={onClose}
      ancho="max-w-4xl"
      pie={
        <div className="flex flex-wrap items-center gap-2">
          {!anulada && encargado && <Btn tono="fantasma" className="text-tomate" onClick={() => setConfirmarAnular(true)}>Anular</Btn>}
          {anulada && encargado && <Btn tono="albahaca" onClick={() => setConfirmarRestaurar(true)}>Deshacer anulación</Btn>}
          {!anulada && !encargado && <span className="text-sm text-gris">Para modificar o anular, pedíselo a un encargado.</span>}
          <div className="ml-auto flex flex-wrap gap-2">
            {!anulada && encargado && <Btn onClick={() => { editar(c); onClose() }}>Editar pedido</Btn>}
            {puedeCambiarTipo && <Btn onClick={() => setCambiarTipo(true)}>{c.tipo === 'mostrador' ? 'Pasar a delivery' : 'Pasar a mostrador'}</Btn>}
            <Btn onClick={() => reimprimir(c)}>Reimprimir</Btn>
            {c.tipo === 'delivery' && c.repartidorId && accion && (
              <Btn onClick={() => onAccion({ tipo: 'asignar', id: c.id })}>Cambiar moto</Btn>
            )}
            {c.estado === 'listo' && c.listoAt && <Btn onClick={() => volverACocina(c)}>Volver a cocina</Btn>}
            {accion && (
              <Btn tono={accion === 'asignar' ? 'tomate' : accion === 'cocina' ? 'pizarra' : 'albahaca'}
                onClick={() => accion === 'cocina' ? pasarACocina(c).then(onClose) : onAccion({ tipo: accion, id: c.id })}>
                {TEXTO_ACCION[accion]}
              </Btn>
            )}
          </div>
        </div>
      }
    >
      <div className="grid gap-6 p-5 md:grid-cols-[1fr_auto]">
        <div className="space-y-5">
          <section className="flex flex-wrap items-center gap-3">
            <span className={`rounded-full px-3.5 py-1.5 text-sm font-bold ${anulada ? 'bg-tomate text-white' : c.estado === 'entregado' ? 'bg-linea text-gris' : 'bg-primario text-sobre-primario'}`}>{etiquetaEstado(c)}</span>
            {c.repartidorNombre && (
              <span className="text-[15px]">
                Moto: <b>{c.repartidorNombre}</b>{c.asignadaAt ? `, salió ${hora(c.asignadaAt)}` : ''}
                {viaje != null && <>{c.entregadaAt ? `, tardó ${viaje} min` : `, hace ${viaje} min`}</>}
              </span>
            )}
            {c.entregadaAt && <span className="text-[15px] text-gris">Entregado {hora(c.entregadaAt)}</span>}
          </section>

          {(c.clienteNombre || c.direccion) && (
            <section className="rounded-xl border border-linea bg-superficie p-4">
              <div className="text-lg font-semibold">{c.clienteNombre}</div>
              {c.direccion && <div>{c.direccion}{c.entreCalles ? `, entre ${c.entreCalles}` : ''}</div>}
              {c.clienteTel && <a href={`tel:${c.clienteTel}`} className="text-pizarra underline">{c.clienteTel}</a>}
              {c.horaEntrega && <div className="mt-1 font-semibold text-tomate">Para las {c.horaEntrega}</div>}
            </section>
          )}

          <section className="rounded-xl border border-linea bg-superficie p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-cond text-3xl font-bold">{money(c.total)}</div>
                <div className="text-sm text-gris">
                  {anulada ? 'Anulada: no suma en la caja' : c.pagos.map(p => `${FORMAS_PAGO.find(f => f.key === p.forma)?.label} ${money(p.monto)}`).join(' + ') || 'Sin forma de pago (al cobrarla queda en Efectivo)'}
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-2 font-semibold">
                <input type="checkbox" className="size-5 accent-albahaca" checked={c.cobrada} disabled={anulada}
                  onChange={e => marcarCobrada(c, e.target.checked)} />
                Cobrada
              </label>
            </div>
          </section>

          {c.observaciones && (
            <section className="rounded-xl bg-muzza-claro p-4"><b>Obs:</b> {c.observaciones}</section>
          )}

          <section>
            <div className="mb-2 text-sm font-medium text-gris">Impresiones</div>
            {impresiones.length ? (
              <ul className="space-y-1 text-[15px]">
                {impresiones.map(j => (
                  <li key={j.id} className="flex justify-between gap-3">
                    <span className="capitalize">{j.tipo} en {impresoras.find(i => i.id === j.impresoraId)?.nombre ?? 'comandera'}</span>
                    <span className={j.estado === 'impreso' ? 'text-albahaca' : j.estado === 'error' ? 'text-tomate' : 'text-gris'}>
                      {j.estado === 'pendiente' ? 'Esperando al spool' : j.estado === 'impreso' ? `Impresa ${j.printedAt ? hora(j.printedAt) : ''}` : j.estado}
                    </span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-[15px] text-gris">Esta comanda no se mandó a imprimir.</p>}
          </section>
        </div>

        <div className="max-w-full overflow-x-auto">
          <TicketPreview lineas={ticket} ancho={impresoras[0]?.ancho ?? 48} />
        </div>
      </div>

      {cambiarTipo && (c.tipo === 'mostrador'
        ? <PasarADelivery comanda={c} onClose={() => setCambiarTipo(false)} onHecho={onClose} />
        : <PasarAMostrador comanda={c} onClose={() => setCambiarTipo(false)} onHecho={onClose} />)}
      {confirmarRestaurar && (
        <Confirmar
          texto={`¿Deshacer la anulación de la comanda #${c.numero}?`}
          detalle="Vuelve a como estaba antes de anularla: suma otra vez en la caja, con su forma de pago, y se descuenta el stock. No se imprime nada."
          accion="Deshacer anulación" tono="albahaca"
          onNo={() => setConfirmarRestaurar(false)}
          onSi={async () => { setConfirmarRestaurar(false); if (await restaurar(c)) onClose() }}
        />
      )}
      {confirmarAnular && (
        <Confirmar
          texto={`¿Anular la comanda #${c.numero}?`}
          detalle="Se marca como anulada y deja de sumar en la caja. No se imprime nada."
          accion="Anular comanda"
          onNo={() => setConfirmarAnular(false)}
          onSi={() => { setConfirmarAnular(false); anular(c); onClose() }}
        />
      )}
    </Modal>
  )
}

/** Mostrador → delivery: pide la dirección y calcula el envío como al tomar el pedido */
function PasarADelivery({ comanda: c, onClose, onHecho }: { comanda: Comanda; onClose: () => void; onHecho: () => void }) {
  const { catalogo, refrescar, avisar } = useApp()
  const local = useLocalActivo()
  const [d, setD] = useState({ nombre: c.clienteNombre ?? '', telefono: c.clienteTel ?? '', direccion: '', entreCalles: '', zonaId: '' })
  const [guardando, setGuardando] = useState(false)
  const envio = calcularEnvio({ tipo: 'delivery', zonaId: d.zonaId || undefined, envioManual: undefined, items: c.items }, catalogo.zonas, catalogo.productos, local)
  const total = Math.max(0, c.total - (c.costoEnvio ?? 0) + envio)
  const guardar = async () => {
    setGuardando(true)
    try {
      await repo.cambiarTipoComanda(c.id, 'delivery', {
        clienteNombre: d.nombre, clienteTel: d.telefono, direccion: d.direccion, entreCalles: d.entreCalles,
        zonaId: d.zonaId || undefined, costoEnvio: envio,
      })
      avisar(`Comanda #${c.numero} pasada a delivery`)
      await refrescar()
      onHecho()
    } catch (e) { avisar(e instanceof Error ? e.message : String(e), 'error'); setGuardando(false) }
  }
  return (
    <Modal titulo={`Pasar la #${c.numero} a delivery`} onClose={onClose} ancho="max-w-xl"
      pie={<div className="flex items-center justify-end gap-2">
        <span className="mr-auto text-[15px]">Envío {money(envio)} · Total <b>{money(total)}</b></span>
        <Btn onClick={onClose}>Cancelar</Btn>
        <Btn tono="tomate" disabled={!d.direccion.trim() || guardando} onClick={guardar}>Pasar a delivery</Btn>
      </div>}>
      <form className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); if (d.direccion.trim()) guardar() }}>
        <Campo label="Dirección" className="sm:col-span-2">
          <input autoFocus value={d.direccion} onChange={e => setD({ ...d, direccion: e.target.value })} className={inputCls} placeholder="Calle y número" />
        </Campo>
        <Campo label="Entre calles"><input value={d.entreCalles} onChange={e => setD({ ...d, entreCalles: e.target.value })} className={inputCls} /></Campo>
        <Campo label="Zona de envío">
          <select value={d.zonaId} onChange={e => setD({ ...d, zonaId: e.target.value })} className={inputCls}>
            <option value="">Sin zona</option>
            {catalogo.zonas.map(z => <option key={z.id} value={z.id}>{z.nombre} (${z.costo})</option>)}
          </select>
        </Campo>
        <Campo label="Nombre (opcional)"><input value={d.nombre} onChange={e => setD({ ...d, nombre: e.target.value })} className={inputCls} /></Campo>
        <Campo label="Teléfono"><input inputMode="tel" value={d.telefono} onChange={e => setD({ ...d, telefono: e.target.value })} className={inputCls} /></Campo>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

/** Delivery → mostrador: se saca el envío y la moto */
function PasarAMostrador({ comanda: c, onClose, onHecho }: { comanda: Comanda; onClose: () => void; onHecho: () => void }) {
  const { refrescar, avisar } = useApp()
  const envio = c.costoEnvio ?? 0
  const detalle = [
    envio > 0 ? `Se saca el envío (${money(envio)}): el total queda en ${money(Math.max(0, c.total - envio))}.` : '',
    c.repartidorNombre ? `Se saca la moto (${c.repartidorNombre}).` : '',
    'El cliente lo retira en el local.',
  ].filter(Boolean).join(' ')
  return (
    <Confirmar texto={`¿Pasar la #${c.numero} a mostrador?`} detalle={detalle} accion="Pasar a mostrador" tono="pizarra"
      onNo={onClose}
      onSi={async () => {
        try {
          await repo.cambiarTipoComanda(c.id, 'mostrador')
          avisar(`Comanda #${c.numero} pasada a mostrador`)
          await refrescar()
          onHecho()
        } catch (e) { avisar(e instanceof Error ? e.message : String(e), 'error'); onClose() }
      }} />
  )
}
