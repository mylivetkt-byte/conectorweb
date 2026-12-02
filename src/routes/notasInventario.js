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

async function getInventario1Count() {
  const rows = await query('SELECT COUNT(*) AS cnt FROM INVENTARIO1').catch(() => []);
  return Number(rows?.[0]?.cnt || 0);
}

// GET /api/notas-inventario/auxiliares - proveedores, ubicaciones, bodegas y siguiente consecutivo
router.get('/auxiliares', async (req, res) => {
  try {
    const [provsRows, ubicaRows, totalInv1] = await Promise.all([
      query('SELECT NOMBRE FROM proveedo ORDER BY NOMBRE').catch(() => []),
      query('SELECT NOMBRE FROM ubica ORDER BY NOMBRE').catch(() => []),
      getInventario1Count()
    ]);

    const proveedores = Array.from(new Set(
      (provsRows || []).map(r => (r.NOMBRE || '').trim()).filter(Boolean)
    ));
    if (!proveedores.includes('PROVEEDORES VARIOS')) {
      proveedores.unshift('PROVEEDORES VARIOS');
    }

    const ubicaciones = Array.from(new Set(
      (ubicaRows || []).map(r => (r.NOMBRE || '').trim()).filter(Boolean)
    ));

    res.json({
      ok: true,
      proveedores,
      ubicaciones,
      siguienteNumeroIngreso: `I-${totalInv1}`,
      siguienteNumeroSalida: `S-${totalInv1}`
    });
  } catch (err) {
    console.error('[notas-inventario] ERROR auxiliares:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/notas-inventario/siguiente-numero?modo=INGRESO|SALIDA
// Fiel a WinDev: "I-" + HNbRec(INVENTARIO1) o "S-" + HNbRec(INVENTARIO1)
router.get('/siguiente-numero', async (req, res) => {
  try {
    const modo = (req.query.modo || 'INGRESO').toUpperCase().trim();
    const prefijo = modo === 'SALIDA' ? 'S-' : 'I-';

    const totalInv1 = await getInventario1Count();
    const numero = `${prefijo}${totalInv1}`;

    res.json({
      ok: true,
      modo,
      totalInv1,
      numero
    });
  } catch (err) {
    console.error('[notas-inventario] ERROR siguiente-numero:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/notas-inventario/buscar-articulo?q=...
// Búsqueda para COMBO_ARTICULOS (NOMBRE, CODIGOA, BARRAS)
router.get('/buscar-articulo', async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    if (!q) return res.json({ ok: true, items: [] });

    const s = sqlStr(q);
    const barrasCols = [];
    for (let i = 1; i <= 15; i++) {
      barrasCols.push(`BARRAS${i} = '${s}'`);
    }

    const sql = `
      SELECT TOP 40
        CODIGOA,
        NOMBRE,
        COMPRA,
        EXISTENCIA,
        VENTA1,
        BARRAS,
        UBICA,
        IMPTO,
        p_costo,
        p_venta,
        CAJAPOR,
        DTO
      FROM ARTICULOS
      WHERE NOMBRE = '${s}'
         OR CODIGOA = '${s}'
         OR BARRAS = '${s}'
         OR ${barrasCols.join(' OR ')}
         OR NOMBRE LIKE '${s}%'
         OR CODIGOA LIKE '${s}%'
         OR BARRAS LIKE '${s}%'
      ORDER BY NOMBRE ASC
    `;

    const rows = await query(sql);
    const items = sanitizeRows(rows).map(r => ({
      CODIGOA: (r.CODIGOA || '').trim(),
      NOMBRE: (r.NOMBRE || '').trim(),
      COMPRA: Number(r.COMPRA || 0),
      EXISTENCIA: Number(r.EXISTENCIA || 0),
      VENTA1: Number(r.VENTA1 || 0),
      BARRAS: (r.BARRAS || '').trim(),
      UBICA: (r.UBICA || '').trim(),
      IMPTO: Number(r.IMPTO || 0),
      p_costo: Number(r.p_costo || 0),
      p_venta: Number(r.p_venta || 0),
      CAJAPOR: Number(r.CAJAPOR || 0),
      DTO: Number(r.DTO || 0)
    }));

    // Priorizar coincidencia exacta según WinDev:
    // 1. NOMBRE exacto
    // 2. CODIGOA exacto
    // 3. BARRAS exacto
    const qUp = q.toUpperCase();
    items.sort((a, b) => {
      const aNom = (a.NOMBRE || '').toUpperCase();
      const bNom = (b.NOMBRE || '').toUpperCase();
      const aCod = (a.CODIGOA || '').toUpperCase();
      const bCod = (b.CODIGOA || '').toUpperCase();
      const aBar = (a.BARRAS || '').toUpperCase();
      const bBar = (b.BARRAS || '').toUpperCase();

      const aExact = (aNom === qUp ? 1 : (aCod === qUp ? 2 : (aBar === qUp ? 3 : 4)));
      const bExact = (bNom === qUp ? 1 : (bCod === qUp ? 2 : (bBar === qUp ? 3 : 4)));
      if (aExact !== bExact) return aExact - bExact;
      return aNom.localeCompare(bNom);
    });

    res.json({ ok: true, items });
  } catch (err) {
    console.error('[notas-inventario] ERROR buscar-articulo:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/notas-inventario - consultar notas guardadas
router.get('/', async (req, res) => {
  try {
    const { search, fechaInicio, fechaFin, modo } = req.query;
    const whereClauses = [];

    if (search && search.trim()) {
      const s = sqlStr(search.trim());
      whereClauses.push(`(NUMERO LIKE '%${s}%' OR PROVEEDOR LIKE '%${s}%' OR USUARIO LIKE '%${s}%')`);
    }
    if (fechaInicio && fechaInicio.trim()) {
      whereClauses.push(`FECHA >= '${sqlStr(fechaInicio.trim())} 00:00:00'`);
    }
    if (fechaFin && fechaFin.trim()) {
      whereClauses.push(`FECHA <= '${sqlStr(fechaFin.trim())} 23:59:59'`);
    }
    if (modo && modo.trim()) {
      whereClauses.push(`MODO = '${sqlStr(modo.trim())}'`);
    }

    const whereStr = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const sql = `
      SELECT TOP 200 *
      FROM NOTADEINVENTARIO
      ${whereStr}
      ORDER BY FECHA DESC, IDNOTADEINVENTARIO DESC
    `;

    const rows = await query(sql);
    const items = sanitizeRows(rows).map(r => ({
      ...r,
      TOTAL: Number(r.TOTAL || 0),
      FECHA_STR: r.FECHA ? String(r.FECHA).substring(0, 10) : ''
    }));

    res.json({ ok: true, items });
  } catch (err) {
    console.error('[notas-inventario] ERROR listar:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/notas-inventario/:numero - cargar detalle de una nota existente
router.get('/:numero', async (req, res) => {
  try {
    const num = sqlStr(req.params.numero);
    const [cabRows, detRows] = await Promise.all([
      query(`SELECT * FROM NOTADEINVENTARIO WHERE NUMERO = '${num}'`),
      query(`SELECT * FROM INVENTARIO WHERE NUMERO = '${num}'`)
    ]);

    if (!cabRows || cabRows.length === 0) {
      return res.status(404).json({ error: `Nota ${req.params.numero} no encontrada.` });
    }

    res.json({
      ok: true,
      cabecera: sanitizeRows(cabRows)[0],
      detalle: sanitizeRows(detRows)
    });
  } catch (err) {
    console.error('[notas-inventario] ERROR detalle:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/notas-inventario - Guardar nota de inventario (INGRESO / SALIDA)
router.post('/', async (req, res) => {
  try {
    const {
      NUMERO,
      MODO,
      FECHA,
      CAJA,
      PROVEEDOR,
      TOTAL,
      BASEEXCLU,
      BASE_5,
      BASE_19,
      IVA_5,
      IVA_19,
      USUARIO,
      TABLA_NOTADEINVENTARIO
    } = req.body || {};

    const modo = (MODO || 'INGRESO').toUpperCase().trim();
    if (!['INGRESO', 'SALIDA'].includes(modo)) {
      return res.status(400).json({ error: 'El MODO debe ser INGRESO o SALIDA' });
    }

    const numero = (NUMERO || '').trim();
    if (!numero) {
      return res.status(400).json({ error: 'El NUMERO de nota es requerido' });
    }

    const fechaRaw = (FECHA || new Date().toISOString().substring(0, 10)).trim();
    const fechaSql = fechaRaw.length === 10 ? `${fechaRaw} 00:00:00` : fechaRaw;

    const caja = (CAJA || 'SERVIDOR').trim();
    const proveedor = (PROVEEDOR || 'PROVEEDORES VARIOS').trim();
    const usuario = (USUARIO || 'ADMINISTRADOR').trim();
    const total = Number(TOTAL || 0);
    const baseExenta = Number(BASEEXCLU || 0);
    const base5 = Number(BASE_5 || 0);
    const base19 = Number(BASE_19 || 0);
    const iva5 = Number(IVA_5 || 0);
    const iva19 = Number(IVA_19 || 0);

    // 1. Insertar cabecera en NOTADEINVENTARIO (HAdd(NOTADEINVENTARIO))
    const sqlNota = `
      INSERT INTO NOTADEINVENTARIO (
        CAJA, FECHA, NUMERO, PROVEEDOR, TOTAL, MODO,
        BASEEXCLU, BASE_5, BASE_19, IVA_5, IVA_19, USUARIO, ENVIAR
      ) VALUES (
        '${sqlStr(caja)}',
        '${sqlStr(fechaSql)}',
        '${sqlStr(numero)}',
        '${sqlStr(proveedor)}',
        ${total},
        '${sqlStr(modo)}',
        ${baseExenta},
        ${base5},
        ${base19},
        ${iva5},
        ${iva19},
        '${sqlStr(usuario)}',
        0
      )
    `;
    await query(sqlNota);

    // 2. Si es INGRESO: INVENTARIO1.NUMERO = EDT_NUMERO_FACT; HAdd(INVENTARIO1)
    if (modo === 'INGRESO') {
      try {
        await query(`
          INSERT INTO INVENTARIO1 (NUMERO, FECHA, PROVEEDOR, CAJA, TOTAL)
          VALUES ('${sqlStr(numero)}', '${sqlStr(fechaSql)}', '${sqlStr(proveedor)}', '${sqlStr(caja)}', ${total})
        `);
      } catch (eInv1) {
        console.warn('[notas-inventario] Advertencia insertando INVENTARIO1:', eInv1.message);
      }
    }

    // 3. Procesar filas de TABLA_NOTADEINVENTARIO si TOTAL > 0
    const filas = Array.isArray(TABLA_NOTADEINVENTARIO) ? TABLA_NOTADEINVENTARIO : [];
    let procesadas = 0;

    if (total > 0 && filas.length > 0) {
      for (const fila of filas) {
        const codigo = String(fila.CODIGOA || fila.COL_CODIGO || fila.CODIGO || '').trim();
        const descripcion = String(fila.DESCRIPCION || fila.COL_DESCRIPCION || '').trim();
        const cantidad = Number(fila.CANTIDAD || fila.COL_CANTIDAD || 0);
        const valorCompra = Number(fila.VALOR || fila.COL_VALOR || 0);
        const totalFila = Number(fila.TOTAL || fila.COL_TOTAL || (cantidad * valorCompra));
        const ivaPorc = Number(fila.IVA || fila.COL_IVA || 0);
        const valorVenta = Number(fila.VALORVENTA || fila.COL_VALORVENTA || 0);
        const costoSinIva = Number(fila.COSTOSIVA || fila.COL_COSTOSIVA || 0);
        const icui = Number(fila.ICUI || fila.COL_ICUI || 0);
        const porIcui = Number(fila.PORICUI || fila.COL_PORICUI || 0);
        const utilidad = Number(fila.UTILIDAD || fila.EDT_UTILIDAD || 0);
        const ubica = String(fila.UBICA || fila.COL_UBICA || '').trim();

        // Insertar detalle en INVENTARIO (HAdd(INVENTARIO))
        const sqlInventario = `
          INSERT INTO INVENTARIO (
            DESCRIPCION, VALOR, CANTIDAD, TOTAL, IVA_PORC, FECHA,
            MODO, NUMERO, PROVEEDOR, VALORVENTA, USUARIO, CAJA, ENVIAR
          ) VALUES (
            '${sqlStr(descripcion)}',
            ${valorCompra},
            ${cantidad},
            ${totalFila},
            ${ivaPorc},
            '${sqlStr(fechaSql)}',
            '${sqlStr(modo)}',
            '${sqlStr(numero)}',
            '${sqlStr(proveedor)}',
            ${total},
            '${sqlStr(usuario)}',
            '${sqlStr(caja)}',
            0
          )
        `;
        await query(sqlInventario);
        procesadas++;

        // Actualizar ARTICULOS (HLitRecherchePremier + HModify)
        if (codigo) {
          const op = modo === 'SALIDA' ? '-' : '+';
          const sqlArt = `
            UPDATE ARTICULOS
            SET EXISTENCIA = EXISTENCIA ${op} ${cantidad},
                p_costo = ${costoSinIva},
                IMPTO = ${ivaPorc},
                VENTA1 = ${valorVenta},
                COMPRA = ${valorCompra},
                p_venta = ${icui},
                CAJAPOR = ${porIcui},
                UTILIDAD = ${utilidad},
                UBICA = '${sqlStr(ubica)}'
            WHERE CODIGOA = '${sqlStr(codigo)}'
          `;
          await query(sqlArt);
        }
      }
    }

    res.json({
      ok: true,
      mensaje: `Nota ${numero} guardada correctamente (${procesadas} artículo(s))`,
      numero,
      modo,
      procesadas
    });
  } catch (err) {
    console.error('[notas-inventario] ERROR guardar:', err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
