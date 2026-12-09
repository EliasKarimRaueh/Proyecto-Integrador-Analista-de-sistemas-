import type { Request, Response } from 'express';
import { ejecutar } from './operacionesController.js';
import {
  aplicarTaraBalanza,
  conectarBalanzaSerial,
  desconectarBalanzaSerial,
  leerPesoBalanza,
  listarPuertosBalanza,
  obtenerEstadoBalanza,
  ponerCeroBalanza,
  simularLecturaBalanza
} from '../services/balanza.js';

export const getEstadoBalanza = (_req: Request, res: Response) =>
  ejecutar(res, () => obtenerEstadoBalanza());

export const getPesoBalanza = (req: Request, res: Response) =>
  ejecutar(res, () => leerPesoBalanza(req.query.peso));

export const getPuertosBalanza = (_req: Request, res: Response) =>
  ejecutar(res, () => listarPuertosBalanza());

export const postConectarBalanza = (req: Request, res: Response) =>
  ejecutar(res, () => conectarBalanzaSerial(req.body));

export const postDesconectarBalanza = (_req: Request, res: Response) =>
  ejecutar(res, () => desconectarBalanzaSerial());

export const postTaraBalanza = (req: Request, res: Response) =>
  ejecutar(res, () => aplicarTaraBalanza(req.body));

export const postCeroBalanza = (_req: Request, res: Response) =>
  ejecutar(res, () => ponerCeroBalanza());

export const postSimularBalanza = (req: Request, res: Response) =>
  ejecutar(res, () => simularLecturaBalanza(req.body));
