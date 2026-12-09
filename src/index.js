const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
require('dotenv').config();

// Permitir serializar BigInt (columnas SERIAL8 de HFSQL) en respuestas JSON
BigInt.prototype.toJSON = function () { return this.toString(); };

const authRoutes = require('./routes/auth');
const tablasRoutes = require('./routes/tablas');
const cierreRoutes = require('./routes/cierre');
const configRoutes = require('./routes/config');
const articulosRoutes = require('./routes/articulos');
const formaPagoRoutes = require('./routes/formaPago');
const ventasUbicacionRoutes = require('./routes/ventasUbicacion');
const reporteIvaRoutes = require('./routes/reporteIva');
const gastosRoutes = require('./routes/gastos');
const notasInventarioRoutes = require('./routes/notasInventario');
const inventarioRoutes = require('./routes/inventario');
const carteraRoutes = require('./routes/cartera');
const facturasRoutes = require('./routes/facturas');
const comprasProveedorRoutes = require('./routes/comprasProveedor');
const auditoriaRoutes = require('./routes/auditoria');
const dashboardRoutes = require('./routes/dashboard');
const utilidadesRoutes = require('./routes/utilidades');
const ubicacionesRoutes = require('./routes/ubicaciones');
const chatRoutes = require('./routes/chat');
const voiceRoutes = require('./routes/voice');
const authMiddleware = require('./middleware/auth');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.FRONT_ORIGIN || '*' }));
app.use(express.json({ limit: '1mb' }));

// Servir el frontend ANTES de cualquier auth (ruta absoluta)
app.get('/manifest.webmanifest', (req, res, next) => {
  res.type('application/manifest+json; charset=utf-8');
  next();
});
app.get('/sw.js', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  next();
});
app.use(express.static(path.join(__dirname, '..', 'public')));

// Estado de conexión a la base de datos
let dbConnected = false;
async function checkDb() {
  try {
    const { ping } = require('./db/hfsql');
    await ping();
    dbConnected = true;
    console.log('ConectorWeb: conexión a HFSQL OK');
  } catch (err) {
    dbConnected = false;
    console.warn('ConectorWeb: NO se pudo conectar a HFSQL:', err.message);
  }
}

// Rutas públicas
app.use('/api', authRoutes);
app.use('/api', configRoutes);

// Health check (público) — verifica solo la conexión ODBC
app.get('/api/health', async (req, res) => {
  try {
    const { ping } = require('./db/hfsql');
    await ping();
    res.json({ ok: true, db: true });
  } catch (err) {
    res.json({ ok: false, db: false, error: err.message });
  }
});

// Endpoint para saber si la base está lista (antes de mostrar login)
app.get('/api/db-status', async (req, res) => {
  try {
    const { ping } = require('./db/hfsql');
    await ping();
    res.json({ connected: true });
  } catch (err) {
    res.json({ connected: false, error: err.message });
  }
});

// Rate limit solo en login
app.use('/api/login', rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'demasiados intentos, intente más tarde' }
}));

// Rutas protegidas (requieren JWT)
app.use(authMiddleware);

// Contexto asíncrono exacto por petición para que query() use la base de datos de esa empresa
const { runWithEmpresaContext } = require('./db/hfsql');
app.use((req, res, next) => {
  const emp = req.empresaId || (req.user && req.user.empresaId) || 'default';
  runWithEmpresaContext(emp, () => {
    next();
  });
});
app.use('/api', tablasRoutes);
app.use('/api', cierreRoutes);
app.use('/api/articulos', articulosRoutes);
app.use('/api/forma-pago', formaPagoRoutes);
app.use('/api/ventas-ubicacion', ventasUbicacionRoutes);
app.use('/api/reporte-iva', reporteIvaRoutes);
app.use('/api/gastos', gastosRoutes);
app.use('/api/notas-inventario', notasInventarioRoutes);
app.use('/api/cartera', carteraRoutes);
app.use('/api/facturas', facturasRoutes);
app.use('/api/compras-proveedor', comprasProveedorRoutes);
app.use('/api/auditoria', auditoriaRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/utilidades', utilidadesRoutes);
app.use('/api/ubicaciones', ubicacionesRoutes);
app.use('/api', chatRoutes);
app.use('/api', voiceRoutes);

// Manejo de errores
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: err.message || 'error interno' });
});

const { startAutoUpdater, checkAndApplyUpdate } = require('./updater');
const { startCajasQueueWorker } = require('./db/cajasQueue');

app.post('/api/admin/actualizar', async (req, res) => {
  const clave = process.env.ADMIN_CONFIG_PASSWORD || '369700';
  if ((req.body && req.body.password) !== clave) {
    return res.status(403).json({ error: 'Contraseña de administrador incorrecta' });
  }
  const result = await checkAndApplyUpdate();
  res.json(result);
});

checkDb().then(() => {
  app.listen(PORT, () => {
    console.log(`ConectorWeb escuchando en http://localhost:${PORT}`);
    startAutoUpdater();
    startCajasQueueWorker(60000); // Reintento automático cada 60s
  });
});

module.exports = app;