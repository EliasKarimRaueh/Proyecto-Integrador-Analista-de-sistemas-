import { useAuth } from '../../shared/hooks/useAuth'
import { useState } from 'react'
import { Icon } from '../../shared/components/Icon'
import { Modal } from '../../shared/components/Modal'
import { useApiResource } from '../../shared/hooks/useApiResource'
import { parseMontoInput } from '../../shared/lib/money'
import { fechaTextoOferta as formatearFecha } from './fechasOfertas'
import { cantidadInput } from '../../shared/lib/operaciones'
import { actualizarPrecioEnOferta, fetchOferta, quitarProductoDeOferta } from '../../shared/services/ofertas'
import { ETIQUETA_ESTADO, estadoOferta, type Oferta, type OfertaProducto } from './ofertas'
import { ResumenOferta } from './ResumenOferta'
import { formatearMonto, subtotalListaCentavos } from '../../shared/lib/money'

type Props = {
  oferta: Oferta
  onClose: () => void
  onCambio: () => void
}

function FilaProducto({
  producto,
  onGuardarPrecio,
  onQuitar,
}: {
  producto: OfertaProducto
  onGuardarPrecio: (precio: string, cantidad: number) => void
  onQuitar: () => void
}) {
  const [precio, setPrecio] = useState(producto.precioOferta.replace('.', ','))
  const [cantidad, setCantidad] = useState(String(producto.cantidad ?? 1))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmando, setConfirmando] = useState(false)

  const original = producto.precioOferta.replace('.', ',')
  const cambio = precio !== original || cantidad !== String(producto.cantidad ?? 1)

  async function guardar() {
    const resultado = parseMontoInput(precio, 'precio de oferta')
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    setSaving(true)
    setError('')
    try {
      const valorCantidad = cantidadInput(cantidad, producto.unidadVenta === 'UNIDADES' || producto.unidadVenta === 'unidad' ? 'UNIDADES' : 'KILOS')
      await onGuardarPrecio(resultado.value, valorCantidad)
      setPrecio(resultado.value.replace('.', ','))
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : 'No se pudo actualizar el precio.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <tr>
      <td>
        <div>
          <strong>{producto.nombre}</strong>
          <small className="product-description">{producto.unidadVenta}</small>
        </div>
      </td>
      <td>{producto.stockActual}</td>
      <td>{producto.activo ? <input className="precio-input" inputMode="decimal" aria-label={`Cantidad en oferta de ${producto.nombre}`} value={cantidad} disabled={saving} onChange={e => setCantidad(e.target.value)}/> : producto.cantidad ?? 1}</td>
      <td>
        {producto.activo
          ? <input
              className="precio-input"
              inputMode="decimal"
              aria-label={`Precio de ${producto.nombre}`}
              value={precio}
              onChange={e => { setPrecio(e.target.value); setError('') }}
              aria-invalid={!!error}
            />
          : <span className="subtle">Quitado de la oferta</span>}
        {error !== '' && <small className="field-error">{error}</small>}
      </td>
      <td>
        {confirmando
          ? (
            <div className="row-actions">
              <button className="button danger" disabled={saving} onClick={onQuitar}>
                {saving ? 'Quitando...' : 'Confirmar'}
              </button>
              <button className="button" disabled={saving} onClick={() => setConfirmando(false)}>Cancelar</button>
            </div>
          )
          : (
            <div className="row-actions">
              {producto.activo && (
                <button
                  className="icon-button"
                  title="Guardar precio"
                  aria-label={`Guardar precio de ${producto.nombre}`}
                  disabled={!cambio || saving}
                  onClick={guardar}
                >
                  <Icon name="check" size={18} />
                </button>
              )}
              {producto.activo && (
                <button
                  className="icon-button danger-text"
                  title="Quitar de la oferta"
                  aria-label={`Quitar ${producto.nombre} de la oferta`}
                  onClick={() => setConfirmando(true)}
                >
                  <Icon name="close" size={18} />
                </button>
              )}
            </div>
          )}
      </td>
    </tr>
  )
}

export function DetalleOfertaModal({ oferta, onClose, onCambio }: Props) {
  const propietario = useAuth().usuario?.rol === 'PROPIETARIO'
  const { data, loading, error, refetch } = useApiResource(
    () => fetchOferta(oferta.id),
    oferta.id
  )

  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')

  const detalle = data
  const estado = detalle ? estadoOferta(detalle) : 'vigente'
  const productos = detalle?.productos ?? []

  async function guardarPrecio(productoId: number, precioOferta: string, cantidad: number) {
    setActionError('')
    await actualizarPrecioEnOferta(oferta.id, productoId, precioOferta, cantidad)
    setNotice('Precio de oferta actualizado.')
    refetch()
    onCambio()
  }

  async function quitar(productoId: number) {
    setActionError('')
    try {
      await quitarProductoDeOferta(oferta.id, productoId)
      setNotice('Producto quitado de la oferta.')
      refetch()
      onCambio()
    } catch (fallo) {
      setActionError(fallo instanceof Error ? fallo.message : 'No se pudo quitar el producto.')
    }
  }

  if (detalle && (!propietario || detalle.precioFinal != null || detalle.descuentoPorcentaje != null)) return <Modal className="modal-oferta-detalle" eyebrow="CATÁLOGO DE OFERTAS" title={oferta.nombre} onClose={onClose}>
    <p>{detalle.descripcion || 'Sin descripción'}</p>
    <p>{formatearFecha(detalle.fechaInicio)} — {detalle.fechaFin ? formatearFecha(detalle.fechaFin) : 'Sin fecha de fin'} · {ETIQUETA_ESTADO[estado]}</p>
    <div className="table-scroll oferta-table-scroll"><table className="oferta-subtabla"><thead><tr><th>Producto</th><th>Cantidad por combo</th><th>Precio de lista</th><th>Subtotal de lista</th><th>Estado</th></tr></thead><tbody>{productos.map(p => <tr key={p.productoId}><td><strong>{p.nombre}</strong></td><td>{p.cantidad ?? 1} {p.unidadVenta}</td><td>{formatearMonto(p.precioLista)}</td><td>{p.precioLista && p.activo ? formatearMonto(subtotalListaCentavos(p.precioLista, p.cantidad ?? 1) / 100) : '—'}</td><td><span className={p.activo ? 'badge-activo' : 'subtle'}>{p.activo ? 'Incluido' : 'Quitado'}</span></td></tr>)}</tbody></table></div>
    <ResumenOferta detalle={detalle} />
    {propietario && <p className="form-note">Para cambiar productos, cantidades o el precio final, usá Editar oferta.</p>}
    <div className="modal-footer"><button className="button" onClick={onClose}>Cerrar detalle</button></div>
  </Modal>

  return (
    <Modal className="modal-oferta-detalle" eyebrow="CATÁLOGO DE OFERTAS" title={oferta.nombre} onClose={onClose}>
      {notice !== '' && <div className="notice success" role="status"><Icon name="check" />{notice}</div>}
      {error !== '' && <div className="notice error" role="alert">{error}</div>}
      {actionError !== '' && <div className="notice error" role="alert">{actionError}</div>}

      {loading
        ? <p className="modal-loading">Cargando la oferta desde el servidor...</p>
        : detalle && (
          <>
            <dl className="detail-grid">
              <div>
                <dt>Vigencia</dt>
                <dd>{formatearFecha(detalle.fechaInicio)} — {detalle.fechaFin ? formatearFecha(detalle.fechaFin) : 'Sin fecha de fin'}</dd>
              </div>
              <div>
                <dt>Estado</dt>
                <dd>
                  <span className={'badge offer-' + estado}><span />{ETIQUETA_ESTADO[estado]}</span>
                </dd>
              </div>
              <div className="full-width">
                <dt>Descripción</dt>
                <dd>{detalle.descripcion || 'Sin descripción'}</dd>
              </div>
            </dl>

            <h3 className="modal-section">Productos y precios</h3>

            {productos.length === 0
              ? <p className="modal-empty">Esta oferta no tiene productos.</p>
              : (
                <div className="table-scroll oferta-table-scroll">
                  <table className="oferta-subtabla">
                    <thead>
                      <tr>
                        <th scope="col">Producto</th>
                        <th scope="col">Stock</th>
                        <th scope="col">Cantidad por combo</th>
                        <th scope="col">Precio de oferta</th>
                        <th scope="col" className="actions-heading">Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {productos.map(producto => (
                        <FilaProducto
                          key={producto.productoId}
                          producto={producto}
                          onGuardarPrecio={(precio, cantidad) => guardarPrecio(producto.productoId, precio, cantidad)}
                          onQuitar={() => quitar(producto.productoId)}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

            <p className="form-note">
              El precio de oferta corresponde al total de la cantidad indicada para cada componente del combo.
              Quitar un producto conserva el historial de la oferta.
            </p>

            <div className="modal-footer">
              <button className="button" onClick={onClose}>Cerrar</button>
            </div>
          </>
        )}
    </Modal>
  )
}
