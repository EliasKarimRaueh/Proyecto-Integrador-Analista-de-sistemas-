import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ReportesPage } from '../src/features/reportes/ReportesPage'
import {
  normalizarEvolucionCostos,
  type ReporteComprasResponse,
  type ReporteInventarioResponse,
  type ReporteVentasMermasResponse,
} from '../src/shared/services/reportes'

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })

const mockInventario: ReporteInventarioResponse = {
  productosSinMovimiento: [{ productoId: 21, nombre: 'Patas congeladas', stockActual: 12, unidadVenta: 'KILOS' }],
  resumenStock: {
    totalProductos: 15,
    stockNormal: 11,
    stockCritico: 2,
    sinStock: 1,
    stockNegativo: 1,
  },
  valorizacion: {
    valorTotalInventario: 185400,
    cantidadProductos: 15,
    cantidadProductosConStock: 13,
    cantidadProductosStockNegativo: 1,
    productos: [
      {
        productoId: 1,
        nombre: 'Pollo entero fresco',
        tipoProductoNombre: 'Frescos',
        unidadVenta: 'KILOS',
        stockActual: 45,
        costoUnitario: 2200,
        valorTotal: 99000,
        porcentajeValorTotal: 53.4,
      },
    ],
  },
  valorizacionPorTipo: [
    {
      tipoProductoId: 1,
      nombre: 'Frescos',
      cantidadProductos: 8,
      valorTotal: 140000,
      porcentajeValorTotal: 75.5,
    },
    {
      tipoProductoId: 2,
      nombre: 'Rebozados y congelados',
      cantidadProductos: 7,
      valorTotal: 45400,
      porcentajeValorTotal: 24.5,
    },
  ],
  cobertura: {
    datos: [
      {
        productoId: 2,
        nombre: 'Suprema de pollo',
        unidadVenta: 'KILOS',
        stockActual: 3.5,
        consumoTotalPeriodo: 35,
        consumoPromedioDiario: 2.5,
        diasCobertura: 1.4,
        riesgoQuiebre: 'CRITICO',
      },
      {
        productoId: 3,
        nombre: 'Medallones de pollo',
        unidadVenta: 'UNIDADES',
        stockActual: 40,
        consumoTotalPeriodo: 0,
        consumoPromedioDiario: 0,
        diasCobertura: null,
        riesgoQuiebre: 'SIN_CONSUMO',
      },
    ],
    total: 2,
  },
  riesgoQuiebre: [],
  evolucionMovimientos: [
    { fecha: '2026-10-01', cantidadMovimientos: 6, ingresos: 40, egresos: 18.5 },
  ],
  alertas: {
    resumen: {
      total: 3,
      criticas: 1,
      altas: 1,
      medias: 1,
      bajas: 0,
    },
    alertas: [
      {
        id: 'STOCK_SIN_STOCK_4',
        categoria: 'STOCK',
        tipo: 'SIN_STOCK',
        severidad: 'CRITICA',
        titulo: 'Producto agotado: Alitas de pollo',
        mensaje: 'El producto Alitas de pollo no cuenta con existencias disponibles.',
        entidadId: 4,
        entidadNombre: 'Alitas de pollo',
        valorActual: 0,
        valorReferencia: 10,
        unidad: 'kg',
        fechaDeteccion: '2026-10-05T10:00:00.000Z',
      },
      {
        id: 'COBERTURA_CRITICA_2',
        categoria: 'COBERTURA',
        tipo: 'COBERTURA_BAJA',
        severidad: 'ALTA',
        titulo: 'Cobertura crítica: Suprema de pollo',
        mensaje: 'Cobertura estimada para 1.4 días según el ritmo de ventas.',
        entidadId: 2,
        entidadNombre: 'Suprema de pollo',
        valorActual: 1.4,
        valorReferencia: 3,
        unidad: 'días',
        fechaDeteccion: '2026-10-05T10:00:00.000Z',
      },
      {
        id: 'PROVEEDOR_DEUDA_1',
        categoria: 'PROVEEDOR',
        tipo: 'DEUDA_PENDIENTE',
        severidad: 'MEDIA',
        titulo: 'Deuda acumulada con Avícola del Sur',
        mensaje: 'Mantiene 2 comprobantes pendientes en cuenta corriente.',
        entidadId: 1,
        entidadNombre: 'Avícola del Sur',
        valorActual: 95000,
        unidad: 'ARS',
        fechaDeteccion: '2026-10-05T10:00:00.000Z',
      },
    ],
  },
}

const mockCompras: ReporteComprasResponse = {
  resumenCompras: {
    cantidadCompras: 10,
    importeTotal: 420000,
    promedioPorCompra: 42000,
    comprasPendientesRecepcion: 2,
    comprasRecibidas: 8,
    comprasPagadas: 6,
    comprasACuenta: 4,
  },
  evolucionCompras: [
    { fecha: '2026-10-01', cantidadCompras: 4, importeTotal: 160000 },
    { fecha: '2026-10-03', cantidadCompras: 6, importeTotal: 260000 },
  ],
  comprasPorProveedor: [
    {
      proveedorId: 1,
      proveedorNombre: 'Avícola del Sur',
      cantidadCompras: 7,
      importeTotal: 315000,
      porcentajeGasto: 75,
    },
    {
      proveedorId: 2,
      proveedorNombre: 'Frigorífico Unión',
      cantidadCompras: 3,
      importeTotal: 105000,
      porcentajeGasto: 25,
    },
  ],
  productosMasComprados: [
    {
      productoId: 1,
      productoNombre: 'Cajón de pollo entero',
      unidadCompra: 'CAJON',
      cantidadTotal: 20,
      importeTotal: 315000,
      cantidadCompras: 7,
    },
  ],
  evolucionCostos: [
    {
      productoId: 1,
      productoNombre: 'Cajón de pollo entero',
      unidadCompra: 'CAJON',
      registros: [
        {
          compraId: 10,
          proveedorId: 1,
          proveedorNombre: 'Avícola del Sur',
          fecha: '2026-10-01',
          costoUnitario: 14000,
          variacionPorcentual: null,
        },
        {
          compraId: 14,
          proveedorId: 1,
          proveedorNombre: 'Avícola del Sur',
          fecha: '2026-10-04',
          costoUnitario: 15750,
          variacionPorcentual: 12.5,
        },
      ],
    },
    {
      productoId: 2,
      productoNombre: 'Bolsa de rebozados',
      unidadCompra: 'BOLSA',
      registros: [
        {
          compraId: 15,
          proveedorId: 2,
          proveedorNombre: 'Frigorífico Unión',
          fecha: '2026-10-02',
          costoUnitario: 8500,
          variacionPorcentual: -4.0,
        },
      ],
    },
  ],
  cumplimientoPedidos: [
    {
      cantidadPedidos: 2,
      evaluados: 2,
      proveedorId: 1,
      proveedorNombre: 'Avícola del Sur',
      estadoPedido: 'RECIBIDO',
      porcentajeCumplimientoGlobal: 96.5,
    },
  ],
  resumenProveedores: {
    cantidadProveedores: 4,
    proveedoresConCuentaCorriente: 2,
    proveedoresConDeuda: 1,
    deudaTotalActual: 95000,
    cantidadPagosRegistrados: 5,
    importeTotalPagosRegistrados: 220000,
  },
  deudaPorProveedor: [
    {
      proveedorId: 1,
      proveedorNombre: 'Avícola del Sur',
      cantidadCuentasPendientes: 2,
      deudaPendiente: 95000,
    },
  ],
  recepciones: {
    entregasPorProveedor: [{ proveedorId: 1, proveedorNombre: 'Avícola del Sur', cantidad: 2, promedioHoras: 27 }],
    totalRecepciones: 8,
    recepcionesCompletas: 7,
    recepcionesConDiferencias: 1,
    porcentajeCompletas: 87.5,
  },
}

const mockVentasMermas: ReporteVentasMermasResponse = {
  ventas: {
    resumen: {
      cantidadVentas: 140,
      facturacionTotal: 680000,
      ticketPromedio: 4857.14,
      unidadesVendidas: 310,
      ofertasVendidas: 25,
    },
    facturacionDiaria: [
      { fecha: '2026-10-01', cantidadVentas: 60, facturacion: 280000, unidadesVendidas: 130 },
      { fecha: '2026-10-02', cantidadVentas: 80, facturacion: 400000, unidadesVendidas: 180 },
    ],
    mejorYPeorDia: {
      mejorDia: { fecha: '2026-10-02', facturacion: 400000, cantidadVentas: 80 },
      peorDia: { fecha: '2026-10-01', facturacion: 280000, cantidadVentas: 60 },
    },
    facturacionPorHora: [
      { hora: 11, cantidadVentas: 45, facturacion: 220000 },
      { hora: 19, cantidadVentas: 38, facturacion: 190000 },
    ],
    rankingProductos: [
      { productoId: 1, nombre: 'Pollo entero fresco', cantidadVendida: 120, facturacion: 360000 },
      { productoId: 2, nombre: 'Suprema de pollo', cantidadVendida: 65, facturacion: 260000 },
    ],
    rankingOfertas: [
      { ofertaId: 10, nombre: 'Combo familiar fin de semana', cantidadVendida: 25, facturacion: 125000 },
    ],
    comparacion: {
      actual: { cantidadVentas: 140, facturacionTotal: 680000, ticketPromedio: 4857.14 },
      anterior: { cantidadVentas: 120, facturacionTotal: 573840, ticketPromedio: 4782 },
      variacionPorcentual: { cantidadVentas: 16.7, facturacionTotal: 18.5, ticketPromedio: 1.6 },
    },
  },
  rentabilidadResumen: {
    ingresosTotales: 680000,
    costoTotal: 470000,
    margenBruto: 210000,
    margenPorcentual: 30.9,
    cantidadVentas: 140,
  },
  rentabilidadPorProducto: [
    {
      productoId: 1,
      nombre: 'Pollo entero fresco',
      cantidadVendida: 120,
      ingresos: 360000,
      costoTotal: 252000,
      margenBruto: 108000,
      margenPorcentual: 30.0,
    },
  ],
  mermas: {
    totalMovimientos: 6,
    totalKilosPerdidos: 11.5,
    totalUnidadesPerdidas: 4,
    costoTotalEstimado: 24500,
    porCategoria: [
      {
        categoria: 'MERMA_DESPOSTE',
        etiqueta: 'Merma de desposte',
        cantidadMovimientos: 4,
        kilos: 8.5,
        unidades: 0,
        costoEstimado: 17500,
        porcentajeCosto: 71.4,
      },
      {
        categoria: 'VENCIMIENTO',
        etiqueta: 'Vencimiento',
        cantidadMovimientos: 2,
        kilos: 3.0,
        unidades: 4,
        costoEstimado: 7000,
        porcentajeCosto: 28.6,
      },
    ],
    evolucionDiaria: [
      { fecha: '2026-10-02', cantidadMovimientos: 6, kilos: 11.5, unidades: 4, costoEstimado: 24500 },
    ],
    rankingProductos: [
      {
        productoId: 1,
        nombre: 'Pollo entero fresco',
        unidadVenta: 'KILOS',
        cantidadMovimientos: 4,
        cantidadPerdida: 8.5,
        costoEstimado: 17500,
      },
    ],
  },
}

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  fetchMock = vi.fn((input: string | URL | Request) => {
    const url = new URL(String(input), 'http://localhost')
    if (url.pathname === '/api/reportes/inventario') return Promise.resolve(json(mockInventario))
    if (url.pathname === '/api/reportes/compras') return Promise.resolve(json(mockCompras))
    if (url.pathname === '/api/reportes/ventas-mermas') return Promise.resolve(json(mockVentasMermas))
    if (url.pathname === '/api/proveedores') {
      return Promise.resolve(json([
        { id: 1, nombre: 'Avícola del Sur', activo: true },
        { id: 2, nombre: 'Frigorífico Unión', activo: true },
      ]))
    }
    return Promise.resolve(json([]))
  })
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Módulo de Reportes e Inteligencia de Negocio (US 45, US 46, US 47)', () => {
  it('US 45: muestra valorización del inventario, distribución de stock, cobertura y filtra alertas por severidad', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><ReportesPage /></MemoryRouter>)

    // Verifica KPIs y secciones de US 45
    expect(await screen.findByText('Valorización Total del Inventario')).toBeTruthy()
    expect(screen.getByText('Patas congeladas')).toBeTruthy()
    expect(screen.getByText('11 / 15')).toBeTruthy()
    expect(screen.getByText('Frescos (8)')).toBeTruthy()
    expect(screen.getAllByText('Suprema de pollo').length).toBeGreaterThan(0)
    expect(screen.getAllByText('1,4 días').length).toBeGreaterThan(0)

    // Verifica que las 3 alertas iniciales están visibles
    expect(screen.getByText('Producto agotado: Alitas de pollo')).toBeTruthy()
    expect(screen.getByText('Cobertura crítica: Suprema de pollo')).toBeTruthy()
    expect(screen.getByText('Deuda acumulada con Avícola del Sur')).toBeTruthy()

    // Filtra sólo las alertas Críticas
    await user.click(screen.getByRole('button', { name: 'Críticas' }))
    expect(screen.getByText('Producto agotado: Alitas de pollo')).toBeTruthy()
    expect(screen.queryByText('Cobertura crítica: Suprema de pollo')).toBeNull()
    expect(screen.queryByText('Deuda acumulada con Avícola del Sur')).toBeNull()

    // Vuelve a Todas y filtra por categoría PROVEEDOR
    await user.click(screen.getByRole('button', { name: 'Todas' }))
    await user.selectOptions(screen.getByLabelText('Categoría de alerta'), 'PROVEEDOR')
    expect(screen.getByText('Deuda acumulada con Avícola del Sur')).toBeTruthy()
    expect(screen.queryByText('Producto agotado: Alitas de pollo')).toBeNull()
  })

  it('US 46: muestra resumen de compras, concentración por proveedor y curva de evolución de costos', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><ReportesPage /></MemoryRouter>)

    await screen.findByText('Valorización Total del Inventario')
    await user.click(screen.getByRole('tab', { name: /Compras y Evolución de Costos/i }))

    // Verifica KPIs de compras y recepciones
    expect(await screen.findByText('Importe Total de Compras')).toBeTruthy()
    expect(screen.getByText('8 recibidas')).toBeTruthy()
    expect(screen.getByText(/27(?:,0+)? h/)).toBeTruthy()
    expect(screen.getByText('87.5%')).toBeTruthy()

    // Verifica concentración de gasto por proveedor
    expect(screen.getByText('Avícola del Sur (7 compras)')).toBeTruthy()
    expect(screen.getByText('Frigorífico Unión (3 compras)')).toBeTruthy()

    // Verifica curva SVG de evolución de costos y variación porcentual (+12,5%)
    expect(screen.getByRole('img', { name: 'Curva de evolución de costos unitarios' })).toBeTruthy()
    expect(screen.getByText('+12,5%')).toBeTruthy()

    // Cambia el producto seleccionado en la curva de costos
    await user.selectOptions(screen.getByLabelText('Producto en curva de costos'), '2')
    expect(await screen.findByText('-4,0%')).toBeTruthy()

    // Filtra por proveedor y verifica llamada con query param proveedorId=1
    await user.selectOptions(screen.getByLabelText('Filtrar por proveedor'), '1')
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([url]) => String(url).includes('/api/reportes/compras') && String(url).includes('proveedorId=1')),
      ).toBe(true),
    )
  })

  it('US 47: muestra KPIs de ventas con comparación, curva diaria, ranking de productos y desglose de mermas', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><ReportesPage /></MemoryRouter>)

    await screen.findByText('Valorización Total del Inventario')
    await user.click(screen.getByRole('tab', { name: /Estadísticas de Ventas y Mermas/i }))

    // Verifica KPIs de ventas, variación comparativa y rentabilidad
    expect(await screen.findByText('140 ventas')).toBeTruthy()
    expect(screen.getByText('+18,5%')).toBeTruthy()
    expect(screen.getByText('30.9%')).toBeTruthy()

    // Verifica gráfico SVG de facturación diaria y tarjetas de mejor/peor día
    expect(screen.getByRole('img', { name: 'Gráfico de evolución de facturación diaria' })).toBeTruthy()
    expect(screen.getByText('Mejor día del período')).toBeTruthy()
    expect(screen.getByText('Día de menor facturación')).toBeTruthy()

    // Verifica rankings de productos y ofertas
    expect(screen.getAllByText('Pollo entero fresco').length).toBeGreaterThan(0)
    expect(screen.getByText('Combo familiar fin de semana')).toBeTruthy()

    // Verifica desglose de mermas por categoría
    expect(screen.getByText('Merma de desposte (4 mov.)')).toBeTruthy()
    expect(screen.getByText('Vencimiento (2 mov.)')).toBeTruthy()
  })

  it('normaliza la evolución de costos tanto agrupada como en lista plana', () => {
    const planos = normalizarEvolucionCostos([
      {
        productoId: 9,
        nombreProducto: 'Pata y muslo',
        unidadCompra: 'CAJON',
        fecha: '2026-10-01',
        costoUnitario: 10000,
        variacionPorcentual: null,
      },
      {
        productoId: 9,
        nombreProducto: 'Pata y muslo',
        unidadCompra: 'CAJON',
        fecha: '2026-10-05',
        costoUnitario: 11000,
        variacionPorcentual: 10,
      },
    ])
    expect(planos).toHaveLength(1)
    expect(planos[0].productoNombre).toBe('Pata y muslo')
    expect(planos[0].registros).toHaveLength(2)
  })
})
