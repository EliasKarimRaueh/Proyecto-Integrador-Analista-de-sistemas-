
export type FiltrosPeriodo = {
    desde?: Date;
    hasta?: Date;

    periodo?: 'DIA' | 'SEMANA' | 'MES' | 'TRIMESTRE' | 'ANIO';

    compararCon?: 'PERIODO_ANTERIOR' | 'ANIO_ANTERIOR';
};

export type FiltrosPaginacion = {
    pagina?: number;
    limite?: number;
};

export type FiltrosOrdenamiento<T extends string> = {
    ordenarPor?: T;
    orden?: 'ASC' | 'DESC';
};

export type RespuestaPaginada<T> = {
    datos: T[];
    total: number;
    pagina: number;
    limite: number;
    totalPaginas: number;
};
