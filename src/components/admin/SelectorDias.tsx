import { NOMBRES_DIA, ORDEN_DIAS } from '../../lib/dias'

/** Elegir en qué días de la semana se ofrece. Ninguno marcado = todos los días. */
export function SelectorDias({ dias, onChange, que }: { dias: number[]; onChange: (d: number[]) => void; que: string }) {
  const todos = dias.length === 0 || dias.length === 7
  return (
    <div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Días en que se ofrece ${que}`}>
        <button type="button" onClick={() => onChange([])} aria-pressed={todos}
          className={`h-9 rounded-lg px-3 text-sm font-semibold ring-1 ${todos ? 'bg-albahaca text-sobre-albahaca ring-albahaca' : 'bg-superficie ring-linea hover:bg-harina'}`}>Todos</button>
        {ORDEN_DIAS.map(d => {
          const si = !todos && dias.includes(d)
          return (
            <button key={d} type="button" aria-pressed={si}
              onClick={() => { const n = si ? dias.filter(x => x !== d) : [...(todos ? [] : dias), d]; onChange(n.length === 7 ? [] : n.sort()) }}
              className={`h-9 w-12 rounded-lg text-sm font-semibold ring-1 ${si ? 'bg-albahaca text-sobre-albahaca ring-albahaca' : 'bg-superficie ring-linea hover:bg-harina'}`}>{NOMBRES_DIA[d]}</button>
          )
        })}
      </div>
      <p className="mt-1 text-sm text-gris">
        {todos ? 'Se ofrece todos los días.' : `Solo esos días aparece para tomar pedidos; los demás se oculta sola. El día cambia a las 6 de la mañana.`}
      </p>
    </div>
  )
}
