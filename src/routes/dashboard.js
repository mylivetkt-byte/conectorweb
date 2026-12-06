const express = require('express');
const { query, queryAcrossCajas } = require('../db/hfsql');
const router = express.Router();

function sqlStr(v) {
  if (v === null || v === undefined) return '';
  return String(v).replace(/'/g, "''");
}

function fmtDate(d) {
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// GET /api/dashboard/resumen?fecha=YYYY-MM-DD
router.get('/resumen', async (req, res) => {
  try {
    let fecha = (req.query.fecha || '').trim();

    // Si no se proporcionó fecha, obtener la última fecha registrada en transaccion
    if (!fecha) {
      const ultima = await queryAcrossCajas('SELECT TOP 1 FECHA_T FROM transaccion WHERE FECHA_T IS NOT NULL ORDER BY FECHA_T DESC').catch(() => []);
      if (ultima && ultima[0] && ultima[0].FECHA_T) {
        fecha = String(ultima[0].FECHA_T).split(' ')[0];
      } else {
        fecha = fmtDate(new Date());
      }
    }

    const fSafe = sqlStr(fecha);

    // 1. Obtener todas las transacciones del día
    const trans = await queryAcrossCajas(`
      SELECT NUMERO, VALORVENTA, FPAGOEFECTIVO, HORA, VCLIENTE, CAJA, USUARIO
      FROM transaccion
      WHERE FECHA_T >= '${fSafe} 00:00:00' AND FECHA_T <= '${fSafe} 23:59:59'
    `);

    // 2. Obtener todas las ventas de artículos del día
    const articulos = await queryAcrossCajas(`
      SELECT DESCRIPCION, VCANTIDAD, TOTAL, UBICACION
      FROM TRANSA_ARTICULO
      WHERE VFECHA >= '${fSafe} 00:00:00' AND VFECHA <= '${fSafe} 23:59:59'
    `);

    // 3. Obtener ventas del día anterior para comparativa
    const fechaObj = new Date(fecha + 'T00:00:00');
    fechaObj.setDate(fechaObj.getDate() - 1);
    const fechaAyer = fmtDate(fechaObj);
    const transAyer = await queryAcrossCajas(`
      SELECT VALORVENTA
      FROM transaccion
      WHERE FECHA_T >= '${sqlStr(fechaAyer)} 00:00:00' AND FECHA_T <= '${sqlStr(fechaAyer)} 23:59:59'
    `);

    let totalVentasAyer = 0;
    (transAyer || []).forEach(r => {
      totalVentasAyer += Number(r.VALORVENTA || 0);
    });

    // Cálculos de transacciones del día
    let totalVentas = 0;
    const clientesSet = new Set();
    const mediosPagoMap = {};
    const horasMap = {};

    // Inicializar mapa de horas de 06:00 a 22:00
    for (let h = 6; h <= 22; h++) {
      const hStr = String(h).padStart(2, '0') + ':00';
      horasMap[hStr] = { hora: hStr, total: 0, count: 0 };
    }

    (trans || []).forEach(t => {
      const val = Number(t.VALORVENTA || 0);
      totalVentas += val;

      const cli = (t.VCLIENTE || '').trim();
      if (cli && cli !== 'CONSUMIDOR FINAL') {
        clientesSet.add(cli);
      }

      // Medios de pago
      let medio = (t.FPAGOEFECTIVO || 'EFECTIVO').trim().toUpperCase();
      if (!medio) medio = 'EFECTIVO';
      if (!mediosPagoMap[medio]) {
        mediosPagoMap[medio] = { medio, total: 0, facturas: 0 };
      }
      mediosPagoMap[medio].total += val;
      mediosPagoMap[medio].facturas += 1;

      // Horas
      if (t.HORA) {
        const horaPart = String(t.HORA).split(':')[0];
        const hInt = parseInt(horaPart, 10);
        if (!isNaN(hInt) && hInt >= 0 && hInt <= 23) {
          const hKey = String(hInt).padStart(2, '0') + ':00';
          if (!horasMap[hKey]) {
            horasMap[hKey] = { hora: hKey, total: 0, count: 0 };
          }
          horasMap[hKey].total += val;
          horasMap[hKey].count += 1;
        }
      }
    });

    const totalFacturas = (trans || []).length;
    const ticketPromedio = totalFacturas > 0 ? totalVentas / totalFacturas : 0;
    const totalClientes = clientesSet.size + (trans || []).filter(t => (t.VCLIENTE || '').trim() === 'CONSUMIDOR FINAL').length;

    // Calcular porcentajes de medios de pago
    const mediosPago = Object.values(mediosPagoMap).map(m => ({
      ...m,
      porcentaje: totalVentas > 0 ? Number(((m.total / totalVentas) * 100).toFixed(1)) : 0
    })).sort((a, b) => b.total - a.total);

    // Formatear horas
    const ventasPorHora = Object.values(horasMap).filter(h => {
      const hInt = parseInt(h.hora.split(':')[0], 10);
      return hInt >= 6 && hInt <= 22;
    });

    // Top 10 productos más vendidos
    const prodMap = {};
    let totalItemsVendidos = 0;
    (articulos || []).forEach(a => {
      const nom = (a.DESCRIPCION || 'Sin nombre').trim();
      const cant = Number(a.VCANTIDAD || 0);
      const sub = Number(a.TOTAL || 0);
      totalItemsVendidos += cant;

      if (!prodMap[nom]) {
        prodMap[nom] = { descripcion: nom, cantidad: 0, totalVenta: 0, ubicacion: (a.UBICACION || '').trim() };
      }
      prodMap[nom].cantidad += cant;
      prodMap[nom].totalVenta += sub;
    });

    const topProductos = Object.values(prodMap)
      .sort((a, b) => b.totalVenta - a.totalVenta)
      .slice(0, 10)
      .map((p, idx) => ({
        puesto: idx + 1,
        ...p,
        cantidad: Number(p.cantidad.toFixed(2)),
        totalVenta: Number(p.totalVenta.toFixed(2)),
        porcentaje: totalVentas > 0 ? Number(((p.totalVenta / totalVentas) * 100).toFixed(1)) : 0
      }));

    // Crecimiento frente a ayer
    const diffAyer = totalVentas - totalVentasAyer;
    const pctAyer = totalVentasAyer > 0 ? Number(((diffAyer / totalVentasAyer) * 100).toFixed(1)) : 0;

    res.json({
      ok: true,
      fecha,
      fechaAyer,
      resumen: {
        totalVentas: Number(totalVentas.toFixed(2)),
        totalFacturas,
        totalClientes,
        ticketPromedio: Number(ticketPromedio.toFixed(2)),
        totalItemsVendidos: Number(totalItemsVendidos.toFixed(2)),
        totalVentasAyer: Number(totalVentasAyer.toFixed(2)),
        diferenciaAyer: Number(diffAyer.toFixed(2)),
        porcentajeAyer: pctAyer
      },
      mediosPago,
      ventasPorHora,
      topProductos
    });
  } catch (err) {
    console.error('[dashboard] ERROR:', err.message, err.stack);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
