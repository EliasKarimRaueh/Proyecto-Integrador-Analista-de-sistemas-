
import type { Transaction } from 'sequelize';

import Proveedor from '../../models/Proveedor.js';
import Compra from '../../models/Compra.js';
import CuentaProveedor from '../../models/CuentaProveedor.js';
import Pago from '../../models/Pago.js';
import PagoPorCuenta from '../../models/PagoPorCuenta.js';

import ProveedorRepository from '../proveedorRepository.js';
import PagoRepository from '../pagoRepository.js';
import PagoPorCuentaRepository from '../pagoPorCuentaRepository.js';

import type { FiltrosPeriodo } from '../../types/reportes.types.js';
import { obtenerRangoFechas } from './utils/filtrosReportes.js';

interface FiltrosProveedoresReporte extends FiltrosPeriodo {
    proveedorId?: number;
}

interface ResumenProveedoresReporte {
    cantidadProveedores: number;
    cantidadProveedoresConCuentaCorriente: number;
    cantidadProveedoresConDeuda: number;
    deudaTotal: number;
    pagosRegistrados: number;
    importePagosRegistrados: number;
    importeAplicadoADeudas: number;
    importePendienteDeAplicacion: number;
}

interface DeudaProveedorReporte {
    proveedorId: number;
    proveedor: string;
    cantidadCuentasPendientes: number;
    deudaPendiente: number;
}

interface PagosProveedorReporte {
    proveedorId: number;
    proveedor: string;
    cantidadPagos: number;
    importeRegistrado: number;
    importeAplicado: number;
    importePendienteDeAplicacion: number;
}

interface EvolucionPagosProveedorReporte {
    fecha: string;
    cantidadPagos: number;
    importeRegistrado: number;
    importeAplicado: number;
}

interface ConcentracionGastoProveedorReporte {
    proveedorId: number;
    proveedor: string;
    cantidadCompras: number;
    importeCompras: number;
    porcentajeDelGasto: number;
}

class ProveedoresReportesRepository {
    private proveedorRepository: ProveedorRepository;
    private pagoRepository: PagoRepository;
    private pagoPorCuentaRepository: PagoPorCuentaRepository;

    constructor() {
        this.proveedorRepository = new ProveedorRepository();
        this.pagoRepository = new PagoRepository();
        this.pagoPorCuentaRepository = new PagoPorCuentaRepository();
    }

    // =====================================================
    // UTILIDADES
    // =====================================================

    private redondear(valor: number, decimales = 2): number {
        return Number(valor.toFixed(decimales));
    }

    private numero(valor: unknown): number {
        const resultado = Number(valor);
        return Number.isFinite(resultado) ? resultado : 0;
    }

    private obtenerFechaArgentina(fecha: Date): string {
        const partes = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Argentina/Cordoba',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).formatToParts(fecha);

        const anio = partes.find(p => p.type === 'year')?.value;
        const mes = partes.find(p => p.type === 'month')?.value;
        const dia = partes.find(p => p.type === 'day')?.value;

        return `${anio}-${mes}-${dia}`;
    }

    private estaDentroDelPeriodo(
        fecha: Date,
        filtros: FiltrosProveedoresReporte
    ): boolean {
        const rango = obtenerRangoFechas(filtros);
        const instante = fecha.getTime();

        if (rango.desde && instante < rango.desde.getTime()) {
            return false;
        }

        if (
            rango.hastaExclusivo &&
            instante >= rango.hastaExclusivo.getTime()
        ) {
            return false;
        }

        return true;
    }

    private async obtenerProveedores(
        filtros: FiltrosProveedoresReporte,
        transaction?: Transaction
    ): Promise<Proveedor[]> {
        if (filtros.proveedorId !== undefined) {
            const proveedor = await this.proveedorRepository.buscarPorId(
                filtros.proveedorId,
                transaction
            );

            return proveedor ? [proveedor] : [];
        }

        return await this.proveedorRepository.buscarTodos(
            'nombre',
            'ASC',
            transaction
        );
    }

    private async obtenerComprasProveedor(
        proveedorId: number,
        transaction?: Transaction
    ): Promise<Compra[]> {
        const resultado: Compra[] = [];
        const limite = 500;
        let pagina = 1;
        let cantidadTotal = 0;

        do {
            const respuesta =
                await this.proveedorRepository.buscarComprasPorProveedor(
                    proveedorId,
                    pagina,
                    limite,
                    'fechaHora',
                    'DESC',
                    transaction
                );

            cantidadTotal = respuesta.count;

            if (respuesta.rows.length === 0) {
                break;
            }

            resultado.push(...respuesta.rows);
            pagina++;
        } while (resultado.length < cantidadTotal);

        return resultado;
    }

    private async obtenerCuentasProveedor(
        proveedorId: number,
        transaction?: Transaction
    ): Promise<CuentaProveedor[]> {
        const resultado: CuentaProveedor[] = [];
        const limite = 500;
        let pagina = 1;
        let cantidadTotal = 0;

        do {
            const respuesta =
                await this.proveedorRepository.buscarCuentasProveedor(
                    proveedorId,
                    'TODAS',
                    pagina,
                    limite,
                    'id',
                    'ASC',
                    transaction
                );

            cantidadTotal = respuesta.count;

            if (respuesta.rows.length === 0) {
                break;
            }

            resultado.push(...respuesta.rows);
            pagina++;
        } while (resultado.length < cantidadTotal);

        return resultado;
    }

    private async obtenerPagosProveedor(
        proveedorId: number,
        transaction?: Transaction
    ): Promise<Pago[]> {
        const resultado: Pago[] = [];
        const limite = 500;
        let pagina = 1;
        let cantidadTotal = 0;

        do {
            const respuesta = await this.pagoRepository.buscarPorProveedor(
                proveedorId,
                pagina,
                limite,
                'fechaHora',
                'ASC',
                transaction
            );

            cantidadTotal = respuesta.count;

            if (respuesta.rows.length === 0) {
                break;
            }

            resultado.push(...respuesta.rows);
            pagina++;
        } while (resultado.length < cantidadTotal);

        return resultado;
    }

    private async obtenerAplicacionesProveedor(
        proveedorId: number,
        transaction?: Transaction
    ): Promise<PagoPorCuenta[]> {
        const resultado: PagoPorCuenta[] = [];
        const limite = 500;
        let pagina = 1;
        let cantidadTotal = 0;

        do {
            const respuesta =
                await this.pagoPorCuentaRepository.buscarPorProveedor(
                    proveedorId,
                    pagina,
                    limite,
                    'fechaHora',
                    'ASC',
                    transaction
                );

            cantidadTotal = respuesta.count;

            if (respuesta.rows.length === 0) {
                break;
            }

            resultado.push(...respuesta.rows);
            pagina++;
        } while (resultado.length < cantidadTotal);

        return resultado;
    }

    // =====================================================
    // RESUMEN GENERAL
    // =====================================================

    async obtenerResumenProveedores(
        filtros: FiltrosProveedoresReporte = {},
        transaction?: Transaction
    ): Promise<ResumenProveedoresReporte> {
        const proveedores = await this.obtenerProveedores(
            filtros,
            transaction
        );

        let cantidadConCuentaCorriente = 0;
        let cantidadConDeuda = 0;
        let deudaTotal = 0;
        let cantidadPagos = 0;
        let importePagos = 0;
        let importeAplicado = 0;
        let importeSinAplicar = 0;

        for (const proveedor of proveedores) {
            if (!proveedor.ctaCte) {
                continue;
            }

            cantidadConCuentaCorriente++;

            const cuentas = await this.obtenerCuentasProveedor(
                proveedor.id,
                transaction
            );

            const deudaProveedor = cuentas.reduce(
                (total, cuenta) =>
                    total + this.numero(cuenta.importePendiente),
                0
            );

            deudaTotal += deudaProveedor;

            if (deudaProveedor > 0) {
                cantidadConDeuda++;
            }

            const pagos = await this.obtenerPagosProveedor(
                proveedor.id,
                transaction
            );

            const pagosAplicados =
                await this.obtenerAplicacionesProveedor(
                    proveedor.id,
                    transaction
                );

            cantidadPagos += pagos.length;

            importePagos += pagos.reduce(
                (total, pago) => total + this.numero(pago.importe),
                0
            );

            importeSinAplicar += pagos.reduce(
                (total, pago) =>
                    total + this.numero(pago.importePendiente),
                0
            );

            importeAplicado += pagosAplicados.reduce(
                (total, aplicacion) =>
                    total + this.numero(aplicacion.importeAplicado),
                0
            );
        }

        return {
            cantidadProveedores: proveedores.length,
            cantidadProveedoresConCuentaCorriente:
                cantidadConCuentaCorriente,
            cantidadProveedoresConDeuda: cantidadConDeuda,
            deudaTotal: this.redondear(deudaTotal),
            pagosRegistrados: cantidadPagos,
            importePagosRegistrados: this.redondear(importePagos),
            importeAplicadoADeudas: this.redondear(importeAplicado),
            importePendienteDeAplicacion: this.redondear(
                importeSinAplicar
            )
        };
    }

    // =====================================================
    // DEUDA ACTUAL POR PROVEEDOR
    // =====================================================

    async obtenerDeudaPorProveedor(
        filtros: FiltrosProveedoresReporte = {},
        transaction?: Transaction
    ): Promise<DeudaProveedorReporte[]> {
        const proveedores = await this.obtenerProveedores(
            filtros,
            transaction
        );

        const resultado: DeudaProveedorReporte[] = [];

        for (const proveedor of proveedores) {
            if (!proveedor.ctaCte) {
                continue;
            }

            const cuentas = await this.obtenerCuentasProveedor(
                proveedor.id,
                transaction
            );

            const cuentasPendientes = cuentas.filter(
                cuenta => this.numero(cuenta.importePendiente) > 0
            );

            const deudaPendiente = cuentasPendientes.reduce(
                (total, cuenta) =>
                    total + this.numero(cuenta.importePendiente),
                0
            );

            resultado.push({
                proveedorId: proveedor.id,
                proveedor: proveedor.nombre,
                cantidadCuentasPendientes: cuentasPendientes.length,
                deudaPendiente: this.redondear(deudaPendiente)
            });
        }

        return resultado.sort(
            (a, b) => b.deudaPendiente - a.deudaPendiente
        );
    }

    // =====================================================
    // PAGOS POR PROVEEDOR
    // =====================================================

    async obtenerPagosPorProveedor(
        filtros: FiltrosProveedoresReporte = {},
        transaction?: Transaction
    ): Promise<PagosProveedorReporte[]> {
        const proveedores = await this.obtenerProveedores(
            filtros,
            transaction
        );

        const resultado: PagosProveedorReporte[] = [];

        for (const proveedor of proveedores) {
            if (!proveedor.ctaCte) {
                continue;
            }

            const pagos = (
                await this.obtenerPagosProveedor(
                    proveedor.id,
                    transaction
                )
            ).filter(pago =>
                this.estaDentroDelPeriodo(
                    new Date(pago.fechaHora),
                    filtros
                )
            );

            const aplicaciones = (
                await this.obtenerAplicacionesProveedor(
                    proveedor.id,
                    transaction
                )
            ).filter(aplicacion =>
                this.estaDentroDelPeriodo(
                    new Date(aplicacion.fechaHora),
                    filtros
                )
            );

            const importeRegistrado = pagos.reduce(
                (total, pago) => total + this.numero(pago.importe),
                0
            );

            const importePendienteDeAplicacion = pagos.reduce(
                (total, pago) =>
                    total + this.numero(pago.importePendiente),
                0
            );

            const importeAplicado = aplicaciones.reduce(
                (total, aplicacion) =>
                    total + this.numero(aplicacion.importeAplicado),
                0
            );

            resultado.push({
                proveedorId: proveedor.id,
                proveedor: proveedor.nombre,
                cantidadPagos: pagos.length,
                importeRegistrado: this.redondear(importeRegistrado),
                importeAplicado: this.redondear(importeAplicado),
                importePendienteDeAplicacion: this.redondear(
                    importePendienteDeAplicacion
                )
            });
        }

        return resultado.sort(
            (a, b) => b.importeRegistrado - a.importeRegistrado
        );
    }

    // =====================================================
    // EVOLUCIÓN DE PAGOS
    // =====================================================

    async obtenerEvolucionPagos(
        filtros: FiltrosProveedoresReporte = {},
        transaction?: Transaction
    ): Promise<EvolucionPagosProveedorReporte[]> {
        const proveedores = await this.obtenerProveedores(
            filtros,
            transaction
        );

        const agrupacion = new Map<
            string,
            EvolucionPagosProveedorReporte
        >();

        for (const proveedor of proveedores) {
            if (!proveedor.ctaCte) {
                continue;
            }

            const pagos = await this.obtenerPagosProveedor(
                proveedor.id,
                transaction
            );

            const aplicaciones =
                await this.obtenerAplicacionesProveedor(
                    proveedor.id,
                    transaction
                );

            for (const pago of pagos) {
                const fecha = new Date(pago.fechaHora);

                if (!this.estaDentroDelPeriodo(fecha, filtros)) {
                    continue;
                }

                const clave = this.obtenerFechaArgentina(fecha);

                const registro = agrupacion.get(clave) ?? {
                    fecha: clave,
                    cantidadPagos: 0,
                    importeRegistrado: 0,
                    importeAplicado: 0
                };

                registro.cantidadPagos++;
                registro.importeRegistrado += this.numero(pago.importe);

                agrupacion.set(clave, registro);
            }

            for (const aplicacion of aplicaciones) {
                const fecha = new Date(aplicacion.fechaHora);

                if (!this.estaDentroDelPeriodo(fecha, filtros)) {
                    continue;
                }

                const clave = this.obtenerFechaArgentina(fecha);

                const registro = agrupacion.get(clave) ?? {
                    fecha: clave,
                    cantidadPagos: 0,
                    importeRegistrado: 0,
                    importeAplicado: 0
                };

                registro.importeAplicado += this.numero(
                    aplicacion.importeAplicado
                );

                agrupacion.set(clave, registro);
            }
        }

        return Array.from(agrupacion.values())
            .map(registro => ({
                ...registro,
                importeRegistrado: this.redondear(
                    registro.importeRegistrado
                ),
                importeAplicado: this.redondear(
                    registro.importeAplicado
                )
            }))
            .sort((a, b) => a.fecha.localeCompare(b.fecha));
    }

    // =====================================================
    // CONCENTRACIÓN DEL GASTO
    // =====================================================

    async obtenerConcentracionGasto(
        filtros: FiltrosProveedoresReporte = {},
        transaction?: Transaction
    ): Promise<ConcentracionGastoProveedorReporte[]> {
        const proveedores = await this.obtenerProveedores(
            filtros,
            transaction
        );

        const agrupacion: ConcentracionGastoProveedorReporte[] = [];

        let gastoTotal = 0;

        for (const proveedor of proveedores) {
            const compras = (
                await this.obtenerComprasProveedor(
                    proveedor.id,
                    transaction
                )
            ).filter(compra =>
                this.estaDentroDelPeriodo(
                    new Date(compra.fechaHora),
                    filtros
                )
            );

            const importeCompras = compras.reduce(
                (total, compra) => total + this.numero(compra.total),
                0
            );

            gastoTotal += importeCompras;

            agrupacion.push({
                proveedorId: proveedor.id,
                proveedor: proveedor.nombre,
                cantidadCompras: compras.length,
                importeCompras: this.redondear(importeCompras),
                porcentajeDelGasto: 0
            });
        }

        return agrupacion
            .map(registro => ({
                ...registro,
                porcentajeDelGasto: gastoTotal > 0
                    ? this.redondear(
                        registro.importeCompras / gastoTotal * 100
                    )
                    : 0
            }))
            .sort(
                (a, b) => b.importeCompras - a.importeCompras
            );
    }
}

export default ProveedoresReportesRepository;
