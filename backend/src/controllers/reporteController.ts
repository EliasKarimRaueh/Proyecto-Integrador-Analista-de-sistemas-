import type { Request, Response } from 'express';
import { ejecutar } from './operacionesController.js';
import {
  obtenerAlertasSistema,
  obtenerReporteCompras,
  obtenerReporteInventario,
  obtenerReporteVentasMermas
} from '../services/reportes.js';

export const getReporteInventario = (req: Request, res: Response) =>
  ejecutar(res, () =>
    obtenerReporteInventario(req.query as Record<string, unknown>)
  );

export const getReporteCompras = (req: Request, res: Response) =>
  ejecutar(res, () =>
    obtenerReporteCompras(req.query as Record<string, unknown>)
  );

export const getReporteVentasMermas = (req: Request, res: Response) =>
  ejecutar(res, () =>
    obtenerReporteVentasMermas(req.query as Record<string, unknown>)
  );

export const getAlertas = (_req: Request, res: Response) =>
  ejecutar(res, () => obtenerAlertasSistema());
