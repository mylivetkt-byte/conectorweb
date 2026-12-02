const express = require('express');
const XLSX = require('xlsx');
const { query } = require('../db/hfsql');
const router = express.Router();

function sqlStr(v) {
  if (v === null || v === undefined) return '';
  return String(v).replace(/'/g, "''");
}

const MESES = [
  'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO',
  'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'
];

function obtenerClavePeriodo(fechaStr, agrupacion) {
  if (!fechaStr) return 'SIN FECHA';
  const f = new Date(fechaStr);
  if (isNaN(f.getTime())) {
    // Si es string 'YYYY-MM-DD...'
    const parts = String(fechaStr).substring(0, 10).split('-');
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const monthIdx = parseInt(parts[1], 10) - 1;
      const day = parts[2];
      if (agrupacion === 'dia') return `${parts[0]}-${parts[1]}-${day}`;
      return `${MESES[monthIdx] || parts[1]} ${year}`;
    }
    return String(fechaStr).substring(0, 7);
  }

  const year = f.getFullYear();
  const monthIdx = f.getMonth();
  const day = String(f.getDate()).padStart(2, '0');
  const monthNum = String(monthIdx + 1).padStart(2, '0');

  if (agrupacion === 'dia') {
    return `${year}-${monthNum}-${day}`;
  }
  return `${MESES[monthIdx]} ${year}`;
}

async function obtenerDatosEmpresa() {
  try {
    const rows = await query('SELECT RAZOSOCIAL, ENOMBRE, NIT FROM EMPRESAS');
    if (rows && rows.length > 0) {
      const r = rows[0];
      const nombre = (r.RAZOSOCIAL || r.ENOMBRE || '').trim();
      const nit = (r.NIT || '').trim();
      return {
        empresa: nombre || 'MICROMERCADO SANTA BARBARA',
        nit: nit || '1099731763'
      };
    }
  } catch (err) {
    console.warn('[reporte-iva] No se pudo leer tabla EMPRESAS:', err.message);
  }
  return {
    empresa: 'MICROMERCADO SANTA BARBARA',
    nit: '1099731763'
  };
}

async function calcularReporteIvaVentas({
  fechaInicio,
  fechaFin,
  agrupacion = 'mes',
  empresa,
  nit
}) {
  // Si no se pasaron empresa o nit, obtenerlos dinámicamente de la tabla EMPRESAS
  let infoEmpresa = { empresa, nit };
  if (!empresa || !nit) {
    const dbEmpresa = await obtenerDatosEmpresa();
    infoEmpresa.empresa = empresa || dbEmpresa.empresa;
    infoEmpresa.nit = nit || dbEmpresa.nit;
  }
  const whereClauses = [];

  if (fechaInicio && fechaInicio.trim()) {
    const fi = sqlStr(fechaInicio.trim());
    whereClauses.push(`FECHA_T >= '${fi} 00:00:00'`);
  }

  if (fechaFin && fechaFin.trim()) {
    const ff = sqlStr(fechaFin.trim());
    whereClauses.push(`FECHA_T <= '${ff} 23:59:59'`);
  }

  const whereStr = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const sql = `
    SELECT 
      NUMERO,
      FECHA_T,
      VALORVENTA,
      TOTIVA5,
      TOTIVA19,
      TOTIVA16,
      SUBTOTAL,
      DESCUENTO
    FROM transaccion
    ${whereStr}
    ORDER BY FECHA_T ASC, NUMERO ASC
  `;

  const rows = await query(sql);

  const grupos = {};
  let totalBase5 = 0;
  let totalIva5 = 0;
  let totalBase19 = 0;
  let totalIva19 = 0;
  let totalExento = 0;
  let totalVenta = 0;
  let totalFacturas = 0;

  for (const r of rows || []) {
    const fecha = r.FECHA_T;
    const vVenta = Number(r.VALORVENTA || 0);
    const iva5 = Number(r.TOTIVA5 || 0);
    const iva19 = Number(r.TOTIVA19 || 0);
    const base5 = iva5 > 0 ? (iva5 / 0.05) : 0;
    const base19 = iva19 > 0 ? (iva19 / 0.19) : 0;
    let exento = vVenta - (base5 + iva5 + base19 + iva19);
    if (exento < 0 && exento > -1) exento = 0;

    let key = 'CONSOLIDADO';
    if (agrupacion === 'mes' || agrupacion === 'dia') {
      key = obtenerClavePeriodo(fecha, agrupacion);
    }

    if (!grupos[key]) {
      grupos[key] = {
        periodo: key,
        base5: 0,
        iva5: 0,
        base19: 0,
        iva19: 0,
        exento: 0,
        totalVenta: 0,
        cantidad: 0
      };
    }

    grupos[key].base5 += base5;
    grupos[key].iva5 += iva5;
    grupos[key].base19 += base19;
    grupos[key].iva19 += iva19;
    grupos[key].exento += exento;
    grupos[key].totalVenta += vVenta;
    grupos[key].cantidad += 1;

    totalBase5 += base5;
    totalIva5 += iva5;
    totalBase19 += base19;
    totalIva19 += iva19;
    totalExento += exento;
    totalVenta += vVenta;
    totalFacturas += 1;
  }

  const filas = Object.values(grupos);

  const totales = {
    periodo: 'TOTALES',
    base5: totalBase5,
    iva5: totalIva5,
    base19: totalBase19,
    iva19: totalIva19,
    exento: totalExento,
    totalVenta: totalVenta,
    cantidad: totalFacturas
  };

  return {
    ok: true,
    tipo: 'ventas',
    empresa: infoEmpresa.empresa,
    nit: infoEmpresa.nit,
    fechaInicio: fechaInicio || '',
    fechaFin: fechaFin || '',
    agrupacion,
    filas,
    totales,
    totalRegistros: totalFacturas
  };
}

async function calcularReporteIvaDevoluciones({
  fechaInicio,
  fechaFin,
  agrupacion = 'mes',
  empresa,
  nit
}) {
  let infoEmpresa = { empresa, nit };
  if (!empresa || !nit) {
    const dbEmpresa = await obtenerDatosEmpresa();
    infoEmpresa.empresa = empresa || dbEmpresa.empresa;
    infoEmpresa.nit = nit || dbEmpresa.nit;
  }
  const whereClauses = ["V_N_FACTURA LIKE 'NC%'"];

  if (fechaInicio && fechaInicio.trim()) {
    const fi = sqlStr(fechaInicio.trim());
    whereClauses.push(`VFECHA >= '${fi} 00:00:00'`);
  }

  if (fechaFin && fechaFin.trim()) {
    const ff = sqlStr(fechaFin.trim());
    whereClauses.push(`VFECHA <= '${ff} 23:59:59'`);
  }

  const whereStr = `WHERE ${whereClauses.join(' AND ')}`;

  const sql = `
    SELECT 
      V_N_FACTURA,
      VFECHA,
      TOTAL,
      TOTALIVA,
      TIPOIVA,
      DESCRIPCION,
      VCANTIDAD,
      V_CLIENTE,
      V_CAJA,
      V_USUARIO
    FROM TRANSA_ARTICULO
    ${whereStr}
    ORDER BY VFECHA ASC, V_N_FACTURA ASC
  `;

  const rows = await query(sql);

  const grupos = {};
  const facturasTotalesSet = new Set();
  let totalBase5 = 0;
  let totalIva5 = 0;
  let totalBase19 = 0;
  let totalIva19 = 0;
  let totalExento = 0;
  let totalVenta = 0;

  for (const r of rows || []) {
    const fecha = r.VFECHA;
    const numFactura = (r.V_N_FACTURA || '').trim();
    if (numFactura) facturasTotalesSet.add(numFactura);

    const vTotal = Math.abs(Number(r.TOTAL || 0));
    const vIva = Math.abs(Number(r.TOTALIVA || 0));
    const tipoIva = Number(r.TIPOIVA || 0);

    let base5 = 0;
    let iva5 = 0;
    let base19 = 0;
    let iva19 = 0;
    let exento = 0;

    if (tipoIva === 5) {
      iva5 = vIva;
      base5 = (vTotal >= vIva) ? (vTotal - vIva) : (vIva / 0.05);
    } else if (tipoIva === 19) {
      iva19 = vIva;
      base19 = (vTotal >= vIva) ? (vTotal - vIva) : (vIva / 0.19);
    } else {
      exento = vTotal;
    }

    let key = 'CONSOLIDADO';
    if (agrupacion === 'mes' || agrupacion === 'dia') {
      key = obtenerClavePeriodo(fecha, agrupacion);
    }

    if (!grupos[key]) {
      grupos[key] = {
        periodo: key,
        base5: 0,
        iva5: 0,
        base19: 0,
        iva19: 0,
        exento: 0,
        totalVenta: 0,
        cantidad: 0,
        _facturasSet: new Set()
      };
    }

    grupos[key].base5 += base5;
    grupos[key].iva5 += iva5;
    grupos[key].base19 += base19;
    grupos[key].iva19 += iva19;
    grupos[key].exento += exento;
    grupos[key].totalVenta += vTotal;
    if (numFactura) grupos[key]._facturasSet.add(numFactura);

    totalBase5 += base5;
    totalIva5 += iva5;
    totalBase19 += base19;
    totalIva19 += iva19;
    totalExento += exento;
    totalVenta += vTotal;
  }

  const filas = Object.values(grupos).map(g => {
    const cantidad = g._facturasSet ? g._facturasSet.size : g.cantidad;
    delete g._facturasSet;
    return { ...g, cantidad };
  });

  const totales = {
    periodo: 'TOTALES',
    base5: totalBase5,
    iva5: totalIva5,
    base19: totalBase19,
    iva19: totalIva19,
    exento: totalExento,
    totalVenta: totalVenta,
    cantidad: facturasTotalesSet.size,
    totalArticulos: (rows || []).length
  };

  return {
    ok: true,
    tipo: 'devoluciones',
    tablaOrigen: 'TRANSA_ARTICULO (NC%)',
    empresa: infoEmpresa.empresa,
    nit: infoEmpresa.nit,
    fechaInicio: fechaInicio || '',
    fechaFin: fechaFin || '',
    agrupacion,
    filas,
    totales,
    totalRegistros: facturasTotalesSet.size,
    totalItems: (rows || []).length
  };
}

// GET /api/reporte-iva/ventas
// Parámetros: fechaInicio, fechaFin, agrupacion ('mes' | 'dia' | 'consolidado'), empresa, nit
router.get('/ventas', async (req, res) => {
  try {
    const data = await calcularReporteIvaVentas(req.query);
    res.json(data);
  } catch (err) {
    console.error('[reporte-iva] ERROR reporte ventas:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reporte-iva/devoluciones
// Parámetros: fechaInicio, fechaFin, agrupacion ('mes' | 'dia' | 'consolidado'), empresa, nit
router.get('/devoluciones', async (req, res) => {
  try {
    const data = await calcularReporteIvaDevoluciones(req.query);
    res.json(data);
  } catch (err) {
    console.error('[reporte-iva] ERROR reporte devoluciones:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reporte-iva/exportar-excel
// Genera archivo Excel nativo (.xls o .xlsx) con cada columna en su celda y formato numérico
router.get('/exportar-excel', async (req, res) => {
  try {
    const tipo = (req.query.tipo || 'ventas').toLowerCase();
    const esDevoluciones = tipo === 'devoluciones';
    const data = esDevoluciones
      ? await calcularReporteIvaDevoluciones(req.query)
      : await calcularReporteIvaVentas(req.query);

    const formato = (req.query.formato || 'xls').toLowerCase();
    const esXlsx = formato === 'xlsx';
    const t = data.totales;
    const rText = (data.fechaInicio && data.fechaFin)
      ? `(${data.fechaInicio} al ${data.fechaFin})`
      : '(HISTORICO)';

    const tituloDoc = esDevoluciones ? `REPORTE DE IVA DEVOLUCIONES ${rText}` : `REPORTE DE IVA MENSUAL ${rText}`;
    const headerTotal = esDevoluciones ? 'TOTAL DEVOLUCIÓN' : 'TOTAL VENTA';
    const nombreHoja = esDevoluciones ? 'IVA Devoluciones' : 'IVA Ventas';
    const prefijoArchivo = esDevoluciones ? 'reporte_iva_devoluciones' : 'reporte_iva_mensual';

    const aoa = [
      [data.empresa],
      [`NIT: ${data.nit}`],
      [tituloDoc],
      ['MES', 'BASE 5%', 'IVA 5%', 'BASE 19%', 'IVA 19%', 'EXCENTO', headerTotal]
    ];

    for (const f of data.filas) {
      aoa.push([
        f.periodo,
        Number(f.base5),
        Number(f.iva5),
        Number(f.base19),
        Number(f.iva19),
        Number(f.exento),
        Number(f.totalVenta)
      ]);
    }

    aoa.push([
      'TOTALES',
      Number(t.base5),
      Number(t.iva5),
      Number(t.base19),
      Number(t.iva19),
      Number(t.exento),
      Number(t.totalVenta)
    ]);

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 22 },
      { wch: 18 },
      { wch: 16 },
      { wch: 18 },
      { wch: 16 },
      { wch: 18 },
      { wch: 20 }
    ];

    // Aplicar formato numérico #,##0.00 a las celdas de valores (desde fila índice 4, columnas 1..6)
    for (let r = 4; r < aoa.length; r++) {
      for (let c = 1; c <= 6; c++) {
        const ref = XLSX.utils.encode_cell({ r, c });
        if (ws[ref] && typeof ws[ref].v === 'number') {
          ws[ref].z = '#,##0.00';
        }
      }
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, nombreHoja);

    const fechaTag = data.fechaInicio || new Date().toISOString().slice(0, 10);

    if (esXlsx) {
      const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
      const filename = `${prefijoArchivo}_${fechaTag}.xlsx`;
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(buffer);
    } else {
      const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'biff8' });
      const filename = `${prefijoArchivo}_${fechaTag}.xls`;
      res.setHeader('Content-Type', 'application/vnd.ms-excel');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(buffer);
    }
  } catch (err) {
    console.error('[reporte-iva] ERROR exportar excel:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reporte-iva/facturas - detalle de facturas con IVA para el rango
router.get('/facturas', async (req, res) => {
  try {
    const { fechaInicio, fechaFin } = req.query;
    const whereClauses = [];

    if (fechaInicio && fechaInicio.trim()) {
      const fi = sqlStr(fechaInicio.trim());
      whereClauses.push(`FECHA_T >= '${fi} 00:00:00'`);
    }

    if (fechaFin && fechaFin.trim()) {
      const ff = sqlStr(fechaFin.trim());
      whereClauses.push(`FECHA_T <= '${ff} 23:59:59'`);
    }

    const whereStr = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const sql = `
      SELECT TOP 500
        NUMERO,
        FECHA_T,
        VALORVENTA,
        TOTIVA5,
        TOTIVA19,
        SUBTOTAL,
        DESCUENTO,
        VCLIENTE,
        FPAGOEFECTIVO
      FROM transaccion
      ${whereStr}
      ORDER BY FECHA_T DESC, NUMERO DESC
    `;

    const rows = await query(sql);
    const facturas = (rows || []).map(r => {
      const vVenta = Number(r.VALORVENTA || 0);
      const iva5 = Number(r.TOTIVA5 || 0);
      const iva19 = Number(r.TOTIVA19 || 0);
      const base5 = iva5 > 0 ? (iva5 / 0.05) : 0;
      const base19 = iva19 > 0 ? (iva19 / 0.19) : 0;
      let exento = vVenta - (base5 + iva5 + base19 + iva19);
      if (exento < 0 && exento > -1) exento = 0;

      return {
        numero: (r.NUMERO || '').trim(),
        fecha: r.FECHA_T ? String(r.FECHA_T).substring(0, 10) : '',
        cliente: (r.VCLIENTE || '').trim(),
        medioPago: (r.FPAGOEFECTIVO || '').trim(),
        base5,
        iva5,
        base19,
        iva19,
        exento,
        totalVenta: vVenta
      };
    });

    res.json({ ok: true, facturas });
  } catch (err) {
    console.error('[reporte-iva] ERROR facturas:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reporte-iva/devoluciones-detalle - detalle individual de notas de devolucion desde TRANSA_ARTICULO (NC%)
router.get('/devoluciones-detalle', async (req, res) => {
  try {
    const { fechaInicio, fechaFin } = req.query;
    const whereClauses = ["V_N_FACTURA LIKE 'NC%'"];

    if (fechaInicio && fechaInicio.trim()) {
      const fi = sqlStr(fechaInicio.trim());
      whereClauses.push(`VFECHA >= '${fi} 00:00:00'`);
    }

    if (fechaFin && fechaFin.trim()) {
      const ff = sqlStr(fechaFin.trim());
      whereClauses.push(`VFECHA <= '${ff} 23:59:59'`);
    }

    const whereStr = `WHERE ${whereClauses.join(' AND ')}`;

    const sql = `
      SELECT TOP 500
        IDTRANSA_ARTICULO,
        V_N_FACTURA,
        VFECHA,
        DESCRIPCION,
        VCANTIDAD,
        VVALOR,
        TOTAL,
        TOTALIVA,
        TIPOIVA,
        V_CLIENTE,
        V_CAJA,
        V_USUARIO
      FROM TRANSA_ARTICULO
      ${whereStr}
      ORDER BY VFECHA DESC, IDTRANSA_ARTICULO DESC
    `;

    const rows = await query(sql);
    const facturas = (rows || []).map(r => {
      const vTotal = Math.abs(Number(r.TOTAL || 0));
      const vIva = Math.abs(Number(r.TOTALIVA || 0));
      const tipoIva = Number(r.TIPOIVA || 0);

      let base5 = 0;
      let iva5 = 0;
      let base19 = 0;
      let iva19 = 0;
      let exento = 0;

      if (tipoIva === 5) {
        iva5 = vIva;
        base5 = (vTotal >= vIva) ? (vTotal - vIva) : (vIva / 0.05);
      } else if (tipoIva === 19) {
        iva19 = vIva;
        base19 = (vTotal >= vIva) ? (vTotal - vIva) : (vIva / 0.19);
      } else {
        exento = vTotal;
      }

      const desc = (r.DESCRIPCION || '').trim();
      const cli = (r.V_CLIENTE || 'CONSUMIDOR FINAL').trim();
      const caja = (r.V_CAJA || '').trim();

      return {
        numero: (r.V_N_FACTURA || '').trim(),
        fecha: r.VFECHA ? String(r.VFECHA).substring(0, 10) : '',
        cliente: desc ? `${cli} (${desc})` : cli,
        medioPago: `NC (${caja || 'POS'})`,
        porcentajeIva: tipoIva,
        base5,
        iva5,
        base19,
        iva19,
        exento,
        totalVenta: vTotal
      };
    });

    res.json({ ok: true, facturas });
  } catch (err) {
    console.error('[reporte-iva] ERROR devoluciones-detalle:', err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
