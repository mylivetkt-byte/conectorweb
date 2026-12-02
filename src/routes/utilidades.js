const express = require('express');
const { query } = require('../db/hfsql');
const router = express.Router();

function sqlStr(v) {
  if (v === null || v === undefined) return '';
  return String(v).replace(/'/g, "''");
}

function fmtDate(d) {
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// GET /api/utilidades/resumen?desde=YYYY-MM-DD&hasta=YYYY-MM-DD
router.get('/resumen', async (req, res) => {
  try {
    let { desde, hasta } = req.query;

    if (!hasta) {
      // Tomar la fecha más reciente de transaccion
      const ultima = await query('SELECT TOP 1 FECHA_T FROM transaccion ORDER BY FECHA_T DESC');
      if (ultima && ultima[0] && ultima[0].FECHA_T) {
        hasta = String(ultima[0].FECHA_T).split(' ')[0];
      } else {
        hasta = fmtDate(new Date());
      }
    }

    if (!desde) {
      // Por defecto, primeros días del mismo mes de "hasta"
      const parts = hasta.split('-');
      desde = `${parts[0]}-${parts[1]}-01`;
    }

    const dSafe = sqlStr(desde);
    const hSafe = sqlStr(hasta);

    // Consulta con LEFT JOIN entre TRANSA_ARTICULO y ARTICULOS por NOMBRE
    const rows = await query(`
      SELECT 
        t.DESCRIPCION, 
        t.VCANTIDAD, 
        t.VVALOR, 
        t.TOTAL as TOTAL_VENTA, 
        t.VFECHA,
        t.UBICACION,
        a.COMPRA,
        a.VENTA1,
        a.CODIGOA
      FROM TRANSA_ARTICULO t
      LEFT JOIN ARTICULOS a ON t.DESCRIPCION = a.NOMBRE
      WHERE t.VFECHA >= '${dSafe} 00:00:00' AND t.VFECHA <= '${hSafe} 23:59:59'
      ORDER BY t.IDTRANSA_ARTICULO DESC
    `);

    let totalVentas = 0;
    let totalCostos = 0;
    let totalUnidades = 0;

    const prodMap = {};
    const diasMap = {};

    (rows || []).forEach(r => {
      const cant = Number(r.VCANTIDAD || 0);
      const venta = Number(r.TOTAL_VENTA || 0);
      const compraUnit = Number(r.COMPRA || 0);
      const costo = cant * compraUnit;
      const ganancia = venta - costo;

      totalVentas += venta;
      totalCostos += costo;
      totalUnidades += cant;

      // Agrupación por producto
      const nom = (r.DESCRIPCION || 'Sin nombre').trim();
      if (!prodMap[nom]) {
        prodMap[nom] = {
          descripcion: nom,
          codigo: (r.CODIGOA || '').trim(),
          ubicacion: (r.UBICACION || '').trim(),
          unidades: 0,
          totalVenta: 0,
          totalCosto: 0,
          utilidad: 0,
          costoUnit: compraUnit,
          precioPromedio: Number(r.VVALOR || 0)
        };
      }
      prodMap[nom].unidades += cant;
      prodMap[nom].totalVenta += venta;
      prodMap[nom].totalCosto += costo;
      prodMap[nom].utilidad += ganancia;

      // Agrupación por día
      if (r.VFECHA) {
        const dia = String(r.VFECHA).split(' ')[0];
        if (!diasMap[dia]) {
          diasMap[dia] = { fecha: dia, totalVenta: 0, totalCosto: 0, utilidad: 0, items: 0 };
        }
        diasMap[dia].totalVenta += venta;
        diasMap[dia].totalCosto += costo;
        diasMap[dia].utilidad += ganancia;
        diasMap[dia].items += cant;
      }
    });

    const utilidadNeta = totalVentas - totalCostos;
    const margenGlobalPct = totalVentas > 0 ? (utilidadNeta / totalVentas) * 100 : 0;
    const roiGlobalPct = totalCostos > 0 ? (utilidadNeta / totalCostos) * 100 : 0;

    // Calcular márgenes de productos
    const prodsList = Object.values(prodMap).map(p => {
      const mPct = p.totalVenta > 0 ? (p.utilidad / p.totalVenta) * 100 : 0;
      return {
        ...p,
        unidades: Number(p.unidades.toFixed(2)),
        totalVenta: Number(p.totalVenta.toFixed(2)),
        totalCosto: Number(p.totalCosto.toFixed(2)),
        utilidad: Number(p.utilidad.toFixed(2)),
        margenPct: Number(mPct.toFixed(1))
      };
    });

    // Top 20 productos de mayor ganancia neta ($)
    const topRentables = prodsList
      .filter(p => p.utilidad > 0 && p.totalVenta > 0)
      .sort((a, b) => b.utilidad - a.utilidad)
      .slice(0, 20);

    // Productos de menor margen (%) o pérdida (con ventas significativas)
    const bajoMargen = prodsList
      .filter(p => p.totalVenta > 5000)
      .sort((a, b) => a.margenPct - b.margenPct)
      .slice(0, 20);

    // Desglose por día
    const diasList = Object.values(diasMap)
      .sort((a, b) => b.fecha.localeCompare(a.fecha))
      .map(d => ({
        ...d,
        totalVenta: Number(d.totalVenta.toFixed(2)),
        totalCosto: Number(d.totalCosto.toFixed(2)),
        utilidad: Number(d.utilidad.toFixed(2)),
        items: Number(d.items.toFixed(2)),
        margenPct: d.totalVenta > 0 ? Number(((d.utilidad / d.totalVenta) * 100).toFixed(1)) : 0
      }));

    res.json({
      ok: true,
      desde,
      hasta,
      kpis: {
        totalVentas: Number(totalVentas.toFixed(2)),
        totalCostos: Number(totalCostos.toFixed(2)),
        utilidadNeta: Number(utilidadNeta.toFixed(2)),
        margenGlobalPct: Number(margenGlobalPct.toFixed(1)),
        roiGlobalPct: Number(roiGlobalPct.toFixed(1)),
        totalUnidades: Number(totalUnidades.toFixed(2)),
        totalProductosDistintos: Object.keys(prodMap).length
      },
      topRentables,
      bajoMargen,
      resumenDiario: diasList
    });
  } catch (err) {
    console.error('[utilidades] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
