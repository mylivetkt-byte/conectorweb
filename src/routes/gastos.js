const express = require('express');
const XLSX = require('xlsx');
const { query, queryAcrossCajas, getCajasOdbcForEmpresa } = require('../db/hfsql');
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

// GET /api/gastos/auxiliares - listas para combos y siguiente número de gasto
router.get('/auxiliares', async (req, res) => {
  try {
    const [cajasRows, tiposRows, usuariosRows, ultimosRows] = await Promise.all([
      queryAcrossCajas("SELECT DISTINCT CAJA FROM gastos WHERE CAJA IS NOT NULL AND CAJA <> ''").catch(() => []),
      queryAcrossCajas("SELECT DISTINCT TIPODEGASTO FROM gastos WHERE TIPODEGASTO IS NOT NULL AND TIPODEGASTO <> ''").catch(() => []),
      queryAcrossCajas("SELECT DISTINCT USUARIO FROM gastos WHERE USUARIO IS NOT NULL AND USUARIO <> ''").catch(() => []),
      queryAcrossCajas("SELECT TOP 10 NUMEROGASTO FROM gastos ORDER BY IDgastos DESC").catch(() => [])
    ]);

    const cajasSet = new Set((cajasRows || []).map(r => (r.CAJA || '').trim()).filter(Boolean));
    getCajasOdbcForEmpresa().forEach(c => { if (c.nombre) cajasSet.add(c.nombre.trim()); });
    const cajas = Array.from(cajasSet).sort();

    const tiposGasto = Array.from(new Set(
      (tiposRows || []).map(r => (r.TIPODEGASTO || '').trim()).filter(Boolean)
    )).sort();

    const usuarios = Array.from(new Set(
      (usuariosRows || []).map(r => (r.USUARIO || '').trim()).filter(Boolean)
    )).sort();

    // Calcular siguiente número consecutivo
    let maxNum = 0;
    (ultimosRows || []).forEach(r => {
      const numStr = (r.NUMEROGASTO || '').replace(/[^0-9]/g, '');
      const n = parseInt(numStr, 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    });

    const siguienteNumero = `GA-${maxNum + 1}`;

    res.json({
      ok: true,
      cajas: cajas.length > 0 ? cajas : ['SERVIDOR', 'CAJA01'],
      tiposGasto: tiposGasto.length > 0 ? tiposGasto : ['GASTOS', 'COMPRAS LOCAL', 'PRESTAMOS'],
      usuarios: usuarios.length > 0 ? usuarios : ['ADMINISTRADOR'],
      siguienteNumero
    });
  } catch (err) {
    console.error('[gastos] ERROR auxiliares:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/gastos - listado filtrado con paginación y KPIs
router.get('/', async (req, res) => {
  try {
    const {
      search,
      fechaInicio,
      fechaFin,
      caja,
      tipoGasto,
      limit = 50,
      offset = 0
    } = req.query;

    const whereClauses = [];

    if (search && search.trim()) {
      const s = sqlStr(search.trim());
      whereClauses.push(`(DESCRIPCIONSALIDA LIKE '%${s}%' OR NUMEROGASTO LIKE '%${s}%' OR USUARIO LIKE '%${s}%')`);
    }

    if (fechaInicio && fechaInicio.trim()) {
      const fi = sqlStr(fechaInicio.trim());
      whereClauses.push(`FECHA >= '${fi} 00:00:00'`);
    }

    if (fechaFin && fechaFin.trim()) {
      const ff = sqlStr(fechaFin.trim());
      whereClauses.push(`FECHA <= '${ff} 23:59:59'`);
    }

    const esMulti = getCajasOdbcForEmpresa().length > 0;
    if (!esMulti && caja && caja.trim()) {
      const c = sqlStr(caja.trim());
      whereClauses.push(`CAJA = '${c}'`);
    }

    if (tipoGasto && tipoGasto.trim()) {
      const tg = sqlStr(tipoGasto.trim());
      whereClauses.push(`TIPODEGASTO = '${tg}'`);
    }

    const whereStr = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const lim = Math.max(1, Math.min(200, parseInt(limit, 10) || 50));
    const off = Math.max(0, parseInt(offset, 10) || 0);

    // Consulta de resumen / KPIs
    const sqlKpi = `
      SELECT 
        COUNT(*) as TOTAL_REGISTROS,
        SUM(VALORSALIDA) as TOTAL_VALOR
      FROM gastos
      ${whereStr}
    `;

    // Consulta de registros paginados
    const sqlRows = `
      SELECT 
        IDgastos,
        NUMEROGASTO,
        FECHA,
        HORA,
        DESCRIPCIONSALIDA,
        VALORSALIDA,
        CAJA,
        USUARIO,
        TIPODEGASTO,
        ENVIAR
      FROM gastos
      ${whereStr}
      ORDER BY FECHA DESC, IDgastos DESC
      LIMIT ${esMulti ? (lim + off) : lim} OFFSET ${esMulti ? 0 : off}
    `;

    const [kpiRows, rows] = await Promise.all([
      queryAcrossCajas(sqlKpi, [], caja).catch(() => [{ TOTAL_REGISTROS: 0, TOTAL_VALOR: 0 }]),
      queryAcrossCajas(sqlRows, [], caja)
    ]);

    const totalRegistros = (kpiRows || []).reduce((s, r) => s + (Number(r.TOTAL_REGISTROS) || 0), 0);
    const totalValor = (kpiRows || []).reduce((s, r) => s + (Number(r.TOTAL_VALOR) || 0), 0);
    const promedio = totalRegistros > 0 ? (totalValor / totalRegistros) : 0;

    let sortedRows = sanitizeRows(rows);
    if (esMulti) {
      sortedRows.sort((a, b) => String(b.FECHA || '').localeCompare(String(a.FECHA || '')));
      sortedRows = sortedRows.slice(off, off + lim);
    }

    const items = sortedRows.map(r => ({
      ...r,
      VALORSALIDA: Number(r.VALORSALIDA || 0),
      FECHA_STR: r.FECHA ? String(r.FECHA).substring(0, 10) : '',
      HORA_STR: r.HORA ? String(r.HORA).substring(0, 8) : ''
    }));

    res.json({
      ok: true,
      totalRegistros,
      totalValor,
      promedio,
      limit: lim,
      offset: off,
      items
    });
  } catch (err) {
    console.error('[gastos] ERROR listar:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/gastos/exportar-excel - exportar listado filtrado a Excel .xls
router.get('/exportar-excel', async (req, res) => {
  try {
    const { search, fechaInicio, fechaFin, caja, tipoGasto } = req.query;
    const whereClauses = [];

    if (search && search.trim()) {
      const s = sqlStr(search.trim());
      whereClauses.push(`(DESCRIPCIONSALIDA LIKE '%${s}%' OR NUMEROGASTO LIKE '%${s}%' OR USUARIO LIKE '%${s}%')`);
    }

    if (fechaInicio && fechaInicio.trim()) {
      const fi = sqlStr(fechaInicio.trim());
      whereClauses.push(`FECHA >= '${fi} 00:00:00'`);
    }

    if (fechaFin && fechaFin.trim()) {
      const ff = sqlStr(fechaFin.trim());
      whereClauses.push(`FECHA <= '${ff} 23:59:59'`);
    }

    const esMulti = getCajasOdbcForEmpresa().length > 0;
    if (!esMulti && caja && caja.trim()) {
      const c = sqlStr(caja.trim());
      whereClauses.push(`CAJA = '${c}'`);
    }

    if (tipoGasto && tipoGasto.trim()) {
      const tg = sqlStr(tipoGasto.trim());
      whereClauses.push(`TIPODEGASTO = '${tg}'`);
    }

    const whereStr = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const sqlRows = `
      SELECT 
        NUMEROGASTO,
        FECHA,
        DESCRIPCIONSALIDA,
        VALORSALIDA,
        CAJA,
        USUARIO,
        TIPODEGASTO
      FROM gastos
      ${whereStr}
      ORDER BY FECHA DESC, IDgastos DESC
      LIMIT 5000
    `;

    const [empresaRows, rows] = await Promise.all([
      query('SELECT RAZOSOCIAL, NIT FROM EMPRESAS').catch(() => []),
      query(sqlRows)
    ]);

    const empresa = (empresaRows && empresaRows[0] && (empresaRows[0].RAZOSOCIAL || '').trim()) || 'MICROMERCADO SANTA BARBARA';
    const nit = (empresaRows && empresaRows[0] && (empresaRows[0].NIT || '').trim()) || '';

    const rText = (fechaInicio && fechaFin) ? `(${fechaInicio} al ${fechaFin})` : '(HISTÓRICO)';

    const aoa = [
      [empresa],
      [nit ? `NIT: ${nit}` : ''],
      [`REPORTE DE GASTOS Y SALIDAS ${rText}`],
      ['N° COMPROBANTE', 'FECHA', 'CONCEPTO / DESCRIPCIÓN', 'VALOR ($)', 'CAJA', 'USUARIO', 'TIPO DE GASTO']
    ];

    let totalSuma = 0;
    (rows || []).forEach(r => {
      const val = Number(r.VALORSALIDA || 0);
      totalSuma += val;
      const fStr = r.FECHA ? String(r.FECHA).substring(0, 10) : '';
      aoa.push([
        (r.NUMEROGASTO || '').trim(),
        fStr,
        (r.DESCRIPCIONSALIDA || '').trim(),
        val,
        (r.CAJA || '').trim(),
        (r.USUARIO || '').trim(),
        (r.TIPODEGASTO || '').trim()
      ]);
    });

    aoa.push([
      'TOTALES',
      '',
      `${rows.length} registros`,
      totalSuma,
      '',
      '',
      ''
    ]);

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 18 },
      { wch: 14 },
      { wch: 36 },
      { wch: 16 },
      { wch: 14 },
      { wch: 18 },
      { wch: 18 }
    ];

    // Formato numérico para la columna de valor (columna 3, índice 3)
    for (let r = 4; r < aoa.length; r++) {
      const ref = XLSX.utils.encode_cell({ r, c: 3 });
      if (ws[ref] && typeof ws[ref].v === 'number') {
        ws[ref].z = '#,##0.00';
      }
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Gastos');

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'biff8' });
    const fechaTag = fechaInicio || new Date().toISOString().slice(0, 10);
    const filename = `reporte_gastos_${fechaTag}.xls`;

    res.setHeader('Content-Type', 'application/vnd.ms-excel');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    console.error('[gastos] ERROR exportar excel:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/gastos/:id - obtener un gasto por ID
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const rows = await query(`SELECT * FROM gastos WHERE IDgastos = ${sqlStr(id)}`);
    if (!rows || rows.length === 0) {
      return res.status(404).json({ error: 'Gasto no encontrado' });
    }
    const safe = sanitizeRows(rows)[0];
    safe.VALORSALIDA = Number(safe.VALORSALIDA || 0);
    safe.FECHA_STR = safe.FECHA ? String(safe.FECHA).substring(0, 10) : '';
    res.json({ ok: true, gasto: safe });
  } catch (err) {
    console.error('[gastos] ERROR get by id:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/gastos - crear nuevo gasto
router.post('/', async (req, res) => {
  try {
    const {
      descripcion,
      valor,
      fecha,
      numeroGasto,
      caja = 'SERVIDOR',
      usuario = 'ADMINISTRADOR',
      tipoGasto = 'GASTOS'
    } = req.body;

    if (!descripcion || !descripcion.trim()) {
      return res.status(400).json({ error: 'La descripción del gasto es obligatoria.' });
    }

    const valorNum = Number(valor || 0);
    if (isNaN(valorNum) || valorNum <= 0) {
      return res.status(400).json({ error: 'El valor del gasto debe ser mayor a cero.' });
    }

    // Fecha en formato SQL
    let fechaSql = '';
    if (fecha && fecha.trim()) {
      fechaSql = `${fecha.trim()} 00:00:00`;
    } else {
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      fechaSql = `${yyyy}-${mm}-${dd} 00:00:00`;
    }

    // Consecutivo sugerido si no viene
    let numGasto = (numeroGasto || '').trim();
    if (!numGasto) {
      const ult = await query("SELECT TOP 1 NUMEROGASTO FROM gastos ORDER BY IDgastos DESC").catch(() => []);
      let maxNum = 0;
      if (ult && ult[0]) {
        const n = parseInt(String(ult[0].NUMEROGASTO || '').replace(/[^0-9]/g, ''), 10);
        if (!isNaN(n)) maxNum = n;
      }
      numGasto = `GA-${maxNum + 1}`;
    }

    const descUpper = sqlStr(descripcion.trim().toUpperCase());
    const cajaVal = sqlStr(caja.trim().toUpperCase() || 'SERVIDOR');
    const userVal = sqlStr(usuario.trim().toUpperCase() || 'ADMINISTRADOR');
    const tipoVal = sqlStr(tipoGasto.trim().toUpperCase() || 'GASTOS');
    const numGastoVal = sqlStr(numGasto.toUpperCase());

    const sqlInsert = `
      INSERT INTO gastos (
        DESCRIPCIONSALIDA,
        FECHA,
        VALORSALIDA,
        NUMEROGASTO,
        CAJA,
        USUARIO,
        TIPODEGASTO,
        ENVIAR
      ) VALUES (
        '${descUpper}',
        '${fechaSql}',
        '${valorNum}',
        '${numGastoVal}',
        '${cajaVal}',
        '${userVal}',
        '${tipoVal}',
        0
      )
    `;

    await query(sqlInsert);

    // Consultar el registro insertado
    const created = await query(`
      SELECT TOP 1 * FROM gastos 
      WHERE NUMEROGASTO = '${numGastoVal}' 
      ORDER BY IDgastos DESC
    `);

    const safe = created && created[0] ? sanitizeRows(created)[0] : null;

    res.json({
      ok: true,
      message: 'Gasto registrado correctamente.',
      gasto: safe
    });
  } catch (err) {
    console.error('[gastos] ERROR crear:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/gastos/:id - actualizar gasto
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const {
      descripcion,
      valor,
      fecha,
      numeroGasto,
      caja,
      usuario,
      tipoGasto
    } = req.body;

    const setClauses = [];

    if (descripcion !== undefined) {
      setClauses.push(`DESCRIPCIONSALIDA = '${sqlStr(descripcion.trim().toUpperCase())}'`);
    }

    if (valor !== undefined) {
      const v = Number(valor);
      if (isNaN(v) || v <= 0) {
        return res.status(400).json({ error: 'El valor debe ser un número positivo.' });
      }
      setClauses.push(`VALORSALIDA = '${v}'`);
    }

    if (fecha !== undefined && fecha.trim()) {
      setClauses.push(`FECHA = '${sqlStr(fecha.trim())} 00:00:00'`);
    }

    if (numeroGasto !== undefined && numeroGasto.trim()) {
      setClauses.push(`NUMEROGASTO = '${sqlStr(numeroGasto.trim().toUpperCase())}'`);
    }

    if (caja !== undefined) {
      setClauses.push(`CAJA = '${sqlStr(caja.trim().toUpperCase())}'`);
    }

    if (usuario !== undefined) {
      setClauses.push(`USUARIO = '${sqlStr(usuario.trim().toUpperCase())}'`);
    }

    if (tipoGasto !== undefined) {
      setClauses.push(`TIPODEGASTO = '${sqlStr(tipoGasto.trim().toUpperCase())}'`);
    }

    if (setClauses.length === 0) {
      return res.status(400).json({ error: 'No se enviaron campos para actualizar.' });
    }

    const sqlUpdate = `UPDATE gastos SET ${setClauses.join(', ')} WHERE IDgastos = ${sqlStr(id)}`;
    await query(sqlUpdate);

    const updated = await query(`SELECT * FROM gastos WHERE IDgastos = ${sqlStr(id)}`);
    const safe = updated && updated[0] ? sanitizeRows(updated)[0] : null;

    res.json({
      ok: true,
      message: 'Gasto actualizado correctamente.',
      gasto: safe
    });
  } catch (err) {
    console.error('[gastos] ERROR actualizar:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/gastos/:id - eliminar gasto
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const check = await query(`SELECT IDgastos, NUMEROGASTO, DESCRIPCIONSALIDA FROM gastos WHERE IDgastos = ${sqlStr(id)}`);
    if (!check || check.length === 0) {
      return res.status(404).json({ error: 'Gasto no encontrado.' });
    }

    await query(`DELETE FROM gastos WHERE IDgastos = ${sqlStr(id)}`);
    res.json({
      ok: true,
      message: `Gasto ${check[0].NUMEROGASTO || id} eliminado correctamente.`
    });
  } catch (err) {
    console.error('[gastos] ERROR eliminar:', err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
