import { useCallback, useEffect, useState } from 'react'
import { AvisoVersion } from './components/AvisoVersion'
import { repo } from './data'
import type { EstadoSesion } from './data/repo'
import { resetDemo } from './data/localRepo'
import { useApp } from './store/app'
import { usePedido } from './store/pedido'
import { hora } from './lib/format'
import { Tablero } from './components/Tablero'
import { TomarPedido } from './components/TomarPedido'
import { CajaCerrada, CajaPanel } from './components/Caja'
import { Login, SinCuenta } from './components/Login'
import { SuperAdmin } from './components/SuperAdmin'
import { estadoVence } from './lib/suscripcion'
import { Administracion, type Pestana } from './components/admin/Administracion'
import { Reportes } from './components/Reportes'
import { PedidosYa } from './components/PedidosYa'
import { PantallaCocina } from './components/PantallaCocina'
import { PantallaMostrador } from './components/PantallaMostrador'
import { Produccion } from './components/Produccion'
import { BotonTema, Btn, Confirmar, Toasts } from './components/ui'
import { CajaSinCerrar } from './components/Alertas'
import { PantallaPublica, codigoDePantalla } from './components/PantallaPublica'

function Principal({ onSalir, onGeneral }: { onSalir: () => void; onGeneral?: () => void }) {
  const { cargando, error, caja, sesion, sucursales, sucursalId, impresoras, printJobs, pedidosExternos, cambiarLocal, refrescar, refrescarMenu, salir, procesarExternos } = useApp()
  const pedidoAbierto = usePedido(s => s.abierto)
  const [verCierre, setVerCierre] = useState(false)
  const [verAdmin, setVerAdmin] = useState<Pestana | null>(null)
  const [verReportes, setVerReportes] = useState(false)
  const [verPY, setVerPY] = useState(false)
  const [verReset, setVerReset] = useState(false)
  // Pantalla de cocina: se abre en otra pestaña con #cocina (así queda fija en la PC/tablet de la cocina)
  // Pantalla para los clientes del mostrador: #mostrador
  const [enCocina, setEnCocina] = useState(() => location.hash === '#cocina')
  const [enPantallaMostrador, setEnPantallaMostrador] = useState(() => location.hash === '#mostrador')
  // Categorías y promos por día: a las 6 de la mañana se rearma el catálogo aunque la pantalla siga abierta
  useEffect(() => {
    const id = setInterval(() => useApp.getState().revisarDia(), 5 * 60_000)
    return () => clearInterval(id)
  }, [])
  useEffect(() => {
    const f = () => { setEnCocina(location.hash === '#cocina'); setEnPantallaMostrador(location.hash === '#mostrador') }
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])

  // Cambios en tiempo real: otras PCs, el spool, cambios de menú (solo del local elegido)
  const idsImpresoras = impresoras.map(i => i.id).sort().join(',')
  useEffect(() => {
    let t1: ReturnType<typeof setTimeout> | undefined
    let t2: ReturnType<typeof setTimeout> | undefined
    let t3: ReturnType<typeof setTimeout> | undefined
    const off = repo.subscribe(tabla => {
      if (tabla === 'menu') { clearTimeout(t2); t2 = setTimeout(() => refrescarMenu(), 300) }
      else if (tabla === 'externos') { clearTimeout(t3); t3 = setTimeout(() => procesarExternos(), 400) }
      else { clearTimeout(t1); t1 = setTimeout(() => refrescar(), 150) }
    }, { sucursalId: sucursalId ?? undefined, impresoraIds: idsImpresoras ? idsImpresoras.split(',') : [] })
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); off() }
  }, [refrescar, refrescarMenu, procesarExternos, sucursalId, idsImpresoras])

  // Importación de PedidosYa: al abrir la caja y cada 15 s (por si se perdió un aviso en tiempo real)
  const cajaId = caja?.id
  useEffect(() => {
    if (!cajaId) return
    procesarExternos()
    const t = setInterval(() => procesarExternos(), 60_000)
    // Al volver a la pestaña o recuperar internet, importa enseguida (en segundo plano el navegador frena el reloj)
    const ya = () => { if (document.visibilityState === 'visible') procesarExternos() }
    document.addEventListener('visibilitychange', ya)
    addEventListener('focus', ya)
    addEventListener('online', ya)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', ya)
      removeEventListener('focus', ya)
      removeEventListener('online', ya)
    }
  }, [cajaId, procesarExternos])

  if (cargando) return <div className="grid h-full place-items-center font-cond text-2xl text-gris">Cargando…</div>
  if (error) return (
    <div className="mx-auto mt-[15vh] max-w-lg px-4">
      <h1 className="font-cond text-4xl font-bold text-tomate">No se pudo cargar</h1>
      <p className="mt-2">{error}</p>
      <div className="mt-6 flex gap-2">
        <Btn onClick={() => location.reload()}>Reintentar</Btn>
        <Btn tono="fantasma" onClick={async () => { await salir(); onSalir() }}>Salir</Btn>
      </div>
    </div>
  )

  const esPro = sucursales.find(s => s.id === sucursalId)?.plan === 'pro'
  const cocinaActiva = esPro && !!sucursales.find(s => s.id === sucursalId)?.cocinaActiva
  const salirPantalla = () => { history.replaceState(null, '', location.pathname); setEnCocina(false); setEnPantallaMostrador(false) }
  if ((enPantallaMostrador || enCocina) && !esPro) return (
    <div className="mx-auto mt-[20vh] max-w-lg px-4 text-center">
      <h1 className="font-cond text-4xl font-bold">Función del plan PRO</h1>
      <p className="mt-2 text-gris">Este local tiene el plan Principal: la pantalla de cocina y la pantalla para clientes vienen con el plan PRO. Para pasarlo, pedíselo a CloudTicket.</p>
      <Btn className="mt-6" onClick={salirPantalla}>Ir a los pedidos</Btn>
    </div>
  )
  if (enPantallaMostrador) return <PantallaMostrador onClose={() => { history.replaceState(null, '', location.pathname); setEnPantallaMostrador(false) }} />
  if (enCocina) return (
    <>
      {cocinaActiva ? <PantallaCocina onClose={() => { history.replaceState(null, '', location.pathname); setEnCocina(false) }} /> : (
        <div className="mx-auto mt-[20vh] max-w-lg px-4 text-center">
          <h1 className="font-cond text-4xl font-bold">La pantalla de cocina está apagada</h1>
          <p className="mt-2 text-gris">Se activa en Administración → Pantallas.</p>
          <Btn className="mt-6" onClick={() => { history.replaceState(null, '', location.pathname); setEnCocina(false) }}>Ir a los pedidos</Btn>
        </div>
      )}
    </>
  )

  const conError = printJobs.filter(j => j.estado === 'error').length
  const esAdmin = sesion?.rol === 'admin'
  // Encargado general: recorre todos los locales, pero no toca la caja ni ve reportes
  const esGeneral = sesion?.rol === 'general'
  // Encargado o admin: reportes y menú. El usuario común solo opera.
  const esEncargado = !!sesion?.puedeDescontar
  const erroresPY = (pedidosExternos ?? []).filter(p => p.estado === 'error').length
  const local = sucursales.find(s => s.id === sucursalId)

  return (
    <div className="min-h-full">
      <header className="sticky top-0 z-20 border-b border-linea bg-papel/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-3">
            {(esAdmin || esGeneral) && sucursales.length > 1 ? (
              <label className="flex items-center">
                <span className="sr-only">Local</span>
                <select id="local-activo" value={sucursalId ?? ''} onChange={e => cambiarLocal(e.target.value)}
                  className="h-10 max-w-[60vw] rounded-lg border border-linea bg-superficie pl-2 pr-8 font-cond text-xl font-extrabold">
                  {sucursales.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
                </select>
              </label>
            ) : (
              <span className="truncate font-cond text-2xl font-extrabold">{local?.nombre}</span>
            )}
            {caja && !esGeneral && <span className="hidden text-[15px] text-gris sm:inline">Caja {caja.turno.toLowerCase()} desde las {hora(caja.abiertaAt)}</span>}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {repo.modo === 'demo' && (
              <button onClick={() => setVerReset(true)} className="h-10 rounded-lg bg-muzza-claro px-3 text-sm font-semibold hover:bg-muzza hover:text-sobre-muzza">Modo demo</button>
            )}
            {pedidosExternos !== null && (
              <Btn onClick={() => setVerPY(true)} className={erroresPY ? 'luz-py !border-tomate !text-tomate' : ''}
                title={erroresPY ? 'Hay pedidos de PedidosYa que no se pudieron cargar: tocá para completarlos' : undefined}>
                {erroresPY > 0 && <span aria-hidden className="luz-py-punto size-3 rounded-full bg-tomate" />}
                PedidosYa{erroresPY ? <span className="rounded-full bg-tomate px-2 text-sm text-white">{erroresPY}</span> : null}
              </Btn>
            )}
            {cocinaActiva && (
              <a href="#cocina" target="_blank" rel="noopener" title="Abre la pantalla de cocina en otra pestaña"
                className="inline-flex h-10 items-center rounded-lg border border-linea bg-superficie px-3 font-semibold hover:bg-harina">Cocina</a>
            )}
            {esEncargado && !esGeneral && <Btn onClick={() => setVerReportes(true)}>Reportes</Btn>}
            <Btn onClick={() => setVerAdmin(esEncargado ? 'menu' : 'caja')}>{esAdmin ? 'Administración' : esGeneral ? 'Menú del local' : 'Administración del local'}</Btn>
            {conError > 0 && (
              <button onClick={() => setVerAdmin('impresion')} className="h-10 rounded-lg bg-tomate px-3 font-semibold text-white">
                Impresión: {conError} con error
              </button>
            )}
            {caja && !esGeneral && <Btn onClick={() => setVerCierre(true)}>Caja</Btn>}
            <BotonTema />
            {onGeneral && <Btn onClick={onGeneral} title="Volver al panel del administrador general">Administración general</Btn>}
            <Btn tono="fantasma" title={`Usuario: ${sesion?.usuario}`} onClick={async () => { await salir(); onSalir() }}>
              Salir <span className="hidden text-sm font-normal text-gris md:inline">({sesion?.usuario})</span>
            </Btn>
          </div>
        </div>
      </header>

      <AvisoVencimiento />
      {caja ? <Tablero /> : esGeneral ? <EsperandoCaja local={local?.nombre} /> : <CajaCerrada />}
      {!verCierre && !esGeneral && <CajaSinCerrar caja={caja} onAbrir={() => setVerCierre(true)} />}

      {pedidoAbierto && <TomarPedido />}
      {verAdmin && <Administracion inicial={verAdmin} onClose={() => setVerAdmin(null)} />}
      {verReportes && esEncargado && !esGeneral && <Reportes onClose={() => setVerReportes(false)} />}
      {verPY && <PedidosYa onClose={() => setVerPY(false)} />}
      {verCierre && !esGeneral && <CajaPanel onClose={() => setVerCierre(false)} />}
      {verReset && (
        <Confirmar
          texto="Estás en modo demo"
          detalle="Todo se guarda solo en este navegador y la impresión es simulada. Para usar la base real configurá Supabase (ver README). ¿Querés borrar los datos de prueba y volver al estado inicial?"
          accion="Borrar datos de prueba"
          onNo={() => setVerReset(false)}
          onSi={async () => { setVerReset(false); resetDemo(); await salir(); onSalir() }}
        />
      )}
    </div>
  )
}

/** El encargado general no abre la caja: espera a que la abra alguien del local */
function EsperandoCaja({ local }: { local?: string }) {
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <h2 className="font-cond text-3xl font-bold">La caja de {local ?? 'este local'} está cerrada</h2>
      <p className="mt-3 text-[17px] text-gris">
        Para tomar pedidos acá, alguien del local tiene que abrir la caja. Apenas la abran, los pedidos aparecen solos.
        Mientras tanto podés cambiar de local arriba o editar el menú.
      </p>
    </div>
  )
}

/** Aviso de suscripción: vencida o por vencer (el admin ve todos sus locales, el local solo el suyo) */
function AvisoVencimiento() {
  const { sesion, sucursales } = useApp()
  const [cerrado, setCerrado] = useState(false)
  const avisos = sucursales
    .filter(s => s.activa && (sesion?.rol === 'admin' || sesion?.rol === 'general' || s.id === sesion?.sucursalId))
    .map(s => ({ s, v: estadoVence(s.vence) }))
    .filter(x => x.v.tono === 'vencido' || x.v.tono === 'pronto')
  if (!avisos.length || cerrado) return null
  const vencido = avisos.some(x => x.v.tono === 'vencido')
  return (
    <div role="alert" className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-[15px] ${vencido ? 'bg-tomate text-white' : 'bg-muzza-claro text-tinta'}`}>
      <b>Suscripción</b>
      <span className="flex-1">
        {avisos.map(x => `${avisos.length > 1 || sesion?.rol !== 'local' ? `${x.s.nombre}: ` : ''}${x.v.texto.charAt(0).toLowerCase()}${x.v.texto.slice(1)}`).join(' · ')}.
        {' '}Para renovarla, comunicate con CloudTicket.
      </span>
      <button onClick={() => setCerrado(true)} className="rounded px-2 font-semibold underline">Cerrar</button>
    </div>
  )
}

export default function App() {
  // Tele con su enlace (/p/CODIGO): no necesita iniciar sesión
  const [codigoTele] = useState(codigoDePantalla)
  if (codigoTele) return <><PantallaPublica codigo={codigoTele} /><AvisoVersion auto /></>
  return <><AppConSesion /><AvisoVersion /></>
}

function AppConSesion() {
  const [estado, setEstado] = useState<EstadoSesion | null>(null)
  const iniciar = useApp(s => s.iniciar)

  // El administrador general que además es usuario de una cuenta elige qué ver (queda recordado en este navegador)
  const [modo, setModo] = useState<'general' | 'cuenta'>(() => { try { return localStorage.getItem('ct-modo') === 'cuenta' ? 'cuenta' : 'general' } catch { return 'general' } })
  const cambiarModo = (m: 'general' | 'cuenta') => {
    try { localStorage.setItem('ct-modo', m) } catch { /* sin storage */ }
    setModo(m)
    if (m === 'cuenta' && estado?.estado === 'superadmin' && estado.cuenta) iniciar(estado.cuenta)
  }

  const revisar = useCallback(async () => {
    const e = await repo.estadoSesion().catch(() => ({ estado: 'sin_login' as const }))
    setEstado(e)
    // Producción no opera un local: no carga caja, pedidos ni PedidosYa
    if (e.estado === 'ok' && !e.sesion.esProduccion) iniciar(e.sesion)
    if (e.estado === 'superadmin' && e.cuenta && !e.cuenta.esProduccion) {
      let m = 'general'
      try { m = localStorage.getItem('ct-modo') ?? 'general' } catch { /* sin storage */ }
      if (m === 'cuenta') iniciar(e.cuenta)
    }
  }, [iniciar])

  useEffect(() => { revisar() }, [revisar])

  return (
    <>
      {!estado ? <div className="grid h-full place-items-center font-cond text-2xl text-gris">Cargando…</div>
        : estado.estado === 'sin_login' ? <Login onListo={revisar} />
        : estado.estado === 'sin_cuenta' ? <SinCuenta email={estado.email} onListo={revisar} />
        : estado.estado === 'superadmin' ? (
          estado.cuenta && !estado.cuenta.esProduccion && modo === 'cuenta'
            ? <Principal onSalir={revisar} onGeneral={() => cambiarModo('general')} />
            : <SuperAdmin usuario={estado.usuario} onSalir={revisar} cuenta={estado.cuenta && !estado.cuenta.esProduccion ? { nombre: estado.cuenta.cuentaNombre, entrar: () => cambiarModo('cuenta') } : undefined} />
        )
        : estado.sesion.esProduccion ? <Produccion usuario={estado.sesion.usuario} cuenta={estado.sesion.cuentaNombre} onSalir={revisar} />
        : <Principal onSalir={revisar} />}
      <Toasts />
    </>
  )
}
