const express = require('express');
const { query } = require('../db/hfsql');
const router = express.Router();

function sqlStr(v) {
  if (v === null || v === undefined) return 'NULL';
  return "'" + String(v).replace(/'/g, "''") + "'";
}

function getField(row, ...keys) {
  for (const k of keys) {
    if (row !== null && row !== undefined && row[k] !== undefined && row[k] !== null) {
      return row[k];
    }
  }
  return undefined;
}

// POST /api/notadeinventario - Guardar encabecera de nota de inventario
router.post('/', async (req, res) => {
  try {
    const body = req.body;
    const modo = body.MODO; // "INGRESO" o "SALIDA"
    
    if (!modo) {
      return res.status(400).json({ error: 'MODO es requerido (INGRESO o SALIDA)' });
    }
    
    // Insertar encabecera NOTADEINVENTARIO
    const sqlNotadeInventario = `
      INSERT INTO NOTADEINVENTARIO (CAJA, FECHA, NUMERO, PROVEEDOR, TOTAL, "MODO", BASEEXCLU, BASE_5, BASE_19, IVA_5, IVA_19)
      VALUES (
        ${sqlStr(body.CAJA)},
        ${body.FECHA ? sqlStr(body.FECHA) : 'NULL'},
        ${sqlStr(body.NUMERO || '')},
        ${sqlStr(body.PROVEEDOR)},
        ${body.TOTAL || 0},
        ${sqlStr(modo)},
        ${body.BASEEXCLU || 0},
        ${body.BASE_5 || 0},
        ${body.BASE_19 || 0},
        ${body.IVA_5 || 0},
        ${body.IVA_19 || 0}
    `;
    
    console.log('[inventario] 1 - ANTES INSERT header');
    console.log('[inventario] SQL header:', sqlNotadeInventario);
    let result1;
    try {
      result1 = await query(sqlNotadeInventario);
      console.log('[inventario] 2 - DESPUES INSERT header OK');
    } catch(e) {
      console.error('[inventario] ERROR header INSERT:', e.message);
      console.error('[inventario] ERROR header stack:', e.stack);
      return res.status(500).json({ error: 'Error insertando encabezado: ' + e.message });
    }
    
    console.log('[inventario] 3 - ANTES SELECT MAX(ID)');
    let newId = 1;
    try {
      const result2 = await query('SELECT MAX(IDNOTADEINVENTARIO) AS maxid FROM NOTADEINVENTARIO');
      console.log('[inventario] 4 - DESPUES SELECT MAX(ID) OK');
      const r = Array.isArray(result2) ? result2 : (result2 && result2.rows) || [];
      newId = r[0] && r[0].maxid ? parseInt(r[0].maxid) : 1;
    } catch(e) {
      console.error('[inventario] ERROR SELECT MAX(ID):', e.message);
      newId = 1;
    }
    
    // Para cada fila de TABLA_NOTADEINVENTARIO, guardar en INVENTARIO y actualizar ARTICULOS
    const filas = body.TABLA_NOTADEINVENTARIO || [];
    console.log('[inventario] 5 - Filas recibidas:', filas.length);
    
    let exito = 0;
    
    for (const fila of filas) {
      console.log('[inventario] 6 - Procesando fila:', JSON.stringify(fila));
      if (!getField(fila, 'COL_DESCRIPCION', 'DESCRIPCION') ||
          !getField(fila, 'COL_VALOR', 'VALOR') ||
          !getField(fila, 'COL_CANTIDAD', 'CANTIDAD')) {
        console.log('[inventario] 6a - Fila saltada (campos faltantes)');
        continue;
      }

      const descripcion = getField(fila, 'COL_DESCRIPCION', 'DESCRIPCION') || '';
      const valor = parseFloat(getField(fila, 'COL_VALOR', 'VALOR')) || 0;
      const cantidad = parseInt(getField(fila, 'COL_CANTIDAD', 'CANTIDAD')) || 0;
      const total = parseFloat(getField(fila, 'COL_TOTAL', 'TOTAL')) || 0;
      const dcto = parseFloat(getField(fila, 'COL_DCTO', 'DCTO')) || 0;
      const iva = parseFloat(getField(fila, 'COL_IVA', 'IVA')) || 0;
      
      // Insertar en INVENTARIO (detalle)
      const sqlInventario = `
        INSERT INTO INVENTARIO (DESCRIPCION, VALOR, CANTIDAD, TOTAL, IVA_PORC, FECHA, "MODO", NUMERO, PROVEEDOR, VALORVENTA, USUARIO, CAJA)
        VALUES (
          ${sqlStr(descripcion)},
          ${valor},
          ${cantidad},
          ${total},
          ${iva},
          ${iva},
        '${body.FECHA || new Date().toISOString().split('T')[0]}',
        ${sqlStr(modo)},
        ${sqlStr(body.NUMERO || '')},
        ${sqlStr(body.PROVEEDOR || '')},
        ${body.TOTAL || 0},
        ${sqlStr(body.USUARIO || '')},
        ${sqlStr(body.CAJA || '')}
      `;
      
      console.log('[inventario] 7 - SQL detalle:', sqlInventario);
      try {
        await query(sqlInventario);
        console.log('[inventario] 8 - INSERT detalle OK');
        exito++;
      } catch(e) {
        console.error('[inventario] ERROR INSERT detalle:', e.message);
        continue;
      }
      
      // Actualizar ARTICULOS
      // Buscar el artículo por código
      const codigo = getField(fila, 'COL_CODIGO', 'CODIGOA', 'CODIGO') || body.CODIGOA || '';
      
      try {
        // Buscar el artículo
        const artResult = await query(`SELECT * FROM ARTICULOS WHERE CODIGOA = ${sqlStr(codigo)}`);
        const artRows = Array.isArray(artResult) ? artResult : (artResult && artResult.rows) || [];
        
        if (artRows.length > 0) {
          const art = artRows[0];
          const costo = parseFloat(getField(fila, 'COL_COSTOSIVA', 'COSTOSIVA')) || 0;
          const valorVenta = parseFloat(getField(fila, 'COL_VALORVENTA', 'VALORVENTA')) || 0;
          const icui = parseFloat(getField(fila, 'COL_ICUI', 'ICUI')) || 0;
          const poricui = parseFloat(getField(fila, 'COL_PORICUI', 'PORICUI')) || 0;
          const ubicacion = getField(fila, 'COL_UBICA', 'UBICA') || art.UBICA || '';
          const utilidad = body.UTILIDAD !== undefined ? parseFloat(body.UTILIDAD) : 0;
          
          if (modo === 'INGRESO') {
            // Sumar existencias
            const nuevaExistencia = parseInt(art.EXISTENCIA) + cantidad;
            
            await query(`
              UPDATE ARTICULOS 
              SET EXISTENCIA = ${nuevaExistencia},
                  p_costo = ${costo},
                  IMPTO = ${iva},
                  VENTA1 = ${valorVenta},
                  COMPRA = ${valor},
                  p_venta = ${poricui},
                  CAJAPOR = ${poricui},
                  UTILIDAD = ${utilidad},
                  UBICA = ${sqlStr(ubicacion)}
              WHERE CODIGOA = ${sqlStr(codigo)}
            `);
          } else if (modo === 'SALIDA') {
            // Restar existencias (fiel a WinDev original)
            const existenciaActual = parseInt(art.EXISTENCIA);
            const nuevaExistencia = existenciaActual - cantidad;
            
            await query(`
              UPDATE ARTICULOS 
              SET EXISTENCIA = ${nuevaExistencia},
                  p_costo = ${costo},
                  IMPTO = ${iva},
                  VENTA1 = ${valorVenta},
                  COMPRA = ${valor},
                  p_venta = ${poricui},
                  CAJAPOR = ${poricui},
                  UTILIDAD = ${utilidad},
                  UBICA = ${sqlStr(ubicacion)}
              WHERE CODIGOA = ${sqlStr(codigo)}
            `);
          }
        }
      } catch(e) {
        console.error('Error actualizando ARTICULOS:', e.message);
      }
    }
    
    console.log('[inventario] 12 - FINAL: exito=', exito);
    res.json({ 
      ok: true, 
      mensaje: `Procesado ${exito} fila(s), modo: ${modo}`,
      nuevaId: newId
    });
  } catch (err) {
    console.error('[inventario] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
})

module.exports = router;