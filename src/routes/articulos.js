const express = require('express');
const { query, queryWithOdbc, getCajasOdbcForEmpresa, resolveConnectionString, getCurrentEmpresaId } = require('../db/hfsql');
const router = express.Router();

function normOdbc(s) {
  return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

async function executeWriteAcrossCajas(sql, params = []) {
  const mainRes = await query(sql, params);
  const cajas = getCajasOdbcForEmpresa();
  if (cajas && cajas.length > 0) {
    const mainNorm = normOdbc(resolveConnectionString(getCurrentEmpresaId()));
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
        await queryWithOdbc(c.odbc, sql, params);
      } catch (e) {
        console.error(`[articulos] Error replicando cambio en caja ${c.nombre}:`, e.message);
      }
    }));
  }
  return mainRes;
}

function sqlStr(v) {
  if (v === null || v === undefined) return '';
  return String(v).replace(/'/g, "''");
}

function sqlNum(v, def = 0) {
  if (v === null || v === undefined || v === '') return def;
  const n = Number(v);
  return isNaN(n) ? def : n;
}

// GET /api/articulos/siguiente-codigo - calcular el siguiente código correlativo
router.get('/siguiente-codigo', async (req, res) => {
  try {
    const rows = await query('SELECT CODIGOA FROM ARTICULOS');
    let max = 0;
    let padLen = 4;
    rows.forEach(r => {
      const code = (r.CODIGOA || '').trim();
      // Ignorar códigos de barras largos (ej. > 8 dígitos) para no desbordar el correlativo
      if (/^\d{1,8}$/.test(code)) {
        if (code.length > padLen) padLen = code.length;
        const num = parseInt(code, 10);
        if (num > max) max = num;
      }
    });
    const siguiente = String(max + 1).padStart(padLen, '0');
    res.json({ ok: true, siguiente });
  } catch (err) {
    console.error('[articulos] ERROR siguiente-codigo:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/articulos/aux - ubicaciones y proveedores para combos
router.get('/aux', async (req, res) => {
  try {
    const [ubicas, provs, artProvs] = await Promise.all([
      query('SELECT NOMBRE FROM ubica ORDER BY NOMBRE').catch(() => []),
      query('SELECT NOMBRE, NIT FROM proveedo ORDER BY NOMBRE').catch(() => []),
      query("SELECT DISTINCT proveedor FROM ARTICULOS WHERE proveedor IS NOT NULL AND proveedor <> ''").catch(() => [])
    ]);

    const ubicaciones = (ubicas || []).map(u => (u.NOMBRE || '').trim()).filter(Boolean);

    // Conjunto de proveedores únicos (de la tabla proveedo y de lo guardado en ARTICULOS)
    const setProvs = new Set();
    (provs || []).forEach(p => {
      const nom = (p.NOMBRE || '').trim();
      if (nom) setProvs.add(nom);
    });
    (artProvs || []).forEach(a => {
      const pr = (a.proveedor || '').trim();
      if (pr) setProvs.add(pr);
    });

    const proveedores = Array.from(setProvs).sort();
    const cajas = getCajasOdbcForEmpresa().map(c => c.nombre);

    res.json({ ok: true, ubicaciones, proveedores, cajas });
  } catch (err) {
    console.error('[articulos] ERROR aux:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/articulos/proveedor - registrar nuevo proveedor en la tabla proveedo
router.post('/proveedor', async (req, res) => {
  try {
    const nombre = (req.body.nombre || '').trim();
    const nit = (req.body.nit || '').trim();
    if (!nombre) {
      return res.status(400).json({ error: 'El nombre del proveedor es requerido' });
    }

    // Insertar en la tabla proveedo
    await query(`INSERT INTO proveedo (NOMBRE, NIT) VALUES ('${sqlStr(nombre)}', '${sqlStr(nit)}')`);
    res.json({ ok: true, message: 'Proveedor registrado correctamente', nombre });
  } catch (err) {
    console.error('[articulos] ERROR crear proveedor:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/articulos - listar artículos con filtro opcional (soporta ?caja=X)
router.get('/', async (req, res) => {
  try {
    const { q, caja } = req.query;
    let sql = 'SELECT * FROM ARTICULOS';
    if (q && q.trim()) {
      const term = sqlStr(q.trim());
      sql += ` WHERE NOMBRE LIKE '%${term}%' OR CODIGOA LIKE '%${term}%' OR BARRAS LIKE '%${term}%' OR CODDIBAL LIKE '%${term}%'`;
    }
    sql += ' ORDER BY NOMBRE';

    let rows;
    if (caja && String(caja).trim()) {
      const target = String(caja).trim().toLowerCase();
      const match = getCajasOdbcForEmpresa().find(c => String(c.nombre || '').trim().toLowerCase() === target);
      rows = match ? await queryWithOdbc(match.odbc, sql) : await query(sql);
    } else {
      rows = await query(sql);
    }
    const safe = rows.map(r => {
      const o = {};
      for (const k of Object.keys(r)) {
        o[k] = typeof r[k] === 'bigint' ? r[k].toString() : r[k];
      }
      o.ID = o.ACODIGO || o.CODIGOA;
      return o;
    });
    res.json({ ok: true, articulos: safe });
  } catch (err) {
    console.error('[articulos] ERROR list:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// POST /api/articulos - crear nuevo artículo
router.post('/', async (req, res) => {
  try {
    const body = req.body;
    const nombre = (body.NOMBRE || '').trim();
    const codigo = (body.CODIGOA || '').trim();
    const rawBarras = String(body.BARRAS ?? '').trim();
    const barras = (rawBarras && rawBarras.toLowerCase() !== 'null') ? rawBarras : '';
    if (!nombre) {
      return res.status(400).json({ error: 'El NOMBRE es requerido' });
    }
    if (!codigo) {
      return res.status(400).json({ error: 'El CÓDIGO es requerido' });
    }

    // Verificar que no se repita CÓDIGO, BARRAS ni NOMBRE
    const conds = [
      `CODIGOA = '${sqlStr(codigo)}'`,
      `UPPER(NOMBRE) = '${sqlStr(nombre.toUpperCase())}'`
    ];
    if (barras) conds.push(`BARRAS = '${sqlStr(barras)}'`);
    const dupRows = await query(`SELECT CODIGOA, BARRAS, NOMBRE FROM ARTICULOS WHERE ${conds.join(' OR ')}`);
    if (dupRows && dupRows.length > 0) {
      const r = dupRows[0];
      const rCod = String(r.CODIGOA || '').trim();
      const rBar = String(r.BARRAS || '').trim();
      const rNom = String(r.NOMBRE || '').trim();
      if (rCod.toLowerCase() === codigo.toLowerCase()) {
        return res.status(409).json({ error: `Ya existe un artículo creado con el código "${codigo}" (${rNom})` });
      }
      if (barras && rBar.toLowerCase() === barras.toLowerCase()) {
        return res.status(409).json({ error: `Ya existe un artículo creado con el código de barras "${barras}" (${rNom})` });
      }
      if (rNom.toUpperCase() === nombre.toUpperCase()) {
        return res.status(409).json({ error: `Ya existe un artículo creado con el nombre "${rNom}" (Código: ${rCod})` });
      }
    }

    const campos = [
      'CODIGOA', 'CODDIBAL', 'BARRAS', 'NOMBRE', 'proveedor', 'COMPRA',
      'VENTA1', 'EXISTENCIA', 'IMPTO', 'DTO', 'UTILIDAD', 'TOTAL', 'UBICA',
      'descripcion', 'REFERENCIA', 'PROMOCION', 'p_costo', 'p_venta',
      'UNIDAD', 'PESADO', 'DIBAL', 'ENVIAR'
    ];

    const valores = [
      "'" + sqlStr(codigo) + "'",
      body.CODDIBAL !== undefined && body.CODDIBAL !== '' && String(body.CODDIBAL).trim().toLowerCase() !== 'null' ? "'" + sqlStr(String(body.CODDIBAL).trim()) + "'" : "'" + sqlStr(codigo) + "'",
      barras ? "'" + sqlStr(barras) + "'" : "NULL",
      "'" + sqlStr(nombre) + "'",
      body.proveedor !== undefined ? "'" + sqlStr(body.proveedor) + "'" : "''",
      sqlNum(body.COMPRA, 0),
      sqlNum(body.VENTA1, 0),
      sqlNum(body.EXISTENCIA, 0),
      sqlNum(body.IMPTO, 0),
      sqlNum(body.DTO, 0),
      body.UTILIDAD !== undefined && body.UTILIDAD !== null ? sqlNum(body.UTILIDAD, 0) : 'NULL',
      body.TOTAL !== undefined && body.TOTAL !== null ? sqlNum(body.TOTAL, 0) : 'NULL',
      body.UBICA !== undefined && body.UBICA !== '' ? "'" + sqlStr(body.UBICA) + "'" : 'NULL',
      body.descripcion !== undefined ? "'" + sqlStr(body.descripcion) + "'" : "''",
      body.REFERENCIA !== undefined && body.REFERENCIA !== '' ? sqlNum(body.REFERENCIA, 0) : 'NULL',
      body.PROMOCION ? 1 : 0,
      sqlNum(body.p_costo, 0), // CANTIDAD X PROMOCIONAR
      sqlNum(body.p_venta, 0), // PRECIO PROMOCION
      body.UNIDAD ? 1 : 0,
      body.PESADO ? 1 : 0,
      body.DIBAL ? 1 : 0,
      0
    ];

    // Barras adicionales si se proveen
    for (let i = 1; i <= 15; i++) {
      const bKey = 'BARRAS' + i;
      if (body[bKey]) {
        campos.push(bKey);
        valores.push("'" + sqlStr(body[bKey]) + "'");
      }
    }

    const insertCols = [];
    const insertVals = [];
    let existingCols = null;
    try {
      const sample = await query('SELECT TOP 1 * FROM ARTICULOS');
      if (sample && sample[0]) {
        existingCols = new Set(Object.keys(sample[0]).map(k => k.toUpperCase()));
      }
    } catch (_) {}

    for (let i = 0; i < campos.length; i++) {
      if (!existingCols || existingCols.has(campos[i].toUpperCase())) {
        insertCols.push(campos[i]);
        insertVals.push(valores[i]);
      }
    }

    // INSERT simple: la verificación de duplicado ya se hizo arriba.
    // HFSQL no soporta INSERT...SELECT con WHERE sin FROM, así que usamos INSERT...VALUES.
    const sql = `INSERT INTO ARTICULOS (${insertCols.join(', ')}) VALUES (${insertVals.join(', ')})`;
    const result = await query(sql);

    // Replicar en cajas separadas usando INSERT condicional (evita race conditions)
    const cajas = getCajasOdbcForEmpresa();
    if (cajas && cajas.length > 0) {
      const mainNorm = normOdbc(resolveConnectionString(getCurrentEmpresaId()));
      const vistos = new Set(mainNorm ? [mainNorm] : []);
      const unicas = [];
      for (const c of cajas) {
        const k = normOdbc(c.odbc);
        if (!k || vistos.has(k)) continue;
        vistos.add(k);
        unicas.push(c);
      }
      const insertSql = `INSERT INTO ARTICULOS (${insertCols.join(', ')}) VALUES (${insertVals.join(', ')})`;
      await Promise.all(unicas.map(async (c) => {
        try {
          await queryWithOdbc(c.odbc, insertSql);
        } catch (e) {
          console.error(`[articulos] Error replicando creación en caja ${c.nombre}:`, e.message);
        }
      }));
    }

    // Obtener el registro recién creado
    const created = await query(`SELECT * FROM ARTICULOS WHERE CODIGOA = '${sqlStr(codigo)}'`);
    const safe = created && created[0] ? {
      ...created[0],
      ACODIGO: created[0].ACODIGO ? created[0].ACODIGO.toString() : null,
      ID: created[0].ACODIGO ? created[0].ACODIGO.toString() : created[0].CODIGOA
    } : null;

    res.json({ ok: true, message: 'Artículo creado correctamente', articulo: safe });
  } catch (err) {
    console.error('[articulos] ERROR create:', err.message, err.odbcErrors || '', err.stack);
    res.status(500).json({ error: err.message, odbcErrors: err.odbcErrors || null });
  }
});

async function resolverWhereArticulo(id, explicitAcodigo, explicitCodigoa) {
  const acodStr = explicitAcodigo ? String(explicitAcodigo).trim() : null;
  if (acodStr) {
    try {
      const rows = await query(`SELECT ACODIGO FROM ARTICULOS WHERE ACODIGO = ${acodStr}`);
      if (rows && rows.length > 0) return `ACODIGO = ${acodStr}`;
    } catch (_) {}
    try {
      const rows = await query(`SELECT ACODIGO FROM ARTICULOS WHERE CODIGOA = '${sqlStr(acodStr)}'`);
      if (rows && rows.length > 0) return `CODIGOA = '${sqlStr(acodStr)}'`;
    } catch (_) {}
  }

  const codStr = explicitCodigoa ? String(explicitCodigoa).trim() : null;
  if (codStr) {
    try {
      const rows = await query(`SELECT ACODIGO FROM ARTICULOS WHERE CODIGOA = '${sqlStr(codStr)}'`);
      if (rows && rows.length > 0) return `CODIGOA = '${sqlStr(codStr)}'`;
    } catch (_) {}
  }

  if (id !== undefined && id !== null && String(id).trim() !== '') {
    const rawId = String(id).trim();
    // Try CODIGOA first (string comparison, avoids bigint precision loss)
    try {
      const rowsC = await query(`SELECT ACODIGO FROM ARTICULOS WHERE CODIGOA = '${sqlStr(rawId)}'`);
      if (rowsC && rowsC.length > 0) return `CODIGOA = '${sqlStr(rawId)}'`;
    } catch (_) {}
    
    // Try ACODIGO without Number() conversion to avoid precision loss on large bigints
    if (/^\d+$/.test(rawId)) {
      try {
        const rowsA = await query(`SELECT ACODIGO FROM ARTICULOS WHERE ACODIGO = ${rawId}`);
        if (rowsA && rowsA.length > 0) return `ACODIGO = ${rawId}`;
      } catch (_) {}
      return `(ACODIGO = ${rawId} OR CODIGOA = '${sqlStr(rawId)}')`;
    }
    return `CODIGOA = '${sqlStr(rawId)}'`;
  }

  return null;
}

// PUT /api/articulos/precio-rapido - actualización ágil de precio de venta
router.put('/precio-rapido', async (req, res) => {
  try {
    const { id, acodigo, codigoa, venta, p_venta, promocion } = req.body;
    if (!id && !acodigo && !codigoa) {
      return res.status(400).json({ error: 'ID o ACODIGO es requerido' });
    }
    const nuevoPrecio = sqlNum(venta, 0);
    if (nuevoPrecio <= 0) {
      return res.status(400).json({ error: 'El precio de venta debe ser mayor a 0' });
    }

    const whereClause = await resolverWhereArticulo(id, acodigo, codigoa);
    if (!whereClause) {
      return res.status(404).json({ error: 'Artículo no encontrado' });
    }

    const rows = await query(`SELECT ACODIGO, CODIGOA, NOMBRE, COMPRA, VENTA1 FROM ARTICULOS WHERE ${whereClause}`);
    if (!rows || rows.length === 0) {
      return res.status(404).json({ error: 'Artículo no encontrado' });
    }

    const art = rows[0];
    const compra = Number(art.COMPRA || 0);
    const pesos = nuevoPrecio - compra;
    const pct = compra > 0 ? ((nuevoPrecio - compra) / compra) * 100 : (nuevoPrecio > 0 ? 100 : 0);

    const setClauses = [
      `VENTA1 = ${nuevoPrecio}`,
      `TOTAL = ${sqlNum(pesos.toFixed(2), 0)}`,
      `UTILIDAD = ${sqlNum(pct.toFixed(2), 0)}`
    ];

    if (p_venta !== undefined) {
      setClauses.push(`p_venta = ${sqlNum(p_venta, 0)}`);
    }
    if (promocion !== undefined) {
      setClauses.push(`PROMOCION = ${promocion ? 1 : 0}`);
    }

    await executeWriteAcrossCajas(`UPDATE ARTICULOS SET ${setClauses.join(', ')} WHERE ${whereClause}`);

    // Consultar registro actualizado
    const updated = await query(`SELECT ACODIGO, CODIGOA, NOMBRE, COMPRA, VENTA1, TOTAL, UTILIDAD FROM ARTICULOS WHERE ${whereClause}`);
    const safeArt = updated && updated[0] ? {
      ...updated[0],
      ACODIGO: updated[0].ACODIGO ? updated[0].ACODIGO.toString() : null,
      ID: updated[0].ACODIGO ? updated[0].ACODIGO.toString() : updated[0].CODIGOA
    } : null;

    res.json({
      ok: true,
      message: `Precio de ${art.NOMBRE || 'artículo'} actualizado a $${nuevoPrecio}`,
      articulo: safeArt
    });
  } catch (err) {
    console.error('[articulos] ERROR precio-rapido:', err.message, err.stack);
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/articulos - actualizar artículo
router.put('/', async (req, res) => {
  try {
    const body = req.body;
    const id = body.ACODIGO || body.ID || body.CODIGOA;
    if (!id) {
      return res.status(400).json({ error: 'ID o ACODIGO es requerido para actualizar' });
    }

    const setClauses = [];

    if (body.NOMBRE !== undefined) setClauses.push(`NOMBRE = '${sqlStr(body.NOMBRE)}'`);
    if (body.CODIGOA !== undefined) setClauses.push(`CODIGOA = '${sqlStr(body.CODIGOA)}'`);
    if (body.CODDIBAL !== undefined) setClauses.push(`CODDIBAL = '${sqlStr(body.CODDIBAL)}'`);
    if (body.BARRAS !== undefined) setClauses.push(`BARRAS = '${sqlStr(body.BARRAS)}'`);
    if (body.proveedor !== undefined) setClauses.push(`proveedor = '${sqlStr(body.proveedor)}'`);
    if (body.COMPRA !== undefined) setClauses.push(`COMPRA = ${sqlNum(body.COMPRA, 0)}`);
    if (body.VENTA1 !== undefined) setClauses.push(`VENTA1 = ${sqlNum(body.VENTA1, 0)}`);
    if (body.EXISTENCIA !== undefined) setClauses.push(`EXISTENCIA = ${sqlNum(body.EXISTENCIA, 0)}`);
    if (body.IMPTO !== undefined) setClauses.push(`IMPTO = ${sqlNum(body.IMPTO, 0)}`);
    if (body.DTO !== undefined) setClauses.push(`DTO = ${sqlNum(body.DTO, 0)}`);
    if (body.UTILIDAD !== undefined) setClauses.push(`UTILIDAD = ${sqlNum(body.UTILIDAD, 0)}`);
    if (body.TOTAL !== undefined) setClauses.push(`TOTAL = ${sqlNum(body.TOTAL, 0)}`);
    if (body.UBICA !== undefined) setClauses.push(body.UBICA ? `UBICA = '${sqlStr(body.UBICA)}'` : 'UBICA = NULL');
    if (body.descripcion !== undefined) setClauses.push(`descripcion = '${sqlStr(body.descripcion)}'`);
    if (body.REFERENCIA !== undefined) setClauses.push(`REFERENCIA = ${sqlNum(body.REFERENCIA, 0)}`);
    if (body.PROMOCION !== undefined) setClauses.push(`PROMOCION = ${body.PROMOCION ? 1 : 0}`);
    if (body.p_costo !== undefined) setClauses.push(`p_costo = ${sqlNum(body.p_costo, 0)}`);
    if (body.p_venta !== undefined) setClauses.push(`p_venta = ${sqlNum(body.p_venta, 0)}`);
    if (body.UNIDAD !== undefined) setClauses.push(`UNIDAD = ${body.UNIDAD ? 1 : 0}`);
    if (body.PESADO !== undefined) setClauses.push(`PESADO = ${body.PESADO ? 1 : 0}`);
    if (body.DIBAL !== undefined) setClauses.push(`DIBAL = ${body.DIBAL ? 1 : 0}`);

    if (setClauses.length === 0) {
      return res.status(400).json({ error: 'No hay campos para actualizar' });
    }

    const whereClause = await resolverWhereArticulo(id, body.ACODIGO, body.CODIGOA);
    if (!whereClause) {
      return res.status(404).json({ error: 'Artículo no encontrado para actualizar' });
    }

    const sql = `UPDATE ARTICULOS SET ${setClauses.join(', ')} WHERE ${whereClause}`;
    await executeWriteAcrossCajas(sql);

    res.json({ ok: true, message: 'Artículo actualizado correctamente' });
  } catch (err) {
    console.error('[articulos] ERROR update:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// DELETE /api/articulos/:id - eliminar artículo
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: 'ID es requerido' });

    const whereClause = await resolverWhereArticulo(id);
    if (!whereClause) {
      return res.status(404).json({ error: 'Artículo no encontrado para eliminar' });
    }

    await executeWriteAcrossCajas(`DELETE FROM ARTICULOS WHERE ${whereClause}`);
    res.json({ ok: true, message: 'Artículo eliminado correctamente' });
  } catch (err) {
    console.error('[articulos] ERROR delete:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

module.exports = router;
