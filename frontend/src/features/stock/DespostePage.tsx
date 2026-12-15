import { useAuth } from '../../shared/hooks/useAuth'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { BalanzaPanel, BotonCapturarBalanza } from '../../shared/components/BalanzaWidget'
import { Modal } from '../../shared/components/Modal'
import { Encabezado, ErrorCarga, Vacio } from '../../shared/components/OperacionesUI'
import { useApiResource } from '../../shared/hooks/useApiResource'
import { cantidadFormato, cantidadInput, errorMensaje, validarMotivo } from '../../shared/lib/operaciones'
import { fetchStock, guardarDesposte, type DesposteInput } from '../../shared/services/operaciones'
import {
  PESO_PROMEDIO_POLLO_KG,
  RENDIMIENTO_ESTANDAR_POLLO,
  calcularKilosDesdeUnidades,
  calcularRendimientoEstimado,
  esProductoPolloEntero,
  formatearKilosInput,
} from './rendimientoPollo'

type Derivado = { key: number; productoId: string; cantidad: string; etiquetaCorte?: string }

export function DespostePage() {
  const propietario = useAuth().usuario?.rol === 'PROPIETARIO'
  const stock = useApiResource(fetchStock)
  const productos = (stock.data ?? []).filter(p => p.unidadVenta === 'KILOS')
  const [origen, setOrigen] = useState('')
  const [cantidad, setCantidad] = useState('')
  const [unidadesPollo, setUnidadesPollo] = useState('')
  const [pesoPromedioUnidad, setPesoPromedioUnidad] = useState(formatearKilosInput(PESO_PROMEDIO_POLLO_KG))
  const [autocompletar, setAutocompletar] = useState(true)
  const [merma, setMerma] = useState('0')
  const [motivo, setMotivo] = useState('')
  const [derivados, setDerivados] = useState<Derivado[]>([{ key: 1, productoId: '', cantidad: '' }])
  const [pending, setPending] = useState<DesposteInput | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [operacion, setOperacion] = useState('')

  const totalDerivados = derivados.reduce((sum, d) => sum + (Number(d.cantidad.replace(',', '.')) || 0), 0)
  const mermaNumero = Number(merma.replace(',', '.')) || 0
  const kilosOrigenNumero = Number(cantidad.replace(',', '.')) || 0
  const balance = kilosOrigenNumero - totalDerivados - mermaNumero
  const productoOrigen = productos.find(p => p.id === Number(origen))

  function aplicarRendimiento(kilosTexto: string, origenIdTexto: string, forzar = false) {
    const kilosNum = Number(kilosTexto.trim().replace(',', '.'))
    const origenIdNum = origenIdTexto ? Number(origenIdTexto) : undefined
    const candidatos = productos.filter(p => p.id !== origenIdNum)
    if (!Number.isFinite(kilosNum) || kilosNum <= 0 || candidatos.length === 0) return
    if (!forzar && (!autocompletar || candidatos.length < 2)) return

    const estimado = calcularRendimientoEstimado(kilosNum, productos, origenIdNum)
    if (estimado.derivados.length > 0) {
      setDerivados(
        estimado.derivados.map((d, idx) => ({
          key: idx + 1,
          productoId: d.productoId,
          cantidad: d.cantidadTexto,
          etiquetaCorte: d.etiquetaCorte,
        })),
      )
      setMerma(estimado.mermaTexto)
    }
  }

  function handleOrigenChange(nuevoOrigen: string) {
    setOrigen(nuevoOrigen)
    if (cantidad.trim()) {
      aplicarRendimiento(cantidad, nuevoOrigen)
    }
  }

  function handleCantidadChange(nuevaCantidad: string) {
    setCantidad(nuevaCantidad)
    aplicarRendimiento(nuevaCantidad, origen)
  }

  function handleUnidadesChange(nuevasUnidades: string, nuevoPromedio = pesoPromedioUnidad) {
    setUnidadesPollo(nuevasUnidades)
    const u = Number(nuevasUnidades.trim().replace(',', '.'))
    const prom = Number(nuevoPromedio.trim().replace(',', '.'))
    if (Number.isFinite(u) && u > 0 && Number.isFinite(prom) && prom > 0) {
      const kilosCalc = calcularKilosDesdeUnidades(u, prom)
      const kilosTexto = formatearKilosInput(kilosCalc)
      let origenEfectivo = origen
      if (!origenEfectivo) {
        const polloCatalogo = productos.find(p => esProductoPolloEntero(p.nombre))
        if (polloCatalogo) {
          origenEfectivo = String(polloCatalogo.id)
          setOrigen(origenEfectivo)
        }
      }
      setCantidad(kilosTexto)
      aplicarRendimiento(kilosTexto, origenEfectivo, true)
    }
  }

  function ajustarMermaConDiferencia() {
    if (kilosOrigenNumero <= 0) return
    const nuevaMerma = Math.max(0, Math.round((kilosOrigenNumero - totalDerivados) * 1000) / 1000)
    setMerma(String(nuevaMerma).replace('.', ','))
  }

  function preparar(event: FormEvent) {
    event.preventDefault()
    setError('')
    setOperacion('')
    try {
      if (!productoOrigen) throw new Error('Seleccioná el producto de origen.')
      const cantidadOrigen = cantidadInput(cantidad)
      const mermaValue = cantidadInput(merma || '0', 'KILOS', true)
      const salidas = derivados.map(d => {
        if (!productos.some(p => p.id === Number(d.productoId)))
          throw new Error('Seleccioná un producto para cada derivado.')
        return { productoId: Number(d.productoId), cantidad: cantidadInput(d.cantidad) }
      })
      if (
        new Set(salidas.map(d => d.productoId)).size !== salidas.length ||
        salidas.some(d => d.productoId === productoOrigen.id)
      )
        throw new Error('Los derivados deben ser distintos entre sí y del origen.')
      if (Math.abs(cantidadOrigen - salidas.reduce((sum, d) => sum + d.cantidad, mermaValue)) > 1e-6)
        throw new Error('Los kilos de origen deben coincidir con la suma de derivados y merma.')
      setPending({
        productoOrigenId: productoOrigen.id,
        cantidadOrigen,
        derivados: salidas,
        merma: mermaValue,
        motivo: validarMotivo(motivo),
      })
    } catch (fallo) {
      setError(errorMensaje(fallo))
    }
  }

  async function confirmar() {
    if (!pending || saving) return
    setSaving(true)
    setError('')
    try {
      const resultado = await guardarDesposte(pending)
      setOperacion(resultado.operacionId)
      setPending(null)
      stock.refetch()
      setOrigen('')
      setCantidad('')
      setUnidadesPollo('')
      setMerma('0')
      setMotivo('')
      setDerivados([{ key: 1, productoId: '', cantidad: '' }])
    } catch (fallo) {
      setError(errorMensaje(fallo))
      setPending(null)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section>
      <Encabezado
        title="Desposte y fraccionamiento"
        description="Transformá pollo entero en cortes con autocompletado de rendimiento estándar y captura directa desde balanza."
        actions={<Link className="button" to="/stock">Ver inventario</Link>}
      />
      <BalanzaPanel
        onAplicarPeso={pesoTexto => {
          setError('')
          handleCantidadChange(pesoTexto)
        }}
        etiquetaAplicar="Usar peso en origen"
      />
      <ErrorCarga error={stock.error} retry={stock.refetch} />
      {operacion && (
        <div className="notice success" role="status">
          <span>Desposte registrado y existencias actualizadas.</span>
          {propietario && <Link to={`/movimientos?operacionId=${operacion}`}>Ver movimientos de la operación</Link>}
        </div>
      )}
      {stock.loading ? (
        <p role="status">Cargando productos…</p>
      ) : productos.length < 2 ? (
        <Vacio>
          Necesitás al menos dos productos activos medidos en kilos. Registralos en el catálogo para comenzar.
        </Vacio>
      ) : (
        <div className="desposte-layout">
          <form className="catalog-panel operation-form" onSubmit={preparar}>
            <ErrorCarga error={error} />
            <fieldset className="operation-fieldset" disabled={saving}>
              <h2>1. Producto de origen</h2>
              <div className="form-grid">
                <label>
                  Producto
                  <select required value={origen} onChange={e => handleOrigenChange(e.target.value)}>
                    <option value="">Seleccionar origen</option>
                    {productos.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.nombre} · {cantidadFormato(p.stockActual)} kg
                      </option>
                    ))}
                  </select>
                </label>

                <div>
                  <label>
                    Kilos a fraccionar
                    <input
                      required
                      inputMode="decimal"
                      value={cantidad}
                      onChange={e => handleCantidadChange(e.target.value)}
                      placeholder="Ej. 10"
                    />
                  </label>
                  <div style={{ marginTop: '6px' }}>
                    <BotonCapturarBalanza
                      label="⚖️ Capturar origen"
                      ariaLabel="Capturar peso de origen desde balanza"
                      disabled={saving}
                      onError={msg => setError(msg)}
                      onCapturar={pesoTexto => {
                        setError('')
                        handleCantidadChange(pesoTexto)
                      }}
                    />
                  </div>
                </div>

                <label>
                  Unidades de pollo entero (opcional)
                  <input
                    inputMode="numeric"
                    value={unidadesPollo}
                    onChange={e => handleUnidadesChange(e.target.value)}
                    placeholder="Ej. 4 pollos"
                  />
                  <small>Calcula automáticamente los kilos totales a fraccionar.</small>
                </label>

                <label>
                  Peso promedio por unidad (kg)
                  <input
                    inputMode="decimal"
                    value={pesoPromedioUnidad}
                    onChange={e => {
                      setPesoPromedioUnidad(e.target.value)
                      if (unidadesPollo.trim()) {
                        handleUnidadesChange(unidadesPollo, e.target.value)
                      }
                    }}
                    placeholder="Ej. 2,5"
                  />
                  <small>Estándar avícola: 2,5 kg por pollo entero.</small>
                </label>
              </div>

              <div
                className="form-note"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  marginBottom: '10px',
                  border: '1px solid #e2e8f0',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      fontWeight: 600,
                      color: '#17243b',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={autocompletar}
                      onChange={e => {
                        const activo = e.target.checked
                        setAutocompletar(activo)
                        if (activo && cantidad.trim()) {
                          aplicarRendimiento(cantidad, origen, true)
                        }
                      }}
                    />
                    Autocompletar cortes y merma según rendimiento estándar
                  </label>
                  <span>
                    Proporciones estándar:{' '}
                    {RENDIMIENTO_ESTANDAR_POLLO.map(
                      c => `${c.etiqueta} ${Math.round(c.proporcion * 100)}%`,
                    ).join(' · ')}{' '}
                    · Merma 5% (valores 100% editables tras el pesaje real).
                  </span>
                </div>
                <button
                  type="button"
                  className="button"
                  disabled={!cantidad.trim() || saving}
                  onClick={() => aplicarRendimiento(cantidad, origen, true)}
                >
                  Calcular rendimiento estimado
                </button>
              </div>

              <h2 className="operation-section">2. Cortes obtenidos</h2>
              <div className="derived-list">
                {derivados.map((d, index) => (
                  <div
                    className="derived-row"
                    key={d.key}
                    style={{ gridTemplateColumns: 'minmax(0, 1fr) 150px auto 32px' }}
                  >
                    <label>
                      Derivado {index + 1}
                      <select
                        required
                        value={d.productoId}
                        onChange={e =>
                          setDerivados(current =>
                            current.map(row =>
                              row.key === d.key ? { ...row, productoId: e.target.value } : row,
                            ),
                          )
                        }
                      >
                        <option value="">Seleccionar corte</option>
                        {productos
                          .filter(
                            p =>
                              p.id !== Number(origen) &&
                              !derivados.some(row => row.key !== d.key && Number(row.productoId) === p.id),
                          )
                          .map(p => (
                            <option key={p.id} value={p.id}>
                              {p.nombre}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label>
                      Kilos del derivado {index + 1}
                      <input
                        required
                        inputMode="decimal"
                        value={d.cantidad}
                        onChange={e =>
                          setDerivados(current =>
                            current.map(row =>
                              row.key === d.key ? { ...row, cantidad: e.target.value } : row,
                            ),
                          )
                        }
                        placeholder="Ej. 4,5"
                      />
                    </label>
                    <div style={{ paddingBottom: '2px', display: 'flex', gap: '4px', alignItems: 'flex-start' }}>
                      <BotonCapturarBalanza
                        label="⚖️ Balanza"
                        ariaLabel={`Capturar peso de derivado ${index + 1} desde balanza`}
                        disabled={saving}
                        onError={msg => setError(msg)}
                        onCapturar={pesoTexto => {
                          setError('')
                          setDerivados(current =>
                            current.map(row => (row.key === d.key ? { ...row, cantidad: pesoTexto } : row)),
                          )
                        }}
                      />
                      <BotonCapturarBalanza
                        label="+ Sumar"
                        ariaLabel={`Sumar peso de balanza a derivado ${index + 1}`}
                        title="Suma el peso actual de la balanza al valor acumulado de este corte"
                        disabled={saving}
                        onError={msg => setError(msg)}
                        onCapturar={(_pesoTexto, pesoNumero) => {
                          setError('')
                          setDerivados(current =>
                            current.map(row => {
                              if (row.key !== d.key) return row
                              const actualNum = Number(row.cantidad.trim().replace(',', '.'))
                              const suma = Math.round(((Number.isFinite(actualNum) ? actualNum : 0) + pesoNumero) * 1000) / 1000
                              return { ...row, cantidad: String(suma).replace('.', ',') }
                            }),
                          )
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      className="icon-button danger-text"
                      disabled={derivados.length === 1}
                      aria-label={`Quitar derivado ${index + 1}`}
                      onClick={() => setDerivados(current => current.filter(row => row.key !== d.key))}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="button"
                disabled={derivados.length >= 100 || derivados.length >= productos.length - 1}
                onClick={() =>
                  setDerivados(current => [
                    ...current,
                    { key: Math.max(...current.map(d => d.key)) + 1, productoId: '', cantidad: '' },
                  ])
                }
              >
                + Agregar derivado
              </button>

              <h2 className="operation-section">3. Merma y justificación</h2>
              <div className="form-grid">
                <div>
                  <label>
                    Merma (kg)
                    <input inputMode="decimal" value={merma} onChange={e => setMerma(e.target.value)} />
                  </label>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
                    <BotonCapturarBalanza
                      label="⚖️ Capturar merma"
                      ariaLabel="Capturar peso de merma desde balanza"
                      disabled={saving}
                      permitirCero
                      onError={msg => setError(msg)}
                      onCapturar={pesoTexto => {
                        setError('')
                        setMerma(pesoTexto)
                      }}
                    />
                    {Math.abs(balance) > 1e-6 && kilosOrigenNumero > 0 && (
                      <button
                        type="button"
                        className="button"
                        onClick={ajustarMermaConDiferencia}
                        style={{ padding: '6px 10px', fontSize: '11px' }}
                      >
                        Ajustar merma con diferencia
                      </button>
                    )}
                  </div>
                </div>
                <label className="full-width">
                  Motivo obligatorio
                  <textarea
                    required
                    maxLength={250}
                    rows={3}
                    value={motivo}
                    onChange={e => setMotivo(e.target.value)}
                    placeholder="Ej. Desposte del lote de la mañana"
                  />
                </label>
              </div>
              <div className="modal-footer">
                <button className="button primary" disabled={saving}>
                  Revisar y registrar
                </button>
              </div>
            </fieldset>
          </form>
          <aside className="catalog-panel balance-panel">
            <h2>Balance de kilos</h2>
            <dl className="operation-details">
              <div>
                <dt>Origen</dt>
                <dd>{cantidadFormato(kilosOrigenNumero)} kg</dd>
              </div>
              <div>
                <dt>Derivados</dt>
                <dd>{cantidadFormato(totalDerivados)} kg</dd>
              </div>
              <div>
                <dt>Merma</dt>
                <dd>{cantidadFormato(mermaNumero)} kg</dd>
              </div>
              <div>
                <dt>Diferencia</dt>
                <dd className={Math.abs(balance) <= 1e-6 ? 'balance-ok' : 'danger-text'}>
                  {cantidadFormato(Math.abs(balance) <= 1e-6 ? 0 : balance)} kg
                </dd>
              </div>
            </dl>
            <p className="form-note">
              La diferencia debe ser cero. El origen, los cortes y la merma se guardan juntos; si una operación
              falla, no se modifica el stock.
            </p>
          </aside>
        </div>
      )}
      {pending && (
        <Modal title="Confirmar fraccionamiento" busy={saving} onClose={() => setPending(null)}>
          <p>
            Se descontarán <strong>{cantidadFormato(pending.cantidadOrigen)} kg</strong> de{' '}
            {productoOrigen?.nombre}, se ingresarán {pending.derivados.length} derivados y se registrarán{' '}
            {cantidadFormato(pending.merma)} kg de merma.
          </p>
          <div className="modal-footer">
            <button className="button" disabled={saving} onClick={() => setPending(null)}>
              Volver
            </button>
            <button className="button primary" disabled={saving} onClick={confirmar}>
              {saving ? 'Registrando…' : 'Confirmar desposte'}
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
