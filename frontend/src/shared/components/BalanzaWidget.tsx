import { useEffect, useState } from 'react'
import { cantidadFormato } from '../lib/operaciones'
import {
  PROTOCOLOS_SYSTEL_DEFECTO,
  conectarBalanzaSerial,
  configurarTaraBalanza,
  desconectarBalanzaSerial,
  esModoSerialReal,
  formatearPesoBalanza,
  leerDesdePuertoSerieWeb,
  leerPesoBalanza,
  listarPuertosBalanza,
  obtenerEstadoBalanza,
  obtenerLecturaActualBalanza,
  ponerCeroBalanza,
  simularPesoBalanza,
  soportaWebSerial,
  suscribirBalanza,
  type DefinicionProtocoloBalanza,
  type EstadoBalanza,
  type ProtocoloBalanza,
  type PuertoSerialInfo,
} from '../services/balanza'

const INTERVALO_POLL_OK_MS = 650
const INTERVALO_POLL_ERROR_MS = 2000

function etiquetaProtocolo(protocolo?: string): string {
  switch (protocolo) {
    case 'SYSTEL_CROMA_0707':
      return 'Systel Croma (07 07)'
    case 'SYSTEL_CROMA_07':
      return 'Systel Croma (07)'
    case 'SYSTEL_PASSER':
      return 'Systel Passer (BA/Z)'
    case 'ASCII_CONTINUO':
      return 'ASCII Continuo'
    default:
      return protocolo || 'Systel Croma (07 07)'
  }
}

function esProtocoloValido(valor?: string): valor is ProtocoloBalanza {
  return (
    valor === 'SYSTEL_CROMA_0707' ||
    valor === 'SYSTEL_CROMA_07' ||
    valor === 'SYSTEL_PASSER' ||
    valor === 'ASCII_CONTINUO'
  )
}

function validarLecturaParaCaptura(lectura: EstadoBalanza, permitirCero: boolean): string | null {
  if (lectura.modo !== 'SERIE_SYSTEL') return null
  if (!lectura.conectada) {
    return 'La balanza Systel está desconectada. Verificá el puerto COM.'
  }
  if (lectura.negativo) {
    return 'La balanza indica peso negativo. Revisá el plato o presioná Tarar / Cero.'
  }
  if (!lectura.estable) {
    return 'La balanza indica peso INESTABLE. Esperá a que marque ESTABLE para capturar.'
  }
  if (!permitirCero && lectura.peso <= 0) {
    return 'La balanza marca 0 kg. Colocá el producto en el plato antes de capturar.'
  }
  return null
}

export type BalanzaPanelProps = {
  onAplicarPeso?: (pesoKg: string, pesoNumero: number) => void
  etiquetaAplicar?: string
  compact?: boolean
  permitirCero?: boolean
  mostrarConexionUsbCom?: boolean
}

export function BalanzaPanel({
  onAplicarPeso,
  etiquetaAplicar = 'Aplicar peso leído',
  compact = false,
  permitirCero = false,
  mostrarConexionUsbCom = true,
}: BalanzaPanelProps) {
  const [lectura, setLectura] = useState<EstadoBalanza>(() => obtenerLecturaActualBalanza())
  const [pesoPlatoInput, setPesoPlatoInput] = useState<string>(() =>
    formatearPesoBalanza(obtenerLecturaActualBalanza().pesoBruto),
  )
  const [cargando, setCargando] = useState(false)
  const [mensaje, setMensaje] = useState('')
  const [esError, setEsError] = useState(false)
  const [mostrarConfig, setMostrarConfig] = useState(false)
  const [enVivo, setEnVivo] = useState(true)

  const [puertos, setPuertos] = useState<PuertoSerialInfo[]>([])
  const [protocolos, setProtocolos] = useState<readonly DefinicionProtocoloBalanza[]>(PROTOCOLOS_SYSTEL_DEFECTO)
  const [puertoSeleccionado, setPuertoSeleccionado] = useState<string>('COM11')
  const [protocoloSeleccionado, setProtocoloSeleccionado] = useState<ProtocoloBalanza>('SYSTEL_CROMA_0707')
  const [cargandoPuertos, setCargandoPuertos] = useState(false)

  const conectadoCom = lectura.modo === 'SERIE_SYSTEL' && lectura.conectada

  useEffect(() => {
    const unsubscribe = suscribirBalanza(nueva => {
      setLectura(nueva)
    })
    void obtenerEstadoBalanza().then(estado => {
      if (estado.modo === 'SERIE_SYSTEL' && estado.puerto) {
        setPuertoSeleccionado(estado.puerto)
        if (esProtocoloValido(estado.protocolo)) {
          setProtocoloSeleccionado(estado.protocolo)
        }
      }
    })
    return unsubscribe
  }, [])

  // Polling en vivo cuando hay un puerto COM Systel conectado
  useEffect(() => {
    if (!conectadoCom || !enVivo) return
    let activo = true
    let timer: ReturnType<typeof setTimeout> | null = null

    const consultar = async () => {
      if (!activo) return
      let proximoMs = INTERVALO_POLL_OK_MS
      try {
        await leerPesoBalanza({ propagarErrorEnSerie: true })
        if (activo) {
          setMensaje('')
          setEsError(false)
        }
      } catch (err) {
        proximoMs = INTERVALO_POLL_ERROR_MS
        if (activo) {
          setMensaje(err instanceof Error ? err.message : 'Sin respuesta de la balanza Systel.')
          setEsError(true)
        }
      } finally {
        if (activo) {
          timer = setTimeout(() => {
            void consultar()
          }, proximoMs)
        }
      }
    }

    timer = setTimeout(() => {
      void consultar()
    }, INTERVALO_POLL_OK_MS)

    return () => {
      activo = false
      if (timer) clearTimeout(timer)
    }
  }, [conectadoCom, enVivo])

  async function cargarPuertos(silencioso = false) {
    setCargandoPuertos(true)
    if (!silencioso) {
      setMensaje('')
      setEsError(false)
    }
    try {
      const info = await listarPuertosBalanza()
      setPuertos(info.puertos)
      if (info.protocolos.length > 0) setProtocolos(info.protocolos)

      if (info.conexionActual.conectada && info.conexionActual.puerto) {
        setPuertoSeleccionado(info.conexionActual.puerto)
      } else if (info.puertos.length > 0) {
        const yaExiste = info.puertos.some(p => p.path === puertoSeleccionado)
        if (!yaExiste) {
          const virtuales = info.puertos.filter(p => p.esVirtual)
          // Si existen puertos virtuales (ej. COM10 y COM11), sugiere el segundo (COM11) como cliente
          const sugerido =
            virtuales.length >= 2
              ? virtuales[1]!.path
              : virtuales[0]?.path ?? info.puertos[0]!.path
          setPuertoSeleccionado(sugerido)
        }
      }
      if (esProtocoloValido(info.conexionActual.protocolo)) {
        setProtocoloSeleccionado(info.conexionActual.protocolo)
      }
    } catch (err) {
      if (!silencioso) {
        setMensaje(err instanceof Error ? err.message : 'No se pudieron listar los puertos COM.')
        setEsError(true)
      }
    } finally {
      setCargandoPuertos(false)
    }
  }

  function toggleConfig() {
    const abrir = !mostrarConfig
    setMostrarConfig(abrir)
    if (abrir) {
      void cargarPuertos(false)
    }
  }

  async function handleConectarSerial() {
    const puerto = puertoSeleccionado.trim()
    if (!puerto) {
      setMensaje('Indicá el puerto COM de la balanza (por ejemplo COM11).')
      setEsError(true)
      return
    }
    setCargando(true)
    setMensaje('')
    setEsError(false)
    try {
      const nueva = await conectarBalanzaSerial({
        puerto,
        protocolo: protocoloSeleccionado,
      })
      setEnVivo(true)
      if (nueva.advertencia) {
        setMensaje(nueva.advertencia)
        setEsError(false)
      } else {
        setMensaje(`Conectada en ${nueva.puerto} (${etiquetaProtocolo(nueva.protocolo)}).`)
        setEsError(false)
        setMostrarConfig(false)
      }
    } catch (err) {
      setMensaje(err instanceof Error ? err.message : 'No se pudo abrir el puerto COM.')
      setEsError(true)
    } finally {
      setCargando(false)
    }
  }

  async function handleDesconectarSerial() {
    setCargando(true)
    setMensaje('')
    setEsError(false)
    try {
      await desconectarBalanzaSerial()
      setMensaje('Puerto COM desconectado. Balanza en modo simulador.')
    } catch (err) {
      setMensaje(err instanceof Error ? err.message : 'No se pudo desconectar el puerto COM.')
      setEsError(true)
    } finally {
      setCargando(false)
    }
  }

  async function handleLeerBalanza() {
    setCargando(true)
    setMensaje('')
    setEsError(false)
    try {
      const nueva = await leerPesoBalanza({ propagarErrorEnSerie: true })
      setPesoPlatoInput(formatearPesoBalanza(nueva.pesoBruto))
      if (onAplicarPeso) {
        const aviso = validarLecturaParaCaptura(nueva, permitirCero)
        if (aviso) {
          setMensaje(aviso)
          setEsError(true)
          return
        }
        onAplicarPeso(formatearPesoBalanza(nueva.peso), nueva.peso)
      }
    } catch (err) {
      setMensaje(err instanceof Error ? err.message : 'No se pudo leer el peso de la balanza.')
      setEsError(true)
    } finally {
      setCargando(false)
    }
  }

  async function handleTararPlato() {
    setCargando(true)
    setMensaje('')
    setEsError(false)
    try {
      await configurarTaraBalanza()
    } catch (err) {
      setMensaje(err instanceof Error ? err.message : 'No se pudo aplicar la tara.')
      setEsError(true)
    } finally {
      setCargando(false)
    }
  }

  async function handleQuitarTara() {
    setCargando(true)
    setMensaje('')
    setEsError(false)
    try {
      await configurarTaraBalanza(0)
    } catch (err) {
      setMensaje(err instanceof Error ? err.message : 'No se pudo limpiar la tara.')
      setEsError(true)
    } finally {
      setCargando(false)
    }
  }

  async function handleCeroRemoto() {
    setCargando(true)
    setMensaje('')
    setEsError(false)
    try {
      await ponerCeroBalanza()
      setMensaje('Comando de cero enviado a la balanza.')
    } catch (err) {
      setMensaje(err instanceof Error ? err.message : 'No se pudo ejecutar cero remoto.')
      setEsError(true)
    } finally {
      setCargando(false)
    }
  }

  async function handleSimularPeso() {
    const valor = Number(pesoPlatoInput.trim().replace(',', '.'))
    if (!Number.isFinite(valor) || valor < 0) {
      setMensaje('Ingresá un peso válido en kg para colocar en el plato.')
      setEsError(true)
      return
    }
    setCargando(true)
    setMensaje('')
    setEsError(false)
    try {
      const nueva = await simularPesoBalanza({ pesoBruto: valor, estable: true })
      setPesoPlatoInput(formatearPesoBalanza(nueva.pesoBruto))
    } finally {
      setCargando(false)
    }
  }

  async function handleWebSerial() {
    setCargando(true)
    setMensaje('')
    setEsError(false)
    try {
      const nueva = await leerDesdePuertoSerieWeb(protocoloSeleccionado)
      setPesoPlatoInput(formatearPesoBalanza(nueva.pesoBruto))
      if (onAplicarPeso) {
        onAplicarPeso(formatearPesoBalanza(nueva.peso), nueva.peso)
      }
    } catch (err) {
      setMensaje(err instanceof Error ? err.message : 'No se pudo leer el puerto serie.')
      setEsError(true)
    } finally {
      setCargando(false)
    }
  }

  const colorVisor =
    lectura.ultimoError || lectura.negativo
      ? '#f87171'
      : lectura.estable
        ? '#4ade80'
        : '#fbbf24'

  const textoModo =
    lectura.modo === 'SERIE_SYSTEL'
      ? 'SYSTEL COM'
      : lectura.modo === 'SERIE'
        ? 'PUERTO SERIE'
        : 'SIMULADA'

  const avisoMostrar = mensaje || lectura.ultimoError || lectura.advertencia || ''

  return (
    <div
      className="catalog-panel"
      aria-label="Panel de balanza comercial"
      style={{
        padding: compact ? '12px 16px' : '16px 22px',
        marginBottom: '18px',
        background: 'linear-gradient(135deg, #112439 0%, #1b324e 100%)',
        color: '#f3f6fc',
        border: '1px solid #2b4564',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '14px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
          <div
            style={{
              background: '#091523',
              border: `2px solid ${conectadoCom ? '#22c55e' : '#2e4d70'}`,
              borderRadius: '8px',
              padding: '8px 16px',
              minWidth: '155px',
              textAlign: 'right',
              fontFamily: 'monospace',
            }}
          >
            <small
              style={{
                display: 'block',
                fontSize: '10px',
                color: '#8da0b5',
                textTransform: 'uppercase',
                letterSpacing: '0.8px',
              }}
            >
              Visor Balanza Digital
            </small>
            <strong
              data-testid="visor-balanza"
              aria-label="Peso actual en balanza"
              style={{ fontSize: '22px', color: colorVisor, letterSpacing: '0.5px' }}
            >
              {lectura.negativo
                ? `-${cantidadFormato(Math.abs(lectura.pesoBruto))} kg`
                : `${cantidadFormato(lectura.peso)} kg`}
            </strong>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
              <span className={`badge ${lectura.estable ? 'active' : 'inactive'}`}>
                <span />
                {lectura.estable ? 'ESTABLE' : 'INESTABLE'}
              </span>
              <span
                className="badge"
                style={{
                  background: esModoSerialReal(lectura.modo) ? '#14532d' : '#243b55',
                  color: esModoSerialReal(lectura.modo) ? '#86efac' : '#ffcb32',
                  border: `1px solid ${esModoSerialReal(lectura.modo) ? '#22c55e' : '#385575'}`,
                }}
              >
                {textoModo}
              </span>
              {conectadoCom && (
                <button
                  type="button"
                  onClick={() => setEnVivo(v => !v)}
                  style={{
                    background: enVivo ? '#0f3a2e' : '#1f2937',
                    color: enVivo ? '#6ee7b7' : '#cbd5e1',
                    border: `1px solid ${enVivo ? '#10b981' : '#475569'}`,
                    borderRadius: '999px',
                    padding: '2px 9px',
                    fontSize: '11px',
                    cursor: 'pointer',
                  }}
                  title="Activa o pausa la lectura automática continua desde el puerto COM"
                >
                  {enVivo ? '● En vivo' : '○ Pausado'}
                </button>
              )}
            </div>
            <small style={{ color: '#b7c6d8', fontSize: '11px' }}>
              {lectura.puerto}
              {lectura.modo === 'SERIE_SYSTEL' && lectura.baudRate
                ? ` · ${lectura.baudRate} 8N1 · ${etiquetaProtocolo(lectura.protocolo)}`
                : ''}{' '}
              · Tara: {cantidadFormato(lectura.tara)} kg
              {lectura.tramaCruda ? ` · Trama: ${lectura.tramaCruda}` : ''}
            </small>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {!conectadoCom && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                background: '#0d1d2f',
                padding: '5px 8px',
                borderRadius: '7px',
                border: '1px solid #294360',
              }}
            >
              <label
                style={{
                  fontSize: '11px',
                  color: '#b7c6d8',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <span>Plato (kg):</span>
                <input
                  aria-label="Peso a simular en plato (kg)"
                  inputMode="decimal"
                  value={pesoPlatoInput}
                  disabled={cargando}
                  onChange={e => setPesoPlatoInput(e.target.value)}
                  placeholder="Ej. 2,50"
                  style={{
                    width: '74px',
                    padding: '5px 7px',
                    borderRadius: '5px',
                    border: '1px solid #385575',
                    background: '#162a42',
                    color: '#ffffff',
                    fontSize: '12px',
                  }}
                />
              </label>
              <button
                type="button"
                className="button"
                disabled={cargando}
                onClick={handleSimularPeso}
                style={{ padding: '6px 10px', fontSize: '12px' }}
              >
                Simular peso en plato
              </button>
            </div>
          )}

          <button
            type="button"
            className="button primary"
            disabled={cargando}
            onClick={handleLeerBalanza}
            style={{ padding: '8px 12px', fontSize: '12px' }}
          >
            ⚖️ {onAplicarPeso ? etiquetaAplicar : 'Leer balanza'}
          </button>

          <button
            type="button"
            className="button"
            disabled={cargando}
            onClick={handleTararPlato}
            title="Descuenta el peso actual del plato (puesta a cero por software)"
            style={{ padding: '8px 10px', fontSize: '12px' }}
          >
            Tarar
          </button>

          {lectura.tara > 0 && (
            <button
              type="button"
              className="button"
              disabled={cargando}
              onClick={handleQuitarTara}
              style={{ padding: '8px 10px', fontSize: '12px' }}
            >
              Quitar tara (0,00)
            </button>
          )}

          {lectura.soportaCeroRemoto && (
            <button
              type="button"
              className="button"
              disabled={cargando}
              onClick={handleCeroRemoto}
              title="Envía comando Z a la balanza Systel Passer"
              style={{ padding: '8px 10px', fontSize: '12px' }}
            >
              Cero (Z)
            </button>
          )}

          <button
            type="button"
            className="button"
            disabled={cargando}
            onClick={toggleConfig}
            aria-expanded={mostrarConfig}
            style={{
              padding: '8px 10px',
              fontSize: '12px',
              background: conectadoCom ? '#153b2c' : undefined,
              borderColor: conectadoCom ? '#22c55e' : undefined,
              color: conectadoCom ? '#dcfce7' : undefined,
            }}
          >
            {conectadoCom ? `COM ${lectura.puerto} ▾` : 'Conectar Balanza ▾'}
          </button>

          {mostrarConexionUsbCom && soportaWebSerial() && !conectadoCom && (
            <button
              type="button"
              className="button"
              disabled={cargando}
              onClick={handleWebSerial}
              style={{ padding: '8px 10px', fontSize: '12px' }}
            >
              Conectar USB/COM
            </button>
          )}
        </div>
      </div>

      {mostrarConfig && (
        <div
          aria-label="Configuración de puerto COM Systel"
          style={{
            marginTop: '12px',
            padding: '12px 14px',
            background: '#0b1828',
            borderRadius: '8px',
            border: '1px solid #2b4564',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'flex-end' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '11px', color: '#cbd5e1' }}>
              <span>Puerto COM (lado cliente)</span>
              <div style={{ display: 'flex', gap: '6px' }}>
                <select
                  aria-label="Seleccionar puerto COM detectado"
                  value={puertos.some(p => p.path === puertoSeleccionado) ? puertoSeleccionado : '__manual__'}
                  disabled={cargando || cargandoPuertos}
                  onChange={e => {
                    if (e.target.value !== '__manual__') {
                      setPuertoSeleccionado(e.target.value)
                    }
                  }}
                  style={{
                    padding: '6px 8px',
                    borderRadius: '5px',
                    border: '1px solid #385575',
                    background: '#162a42',
                    color: '#ffffff',
                    fontSize: '12px',
                    minWidth: '180px',
                  }}
                >
                  {puertos.map(p => (
                    <option key={p.path} value={p.path}>
                      {p.path} — {p.friendlyName}
                      {p.esVirtual ? ' (Virtual)' : ''}
                    </option>
                  ))}
                  <option value="__manual__">Otro puerto manual…</option>
                </select>
                <input
                  aria-label="Puerto COM manual"
                  value={puertoSeleccionado}
                  disabled={cargando}
                  onChange={e => setPuertoSeleccionado(e.target.value)}
                  placeholder="COM11"
                  style={{
                    width: '86px',
                    padding: '6px 8px',
                    borderRadius: '5px',
                    border: '1px solid #385575',
                    background: '#162a42',
                    color: '#ffffff',
                    fontSize: '12px',
                  }}
                />
                <button
                  type="button"
                  className="button"
                  disabled={cargandoPuertos || cargando}
                  onClick={() => void cargarPuertos(false)}
                  style={{ padding: '6px 10px', fontSize: '12px' }}
                >
                  {cargandoPuertos ? 'Buscando…' : '↻ Puertos'}
                </button>
              </div>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '11px', color: '#cbd5e1' }}>
              <span>Protocolo Systel</span>
              <select
                aria-label="Protocolo de balanza Systel"
                value={protocoloSeleccionado}
                disabled={cargando}
                onChange={e => setProtocoloSeleccionado(e.target.value as ProtocoloBalanza)}
                style={{
                  padding: '6px 8px',
                  borderRadius: '5px',
                  border: '1px solid #385575',
                  background: '#162a42',
                  color: '#ffffff',
                  fontSize: '12px',
                  minWidth: '280px',
                }}
              >
                {protocolos.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </label>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className="button primary"
                disabled={cargando}
                onClick={handleConectarSerial}
                style={{ padding: '7px 14px', fontSize: '12px' }}
              >
                {conectadoCom ? 'Reconectar COM' : 'Conectar Systel'}
              </button>
              {conectadoCom && (
                <button
                  type="button"
                  className="button"
                  disabled={cargando}
                  onClick={handleDesconectarSerial}
                  style={{ padding: '7px 12px', fontSize: '12px' }}
                >
                  Desconectar
                </button>
              )}
            </div>
          </div>

          <small style={{ color: '#94a3b8', fontSize: '11px', lineHeight: 1.4 }}>
            Para probar con <strong>SystelScaleEmulator</strong> + <strong>com0com</strong> (ej. par{' '}
            <code>COM10 &lt;-&gt; COM11</code>): abrí el emulador en <code>COM10</code> con{' '}
            <em>Protocolo 1 - Clipse/Croma/Bumer (07 07)</em>, presioná <strong>Iniciar</strong> y conectá
            AvixSoft en <code>COM11</code>.
          </small>
        </div>
      )}

      {avisoMostrar && (
        <p
          style={{
            color: esError || lectura.ultimoError ? '#fca5a5' : '#fcd34d',
            fontSize: '11px',
            margin: '8px 0 0',
          }}
          role="status"
        >
          {avisoMostrar}
        </p>
      )}
    </div>
  )
}

export type BotonCapturarBalanzaProps = {
  onCapturar: (pesoFormateado: string, pesoNumero: number) => void
  onError?: (mensaje: string) => void
  label?: string
  ariaLabel?: string
  title?: string
  disabled?: boolean
  permitirCero?: boolean
}

export function BotonCapturarBalanza({
  onCapturar,
  onError,
  label = '⚖️ Capturar peso de balanza',
  ariaLabel,
  title = 'Capturar peso desde la balanza comercial',
  disabled = false,
  permitirCero = false,
}: BotonCapturarBalanzaProps) {
  const [leyendo, setLeyendo] = useState(false)
  const [errorLocal, setErrorLocal] = useState('')

  async function capturar() {
    if (disabled || leyendo) return
    setLeyendo(true)
    setErrorLocal('')
    try {
      const lectura = await leerPesoBalanza({ propagarErrorEnSerie: true })
      const aviso = validarLecturaParaCaptura(lectura, permitirCero)
      if (aviso) {
        if (onError) onError(aviso)
        else setErrorLocal(aviso)
        return
      }
      const formateado = formatearPesoBalanza(lectura.peso)
      onCapturar(formateado, lectura.peso)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo leer la balanza.'
      if (onError) onError(msg)
      else setErrorLocal(msg)
    } finally {
      setLeyendo(false)
    }
  }

  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', gap: '3px' }}>
      <button
        type="button"
        className="button"
        aria-label={ariaLabel}
        title={title}
        disabled={disabled || leyendo}
        onClick={capturar}
        style={{
          padding: '6px 10px',
          fontSize: '11px',
          background: '#fff9e6',
          borderColor: '#f2bd22',
          color: '#6e4e00',
          fontWeight: 650,
        }}
      >
        {leyendo ? 'Leyendo…' : label}
      </button>
      {errorLocal && (
        <small role="alert" style={{ color: '#b91c1c', fontSize: '11px' }}>
          {errorLocal}
        </small>
      )}
    </span>
  )
}
