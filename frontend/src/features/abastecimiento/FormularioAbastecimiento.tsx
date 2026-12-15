import { useRef, useState, type FormEvent } from 'react'
import { Modal } from '../../shared/components/Modal'
import { ErrorCarga } from '../../shared/components/OperacionesUI'
import { useApiResource } from '../../shared/hooks/useApiResource'
import { fetchProducts, ApiError } from '../../shared/services/api'
import { fetchProductosParaPedido } from '../../shared/services/proveedores'
import { guardarPedido } from '../../shared/services/abastecimiento'
import { formatearMonto } from '../../shared/lib/money'
import { errorMensaje, cantidadFormato } from '../../shared/lib/operaciones'
import type { Proveedor } from '../proveedores/proveedores'
import type { Product } from '../products/products'
import { datosLinea, numeroInput, validarLineas, type LineaEditor } from './calculos'

export type InicioFormulario = { proveedorId?: number; pedidoId?: number; recepcionId?: number; lineas?: LineaEditor[] }

const PRESENTACIONES: Record<string, [singular: string, plural: string]> = {
  KILOS: ['kg', 'kg'],
  UNIDADES: ['unidad', 'unidades'],
  CAJONES: ['cajón', 'cajones'],
  CAJAS: ['caja', 'cajas'],
  BOLSAS: ['bolsa', 'bolsas'],
  BULTOS: ['bulto', 'bultos'],
}

function presentacionTexto(unidadCompra: string | undefined, plural: boolean) {
  const [singular, pluralTexto] = PRESENTACIONES[unidadCompra ?? ''] ?? ['presentación', 'presentaciones']
  return plural ? pluralTexto : singular
}

const cantidadTexto = (n: number) => Number.isFinite(n) ? cantidadFormato(n) : '—'

function LineaPedido({ indice, linea, datos, disponibles, lineas, estimado, onPatch, onRemove }: {
  indice: number
  linea: LineaEditor
  datos: ReturnType<typeof datosLinea>
  disponibles: Product[]
  lineas: LineaEditor[]
  estimado: number
  onPatch: (cambios: Partial<LineaEditor>) => void
  onRemove: () => void
}) {
  const { producto, cantidadBase } = datos
  const base = producto?.unit === 'unidad' ? 'un.' : 'kg'
  const presentacion = presentacionTexto(producto?.unidadCompra, false)
  const presentaciones = presentacionTexto(producto?.unidadCompra, true)
  const factorProducto = producto?.factorConversion ?? 1
  const costoActual = Number(producto?.costoActual ?? 0)
  const tienePresentacion = !!producto && factorProducto > 1 && producto.unidadCompra !== 'KILOS' && producto.unidadCompra !== 'UNIDADES'
  const esPresentacion = tienePresentacion && linea.unidad === 'COMPRA'
  const cantidadPresentacion = numeroInput(linea.cantidad)
  const costoPresentacion = tienePresentacion ? costoActual * factorProducto : null
  const cantidadValida = Number.isFinite(cantidadBase) && cantidadBase > 0
  const conversion = esPresentacion
    ? `${cantidadTexto(cantidadPresentacion)} ${cantidadPresentacion === 1 ? presentacion : presentaciones} × ${cantidadTexto(datos.factor)} ${base} = ${cantidadTexto(cantidadBase)} ${base}`
    : `${cantidadTexto(cantidadBase)} ${base}`
  return <div className="supply-line">
    <div className="supply-line-head">
      <div className="supply-line-title">
        <h3>{producto?.name ?? `Producto ${indice + 1}`}</h3>
        {producto && (tienePresentacion
          ? <span className="supply-conversion-chip">1 {presentacion} = {cantidadTexto(factorProducto)} {base}</span>
          : <span className="supply-conversion-chip subtle">Compra por {base}</span>)}
      </div>
      <button className="button supply-remove" type="button" onClick={onRemove}>Quitar producto {indice + 1}</button>
    </div>
    <div className="form-grid">
      <label>Producto {indice + 1}<select aria-label={`Producto ${indice + 1}`} required value={linea.productoId} onChange={e => onPatch({ productoId: e.target.value, cantidad: '1', unidad: 'VENTA' })}><option value="">Seleccionar producto</option>{disponibles.filter(p => p.id === linea.productoId || !lineas.some(otra => otra.productoId === p.id)).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>Medir en<select aria-label={`Medir producto ${indice + 1} en`} value={linea.unidad} onChange={e => onPatch({ unidad: e.target.value as LineaEditor['unidad'] })}><option value="VENTA">Venta · {base}</option><option value="COMPRA">Compra · {presentaciones}</option></select></label>
      <label>Cantidad<input aria-label={`Cantidad producto ${indice + 1}`} required inputMode="decimal" value={linea.cantidad} onChange={e => onPatch({ cantidad: e.target.value })}/><span className="supply-unit-hint">{linea.unidad === 'COMPRA' ? presentaciones : base}</span></label>
    </div>
    {producto && <p className="supply-conversion-note" aria-live="polite">{esPresentacion ? `Conversión: ${conversion} de inventario.` : `Cantidad de inventario: ${conversion}.`}</p>}
    <div className="supply-metrics">
      <div className="supply-metric"><small>Costo actual</small><strong>{formatearMonto(costoActual)}<span>/{base}</span></strong></div>
      {tienePresentacion && <div className="supply-metric"><small>Costo por {presentacion}</small><strong>{formatearMonto(costoPresentacion ?? 0)}<span>/{presentacion}</span></strong></div>}
      <div className="supply-metric supply-estimated"><small>Costo estimado</small><strong className="supply-amount">{formatearMonto(estimado)}</strong><small>{cantidadValida ? `${cantidadTexto(cantidadBase)} ${base} × ${formatearMonto(costoActual)}/${base}` : 'Ingresá una cantidad'}</small></div>
    </div>
  </div>
}

export function FormularioAbastecimiento({ inicio, proveedores, onClose, onGuardado }: { modo: 'pedido'; inicio: InicioFormulario; proveedores: Proveedor[]; onClose: () => void; onGuardado: (id: number) => void }) {
  const [proveedorId, setProveedorId] = useState(String(inicio.proveedorId ?? ''))
  const [lineas, setLineas] = useState<LineaEditor[]>(inicio.lineas ?? [])
  const [observaciones, setObservaciones] = useState(''), [error, setError] = useState(''), [saving, setSaving] = useState(false), [incierto, setIncierto] = useState(false)
  const lock = useRef(false)
  const productos = useApiResource(fetchProducts)
  const relaciones = useApiResource(() => proveedorId ? fetchProductosParaPedido(Number(proveedorId)) : Promise.resolve([]), proveedorId)
  const disponibles = (productos.data ?? []).filter(p => p.active && (relaciones.data ?? []).some(r => r.activo && r.productoId === Number(p.id)))
  const calculadas = lineas.map(l => {
    const p = productos.data?.find(p => p.id === l.productoId)
    return { ...l, factorConversion: undefined, costo: (Number(p?.costoActual ?? 0) * (l.unidad === 'COMPRA' ? p?.factorConversion ?? 1 : 1)).toFixed(2) }
  })
  const estimado = (l: LineaEditor) => { const d = datosLinea(l, productos.data ?? []); return Math.round(d.cantidadBase * Math.round(Number(d.producto?.costoActual ?? 0) * 100)) / 100 }
  const total = calculadas.reduce((s, l) => s + estimado(l), 0)
  const patch = (i: number, cambios: Partial<LineaEditor>) => setLineas(actual => actual.map((l, j) => j === i ? { ...l, ...cambios } : l))
  async function enviar(e: FormEvent) {
    e.preventDefault(); if (lock.current || incierto) return
    setError('')
    try {
      if (!proveedores.some(p => p.id === Number(proveedorId) && p.activo)) throw new Error('Seleccioná un proveedor activo.')
      if (relaciones.loading || relaciones.error) throw new Error('Esperá a que carguen los productos del proveedor.')
      const detalles = validarLineas(calculadas, productos.data ?? [])
      if (detalles.some(d => !disponibles.some(p => Number(p.id) === d.productoId))) throw new Error('El pedido solo admite productos asociados al proveedor.')
      if (!Number.isFinite(total) || total > 99999999.99) throw new Error('El total supera el máximo permitido.')
      lock.current = true; setSaving(true)
      const resultado = await guardarPedido({ proveedorId: Number(proveedorId), observaciones: observaciones.trim(), detalles })
      onGuardado(resultado.pedido.id)
    } catch (fallo) {
      setError(errorMensaje(fallo)); if (lock.current && (!(fallo instanceof ApiError) || fallo.status >= 500)) setIncierto(true)
    } finally { lock.current = false; setSaving(false) }
  }
  return <Modal title="Nuevo pedido al proveedor" className="modal-pedido" onClose={onClose} busy={saving}><form onSubmit={enviar}>
    <ErrorCarga error={error}/><ErrorCarga error={productos.error} retry={productos.refetch}/><ErrorCarga error={relaciones.error} retry={relaciones.refetch}/>
    {incierto && <p role="alert">No se pudo confirmar el resultado. Revisá el historial antes de volver a registrar el pedido.</p>}
    <p>La fecha y hora se asignan automáticamente al registrar el pedido.</p>
    <fieldset className="operation-fieldset" disabled={saving || incierto}>
      <label>Proveedor<select aria-label="Proveedor" required value={proveedorId} onChange={e => { setProveedorId(e.target.value); setLineas([]) }}><option value="">Seleccionar proveedor</option>{proveedores.filter(p => p.activo).map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></label>
      <div className="supply-lines">{calculadas.map((l, i) => {
        const d = datosLinea(l, productos.data ?? [])
        const valorEstimado = estimado(l)
        return <LineaPedido key={i} indice={i} linea={l} datos={d} disponibles={disponibles} lineas={lineas} estimado={Number.isFinite(valorEstimado) ? valorEstimado : 0} onPatch={cambios => patch(i, cambios)} onRemove={() => setLineas(actual => actual.filter((_, j) => i !== j))}/>
      })}</div>
      <button className="button" type="button" disabled={!proveedorId || productos.loading || relaciones.loading || lineas.length >= 100} onClick={() => setLineas(actual => [...actual, { productoId: '', cantidad: '1', costo: '0', unidad: 'VENTA' }])}>Agregar producto</button>
      <label className="supply-observations">Observaciones<textarea maxLength={300} value={observaciones} onChange={e => setObservaciones(e.target.value)}/></label>
      <div className="receipt-total"><span>Total estimado</span><strong>{formatearMonto(total)}</strong></div>
    </fieldset><div className="modal-footer"><button className="button" type="button" disabled={saving} onClick={onClose}>Cancelar</button><button className="button primary" disabled={saving || incierto || productos.loading || !!productos.error || !lineas.length}>{saving ? 'Guardando...' : 'Registrar pedido'}</button></div>
  </form></Modal>
}
