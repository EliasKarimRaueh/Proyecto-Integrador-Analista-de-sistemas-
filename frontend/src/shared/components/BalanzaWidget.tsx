import { useEffect, useState } from 'react'
import { cantidadFormato } from '../lib/operaciones'
import {
  configurarTaraBalanza,
  formatearPesoBalanza,
  leerDesdePuertoSerieWeb,
  leerPesoBalanza,
  obtenerLecturaActualBalanza,
  simularPesoBalanza,
  soportaWebSerial,
  suscribirBalanza,
  type EstadoBalanza,
} from '../services/balanza'

export type BalanzaPanelProps = {
  onAplicarPeso?: (pesoKg: string, pesoNumero: number) => void
  etiquetaAplicar?: string
  compact?: boolean
}

export function BalanzaPanel({
  onAplicarPeso,
  etiquetaAplicar = 'Aplicar peso leído',
  compact = false,
}: BalanzaPanelProps) {
  const [lectura, setLectura] = useState<EstadoBalanza>(() => obtenerLecturaActualBalanza())
  const [pesoPlatoInput, setPesoPlatoInput] = useState<string>(() =>
    formatearPesoBalanza(obtenerLecturaActualBalanza().pesoBruto),
  )
  const [cargando, setCargando] = useState(false)
  const [mensaje, setMensaje] = useState('')

  useEffect(() => {
    return suscribirBalanza(nueva => {
      setLectura(nueva)
    })
  }, [])

  async function handleLeerBalanza() {
    setCargando(true)
    setMensaje('')
    try {
      const nueva = await leerPesoBalanza()
      setPesoPlatoInput(formatearPesoBalanza(nueva.pesoBruto))
      if (onAplicarPeso) {
        onAplicarPeso(formatearPesoBalanza(nueva.peso), nueva.peso)
      }
    } finally {
      setCargando(false)
    }
  }

  async function handleTara() {
    setCargando(true)
    setMensaje('')
    try {
      await configurarTaraBalanza(0)
    } finally {
      setCargando(false)
    }
  }

  async function handleSimularPeso() {
    const valor = Number(pesoPlatoInput.trim().replace(',', '.'))
    if (!Number.isFinite(valor) || valor < 0) {
      setMensaje('Ingresá un peso válido en kg para colocar en el plato.')
      return
    }
    setCargando(true)
    setMensaje('')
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
    try {
      const nueva = await leerDesdePuertoSerieWeb()
      setPesoPlatoInput(formatearPesoBalanza(nueva.pesoBruto))
      if (onAplicarPeso) {
        onAplicarPeso(formatearPesoBalanza(nueva.peso), nueva.peso)
      }
    } catch (err) {
      setMensaje(err instanceof Error ? err.message : 'No se pudo leer el puerto serie.')
    } finally {
      setCargando(false)
    }
  }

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
              border: '2px solid #2e4d70',
              borderRadius: '8px',
              padding: '8px 16px',
              minWidth: '145px',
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
              style={{ fontSize: '22px', color: '#4ade80', letterSpacing: '0.5px' }}
            >
              {cantidadFormato(lectura.peso)} kg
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
                  background: '#243b55',
                  color: '#ffcb32',
                  border: '1px solid #385575',
                }}
              >
                {lectura.modo === 'SERIE' ? 'PUERTO SERIE' : 'SIMULADA'}
              </span>
            </div>
            <small style={{ color: '#b7c6d8', fontSize: '11px' }}>
              {lectura.puerto} · Tara: {cantidadFormato(lectura.tara)} kg
            </small>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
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
            onClick={handleTara}
            style={{ padding: '8px 10px', fontSize: '12px' }}
          >
            Tara (0,00)
          </button>

          {soportaWebSerial() && (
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
      {mensaje && (
        <p style={{ color: '#fcd34d', fontSize: '11px', margin: '8px 0 0' }} role="status">
          {mensaje}
        </p>
      )}
    </div>
  )
}

export type BotonCapturarBalanzaProps = {
  onCapturar: (pesoFormateado: string, pesoNumero: number) => void
  label?: string
  ariaLabel?: string
  title?: string
  disabled?: boolean
}

export function BotonCapturarBalanza({
  onCapturar,
  label = '⚖️ Capturar peso de balanza',
  ariaLabel,
  title = 'Capturar peso desde la balanza comercial',
  disabled = false,
}: BotonCapturarBalanzaProps) {
  const [leyendo, setLeyendo] = useState(false)

  async function capturar() {
    if (disabled || leyendo) return
    setLeyendo(true)
    try {
      const lectura = await leerPesoBalanza()
      const formateado = formatearPesoBalanza(lectura.peso)
      onCapturar(formateado, lectura.peso)
    } finally {
      setLeyendo(false)
    }
  }

  return (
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
  )
}
