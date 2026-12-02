const { exec } = require('child_process');
const path = require('path');

const ROOT_DIR = path.join(__dirname, '..');
const BRANCH = process.env.UPDATE_BRANCH || 'main';
const INTERVAL_MIN = Math.max(5, parseInt(process.env.AUTO_UPDATE_INTERVAL_MIN || '30', 10));

function runCmd(cmd) {
  return new Promise((resolve, reject) => {
    exec(cmd, { cwd: ROOT_DIR, windowsHide: true, timeout: 60000 }, (err, stdout, stderr) => {
      if (err) return reject(new Error((stderr || err.message || '').trim()));
      resolve((stdout || '').trim());
    });
  });
}

async function checkAndApplyUpdate() {
  try {
    await runCmd('git rev-parse --is-inside-work-tree');
    await runCmd('git remote get-url origin');
  } catch (_) {
    return { updated: false, reason: 'no-git-remote' };
  }

  try {
    await runCmd(`git fetch origin ${BRANCH}`);
    const localHash = await runCmd('git rev-parse HEAD');
    const remoteHash = await runCmd(`git rev-parse origin/${BRANCH}`);

    if (!remoteHash || localHash === remoteHash) {
      return { updated: false, version: localHash.slice(0, 7) };
    }

    console.log(`[AutoUpdater] Nueva versión detectada (${localHash.slice(0, 7)} -> ${remoteHash.slice(0, 7)}). Actualizando...`);
    const changedFiles = await runCmd(`git diff --name-only ${localHash} ${remoteHash}`);
    await runCmd(`git pull --ff-only origin ${BRANCH}`);

    if (changedFiles.split('\n').some((f) => f.trim() === 'package.json')) {
      console.log('[AutoUpdater] package.json cambió, ejecutando npm install --omit=dev...');
      await runCmd('npm install --omit=dev');
    }

    console.log('[AutoUpdater] Actualización aplicada. Reiniciando proceso...');
    setTimeout(() => process.exit(0), 1000);
    return { updated: true, from: localHash.slice(0, 7), to: remoteHash.slice(0, 7) };
  } catch (err) {
    console.warn('[AutoUpdater] Error verificando actualización:', err.message);
    return { updated: false, error: err.message };
  }
}

function startAutoUpdater() {
  if (process.env.AUTO_UPDATE === 'false') return;
  setTimeout(() => { checkAndApplyUpdate(); }, 30000);
  setInterval(() => { checkAndApplyUpdate(); }, INTERVAL_MIN * 60 * 1000);
}

module.exports = { startAutoUpdater, checkAndApplyUpdate };
