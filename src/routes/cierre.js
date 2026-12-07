const express = require('express');
const { query, queryWithOdbc, getCajasOdbcForEmpresa } = require('../db/hfsql');

const router = express.Router();

function sqlStr(v) {
  return String(v).replace(/'/g, "''");
}

// Helper: si la empresa actual tiene cajasOdbc configuradas, devuelve las cajas destino; si no, null (modo normal 1 BD)
function getTargetCajas(cajaParam) {
  const cajas = getCajasOdbcForEmpresa();
  if (!cajas || cajas.length === 0) return null;
  if (cajaParam) {
    const target = String(cajaParam).trim().toLowerCase();
    return cajas.filter(c => String(c.nombre || '').trim().toLowerCase() === target);
  }
  return cajas;
}

// GET /api/cierre/cajas — cajas disponibles
router.get('/cierre/cajas', async (req, res) => {
  const cajasOdbc = getTargetCajas('');
  if (cajasOdbc) {
    return res.json(cajasOdbc.map(c => String(c.nombre).trim()));
  }
  try {
    const rows = await query(`SELECT DISTINCT CAJA FROM transaccion WHERE CAJA IS NOT NULL AND CAJA <> '' ORDER BY CAJA`);
    res.json(rows.map(r => String(r.CAJA || '').trim()).filter(Boolean));
  } catch (err) {
    try {
      const rows = await query(`SELECT DISTINCT CAJA FROM transaccion1 WHERE CAJA IS NOT NULL ORDER BY CAJA`);
      res.json(rows.map(r => String(r.CAJA || '').trim()).filter(Boolean));
    } catch (e) {
      res.json([]);
    }
  }
});

// GET /api/cierre/usuarios — usuarios disponibles
router.get('/cierre/usuarios', async (req, res) => {
  const cajasOdbc = getTargetCajas('');
  if (cajasOdbc) {
    const set = new Set();
    await Promise.all(cajasOdbc.map(async (c) => {
      try {
        const rows = await queryWithOdbc(c.odbc, `SELECT DISTINCT USUARIO FROM transaccion WHERE USUARIO IS NOT NULL AND USUARIO <> ''`);
        (rows || []).forEach(r => {
          const u = String(r.USUARIO || '').trim();
          if (u) set.add(u);
        });
      } catch (_) {}
    }));
    return res.json(Array.from(set).sort());
  }
  try {
    const rows = await query(`SELECT DISTINCT USUARIO FROM transaccion WHERE USUARIO IS NOT NULL AND USUARIO <> '' ORDER BY USUARIO`);
    res.json(rows.map(r => String(r.USUARIO || '').trim()).filter(Boolean));
  } catch (err) {
    try {
      const rows = await query(`SELECT DISTINCT USUARIO FROM transaccion1 WHERE USUARIO IS NOT NULL ORDER BY USUARIO`);
      res.json(rows.map(r => String(r.USUARIO || '').trim()).filter(Boolean));
    } catch (e) {
      res.json([]);
    }
  }
});

// GET /api/cierre/gastos?fecha_inicio=YYYY-MM-DD&fecha_fin=YYYY-MM-DD&caja=X&usuario=Y&tipodegasto=Z
// Gastos desde tabla gastos
router.get('/cierre/gastos', async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin, caja, usuario, tipodegasto } = req.query;
    if (!fecha_inicio || !fecha_fin) {
      return res.status(400).json({ error: 'fecha_inicio y fecha_fin requeridos' });
    }
    const f1 = sqlStr(fecha_inicio);
    const f2 = sqlStr(fecha_fin);
    const f2e = sqlStr(new Date(new Date(f2).getTime() + 86400000).toISOString().split('T')[0]);
    const u = usuario ? `AND UPPER(TRIM(USUARIO)) = UPPER('${sqlStr(usuario)}')` : '';
    const t = tipodegasto ? `AND TIPODEGASTO = '${sqlStr(tipodegasto)}'` : '';

    const { results } = await runAcrossCajas(caja, async (qFn) => {
      const c = (!getTargetCajas(caja) && caja) ? `AND CAJA = '${sqlStr(caja)}'` : '';
      const sql = `
        SELECT SUM(VALORSALIDA) AS col FROM gastos
        WHERE (FECHA >= '${f1}' AND FECHA < '${f2e}' OR LEFT(FECHA,10) = '${f1}')
        ${c} ${u} ${t}`;
      const rows = await qFn(sql).catch(() => []);
      return parseFloat(rows[0] && rows[0].col !== undefined ? rows[0].col : 0) || 0;
    });
    const total = results.reduce((s, v) => s + v, 0);
    res.json({ ok: true, gastos: total, fecha_inicio: f1, fecha_fin: f2, caja: caja || '', usuario: usuario || '', tipodegasto: tipodegasto || '' });
  } catch (err) {
    console.error('[cierre/gastos] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// Helper para ejecutar una consulta en 1 BD normal o en múltiples BDs de cajas separadas
async function runAcrossCajas(cajaParam, fn) {
  const cajasOdbc = getTargetCajas(cajaParam);
  if (!cajasOdbc) {
    return { multi: false, results: [await fn(query, '')] };
  }
  const results = await Promise.all(
    cajasOdbc.map(c => fn((sql, params = []) => queryWithOdbc(c.odbc, sql, params), c.nombre))
  );
  return { multi: true, results };
}

// GET /api/cierre/otras_formas_detalle?fecha_inicio=YYYY-MM-DD&fecha_fin=YYYY-MM-DD&caja=X&usuario=Y
// Detalle de otras formas de pago agrupadas por medio de pago
router.get('/cierre/otras_formas_detalle', async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin, caja, usuario } = req.query;
    if (!fecha_inicio || !fecha_fin) {
      return res.status(400).json({ error: 'fecha_inicio y fecha_fin requeridos' });
    }
    const f1 = sqlStr(fecha_inicio);
    const f2 = sqlStr(fecha_fin);
    const f2e = sqlStr(new Date(new Date(f2).getTime() + 86400000).toISOString().split('T')[0]);
    const f1md = fecha_inicio.replace(/-/g, '');
    const f2md = fecha_fin.replace(/-/g, '');
    const u = usuario ? `AND USUARIO = '${sqlStr(usuario)}'` : '';

    const { multi, results } = await runAcrossCajas(caja, async (qFn) => {
      const c = (!getTargetCajas(caja) && caja) ? `AND CAJA = '${sqlStr(caja)}'` : '';
      const sql = `
        SELECT FORMA_PAGO, SUM(VALOR) AS TOTAL FROM (
          SELECT FPAGOEFECTIVO AS FORMA_PAGO, VALORVENTA AS VALOR FROM transaccion
            WHERE FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' ${c} ${u}
              AND FPAGOEFECTIVO <> 'EFECTIVO' AND FPAGOEFECTIVO <> 'CREDITO'
          UNION ALL
          SELECT FORMAPAGO AS FORMA_PAGO, VALOR AS VALOR FROM MEDIOPAGO2
            WHERE FECHA BETWEEN '${f1md}' AND '${f2md}' ${c} ${u}
        ) AS t
        GROUP BY FORMA_PAGO
        ORDER BY FORMA_PAGO`;
      return await qFn(sql).catch(() => []);
    });

    if (!multi) {
      return res.json({ ok: true, detalle: results[0] || [], fecha_inicio: f1, fecha_fin: f2 });
    }
    const merged = {};
    results.flat().forEach(r => {
      const k = String(r.FORMA_PAGO || '').trim();
      if (!k) return;
      merged[k] = (merged[k] || 0) + (Number(r.TOTAL) || 0);
    });
    const detalle = Object.keys(merged).sort().map(k => ({ FORMA_PAGO: k, TOTAL: merged[k] }));
    res.json({ ok: true, detalle, fecha_inicio: f1, fecha_fin: f2 });
  } catch (err) {
    console.error('[cierre/otras_formas_detalle] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// GET /api/cierre/otras_formas?fecha_inicio=YYYY-MM-DD&fecha_fin=YYYY-MM-DD&caja=X&usuario=Y
// Otras formas de pago: transaccion (no EFECTIVO, no CREDITO) UNION ALL MEDIOPAGO2
router.get('/cierre/otras_formas', async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin, caja, usuario } = req.query;
    if (!fecha_inicio || !fecha_fin) {
      return res.status(400).json({ error: 'fecha_inicio y fecha_fin requeridos' });
    }
    const f1 = sqlStr(fecha_inicio);
    const f2 = sqlStr(fecha_fin);
    const f2e = sqlStr(new Date(new Date(f2).getTime() + 86400000).toISOString().split('T')[0]);
    const f1md = fecha_inicio.replace(/-/g, '');
    const f2md = fecha_fin.replace(/-/g, '');
    const u = usuario ? `AND UPPER(TRIM(USUARIO)) = UPPER('${sqlStr(usuario)}')` : '';

    const { results } = await runAcrossCajas(caja, async (qFn) => {
      const c = (!getTargetCajas(caja) && caja) ? `AND CAJA = '${sqlStr(caja)}'` : '';
      const sql = `
        SELECT SUM(VALOR) AS col FROM (
          SELECT VALORVENTA AS VALOR FROM transaccion WHERE (FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' OR LEFT(FECHA_T,10) = '${f1}' OR LEFT(FECHA_T,8) = '${f1md}') ${c} ${u} AND UPPER(TRIM(FPAGOEFECTIVO)) <> 'EFECTIVO' AND UPPER(TRIM(FPAGOEFECTIVO)) <> 'CREDITO'
          UNION ALL
          SELECT VALOR AS VALOR FROM MEDIOPAGO2 WHERE FECHA BETWEEN '${f1md}' AND '${f2md}' ${c} ${u}
        ) AS t`;
      const rows = await qFn(sql).catch(() => []);
      return parseFloat(rows[0] && rows[0].col !== undefined ? rows[0].col : 0) || 0;
    });
    const total = results.reduce((s, v) => s + v, 0);
    res.json({ ok: true, otras_formas: total, fecha_inicio: f1, fecha_fin: f2, caja: caja || '', usuario: usuario || '' });
  } catch (err) {
    console.error('[cierre/otras_formas] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// GET /api/cierre/ventas_efectivo?fecha_inicio=YYYY-MM-DD&fecha_fin=YYYY-MM-DD&caja=X&usuario=Y
// Consulta ventas en efectivo desde la tabla transaccion
// GET /api/cierre/ventas_efectivo?fecha_inicio=YYYY-MM-DD&fecha_fin=YYYY-MM-DD&caja=X&usuario=Y
router.get('/cierre/ventas_efectivo', async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin, caja, usuario } = req.query;
    if (!fecha_inicio || !fecha_fin) {
      return res.status(400).json({ error: 'fecha_inicio y fecha_fin requeridos' });
    }
    const f1 = sqlStr(fecha_inicio);
    const f2 = sqlStr(fecha_fin);
    const f2e = sqlStr(new Date(new Date(f2).getTime() + 86400000).toISOString().split('T')[0]);
    const u = usuario ? `AND USUARIO = '${sqlStr(usuario)}'` : '';
    const esMulti = Boolean(getTargetCajas(caja));

    if (req.query.detalle === '1') {
      const { results } = await runAcrossCajas(caja, async (qFn, cajaNom) => {
        const c = (!esMulti && caja) ? `AND CAJA = '${sqlStr(caja)}'` : '';
        const rows = await qFn(
          `SELECT NUMERO, VCLIENTE, VALORVENTA, FECHA_T, CAJA, USUARIO FROM transaccion WHERE FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' ${c} ${u} AND FPAGOEFECTIVO = 'EFECTIVO' ORDER BY FECHA_T DESC`
        ).catch(() => []);
        return cajaNom ? rows.map(r => ({ ...r, CAJA: cajaNom })) : rows;
      });
      res.json({ ok: true, rows: results.flat(), fecha_inicio: f1, fecha_fin: f2 });
    } else {
      const { results } = await runAcrossCajas(caja, async (qFn) => {
        const c = (!esMulti && caja) ? `AND CAJA = '${sqlStr(caja)}'` : '';
        const rows = await qFn(
          `SELECT SUM(VALORVENTA) AS col FROM transaccion WHERE FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' ${c} ${u} AND FPAGOEFECTIVO = 'EFECTIVO'`
        ).catch(() => []);
        return parseFloat(rows[0] && rows[0].col !== undefined ? rows[0].col : 0) || 0;
      });
      const total = results.reduce((s, v) => s + v, 0);
      res.json({ ok: true, venta_efectivo: total, fecha_inicio: f1, fecha_fin: f2, caja: caja || '', usuario: usuario || '' });
    }
  } catch (err) {
    console.error('[cierre/ventas_efectivo] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// GET /api/cierre/credito?fecha_inicio=YYYY-MM-DD&fecha_fin=YYYY-MM-DD&caja=X&usuario=Y
// Ventas a credito desde tabla CREDITO
router.get('/cierre/credito', async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin, caja, usuario } = req.query;
    if (!fecha_inicio || !fecha_fin) {
      return res.status(400).json({ error: 'fecha_inicio y fecha_fin requeridos' });
    }
    const f1 = sqlStr(fecha_inicio);
    const f2 = sqlStr(fecha_fin);
    const f2e = sqlStr(new Date(new Date(f2).getTime() + 86400000).toISOString().split('T')[0]);
    const f1md = fecha_inicio.replace(/-/g, '');
    const u = usuario ? `AND UPPER(TRIM(USUARIO)) = UPPER('${sqlStr(usuario)}')` : '';

    const { results } = await runAcrossCajas(caja, async (qFn) => {
      const c = (!getTargetCajas(caja) && caja) ? `AND CAJA = '${sqlStr(caja)}'` : '';
      const rows = await qFn(
        `SELECT SUM(VALORVENTA) AS col FROM CREDITO WHERE (FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' OR LEFT(FECHA_T,10) = '${f1}' OR LEFT(FECHA_T,8) = '${f1md}') ${c} ${u} AND UPPER(TRIM(FPAGOEFECTIVO)) = 'CREDITO'`
      ).catch(() => []);
      return parseFloat(rows[0] && rows[0].col !== undefined ? rows[0].col : 0) || 0;
    });
    const total = results.reduce((s, v) => s + v, 0);
    res.json({ ok: true, venta_credito: total, fecha_inicio: f1, fecha_fin: f2, caja: caja || '', usuario: usuario || '' });
  } catch (err) {
    console.error('[cierre/credito] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// GET /api/cierre/ubicaciones?fecha_inicio=YYYY-MM-DD&fecha_fin=YYYY-MM-DD&caja=X&usuario=Y
// Venta por ubicacion desde TRANSA_ARTICULO (agrupado por UBICACION)
router.get('/cierre/ubicaciones', async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin, caja, usuario } = req.query;
    if (!fecha_inicio || !fecha_fin) {
      return res.status(400).json({ error: 'fecha_inicio y fecha_fin requeridos' });
    }
    const f1 = sqlStr(fecha_inicio);
    const f2 = sqlStr(fecha_fin);
    const f2e = sqlStr(new Date(new Date(f2).getTime() + 86400000).toISOString().split('T')[0]);
    const esMulti = Boolean(getTargetCajas(caja || ''));
    const c = (!esMulti && caja) ? `AND V_CAJA = '${sqlStr(caja)}'` : '';
    const u = usuario ? `AND UPPER(TRIM(V_USUARIO)) = UPPER('${sqlStr(usuario)}')` : '';

    const { multi, results } = await runAcrossCajas(caja || '', async (qFn) => {
      return await qFn(
        `SELECT UBICACION, SUM(TOTAL) AS col FROM TRANSA_ARTICULO WHERE VFECHA >= '${f1}' AND VFECHA < '${f2e}' ${c} ${u} GROUP BY UBICACION ORDER BY UBICACION`
      ).catch(() => []);
    });
    if (!multi) {
      return res.json({ ok: true, ubicaciones: results[0] || [], fecha_inicio: f1, fecha_fin: f2 });
    }
    const merged = {};
    results.flat().forEach(r => {
      const k = String(r.UBICACION || '').trim();
      merged[k] = (merged[k] || 0) + (Number(r.col) || 0);
    });
    const ubicaciones = Object.keys(merged).sort().map(k => ({ UBICACION: k, col: merged[k] }));
    res.json({ ok: true, ubicaciones, fecha_inicio: f1, fecha_fin: f2 });
  } catch (err) {
    console.error('[cierre/ubicaciones] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// GET /api/cierre/credito_historial?fecha_inicio=YYYY-MM-DD&fecha_fin=YYYY-MM-DD&cliente=X&caja=Y&usuario=Z
// Historial de ventas a credito por cliente
router.get('/cierre/credito_historial', async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin, cliente, caja, usuario } = req.query;
    if (!fecha_inicio || !fecha_fin) {
      return res.status(400).json({ error: 'fecha_inicio y fecha_fin requeridos' });
    }
    const f1 = sqlStr(fecha_inicio);
    const f2 = sqlStr(fecha_fin);
    const f2e = sqlStr(new Date(new Date(f2).getTime() + 86400000).toISOString().split('T')[0]);
    const cli = cliente ? `AND VCLIENTE = '${sqlStr(cliente)}'` : '';
    const u = usuario ? `AND UPPER(TRIM(USUARIO)) = UPPER('${sqlStr(usuario)}')` : '';
    const esMulti = Boolean(getTargetCajas(caja || ''));
    const c = (!esMulti && caja) ? `AND CAJA = '${sqlStr(caja)}'` : '';

    const { results } = await runAcrossCajas(caja || '', async (qFn, cajaNom) => {
      const rows = await qFn(
        `SELECT NUMERO, VCLIENTE, VALORVENTA, FECHA_T, CAJA, FPAGOEFECTIVO FROM CREDITO WHERE FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' ${cli} ${c} ${u}`
      ).catch(() => []);
      return cajaNom ? rows.map(r => ({ ...r, CAJA: cajaNom })) : rows;
    });
    res.json({ ok: true, historial: results.flat(), fecha_inicio: f1, fecha_fin: f2 });
  } catch (err) {
    console.error('[cierre/credito_historial] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// GET /api/cierre/gastos_historial?fecha_inicio=YYYY-MM-DD&fecha_fin=YYYY-MM-DD&cliente=X&caja=Y&usuario=Z
// Historial de gastos
router.get('/cierre/gastos_historial', async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin, cliente, caja, usuario } = req.query;
    if (!fecha_inicio || !fecha_fin) {
      return res.status(400).json({ error: 'fecha_inicio y fecha_fin requeridos' });
    }
    const f1 = sqlStr(fecha_inicio);
    const f2 = sqlStr(fecha_fin);
    const f2e = sqlStr(new Date(new Date(f2).getTime() + 86400000).toISOString().split('T')[0]);
    const usrFilter = usuario || cliente;
    const u = usrFilter ? `AND UPPER(TRIM(USUARIO)) = UPPER('${sqlStr(usrFilter)}')` : '';
    const esMulti = Boolean(getTargetCajas(caja || ''));
    const c = (!esMulti && caja) ? `AND CAJA = '${sqlStr(caja)}'` : '';

    const { results } = await runAcrossCajas(caja || '', async (qFn, cajaNom) => {
      const rows = await qFn(
        `SELECT DESCRIPCIONSALIDA, VALORSALIDA, FECHA, TIPODEGASTO, CAJA, USUARIO FROM gastos WHERE FECHA >= '${f1}' AND FECHA < '${f2e}' ${c} ${u}`
      ).catch(() => []);
      return cajaNom ? rows.map(r => ({ ...r, CAJA: cajaNom })) : rows;
    });
    res.json({ ok: true, historial: results.flat(), fecha_inicio: f1, fecha_fin: f2 });
  } catch (err) {
    console.error('[cierre/gastos_historial] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// GET /api/cierre/abonos_historial?fecha_inicio=YYYY-MM-DD&fecha_fin=YYYY-MM-DD&cliente=X&caja=Y&usuario=Z
// Historial de abonos por cliente
router.get('/cierre/abonos_historial', async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin, cliente, caja, usuario } = req.query;
    if (!fecha_inicio || !fecha_fin) {
      return res.status(400).json({ error: 'fecha_inicio y fecha_fin requeridos' });
    }
    const f1 = sqlStr(fecha_inicio);
    const f2 = sqlStr(fecha_fin);
    const f2e = sqlStr(new Date(new Date(f2).getTime() + 86400000).toISOString().split('T')[0]);
    const usrFilter = usuario || cliente;
    const u = usrFilter ? `AND UPPER(TRIM(USUARIO)) = UPPER('${sqlStr(usrFilter)}')` : '';
    const esMulti = Boolean(getTargetCajas(caja || ''));
    const c = (!esMulti && caja) ? `AND CAJA = '${sqlStr(caja)}'` : '';

    const { results } = await runAcrossCajas(caja || '', async (qFn) => {
      return await qFn(
        `SELECT NUMERO, CLIENTE, USUARIO, VALOR, FECHA, FDEPAGO FROM ABO_CLI WHERE FECHA >= '${f1}' AND FECHA < '${f2e}' ${c} ${u}`
      ).catch(() => []);
    });
    res.json({ ok: true, historial: results.flat(), fecha_inicio: f1, fecha_fin: f2 });
  } catch (err) {
    console.error('[cierre/abonos_historial] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

async function consultarResumenEnBd(qFn, { f1, f2e, f1md, f2md, c, u }) {
  const toNum = (v) => {
    if (v === null || v === undefined) return 0;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  let ventaContado = 0;
  try {
    const rows = await qFn(`SELECT SUM(VALORVENTA) AS col FROM transaccion WHERE (FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' OR LEFT(FECHA_T,10) = '${f1}' OR LEFT(FECHA_T,8) = '${f1md}') ${c} ${u} AND (UPPER(TRIM(FPAGOEFECTIVO)) = 'EFECTIVO' OR FPAGOEFECTIVO = 'EFECTIVO')`);
    ventaContado = toNum(rows[0] && rows[0].col);
  } catch (_) {}

  let ventaCredito = 0;
  try {
    const rows = await qFn(`SELECT SUM(VALORVENTA) AS col FROM CREDITO WHERE (FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' OR LEFT(FECHA_T,10) = '${f1}' OR LEFT(FECHA_T,8) = '${f1md}') ${c} ${u} AND (UPPER(TRIM(FPAGOEFECTIVO)) = 'CREDITO' OR FPAGOEFECTIVO = 'CREDITO')`);
    ventaCredito = toNum(rows[0] && rows[0].col);
  } catch (_) {}

  let gastos = 0;
  try {
    const rows = await qFn(`SELECT SUM(VALORSALIDA) AS col FROM gastos WHERE (FECHA >= '${f1}' AND FECHA < '${f2e}' OR LEFT(FECHA,10) = '${f1}' OR LEFT(FECHA,8) = '${f1md}') ${c} ${u}`);
    gastos = toNum(rows[0] && rows[0].col);
  } catch (_) {}

  let abonos = 0;
  try {
    const rows = await qFn(`SELECT SUM(VALOR) AS col FROM ABO_CLI WHERE (FECHA >= '${f1}' AND FECHA < '${f2e}' OR LEFT(FECHA,10) = '${f1}' OR LEFT(FECHA,8) = '${f1md}') ${c} ${u}`);
    abonos = toNum(rows[0] && rows[0].col);
  } catch (_) {}

  let devoluciones = 0;
  try {
    const rows = await qFn(`SELECT SUM(VALORVENTA) AS col FROM DEVOLUCION WHERE (FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' OR LEFT(FECHA_T,10) = '${f1}' OR LEFT(FECHA_T,8) = '${f1md}') ${c} ${u}`);
    devoluciones = toNum(rows[0] && rows[0].col);
  } catch (_) {}

  let otrasFormas = 0;
  try {
    const sql = `
      SELECT SUM(VALOR) AS col FROM (
        SELECT VALORVENTA AS VALOR FROM transaccion WHERE (FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' OR LEFT(FECHA_T,10) = '${f1}' OR LEFT(FECHA_T,8) = '${f1md}') ${c} ${u} AND UPPER(TRIM(FPAGOEFECTIVO)) <> 'EFECTIVO' AND UPPER(TRIM(FPAGOEFECTIVO)) <> 'CREDITO'
        UNION ALL
        SELECT VALOR AS VALOR FROM MEDIOPAGO2 WHERE FECHA BETWEEN '${f1md}' AND '${f2md}' ${c} ${u}
      ) AS t`;
    const rows = await qFn(sql);
    otrasFormas = toNum(rows[0] && rows[0].col);
  } catch (_) {}

  let descuento = 0;
  try {
    const rows = await qFn(`SELECT SUM(DESCUENTO) AS col FROM transaccion WHERE (FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' OR LEFT(FECHA_T,10) = '${f1}' OR LEFT(FECHA_T,8) = '${f1md}') ${c} ${u}`);
    descuento = toNum(rows[0] && rows[0].col);
  } catch (_) {}

  return { ventaContado, ventaCredito, descuento, gastos, abonos, devoluciones, otrasFormas };
}

// GET /api/cierre/resumen?fecha_inicio=YYYY-MM-DD&fecha_fin=YYYY-MM-DD&caja=X&usuario=Y
router.get('/cierre/resumen', async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin, caja, usuario } = req.query;

    if (!fecha_inicio || !fecha_fin) {
      return res.status(400).json({ error: 'fecha_inicio y fecha_fin requeridos' });
    }

    const f1 = sqlStr(fecha_inicio);
    const f2 = sqlStr(fecha_fin);
    const f2e = sqlStr(new Date(new Date(f2).getTime() + 86400000).toISOString().split('T')[0]);
    const f1md = fecha_inicio.replace(/-/g, '');
    const f2md = fecha_fin.replace(/-/g, '');
    const u = usuario ? `AND UPPER(TRIM(USUARIO)) = UPPER('${sqlStr(usuario)}')` : '';
    const esMulti = Boolean(getTargetCajas(caja));

    const { results } = await runAcrossCajas(caja, async (qFn) => {
      const c = (!esMulti && caja) ? `AND CAJA = '${sqlStr(caja)}'` : '';
      return await consultarResumenEnBd(qFn, { f1, f2e, f1md, f2md, c, u });
    });

    const tot = results.reduce((acc, r) => ({
      ventaContado: acc.ventaContado + r.ventaContado,
      ventaCredito: acc.ventaCredito + r.ventaCredito,
      descuento: acc.descuento + r.descuento,
      gastos: acc.gastos + r.gastos,
      abonos: acc.abonos + r.abonos,
      devoluciones: acc.devoluciones + r.devoluciones,
      otrasFormas: acc.otrasFormas + r.otrasFormas
    }), { ventaContado: 0, ventaCredito: 0, descuento: 0, gastos: 0, abonos: 0, devoluciones: 0, otrasFormas: 0 });

    const totalVenta = tot.ventaContado + tot.ventaCredito + tot.abonos + tot.otrasFormas;
    const totalEfectivo = tot.ventaContado + tot.abonos - tot.devoluciones - tot.gastos;

    res.json({
      fecha_inicio,
      fecha_fin,
      caja: caja || '',
      usuario: usuario || '',
      venta_contado: tot.ventaContado,
      venta_credito: tot.ventaCredito,
      descuento: tot.descuento,
      gastos: tot.gastos,
      abonos: tot.abonos,
      devoluciones: tot.devoluciones,
      otras_formas: tot.otrasFormas,
      total_venta: totalVenta,
      total_efectivo: totalEfectivo
    });
  } catch (err) {
    console.error('[cierre/resumen] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

module.exports = router;