import { Router } from 'express';
import {
  getEstadoBalanza,
  getPesoBalanza,
  getPuertosBalanza,
  postCeroBalanza,
  postConectarBalanza,
  postDesconectarBalanza,
  postSimularBalanza,
  postTaraBalanza
} from '../controllers/balanzaController.js';

const router = Router();

router.get('/estado', getEstadoBalanza);
router.get('/peso', getPesoBalanza);
router.get('/puertos', getPuertosBalanza);
router.post('/conectar', postConectarBalanza);
router.post('/desconectar', postDesconectarBalanza);
router.post('/tara', postTaraBalanza);
router.post('/cero', postCeroBalanza);
router.post('/simular', postSimularBalanza);

export default router;
