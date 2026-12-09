const odbc = require('odbc');
const fs = require('fs');
const path = require('path');
const { AsyncLocalStorage } = require('async_hooks');

// Almacén de contexto asíncrono para que cada petición HTTP use su propia empresa
// sin riesgo de mezclarse entre peticiones concurrentes
const asyncLocalStorage = new AsyncLocalStorage();

// Mapa de conexiones activas por ID de empresa
const connectionPools = {};
const EMPRESAS_PATH = path.resolve(__dirname, '../../empresas.json');

function runWithEmpresaContext(empresaId, fn) {
  const emp = String(empresaId || 'default').trim();
  return asyncLocalStorage.run(emp, fn);
}

function getEmpresasMap() {
  if (!fs.existsSync(EMPRESAS_PATH)) return {};
  try {
    const list = JSON.parse(fs.readFileSync(EMPRESAS_PATH, 'utf8'));
    const map = {};
    (list || []).forEach(e => {
      if (e.id) map[e.id] = e;
    });
    return map;
  } catch (_) {
    return {};
  }
}

function resolveConnectionString(empresaId) {
  const map = getEmpresasMap();
  const emp = map[empresaId];

  // 1. Si la empresa tiene su propia cadena ODBC completa configurada
  if (emp && emp.odbc && emp.odbc.trim()) {
    return emp.odbc.trim();
  }

  // 2. Si tiene configurada la propiedad database específica
  const defaultOdbc = process.env.ODBC_CONNECTION_STRING || '';
  if (emp && emp.database && emp.database.trim()) {
    if (/Database=[^;]+/i.test(defaultOdbc)) {
      return defaultOdbc.replace(/Database=[^;]+/i, `Database=${emp.database.trim()}`);
    } else {
      return defaultOdbc.replace(/;?\s*$/, `;Database=${emp.database.trim()}`);
    }
  }

  // 3. Fallback a la conexión por defecto en .env
  return defaultOdbc;
}

async function getConnection(empresaId = 'default') {
  const key = String(empresaId || 'default').trim();
  
  if (!connectionPools[key]) {
    const connStr = resolveConnectionString(key);
    console.log(`[HFSQL] Creando conexión ODBC para empresa [${key}]: ${connStr.replace(/PWD=[^;]+/i, 'PWD=***')}`);
    connectionPools[key] = new Promise((resolve, reject) => {
      odbc.connect(connStr, (err, connection) => {
        if (err) {
          delete connectionPools[key];
          console.error(`[HFSQL] Error conectando a [${key}]:`, err.message);
          return reject(err);
        }
        resolve(connection);
      });
    });
  }
  return connectionPools[key];
}

// Ejecuta una consulta sobre la base de datos de la empresa correspondiente
async function query(sqlText, params = [], empresaId = null) {
  let emp = empresaId;
  let sqlParams = params;
  if (typeof params === 'string') {
    emp = params;
    sqlParams = [];
  }
  
  // Si no se pasó explícito en la llamada, tomarlo del contexto de la petición actual
  if (!emp) {
    emp = asyncLocalStorage.getStore() || 'default';
  }

  const connection = await getConnection(emp);
  return await new Promise((resolve, reject) => {
    connection.query(sqlText, sqlParams, (err, result) => {
      if (err) return reject(err);
      resolve(Array.isArray(result) ? result : (result && result.rows) || []);
    });
  });
}

function getCurrentEmpresaId() {
  return asyncLocalStorage.getStore() || 'default';
}

function getCajasOdbcForEmpresa(empresaId) {
  const empId = empresaId || getCurrentEmpresaId();
  const map = getEmpresasMap();
  const emp = map[empId];
  if (!emp || !Array.isArray(emp.cajasOdbc)) return [];
  return emp.cajasOdbc.filter(c => c && String(c.nombre || '').trim() && String(c.odbc || '').trim());
}

async function queryWithOdbc(odbcStr, sqlText, params = []) {
  const connStr = String(odbcStr || '').trim();
  const key = `odbc::${connStr}`;
  if (!connectionPools[key]) {
    console.log(`[HFSQL] Creando conexión ODBC para caja separada: ${connStr.replace(/PWD=[^;]+/i, 'PWD=***')}`);
    connectionPools[key] = new Promise((resolve, reject) => {
      odbc.connect(connStr, (err, connection) => {
        if (err) {
          delete connectionPools[key];
          return reject(err);
        }
        resolve(connection);
      });
    });
  }
  const connection = await connectionPools[key];
  return await new Promise((resolve, reject) => {
    connection.query(sqlText, params, (err, result) => {
      if (err) {
        // Si falla la query, invalidar la conexión en el pool para que la próxima vez cree una nueva
        delete connectionPools[key];
        return reject(err);
      }
      resolve(Array.isArray(result) ? result : (result && result.rows) || []);
    });
  });
}

// Ejecuta una consulta de LECTURA en la BD principal o en todas las cajas separadas registradas
async function queryAcrossCajas(sqlText, params = [], cajaFilter = '') {
  const cajas = getCajasOdbcForEmpresa();
  if (!cajas || cajas.length === 0) {
    return await query(sqlText, params);
  }

  // Si se filtró por una caja específica
  if (cajaFilter && String(cajaFilter).trim()) {
    const target = String(cajaFilter).trim().toLowerCase();
    const match = cajas.find(c => String(c.nombre || '').trim().toLowerCase() === target);
    if (match) {
      return await queryWithOdbc(match.odbc, sqlText, params).catch(() => []);
    }
  }

  // Si no hay filtro de caja (o es "Todas"), consultar en todas las cajas separadas
  const results = await Promise.all(
    cajas.map(c => queryWithOdbc(c.odbc, sqlText, params).catch(() => []))
  );
  return results.flat();
}

// Normaliza cadena ODBC para comparaciones (insensible a espacios/mayúsculas)
function normOdbc(s) {
  return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

// Ejecuta una consulta de ESCRITURA (INSERT/UPDATE/DELETE) en la BD principal y en todas las cajas
// Evita duplicados: si una caja tiene el mismo ODBC que la BD principal, no se ejecuta dos veces
async function executeWriteAcrossCajas(sqlText, params = []) {
  let mainRes;
  try {
    mainRes = await query(sqlText, params);
  } catch (e) {
    console.error('[HFSQL] Error en escritura BD principal:', e.message);
    throw e;
  }
  const cajas = getCajasOdbcForEmpresa();
  if (cajas && cajas.length > 0) {
    const { addPendingOperation } = require('./cajasQueue');
    const empresaId = getCurrentEmpresaId();
    const mainNorm = normOdbc(resolveConnectionString(empresaId));
    const vistos = new Set(mainNorm ? [mainNorm] : []);
    const unicas = [];
    for (const c of cajas) {
      const k = normOdbc(c.odbc);
      if (!k || vistos.has(k)) continue;
      vistos.add(k);
      unicas.push(c);
    }
    await Promise.all(unicas.map(async (c) => {
      try {
        await queryWithOdbc(c.odbc, sqlText, params);
      } catch (e) {
        console.warn(`[HFSQL] Caja '${c.nombre}' no respondió (${e.message}). Agregando a cola de pendientes automáticos...`);
        addPendingOperation({
          empresaId,
          cajaNombre: c.nombre,
          cajaOdbc: c.odbc,
          sql: sqlText,
          params
        });
      }
    }));
  }
  return mainRes;
}

// Verifica la conexión ODBC de una empresa o la principal
async function ping(empresaId = 'default') {
  await getConnection(empresaId);
  return true;
}

// Resetea una conexión o todas
function resetConnection(empresaId) {
  if (empresaId && connectionPools[empresaId]) {
    delete connectionPools[empresaId];
  } else {
    Object.keys(connectionPools).forEach(k => delete connectionPools[k]);
  }
}

module.exports = {
  query,
  queryWithOdbc,
  queryAcrossCajas,
  executeWriteAcrossCajas,
  ping,
  resetConnection,
  resolveConnectionString,
  runWithEmpresaContext,
  getEmpresasMap,
  getCurrentEmpresaId,
  getCajasOdbcForEmpresa,
  normOdbc
};
