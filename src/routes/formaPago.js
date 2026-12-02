const express = require('express');
const { query } = require('../db/hfsql');
const router = express.Router();

function sqlStr(v) {
  if (v === null || v === undefined) return '';
  return String(v).replace(/'/g, "''");
}

function sanitizeRows(rows) {
  return (rows || []).map(r => {
    const o = {};
    for (const k of Object.keys(r)) {
      o[k] = typeof r[k] === 'bigint' ? r[k].toString() : (r[k] !== null && typeof r[k] === 'string' ? r[k].trim() : r[k]);
    }
    return o;
  });
}

// GET /api/forma-pago/medios - listar formas de pago de la tabla fpago
router.get('/medios', async (req, res) => {
  try {
    const rows = await query('SELECT NOMBRE, TIPO, idfpago FROM fpago ORDER BY NOMBRE');
    const safe = sanitizeRows(rows);
    res.json({ ok: true, medios: safe });
  } catch (err) {
    console.error('[forma-pago] ERROR medios:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/forma-pago/recientes - listar últimas transacciones
router.get('/recientes', async (req, res) => {
  try {
    const rows = await query(`
      SELECT TOP 30 NUMERO, FPAGOEFECTIVO, VALORVENTA, FECHA_T, VCLIENTE, CAJA, ID_COMPRO, USUARIO, HORA
      FROM transaccion
      ORDER BY ID_COMPRO DESC
    `);
    const safe = sanitizeRows(rows);
    res.json({ ok: true, facturas: safe });
  } catch (err) {
    console.error('[forma-pago] ERROR recientes:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/forma-pago/factura/:numero - buscar factura por columna NUMERO
router.get('/factura/:numero', async (req, res) => {
  try {
    const rawParam = (req.params.numero || '').trim();
    if (!rawParam) {
      return res.status(400).json({ error: 'Número de factura es requerido' });
    }
    const num = sqlStr(rawParam);
    const numClean = sqlStr(rawParam.replace(/^FAV/i, '').trim());

    // 1. Coincidencia EXACTA primero: debe traer solo la factura escrita si existe
    let rows = await query(`
      SELECT TOP 20 NUMERO, FPAGOEFECTIVO, VALORVENTA, FECHA_T, VCLIENTE, CAJA, ID_COMPRO, USUARIO, HORA
      FROM transaccion
      WHERE NUMERO = '${num}' OR NUMERO = '${num.toUpperCase()}' OR NUMERO = '${numClean}' OR NUMERO = 'FAV${numClean}'
      ORDER BY ID_COMPRO DESC
    `);

    // 2. SOLO si NO existe ninguna coincidencia exacta con o sin FAV, buscar por prefijo
    if (!rows || rows.length === 0) {
      rows = await query(`
        SELECT TOP 20 NUMERO, FPAGOEFECTIVO, VALORVENTA, FECHA_T, VCLIENTE, CAJA, ID_COMPRO, USUARIO, HORA
        FROM transaccion
        WHERE NUMERO LIKE '${num}%' OR NUMERO LIKE 'FAV${numClean}%'
        ORDER BY ID_COMPRO DESC
      `);
    }

    const safe = sanitizeRows(rows);
    res.json({ ok: true, facturas: safe });
  } catch (err) {
    console.error('[forma-pago] ERROR buscar factura:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/forma-pago/cambiar - cambiar forma de pago de una factura en transaccion
router.put('/cambiar', async (req, res) => {
  try {
    const { id_compro, numero, nuevaFormaPago } = req.body;
    const pago = (nuevaFormaPago || '').trim();
    if (!pago) {
      return res.status(400).json({ error: 'Debe seleccionar una forma de pago válida' });
    }

    let whereClause = '';
    if (id_compro) {
      whereClause = `ID_COMPRO = ${id_compro}`;
    } else if (numero) {
      whereClause = `NUMERO = '${sqlStr(numero.trim())}'`;
    } else {
      return res.status(400).json({ error: 'id_compro o numero es requerido' });
    }

    // Verificar si existe la transacción
    const prev = await query(`SELECT TOP 1 NUMERO, FPAGOEFECTIVO, VALORVENTA, VCLIENTE FROM transaccion WHERE ${whereClause}`);
    if (!prev || prev.length === 0) {
      return res.status(404).json({ error: 'Factura/Transacción no encontrada' });
    }

    const facturaAnterior = prev[0];
    const fpagoAnterior = (facturaAnterior.FPAGOEFECTIVO || '').trim();

    // Actualizar la forma de pago en transaccion
    await query(`UPDATE transaccion SET FPAGOEFECTIVO = '${sqlStr(pago)}' WHERE ${whereClause}`);

    // Consultar el registro actualizado
    const updated = await query(`SELECT NUMERO, FPAGOEFECTIVO, VALORVENTA, FECHA_T, VCLIENTE, CAJA, ID_COMPRO FROM transaccion WHERE ${whereClause}`);
    const safe = sanitizeRows(updated);

    res.json({
      ok: true,
      message: `Forma de pago de la factura #${facturaAnterior.NUMERO} cambiada de "${fpagoAnterior}" a "${pago}" con éxito`,
      factura: safe[0] || null
    });
  } catch (err) {
    console.error('[forma-pago] ERROR cambiar forma pago:', err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
