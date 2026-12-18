import { useEffect, useState } from 'react'

/**
 * Las pantallas quedan abiertas todo el día: cada 10 minutos se fija si se publicó una versión
 * nueva de la web y, si la hay, muestra un aviso para recargar (no recarga sola para no cortar
 * un pedido a medio cargar).
 */
/** auto: recarga sola (pantallas de TV, donde nadie toca nada) */
export function AvisoVersion({ auto = false }: { auto?: boolean }) {
  const [nueva, setNueva] = useState(false)
  useEffect(() => {
    if (location.protocol === 'file:') return
    const revisar = async () => {
      try {
        const r = await fetch(`/version-web.json?t=${Date.now()}`, { cache: 'no-store' })
        if (!r.ok) return
        const { build } = await r.json() as { build?: string }
        if (build && build !== __BUILD__) { if (auto) location.reload(); else setNueva(true) }
      } catch { /* sin conexión: se vuelve a probar */ }
    }
    const id = setInterval(revisar, 10 * 60_000)
    const alVolver = () => { if (document.visibilityState === 'visible') revisar() }
    document.addEventListener('visibilitychange', alVolver)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', alVolver) }
  }, [auto])
  if (!nueva) return null
  return (
    <div role="status" className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl bg-tinta px-4 py-3 text-papel shadow-xl">
      <span className="font-semibold">Hay una versión nueva de CloudTicket</span>
      <button onClick={() => location.reload()} className="rounded-lg bg-albahaca px-3 py-1.5 font-bold text-sobre-albahaca">Actualizar</button>
    </div>
  )
}
