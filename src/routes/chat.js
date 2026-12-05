const express = require('express');
const { query, queryWithOdbc, getCajasOdbcForEmpresa } = require('../db/hfsql');

const router = express.Router();

function sqlStr(v) {
  return String(v).replace(/'/g, "''");
}

function fmtMoneda(n) {
  const val = Number(n) || 0;
  return '$ ' + val.toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function getFechasFromText(txt) {
  const d = new Date();
  if (/\bayer\b/i.test(txt)) {
    d.setDate(d.getDate() - 1);
  }
  const iso = d.toISOString().split('T')[0];
  const nextD = new Date(d.getTime() + 86400000).toISOString().split('T')[0];
  return { f1: iso, f2e: nextD, label: /\bayer\b/i.test(txt) ? `ayer (${iso})` : `hoy (${iso})` };
}

async function queryEmpresa(sql) {
  const cajas = getCajasOdbcForEmpresa();
  if (!cajas || cajas.length === 0) {
    return await query(sql);
  }
  const res = await Promise.all(cajas.map(c => queryWithOdbc(c.odbc, sql).catch(() => [])));
  return res.flat();
}

// POST /api/chat
router.post('/chat', async (req, res) => {
  try {
    const preguntaRaw = String((req.body && req.body.pregunta) || '').trim();
    if (!preguntaRaw) {
      return res.status(400).json({ error: 'Escribe una pregunta.' });
    }

    const q = preguntaRaw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    // BLOQUEO ESTRICTO: nunca responder sobre claves, contraseñas, tokens o credenciales
    if (/\b(clave|claves|contrasena|contrasenas|password|pwd|pass|pin|token|jwt|secret|odbc|\.env|credencial|credenciales|369700)\b/i.test(q)) {
      return res.json({
        ok: true,
        respuesta: '🔒 Por seguridad, no puedo consultar ni mostrar claves, contraseñas, tokens ni credenciales del sistema.'
      });
    }

    const { f1, f2e, label } = getFechasFromText(q);

    // 1. Ventas / Cierre / Efectivo
    if (/\b(venta|ventas|vendido|vendio|cierre|resumen|efectivo|caja)\b/i.test(q)) {
      const cajas = getCajasOdbcForEmpresa();
      const qSum = async (sql) => {
        if (!cajas || cajas.length === 0) {
          const r = await query(sql).catch(() => []);
          return Number(r[0]?.col || 0) || 0;
        }
        const arr = await Promise.all(cajas.map(c => queryWithOdbc(c.odbc, sql).catch(() => [])));
        return arr.reduce((s, r) => s + (Number(r[0]?.col || 0) || 0), 0);
      };

      const [contado, credito, gastos, abonos, devoluciones] = await Promise.all([
        qSum(`SELECT SUM(VALORVENTA) AS col FROM transaccion WHERE FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' AND FPAGOEFECTIVO = 'EFECTIVO'`),
        qSum(`SELECT SUM(VALORVENTA) AS col FROM CREDITO WHERE FECHA_T >= '${f1}' AND FECHA_T < '${f2e}' AND FPAGOEFECTIVO = 'CREDITO'`),
        qSum(`SELECT SUM(VALORSALIDA) AS col FROM gastos WHERE FECHA >= '${f1}' AND FECHA < '${f2e}'`),
        qSum(`SELECT SUM(VALOR) AS col FROM ABO_CLI WHERE FECHA >= '${f1}' AND FECHA < '${f2e}'`),
        qSum(`SELECT SUM(VALORVENTA) AS col FROM DEVOLUCION WHERE FECHA_T >= '${f1}' AND FECHA_T < '${f2e}'`)
      ]);
      const efectivoCaja = contado + abonos - devoluciones - gastos;
      return res.json({
        ok: true,
        respuesta:
          `📊 **Resumen de ${label}:**\n` +
          `• Venta Contado: **${fmtMoneda(contado)}**\n` +
          `• Venta Crédito: **${fmtMoneda(credito)}**\n` +
          `• Abonos: **${fmtMoneda(abonos)}**\n` +
          `• Gastos: **${fmtMoneda(gastos)}**\n` +
          `• Devoluciones: **${fmtMoneda(devoluciones)}**\n` +
          `• **Efectivo en Caja: ${fmtMoneda(efectivoCaja)}**`
      });
    }

    // 2. Gastos
    if (/\b(gasto|gastos|salida|salidas)\b/i.test(q)) {
      const rows = await queryEmpresa(
        `SELECT DESCRIPCIONSALIDA, VALORSALIDA, CAJA FROM gastos WHERE FECHA >= '${f1}' AND FECHA < '${f2e}'`
      );
      if (!rows.length) {
        return res.json({ ok: true, respuesta: `No hay gastos registrados para ${label}.` });
      }
      const total = rows.reduce((s, r) => s + (Number(r.VALORSALIDA) || 0), 0);
      const top = rows.slice(0, 6).map(r => `• ${String(r.DESCRIPCIONSALIDA || '').trim()}: **${fmtMoneda(r.VALORSALIDA)}**`).join('\n');
      return res.json({
        ok: true,
        respuesta: `💸 **Gastos de ${label}** (${rows.length} registros, Total: **${fmtMoneda(total)}**):\n${top}`
      });
    }

    // 3. Stock bajo / Agotados
    if (/\b(agotado|agotados|stock bajo|bajo stock|poco stock|sin stock)\b/i.test(q)) {
      const rows = await query(
        `SELECT TOP 10 CODIGOA, NOMBRE, EXISTENCIA FROM ARTICULOS WHERE EXISTENCIA <= 5 ORDER BY EXISTENCIA ASC`
      ).catch(() => []);
      if (!rows.length) {
        return res.json({ ok: true, respuesta: 'No hay artículos con existencia <= 5.' });
      }
      const lista = rows.map(r => `• ${String(r.NOMBRE || '').trim()} (Cód: ${String(r.CODIGOA || '').trim()}) — Stock: **${Number(r.EXISTENCIA || 0)}**`).join('\n');
      return res.json({ ok: true, respuesta: `⚠️ **Artículos con stock bajo (<= 5):**\n${lista}` });
    }

    // 4. Cartera / Clientes que deben
    if (/\b(cartera|deben|deuda|saldo|clientes)\b/i.test(q)) {
      const rows = await query(
        `SELECT TOP 8 NOMBRE, SALDO FROM CLIENTES WHERE SALDO > 0 ORDER BY SALDO DESC`
      ).catch(() => []);
      if (!rows.length) {
        return res.json({ ok: true, respuesta: 'No se encontraron clientes con saldo pendiente.' });
      }
      const total = rows.reduce((s, r) => s + (Number(r.SALDO) || 0), 0);
      const lista = rows.map(r => `• ${String(r.NOMBRE || '').trim()}: **${fmtMoneda(r.SALDO)}**`).join('\n');
      return res.json({ ok: true, respuesta: `💳 **Principales saldos de cartera:**\n${lista}\n*(Subtotal mostrado: ${fmtMoneda(total)})*` });
    }

    // 5. Buscar artículo / precio / existencia
    const matchArt = preguntaRaw.match(/(?:precio|cuesta|vale|stock|existencia|buscar|articulo|producto)\s+(?:de\s+|del\s+|el\s+|la\s+)?(.+)/i);
    if (matchArt && matchArt[1]) {
      const term = sqlStr(matchArt[1].trim().replace(/[?¿!¡]/g, ''));
      const rows = await query(
        `SELECT TOP 6 CODIGOA, BARRAS, NOMBRE, VENTA1, EXISTENCIA FROM ARTICULOS WHERE UPPER(NOMBRE) LIKE '%${term.toUpperCase()}%' OR CODIGOA = '${term}' OR BARRAS = '${term}'`
      ).catch(() => []);
      if (!rows.length) {
        return res.json({ ok: true, respuesta: `No encontré ningún artículo que coincida con "${matchArt[1].trim()}".` });
      }
      const lista = rows.map(r =>
        `• **${String(r.NOMBRE || '').trim()}** (Cód: ${String(r.CODIGOA || '').trim()})\n  Precio: **${fmtMoneda(r.VENTA1)}** | Stock: **${Number(r.EXISTENCIA || 0)}**`
      ).join('\n');
      return res.json({ ok: true, respuesta: `📦 **Resultados encontrados:**\n${lista}` });
    }

    // 6. Ayuda / Fallback
    return res.json({
      ok: true,
      respuesta:
        `Puedo responderte sobre datos del sistema (excepto claves). Prueba preguntar:\n` +
        `• *"¿Cuánto se vendió hoy?"* o *"ventas de ayer"*\n` +
        `• *"Gastos de hoy"*\n` +
        `• *"Precio de [nombre o código]"*\n` +
        `• *"Artículos con stock bajo"*\n` +
        `• *"¿Qué clientes deben?"*`
    });
  } catch (err) {
    console.error('[chat] ERROR:', err.message);
    res.status(500).json({ error: 'Error consultando datos: ' + err.message });
  }
});

module.exports = router;
