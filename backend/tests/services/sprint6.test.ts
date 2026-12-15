import { beforeEach, describe, expect, it } from '@jest/globals';

jest.mock('polleria-database/models/Producto', () => require('../mocks/modelos.js').ProductoModel);
jest.mock('polleria-database/models/Oferta', () => require('../mocks/modelos.js').OfertaModel);
jest.mock('polleria-database/models/Venta', () => require('../mocks/modelos.js').VentaModel);
jest.mock('polleria-database/models/MovimientoStock', () => require('../mocks/modelos.js').MovimientoStockModel);

import { crearReq, crearRes } from '../helpers/http.js';
import { ProductoModel, MovimientoStockModel } from '../mocks/modelos.js';
import { AlertaService } from 'polleria-database/services/alertaServices';
import type ReportesRepository from 'polleria-database/repositories/reportesRepository';
import {
  clasificarMotivoMerma,
  configurarDependenciasReportes,
  obtenerEstadisticasMermas,
  parsearFiltrosReporte
} from '../../src/services/reportes.js';
import {
  getAlertas,
  getReporteCompras,
  getReporteInventario,
  getReporteVentasMermas
} from '../../src/controllers/reporteController.js';
import {
  getEstadoBalanza,
  getPesoBalanza,
  postSimularBalanza,
  postTaraBalanza
} from '../../src/controllers/balanzaController.js';
import { reiniciarBalanza } from '../../src/services/balanza.js';

function crearReportesRepositoryMock() {
  return {
    stock: {
      obtenerResumenStock: jest.fn().mockResolvedValue({
        cantidadProductos: 12,
        productosSinStock: 1,
        productosConStockNegativo: 1,
        productosConStockCritico: 1,
        productosConStockNormal: 9,
        productosReposicionSemanal: 4
      }),
      obtenerProductosPorEstado: jest.fn().mockResolvedValue({
        rows: [
          {
            productoId: 10,
            codigo: 'P-010',
            nombre: 'Pollo entero',
            tipoProductoId: 1,
            stockActual: -2.5,
            unidadVenta: 'KILOS',
            tipoReposicion: 'diario',
            stockMinimo: null,
            estado: 'STOCK_NEGATIVO'
          },
          {
            productoId: 11,
            codigo: 'P-011',
            nombre: 'Suprema',
            tipoProductoId: 1,
            stockActual: 0,
            unidadVenta: 'KILOS',
            tipoReposicion: 'stockMinimo',
            stockMinimo: 10,
            estado: 'SIN_STOCK'
          },
          {
            productoId: 12,
            codigo: 'P-012',
            nombre: 'Pata muslo',
            tipoProductoId: 1,
            stockActual: 4,
            unidadVenta: 'KILOS',
            tipoReposicion: 'stockMinimo',
            stockMinimo: 8,
            estado: 'STOCK_CRITICO'
          }
        ],
        count: 3,
        page: 1,
        limit: 500,
        totalPaginas: 1
      }),
      obtenerValorizacionInventario: jest.fn().mockResolvedValue({
        valorTotal: 250000,
        cantidadProductos: 12,
        cantidadProductosConStock: 10,
        cantidadProductosStockNegativo: 1,
        detallePorProducto: [],
        porTipoProducto: [{ tipoProductoId: 1, cantidadProductos: 12, valorInventario: 250000 }]
      }),
      obtenerValorizacionPorTipoProducto: jest.fn().mockResolvedValue([
        { tipoProductoId: 1, cantidadProductos: 12, valorInventario: 250000 }
      ]),
      obtenerProductosSinMovimiento: jest.fn().mockResolvedValue({ rows: [{ productoId: 20, nombre: 'Patas' }] }),
      obtenerCoberturaStock: jest.fn().mockResolvedValue({
        rows: [
          {
            productoId: 15,
            codigo: 'P-015',
            nombre: 'Alitas',
            tipoProductoId: 1,
            stockActual: 6,
            unidadVenta: 'KILOS',
            tipoReposicion: 'semanal',
            stockMinimo: null,
            estado: 'STOCK_NORMAL',
            consumoPeriodo: 84,
            consumoDiarioPromedio: 3,
            diasCobertura: 2,
            riesgoQuiebre: true
          }
        ],
        count: 1,
        page: 1,
        limit: 50,
        totalPaginas: 1
      }),
      obtenerEvolucionMovimientos: jest.fn().mockResolvedValue([
        {
          fecha: '2026-11-01',
          ingresos: 120,
          egresos: 85,
          cantidadMovimientosIngreso: 3,
          cantidadMovimientosEgreso: 14
        }
      ])
    },
    compras: {
      obtenerResumenCompras: jest.fn().mockResolvedValue({
        cantidadCompras: 5,
        importeTotal: 450000,
        promedioPorCompra: 90000,
        comprasPendientesRecepcion: 1,
        comprasRecibidas: 4,
        comprasPagadas: 3,
        comprasAcuenta: 2
      }),
      obtenerEvolucionCompras: jest.fn().mockResolvedValue([
        { fecha: '2026-11-02', cantidadCompras: 2, importeTotal: 180000 }
      ]),
      obtenerComprasPorProveedor: jest.fn().mockResolvedValue([
        {
          proveedorId: 5,
          proveedor: 'Avícola del Sur',
          cantidadCompras: 5,
          importeTotal: 450000,
          porcentajeDelGasto: 100
        }
      ]),
      obtenerProductosMasComprados: jest.fn().mockResolvedValue([
        {
          productoId: 10,
          producto: 'Pollo entero',
          unidad: 'KILOS',
          cantidadTotal: 300,
          importeTotal: 360000,
          cantidadCompras: 4
        },
        {
          productoId: 11,
          producto: 'Suprema',
          unidad: 'KILOS',
          cantidadTotal: 50,
          importeTotal: 90000,
          cantidadCompras: 2
        }
      ]),
      obtenerEvolucionCostosAdquisicion: jest.fn().mockResolvedValue([
        {
          productoId: 10,
          producto: 'Pollo entero',
          unidad: 'KILOS',
          fecha: new Date('2026-11-01T10:00:00.000Z'),
          importeUnitario: 1100,
          variacionPorcentual: null
        },
        {
          productoId: 10,
          producto: 'Pollo entero',
          unidad: 'KILOS',
          fecha: new Date('2026-11-10T10:00:00.000Z'),
          importeUnitario: 1210,
          variacionPorcentual: 10
        },
        {
          productoId: 11,
          producto: 'Suprema',
          unidad: 'KILOS',
          fecha: new Date('2026-11-10T10:00:00.000Z'),
          importeUnitario: 2500,
          variacionPorcentual: null
        }
      ]),
      obtenerCumplimientoPedidos: jest.fn().mockResolvedValue([
        {
          pedidoId: 1,
          compraId: 2,
          proveedorId: 5,
          proveedor: 'Avícola del Sur',
          fechaPedido: new Date('2026-11-01T08:00:00.000Z'),
          fechaCompra: new Date('2026-11-01T15:00:00.000Z'),
          detalles: [],
          cantidadProductosComparables: 2,
          porcentajeCumplimientoGeneral: 96.5
        }
      ])
    },
    proveedores: {
      obtenerResumenProveedores: jest.fn().mockResolvedValue({
        cantidadProveedores: 3,
        cantidadProveedoresConCuentaCorriente: 2,
        cantidadProveedoresConDeuda: 1,
        deudaTotal: 85000,
        pagosRegistrados: 4,
        importePagosRegistrados: 200000,
        importeAplicadoADeudas: 200000,
        importePendienteDeAplicacion: 0
      }),
      obtenerDeudaPorProveedor: jest.fn().mockResolvedValue([
        {
          proveedorId: 5,
          proveedor: 'Avícola del Sur',
          cantidadCuentasPendientes: 2,
          deudaPendiente: 85000
        }
      ])
    },
    ventas: {
      obtenerIndicadoresVentas: jest.fn().mockResolvedValue({
        resumen: {
          cantidadVentas: 40,
          facturacionTotal: 620000,
          ticketPromedio: 15500,
          unidadesProductoVendidas: 210,
          ofertasVendidas: 15,
          lineasProductoVendidas: 90,
          lineasOfertaVendidas: 15,
          promedioUnidadesProductoPorVenta: 5.25,
          promedioOfertasPorVenta: 0.375,
          unidadesVendidas: 210,
          lineasVendidas: 105,
          promedioUnidadesPorVenta: 5.25
        },
        facturacionDiaria: [],
        mejorDia: null,
        peorDia: null,
        facturacionPorHora: [],
        productosMasVendidos: [],
        ofertasMasVendidas: [],
        comparacion: null
      })
    },
    rentabilidad: {
      obtenerResumenRentabilidad: jest.fn().mockResolvedValue({
        ingresos: 620000,
        costo: 430000,
        margenBruto: 190000,
        margenPorcentual: 30.65,
        cantidadVentas: 40,
        cantidadProductos: 90,
        cantidadOfertas: 15,
        lineasSinCostoHistorico: 0
      }),
      obtenerRentabilidadPorProducto: jest.fn().mockResolvedValue([
        {
          productoId: 10,
          nombre: 'Pollo entero',
          cantidadVendida: 120,
          ingresos: 300000,
          costo: 210000,
          margenBruto: 90000,
          margenPorcentual: 30,
          lineasSinCostoHistorico: 0
        }
      ]),
      obtenerEvolucionRentabilidad: jest.fn().mockResolvedValue([
        {
          fecha: '2026-11-05',
          ingresos: 620000,
          costo: 430000,
          margenBruto: 190000,
          margenPorcentual: 30.65,
          lineasSinCostoHistorico: 0
        }
      ])
    },
    estadisticas: {
      obtenerRiesgoQuiebreStock: jest.fn().mockResolvedValue([
        // Producto 11 ya está SIN_STOCK, no debe duplicar alerta
        {
          productoId: 11,
          codigo: 'P-011',
          producto: 'Suprema',
          unidadVenta: 'KILOS',
          tipoReposicion: 'diario',
          stockActual: 0,
          consumoUltimos60Dias: 120,
          consumoDiarioPromedio: 2,
          diasCobertura: 0,
          diasUmbralRiesgo: 1,
          riesgoQuiebre: true
        },
        // Producto 15 tiene cobertura baja y stock > 0
        {
          productoId: 15,
          codigo: 'P-015',
          producto: 'Alitas',
          unidadVenta: 'KILOS',
          tipoReposicion: 'semanal',
          stockActual: 3,
          consumoUltimos60Dias: 120,
          consumoDiarioPromedio: 2,
          diasCobertura: 1.5,
          diasUmbralRiesgo: 7,
          riesgoQuiebre: true
        }
      ]),
      obtenerEstadisticasRecepciones: jest.fn().mockResolvedValue({
        cantidadRecepciones: 6,
        cantidadRecepcionesCompletas: 4,
        cantidadRecepcionesConDiferencias: 2,
        porcentajeRecepcionesCompletas: 66.67,
        porcentajeRecepcionesConDiferencias: 33.33,
        cantidadRecepcionesConPedido: 6,
        cantidadTiemposValidos: 6,
        cantidadTiemposInvalidos: 0,
        tiempoPromedioHoras: 5.4,
        tiempoPromedioDias: 0.23
      }),
      obtenerProductosVendidosJuntos: jest.fn().mockResolvedValue([
        {
          productoId: 10,
          producto: 'Pollo entero',
          productoAcompananteId: 12,
          productoAcompanante: 'Pata muslo',
          ventasConProducto: 20,
          ventasJuntas: 8,
          porcentajeVentasJuntas: 40,
          porcentajeSobreTotalVentas: 20
        }
      ])
    }
  };
}

describe('Sprint 6 - Balanza, Alertas y Reportes (US 44, US 45, US 46, US 47)', () => {
  let repoMock: ReturnType<typeof crearReportesRepositoryMock>;
  let alertaService: AlertaService;

  beforeEach(() => {
    reiniciarBalanza();

    repoMock = crearReportesRepositoryMock();
    alertaService = new AlertaService(repoMock as unknown as ReportesRepository);

    configurarDependenciasReportes({
      reportesRepository: repoMock as unknown as ReportesRepository,
      alertaService
    });

    ProductoModel.findAndCountAll.mockResolvedValue({
      rows: [
        { id: 10, nombre: 'Pollo entero', unidadVenta: 'KILOS', costoActual: '1200.00' },
        { id: 11, nombre: 'Suprema', unidadVenta: 'KILOS', costoActual: '2500.00' },
        { id: 20, nombre: 'Maple huevos', unidadVenta: 'UNIDADES', costoActual: '3000.00' }
      ],
      count: 3
    } as never);

    MovimientoStockModel.findAndCountAll.mockResolvedValue({
      rows: [
        {
          id: 1,
          productoId: 10,
          fechaHora: new Date(),
          tipo: 'EGRESO',
          cantMovimiento: 18.5,
          motivo: 'DESP:53fabc20-051f-4b13-9f51-01103abc1a35:E Trozado diario',
          ventaId: null
        },
        {
          id: 2,
          productoId: 10,
          fechaHora: new Date(),
          tipo: 'EGRESO',
          cantMovimiento: 1.5,
          motivo: 'DESP:53fabc20-051f-4b13-9f51-01103abc1a35:M Merma de desposte',
          ventaId: null
        },
        {
          id: 3,
          productoId: 11,
          fechaHora: new Date(),
          tipo: 'EGRESO',
          cantMovimiento: 2,
          motivo: 'VENCIMIENTO: Lote vencido en cámara',
          ventaId: null
        },
        {
          id: 4,
          productoId: 20,
          fechaHora: new Date(),
          tipo: 'EGRESO',
          cantMovimiento: 3,
          motivo: 'ROTURA: Maples dañados en traslado',
          ventaId: null
        }
      ],
      count: 4
    } as never);
  });

  describe('US 44 - Balanza (/api/balanza)', () => {
    it('GET /api/balanza/estado devuelve el estado inicial conectado y estable', async () => {
      const res = crearRes();
      await getEstadoBalanza(crearReq(), res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          peso: 2.45,
          pesoBruto: 2.45,
          pesoNeto: 2.45,
          tara: 0,
          unidad: 'kg',
          estable: true,
          conectada: true,
          modo: 'SERIE_LOCAL',
          puerto: 'COM1',
          baudRate: 9600
        })
      );
    });

    it('POST /api/balanza/simular coloca un peso en la balanza y POST /api/balanza/tara descuenta la tara', async () => {
      const simRes = crearRes();
      await postSimularBalanza(
        crearReq({ body: { pesoBruto: 3.75, estable: true } }),
        simRes
      );

      expect(simRes.status).toHaveBeenCalledWith(200);
      expect(simRes.json).toHaveBeenCalledWith(
        expect.objectContaining({
          peso: 3.75,
          pesoBruto: 3.75,
          tara: 0,
          modo: 'SIMULADO',
          estable: true
        })
      );

      const taraRes = crearRes();
      await postTaraBalanza(crearReq({ body: { tara: 0.25 } }), taraRes);

      expect(taraRes.status).toHaveBeenCalledWith(200);
      expect(taraRes.json).toHaveBeenCalledWith(
        expect.objectContaining({
          peso: 3.5,
          pesoNeto: 3.5,
          pesoBruto: 3.75,
          tara: 0.25
        })
      );

      // Si se envía tara vacía, toma el pesoBruto actual (puesta a cero)
      const zeroRes = crearRes();
      await postTaraBalanza(crearReq({ body: {} }), zeroRes);
      expect(zeroRes.status).toHaveBeenCalledWith(200);
      expect(zeroRes.json).toHaveBeenCalledWith(
        expect.objectContaining({
          peso: 0,
          tara: 3.75
        })
      );
    });

    it('GET /api/balanza/peso permite leer el peso actual o fijarlo por query y valida rangos', async () => {
      const res = crearRes();
      await getPesoBalanza(crearReq({ query: { peso: '1.825' } }), res);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          peso: 1.825,
          unidad: 'kg'
        })
      );

      const invalido = crearRes();
      await getPesoBalanza(crearReq({ query: { peso: '-2' } }), invalido);
      expect(invalido.status).toHaveBeenCalledWith(400);
      expect(invalido.json).toHaveBeenCalledWith({
        message: 'El campo peso debe estar entre 0 y 500 kg.'
      });
    });
  });

  describe('US 45 - AlertaService y GET /api/reportes/inventario', () => {
    it('genera alertas deduplicadas, evita duplicar productos sin stock en cobertura y ordena por severidad', async () => {
      const resultado = await alertaService.obtenerAlertasActivas();

      expect(resultado.resumen).toEqual({
        total: 6,
        criticas: 2,
        altas: 3,
        medias: 1,
        bajas: 0
      });

      const ids = resultado.alertas.map(a => a.id);
      expect(ids).toContain('STOCK:STOCK_NEGATIVO:10');
      expect(ids).toContain('STOCK:SIN_STOCK:11');
      expect(ids).toContain('STOCK:STOCK_CRITICO:12');
      expect(ids).toContain('COBERTURA:RIESGO_QUIEBRE:15');
      expect(ids).not.toContain('COBERTURA:RIESGO_QUIEBRE:11');
      expect(ids).toContain('PROVEEDOR:DEUDA_PROVEEDOR:5');
      expect(ids).toContain('RECEPCION:DIFERENCIA_RECEPCION:MES');

      expect(resultado.alertas[0]?.severidad).toBe('CRITICA');
      expect(resultado.alertas[1]?.severidad).toBe('CRITICA');
      expect(resultado.alertas[resultado.alertas.length - 1]?.severidad).toBe('MEDIA');
    });

    it('GET /api/reportes/inventario y GET /api/reportes/alertas devuelven inventario y alertas', async () => {
      const res = crearRes();
      await getReporteInventario(crearReq({ query: { periodo: 'MES' } }), res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          resumenStock: expect.objectContaining({ cantidadProductos: 12 }),
          valorizacion: expect.objectContaining({ valorTotal: 250000 }),
          valorizacionPorTipo: expect.any(Array),
          cobertura: expect.objectContaining({ count: 1, datos: [expect.objectContaining({ consumoTotalPeriodo: 84 })] }),
          productosSinMovimiento: [expect.objectContaining({ productoId: 20 })],
          riesgoQuiebre: expect.any(Array),
          evolucionMovimientos: expect.any(Array),
          alertas: expect.objectContaining({
            resumen: expect.objectContaining({ total: 6 })
          })
        })
      );

      const resAlertas = crearRes();
      await getAlertas(crearReq(), resAlertas);
      expect(resAlertas.status).toHaveBeenCalledWith(200);
      expect(resAlertas.json).toHaveBeenCalledWith(
        expect.objectContaining({
          resumen: expect.objectContaining({ total: 6 })
        })
      );
    });
  });

  describe('US 46 - Reporte de compras y evolución de costos (GET /api/reportes/compras)', () => {
    it('devuelve compras, proveedores, recepciones y filtra evolución de costos por productoId y límite', async () => {
      const res = crearRes();
      await getReporteCompras(
        crearReq({
          query: {
            periodo: 'TRIMESTRE',
            proveedorId: '5',
            productoId: '10',
            limite: '1'
          }
        }),
        res
      );

      expect(res.status).toHaveBeenCalledWith(200);
      expect(repoMock.compras.obtenerResumenCompras).toHaveBeenCalledWith(
        expect.objectContaining({ periodo: 'TRIMESTRE', proveedorId: 5 })
      );
      const body = res.json.mock.calls[0]?.[0];
      expect(body.productosMasComprados).toHaveLength(1);
      expect(repoMock.estadisticas.obtenerEstadisticasRecepciones).toHaveBeenCalledWith(expect.objectContaining({ proveedorId: 5 }));
      expect(body.cumplimientoPedidos[0]).toMatchObject({ proveedorId: 5, cantidadPedidos: 1, porcentajeCumplimientoGlobal: 96.5 });
      expect(body.evolucionCostos[0].costoUnitario).toBe(body.evolucionCostos[0].importeUnitario);
      expect(body.evolucionCostos).toHaveLength(2);
      expect(
        body.evolucionCostos.every((c: { productoId: number }) => c.productoId === 10)
      ).toBe(true);
      expect(body.resumenProveedores.deudaTotal).toBe(85000);
      expect(body.recepciones.cantidadRecepcionesConDiferencias).toBe(2);
    });
  });

  describe('US 47 - Estadísticas de ventas, rentabilidad y mermas (GET /api/reportes/ventas-mermas)', () => {
    it('clasifica correctamente motivos de merma e ignora el egreso de transformación de desposte (:E)', async () => {
      expect(clasificarMotivoMerma('DESP:123:E Pollo a trozar')).toBeNull();
      expect(clasificarMotivoMerma('DESP:123:M Merma por desposte')).toBe('MERMA_DESPOSTE');
      expect(clasificarMotivoMerma('MERMA: Limpieza de cámara')).toBe('MERMA_OPERATIVA');
      expect(clasificarMotivoMerma('PERDIDA: Extravío')).toBe('PERDIDA');
      expect(clasificarMotivoMerma('VENCIMIENTO: Vencido')).toBe('VENCIMIENTO');
      expect(clasificarMotivoMerma('ROTURA: Envase roto')).toBe('ROTURA');
      expect(clasificarMotivoMerma('AJUSTE_NEGATIVO: Diferencia conteo')).toBe('AJUSTE_NEGATIVO');

      const mermas = await obtenerEstadisticasMermas({ periodo: 'MES' });

      // Movimiento 1 (:E) se ignora; quedan movimientos 2 (1.5 kg * 1200 = 1800), 3 (2 kg * 2500 = 5000) y 4 (3 u * 3000 = 9000)
      expect(mermas.totalMovimientos).toBe(3);
      expect(mermas.totalKilosPerdidos).toBe(3.5);
      expect(mermas.totalUnidadesPerdidas).toBe(3);
      expect(mermas.costoTotalEstimado).toBe(15800);
      expect(mermas.porCategoria).toHaveLength(3);
      expect(mermas.rankingProductos[0]).toEqual(
        expect.objectContaining({
          productoId: 20,
          nombre: 'Maple huevos',
          cantidadPerdida: 3,
          costoEstimado: 9000
        })
      );
    });

    it('GET /api/reportes/ventas-mermas consolida indicadores de ventas, rentabilidad, productos vendidos juntos y mermas', async () => {
      const res = crearRes();
      await getReporteVentasMermas(
        crearReq({
          query: {
            periodo: 'MES',
            compararCon: 'PERIODO_ANTERIOR',
            limite: '5'
          }
        }),
        res
      );

      expect(res.status).toHaveBeenCalledWith(200);
      expect(repoMock.ventas.obtenerIndicadoresVentas).toHaveBeenCalledWith(
        expect.objectContaining({
          periodo: 'MES',
          compararCon: 'PERIODO_ANTERIOR'
        }),
        5
      );
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          ventas: expect.objectContaining({
            resumen: expect.objectContaining({ facturacionTotal: 620000 })
          }),
          rentabilidadResumen: expect.objectContaining({ margenBruto: 190000 }),
          rentabilidadPorProducto: expect.any(Array),
          rentabilidadEvolucion: expect.any(Array),
          productosVendidosJuntos: expect.any(Array),
          mermas: expect.objectContaining({
            totalMovimientos: 3,
            totalKilosPerdidos: 3.5,
            totalUnidadesPerdidas: 3,
            costoTotalEstimado: 15800
          })
        })
      );
    });

    it('rechaza parámetros de filtro inválidos con status 400', async () => {
      expect(() => parsearFiltrosReporte({ periodo: 'BIMESTRE' })).toThrow(
        'El período debe ser DIA, SEMANA, MES, TRIMESTRE o ANIO.'
      );

      const res = crearRes();
      await getReporteVentasMermas(
        crearReq({
          query: {
            desde: '2026-11-20',
            hasta: '2026-11-01'
          }
        }),
        res
      );
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        message: 'La fecha desde no puede ser posterior a la fecha hasta.'
      });
    });
  });
});
