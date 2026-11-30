import express, { type Application, type ErrorRequestHandler } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import authRoutes from './routes/authRoutes.js';
import usuarioRoutes from './routes/usuarioRoutes.js';
import { autenticar, soloPropietario } from './middlewares/auth.js';
import productoRoutes from './routes/productoRoutes.js';
import precioRoutes from './routes/precioRoutes.js';
import ofertaRoutes from './routes/ofertaRoutes.js';
import stockRoutes from './routes/stockRoutes.js';
import ventaRoutes from './routes/ventaRoutes.js';
import proveedorRoutes from './routes/proveedorRoutes.js';
import catalogoRoutes from './routes/catalogoRoutes.js';
import compraRoutes from './routes/compraRoutes.js';
import pedidoRoutes from './routes/pedidoRoutes.js';
import recepcionRoutes from './routes/recepcionRoutes.js';
import cuentaRoutes from './routes/cuentaRoutes.js';
import pagoRoutes from './routes/pagoRoutes.js';
import reporteRoutes from './routes/reporteRoutes.js';
import balanzaRoutes from './routes/balanzaRoutes.js';

const app: Application = express();

const DEFAULT_CORS_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

const parsedOrigins = (process.env.CORS_ORIGIN ?? '')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);

const allowedOrigins = parsedOrigins.length > 0 ? parsedOrigins : DEFAULT_CORS_ORIGINS;

const corsOptions: cors.CorsOptions = {
  origin(requestOrigin, callback) {
    if (requestOrigin === undefined) {
      callback(null, allowedOrigins[0]);
      return;
    }
    if (allowedOrigins.includes(requestOrigin)) {
      callback(null, requestOrigin);
      return;
    }
    callback(null, false);
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  exposedHeaders: ['X-Total-Count'],
  credentials: true
};

app.use(cors(corsOptions));
app.use(cookieParser());
app.use('/api/stock/inventarios', express.json({ limit: '2mb' }));
app.use(express.json());

// Ruta de prueba
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'API de AvixSoft conectada y funcionando' });
});

// Autenticación: login/refresh/logout son públicos; /me valida su token.
app.use('/api/auth', authRoutes);

// Gestión de usuarios: sólo Propietario.
app.use('/api/usuarios', usuarioRoutes);

// El resto de la API exige un operador autenticado.
app.use('/api', autenticar);

// NUESTRAS RUTAS DE NEGOCIO
app.use('/api/productos', productoRoutes); // <-- Conectamos la ruta
// Precios y ofertas son decisiones comerciales: sólo el propietario las gestiona.
app.use('/api/precios', soloPropietario, precioRoutes);
app.use('/api/ofertas', soloPropietario, ofertaRoutes);
app.use('/api/stock', stockRoutes);
app.use('/api/ventas', ventaRoutes);
app.use('/api/proveedores', proveedorRoutes);
app.use('/api/catalogo', catalogoRoutes);
app.use('/api/compras', compraRoutes);
app.use('/api/pedidos', pedidoRoutes);
app.use('/api/recepciones', recepcionRoutes);
app.use('/api/cuentas', cuentaRoutes);
app.use('/api/pagos', pagoRoutes);
app.use('/api/balanza', balanzaRoutes);
app.use('/api/reportes', reporteRoutes);

app.use((_req, res) => { res.status(404).json({ message: 'Ruta no encontrada.' }); });
const manejarError: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error?.type === 'entity.parse.failed') {
    res.status(400).json({ message: 'El cuerpo debe ser JSON válido.' });
    return;
  }
  if (error?.type === 'entity.too.large') {
    res.status(413).json({ message: 'El cuerpo de la solicitud es demasiado grande.' });
    return;
  }
  console.error('Error de API:', error);
  res.status(500).json({ message: 'No se pudo completar la solicitud.' });
};
app.use(manejarError);

export default app;
