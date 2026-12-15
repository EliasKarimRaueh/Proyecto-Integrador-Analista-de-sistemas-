import { afterEach, expect, it } from '@jest/globals';
import ReportesRepository from 'polleria-database/repositories/reportesRepository';
import PedidoRepository from 'polleria-database/repositories/pedidoRepository';
import CompraRepository from 'polleria-database/repositories/compraRepository';
import RecepcionRepository from 'polleria-database/repositories/recepcionRepository';
import type Pedido from 'polleria-database/models/Pedido';
import type Compra from 'polleria-database/models/Compra';
import type Recepcion from 'polleria-database/models/Recepcion';

afterEach(() => { jest.restoreAllMocks(); });

it('compara cantidades base sin volver a convertir y evita compensar faltantes con excedentes', async () => {
  const compra = {
    id: 1, proveedorId: 5, pedidoId: 2, fechaHora: new Date(),
    recepcion: { detalles: [{ productoId: 10, cantidadBase: 24 }, { productoId: 11, cantidadBase: 2 }] }
  } as unknown as Compra;
  jest.spyOn(CompraRepository.prototype, 'listarConFiltros').mockResolvedValue({ count: 1, rows: [compra] });
  jest.spyOn(CompraRepository.prototype, 'buscarDetalleCompleto').mockResolvedValue(compra);
  jest.spyOn(PedidoRepository.prototype, 'findPedidoConDetalles').mockResolvedValue({
    id: 2, fechaHora: new Date(), detalles: [
      { productoId: 10, cantidad: 20, factorConversion: 10 },
      { productoId: 11, cantidad: 4, factorConversion: null }
    ]
  } as unknown as Pedido);
  const [pedido] = await new ReportesRepository().compras.obtenerCumplimientoPedidos();
  expect(pedido?.porcentajeCumplimientoGeneral).toBe(75);
  expect(pedido?.detalles.map(d => d.porcentajeCumplimiento)).toEqual([100, 50]);
});

it('ordena los tiempos por proveedor y descarta demoras negativas', async () => {
  const rows = [[1, 12], [1, 8], [2, 3], [2, -1]].map(([id, horas]) => ({
    proveedorId: id, pedidoId: id, conformidad: 'COMPLETA', fechaHora: new Date(Number(horas) * 3600000),
    get: () => ({ nombre: String(id) })
  })) as unknown as Recepcion[];
  const listar = jest.spyOn(RecepcionRepository.prototype, 'listar').mockResolvedValue({ count: rows.length, rows });
  jest.spyOn(PedidoRepository.prototype, 'findPedidoConDetalles').mockResolvedValue({ fechaHora: new Date(0) } as Pedido);
  const repo = new ReportesRepository().estadisticas;
  const resultado = await repo.obtenerEstadisticasRecepciones();
  expect(resultado.entregasPorProveedor).toMatchObject([
    { proveedorId: 2, cantidad: 1, promedioHoras: 3 },
    { proveedorId: 1, cantidad: 2, promedioHoras: 10 }
  ]);
  listar.mockResolvedValue({ count: 2, rows: rows.slice(0, 2) });
  const filtrado = await repo.obtenerEstadisticasRecepciones({ proveedorId: 1 });
  expect(listar.mock.calls.at(-1)?.[0]?.proveedorId).toBe(1);
  expect(filtrado.cantidadRecepciones).toBe(2);
});
