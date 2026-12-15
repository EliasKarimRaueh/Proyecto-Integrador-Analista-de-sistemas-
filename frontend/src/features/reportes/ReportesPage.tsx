import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Encabezado, ErrorCarga, Vacio } from '../../shared/components/OperacionesUI'
import { Icon } from '../../shared/components/Icon'
import { useApiResource } from '../../shared/hooks/useApiResource'
import { formatearFecha, formatearMonto } from '../../shared/lib/money'
import { cantidadFormato, unidadCorta } from '../../shared/lib/operaciones'
import { fetchProveedores } from '../../shared/services/proveedores'
import {
  fetchReporteCompras,
  fetchReporteInventario,
  fetchReporteVentasMermas,
  normalizarEvolucionCostos,
  type AlertaOperativaReporte,
  type CoberturaProductoReporte,
  type ComparacionReporte,
  type PeriodoReporte,
  type RegistroEvolucionCosto,
  type SeveridadAlerta,
} from '../../shared/services/reportes'
import '../../shared/styles/reportes.css'

type TabReporte = 'inventario' | 'compras' | 'ventas-mermas'

const PERIODOS: Array<{ value: PeriodoReporte; label: string }> = [
  { value: 'DIA', label: 'Día' },
  { value: 'SEMANA', label: 'Semana' },
  { value: 'MES', label: 'Mes' },
  { value: 'TRIMESTRE', label: 'Trimestre' },
  { value: 'ANIO', label: 'Año' },
]

function formatearPorcentaje(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '—'
  const signo = valor > 0 ? '+' : ''
  return `${signo}${valor.toFixed(1).replace('.', ',')}%`
}

function VariacionBadge({
  valor,
  invertirColores = false,
}: {
  valor: number | null | undefined
  invertirColores?: boolean
}) {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) {
    return <span className="variacion-badge neutra">Sin variación</span>
  }
  if (valor === 0) {
    return <span className="variacion-badge neutra">0,0%</span>
  }
  const esPositivo = valor > 0
  const clase = invertirColores
    ? esPositivo ? 'negativa' : 'positiva'
    : esPositivo ? 'positiva' : 'negativa'
  return <span className={`variacion-badge ${clase}`}>{formatearPorcentaje(valor)}</span>
}

function etiquetaSeveridad(severidad: SeveridadAlerta): string {
  switch (severidad) {
    case 'CRITICA': return 'Crítica'
    case 'ALTA': return 'Alta'
    case 'MEDIA': return 'Media'
    case 'BAJA': return 'Baja'
    default: return severidad
  }
}

function rutaAccionAlerta(alerta: AlertaOperativaReporte): { to: string; label: string } {
  const cat = (alerta.categoria || '').toUpperCase()
  if (cat === 'PROVEEDOR') return { to: '/proveedores', label: 'Ver proveedores' }
  if (cat === 'RECEPCION') return { to: '/recepciones', label: 'Ver recepciones' }
  if (cat === 'COBERTURA') return { to: '/reposicion', label: 'Planificar reposición' }
  return { to: '/stock', label: 'Ir a inventario' }
}

function etiquetaRiesgo(riesgo: string | boolean | null | undefined): { clase: string; texto: string } {
  if (typeof riesgo === 'boolean') {
    return riesgo ? { clase: 'alto', texto: 'ALTO' } : { clase: 'bajo', texto: 'BAJO' }
  }
  const r = String(riesgo || 'SIN_CONSUMO').toUpperCase()
  if (r === 'CRITICO' || r === 'CRÍTICO') return { clase: 'critico', texto: 'CRÍTICO' }
  if (r === 'ALTO') return { clase: 'alto', texto: 'ALTO' }
  if (r === 'MEDIO') return { clase: 'medio', texto: 'MEDIO' }
  if (r === 'BAJO') return { clase: 'bajo', texto: 'BAJO' }
  return { clase: 'sin_consumo', texto: 'SIN CONSUMO' }
}

// ============================================================
// Gráficos SVG Interactivos
// ============================================================

function CurvaEvolucionCostosSvg({ registros }: { registros: RegistroEvolucionCosto[] }) {
  if (!registros.length) {
    return <Vacio>No hay compras registradas para trazar la curva de costos de este producto.</Vacio>
  }

  const ordenados = [...registros].sort((a, b) => a.fecha.localeCompare(b.fecha))
  const width = 620
  const height = 210
  const padX = 52
  const padY = 26
  const innerW = width - padX * 2
  const innerH = height - padY * 2

  const costos = ordenados.map(r => Number(r.costoUnitario) || 0)
  const minCosto = Math.min(...costos)
  const maxCosto = Math.max(...costos)
  const rango = maxCosto - minCosto || Math.max(maxCosto * 0.2, 1)

  const puntos = ordenados.map((reg, idx) => {
    const x = ordenados.length === 1
      ? padX + innerW / 2
      : padX + (idx / (ordenados.length - 1)) * innerW
    const y = padY + innerH - ((Number(reg.costoUnitario) - minCosto) / rango) * innerH
    return { x, y, reg }
  })

  const polylinePoints = puntos.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  const areaPoints = `${puntos[0].x.toFixed(1)},${(padY + innerH).toFixed(1)} ${polylinePoints} ${puntos[puntos.length - 1].x.toFixed(1)},${(padY + innerH).toFixed(1)}`

  return (
    <div className="svg-chart-wrapper">
      <svg
        className="svg-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Curva de evolución de costos unitarios"
      >
        <defs>
          <linearGradient id="gradCosto" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffcb32" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#ffcb32" stopOpacity="0.03" />
          </linearGradient>
        </defs>
        <line x1={padX} y1={padY} x2={width - padX} y2={padY} stroke="#eef1f6" strokeDasharray="4 4" />
        <line x1={padX} y1={padY + innerH / 2} x2={width - padX} y2={padY + innerH / 2} stroke="#eef1f6" strokeDasharray="4 4" />
        <line x1={padX} y1={padY + innerH} x2={width - padX} y2={padY + innerH} stroke="#dce2ec" />

        <text x={padX - 6} y={padY + 4} textAnchor="end" fontSize="10" fill="#68768b">
          ${Math.round(maxCosto).toLocaleString('es-AR')}
        </text>
        <text x={padX - 6} y={padY + innerH} textAnchor="end" fontSize="10" fill="#68768b">
          ${Math.round(minCosto).toLocaleString('es-AR')}
        </text>

        {puntos.length > 1 && <polygon points={areaPoints} fill="url(#gradCosto)" />}
        {puntos.length > 1 && (
          <polyline
            fill="none"
            stroke="#d99b00"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polylinePoints}
          />
        )}

        {puntos.map((p, idx) => (
          <g key={`${p.reg.fecha}-${idx}`}>
            <circle cx={p.x} cy={p.y} r="4.5" fill="#17243b" stroke="#ffcb32" strokeWidth="2" />
            <title>
              {`${formatearFecha(p.reg.fecha)}: ${formatearMonto(p.reg.costoUnitario)}${
                p.reg.variacionPorcentual !== null ? ` (${formatearPorcentaje(p.reg.variacionPorcentual)})` : ''
              }`}
            </title>
            {(idx === 0 || idx === puntos.length - 1 || puntos.length <= 6) && (
              <text x={p.x} y={height - 6} textAnchor="middle" fontSize="10" fill="#526179">
                {formatearFecha(p.reg.fecha).slice(0, 5)}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  )
}

function GraficoFacturacionDiariaSvg({
  datos,
}: {
  datos: Array<{ fecha: string; facturacion: number; cantidadVentas: number }>
}) {
  if (!datos.length) {
    return <Vacio>No se registraron ventas en el período seleccionado.</Vacio>
  }

  const width = 640
  const height = 215
  const padX = 54
  const padY = 24
  const innerW = width - padX * 2
  const innerH = height - padY * 2

  const maxFact = Math.max(...datos.map(d => Number(d.facturacion) || 0), 1)
  const barStep = innerW / datos.length
  const barWidth = Math.max(8, Math.min(34, barStep * 0.64))

  return (
    <div className="svg-chart-wrapper">
      <svg
        className="svg-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Gráfico de evolución de facturación diaria"
      >
        <line x1={padX} y1={padY} x2={width - padX} y2={padY} stroke="#eef1f6" strokeDasharray="4 4" />
        <line x1={padX} y1={padY + innerH / 2} x2={width - padX} y2={padY + innerH / 2} stroke="#eef1f6" strokeDasharray="4 4" />
        <line x1={padX} y1={padY + innerH} x2={width - padX} y2={padY + innerH} stroke="#dce2ec" />

        <text x={padX - 6} y={padY + 4} textAnchor="end" fontSize="10" fill="#68768b">
          ${Math.round(maxFact).toLocaleString('es-AR')}
        </text>
        <text x={padX - 6} y={padY + innerH} textAnchor="end" fontSize="10" fill="#68768b">
          $0
        </text>

        {datos.map((d, idx) => {
          const val = Number(d.facturacion) || 0
          const h = Math.max(3, (val / maxFact) * innerH)
          const x = padX + idx * barStep + (barStep - barWidth) / 2
          const y = padY + innerH - h
          const mostrarFecha = idx === 0 || idx === datos.length - 1 || datos.length <= 8 || idx % Math.ceil(datos.length / 6) === 0
          return (
            <g key={d.fecha}>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={h}
                rx="4"
                fill="#2563eb"
                opacity="0.88"
              />
              <title>{`${formatearFecha(d.fecha)}: ${formatearMonto(d.facturacion)} (${d.cantidadVentas} ventas)`}</title>
              {mostrarFecha && (
                <text x={x + barWidth / 2} y={height - 6} textAnchor="middle" fontSize="10" fill="#526179">
                  {formatearFecha(d.fecha).slice(0, 5)}
                </text>
              )}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

// ============================================================
// Página Principal de Reportes y BI
// ============================================================

export function ReportesPage() {
  const [tab, setTab] = useState<TabReporte>('inventario')

  // Filtros compartidos de período
  const [periodo, setPeriodo] = useState<PeriodoReporte>('MES')
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')

  // Filtros Tab 1: Alertas de Inventario
  const [filtroSeveridad, setFiltroSeveridad] = useState<'TODAS' | SeveridadAlerta>('TODAS')
  const [filtroCategoriaAlerta, setFiltroCategoriaAlerta] = useState<string>('TODAS')

  // Filtros Tab 2: Compras y Evolución de Costos
  const [proveedorId, setProveedorId] = useState<string>('')
  const [productoCostoId, setProductoCostoId] = useState<string>('')

  // Filtros Tab 3: Ventas y Mermas
  const [compararCon, setCompararCon] = useState<ComparacionReporte>('PERIODO_ANTERIOR')

  const inventarioResource = useApiResource(
    () => fetchReporteInventario({ periodo, desde: desde || undefined, hasta: hasta || undefined }),
    `inv-${periodo}-${desde}-${hasta}`,
  )

  const comprasResource = useApiResource(
    () => tab === 'compras'
      ? fetchReporteCompras({
          periodo,
          desde: desde || undefined,
          hasta: hasta || undefined,
          proveedorId: proveedorId ? Number(proveedorId) : undefined,
        })
      : Promise.resolve(null),
    `comp-${tab === 'compras'}-${periodo}-${desde}-${hasta}-${proveedorId}`,
  )

  const ventasMermasResource = useApiResource(
    () => tab === 'ventas-mermas'
      ? fetchReporteVentasMermas({
          periodo,
          desde: desde || undefined,
          hasta: hasta || undefined,
          compararCon: compararCon || undefined,
        })
      : Promise.resolve(null),
    `vm-${tab === 'ventas-mermas'}-${periodo}-${desde}-${hasta}-${compararCon}`,
  )

  const proveedoresResource = useApiResource(
    () => tab === 'compras' ? fetchProveedores().catch(() => []) : Promise.resolve([]),
    `prov-${tab === 'compras'}`,
  )

  // Datos Tab 1 (US 45)
  const invData = inventarioResource.data
  const sinMovimiento = invData?.productosSinMovimiento ?? []
  const listaCobertura: CoberturaProductoReporte[] = useMemo(() => {
    if (!invData?.cobertura) return []
    return Array.isArray(invData.cobertura) ? invData.cobertura : (invData.cobertura.datos ?? [])
  }, [invData])

  const alertasFiltradas = useMemo(() => {
    const todas = invData?.alertas?.alertas ?? []
    return todas.filter(a => {
      if (filtroSeveridad !== 'TODAS' && a.severidad !== filtroSeveridad) return false
      if (filtroCategoriaAlerta !== 'TODAS' && a.categoria.toUpperCase() !== filtroCategoriaAlerta) return false
      return true
    })
  }, [invData, filtroSeveridad, filtroCategoriaAlerta])

  // Datos Tab 2 (US 46)
  const compData = comprasResource.data
  const entregas = compData?.recepciones.entregasPorProveedor ?? []
  const evolucionCostosNormalizada = useMemo(
    () => normalizarEvolucionCostos(compData?.evolucionCostos),
    [compData],
  )

  const productoCostoSeleccionado = useMemo(() => {
    if (!evolucionCostosNormalizada.length) return null
    if (productoCostoId) {
      const encontrado = evolucionCostosNormalizada.find(p => String(p.productoId) === productoCostoId)
      if (encontrado) return encontrado
    }
    return evolucionCostosNormalizada[0]
  }, [evolucionCostosNormalizada, productoCostoId])

  // Datos Tab 3 (US 47)
  const vmData = ventasMermasResource.data
  const rentabilidadResumen = vmData?.rentabilidadResumen ?? vmData?.rentabilidad?.resumen
  const rentabilidadPorProducto = vmData?.rentabilidadPorProducto ?? vmData?.rentabilidad?.porProducto ?? []
  const mejorDia = vmData?.ventas?.mejorYPeorDia?.mejorDia ?? vmData?.ventas?.mejorDia ?? null
  const peorDia = vmData?.ventas?.mejorYPeorDia?.peorDia ?? vmData?.ventas?.peorDia ?? null

  const totalAlertasCriticas = invData?.alertas?.resumen?.criticas ?? 0
  const totalAlertas = invData?.alertas?.resumen?.total ?? 0

  function recargarTabActual() {
    if (tab === 'inventario') inventarioResource.refetch()
    else if (tab === 'compras') comprasResource.refetch()
    else ventasMermasResource.refetch()
  }

  return (
    <section className="reportes-page">
      <Encabezado
        title="Reportes e inteligencia de negocio"
        description="Análisis gerencial de estado de inventario, alertas operativas, compras, evolución de costos, ventas y mermas."
        actions={
          <button className="button" onClick={recargarTabActual}>
            <Icon name="refresh" size={16} /> Actualizar datos
          </button>
        }
      />

      {/* Navegación por Pestañas (US 45, US 46, US 47) */}
      <div className="reportes-tabs" role="tablist" aria-label="Secciones de reportes gerenciales">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'inventario'}
          className={`reportes-tab-btn ${tab === 'inventario' ? 'active' : ''}`}
          onClick={() => setTab('inventario')}
        >
          <Icon name="archive" size={18} />
          <span>Estado de Inventario y Alertas</span>
          {totalAlertas > 0 && (
            <span className={`reportes-tab-badge ${totalAlertasCriticas > 0 ? 'critical' : ''}`}>
              {totalAlertas}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'compras'}
          className={`reportes-tab-btn ${tab === 'compras' ? 'active' : ''}`}
          onClick={() => setTab('compras')}
        >
          <Icon name="cart" size={18} />
          <span>Compras y Evolución de Costos</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'ventas-mermas'}
          className={`reportes-tab-btn ${tab === 'ventas-mermas' ? 'active' : ''}`}
          onClick={() => setTab('ventas-mermas')}
        >
          <Icon name="chart" size={18} />
          <span>Estadísticas de Ventas y Mermas</span>
        </button>
      </div>

      {/* Barra de Filtros Interactiva */}
      <div className="reportes-filters-bar" aria-label="Filtros de reporte">
        <label className="reportes-filter-field">
          <span>Período de análisis</span>
          <select
            aria-label="Período de análisis"
            value={periodo}
            onChange={e => setPeriodo(e.target.value as PeriodoReporte)}
          >
            {PERIODOS.map(p => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
        </label>

        <label className="reportes-filter-field">
          <span>Fecha desde</span>
          <input
            type="date"
            aria-label="Fecha desde"
            value={desde}
            onChange={e => setDesde(e.target.value)}
          />
        </label>

        <label className="reportes-filter-field">
          <span>Fecha hasta</span>
          <input
            type="date"
            aria-label="Fecha hasta"
            value={hasta}
            onChange={e => setHasta(e.target.value)}
          />
        </label>

        {tab === 'compras' && (
          <>
            <label className="reportes-filter-field">
              <span>Filtrar por proveedor</span>
              <select
                aria-label="Filtrar por proveedor"
                value={proveedorId}
                onChange={e => {
                  setProveedorId(e.target.value)
                  setProductoCostoId('')
                }}
              >
                <option value="">Todos los proveedores</option>
                {(proveedoresResource.data ?? []).map(p => (
                  <option key={p.id} value={String(p.id)}>{p.nombre}</option>
                ))}
              </select>
            </label>

            <label className="reportes-filter-field">
              <span>Producto en curva de costos</span>
              <select
                aria-label="Producto en curva de costos"
                value={productoCostoSeleccionado ? String(productoCostoSeleccionado.productoId) : productoCostoId}
                onChange={e => setProductoCostoId(e.target.value)}
              >
                {evolucionCostosNormalizada.length === 0 && (
                  <option value="">Sin productos con historial</option>
                )}
                {evolucionCostosNormalizada.map(p => (
                  <option key={p.productoId} value={String(p.productoId)}>
                    {p.productoNombre} ({p.unidadCompra})
                  </option>
                ))}
              </select>
            </label>
          </>
        )}

        {tab === 'ventas-mermas' && (
          <label className="reportes-filter-field">
            <span>Comparar con</span>
            <select
              aria-label="Comparar con"
              value={compararCon}
              onChange={e => setCompararCon(e.target.value as ComparacionReporte)}
            >
              <option value="">Sin comparación</option>
              <option value="PERIODO_ANTERIOR">Período anterior</option>
              <option value="ANIO_ANTERIOR">Año anterior</option>
            </select>
          </label>
        )}

        {(desde || hasta) && (
          <button
            type="button"
            className="button"
            onClick={() => {
              setDesde('')
              setHasta('')
            }}
          >
            Limpiar fechas
          </button>
        )}
      </div>

      {/* ============================================================
          TAB 1: ESTADO DE INVENTARIO Y ALERTAS (US 45)
          ============================================================ */}
      {tab === 'inventario' && (
        <>
          <ErrorCarga error={inventarioResource.error} retry={inventarioResource.refetch} />
          {inventarioResource.loading && !invData ? (
            <p role="status" className="operation-loading">Calculando estado de inventario y alertas operativas…</p>
          ) : invData ? (
            <>
              {/* Tarjetas de KPIs de Inventario */}
              <div className="reportes-kpis">
                <div className="reportes-kpi-card">
                  <div className="reportes-kpi-header">
                    <span className="reportes-kpi-label">Valorización Total del Inventario</span>
                    <Icon name="archive" size={18} />
                  </div>
                  <strong className="reportes-kpi-value">
                    {formatearMonto(invData.valorizacion.valorTotalInventario)}
                  </strong>
                  <div className="reportes-kpi-sub">
                    <span>{invData.valorizacion.cantidadProductosConStock} productos con existencias valorizadas</span>
                  </div>
                </div>

                <div className="reportes-kpi-card">
                  <div className="reportes-kpi-header">
                    <span className="reportes-kpi-label">Productos Activos y Con Stock</span>
                    <Icon name="box" size={18} />
                  </div>
                  <strong className="reportes-kpi-value">
                    {invData.resumenStock.stockNormal} / {invData.resumenStock.totalProductos}
                  </strong>
                  <div className="reportes-kpi-sub">
                    <span>En nivel normal sobre el total del catálogo activo</span>
                  </div>
                </div>

                <div className="reportes-kpi-card">
                  <div className="reportes-kpi-header">
                    <span className="reportes-kpi-label">Alertas Operativas Activas</span>
                    <Icon name="alert" size={18} />
                  </div>
                  <strong className="reportes-kpi-value">
                    {invData.alertas.resumen.total}
                  </strong>
                  <div className="reportes-kpi-sub">
                    <span className="severidad-badge critica">{invData.alertas.resumen.criticas} críticas</span>
                    <span className="severidad-badge alta">{invData.alertas.resumen.altas} altas</span>
                    <span className="severidad-badge media">{invData.alertas.resumen.medias} medias</span>
                  </div>
                </div>

                <div className="reportes-kpi-card">
                  <div className="reportes-kpi-header">
                    <span className="reportes-kpi-label">Riesgo en Existencias</span>
                    <Icon name="refresh" size={18} />
                  </div>
                  <strong className="reportes-kpi-value">
                    {invData.resumenStock.stockCritico + invData.resumenStock.sinStock + invData.resumenStock.stockNegativo}
                  </strong>
                  <div className="reportes-kpi-sub">
                    <span>
                      {invData.resumenStock.stockCritico} críticos · {invData.resumenStock.sinStock} sin stock · {invData.resumenStock.stockNegativo} negativos
                    </span>
                  </div>
                </div>
              </div>

              <div className="reportes-grid-2">
                {/* Panel de Alertas Críticas y Operativas */}
                <div className="reportes-panel">
                  <div className="reportes-panel-header">
                    <div>
                      <h2>
                        <Icon name="alert" size={18} /> Panel de Alertas Críticas y Operativas
                        <span className="count">{alertasFiltradas.length}</span>
                      </h2>
                      <p>Avisos automáticos sobre quiebres, cobertura crítica, saldos y recepciones.</p>
                    </div>
                  </div>
                  <div className="reportes-panel-body">
                    <div className="alertas-toolbar">
                      <div className="alertas-pill-group" role="group" aria-label="Filtrar alertas por severidad">
                        {(['TODAS', 'CRITICA', 'ALTA', 'MEDIA'] as const).map(sev => (
                          <button
                            key={sev}
                            type="button"
                            className={`alertas-pill ${filtroSeveridad === sev ? 'selected' : ''}`}
                            onClick={() => setFiltroSeveridad(sev)}
                          >
                            {sev === 'TODAS' ? 'Todas' : sev === 'CRITICA' ? 'Críticas' : sev === 'ALTA' ? 'Altas' : 'Medias'}
                          </button>
                        ))}
                      </div>

                      <select
                        aria-label="Categoría de alerta"
                        value={filtroCategoriaAlerta}
                        onChange={e => setFiltroCategoriaAlerta(e.target.value)}
                      >
                        <option value="TODAS">Todas las categorías</option>
                        <option value="STOCK">Stock</option>
                        <option value="COBERTURA">Cobertura</option>
                        <option value="PROVEEDOR">Proveedor</option>
                        <option value="RECEPCION">Recepción</option>
                      </select>
                    </div>

                    {alertasFiltradas.length === 0 ? (
                      <Vacio>No hay alertas activas para los criterios seleccionados.</Vacio>
                    ) : (
                      <div className="alertas-list">
                        {alertasFiltradas.map(alerta => {
                          const accion = rutaAccionAlerta(alerta)
                          const sevClase = alerta.severidad.toLowerCase()
                          return (
                            <article key={alerta.id} className={`alerta-card ${sevClase}`}>
                              <div className="alerta-card-content">
                                <div className="alerta-card-top">
                                  <span className={`severidad-badge ${sevClase}`}>
                                    {etiquetaSeveridad(alerta.severidad)}
                                  </span>
                                  <span className="alerta-categoria-tag">{alerta.categoria}</span>
                                  {alerta.entidadNombre && (
                                    <span className="subtle">{alerta.entidadNombre}</span>
                                  )}
                                </div>
                                <strong>{alerta.titulo}</strong>
                                <p>{alerta.mensaje}</p>
                                {(alerta.valorActual !== undefined || alerta.valorReferencia !== undefined) && (
                                  <div className="alerta-metricas">
                                    {alerta.valorActual !== undefined && (
                                      <span>Valor actual: <strong>{cantidadFormato(alerta.valorActual)} {alerta.unidad ?? ''}</strong></span>
                                    )}
                                    {alerta.valorReferencia !== undefined && (
                                      <span>Referencia: <strong>{cantidadFormato(alerta.valorReferencia)} {alerta.unidad ?? ''}</strong></span>
                                    )}
                                  </div>
                                )}
                              </div>
                              <Link className="button" to={accion.to}>
                                {accion.label}
                              </Link>
                            </article>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Distribución de Estado de Stock y Valorización por Tipo */}
                <div className="reportes-panel">
                  <div className="reportes-panel-header">
                    <div>
                      <h2>Distribución de Estado de Stock y Valorización</h2>
                      <p>Proporción de salud de existencias y capital invertido por categoría.</p>
                    </div>
                  </div>
                  <div className="reportes-panel-body">
                    {(() => {
                      const total = Math.max(invData.resumenStock.totalProductos, 1)
                      const pNorm = (invData.resumenStock.stockNormal / total) * 100
                      const pCrit = (invData.resumenStock.stockCritico / total) * 100
                      const pSin = (invData.resumenStock.sinStock / total) * 100
                      const pNeg = (invData.resumenStock.stockNegativo / total) * 100
                      return (
                        <>
                          <div className="stock-distribution-bar" role="img" aria-label="Distribución de estados de stock">
                            {pNorm > 0 && <div className="stock-segment normal" style={{ width: `${pNorm}%` }} title={`Stock Normal: ${invData.resumenStock.stockNormal}`} />}
                            {pCrit > 0 && <div className="stock-segment critico" style={{ width: `${pCrit}%` }} title={`Stock Crítico: ${invData.resumenStock.stockCritico}`} />}
                            {pSin > 0 && <div className="stock-segment sin-stock" style={{ width: `${pSin}%` }} title={`Sin Stock: ${invData.resumenStock.sinStock}`} />}
                            {pNeg > 0 && <div className="stock-segment negativo" style={{ width: `${pNeg}%` }} title={`Stock Negativo: ${invData.resumenStock.stockNegativo}`} />}
                          </div>

                          <div className="stock-legend">
                            <div className="stock-legend-item">
                              <span className="stock-dot normal" />
                              <div>
                                <strong>{invData.resumenStock.stockNormal}</strong> Normal
                              </div>
                            </div>
                            <div className="stock-legend-item">
                              <span className="stock-dot critico" />
                              <div>
                                <strong>{invData.resumenStock.stockCritico}</strong> Crítico
                              </div>
                            </div>
                            <div className="stock-legend-item">
                              <span className="stock-dot sin-stock" />
                              <div>
                                <strong>{invData.resumenStock.sinStock}</strong> Sin stock
                              </div>
                            </div>
                            <div className="stock-legend-item">
                              <span className="stock-dot negativo" />
                              <div>
                                <strong>{invData.resumenStock.stockNegativo}</strong> Negativo
                              </div>
                            </div>
                          </div>
                        </>
                      )
                    })()}

                    <h3 className="modal-section">Valorización por Categoría de Producto</h3>
                    {invData.valorizacionPorTipo.length === 0 ? (
                      <p className="subtle">Sin categorías valorizadas.</p>
                    ) : (
                      <div className="horizontal-bars-list">
                        {invData.valorizacionPorTipo.map(cat => {
                          const catRaw = cat as unknown as Record<string, unknown>
                          const valorCat = Number(cat.valorTotal ?? catRaw.valorInventario ?? 0)
                          const pctCat = Number(cat.porcentajeValorTotal ?? 0)
                          return (
                            <div key={cat.tipoProductoId} className="hbar-item">
                              <div className="hbar-header">
                                <strong>{cat.nombre ?? `Categoría #${cat.tipoProductoId}`} ({cat.cantidadProductos})</strong>
                                <span>{formatearMonto(valorCat)} · {pctCat.toFixed(1)}%</span>
                              </div>
                              <div className="hbar-track">
                                <div
                                  className="hbar-fill"
                                  style={{ width: `${Math.min(100, Math.max(4, pctCat))}%` }}
                                />
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Tabla de Cobertura Estimada y Riesgo de Quiebre */}
              <div className="reportes-panel">
                <div className="reportes-panel-header">
                  <div>
                    <h2>
                      Cobertura Estimada y Riesgo de Quiebre
                      <span className="count">{listaCobertura.length}</span>
                    </h2>
                    <p>Días de autonomía estimados según la velocidad de consumo diario promedio del período.</p>
                  </div>
                  <Link className="button primary" to="/reposicion">
                    Ir a reposición de stock
                  </Link>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Producto</th>
                        <th>Stock actual</th>
                        <th>Consumo período</th>
                        <th>Consumo prom. diario</th>
                        <th>Cobertura estimada</th>
                        <th>Riesgo de quiebre</th>
                      </tr>
                    </thead>
                    <tbody>
                      {listaCobertura.map(item => {
                        const riesgo = etiquetaRiesgo(item.riesgoQuiebre)
                        const u = unidadCorta(item.unidadVenta === 'UNIDADES' ? 'UNIDADES' : 'KILOS')
                        return (
                          <tr key={item.productoId}>
                            <td><strong>{item.nombre}</strong></td>
                            <td>{cantidadFormato(item.stockActual)} {u}</td>
                            <td>{cantidadFormato(item.consumoTotalPeriodo)} {u}</td>
                            <td>{cantidadFormato(item.consumoPromedioDiario)} {u}/día</td>
                            <td>
                              {item.diasCobertura === null
                                ? 'Sin consumo reciente'
                                : `${item.diasCobertura.toFixed(1).replace('.', ',')} días`}
                            </td>
                            <td>
                              <span className={`riesgo-badge ${riesgo.clase}`}>
                                {riesgo.texto}
                              </span>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                {listaCobertura.length === 0 && (
                  <Vacio>No hay productos para evaluar cobertura en este período.</Vacio>
                )}
              </div>
              <div className="reportes-panel">
                <div className="reportes-panel-header">
                  <div>
                    <h2>Productos sin movimiento <span className="count">{sinMovimiento.length}</span></h2>
                    <p>Productos activos sin ingresos ni egresos en el período, ordenados por existencias actuales.</p>
                  </div>
                </div>
                {sinMovimiento.length ? (
                  <div className="table-scroll">
                    <table>
                      <thead><tr><th>Producto</th><th>Stock actual</th></tr></thead>
                      <tbody>
                        {[...sinMovimiento].sort((a, b) => b.stockActual - a.stockActual).map(p => (
                          <tr key={p.productoId}>
                            <td>{p.nombre}</td>
                            <td>{cantidadFormato(p.stockActual)} {unidadCorta(p.unidadVenta === 'UNIDADES' ? 'UNIDADES' : 'KILOS')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : <Vacio>Todos los productos activos tuvieron movimientos en el período.</Vacio>}
              </div>
            </>
          ) : null}
        </>
      )}

      {/* ============================================================
          TAB 2: COMPRAS Y EVOLUCIÓN DE COSTOS (US 46)
          ============================================================ */}
      {tab === 'compras' && (
        <>
          <ErrorCarga error={comprasResource.error} retry={comprasResource.refetch} />
          {comprasResource.loading && !compData ? (
            <p role="status" className="operation-loading">Analizando compras, proveedores y evolución de costos…</p>
          ) : compData ? (
            <>
              {/* Tarjetas de KPIs de Compras */}
              <div className="reportes-kpis">
                <div className="reportes-kpi-card">
                  <div className="reportes-kpi-header">
                    <span className="reportes-kpi-label">Importe Total de Compras</span>
                    <Icon name="cart" size={18} />
                  </div>
                  <strong className="reportes-kpi-value">
                    {formatearMonto(compData.resumenCompras.importeTotal)}
                  </strong>
                  <div className="reportes-kpi-sub">
                    <span>{compData.resumenCompras.cantidadCompras} operaciones registradas</span>
                  </div>
                </div>

                <div className="reportes-kpi-card">
                  <div className="reportes-kpi-header">
                    <span className="reportes-kpi-label">Estado de Recepción</span>
                    <Icon name="check" size={18} />
                  </div>
                  <strong className="reportes-kpi-value">
                    {compData.resumenCompras.comprasRecibidas} recibidas
                  </strong>
                  <div className="reportes-kpi-sub">
                    <span>{compData.resumenCompras.comprasPendientesRecepcion} pendientes de recepción</span>
                  </div>
                </div>

                <div className="reportes-kpi-card">
                  <div className="reportes-kpi-header">
                    <span className="reportes-kpi-label">Promedio por Compra</span>
                    <Icon name="tag" size={18} />
                  </div>
                  <strong className="reportes-kpi-value">
                    {formatearMonto(compData.resumenCompras.promedioPorCompra)}
                  </strong>
                  <div className="reportes-kpi-sub">
                    <span>{compData.resumenCompras.comprasPagadas} pagadas · {compData.resumenCompras.comprasACuenta} a cuenta</span>
                  </div>
                </div>

                <div className="reportes-kpi-card">
                  <div className="reportes-kpi-header">
                    <span className="reportes-kpi-label">Deuda Total en Cuentas Corrientes</span>
                    <Icon name="users" size={18} />
                  </div>
                  <strong className="reportes-kpi-value">
                    {formatearMonto(compData.resumenProveedores.deudaTotalActual)}
                  </strong>
                  <div className="reportes-kpi-sub">
                    <span>
                      {(compData.resumenProveedores.proveedoresConDeuda ?? compData.resumenProveedores.cantidadConDeuda ?? 0)} proveedores con saldo pendiente
                    </span>
                  </div>
                </div>

                <div className="reportes-kpi-card">
                  <div className="reportes-kpi-header">
                    <span className="reportes-kpi-label">Conformidad de Recepciones</span>
                    <Icon name="archive" size={18} />
                  </div>
                  <strong className="reportes-kpi-value">
                    {(compData.recepciones.porcentajeCompletas ?? compData.recepciones.porcentajeConformidad ?? 0).toFixed(1)}%
                  </strong>
                  <div className="reportes-kpi-sub">
                    <span>
                      {compData.recepciones.recepcionesCompletas} completas · {compData.recepciones.recepcionesConDiferencias} con diferencias
                    </span>
                  </div>
                </div>
              </div>

              <div className="reportes-grid-2">
                {/* Curva de Evolución de Costos de Adquisición */}
                <div className="reportes-panel">
                  <div className="reportes-panel-header">
                    <div>
                      <h2>
                        <Icon name="chart" size={18} /> Evolución de Costos de Adquisición
                      </h2>
                      <p>
                        {productoCostoSeleccionado
                          ? `Historial de costo unitario de ${productoCostoSeleccionado.productoNombre} (${productoCostoSeleccionado.unidadCompra})`
                          : 'Seleccioná un producto para analizar variaciones de costo.'}
                      </p>
                    </div>
                  </div>
                  <div className="reportes-panel-body">
                    {productoCostoSeleccionado ? (
                      <>
                        <CurvaEvolucionCostosSvg registros={productoCostoSeleccionado.registros} />
                        <div className="table-scroll">
                          <table>
                            <thead>
                              <tr>
                                <th>Fecha</th>
                                <th>Proveedor</th>
                                <th>Costo unitario</th>
                                <th>Variación</th>
                              </tr>
                            </thead>
                            <tbody>
                              {productoCostoSeleccionado.registros.map((reg, idx) => (
                                <tr key={`${reg.fecha}-${idx}`}>
                                  <td>{formatearFecha(reg.fecha)}</td>
                                  <td>{reg.proveedorNombre ?? 'Proveedor'}</td>
                                  <td><strong>{formatearMonto(reg.costoUnitario)}</strong></td>
                                  <td>
                                    <VariacionBadge valor={reg.variacionPorcentual} invertirColores />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    ) : (
                      <Vacio>No se encontraron registros de evolución de costos en el período.</Vacio>
                    )}
                  </div>
                </div>

                {/* Concentración de Gasto por Proveedor & Deuda */}
                <div className="reportes-panel">
                  <div className="reportes-panel-header">
                    <div>
                      <h2>Concentración de Gasto y Deuda por Proveedor</h2>
                      <p>Participación porcentual en las compras del período y saldo pendiente actual.</p>
                    </div>
                  </div>
                  <div className="reportes-panel-body">
                    {compData.comprasPorProveedor.length === 0 ? (
                      <Vacio>Sin compras por proveedor en el período.</Vacio>
                    ) : (
                      <div className="horizontal-bars-list">
                        {compData.comprasPorProveedor.map(prov => {
                          const nombre = prov.proveedorNombre ?? prov.nombreProveedor ?? `Proveedor #${prov.proveedorId}`
                          return (
                            <div key={prov.proveedorId} className="hbar-item">
                              <div className="hbar-header">
                                <strong>{nombre} ({prov.cantidadCompras} compras)</strong>
                                <span>{formatearMonto(prov.importeTotal)} · {prov.porcentajeGasto.toFixed(1)}%</span>
                              </div>
                              <div className="hbar-track">
                                <div
                                  className="hbar-fill blue"
                                  style={{ width: `${Math.min(100, Math.max(4, prov.porcentajeGasto))}%` }}
                                />
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}

                    {compData.deudaPorProveedor.length > 0 && (
                      <>
                        <h3 className="modal-section">Deuda en Cuenta Corriente por Proveedor</h3>
                        <div className="table-scroll">
                          <table>
                            <thead>
                              <tr>
                                <th>Proveedor</th>
                                <th>Cuentas pendientes</th>
                                <th>Deuda actual</th>
                              </tr>
                            </thead>
                            <tbody>
                              {compData.deudaPorProveedor.map(d => (
                                <tr key={d.proveedorId}>
                                  <td><strong>{d.proveedorNombre ?? d.nombreProveedor ?? `Proveedor #${d.proveedorId}`}</strong></td>
                                  <td>{d.cantidadCuentasPendientes}</td>
                                  <td><strong>{formatearMonto(d.deudaPendiente)}</strong></td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Tabla de Productos Más Comprados y Cumplimiento de Pedidos */}
              <div className="reportes-grid-2">
                <div className="reportes-panel">
                  <div className="reportes-panel-header">
                    <div>
                      <h2>
                        Productos Más Comprados
                        <span className="count">{compData.productosMasComprados.length}</span>
                      </h2>
                      <p>Volumen adquirido e inversión acumulada según su unidad de compra.</p>
                    </div>
                  </div>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Producto</th>
                          <th>Cantidad comprada</th>
                          <th>Operaciones</th>
                          <th>Importe total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {compData.productosMasComprados.map(prod => (
                          <tr key={`${prod.productoId}-${prod.unidadCompra}`}>
                            <td><strong>{prod.productoNombre ?? prod.nombreProducto ?? `Producto #${prod.productoId}`}</strong></td>
                            <td>{cantidadFormato(prod.cantidadTotal)} {prod.unidadCompra}</td>
                            <td>{prod.cantidadCompras}</td>
                            <td><strong>{formatearMonto(prod.importeTotal)}</strong></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {compData.productosMasComprados.length === 0 && (
                    <Vacio>Sin productos comprados en el período seleccionado.</Vacio>
                  )}
                </div>

                <div className="reportes-panel">
                  <div className="reportes-panel-header">
                    <div>
                      <h2>
                        Cumplimiento de Pedidos a Proveedores
                        <span className="count">{compData.cumplimientoPedidos.length}</span>
                      </h2>
                      <p>Promedio de los pedidos recibidos. Cada producto cuenta hasta el 100 % de lo solicitado.</p>
                    </div>
                  </div>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Proveedor</th>
                          <th>Pedidos</th>
                          <th>Evaluados</th>
                          <th>Cumplimiento</th>
                        </tr>
                      </thead>
                      <tbody>
                        {compData.cumplimientoPedidos.map(ped => {
                          const pct = ped.porcentajeCumplimientoGlobal ?? ped.porcentajeCumplimiento ?? null
                          return (
                            <tr key={ped.proveedorId}>
                              <td>{ped.proveedorNombre ?? ped.nombreProveedor ?? `Proveedor #${ped.proveedorId}`}</td>
                              <td>{ped.cantidadPedidos}</td>
                              <td>{ped.evaluados}</td>
                              <td>
                                {pct !== null ? <strong>{pct.toFixed(1)}%</strong> : 'Pendiente'}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  {compData.cumplimientoPedidos.length === 0 && (
                    <Vacio>No hay pedidos para evaluar cumplimiento en este período.</Vacio>
                  )}
                </div>
              </div>
              <div className="reportes-panel">
                <div className="reportes-panel-header">
                  <div>
                    <h2>Tiempo de entrega por proveedor</h2>
                    <p>Tiempo promedio desde el pedido hasta la recepción, de menor a mayor.</p>
                  </div>
                </div>
                {entregas.length ? (
                  <div className="table-scroll">
                    <table>
                      <thead><tr><th>Proveedor</th><th>Entregas</th><th>Tiempo promedio</th></tr></thead>
                      <tbody>
                        {entregas.map(e => (
                          <tr key={e.proveedorId}>
                            <td>{e.proveedorNombre}</td>
                            <td>{e.cantidad}</td>
                            <td>{cantidadFormato(e.promedioHoras)} h</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : <Vacio>No hay recepciones con tiempos de entrega válidos en el período.</Vacio>}
              </div>
            </>
          ) : null}
        </>
      )}

      {/* ============================================================
          TAB 3: ESTADÍSTICAS DE VENTAS Y MERMAS (US 47)
          ============================================================ */}
      {tab === 'ventas-mermas' && (
        <>
          <ErrorCarga error={ventasMermasResource.error} retry={ventasMermasResource.refetch} />
          {ventasMermasResource.loading && !vmData ? (
            <p role="status" className="operation-loading">Calculando estadísticas de ventas, rentabilidad y mermas…</p>
          ) : vmData ? (
            <>
              {/* Tarjetas de KPIs de Ventas, Rentabilidad y Mermas */}
              <div className="reportes-kpis">
                <div className="reportes-kpi-card">
                  <div className="reportes-kpi-header">
                    <span className="reportes-kpi-label">Facturación Total</span>
                    <Icon name="bag" size={18} />
                  </div>
                  <strong className="reportes-kpi-value">
                    {formatearMonto(vmData.ventas.resumen.facturacionTotal)}
                  </strong>
                  <div className="reportes-kpi-sub">
                    {vmData.ventas.comparacion ? (
                      <>
                        <VariacionBadge valor={vmData.ventas.comparacion.variacionPorcentual.facturacionTotal} />
                        <span>vs. {formatearMonto(vmData.ventas.comparacion.anterior.facturacionTotal)}</span>
                      </>
                    ) : (
                      <span>Ingresos brutos por ventas confirmadas</span>
                    )}
                  </div>
                </div>

                <div className="reportes-kpi-card">
                  <div className="reportes-kpi-header">
                    <span className="reportes-kpi-label">Cantidad de Ventas y Ticket Promedio</span>
                    <Icon name="calendar" size={18} />
                  </div>
                  <strong className="reportes-kpi-value">
                    {vmData.ventas.resumen.cantidadVentas} ventas
                  </strong>
                  <div className="reportes-kpi-sub">
                    <span>Ticket prom.: <strong>{formatearMonto(vmData.ventas.resumen.ticketPromedio)}</strong></span>
                    {vmData.ventas.comparacion && (
                      <VariacionBadge valor={vmData.ventas.comparacion.variacionPorcentual.cantidadVentas} />
                    )}
                  </div>
                </div>

                <div className="reportes-kpi-card">
                  <div className="reportes-kpi-header">
                    <span className="reportes-kpi-label">Margen Bruto y Rentabilidad</span>
                    <Icon name="percent" size={18} />
                  </div>
                  <strong className="reportes-kpi-value">
                    {formatearMonto(rentabilidadResumen?.margenBruto ?? 0)}
                  </strong>
                  <div className="reportes-kpi-sub">
                    <span>
                      Rentabilidad: <strong>{rentabilidadResumen?.margenPorcentual !== null && rentabilidadResumen?.margenPorcentual !== undefined ? `${rentabilidadResumen.margenPorcentual.toFixed(1)}%` : '—'}</strong>
                    </span>
                  </div>
                </div>

                <div className="reportes-kpi-card">
                  <div className="reportes-kpi-header">
                    <span className="reportes-kpi-label">Pérdidas por Mermas y Bajas</span>
                    <Icon name="cut" size={18} />
                  </div>
                  <strong className="reportes-kpi-value">
                    {formatearMonto(vmData.mermas.costoTotalEstimado)}
                  </strong>
                  <div className="reportes-kpi-sub">
                    <span>
                      {cantidadFormato(vmData.mermas.totalKilosPerdidos)} kg · {cantidadFormato(vmData.mermas.totalUnidadesPerdidas)} un. ({vmData.mermas.totalMovimientos} mov.)
                    </span>
                  </div>
                </div>
              </div>

              <div className="reportes-grid-2">
                {/* Curva de Facturación Diaria y Mejor/Peor Día */}
                <div className="reportes-panel">
                  <div className="reportes-panel-header">
                    <div>
                      <h2>
                        <Icon name="chart" size={18} /> Evolución de Facturación Diaria
                      </h2>
                      <p>Desempeño comercial día por día e identificación de picos de venta.</p>
                    </div>
                  </div>
                  <div className="reportes-panel-body">
                    <GraficoFacturacionDiariaSvg datos={vmData.ventas.facturacionDiaria} />

                    {(mejorDia || peorDia) && (
                      <div className="hitos-grid">
                        {mejorDia && (
                          <div className="hito-card mejor">
                            <span>Mejor día del período</span>
                            <strong>{formatearMonto(mejorDia.facturacion)}</strong>
                            <small>{formatearFecha(mejorDia.fecha)} · {mejorDia.cantidadVentas} ventas</small>
                          </div>
                        )}
                        {peorDia && (
                          <div className="hito-card peor">
                            <span>Día de menor facturación</span>
                            <strong>{formatearMonto(peorDia.facturacion)}</strong>
                            <small>{formatearFecha(peorDia.fecha)} · {peorDia.cantidadVentas} ventas</small>
                          </div>
                        )}
                      </div>
                    )}

                    {vmData.ventas.facturacionPorHora.length > 0 && (
                      <>
                        <h3 className="modal-section">Franjas Horarias con MayorActividad</h3>
                        <div className="horizontal-bars-list">
                          {(() => {
                            const maxHora = Math.max(...vmData.ventas.facturacionPorHora.map(h => h.facturacion), 1)
                            return vmData.ventas.facturacionPorHora.slice(0, 6).map(h => (
                              <div key={h.hora} className="hbar-item">
                                <div className="hbar-header">
                                  <strong>{String(h.hora).padStart(2, '0')}:00 hs ({h.cantidadVentas} ventas)</strong>
                                  <span>{formatearMonto(h.facturacion)}</span>
                                </div>
                                <div className="hbar-track">
                                  <div
                                    className="hbar-fill green"
                                    style={{ width: `${Math.min(100, Math.max(5, (h.facturacion / maxHora) * 100))}%` }}
                                  />
                                </div>
                              </div>
                            ))
                          })()}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Desglose de Pérdidas por Mermas y Bajas de Stock */}
                <div className="reportes-panel">
                  <div className="reportes-panel-header">
                    <div>
                      <h2>
                        <Icon name="cut" size={18} /> Pérdidas por Mermas y Bajas de Stock
                      </h2>
                      <p>Impacto económico por categoría de merma, desposte, rotura o vencimiento.</p>
                    </div>
                  </div>
                  <div className="reportes-panel-body">
                    {vmData.mermas.porCategoria.length === 0 ? (
                      <Vacio>No se registraron mermas ni pérdidas en el período seleccionado.</Vacio>
                    ) : (
                      <div className="horizontal-bars-list">
                        {vmData.mermas.porCategoria.map(cat => (
                          <div key={cat.categoria} className="hbar-item">
                            <div className="hbar-header">
                              <strong>{cat.etiqueta} ({cat.cantidadMovimientos} mov.)</strong>
                              <span>
                                {cantidadFormato(cat.kilos)} kg · {formatearMonto(cat.costoEstimado)} ({cat.porcentajeCosto.toFixed(1)}%)
                              </span>
                            </div>
                            <div className="hbar-track">
                              <div
                                className="hbar-fill red"
                                style={{ width: `${Math.min(100, Math.max(4, cat.porcentajeCosto))}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <h3 className="modal-section">Productos con Mayor Merma Acumulada</h3>
                    {vmData.mermas.rankingProductos.length === 0 ? (
                      <p className="subtle">Sin productos con mermas registradas.</p>
                    ) : (
                      <div className="table-scroll">
                        <table>
                          <thead>
                            <tr>
                              <th>Producto</th>
                              <th>Movimientos</th>
                              <th>Cantidad perdida</th>
                              <th>Costo estimado</th>
                            </tr>
                          </thead>
                          <tbody>
                            {vmData.mermas.rankingProductos.map(p => (
                              <tr key={p.productoId}>
                                <td><strong>{p.nombre}</strong></td>
                                <td>{p.cantidadMovimientos}</td>
                                <td>{cantidadFormato(p.cantidadPerdida)} {unidadCorta(p.unidadVenta === 'UNIDADES' ? 'UNIDADES' : 'KILOS')}</td>
                                <td><strong>{formatearMonto(p.costoEstimado)}</strong></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Rankings de Productos Más Vendidos, Ofertas y Rentabilidad por Producto */}
              <div className="reportes-grid-2">
                <div className="reportes-panel">
                  <div className="reportes-panel-header">
                    <div>
                      <h2>
                        Ranking de Productos y Ofertas Más Vendidos
                        <span className="count">{vmData.ventas.rankingProductos.length}</span>
                      </h2>
                      <p>Principales generadores de volumen y facturación en mostrador.</p>
                    </div>
                  </div>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Producto</th>
                          <th>Unidades / Kg vendidos</th>
                          <th>Facturación</th>
                        </tr>
                      </thead>
                      <tbody>
                        {vmData.ventas.rankingProductos.map((prod, idx) => (
                          <tr key={prod.productoId ?? prod.id ?? idx}>
                            <td><strong>{prod.nombre}</strong></td>
                            <td>{cantidadFormato(prod.cantidadVendida)}</td>
                            <td><strong>{formatearMonto(prod.facturacion)}</strong></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {vmData.ventas.rankingOfertas.length > 0 && (
                    <div className="reportes-panel-body">
                      <h3 className="modal-section">Ofertas Más Vendidas</h3>
                      <div className="table-scroll">
                        <table>
                          <thead>
                            <tr>
                              <th>Oferta</th>
                              <th>Cantidad vendida</th>
                              <th>Facturación</th>
                            </tr>
                          </thead>
                          <tbody>
                            {vmData.ventas.rankingOfertas.map((of, idx) => (
                              <tr key={of.ofertaId ?? of.id ?? idx}>
                                <td><strong>{of.nombre}</strong></td>
                                <td>{cantidadFormato(of.cantidadVendida)}</td>
                                <td><strong>{formatearMonto(of.facturacion)}</strong></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>

                <div className="reportes-panel">
                  <div className="reportes-panel-header">
                    <div>
                      <h2>
                        Rentabilidad y Margen Bruto por Producto
                        <span className="count">{rentabilidadPorProducto.length}</span>
                      </h2>
                      <p>Comparativa entre ingresos de venta, costo histórico y margen obtenido.</p>
                    </div>
                  </div>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Producto</th>
                          <th>Ingresos</th>
                          <th>Costo total</th>
                          <th>Margen bruto</th>
                          <th>% Margen</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rentabilidadPorProducto.map(item => (
                          <tr key={item.productoId}>
                            <td><strong>{item.nombre ?? item.productoNombre ?? `Producto #${item.productoId}`}</strong></td>
                            <td>{formatearMonto(item.ingresos)}</td>
                            <td>{formatearMonto(item.costoTotal ?? item.costo ?? 0)}</td>
                            <td><strong>{formatearMonto(item.margenBruto)}</strong></td>
                            <td>
                              <VariacionBadge valor={item.margenPorcentual} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {rentabilidadPorProducto.length === 0 && (
                    <Vacio>Sin datos de rentabilidad por producto en este período.</Vacio>
                  )}
                </div>
              </div>
            </>
          ) : null}
        </>
      )}
    </section>
  )
}
