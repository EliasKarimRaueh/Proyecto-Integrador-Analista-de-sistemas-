import type { Request, Response } from 'express';
import { ejecutar } from './operacionesController.js';
import {
  aplicarTaraBalanza,
  leerPesoBalanza,
  obtenerEstadoBalanza,
  simularLecturaBalanza
} from '../services/balanza.js';

export const getEstadoBalanza = (_req: Request, res: Response) =>
  ejecutar(res, () => obtenerEstadoBalanza());

export const getPesoBalanza = (req: Request, res: Response) =>
  ejecutar(res, () => leerPesoBalanza(req.query.peso));

export const postTaraBalanza = (req: Request, res: Response) =>
  ejecutar(res, () => aplicarTaraBalanza(req.body));

export const postSimularBalanza = (req: Request, res: Response) =>
  ejecutar(res, () => simularLecturaBalanza(req.body));
