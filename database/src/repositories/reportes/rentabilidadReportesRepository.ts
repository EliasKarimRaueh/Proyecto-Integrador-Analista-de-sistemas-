
import type { Transaction } from 'sequelize';

import Venta from '../../models/Venta.js';
import DetalleVenta from '../../models/DetalleVenta.js';
import Compra from '../../models/Compra.js';
import DetalleCompra from '../../models/DetalleCompra.js';
import Producto from '../../models/Producto.js';

import VentaRepository from '../ventaRepository.js';
import CompraRepository from '../compraRepository.js';
import ProductoRepository from '../productoRepository.js';
import DetalleCompraRepository from '../detalleCompraRepository.js';
import MovimientoStockRepository from '../movimientoStockRepository.js';
import CuentaProveedorRepository from '../cuentaProveedorRepository.js';
import OfertaProductoRepository from '../ofertaProductoRepository.js';

import type { FiltrosPeriodo } from '../../types/reportes.types.js';
import { obtenerRangoFechas } from './utils/filtrosReportes.js';

// =====================================================
// TIPOS
// =====================================================

interface RegistroVenta {
    venta: Venta;
    detalles: DetalleVenta[];
}

interface CompraHistorica {
    compra: Compra;
    detalle: DetalleCompra;
}

interface CostoUnitarioHistorico {
    disponible: boolean;
    costoUnitario: number | null;
    fechaCompra: Date | null;
}

interface LineaRentabilidad {
    ventaId: number;
    fechaVenta: Date;
    numeroItem: number;
    nombre: string;
    productoId: number | null;
    ofertaId: number | null;
    cantidad: number;
    ingresos: number;
    costo: number | null;
    margenBruto: number | null;
    margenPorcentual: number | null;
    costoDisponible: boolean;
}

interface ResumenRentabilidad {
    ingresos: number;
    costo: number;
    margenBruto: number;
    margenPorcentual: number;
    cantidadVentas: number;
    cantidadProductos: number;
    cantidadOfertas: number;
    lineasSinCostoHistorico: number;
}

interface RentabilidadProducto {
    productoId: number;
    nombre: string;
    cantidadVendida: number;
    ingresos: number;
    costo: number | null;
    margenBruto: number | null;
    margenPorcentual: number | null;
    lineasSinCostoHistorico: number;
}

interface RentabilidadOferta {
    ofertaId: number;
    nombre: string;
    cantidadVendida: number;
    ingresos: number;
    costo: number | null;
    margenBruto: number | null;
    margenPorcentual: number | null;
    lineasSinCostoHistorico: number;
}

interface RentabilidadTipoProducto {
    tipoProductoId: number;
    cantidadVendida: number;
    ingresos: number;
    costo: number | null;
    margenBruto: number | null;
    margenPorcentual: number | null;
}

interface EvolucionRentabilidad {
    fecha: string;
    ingresos: number;
    costo: number | null;
    margenBruto: number | null;
    margenPorcentual: number | null;
    lineasSinCostoHistorico: number;
}

// =====================================================
// REPOSITORIO
// =====================================================

class RentabilidadReportesRepository {

    private ventaRepository: VentaRepository;
    private compraRepository: CompraRepository;
    private productoRepository: ProductoRepository;
    private detalleCompraRepository: DetalleCompraRepository;
    private ofertaProductoRepository: OfertaProductoRepository;

    constructor() {

        this.ventaRepository = new VentaRepository();

        this.productoRepository = new ProductoRepository();

        this.detalleCompraRepository =
            new DetalleCompraRepository(this.productoRepository);

        this.compraRepository = new CompraRepository(
            this.detalleCompraRepository,
            new MovimientoStockRepository(),
            new CuentaProveedorRepository(),
            this.productoRepository
        );

        this.ofertaProductoRepository =
            new OfertaProductoRepository();
    }

    // =================================================
    // UTILIDADES
    // =================================================

    private numero(valor: unknown): number {

        const resultado = Number(valor);

        return Number.isFinite(resultado)
            ? resultado
            : 0;
    }

    private redondear(valor: number): number {

        return Math.round((valor + Number.EPSILON) * 100) / 100;
    }

    private obtenerFechaArgentina(fecha: Date): string {

        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Argentina/Cordoba',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).format(fecha);
    }

    private obtenerRango(filtros?: FiltrosPeriodo): {
        desde?: Date;
        hastaExclusivo?: Date;
    } {

        return obtenerRangoFechas(filtros);
    }

    private obtenerHastaInclusivo(
        hastaExclusivo?: Date
    ): Date | undefined {

        if (!hastaExclusivo) {
            return undefined;
        }

        return new Date(
            hastaExclusivo.getTime() - 1
        );
    }

    // =================================================
    // OBTENCIÓN DE VENTAS
    // =================================================

    private async obtenerTodasLasVentas(
        filtros?: FiltrosPeriodo,
        transaction?: Transaction
    ): Promise<RegistroVenta[]> {

        const rango = this.obtenerRango(filtros);

        const hasta = this.obtenerHastaInclusivo(
            rango.hastaExclusivo
        );

        const limite = 500;
        let pagina = 1;

        const ventas: RegistroVenta[] = [];

        while (true) {

            const resultado =
                await this.ventaRepository.findAllVentas(
                    pagina,
                    limite,
                    rango.desde,
                    hasta,
                    true,
                    transaction
                );

            for (const registro of resultado.rows) {

                ventas.push({
                    venta: registro.venta,
                    detalles: registro.detalles ?? []
                });
            }

            if (ventas.length >= resultado.count) {
                break;
            }

            pagina++;
        }

        return ventas;
    }

    // =================================================
    // OBTENCIÓN DE COMPRAS HISTÓRICAS
    // =================================================

    private async obtenerComprasHistoricas(
        transaction?: Transaction
    ): Promise<Map<number, CompraHistorica[]>> {

        const compras = await this.compraRepository.buscarTodas(
            'fechaHora',
            'DESC',
            transaction
        );

        const comprasPorProducto =
            new Map<number, CompraHistorica[]>();

        for (const compra of compras) {

            const detalles =
                await this.detalleCompraRepository.findAllByCompra(
                    compra.id,
                    transaction
                );

            for (const detalle of detalles) {

                const productoId = detalle.productoId;

                if (!comprasPorProducto.has(productoId)) {
                    comprasPorProducto.set(productoId, []);
                }

                comprasPorProducto.get(productoId)!.push({
                    compra,
                    detalle
                });
            }
        }

        // Se ordenan cronológicamente de más reciente a más antigua.
        for (const registros of comprasPorProducto.values()) {

            registros.sort(
                (a, b) =>
                    new Date(b.compra.fechaHora).getTime() -
                    new Date(a.compra.fechaHora).getTime()
            );
        }

        return comprasPorProducto;
    }

    // =================================================
    // COSTO HISTÓRICO UNITARIO
    // =================================================

    private obtenerCostoUnitarioHistorico(
        producto: Producto,
        fechaVenta: Date,
        compras: CompraHistorica[]
    ): CostoUnitarioHistorico {

        const fechaLimite = fechaVenta.getTime();

        const compraAnterior = compras.find(registro => {

            const fechaCompra = new Date(
                registro.compra.fechaHora
            ).getTime();

            return fechaCompra <= fechaLimite;
        });

        if (!compraAnterior) {

            return {
                disponible: false,
                costoUnitario: null,
                fechaCompra: null
            };
        }

        const detalle = compraAnterior.detalle;

        const importeUnitario = this.numero(
            detalle.importeUnitario
        );

        if (
            importeUnitario <= 0 ||
            !Number.isFinite(importeUnitario)
        ) {

            return {
                disponible: false,
                costoUnitario: null,
                fechaCompra: new Date(
                    compraAnterior.compra.fechaHora
                )
            };
        }

        // Si la compra se registró directamente en la unidad
        // de venta, el costo unitario ya está expresado
        // en la unidad que necesitamos.
        if (detalle.unidadCompra === producto.unidadVenta) {

            return {
                disponible: true,
                costoUnitario: importeUnitario,
                fechaCompra: new Date(
                    compraAnterior.compra.fechaHora
                )
            };
        }

        // Si se compró en la unidad habitual de compra,
        // convertimos el costo a la unidad de venta.
        if (detalle.unidadCompra === producto.unidadCompra) {

            const factorConversion =
                this.numero(detalle.factorConversion) > 0
                    ? this.numero(detalle.factorConversion)
                    : this.numero(producto.factorConversion);

            if (factorConversion <= 0) {

                return {
                    disponible: false,
                    costoUnitario: null,
                    fechaCompra: new Date(
                        compraAnterior.compra.fechaHora
                    )
                };
            }

            return {
                disponible: true,
                costoUnitario:
                    importeUnitario / factorConversion,
                fechaCompra: new Date(
                    compraAnterior.compra.fechaHora
                )
            };
        }

        // No se puede determinar una conversión confiable.
        return {
            disponible: false,
            costoUnitario: null,
            fechaCompra: new Date(
                compraAnterior.compra.fechaHora
            )
        };
    }

    // =================================================
    // COMPOSICIÓN DE OFERTAS
    // =================================================

    private async obtenerCostoUnitarioOferta(
        ofertaId: number,
        fechaVenta: Date,
        comprasPorProducto: Map<number, CompraHistorica[]>,
        cacheComposiciones: Map<
            number,
            Awaited<
                ReturnType<
                    OfertaProductoRepository['listarDetalleProductos']
                >
            >
        >,
        transaction?: Transaction
    ): Promise<{
        disponible: boolean;
        costoUnitario: number | null;
    }> {

        let composicion = cacheComposiciones.get(ofertaId);

        if (!composicion) {

            composicion =
                await this.ofertaProductoRepository.listarDetalleProductos(
                    ofertaId,
                    false,
                    transaction
                );

            cacheComposiciones.set(
                ofertaId,
                composicion
            );
        }

        if (composicion.length === 0) {

            return {
                disponible: false,
                costoUnitario: null
            };
        }

        let costoTotal = 0;

        for (const componente of composicion) {

            const producto = componente.producto;

            const cantidadComponente = this.numero(
                componente.relacion.cantidad
            );

            if (cantidadComponente <= 0) {

                return {
                    disponible: false,
                    costoUnitario: null
                };
            }

            const compras =
                comprasPorProducto.get(producto.id) ?? [];

            const costoHistorico =
                this.obtenerCostoUnitarioHistorico(
                    producto,
                    fechaVenta,
                    compras
                );

            if (
                !costoHistorico.disponible ||
                costoHistorico.costoUnitario === null
            ) {

                return {
                    disponible: false,
                    costoUnitario: null
                };
            }

            // Costo de cada componente según la cantidad
            // definida en la composición de la oferta.
            costoTotal +=
                cantidadComponente *
                costoHistorico.costoUnitario;
        }

        return {
            disponible: true,
            costoUnitario: this.redondear(costoTotal)
        };
    }

    // =================================================
    // GENERACIÓN DE LÍNEAS DE RENTABILIDAD
    // =================================================

    private async obtenerLineasRentabilidad(
        filtros?: FiltrosPeriodo,
        transaction?: Transaction
    ): Promise<LineaRentabilidad[]> {

        const ventas = await this.obtenerTodasLasVentas(
            filtros,
            transaction
        );

        const comprasPorProducto =
            await this.obtenerComprasHistoricas(transaction);

        const cacheComposiciones = new Map<
            number,
            Awaited<
                ReturnType<
                    OfertaProductoRepository['listarDetalleProductos']
                >
            >
        >();

        const lineas: LineaRentabilidad[] = [];

        for (const registro of ventas) {

            const fechaVenta = new Date(
                registro.venta.fechaHora
            );

            for (const detalle of registro.detalles) {

                const cantidad = this.numero(
                    detalle.cantidad
                );

                const importeUnitario = this.numero(
                    detalle.importeUnitario
                );

                const ingresos = this.redondear(
                    cantidad * importeUnitario
                );

                // =====================================
                // VENTA DE PRODUCTO INDIVIDUAL
                // =====================================

                if (detalle.productoId !== null) {

                    const producto =
                        await this.productoRepository.findById(
                            detalle.productoId,
                            transaction
                        );

                    if (!producto) {

                        lineas.push({
                            ventaId: registro.venta.id,
                            fechaVenta,
                            numeroItem: detalle.numeroItem,
                            nombre: detalle.nombre,
                            productoId: detalle.productoId,
                            ofertaId: null,
                            cantidad,
                            ingresos,
                            costo: null,
                            margenBruto: null,
                            margenPorcentual: null,
                            costoDisponible: false
                        });

                        continue;
                    }

                    const compras =
                        comprasPorProducto.get(producto.id) ?? [];

                    const costoHistorico =
                        this.obtenerCostoUnitarioHistorico(
                            producto,
                            fechaVenta,
                            compras
                        );

                    if (
                        !costoHistorico.disponible ||
                        costoHistorico.costoUnitario === null
                    ) {

                        lineas.push({
                            ventaId: registro.venta.id,
                            fechaVenta,
                            numeroItem: detalle.numeroItem,
                            nombre: detalle.nombre,
                            productoId: producto.id,
                            ofertaId: null,
                            cantidad,
                            ingresos,
                            costo: null,
                            margenBruto: null,
                            margenPorcentual: null,
                            costoDisponible: false
                        });

                        continue;
                    }

                    const costo = this.redondear(
                        cantidad *
                        costoHistorico.costoUnitario
                    );

                    const margen = this.redondear(
                        ingresos - costo
                    );

                    lineas.push({
                        ventaId: registro.venta.id,
                        fechaVenta,
                        numeroItem: detalle.numeroItem,
                        nombre: detalle.nombre,
                        productoId: producto.id,
                        ofertaId: null,
                        cantidad,
                        ingresos,
                        costo,
                        margenBruto: margen,
                        margenPorcentual:
                            ingresos > 0
                                ? this.redondear(
                                    margen / ingresos * 100
                                )
                                : null,
                        costoDisponible: true
                    });

                    continue;
                }

                // =====================================
                // VENTA DE OFERTA COMPLETA
                // =====================================

                if (detalle.ofertaId !== null) {

                    const costoUnitarioOferta =
                        await this.obtenerCostoUnitarioOferta(
                            detalle.ofertaId,
                            fechaVenta,
                            comprasPorProducto,
                            cacheComposiciones,
                            transaction
                        );

                    if (
                        !costoUnitarioOferta.disponible ||
                        costoUnitarioOferta.costoUnitario === null
                    ) {

                        lineas.push({
                            ventaId: registro.venta.id,
                            fechaVenta,
                            numeroItem: detalle.numeroItem,
                            nombre: detalle.nombre,
                            productoId: null,
                            ofertaId: detalle.ofertaId,
                            cantidad,
                            ingresos,
                            costo: null,
                            margenBruto: null,
                            margenPorcentual: null,
                            costoDisponible: false
                        });

                        continue;
                    }

                    // El costo unitario de la oferta es la suma
                    // del costo histórico de cada componente
                    // multiplicado por su cantidad en la composición.
                    //
                    // Luego se multiplica por la cantidad de ofertas
                    // vendidas en este detalle.
                    //
                    // No se distribuyen ingresos ni márgenes
                    // entre los productos componentes.

                    const costo = this.redondear(
                        cantidad *
                        costoUnitarioOferta.costoUnitario
                    );

                    const margen = this.redondear(
                        ingresos - costo
                    );

                    lineas.push({
                        ventaId: registro.venta.id,
                        fechaVenta,
                        numeroItem: detalle.numeroItem,
                        nombre: detalle.nombre,
                        productoId: null,
                        ofertaId: detalle.ofertaId,
                        cantidad,
                        ingresos,
                        costo,
                        margenBruto: margen,
                        margenPorcentual:
                            ingresos > 0
                                ? this.redondear(
                                    margen / ingresos * 100
                                )
                                : null,
                        costoDisponible: true
                    });
                }
            }
        }

        return lineas;
    }

    // =================================================
    // RESUMEN GENERAL
    // =================================================

    async obtenerResumenRentabilidad(
        filtros?: FiltrosPeriodo,
        transaction?: Transaction
    ): Promise<ResumenRentabilidad> {

        const lineas = await this.obtenerLineasRentabilidad(
            filtros,
            transaction
        );

        let ingresos = 0;
        let costo = 0;

        let cantidadProductos = 0;
        let cantidadOfertas = 0;

        let lineasSinCostoHistorico = 0;

        const ventas = new Set<number>();

        for (const linea of lineas) {

            ingresos += linea.ingresos;

            ventas.add(linea.ventaId);

            if (linea.productoId !== null) {
                cantidadProductos++;
            }

            if (linea.ofertaId !== null) {
                cantidadOfertas++;
            }

            if (linea.costoDisponible && linea.costo !== null) {

                costo += linea.costo;

            } else {

                lineasSinCostoHistorico++;
            }
        }

        const margenBruto =
            lineasSinCostoHistorico === 0
                ? ingresos - costo
                : 0;

        return {
            ingresos: this.redondear(ingresos),
            costo: this.redondear(costo),
            margenBruto: this.redondear(margenBruto),
            margenPorcentual:
                lineasSinCostoHistorico === 0 && ingresos > 0
                    ? this.redondear(
                        margenBruto / ingresos * 100
                    )
                    : 0,
            cantidadVentas: ventas.size,
            cantidadProductos,
            cantidadOfertas,
            lineasSinCostoHistorico
        };
    }

    // =================================================
    // RENTABILIDAD POR PRODUCTO
    // =================================================

    async obtenerRentabilidadPorProducto(
        filtros?: FiltrosPeriodo,
        transaction?: Transaction
    ): Promise<RentabilidadProducto[]> {

        const lineas = await this.obtenerLineasRentabilidad(
            filtros,
            transaction
        );

        const agrupados = new Map<
            number,
            RentabilidadProducto
        >();

        for (const linea of lineas) {

            // Las ofertas no se distribuyen entre sus productos.
            if (linea.productoId === null) {
                continue;
            }

            let actual = agrupados.get(linea.productoId);

            if (!actual) {

                actual = {
                    productoId: linea.productoId,
                    nombre: linea.nombre,
                    cantidadVendida: 0,
                    ingresos: 0,
                    costo: 0,
                    margenBruto: 0,
                    margenPorcentual: 0,
                    lineasSinCostoHistorico: 0
                };

                agrupados.set(linea.productoId, actual);
            }

            actual.cantidadVendida += linea.cantidad;
            actual.ingresos += linea.ingresos;

            if (
                linea.costoDisponible &&
                linea.costo !== null
            ) {

                if (actual.lineasSinCostoHistorico === 0) {

                    actual.costo =
                        (actual.costo ?? 0) + linea.costo;

                    actual.margenBruto =
                        (actual.margenBruto ?? 0) +
                        (linea.margenBruto ?? 0);
                }

            } else {

                actual.costo = null;
                actual.margenBruto = null;

                actual.lineasSinCostoHistorico++;
            }
        }

        return Array.from(agrupados.values())
            .map(item => {

                const margenDisponible =
                    item.costo !== null &&
                    item.margenBruto !== null;

                return {
                    ...item,
                    cantidadVendida: this.redondear(
                        item.cantidadVendida
                    ),
                    ingresos: this.redondear(item.ingresos),
                    costo: margenDisponible
                        ? this.redondear(item.costo!)
                        : null,
                    margenBruto: margenDisponible
                        ? this.redondear(item.margenBruto!)
                        : null,
                    margenPorcentual:
                        margenDisponible && item.ingresos > 0
                            ? this.redondear(
                                item.margenBruto! /
                                item.ingresos * 100
                            )
                            : null
                };
            })
            .sort(
                (a, b) =>
                    (b.margenBruto ?? -Infinity) -
                    (a.margenBruto ?? -Infinity)
            );
    }

    // =================================================
    // RENTABILIDAD POR TIPO DE PRODUCTO
    // =================================================

    async obtenerRentabilidadPorTipoProducto(
        filtros?: FiltrosPeriodo,
        transaction?: Transaction
    ): Promise<RentabilidadTipoProducto[]> {

        const lineas = await this.obtenerLineasRentabilidad(
            filtros,
            transaction
        );

        const productosPorId = new Map<
            number,
            Producto
        >();

        const agrupados = new Map<
            number,
            RentabilidadTipoProducto & {
                lineasSinCostoHistorico: number;
            }
        >();

        for (const linea of lineas) {

            // Las ofertas se mantienen como una unidad independiente.
            if (linea.productoId === null) {
                continue;
            }

            let producto = productosPorId.get(
                linea.productoId
            );

            if (!producto) {

                producto =
                    await this.productoRepository.findById(
                        linea.productoId,
                        transaction
                    ) ?? undefined;

                if (!producto) {
                    continue;
                }

                productosPorId.set(
                    producto.id,
                    producto
                );
            }

            const tipoProductoId = producto.tipoProductoId;

            let actual = agrupados.get(tipoProductoId);

            if (!actual) {

                actual = {
                    tipoProductoId,
                    cantidadVendida: 0,
                    ingresos: 0,
                    costo: 0,
                    margenBruto: 0,
                    margenPorcentual: 0,
                    lineasSinCostoHistorico: 0
                };

                agrupados.set(tipoProductoId, actual);
            }

            actual.cantidadVendida += linea.cantidad;
            actual.ingresos += linea.ingresos;

            if (
                linea.costoDisponible &&
                linea.costo !== null
            ) {

                if (actual.lineasSinCostoHistorico === 0) {

                    actual.costo =
                        (actual.costo ?? 0) + linea.costo;

                    actual.margenBruto =
                        (actual.margenBruto ?? 0) +
                        (linea.margenBruto ?? 0);
                }

            } else {

                actual.costo = null;
                actual.margenBruto = null;

                actual.lineasSinCostoHistorico++;
            }
        }

        return Array.from(agrupados.values())
            .map(item => {

                const disponible =
                    item.costo !== null &&
                    item.margenBruto !== null;

                return {
                    tipoProductoId: item.tipoProductoId,
                    cantidadVendida: this.redondear(
                        item.cantidadVendida
                    ),
                    ingresos: this.redondear(item.ingresos),
                    costo: disponible
                        ? this.redondear(item.costo!)
                        : null,
                    margenBruto: disponible
                        ? this.redondear(item.margenBruto!)
                        : null,
                    margenPorcentual:
                        disponible && item.ingresos > 0
                            ? this.redondear(
                                item.margenBruto! /
                                item.ingresos * 100
                            )
                            : null
                };
            })
            .sort(
                (a, b) =>
                    (b.margenBruto ?? -Infinity) -
                    (a.margenBruto ?? -Infinity)
            );
    }

    // =================================================
    // RENTABILIDAD GLOBAL DE OFERTAS
    // =================================================

    async obtenerRentabilidadOfertas(
        filtros?: FiltrosPeriodo,
        transaction?: Transaction
    ): Promise<RentabilidadOferta[]> {

        const lineas = await this.obtenerLineasRentabilidad(
            filtros,
            transaction
        );

        const agrupados = new Map<
            number,
            RentabilidadOferta
        >();

        for (const linea of lineas) {

            if (linea.ofertaId === null) {
                continue;
            }

            let actual = agrupados.get(linea.ofertaId);

            if (!actual) {

                actual = {
                    ofertaId: linea.ofertaId,
                    nombre: linea.nombre,
                    cantidadVendida: 0,
                    ingresos: 0,
                    costo: 0,
                    margenBruto: 0,
                    margenPorcentual: 0,
                    lineasSinCostoHistorico: 0
                };

                agrupados.set(linea.ofertaId, actual);
            }

            actual.cantidadVendida += linea.cantidad;
            actual.ingresos += linea.ingresos;

            if (
                linea.costoDisponible &&
                linea.costo !== null
            ) {

                if (actual.lineasSinCostoHistorico === 0) {

                    actual.costo =
                        (actual.costo ?? 0) + linea.costo;

                    actual.margenBruto =
                        (actual.margenBruto ?? 0) +
                        (linea.margenBruto ?? 0);
                }

            } else {

                actual.costo = null;
                actual.margenBruto = null;

                actual.lineasSinCostoHistorico++;
            }
        }

        return Array.from(agrupados.values())
            .map(item => {

                const disponible =
                    item.costo !== null &&
                    item.margenBruto !== null;

                return {
                    ...item,
                    cantidadVendida: this.redondear(
                        item.cantidadVendida
                    ),
                    ingresos: this.redondear(item.ingresos),
                    costo: disponible
                        ? this.redondear(item.costo!)
                        : null,
                    margenBruto: disponible
                        ? this.redondear(item.margenBruto!)
                        : null,
                    margenPorcentual:
                        disponible && item.ingresos > 0
                            ? this.redondear(
                                item.margenBruto! /
                                item.ingresos * 100
                            )
                            : null
                };
            })
            .sort(
                (a, b) =>
                    (b.margenBruto ?? -Infinity) -
                    (a.margenBruto ?? -Infinity)
            );
    }

    // =================================================
    // EVOLUCIÓN DE RENTABILIDAD
    // =================================================

    async obtenerEvolucionRentabilidad(
        filtros?: FiltrosPeriodo,
        transaction?: Transaction
    ): Promise<EvolucionRentabilidad[]> {

        const lineas = await this.obtenerLineasRentabilidad(
            filtros,
            transaction
        );

        const agrupados = new Map<
            string,
            {
                ingresos: number;
                costo: number;
                lineasSinCostoHistorico: number;
            }
        >();

        for (const linea of lineas) {

            const fecha = this.obtenerFechaArgentina(
                linea.fechaVenta
            );

            let actual = agrupados.get(fecha);

            if (!actual) {

                actual = {
                    ingresos: 0,
                    costo: 0,
                    lineasSinCostoHistorico: 0
                };

                agrupados.set(fecha, actual);
            }

            actual.ingresos += linea.ingresos;

            if (
                linea.costoDisponible &&
                linea.costo !== null
            ) {

                actual.costo += linea.costo;

            } else {

                actual.lineasSinCostoHistorico++;
            }
        }

        return Array.from(agrupados.entries())
            .map(([fecha, item]) => {

                const margenDisponible =
                    item.lineasSinCostoHistorico === 0;

                const margenBruto = margenDisponible
                    ? item.ingresos - item.costo
                    : null;

                return {
                    fecha,
                    ingresos: this.redondear(item.ingresos),
                    costo: margenDisponible
                        ? this.redondear(item.costo)
                        : null,
                    margenBruto:
                        margenBruto !== null
                            ? this.redondear(margenBruto)
                            : null,
                    margenPorcentual:
                        margenBruto !== null &&
                        item.ingresos > 0
                            ? this.redondear(
                                margenBruto /
                                item.ingresos * 100
                            )
                            : null,
                    lineasSinCostoHistorico:
                        item.lineasSinCostoHistorico
                };
            })
            .sort(
                (a, b) =>
                    a.fecha.localeCompare(b.fecha)
            );
    }

    // =================================================
    // PRODUCTOS CON MARGEN BAJO
    // =================================================

    async obtenerProductosConMargenBajo(
        margenMaximo: number,
        filtros?: FiltrosPeriodo,
        transaction?: Transaction
    ): Promise<RentabilidadProducto[]> {

        if (
            !Number.isFinite(margenMaximo) ||
            margenMaximo < 0
        ) {
            throw new Error(
                'El margen máximo debe ser un número mayor o igual a cero.'
            );
        }

        const productos =
            await this.obtenerRentabilidadPorProducto(
                filtros,
                transaction
            );

        return productos.filter(producto => {

            if (producto.margenPorcentual === null) {
                return false;
            }

            return producto.margenPorcentual <= margenMaximo;
        });
    }
}

export default RentabilidadReportesRepository;
