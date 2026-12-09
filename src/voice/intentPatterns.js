/**
 * Patrones de intención para el Asistente de Voz
 * Clasificación: READ (solo consulta) vs WRITE (modifica datos - requiere confirmación)
 */

const INTENTS = [
  // ============================================
  // READ - Consultas de solo lectura (seguras)
  // ============================================
  {
    intent: 'sales.daily',
    type: 'READ',
    patterns: [
      /cu[aá]nto vendi(?:mos|o) (ayer|hoy)/i,
      /ventas? (ayer|hoy)/i,
      /total vendido (ayer|hoy)/i,
      /facturaci[oó]n (ayer|hoy)/i
    ],
    entities: {
      period: { regex: /(ayer|hoy)/i },
      payment: { optional: true, regex: /(efectivo|tarjeta|nequi|daviplata|transferencia)/i }
    },
    sqlTemplate: (entities, empresaId) => {
      const fecha = entities.period?.toLowerCase() === 'ayer' ? "DATEADD(day, -1, CAST(GETDATE() AS DATE))" : "CAST(GETDATE() AS DATE)";
      const pagoFilter = entities.payment ? `AND fpago = '${entities.payment.toUpperCase()}'` : '';
      return `SELECT
        COUNT(*) as total_facturas,
        SUM(VALOR_TOT) as total_ventas,
        SUM(CASE WHEN fpago = 'EFECTIVO' THEN VALOR_TOT ELSE 0 END) as efectivo,
        SUM(CASE WHEN fpago IN ('NEQUI','DAVIPLATA') THEN VALOR_TOT ELSE 0 END) as digital,
        SUM(CASE WHEN fpago = 'TARJETA' THEN VALOR_TOT ELSE 0 END) as tarjeta
      FROM transaccion
      WHERE CAST(FECHA_TRA AS DATE) = ${fecha}
      AND ANULADO = 0
      ${pagoFilter}`;
    },
    spokenTemplate: (data) => {
      const d = data[0] || {};
      return `Ventas de ${d.period || 'hoy'}: ${d.total_facturas || 0} facturas, total $${(d.total_ventas || 0).toLocaleString()}. Efectivo: $${(d.efectivo || 0).toLocaleString()}, Digital: $${(d.digital || 0).toLocaleString()}, Tarjeta: $${(d.tarjeta || 0).toLocaleString()}.`;
    }
  },

  {
    intent: 'stock.lookup',
    type: 'READ',
    patterns: [
      /stock (?:de |del )?(.+)/i,
      /existencia (?:de |del )?(.+)/i,
      /cu[aá]nto hay (?:de |del )?(.+)/i,
      /inventario (?:de |del )?(.+)/i
    ],
    entities: {
      product: { regex: /stock (?:de |del )?(.+)/i }
    },
    sqlTemplate: (entities) => `
      SELECT CODIGO_ART, NOMBRE_ART, STOCK_ACT, PRECIO_VTA, COSTO_PRO, UBICACION
      FROM articulo
      WHERE NOMBRE_ART LIKE '%${entities.product}%'
         OR CODIGO_ART LIKE '%${entities.product}%'
      ORDER BY NOMBRE_ART
    `,
    spokenTemplate: (data) => {
      if (!data.length) return 'No se encontraron productos con ese nombre.';
      const items = data.slice(0, 5).map(d => `${d.NOMBRE_ART}: ${d.STOCK_ACT} unidades a $${d.PRECIO_VTA}`).join(', ');
      const more = data.length > 5 ? ` y ${data.length - 5} más` : '';
      return `Encontré ${data.length} productos: ${items}${more}.`;
    }
  },

  {
    intent: 'client.lookup',
    type: 'READ',
    patterns: [
      /cliente (?:llamado |que se llame |)(.+)/i,
      /buscar cliente (.+)/i,
      /datos de cliente (.+)/i
    ],
    entities: {
      name: { regex: /cliente (?:llamado |que se llame |)(.+)/i }
    },
    sqlTemplate: (entities) => `
      SELECT CODIGO_CLI, NOMBRE_CLI, TELEFONO_CLI, DIRECCION_CLI, SALDO_CAR, LIMITE_CRE
      FROM cliente
      WHERE NOMBRE_CLI LIKE '%${entities.name}%'
      ORDER BY NOMBRE_CLI
    `,
    spokenTemplate: (data) => {
      if (!data.length) return 'Cliente no encontrado.';
      return data.slice(0, 3).map(c => `${c.NOMBRE_CLI}, saldo $${(c.SALDO_CAR || 0).toLocaleString()}, límite $${(c.LIMITE_CRE || 0).toLocaleString()}`).join('; ');
    }
  },

  {
    intent: 'invoice.lookup',
    type: 'READ',
    patterns: [
      /factura (?:numero |n[úu]mero |)(\d+)/i,
      /buscar factura (\d+)/i,
      /detalle factura (\d+)/i
    ],
    entities: {
      number: { regex: /factura (?:numero |n[úu]mero |)(\d+)/i }
    },
    sqlTemplate: (entities) => `
      SELECT t.NUMERO, t.FECHA_TRA, t.NOMBRE_CLI, t.VALOR_TOT, t.FPAGO, t.ANULADO,
             ta.CODIGO_ART, ta.NOMBRE_ART, ta.CANTIDAD, ta.PRECIO_VTA
      FROM transaccion t
      LEFT JOIN transa_articulo ta ON t.NUMERO = ta.NUMERO
      WHERE t.NUMERO = '${entities.number}'
    `,
    spokenTemplate: (data) => {
      if (!data.length) return 'Factura no encontrada.';
      const f = data[0];
      const items = data.filter(d => d.CODIGO_ART).map(d => `${d.NOMBRE_ART} x${d.CANTIDAD}`).join(', ');
      return `Factura ${f.NUMERO} del ${new Date(f.FECHA_TRA).toLocaleDateString()}: ${f.NOMBRE_CLI}, total $${f.VALOR_TOT}, pago ${f.FPAGO}, ${f.ANULADO ? 'ANULADA' : 'válida'}. Items: ${items || 'sin detalle'}.`;
    }
  },

  {
    intent: 'sales.byLocation',
    type: 'READ',
    patterns: [
      /ventas por ubicaci[oó]n/i,
      /ventas (?:en |de )(?:la |el )?(.+)/i,
      /cu[aá]nto se vendi[oó] en (.+)/i
    ],
    entities: {
      location: { regex: /ventas (?:en |de )(?:la |el )?(.+)/i }
    },
    sqlTemplate: (entities) => `
      SELECT u.NOMBRE_UBI as ubicacion,
             COUNT(DISTINCT t.NUMERO) as facturas,
             SUM(t.VALOR_TOT) as total
      FROM transaccion t
      JOIN ubicacion u ON t.UBICACION = u.CODIGO_UBI
      WHERE CAST(t.FECHA_TRA AS DATE) = CAST(GETDATE() AS DATE)
        AND t.ANULADO = 0
        ${entities.location ? `AND u.NOMBRE_UBI LIKE '%${entities.location}%'` : ''}
      GROUP BY u.NOMBRE_UBI
      ORDER BY total DESC
    `,
    spokenTemplate: (data) => {
      if (!data.length) return 'Sin ventas por ubicación hoy.';
      return data.map(d => `${d.ubicacion}: $${d.total.toLocaleString()} en ${d.facturas} facturas`).join('; ');
    }
  },

  {
    intent: 'expenses.today',
    type: 'READ',
    patterns: [
      /gastos (?:de |del )?(hoy|ayer)/i,
      /cu[aá]nto gastamos (?:hoy|ayer)/i,
      /total gastos (?:hoy|ayer)/i
    ],
    entities: {
      period: { regex: /(hoy|ayer)/i }
    },
    sqlTemplate: (entities) => {
      const fecha = entities.period === 'ayer' ? "DATEADD(day, -1, CAST(GETDATE() AS DATE))" : "CAST(GETDATE() AS DATE)";
      return `SELECT TIPO_GAS, SUM(VALOR_GAS) as total, COUNT(*) as cantidad
              FROM gastos
              WHERE CAST(FECHA_GAS AS DATE) = ${fecha}
              GROUP BY TIPO_GAS
              ORDER BY total DESC`;
    },
    spokenTemplate: (data) => {
      if (!data.length) return 'Sin gastos registrados.';
      const total = data.reduce((s, d) => s + (d.total || 0), 0);
      return `Gastos ${data[0]?.period || 'hoy'}: $${total.toLocaleString()} total. ${data.map(d => `${d.TIPO_GAS} $${d.total.toLocaleString()}`).join(', ')}.`;
    }
  },

  {
    intent: 'cash.status',
    type: 'READ',
    patterns: [
      /estado (?:de |de la )?caja/i,
      /c[oó]mo est[aá] la caja/i,
      /resumen caja/i
    ],
    entities: {},
    sqlTemplate: () => `
      SELECT CAJA,
             SUM(CASE WHEN TIPO_MOV = 'ENTRADA' THEN VALOR ELSE 0 END) as entradas,
             SUM(CASE WHEN TIPO_MOV = 'SALIDA' THEN VALOR ELSE 0 END) as salidas,
             SUM(CASE WHEN TIPO_MOV = 'ENTRADA' THEN VALOR ELSE -VALOR END) as saldo
      FROM movimientos_caja
      WHERE CAST(FECHA_MOV AS DATE) = CAST(GETDATE() AS DATE)
      GROUP BY CAJA
    `,
    spokenTemplate: (data) => {
      if (!data.length) return 'Sin movimientos de caja hoy.';
      return data.map(d => `Caja ${d.CAJA}: Entradas $${(d.entradas || 0).toLocaleString()}, Salidas $${(d.salidas || 0).toLocaleString()}, Saldo $${(d.saldo || 0).toLocaleString()}`).join('; ');
    }
  },

  {
    intent: 'iva.report',
    type: 'READ',
    patterns: [
      /reporte iva (?:de |del )?(.+)/i,
      /iva (?:de |del )?(.+)/i,
      /liquidaci[oó]n iva (.+)/i
    ],
    entities: {
      period: { regex: /reporte iva (?:de |del )?(.+)/i }
    },
    sqlTemplate: (entities) => {
      // Simplificado - en producción usar la lógica real del reporte IVA
      return `SELECT
        SUM(BASE_IVA) as base_iva,
        SUM(VALOR_IVA) as iva_generado,
        SUM(BASE_IVA + VALOR_IVA) as total_facturado
      FROM transaccion
      WHERE ANULADO = 0
        AND CAST(FECHA_TRA AS DATE) >= DATEADD(month, -1, CAST(GETDATE() AS DATE))`;
    },
    spokenTemplate: (data) => {
      const d = data[0] || {};
      return `IVA del período: Base $${(d.base_iva || 0).toLocaleString()}, IVA $${(d.iva_generado || 0).toLocaleString()}, Total facturado $${(d.total_facturado || 0).toLocaleString()}.`;
    }
  },

  {
    intent: 'stock.low',
    type: 'READ',
    patterns: [
      /art[íi]culos? (?:con |)stock bajo/i,
      /productos? (?:con |)stock bajo/i,
      /agotados?/i,
      /sin stock/i,
      /stock cr[íi]tico/i
    ],
    entities: {
      threshold: { optional: true, regex: /(?:bajo|cr[íi]tico)\s+(\d+)/i }
    },
    sqlTemplate: (entities) => {
      const thresh = entities.threshold ? parseInt(entities.threshold) : 5;
      return `
        SELECT CODIGO_ART, NOMBRE_ART, STOCK_ACT, PRECIO_VTA, UBICACION
        FROM articulo
        WHERE ACTIVO = 1
          AND STOCK_ACT <= ${thresh}
        ORDER BY STOCK_ACT ASC, NOMBRE_ART
        LIMIT 20
      `;
    },
    spokenTemplate: (data) => {
      if (!data.length) return 'No hay productos con stock bajo.';
      const items = data.slice(0, 5).map(d => `${d.NOMBRE_ART}: ${d.STOCK_ACT} unidades`).join(', ');
      const more = data.length > 5 ? ` y ${data.length - 5} más` : '';
      return `Productos con stock ≤ ${data[0] ? 'límite' : 5}: ${items}${more}.`;
    }
  },

  {
    intent: 'client.debt',
    type: 'READ',
    patterns: [
      /clientes? que deben/i,
      /cartera vencida/i,
      /deudores/i,
      /saldo pendiente/i,
      /quien debe/i
    ],
    entities: {
      minAmount: { optional: true, regex: /(?:mayor a|superior a|más de)\s+(\d+(?:[.,]\d+)?)/i }
    },
    sqlTemplate: (entities) => {
      const min = entities.minAmount ? parseFloat(entities.minAmount.replace(',', '.')) : 1000;
      return `
        SELECT CODIGO_CLI, NOMBRE_CLI, TELEFONO_CLI, SALDO_CAR, LIMITE_CRE,
               DATEDIFF(day, FECHA_ULT_PAG, GETDATE()) as dias_ult_pago
        FROM cliente
        WHERE SALDO_CAR > ${min}
        ORDER BY SALDO_CAR DESC
        LIMIT 20
      `;
    },
    spokenTemplate: (data) => {
      if (!data.length) return 'No hay clientes con saldo pendiente significativo.';
      const total = data.reduce((s, d) => s + (d.SALDO_CAR || 0), 0);
      const top = data.slice(0, 3).map(d => `${d.NOMBRE_CLI} ($${(d.SALDO_CAR || 0).toLocaleString()})`).join(', ');
      return `Cartera vencida: ${data.length} clientes, total $${total.toLocaleString()}. Top: ${top}${data.length > 3 ? '...' : ''}.`;
    }
  },

  // ============================================
  // WRITE - Comandos que MODIFICAN datos
  // Requieren confirmación explícita + sync multi-cajas
  // ============================================
  {
    intent: 'price.update',
    type: 'WRITE',
    dangerLevel: 'MEDIUM',
    patterns: [
      /cambiar precio (?:de |del )?(.+?) a (\d+(?:[.,]\d+)?)/i,
      /actualizar precio (.+?) a (\d+(?:[.,]\d+)?)/i,
      /precio (.+?) (\d+(?:[.,]\d+)?)/i,
      /poner (.+?) a (\d+(?:[.,]\d+)?)/i
    ],
    entities: {
      product: { regex: /cambiar precio (?:de |del )?(.+?) a \d/i },
      price: { regex: /a (\d+(?:[.,]\d+)?)/i }
    },
    sqlTemplate: (entities) => ({
      sql: `UPDATE articulo SET PRECIO_VTA = ?, USUARIO_MOD = ?, FECHA_MOD = GETDATE() WHERE NOMBRE_ART LIKE ?`,
      params: (user) => [parseFloat(entities.price.replace(',', '.')), user, `%${entities.product}%`],
      preview: (user) => `Cambiar precio de "${entities.product}" a $${parseFloat(entities.price.replace(',', '.')).toLocaleString()} en TODAS las cajas (Principal + cajas registradas)`,
      affectedTables: ['articulo']
    }),
    validation: async (entities, { query }) => {
      const current = await query('SELECT PRECIO_VTA FROM articulo WHERE NOMBRE_ART LIKE ?', [`%${entities.product}%`]);
      if (!current.length) return { valid: false, reason: `Producto "${entities.product}" no encontrado` };
      const currentPrice = current[0].PRECIO_VTA;
      const newPrice = parseFloat(entities.price.replace(',', '.'));
      const changePct = Math.abs((newPrice - currentPrice) / currentPrice * 100);
      if (changePct > 100) return { valid: false, reason: `Cambio >100% (${changePct.toFixed(1)}%) requiere aprobación de administrador` };
      return { valid: true, currentPrice, newPrice, changePct };
    }
  },

  {
    intent: 'gasto.create',
    type: 'WRITE',
    dangerLevel: 'LOW',
    patterns: [
      /crear gasto (\d+(?:[.,]\d+)?)\s+(.+)/i,
      /registrar gasto (\d+(?:[.,]\d+)?)\s+(.+)/i,
      /gasto (\d+(?:[.,]\d+)?)\s+(.+)/i,
      /meter gasto (\d+(?:[.,]\d+)?)\s+(.+)/i
    ],
    entities: {
      amount: { regex: /crear gasto (\d+(?:[.,]\d+)?)/i },
      concept: { regex: /(?:\d+(?:[.,]\d+)?)\s+(.+)/i }
    },
    sqlTemplate: (entities, user, empresaId, caja) => ({
      sql: `INSERT INTO gastos (FECHA_GAS, CONCEPTO_GAS, VALOR_GAS, CAJA_GAS, USUARIO_GAS, TIPO_GAS) VALUES (GETDATE(), ?, ?, ?, ?, 'VARIOS')`,
      params: [entities.concept, parseFloat(entities.amount.replace(',', '.')), caja, user],
      preview: () => `Crear gasto "$${parseFloat(entities.amount.replace(',', '.')).toLocaleString()}" - "${entities.concept}" en TODAS las cajas`,
      affectedTables: ['gastos']
    }),
    validation: async (entities) => {
      const amount = parseFloat(entities.amount.replace(',', '.'));
      if (amount > 10000000) return { valid: false, reason: 'Monto superior a $10M requiere aprobación' };
      if (!entities.concept || entities.concept.trim().length < 3) return { valid: false, reason: 'Concepto muy corto (mín 3 caracteres)' };
      return { valid: true };
    }
  },

  {
    intent: 'payment.change',
    type: 'WRITE',
    dangerLevel: 'MEDIUM',
    patterns: [
      /cambiar (?:forma de |)pago (?:de |de la |)factura\s+(.+?)\s+a\s+(.+)/i,
      /cambiar medio de pago (.+?) a (.+)/i,
      /factura (.+?) pago (.+)/i
    ],
    entities: {
      invoice: { regex: /factura\s+(.+?)(?:\s+a\s+)/i },
      newPayment: { regex: /a\s+(.+)/i }
    },
    sqlTemplate: (entities, user) => ({
      sql: `UPDATE transaccion SET FPAGO = ?, USUARIO_MOD = ?, FECHA_MOD = GETDATE() WHERE NUMERO = ?`,
      params: [entities.newPayment.toUpperCase(), user, entities.invoice],
      preview: () => `Cambiar forma de pago factura "${entities.invoice}" → "${entities.newPayment.toUpperCase()}" en TODAS las cajas`,
      affectedTables: ['transaccion']
    }),
    validation: async (entities, { query }) => {
      const validPayments = ['EFECTIVO', 'TARJETA', 'NEQUI', 'DAVIPLATA', 'TRANSFERENCIA', 'CREDITO', 'CHEQUE'];
      if (!validPayments.includes(entities.newPayment.toUpperCase())) {
        return { valid: false, reason: `Forma de pago inválida. Válidas: ${validPayments.join(', ')}` };
      }
      const invoice = await query('SELECT NUMERO, FPAGO, ANULADO FROM transaccion WHERE NUMERO = ?', [entities.invoice]);
      if (!invoice.length) return { valid: false, reason: `Factura "${entities.invoice}" no encontrada` };
      if (invoice[0].ANULADO) return { valid: false, reason: 'Factura anulada, no se puede modificar' };
      return { valid: true, currentPayment: invoice[0].FPAGO };
    }
  },

  {
    intent: 'invoice.void',
    type: 'WRITE',
    dangerLevel: 'HIGH',
    patterns: [
      /anular factura (.+)/i,
      /eliminar factura (.+)/i,
      /borrar factura (.+)/i,
      /anula factura (.+)/i
    ],
    entities: {
      invoice: { regex: /anular factura\s+(.+)/i }
    },
    sqlTemplate: (entities, user) => ({
      sql: `UPDATE transaccion SET ANULADO = 1, USUARIO_ANU = ?, FECHA_ANU = GETDATE(), MOTIVO_ANU = 'Anulado por voz' WHERE NUMERO = ?`,
      params: [user, entities.invoice],
      preview: () => `⚠️ ANULAR factura "${entities.invoice}" (IRREVERSIBLE) en TODAS las cajas`,
      affectedTables: ['transaccion', 'transa_articulo']
    }),
    validation: async (entities, { query }) => {
      const invoice = await query('SELECT NUMERO, ANULADO, VALOR_TOT FROM transaccion WHERE NUMERO = ?', [entities.invoice]);
      if (!invoice.length) return { valid: false, reason: `Factura "${entities.invoice}" no encontrada` };
      if (invoice[0].ANULADO) return { valid: false, reason: 'Factura ya está anulada' };
      if (invoice[0].VALOR_TOT > 500000) return { valid: false, reason: 'Facturas >$500K requieren confirmación escrita de gerencia' };
      return { valid: true, amount: invoice[0].VALOR_TOT };
    }
  },

  {
    intent: 'article.create',
    type: 'WRITE',
    dangerLevel: 'MEDIUM',
    patterns: [
      /crear art[íi]culo (?:codigo |c[oó]digo |)(\d+)\s+nombre\s+(.+?)\s+precio\s+(\d+(?:[.,]\d+)?)\s+costo\s+(\d+(?:[.,]\d+)?)/i,
      /nuevo art[íi]culo (\d+)\s+(.+?)\s+(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)/i
    ],
    entities: {
      code: { regex: /crear art[íi]culo (?:codigo |c[oó]digo |)(\d+)/i },
      name: { regex: /nombre\s+(.+?)\s+precio/i },
      price: { regex: /precio\s+(\d+(?:[.,]\d+)?)/i },
      cost: { regex: /costo\s+(\d+(?:[.,]\d+)?)/i }
    },
    sqlTemplate: (entities, user) => ({
      sql: `INSERT INTO articulo (CODIGO_ART, NOMBRE_ART, PRECIO_VTA, COSTO_PRO, USUARIO_CRE, FECHA_CRE, STOCK_ACT, ACTIVO) VALUES (?, ?, ?, ?, ?, GETDATE(), 0, 1)`,
      params: [entities.code, entities.name, parseFloat(entities.price.replace(',', '.')), parseFloat(entities.cost.replace(',', '.')), user],
      preview: () => `Crear artículo COD:${entities.code} "${entities.name}" Precio:$${parseFloat(entities.price.replace(',', '.')).toLocaleString()} Costo:$${parseFloat(entities.cost.replace(',', '.')).toLocaleString()} en TODAS las cajas`,
      affectedTables: ['articulo']
    }),
    validation: async (entities, { query }) => {
      const exists = await query('SELECT CODIGO_ART FROM articulo WHERE CODIGO_ART = ?', [entities.code]);
      if (exists.length) return { valid: false, reason: `Código ${entities.code} ya existe` };
      if (entities.name.length < 3) return { valid: false, reason: 'Nombre muy corto' };
      return { valid: true };
    }
  },

  {
    intent: 'client.payment',
    type: 'WRITE',
    dangerLevel: 'MEDIUM',
    patterns: [
      /registrar abono cliente (.+?) (\d+(?:[.,]\d+)?)/i,
      /pago cliente (.+?) (\d+(?:[.,]\d+)?)/i,
      /abono (.+?) (\d+(?:[.,]\d+)?)/i
    ],
    entities: {
      client: { regex: /registrar abono cliente (.+?) \d/i },
      amount: { regex: /(\d+(?:[.,]\d+)?)$/i }
    },
    sqlTemplate: (entities, user, empresaId, caja) => ({
      // Requiere lógica más compleja: buscar facturas pendientes, crear cartera, actualizar transaccion
      sql: `-- Requiere lógica de negocio compleja (ver service layer)`,
      params: [],
      preview: () => `Registrar abono cliente "${entities.client}" $${parseFloat(entities.amount.replace(',', '.')).toLocaleString()} - Requiere selección de facturas`,
      affectedTables: ['cartera', 'transaccion']
    }),
    validation: async (entities) => {
      return { valid: true, note: 'Requiere flujo guiado para seleccionar facturas a abonar' };
    }
  },

  {
    intent: 'location.change',
    type: 'WRITE',
    dangerLevel: 'LOW',
    patterns: [
      /cambiar ubicaci[oó]n (?:de |del )?producto\s+(.+?)\s+a\s+(.+)/i,
      /mover producto (.+?) a (.+)/i,
      /ubicar (.+?) en (.+)/i
    ],
    entities: {
      product: { regex: /cambiar ubicaci[oó]n (?:de |del )?producto\s+(.+?)\s+a\s+/i },
      location: { regex: /a\s+(.+)/i }
    },
    sqlTemplate: (entities, user) => ({
      sql: `UPDATE articulo SET UBICACION = (SELECT CODIGO_UBI FROM ubicacion WHERE NOMBRE_UBI LIKE ?), USUARIO_MOD = ?, FECHA_MOD = GETDATE() WHERE NOMBRE_ART LIKE ?`,
      params: [`%${entities.location}%`, user, `%${entities.product}%`],
      preview: () => `Cambiar ubicación de "${entities.product}" → "${entities.location}" en TODAS las cajas`,
      affectedTables: ['articulo']
    }),
    validation: async (entities, { query }) => {
      const loc = await query('SELECT CODIGO_UBI FROM ubicacion WHERE NOMBRE_UBI LIKE ?', [`%${entities.location}%`]);
      if (!loc.length) return { valid: false, reason: `Ubicación "${entities.location}" no existe` };
      return { valid: true, locationCode: loc[0].CODIGO_UBI };
    }
  }
];

// Helper: extraer entidades usando regex nombrados
function extractEntities(text, patterns) {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      // Intentar extraer grupos nombrados o posicionales
      const entities = {};
      // Buscar en el objeto intent las definiciones de entidades
      return { matched: true, match };
    }
  }
  return { matched: false };
}

function findMatchingIntent(text) {
  for (const intent of INTENTS) {
    for (const pattern of intent.patterns) {
      const match = text.match(pattern);
      if (match) {
        return { intent, match };
      }
    }
  }
  return null;
}

module.exports = {
  INTENTS,
  findMatchingIntent,
  extractEntities
};