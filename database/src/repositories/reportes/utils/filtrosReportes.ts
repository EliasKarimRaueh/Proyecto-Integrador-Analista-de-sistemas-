
import { Op, type WhereOptions } from 'sequelize';
import type { FiltrosPeriodo } from '../../../types/reportes.types.js';

type PartesFecha = {
    anio: number;
    mes: number;
    dia: number;
};

type RangoFechas = {
    desde?: Date;
    hastaExclusivo?: Date;
};

const ZONA_HORARIA = 'America/Argentina/Cordoba';

// Obtiene año, mes y día según el calendario argentino.
function obtenerPartesFecha(fecha: Date): PartesFecha {
    const partes = new Intl.DateTimeFormat('en-US', {
        timeZone: ZONA_HORARIA,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(fecha);

    const obtener = (tipo: string): number =>
        Number(partes.find(parte => parte.type === tipo)?.value);

    return {
        anio: obtener('year'),
        mes: obtener('month'),
        dia: obtener('day')
    };
}

function validarFecha(fecha: Date, nombreCampo: string): void {
    if (!(fecha instanceof Date) || Number.isNaN(fecha.getTime())) {
        throw new Error(
            `El filtro "${nombreCampo}" debe contener una fecha válida.`
        );
    }
}

// Convierte una fecha calendario argentina a un instante.
// Argentina utiliza UTC-3.
function crearFechaArgentina(
    anio: number,
    mes: number,
    dia: number
): Date {
    return new Date(Date.UTC(anio, mes - 1, dia, 3, 0, 0, 0));
}

// Suma días y permite normalizar cambios de mes y año.
function sumarDias(
    fecha: PartesFecha,
    cantidad: number
): PartesFecha {
    const resultado = new Date(
        Date.UTC(fecha.anio, fecha.mes - 1, fecha.dia + cantidad)
    );

    return {
        anio: resultado.getUTCFullYear(),
        mes: resultado.getUTCMonth() + 1,
        dia: resultado.getUTCDate()
    };
}

// Calcula el rango correspondiente al período calendario.
function obtenerRangoPeriodo(
    periodo: NonNullable<FiltrosPeriodo['periodo']>,
    hoy: PartesFecha
): RangoFechas {
    let inicio: PartesFecha;
    let finExclusivo: PartesFecha;

    switch (periodo) {
        case 'DIA':
            inicio = hoy;
            finExclusivo = sumarDias(hoy, 1);
            break;

        case 'SEMANA': {
            const diaSemana = new Date(
                Date.UTC(hoy.anio, hoy.mes - 1, hoy.dia)
            ).getUTCDay();

            // La semana comienza el lunes.
            const diasDesdeLunes = (diaSemana + 6) % 7;

            inicio = sumarDias(hoy, -diasDesdeLunes);
            finExclusivo = sumarDias(inicio, 7);
            break;
        }

        case 'MES':
            inicio = {
                anio: hoy.anio,
                mes: hoy.mes,
                dia: 1
            };
            finExclusivo = {
                anio: hoy.mes === 12 ? hoy.anio + 1 : hoy.anio,
                mes: hoy.mes === 12 ? 1 : hoy.mes + 1,
                dia: 1
            };
            break;

        case 'TRIMESTRE': {
            const primerMesTrimestre =
                Math.floor((hoy.mes - 1) / 3) * 3 + 1;

            inicio = {
                anio: hoy.anio,
                mes: primerMesTrimestre,
                dia: 1
            };

            const siguienteTrimestre = new Date(
                Date.UTC(hoy.anio, primerMesTrimestre - 1 + 3, 1)
            );

            finExclusivo = {
                anio: siguienteTrimestre.getUTCFullYear(),
                mes: siguienteTrimestre.getUTCMonth() + 1,
                dia: 1
            };
            break;
        }

        case 'ANIO':
            inicio = {
                anio: hoy.anio,
                mes: 1,
                dia: 1
            };
            finExclusivo = {
                anio: hoy.anio + 1,
                mes: 1,
                dia: 1
            };
            break;
    }

    return {
        desde: crearFechaArgentina(
            inicio.anio,
            inicio.mes,
            inicio.dia
        ),
        hastaExclusivo: crearFechaArgentina(
            finExclusivo.anio,
            finExclusivo.mes,
            finExclusivo.dia
        )
    };
}

// Construye el rango según las fechas explícitas o el período.

export function obtenerRangoFechas(
    filtros: FiltrosPeriodo = {}
): RangoFechas {
    // Validamos las fechas explícitas recibidas.
    if (filtros.desde) {
        validarFecha(filtros.desde, 'desde');
    }

    if (filtros.hasta) {
        validarFecha(filtros.hasta, 'hasta');
    }

    // Las fechas explícitas tienen prioridad sobre el período.
    if (filtros.desde || filtros.hasta) {
        const rango: RangoFechas = {};

        let desdePartes: PartesFecha | undefined;
        let hastaPartes: PartesFecha | undefined;

        if (filtros.desde) {
            desdePartes = obtenerPartesFecha(filtros.desde);

            rango.desde = crearFechaArgentina(
                desdePartes.anio,
                desdePartes.mes,
                desdePartes.dia
            );
        }

        if (filtros.hasta) {
            hastaPartes = obtenerPartesFecha(filtros.hasta);

            const diaSiguiente = sumarDias(hastaPartes, 1);

            rango.hastaExclusivo = crearFechaArgentina(
                diaSiguiente.anio,
                diaSiguiente.mes,
                diaSiguiente.dia
            );
        }

        // No permitimos rangos invertidos.
        if (
            rango.desde &&
            rango.hastaExclusivo &&
            rango.desde >= rango.hastaExclusivo
        ) {
            throw new Error(
                'La fecha desde no puede ser posterior a la fecha hasta.'
            );
        }

        return rango;
    }

    if (!filtros.periodo) {
        return {};
    }

    const hoy = obtenerPartesFecha(new Date());

    return obtenerRangoPeriodo(filtros.periodo, hoy);
}


// Genera una condición Sequelize reutilizable.
export function construirFiltroFecha(
    campo: string,
    filtros: FiltrosPeriodo = {}
): WhereOptions {
    const rango = obtenerRangoFechas(filtros);
    const condicion: Record<PropertyKey, Date> = {};

    if (rango.desde) {
        condicion[Op.gte] = rango.desde;
    }

    if (rango.hastaExclusivo) {
        condicion[Op.lt] = rango.hastaExclusivo;
    }

    if (Reflect.ownKeys(condicion).length === 0) {
        return {};
    }

    return {
        [campo]: condicion
    };
}
