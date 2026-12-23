import { useEffect, useState } from 'react'
import { mensajeError, useApp } from '../../store/app'
import { repo } from '../../data'
import { HistorialPanel } from '../HistorialCajas'
import { Btn, inputBase } from '../ui'

/** Pestaña Caja de Administración: historial de cajas por local */
export function CajasAdmin() {
  const { sesion, sucursales, sucursalId } = useApp()
  const esAdmin = sesion?.rol === 'admin'
  const [local, setLocal] = useState(esAdmin ? sucursalId : sesion?.sucursalId ?? null)

  return (
    <div>
      <div className="mx-auto flex max-w-6xl flex-wrap items-end gap-3 px-4 pt-4">
        <div className="mr-auto">
          <h2 className="font-cond text-3xl font-bold">Historial de cajas</h2>
          <p className="text-[15px] text-gris">Cada turno con sus ventas, el efectivo teórico, lo contado al cerrar y la diferencia. Tocá una caja para ver el detalle.</p>
        </div>
        {esAdmin && sucursales.length > 1 && (
          <select aria-label="Local" value={local ?? ''} onChange={e => setLocal(e.target.value)} className={`${inputBase} w-56`}>
            {sucursales.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
        )}
      </div>
      {local && <RecargoCredito sucursalId={local} />}
      {local && <HistorialPanel sucursalId={local} />}
    </div>
  )
}

/** % que se suma al cobrar con tarjeta de crédito, por local. Lo cambia el admin o un encargado. */
function RecargoCredito({ sucursalId }: { sucursalId: string }) {
  const { sesion, sucursales, avisar, refrescarMenu } = useApp()
  const local = sucursales.find(s => s.id === sucursalId)
  const puede = !!sesion?.puedeDescontar
  const actual = local?.recargoCredito || 0
  const [valor, setValor] = useState(String(actual || ''))
  const [guardando, setGuardando] = useState(false)
  useEffect(() => { setValor(String(actual || '')) }, [actual, sucursalId])
  if (!local) return null
  const numero = Math.max(0, Number(valor.replace(',', '.')) || 0)
  const invalido = numero > 100
  const guardar = async () => {
    setGuardando(true)
    try {
      await repo.setRecargoCredito(sucursalId, numero)
      await refrescarMenu()
      avisar(numero ? `Recargo por crédito de ${local.nombre}: ${numero}%` : `${local.nombre} ya no cobra recargo por crédito`)
    } catch (e) { avisar(mensajeError(e), 'error') }
    setGuardando(false)
  }
  return (
    <section className="mx-auto mt-4 max-w-6xl px-4">
      <form className="flex flex-wrap items-end gap-3 rounded-xl bg-superficie p-4 ring-1 ring-linea" onSubmit={e => { e.preventDefault(); guardar() }}>
        <div className="mr-auto min-w-0">
          <h3 className="font-cond text-2xl font-bold">Recargo por tarjeta de crédito</h3>
          <p className="text-[15px] text-gris">
            Al cobrar con <b>Crédito</b> se suma solo este porcentaje sobre lo que se paga con la tarjeta.
            {puede ? ' En cada pedido lo podés cambiar o sacar al cobrar.' : ' Solo un encargado o el administrador lo puede cambiar.'}
          </p>
        </div>
        {puede ? (
          <>
            <label className="flex items-center gap-2">
              <span className="sr-only">Porcentaje de recargo</span>
              <input inputMode="decimal" value={valor} onChange={e => setValor(e.target.value)} placeholder="0"
                className={`${inputBase} w-24 text-right font-semibold ${invalido ? 'border-tomate' : ''}`} />
              <span className="font-semibold">%</span>
            </label>
            <Btn tono="albahaca" className="h-11" disabled={guardando || invalido || numero === actual}>Guardar</Btn>
          </>
        ) : <b className="font-cond text-2xl">{actual ? `${actual}%` : 'Sin recargo'}</b>}
      </form>
    </section>
  )
}
