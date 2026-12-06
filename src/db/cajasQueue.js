const fs = require('fs');
const path = require('path');
const odbc = require('odbc');

const QUEUE_FILE = path.resolve(__dirname, '../../pending_cajas_queue.json');

function readQueue() {
  if (!fs.existsSync(QUEUE_FILE)) return [];
  try {
    const raw = fs.readFileSync(QUEUE_FILE, 'utf8');
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch (err) {
    console.error('[COLA MULTICAJA] Error leyendo cola de pendientes:', err.message);
    return [];
  }
}

function writeQueue(items) {
  try {
    fs.writeFileSync(QUEUE_FILE, JSON.stringify(items, null, 2), 'utf8');
  } catch (err) {
    console.error('[COLA MULTICAJA] Error guardando cola de pendientes:', err.message);
  }
}

// Agrega una operación pendiente para una caja que estaba apagada/desconectada
function addPendingOperation({ empresaId = 'default', cajaNombre, cajaOdbc, sql, params = [], descripcion = '' }) {
  if (!cajaNombre || !cajaOdbc || !sql) return;

  const queue = readQueue();

  // Evitar duplicados idénticos en cola
  const yaExiste = queue.some(item =>
    item.cajaNombre === cajaNombre &&
    item.sql === sql &&
    JSON.stringify(item.params || []) === JSON.stringify(params || [])
  );

  if (yaExiste) {
    console.log(`[COLA MULTICAJA] La operación ya está en cola para caja '${cajaNombre}'.`);
    return;
  }

  const newItem = {
    id: Date.now() + '_' + Math.random().toString(36).substring(2, 7),
    empresaId,
    cajaNombre,
    cajaOdbc,
    sql,
    params,
    descripcion: descripcion || (sql.length > 80 ? sql.substring(0, 80) + '...' : sql),
    creadoEn: new Date().toISOString(),
    intentos: 0,
    ultimoIntento: null
  };

  queue.push(newItem);
  writeQueue(queue);
  console.log(`[COLA MULTICAJA] ⏳ Caja '${cajaNombre}' apagada. Guardada operación pendiente (${queue.length} en cola total).`);
}

// Procesa la cola reintentando la conexión a las cajas
let procesando = false;
async function processQueue() {
  if (procesando) return;
  procesando = true;

  try {
    const queue = readQueue();
    if (queue.length === 0) {
      procesando = false;
      return;
    }

    // Agrupar pendientes por cadena ODBC de caja
    const porCaja = {};
    for (const item of queue) {
      const key = item.cajaOdbc;
      if (!porCaja[key]) {
        porCaja[key] = { nombre: item.cajaNombre, odbc: item.cajaOdbc, items: [] };
      }
      porCaja[key].items.push(item);
    }

    const idsExitosos = new Set();

    for (const key of Object.keys(porCaja)) {
      const grupo = porCaja[key];
      let connection = null;

      try {
        // Intentar conectar con timeout de 3 segundos
        connection = await new Promise((resolve, reject) => {
          let terminado = false;
          const timer = setTimeout(() => {
            if (!terminado) {
              terminado = true;
              reject(new Error('Timeout de conexión (caja aún apagada)'));
            }
          }, 3500);

          odbc.connect(grupo.odbc, (err, conn) => {
            if (terminado) return;
            terminado = true;
            clearTimeout(timer);
            if (err) return reject(err);
            resolve(conn);
          });
        });

        // ¡Caja ENCENDIDA! Ejecutar todas las operaciones pendientes
        console.log(`[COLA MULTICAJA] ⚡ Caja '${grupo.nombre}' detectada en línea. Aplicando ${grupo.items.length} pendientes...`);

        for (const op of grupo.items) {
          try {
            await new Promise((resQ, rejQ) => {
              connection.query(op.sql, op.params || [], (errQ) => {
                if (errQ) return rejQ(errQ);
                resQ();
              });
            });
            idsExitosos.add(op.id);
          } catch (errQuery) {
            console.error(`[COLA MULTICAJA] Error ejecutando operación en caja '${grupo.nombre}':`, errQuery.message);
            // Si el error es sintaxis o ya no aplica, para evitar bucles infinitos sumamos intentos
            op.intentos = (op.intentos || 0) + 1;
            op.ultimoIntento = new Date().toISOString();
            if (op.intentos >= 10) {
              console.warn(`[COLA MULTICAJA] Descartando operación tras 10 intentos fallidos.`);
              idsExitosos.add(op.id);
            }
          }
        }

        console.log(`[COLA MULTICAJA] ✅ Caja '${grupo.nombre}' sincronizada correctamente.`);
      } catch (errConn) {
        // Caja sigue apagada, actualizar fecha de último intento
        grupo.items.forEach(op => {
          op.intentos = (op.intentos || 0) + 1;
          op.ultimoIntento = new Date().toISOString();
        });
      } finally {
        if (connection) {
          try { await connection.close(); } catch (_) {}
        }
      }
    }

    // Filtrar los que ya se aplicaron
    if (idsExitosos.size > 0) {
      const colaActualizada = queue.filter(item => !idsExitosos.has(item.id));
      writeQueue(colaActualizada);
      console.log(`[COLA MULTICAJA] Cola actualizada: quedan ${colaActualizada.length} operaciones pendientes.`);
    }
  } catch (err) {
    console.error('[COLA MULTICAJA] Error durante el procesamiento de la cola:', err.message);
  } finally {
    procesando = false;
  }
}

// Inicia el worker recurrente en segundo plano
function startCajasQueueWorker(intervalMs = 60000) {
  console.log(`[COLA MULTICAJA] Worker de reintentos automático iniciado (cada ${Math.round(intervalMs / 1000)}s).`);
  // Primer intento rápido a los 5 segundos del arranque
  setTimeout(() => { processQueue(); }, 5000);
  // Intervalo continuo
  setInterval(() => { processQueue(); }, intervalMs);
}

// Resumen para la interfaz gráfica
function getQueueSummary() {
  const queue = readQueue();
  const porCaja = {};
  queue.forEach(item => {
    const nom = item.cajaNombre || 'Desconocida';
    porCaja[nom] = (porCaja[nom] || 0) + 1;
  });
  return {
    total: queue.length,
    porCaja
  };
}

module.exports = {
  addPendingOperation,
  processQueue,
  startCajasQueueWorker,
  getQueueSummary,
  readQueue
};
