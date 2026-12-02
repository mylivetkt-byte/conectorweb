const express = require('express');
const { query } = require('../db/hfsql');

const router = express.Router();

function sqlStr(v) {
  return String(v).replace(/'/g, "''");
}

// GET /api/cierre/cajas — cajas disponibles
router.get('/cierre/cajas', async (req, res) => {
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
    const c = caja ? `AND CAJA = '${sqlStr(caja)}'` : '';
    const u = usuario ? `AND USUARIO = '${sqlStr(usuario)}'` : '';
    const t = tipodegasto ? `AND TIPODEGASTO = '${sqlStr(tipodegasto)}'` : '';

    const sql = `
      SELECT SUM(VALORSALIDA) AS col FROM gastos
      WHERE FECHA >= '${f1}' AND FECHA < '${f2e}'
      ${c} ${u} ${t}`;
    const rows = await query(sql);
    const total = rows[0] && rows[0].col !== undefined ? rows[0].col : 0;
    res.json({ ok: true, gastos: parseFloat(total) || 0, fecha_inicio: f1, fecha_fin: f2, caja: caja || '', usuario: usuario || '', tipodegasto: tipodegasto || '' });
  } catch (err) {
    console.error('[cierre/gastos] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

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
    const c = caja ? `AND CAJA = '${sqlStr(caja)}'` : '';
    const u = usuario ? `AND USUARIO = '${sqlStr(usuario)}'` : '';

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

    const rows = await query(sql);
    res.json({ ok: true, detalle: rows || [], fecha_inicio: f1, fecha_fin: f2 });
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
    const c = caja ? `AND CAJA = '${sqlStr(caja)}'` : '';
    const u = usuario ? `AND USUARIO = '${sqlStr(usuario)}'` : '';

    // Query UNION ALL de otras formas de pago
    const sql = `
      SELECT SUM(VALOR) AS col FROM (
        SELECT VALORVENTA AS VALOR FROM transaccion WHERE FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' ${c} ${u} AND FPAGOEFECTIVO <> 'EFECTIVO' AND FPAGOEFECTIVO <> 'CREDITO'
        UNION ALL
        SELECT VALOR AS VALOR FROM MEDIOPAGO2 WHERE FECHA BETWEEN '${f1md}' AND '${f2md}' ${c} ${u}
      ) AS t`;
    const rows = await query(sql);
    const total = rows[0] && rows[0].col !== undefined ? rows[0].col : 0;
    res.json({ ok: true, otras_formas: parseFloat(total) || 0, fecha_inicio: f1, fecha_fin: f2, caja: caja || '', usuario: usuario || '' });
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
    const c = caja ? `AND CAJA = '${sqlStr(caja)}'` : '';
    const u = usuario ? `AND USUARIO = '${sqlStr(usuario)}'` : '';

    // Si se pasa ?detalle=1 devuelve filas individuales, si no devuelve SUM
    if (req.query.detalle === '1') {
      const rows = await query(
        `SELECT NUMERO, VCLIENTE, VALORVENTA, FECHA_T, CAJA, USUARIO FROM transaccion WHERE FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' ${c} ${u} AND FPAGOEFECTIVO = 'EFECTIVO' ORDER BY FECHA_T DESC`
      );
      res.json({ ok: true, rows: rows || [], fecha_inicio: f1, fecha_fin: f2 });
    } else {
      const rows = await query(
        `SELECT SUM(VALORVENTA) AS col FROM transaccion WHERE FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' ${c} ${u} AND FPAGOEFECTIVO = 'EFECTIVO'`
      );
      const total = rows[0] && rows[0].col !== undefined ? rows[0].col : 0;
      res.json({ ok: true, venta_efectivo: parseFloat(total) || 0, fecha_inicio: f1, fecha_fin: f2, caja: caja || '', usuario: usuario || '' });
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
    const c = caja ? `AND CAJA = '${sqlStr(caja)}'` : '';
    const u = usuario ? `AND USUARIO = '${sqlStr(usuario)}'` : '';

    const rows = await query(
      `SELECT SUM(VALORVENTA) AS col FROM CREDITO WHERE FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' ${c} ${u} AND FPAGOEFECTIVO = 'CREDITO'`
    );
    const total = rows[0] && rows[0].col !== undefined ? rows[0].col : 0;
    res.json({ ok: true, venta_credito: parseFloat(total) || 0, fecha_inicio: f1, fecha_fin: f2, caja: caja || '', usuario: usuario || '' });
  } catch (err) {
    console.error('[cierre/credito] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// GET /api/cierre/ubicaciones?fecha_inicio=YYYY-MM-DD&fecha_fin=YYYY-MM-DD
// Venta por ubicacion desde TRANSA_ARTICULO (agrupado por UBICACION)
router.get('/cierre/ubicaciones', async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin } = req.query;
    if (!fecha_inicio || !fecha_fin) {
      return res.status(400).json({ error: 'fecha_inicio y fecha_fin requeridos' });
    }
    const f1 = sqlStr(fecha_inicio);
    const f2 = sqlStr(fecha_fin);
    const f2e = sqlStr(new Date(new Date(f2).getTime() + 86400000).toISOString().split('T')[0]);

    const rows = await query(
      `SELECT UBICACION, SUM(TOTAL) AS col FROM TRANSA_ARTICULO WHERE VFECHA >= '${f1}' AND VFECHA < '${f2e}' GROUP BY UBICACION ORDER BY UBICACION`
    );
    res.json({ ok: true, ubicaciones: rows || [], fecha_inicio: f1, fecha_fin: f2 });
  } catch (err) {
    console.error('[cierre/ubicaciones] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// GET /api/cierre/credito_historial?fecha_inicio=YYYY-MM-DD&fecha_fin=YYYY-MM-DD&cliente=X
// Historial de ventas a credito por cliente
router.get('/cierre/credito_historial', async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin, cliente } = req.query;
    if (!fecha_inicio || !fecha_fin) {
      return res.status(400).json({ error: 'fecha_inicio y fecha_fin requeridos' });
    }
    const f1 = sqlStr(fecha_inicio);
    const f2 = sqlStr(fecha_fin);
    const f2e = sqlStr(new Date(new Date(f2).getTime() + 86400000).toISOString().split('T')[0]);
    const c = cliente ? `AND VCLIENTE = '${sqlStr(cliente)}'` : '';
    const u = ''; // ya viene en cliente

    const rows = await query(
      `SELECT NUMERO, VCLIENTE, VALORVENTA, FECHA_T, CAJA, FPAGOEFECTIVO FROM CREDITO WHERE FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' ${c}`
    );
    res.json({ ok: true, historial: rows, fecha_inicio: f1, fecha_fin: f2 });
  } catch (err) {
    console.error('[cierre/credito_historial] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// GET /api/cierre/gastos_historial?fecha_inicio=YYYY-MM-DD&fecha_fin=YYYY-MM-DD&cliente=X
// Historial de gastos por cliente
router.get('/cierre/gastos_historial', async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin, cliente } = req.query;
    if (!fecha_inicio || !fecha_fin) {
      return res.status(400).json({ error: 'fecha_inicio y fecha_fin requeridos' });
    }
    const f1 = sqlStr(fecha_inicio);
    const f2 = sqlStr(fecha_fin);
    const f2e = sqlStr(new Date(new Date(f2).getTime() + 86400000).toISOString().split('T')[0]);
    const c = cliente ? `AND USUARIO = '${sqlStr(cliente)}'` : '';

    const rows = await query(
      `SELECT DESCRIPCIONSALIDA, VALORSALIDA, FECHA, TIPODEGASTO, CAJA, USUARIO FROM gastos WHERE FECHA >= '${f1}' AND FECHA < '${f2e}' ${c}`
    );
    res.json({ ok: true, historial: rows, fecha_inicio: f1, fecha_fin: f2 });
  } catch (err) {
    console.error('[cierre/gastos_historial] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// GET /api/cierre/abonos_historial?fecha_inicio=YYYY-MM-DD&fecha_fin=YYYY-MM-DD&cliente=X
// Historial de abonos por cliente
router.get('/cierre/abonos_historial', async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin, cliente } = req.query;
    if (!fecha_inicio || !fecha_fin) {
      return res.status(400).json({ error: 'fecha_inicio y fecha_fin requeridos' });
    }
    const f1 = sqlStr(fecha_inicio);
    const f2 = sqlStr(fecha_fin);
    const f2e = sqlStr(new Date(new Date(f2).getTime() + 86400000).toISOString().split('T')[0]);
    const c = cliente ? `AND USUARIO = '${sqlStr(cliente)}'` : '';

    const rows = await query(
      `SELECT NUMERO, CLIENTE, USUARIO, VALOR, FECHA, FDEPAGO FROM ABO_CLI WHERE FECHA >= '${f1}' AND FECHA < '${f2e}' ${c}`
    );
    res.json({ ok: true, historial: rows, fecha_inicio: f1, fecha_fin: f2 });
  } catch (err) {
    console.error('[cierre/abonos_historial] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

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
    const c = caja ? `AND CAJA = '${sqlStr(caja)}'` : '';
    const u = usuario ? `AND USUARIO = '${sqlStr(usuario)}'` : '';

    const toNum = (v) => {
      if (v === null || v === undefined) return 0;
      const n = Number(v);
      return Number.isFinite(n) ? n : 0;
    };

    // --- ventas de contado (ventas_efectivo) ---
    let ventaContado = 0;
    try {
      const rows = await query(
        `SELECT SUM(VALORVENTA) AS col FROM transaccion WHERE FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' ${c} ${u} AND FPAGOEFECTIVO = 'EFECTIVO'`
      );
      ventaContado = toNum(rows[0] && rows[0].col);
    } catch (_) { /* fallthrough: queda en 0 */ }

    // --- venta credito ---
    let ventaCredito = 0;
    try {
      const rows = await query(
        `SELECT SUM(VALORVENTA) AS col FROM CREDITO WHERE FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' ${c} ${u} AND FPAGOEFECTIVO = 'CREDITO'`
      );
      ventaCredito = toNum(rows[0] && rows[0].col);
    } catch (_) { /* fallthrough: queda en 0 */ }

    // --- gastos ---
    let gastos = 0;
    try {
      const rows = await query(
        `SELECT SUM(VALORSALIDA) AS col FROM gastos WHERE FECHA >= '${f1}' AND FECHA < '${f2e}' ${c} ${u}`
      );
      gastos = toNum(rows[0] && rows[0].col);
    } catch (_) { /* fallthrough: queda en 0 */ }

    // --- abonos ---
    let abonos = 0;
    try {
      const rows = await query(
        `SELECT SUM(VALOR) AS col FROM ABO_CLI WHERE FECHA >= '${f1}' AND FECHA < '${f2e}' ${c} ${u}`
      );
      abonos = toNum(rows[0] && rows[0].col);
    } catch (_) { /* fallthrough: queda en 0 */ }

    // --- devoluciones ---
    let devoluciones = 0;
    try {
      const rows = await query(
        `SELECT SUM(VALORVENTA) AS col FROM DEVOLUCION WHERE FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' ${c} ${u}`
      );
      devoluciones = toNum(rows[0] && rows[0].col);
    } catch (_) { /* fallthrough: queda en 0 */ }

    // --- otras formas de pago ---
    let otrasFormas = 0;
    try {
      const sql = `
        SELECT SUM(VALOR) AS col FROM (
          SELECT VALORVENTA AS VALOR FROM transaccion WHERE FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' ${c} ${u} AND FPAGOEFECTIVO <> 'EFECTIVO' AND FPAGOEFECTIVO <> 'CREDITO'
          UNION ALL
          SELECT VALOR AS VALOR FROM MEDIOPAGO2 WHERE FECHA BETWEEN '${f1md}' AND '${f2md}' ${c} ${u}
        ) AS t`;
      const rows = await query(sql);
      otrasFormas = toNum(rows[0] && rows[0].col);
    } catch (_) { /* fallthrough: queda en 0 */ }

    // --- descuento (columna DESCUENTO en transaccion) ---
    let descuento = 0;
    try {
      const rows = await query(
        `SELECT SUM(DESCUENTO) AS col FROM transaccion WHERE FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' ${c} ${u}`
      );
      descuento = toNum(rows[0] && rows[0].col);
    } catch (_) { /* fallthrough: queda en 0 */ }

    const totalVenta = ventaContado + ventaCredito + abonos + otrasFormas;
    const totalEfectivo = ventaContado + abonos - devoluciones - gastos;

    res.json({
      fecha_inicio,
      fecha_fin,
      caja: caja || '',
      usuario: usuario || '',
      venta_contado: ventaContado,
      venta_credito: ventaCredito,
      descuento,
      gastos,
      abonos,
      devoluciones,
      otras_formas: otrasFormas,
      total_venta: totalVenta,
      total_efectivo: totalEfectivo
    });
  } catch (err) {
    console.error('[cierre/resumen] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

module.exports = router;