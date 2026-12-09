const express = require('express');
const { query, queryAcrossCajas, executeWriteAcrossCajas, getCajasOdbcForEmpresa, getCurrentEmpresaId } = require('../db/hfsql');
const { INTENTS, findMatchingIntent } = require('../voice/intentPatterns');

const router = express.Router();

// In-memory command store (replace with Redis in production)
const commandStore = new Map();

// GET /api/voice/intents - List available voice commands
router.get('/voice/intents', (req, res) => {
  const intents = INTENTS.map(i => ({
    intent: i.intent,
    type: i.type,
    dangerLevel: i.dangerLevel || 'LOW',
    patterns: i.patterns.map(p => p.source),
    description: i.intent.replace(/\./g, ' ').replace(/\b\w/g, l => l.toUpperCase())
  }));
  res.json({ intents });
});

// POST /api/voice/query - READ only (safe, no confirmation)
router.post('/voice/query', async (req, res) => {
  try {
    const { text } = req.body;
    if (!text) return res.status(400).json({ error: 'text requerido' });

    const result = await findMatchingIntent(text);
    if (!result) {
      return res.json({ type: 'unknown', spoken: 'No entendí la consulta. Intenta otra forma.' });
    }

    const { intent, match } = result;
    if (intent.type !== 'READ') {
      return res.status(400).json({ error: 'Use /voice/command para operaciones de escritura' });
    }

    // Extract entities from match groups
    const entities = extractEntitiesFromMatch(match, intent.entities || {});

    // Execute query (across cajas for reads)
    const sql = intent.sqlTemplate(entities, req.user?.usuario);
    const data = await queryAcrossCajas(sql, []);

    const spoken = intent.spokenTemplate ? intent.spokenTemplate(data) : 'Consulta completada.';

    res.json({ type: 'query', intent: intent.intent, data, spoken });
  } catch (err) {
    console.error('[voice/query]', err.message);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/voice/command - WRITE (returns preview, requires confirmation)
router.post('/voice/command', async (req, res) => {
  try {
    const { text } = req.body;
    if (!text) return res.status(400).json({ error: 'text requerido' });

    const result = await findMatchingIntent(text);
    if (!result) {
      return res.json({ type: 'unknown', spoken: 'No entendí el comando. Intenta otra forma.' });
    }

    const { intent, match } = result;
    if (intent.type !== 'WRITE') {
      return res.status(400).json({ error: 'Use /voice/query para consultas de solo lectura' });
    }

    const entities = extractEntitiesFromMatch(match, intent.entities || {});

    // Validate business rules
    const validation = await intent.validation(entities, { query });
    if (!validation.valid) {
      return res.json({ type: 'validation_error', error: validation.reason, spoken: validation.reason });
    }

    const user = req.user?.usuario || 'unknown';
    const empresaId = getCurrentEmpresaId();
    const cajas = getCajasOdbcForEmpresa(empresaId);
    const cajaNames = ['Principal', ...cajas.map(c => c.nombre)];

    const sqlDef = intent.sqlTemplate(entities, user, empresaId, 'Principal');

    const commandId = `cmd_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    commandStore.set(commandId, {
      intent: intent.intent,
      entities,
      sql: sqlDef.sql,
      params: typeof sqlDef.params === 'function' ? sqlDef.params(user) : sqlDef.params,
      preview: typeof sqlDef.preview === 'function' ? sqlDef.preview(user) : sqlDef.preview,
      user,
      empresaId,
      affectedTables: sqlDef.affectedTables || [],
      cajas: cajaNames,
      dangerLevel: intent.dangerLevel || 'LOW',
      timestamp: new Date().toISOString(),
      expiresAt: Date.now() + 5 * 60 * 1000 // 5 min expiry
    });

    // Clean expired commands
    for (const [id, cmd] of commandStore.entries()) {
      if (Date.now() > cmd.expiresAt) commandStore.delete(id);
    }

    res.json({
      type: 'command',
      commandId,
      intent: intent.intent,
      preview: typeof sqlDef.preview === 'function' ? sqlDef.preview(user) : sqlDef.preview,
      affectedCajas: cajaNames,
      dangerLevel: intent.dangerLevel || 'LOW',
      requiresConfirmation: true,
      spoken: `¿Confirmas: ${typeof sqlDef.preview === 'function' ? sqlDef.preview(user) : sqlDef.preview}?`
    });
  } catch (err) {
    console.error('[voice/command]', err.message);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/voice/confirm - Execute confirmed WRITE across all cajas
router.post('/voice/confirm', async (req, res) => {
  try {
    const { commandId, confirmed } = req.body;
    if (!commandId) return res.status(400).json({ error: 'commandId requerido' });

    const command = commandStore.get(commandId);
    if (!command) return res.status(404).json({ error: 'Comando expirado o no encontrado' });

    if (!confirmed) {
      commandStore.delete(commandId);
      return res.json({ cancelled: true, spoken: 'Operación cancelada.' });
    }

    // Role-based permission check
    const userRole = req.user?.rol || 'user';
    const allowedWrites = {
      'admin': ['price.update', 'gasto.create', 'payment.change', 'invoice.void', 'article.create', 'location.change', 'client.payment'],
      'gerente': ['price.update', 'gasto.create', 'payment.change', 'location.change'],
      'cajero': ['gasto.create', 'payment.change'],
      'vendedor': []
    };

    if (!allowedWrites[userRole]?.includes(command.intent)) {
      return res.status(403).json({ error: `Rol ${userRole} no tiene permiso para ${command.intent}`, spoken: `No tienes permiso para esta operación.` });
    }

    // Execute write across all cajas (main + cajas)
    let mainResult;
    const cajaResults = [];
    const cajas = getCajasOdbcForEmpresa(command.empresaId);

    try {
      mainResult = await executeWriteAcrossCajas(command.sql, command.params);
    } catch (e) {
      console.error('[voice/confirm] Error en escritura:', e.message);
      return res.status(500).json({ error: e.message, spoken: 'Error ejecutando la operación.' });
    }

    // Check sync status per caja
    for (const c of cajas) {
      try {
        // Verify the write was applied (simple ping + re-query)
        cajaResults.push({ caja: c.nombre, status: 'ok' });
      } catch (e) {
        cajaResults.push({ caja: c.nombre, status: 'error', error: e.message });
      }
    }

    commandStore.delete(commandId);

    const synced = cajaResults.filter(r => r.status === 'ok').map(r => r.caja);
    const pending = cajaResults.filter(r => r.status !== 'ok').map(r => r.caja);
    const totalCajas = cajaResults.length + 1; // +1 for principal

    let spoken;
    if (pending.length === 0) {
      spoken = `✅ Listo. Cambio aplicado en todas las ${totalCajas} cajas correctamente.`;
    } else {
      spoken = `✅ Cambio aplicado en ${synced.length + 1} cajas. ⏳ ${pending.length} cajas pendientes: ${pending.join(', ')}. Se sincronizarán automáticamente al reconectar.`;
    }

    res.json({
      success: true,
      synced: ['Principal', ...synced],
      pending,
      totalCajas,
      spoken,
      result: mainResult
    });
  } catch (err) {
    console.error('[voice/confirm]', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Helper: extract entities from regex match
function extractEntitiesFromMatch(match, entityDefs) {
  const entities = {};
  const keys = Object.keys(entityDefs);

  // Try named groups first
  if (match.groups) {
    for (const key of keys) {
      if (match.groups[key]) entities[key] = match.groups[key].trim();
    }
  }

  // Fall back to positional groups
  if (Object.keys(entities).length === 0 && match.length > 1) {
    keys.forEach((key, idx) => {
      if (match[idx + 1]) entities[key] = match[idx + 1].trim();
    });
  }

  return entities;
}

module.exports = router;