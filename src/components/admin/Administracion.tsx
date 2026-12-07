import { useState } from 'react'
import { PedidosYa } from '../PedidosYa'
import { useApp, useLocalPro } from '../../store/app'
import { MenuAdmin } from './MenuAdmin'
import { Ingredientes } from './Ingredientes'
import { Locales } from './Locales'
import { Repartidores } from './Repartidores'
import { CajasAdmin } from './CajasAdmin'
import { Stock } from './Stock'
import { ImpresionPanel } from '../ColaImpresion'
import { Delivery } from './Delivery'
import { Cupones } from './Cupones'
import { Pantallas } from './Pantallas'
import { PedidoFabrica } from './PedidoFabrica'

export type Pestana = 'menu' | 'caja' | 'stock' | 'ingredientes' | 'repartidores' | 'delivery' | 'cupones' | 'impresion' | 'cocina' | 'fabrica' | 'locales' | 'pedidosya'

/** Pantalla de administración: menú, ingredientes, locales y usuarios */
export function Administracion({ onClose, inicial = 'menu' }: { onClose: () => void; inicial?: Pestana }) {
  const sesion = useApp(s => s.sesion)
  const esAdmin = sesion?.rol === 'admin'
  const esGeneral = sesion?.rol === 'general'
  const esEncargado = !!sesion?.puedeDescontar
  const esPro = useLocalPro()
  const [pestana, setPestana] = useState<Pestana>(esGeneral ? 'menu' : inicial === 'menu' && !esEncargado ? 'caja' : inicial)

  // El encargado general solo edita el menú de cada local
  const pestanas: { key: Pestana; label: string }[] = esGeneral ? [{ key: 'menu', label: 'Menú del local' }] : esAdmin
    ? [{ key: 'menu', label: 'Menú' }, { key: 'caja', label: 'Caja' }, { key: 'stock', label: 'Stock' }, { key: 'fabrica', label: 'Pedido fábrica' }, { key: 'ingredientes', label: 'Ingredientes' }, { key: 'repartidores', label: 'Repartidores' }, { key: 'delivery', label: 'Delivery' }, { key: 'cupones', label: 'Cupones' }, { key: 'impresion', label: 'Impresión' }, { key: 'pedidosya', label: 'PedidosYa' }, ...(esPro ? [{ key: 'cocina' as const, label: 'Pantallas' }] : []), { key: 'locales', label: 'Locales y usuarios' }]
    : [...(esEncargado ? [{ key: 'menu' as const, label: 'Menú del local' }] : []), { key: 'caja', label: 'Caja' }, { key: 'stock', label: 'Stock' }, { key: 'fabrica', label: 'Pedido fábrica' }, { key: 'repartidores', label: 'Repartidores' }, { key: 'impresion', label: 'Impresión' }, ...(esEncargado ? [{ key: 'pedidosya' as const, label: 'PedidosYa' }] : []), ...(esEncargado && esPro ? [{ key: 'cocina' as const, label: 'Pantallas' }] : [])]

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-harina">
      <header className="flex flex-wrap items-center gap-3 bg-barra px-4 py-3 text-white">
        <button onClick={onClose} className="h-10 rounded-lg bg-white/15 px-3 font-semibold hover:bg-white/25">Volver</button>
        <h1 className="font-cond text-3xl font-bold leading-none">{esAdmin ? `Administración de ${sesion?.cuentaNombre}` : esGeneral ? 'Menú del local' : 'Administración del local'}</h1>
        {pestanas.length > 1 && (
          <nav className="flex flex-wrap gap-1 rounded-lg bg-white/10 p-1 sm:ml-auto" aria-label="Secciones">
            {pestanas.map(p => (
              <button key={p.key} onClick={() => setPestana(p.key)} aria-current={pestana === p.key}
                className={`h-9 rounded-md px-3 font-semibold ${pestana === p.key ? 'bg-albahaca text-sobre-albahaca' : 'text-white/85 hover:text-white'}`}>
                {p.label}
              </button>
            ))}
          </nav>
        )}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {pestana === 'menu' && esEncargado && <MenuAdmin />}
        {!esGeneral && pestana === 'caja' && <CajasAdmin />}
        {!esGeneral && pestana === 'stock' && <Stock />}
        {pestana === 'ingredientes' && esAdmin && <Ingredientes />}
        {!esGeneral && pestana === 'repartidores' && <Repartidores />}
        {pestana === 'delivery' && esAdmin && <Delivery />}
        {pestana === 'cupones' && esAdmin && <Cupones />}
        {!esGeneral && pestana === 'impresion' && <ImpresionPanel />}
        {pestana === 'cocina' && esEncargado && !esGeneral && esPro && <Pantallas />}
        {!esGeneral && pestana === 'fabrica' && <PedidoFabrica />}
        {pestana === 'locales' && esAdmin && <Locales />}
        {!esGeneral && pestana === 'pedidosya' && esEncargado && <PedidosYa embebido />}
      </div>
    </div>
  )
}
