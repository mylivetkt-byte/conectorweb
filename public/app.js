const API_BASE = '/api';
let _activeApiRequests = 0;

function setGlobalLoading(show, text = 'Consultando base de datos...') {
  const bar = document.getElementById('globalLoadingBar');
  const txt = document.getElementById('globalLoadingText');
  if (!bar) return;
  if (txt && text) txt.textContent = text;
  bar.classList.toggle('hidden', !show);
}

// ==========================================
// UTILIDADES GENERALES Y API
// ==========================================
async function api(path, options = {}) {
  const silent = options.silent === true;
  if (!silent) {
    _activeApiRequests++;
    setGlobalLoading(true, options.loadingText || 'Consultando base de datos...');
  }
  try {
    const token = localStorage.getItem('token') || '';
    const empresaId = localStorage.getItem('empresaId') || '';
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (token) headers.Authorization = 'Bearer ' + token;
    if (empresaId) headers['X-Empresa-Id'] = empresaId;
    const res = await fetch(API_BASE + path, { ...options, headers });
    if (res.status === 401 && !path.startsWith('/login') && !path.startsWith('/config/')) {
      logout();
      throw new Error('Sesión expirada');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'HTTP ' + res.status);
    return data;
  } finally {
    if (!silent) {
      _activeApiRequests = Math.max(0, _activeApiRequests - 1);
      if (_activeApiRequests === 0) setGlobalLoading(false);
    }
  }
}

function showMsg(text, type = 'error') {
  const area = document.getElementById('msgArea');
  if (!area) return;
  const cls = type === 'ok' || type === 'success' ? 'ok' : 'error';
  area.innerHTML = `<div class="msg ${cls}">${escHtml(text)}</div>`;
  setTimeout(() => {
    if (area.innerHTML.includes(text)) area.innerHTML = '';
  }, 5000);
}

function escHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const fmtMoneda = (n) => {
  const val = Number(n);
  if (isNaN(val)) return '$ 0';
  return '$ ' + val.toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
};

const fmtNum = (n, dec = 2) => {
  const val = Number(n);
  if (isNaN(val)) return '0';
  return val.toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: dec });
};

function fmtFechaISO(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function hoyISO() {
  return fmtFechaISO(new Date());
}

// ==========================================
// AUTENTICACIÓN Y NAVEGACIÓN
// ==========================================
let vistaActual = 'inicio';
let historialVistas = [];

const MAPA_VISTAS = {
  inicio: 'inicioCard',
  dashboard: 'dashboardCard',
  utilidades: 'utilidadesCard',
  articulos: 'articulosCard',
  cambioPrecio: 'cambioPrecioCard',
  formaPago: 'formaPagoCard',
  ventasUbicacion: 'ventasUbicacionCard',
  ubicaciones: 'ubicacionesCard',
  reporteIva: 'reporteIvaCard',
  gastos: 'gastosCard',
  notasInventario: 'notasInventarioCard',
  cierre: 'cierreCard',
  tablas: 'appCard',
  config: 'configCard',
  colaPendientes: 'colaPendientesCard',
  cartera: 'carteraCard',
  facturas: 'facturasCard',
  comprasProveedor: 'comprasProveedorCard',
  auditoria: 'auditoriaCard',
  voice: 'voiceCard'
};

const MAPA_NAV = {
  inicio: 'navItemInicio',
  dashboard: 'navItemDashboard',
  utilidades: 'navItemUtilidades',
  articulos: 'navItemArticulos',
  cambioPrecio: 'navItemCambioPrecio',
  formaPago: 'navItemFormaPago',
  ventasUbicacion: 'navItemVentasUbicacion',
  ubicaciones: 'navItemUbicaciones',
  reporteIva: 'navItemReporteIva',
  gastos: 'navItemGastos',
  notasInventario: 'navItemNotasInventario',
  cierre: 'navItemCierre',
  tablas: 'navItemTablas',
  config: 'navItemConfig',
  colaPendientes: 'navItemColaPendientes',
  cartera: 'navItemCartera',
  facturas: 'navItemFacturas',
  comprasProveedor: 'navItemComprasProveedor',
  auditoria: 'navItemAuditoria',
  voice: 'navItemVoice'
};

function togglePasswordVisibility() {
  const pwd = document.getElementById('loginPassword');
  const icon = document.getElementById('eyeIcon');
  if (!pwd) return;
  if (pwd.type === 'password') {
    pwd.type = 'text';
    if (icon) icon.innerHTML = '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z"/><circle cx="12" cy="12" r="3"/>';
  } else {
    pwd.type = 'password';
    if (icon) icon.innerHTML = '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>';
  }
}

function toggleSidebar(forceState) {
  const sidebar = document.getElementById('appSidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  if (!sidebar) return;
  const isMobile = window.innerWidth <= 768;
  if (isMobile) {
    const open = forceState !== undefined ? forceState : !sidebar.classList.contains('mobile-open');
    sidebar.classList.toggle('mobile-open', open);
    if (backdrop) backdrop.classList.toggle('active', open);
  } else {
    const collapsed = forceState !== undefined ? !forceState : !sidebar.classList.contains('collapsed');
    sidebar.classList.toggle('collapsed', collapsed);
  }
}

function ocultarTodasLasVistas() {
  Object.values(MAPA_VISTAS).forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.add('hidden');
  });
}

function actualizarSidebarActivo(vista) {
  document.querySelectorAll('.nav-item').forEach((el) => el.classList.remove('active'));
  const navId = MAPA_NAV[vista];
  if (navId) {
    const el = document.getElementById(navId);
    if (el) el.classList.add('active');
  }
}

function cambiarVista(vista, addToHistory = true) {
  if (addToHistory && vistaActual && vistaActual !== vista) {
    historialVistas.push(vistaActual);
  }
  vistaActual = vista;
  ocultarTodasLasVistas();
  if (vista === 'config') {
    document.getElementById('loginCard')?.classList.add('hidden');
  }
  const cardId = MAPA_VISTAS[vista];
  if (cardId) {
    const el = document.getElementById(cardId);
    if (el) el.classList.remove('hidden');
  }
  actualizarSidebarActivo(vista);
  if (window.innerWidth <= 768) toggleSidebar(false);
}

function volverAtras() {
  if (historialVistas.length > 0) {
    const prev = historialVistas.pop();
    irAVista(prev, false);
  } else {
    mostrarInicio(false);
  }
}

function irAVista(vista, addToHistory = false) {
  switch (vista) {
    case 'inicio': mostrarInicio(addToHistory); break;
    case 'dashboard': mostrarDashboard(addToHistory); break;
    case 'utilidades': mostrarUtilidades(addToHistory); break;
    case 'articulos': mostrarArticulos(addToHistory); break;
    case 'cambioPrecio': mostrarCambioPrecio(addToHistory); break;
    case 'formaPago': mostrarFormaPago(addToHistory); break;
    case 'ventasUbicacion': mostrarVentasUbicacion(addToHistory); break;
    case 'ubicaciones': mostrarUbicaciones(addToHistory); break;
    case 'reporteIva': mostrarReporteIva(addToHistory); break;
    case 'gastos': mostrarGastos(addToHistory); break;
    case 'notasInventario': mostrarNotasInventario(addToHistory); break;
    case 'cierre': mostrarCierre(addToHistory); break;
    case 'tablas': mostrarTablas(addToHistory); break;
    case 'config': mostrarConfig(addToHistory); break;
    case 'colaPendientes': mostrarColaPendientes(addToHistory); break;
    case 'cartera': mostrarCartera(addToHistory); break;
    case 'facturas': mostrarFacturas(addToHistory); break;
    case 'comprasProveedor': mostrarComprasProveedor(addToHistory); break;
    case 'auditoria': mostrarAuditoria(addToHistory); break;
    case 'voice': mostrarVoice(addToHistory); break;
    default: mostrarInicio(addToHistory);
  }
}

function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('usuario');
  localStorage.removeItem('rol');
  localStorage.removeItem('empresaId');
  localStorage.removeItem('empresaNombre');
  ocultarTodasLasVistas();
  setAuthUI();
}

function setAuthUI() {
  const token = localStorage.getItem('token');
  const loginCard = document.getElementById('loginCard');
  const sidebar = document.getElementById('appSidebar');
  const topbar = document.getElementById('appTopbar');
  const mainWrapper = document.querySelector('.main-wrapper');
  const userNameEl = document.getElementById('topbarUsername');
  const empNameEl = document.getElementById('topbarEmpresaNombre');
  const chatRoot = document.getElementById('chatWidgetRoot');
  const chatDrawer = document.getElementById('chatDrawer');
  if (token) {
    if (loginCard) loginCard.classList.add('hidden');
    if (sidebar) sidebar.classList.remove('hidden');
    if (topbar) topbar.classList.remove('hidden');
    if (mainWrapper) mainWrapper.classList.remove('no-auth');
    if (chatRoot) chatRoot.classList.remove('hidden');
    if (userNameEl) userNameEl.textContent = localStorage.getItem('usuario') || 'Usuario';
    if (empNameEl) empNameEl.textContent = localStorage.getItem('empresaNombre') || 'Empresa';
  } else {
    ocultarTodasLasVistas();
    if (loginCard) loginCard.classList.remove('hidden');
    if (sidebar) sidebar.classList.add('hidden');
    if (topbar) topbar.classList.add('hidden');
    if (mainWrapper) mainWrapper.classList.add('no-auth');
    if (chatRoot) chatRoot.classList.add('hidden');
    if (chatDrawer) chatDrawer.classList.add('hidden');
  }
}

let empresasListaCache = [];

async function cargarListaEmpresasLogin() {
  const sel = document.getElementById('loginEmpresa');
  if (!sel) return;
  try {
    const res = await api('/config/empresas', { silent: true });
    empresasListaCache = res.empresas || [];
    if (empresasListaCache.length === 0) {
      sel.innerHTML = '<option value="default">Sede Principal (Default)</option>';
      return;
    }
    sel.innerHTML = empresasListaCache.map((e, idx) => 
      `<option value="${escHtml(e.id)}" ${idx === 0 ? 'selected' : ''}>${escHtml(e.nombre)}</option>`
    ).join('');
  } catch (err) {
    sel.innerHTML = '<option value="default">Sede Principal</option>';
  }
}

async function login() {
  const btn = document.getElementById('btnLoginSubmit');
  const btnText = document.getElementById('btnLoginText');
  const usuario = document.getElementById('loginUsuario').value.trim();
  const password = document.getElementById('loginPassword').value;
  const selEmpresa = document.getElementById('loginEmpresa');
  const empresaId = selEmpresa ? selEmpresa.value : 'default';
  const empresaNombre = selEmpresa && selEmpresa.selectedOptions[0] ? selEmpresa.selectedOptions[0].textContent : 'Sede Principal';

  if (!usuario || !password) {
    showMsg('Usuario y contraseña son requeridos', 'error');
    return;
  }
  btn.disabled = true;
  btnText.textContent = 'Autenticando...';
  try {
    const res = await api('/login', {
      method: 'POST',
      body: JSON.stringify({ usuario, password, empresaId })
    });
    localStorage.setItem('token', res.token);
    localStorage.setItem('usuario', usuario);
    localStorage.setItem('rol', res.rol || 'user');
    localStorage.setItem('empresaId', empresaId);
    localStorage.setItem('empresaNombre', empresaNombre);

    // Si la empresa tiene una URL/Túnel propio y es diferente al origen actual, redirigir
    if (res.redirectUrl && res.redirectUrl.trim()) {
      let target = res.redirectUrl.trim().replace(/\/+$/, '');
      const currentOrigin = window.location.origin.replace(/\/+$/, '');
      if (target !== currentOrigin && !target.includes(window.location.host)) {
        showMsg('Conectando a ' + empresaNombre + '...', 'ok');
        // Redirige pasando el token de autenticación para sesión inmediata
        const dest = `${target}/?auth_token=${encodeURIComponent(res.token)}&usr=${encodeURIComponent(usuario)}&emp=${encodeURIComponent(empresaId)}&emp_nom=${encodeURIComponent(empresaNombre)}`;
        window.location.href = dest;
        return;
      }
    }

    showMsg('Inicio de sesión exitoso', 'ok');
    aplicarDarkMode(localStorage.getItem('temaOscuro') === '1');
  setAuthUI();
    mostrarInicio(false);
  } catch (err) {
    showMsg(err.message || 'Error al iniciar sesión', 'error');
  } finally {
    btn.disabled = false;
    btnText.textContent = 'Ingresar al Sistema';
  }
}

function mostrarInicio(addToHistory = true) {
  if (!localStorage.getItem('token')) {
    aplicarDarkMode(localStorage.getItem('temaOscuro') === '1');
  setAuthUI();
    return;
  }
  cambiarVista('inicio', addToHistory);
}

// ==========================================
// CONFIGURACIÓN Y ESTADO DB
// ==========================================
async function verificarEstadoDbLogin() {
  try {
    const res = await api('/config/status');
    const statusEl = document.getElementById('loginDbStatusText');
    const dotEl = document.getElementById('loginDbStatusDot');
    if (statusEl) statusEl.textContent = res.connected ? 'HFSQL Conectado' : 'HFSQL Desconectado';
    if (dotEl) dotEl.className = 'status-dot ' + (res.connected ? 'online' : 'offline');
  } catch (err) {
    const statusEl = document.getElementById('loginDbStatusText');
    if (statusEl) statusEl.textContent = 'Error al verificar';
  }
}

let adminClaveSesion = '';
let _pendingConfigAddToHistory = true;

function mostrarConfig(addToHistory = true) {
  _pendingConfigAddToHistory = addToHistory;
  const modal = document.getElementById('modalClaveConfig');
  const inp = document.getElementById('cfgAdminPassInput');
  const errEl = document.getElementById('cfgAdminPassError');
  if (!modal || !inp) return;

  inp.value = '';
  inp.type = 'password';
  if (errEl) {
    errEl.textContent = '';
    errEl.classList.add('hidden');
  }
  modal.classList.remove('hidden');
  setTimeout(() => inp.focus(), 60);
}

function cerrarModalClaveConfig() {
  document.getElementById('modalClaveConfig')?.classList.add('hidden');
}

function toggleCfgPassVis() {
  const inp = document.getElementById('cfgAdminPassInput');
  if (!inp) return;
  inp.type = inp.type === 'password' ? 'text' : 'password';
  inp.focus();
}

async function confirmarClaveConfig() {
  const inp = document.getElementById('cfgAdminPassInput');
  const errEl = document.getElementById('cfgAdminPassError');
  const btn = document.getElementById('cfgAdminPassBtn');
  const clave = (inp ? inp.value : '').trim();

  if (!clave) {
    if (errEl) {
      errEl.textContent = 'Ingrese la contraseña de administrador.';
      errEl.classList.remove('hidden');
    }
    inp?.focus();
    return;
  }

  if (errEl) errEl.classList.add('hidden');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Verificando...';
  }

  try {
    await api('/config/verificar-clave', {
      method: 'POST',
      body: JSON.stringify({ password: clave }),
      silent: true
    });
    adminClaveSesion = clave;
    cerrarModalClaveConfig();
    await _abrirVistaConfig(_pendingConfigAddToHistory);
  } catch (err) {
    const msg = err.message || 'Contraseña incorrecta';
    if (errEl) {
      errEl.textContent = msg;
      errEl.classList.remove('hidden');
    }
    showMsg('Acceso denegado: ' + msg);
    inp?.select();
    inp?.focus();
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Ingresar';
    }
  }
}

async function _abrirVistaConfig(addToHistory = true) {
  cambiarVista('config', addToHistory);
  try {
    const cfg = await api('/config');
    const odbc = document.getElementById('configOdbc');
    const jwt = document.getElementById('configJwtExpires');
    const port = document.getElementById('configPort');
    if (odbc) odbc.value = cfg.ODBC_CONNECTION_STRING || '';
    if (jwt) jwt.value = cfg.JWT_EXPIRES || '8h';
    if (port) port.value = cfg.PORT || '3000';
    await cargarEmpresasConfig();
  } catch (err) {
    showMsg('No se pudo cargar la configuración: ' + err.message);
  }
}

function _renderCajaInputRow(nombre = '', odbc = '') {
  return `
    <div class="caja-row" style="display:flex;gap:6px;align-items:center;margin-bottom:6px">
      <input type="text" class="cfg-caja-nom" value="${escHtml(nombre)}" placeholder="Ej: CAJA 1" style="width:110px;padding:5px 7px;border:1px solid #cbd5e1;border-radius:5px;font-size:11px;font-weight:700;color:#1e293b" />
      <input type="text" class="cfg-caja-odbc" value="${escHtml(odbc)}" placeholder="DRIVER={HFSQL};Server Name=192.168.1.10;Server Port=4900;Database=BD1;UID=admin;PWD=1234" style="flex:1;padding:5px 7px;border:1px solid #cbd5e1;border-radius:5px;font-size:11px;font-family:monospace;color:#374151" />
      <button type="button" class="btn btn-sm" style="font-size:10px;padding:4px 8px;background:#f3e8ff;color:#6b21a8;border:1px solid #d8b4fe;border-radius:4px;cursor:pointer;font-weight:600;white-space:nowrap" onclick="probarUnaCaja(this)">⚡ Probar</button>
      <button type="button" class="btn btn-danger btn-sm" style="padding:3px 8px;font-size:10px" onclick="this.closest('.caja-row').remove()" title="Eliminar caja">✕</button>
    </div>
  `;
}

function _renderEmpresaCardInner(e = {}) {
  const cajas = Array.isArray(e.cajasOdbc) ? e.cajasOdbc : [];
  const cajasRowsHtml = cajas.map(c => _renderCajaInputRow(c.nombre, c.odbc)).join('');

  return `
    <td colspan="5" style="padding:10px 8px;border-bottom:2px solid #cbd5e1">
      <div class="emp-card-grid-top">
        <div>
          <label style="font-size:10px;color:#64748b;font-weight:600;display:block;margin-bottom:2px">ID SEDE</label>
          <input type="text" class="cfg-emp-id" value="${escHtml(e.id || '')}" style="width:100%;padding:5px 7px;border:1px solid #d1d5db;border-radius:5px;font-size:12px;font-weight:700;color:#1e293b" />
        </div>
        <div>
          <label style="font-size:10px;color:#64748b;font-weight:600;display:block;margin-bottom:2px">NOMBRE COMERCIAL</label>
          <input type="text" class="cfg-emp-nom" value="${escHtml(e.nombre || '')}" style="width:100%;padding:5px 7px;border:1px solid #d1d5db;border-radius:5px;font-size:13px" />
        </div>
        <div>
          <label style="font-size:10px;color:#2563eb;font-weight:600;display:block;margin-bottom:2px">🌐 URL REMOTA / TÚNEL (opcional)</label>
          <input type="text" class="cfg-emp-url" value="${escHtml(e.url || '')}" style="width:100%;padding:5px 7px;border:1px solid #93c5fd;border-radius:5px;font-size:12px;color:#1d4ed8" placeholder="${escHtml(e.urlPlaceholder || 'https://norte.midominio.com')}" />
        </div>
        <div style="padding-top:18px">
          <button type="button" class="btn btn-danger btn-sm" onclick="this.closest('tr').remove()" title="Eliminar empresa">✕</button>
        </div>
      </div>
      <div class="emp-card-grid-bot">
        <div>
          <label style="font-size:10px;color:#64748b;font-weight:600;display:block;margin-bottom:2px">BASE DE DATOS PRINCIPAL</label>
          <input type="text" class="cfg-emp-db" value="${escHtml(e.database || '')}" style="width:100%;padding:5px 7px;border:1px solid #d1d5db;border-radius:5px;font-size:12px" placeholder="${escHtml(e.dbPlaceholder || 'Ej: ELECTRONICA')}" />
        </div>
        <div>
          <label style="font-size:10px;color:#64748b;font-weight:600;display:block;margin-bottom:2px">CADENA ODBC PROPIA (dejar vacío para usar la del .env)</label>
          <input type="text" class="cfg-emp-odbc" value="${escHtml(e.odbc || '')}" style="width:100%;padding:5px 7px;border:1px solid #d1d5db;border-radius:5px;font-size:11px;font-family:monospace;color:#374151" placeholder="DRIVER={HFSQL};Server Name=...;Server Port=4900;Database=...;UID=admin;PWD=..." />
        </div>
      </div>

      <!-- Sección de Cajas con BD Separada -->
      <div style="margin-top:10px;background:#f8fafc;padding:10px;border:1px solid #e2e8f0;border-radius:6px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <label style="font-size:11px;color:#6b21a8;font-weight:700;margin:0">🖥️ CAJAS CON BD SEPARADA (Cada caja con su casilla de conexión)</label>
          <div style="display:flex;gap:6px">
            <button type="button" class="btn btn-sm" style="font-size:10px;padding:3px 10px;background:#f3e8ff;color:#6b21a8;border:1px solid #c084fc;border-radius:4px;cursor:pointer;font-weight:600" onclick="agregarFilaCaja(this)">➕ Agregar Caja</button>
            <button type="button" class="btn btn-sm" style="font-size:10px;padding:3px 10px;background:#7c3aed;color:#fff;border:none;border-radius:4px;cursor:pointer;font-weight:600" onclick="probarConexionCajas(this)">⚡ Probar Todas las Cajas</button>
          </div>
        </div>

        <div class="cfg-cajas-list">
          ${cajasRowsHtml}
        </div>

        <div class="cfg-emp-cajas-res" style="margin-top:4px;font-size:11px"></div>
      </div>
    </td>`;
}

async function cargarEmpresasConfig() {
  const tb = document.getElementById('configEmpresasBody');
  const selEmpCfg = document.getElementById('configEmpresaSelector');
  try {
    const res = await api('/config/empresas', { silent: true });
    const list = res.empresas || [];
    
    // Actualizar el selector de empresa en el formulario de arriba
    if (selEmpCfg) {
      const valAnt = selEmpCfg.value;
      selEmpCfg.innerHTML = '<option value="global">Global (.env predeterminado)</option>' +
        list.map(e => `<option value="${escHtml(e.id)}">${escHtml(e.nombre)}</option>`).join('');
      if (valAnt && [...selEmpCfg.options].some(o => o.value === valAnt)) {
        selEmpCfg.value = valAnt;
      }
    }

    if (!tb) return;
    tb.innerHTML = list.map((e, i) => `
      <tr class="emp-card-row" style="background:${i%2===0?'#f8fafc':'#fff'}">
        ${_renderEmpresaCardInner(e)}
      </tr>
    `).join('');
  } catch (_) {}
}

function agregarFilaEmpresaConfig() {
  const tb = document.getElementById('configEmpresasBody');
  if (!tb) return;
  const tr = document.createElement('tr');
  tr.className = 'emp-card-row';
  const idx = tb.querySelectorAll('.emp-card-row').length + 1;
  const newId = 'sede' + idx;
  tr.style.background = idx%2===0 ? '#f8fafc' : '#fff';
  tr.innerHTML = _renderEmpresaCardInner({
    id: newId,
    nombre: 'Nueva Sede',
    urlPlaceholder: 'https://sede.midominio.com',
    dbPlaceholder: 'Ej: BD_NUEVA'
  });
  tb.appendChild(tr);
}

function agregarFilaCaja(btn) {
  const card = btn.closest('td') || btn.closest('.emp-card-row');
  if (!card) return;
  const list = card.querySelector('.cfg-cajas-list');
  if (!list) return;
  const count = list.querySelectorAll('.caja-row').length + 1;
  const div = document.createElement('div');
  div.innerHTML = _renderCajaInputRow(`CAJA ${count}`, '');
  list.appendChild(div.firstElementChild);
}

async function probarUnaCaja(btn) {
  const row = btn.closest('.caja-row');
  const nom = row.querySelector('.cfg-caja-nom')?.value.trim() || 'Caja';
  const odbc = row.querySelector('.cfg-caja-odbc')?.value.trim();

  if (!odbc) {
    showMsg('Ingrese la cadena ODBC de la caja antes de probar', 'error');
    return;
  }

  btn.disabled = true;
  const orig = btn.textContent;
  btn.textContent = 'Probando...';

  try {
    const res = await api('/config/probar-cajas', {
      method: 'POST',
      body: JSON.stringify({ cajas: [{ nombre: nom, odbc }] })
    });

    const result = (res.resultados && res.resultados[0]) || {};
    if (result.ok) {
      showMsg(`✅ ${nom}: Conexión a HFSQL exitosa`, 'ok');
    } else {
      showMsg(`❌ ${nom}: ${result.error || 'Falló la conexión'}`, 'error');
    }
  } catch (err) {
    showMsg(`Error probando ${nom}: ${err.message}`, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = orig;
  }
}

async function probarConexionCajas(btn) {
  const card = btn.closest('td') || btn.closest('.emp-card-row');
  if (!card) return;
  const list = card.querySelector('.cfg-cajas-list');
  const resDiv = card.querySelector('.cfg-emp-cajas-res');
  if (!list || !resDiv) return;

  const rows = list.querySelectorAll('.caja-row');
  const cajas = [];
  rows.forEach(r => {
    const nombre = r.querySelector('.cfg-caja-nom')?.value.trim();
    const odbc = r.querySelector('.cfg-caja-odbc')?.value.trim();
    if (nombre && odbc) cajas.push({ nombre, odbc });
  });

  if (cajas.length === 0) {
    resDiv.innerHTML = '<span style="color:#d97706;font-weight:600">⚠️ Agregue al menos una caja con su Nombre y Cadena ODBC</span>';
    return;
  }

  btn.disabled = true;
  const txtOrig = btn.textContent;
  btn.textContent = 'Probando...';
  resDiv.innerHTML = '<span style="color:#64748b">⏳ Conectando y probando cada caja...</span>';

  try {
    const res = await api('/config/probar-cajas', {
      method: 'POST',
      body: JSON.stringify({ cajas })
    });

    if (res.ok && Array.isArray(res.resultados)) {
      const htmls = res.resultados.map(r => {
        if (r.ok) {
          return `<div style="color:#059669;font-weight:600;margin-top:3px;padding:3px 6px;background:#ecfdf5;border-radius:4px;border:1px solid #a7f3d0">✅ <strong>${escHtml(r.nombre)}</strong>: ${escHtml(r.mensaje || 'Conexión exitosa')}</div>`;
        } else {
          return `<div style="color:#dc2626;font-weight:600;margin-top:3px;padding:3px 6px;background:#fef2f2;border-radius:4px;border:1px solid #fecaca">❌ <strong>${escHtml(r.nombre)}</strong>: Error (${escHtml(r.error)})</div>`;
        }
      });
      resDiv.innerHTML = htmls.join('');
    } else {
      resDiv.innerHTML = `<span style="color:#dc2626">Error: ${escHtml(res.error || 'No se pudo validar')}</span>`;
    }
  } catch (err) {
    resDiv.innerHTML = `<span style="color:#dc2626">Error al probar cajas: ${escHtml(err.message)}</span>`;
  } finally {
    btn.disabled = false;
    btn.textContent = txtOrig;
  }
}

async function guardarEmpresasConfig() {
  const tb = document.getElementById('configEmpresasBody');
  const msgEl = document.getElementById('configEmpresasMsg');
  if (!tb) return;
  const filas = tb.querySelectorAll('tr');
  const empresas = [];
  filas.forEach((tr) => {
    const id = tr.querySelector('.cfg-emp-id')?.value.trim();
    const nombre = tr.querySelector('.cfg-emp-nom')?.value.trim();
    const db = tr.querySelector('.cfg-emp-db')?.value.trim();
    const odbcVal = tr.querySelector('.cfg-emp-odbc')?.value.trim();
    const urlVal = tr.querySelector('.cfg-emp-url')?.value.trim();

    const cajaRows = tr.querySelectorAll('.caja-row');
    const cajasOdbc = [];
    cajaRows.forEach(cRow => {
      const nomCaja = cRow.querySelector('.cfg-caja-nom')?.value.trim();
      const odbcCaja = cRow.querySelector('.cfg-caja-odbc')?.value.trim();
      if (nomCaja && odbcCaja) {
        cajasOdbc.push({ nombre: nomCaja, odbc: odbcCaja });
      }
    });

    if (id && nombre) {
      const obj = { id, nombre, database: db, odbc: odbcVal, url: urlVal, activo: true };
      if (cajasOdbc.length > 0) obj.cajasOdbc = cajasOdbc;
      empresas.push(obj);
    }
  });

  try {
    await api('/config/empresas', {
      method: 'POST',
      body: JSON.stringify({ password: adminClaveSesion, empresas })
    });
    if (msgEl) msgEl.innerHTML = '<span style="color:#059669;font-weight:700">✓ Guardado</span>';
    showMsg('Lista de empresas guardada correctamente', 'ok');
    cargarListaEmpresasLogin();
  } catch (err) {
    if (msgEl) msgEl.innerHTML = `<span style="color:#dc2626">${escHtml(err.message)}</span>`;
    showMsg('Error guardando empresas: ' + err.message);
  }
}

async function alCambiarEmpresaEnConfig() {
  const sel = document.getElementById('configEmpresaSelector');
  const empId = sel ? sel.value : 'global';
  try {
    const q = empId !== 'global' ? `?empresaId=${encodeURIComponent(empId)}` : '';
    const cfg = await api('/config' + q);
    const odbc = document.getElementById('configOdbc');
    if (odbc) odbc.value = cfg.ODBC_CONNECTION_STRING || '';
  } catch (err) {
    showMsg('Error cargando ODBC de empresa: ' + err.message);
  }
}

async function guardarConfig() {
  const msgEl = document.getElementById('configMsg');
  const sel = document.getElementById('configEmpresaSelector');
  const empresaId = sel ? sel.value : 'global';
  try {
    const body = {
      empresaId: empresaId !== 'global' ? empresaId : undefined,
      ODBC_CONNECTION_STRING: document.getElementById('configOdbc').value.trim(),
      JWT_EXPIRES: document.getElementById('configJwtExpires').value.trim(),
      PORT: document.getElementById('configPort').value.trim()
    };
    const res = await api('/config', { method: 'POST', body: JSON.stringify(body) });
    if (msgEl) msgEl.innerHTML = `<div class="msg ok">${escHtml(res.message || 'Configuración guardada')}</div>`;
    showMsg('Configuración guardada correctamente', 'ok');
    verificarEstadoDbLogin();
    await cargarEmpresasConfig();
  } catch (err) {
    if (msgEl) msgEl.innerHTML = `<div class="msg error">${escHtml(err.message)}</div>`;
    showMsg('Error guardando configuración: ' + err.message);
  }
}

async function reintentarConexion() {
  const msgEl = document.getElementById('configMsg');
  try {
    const res = await api('/config/status');
    if (res.connected) {
      if (msgEl) msgEl.innerHTML = '<div class="msg ok">Conexión HFSQL activa</div>';
      showMsg('Conexión HFSQL OK', 'ok');
    } else {
      if (msgEl) msgEl.innerHTML = `<div class="msg error">Desconectado: ${escHtml(res.error || '')}</div>`;
    }
    verificarEstadoDbLogin();
  } catch (err) {
    showMsg('Error probando conexión: ' + err.message);
  }
}

// ==========================================
// 1. DASHBOARD GERENCIAL EN VIVO
// ==========================================
function mostrarDashboard(addToHistory = true) {
  cambiarVista('dashboard', addToHistory);
  cargarDashboard();
}

function setDashFecha(tipo) {
  const inp = document.getElementById('dashFecha');
  if (!inp) return;
  const d = new Date();
  if (tipo === 'ayer') d.setDate(d.getDate() - 1);
  inp.value = fmtFechaISO(d);
  cargarDashboard();
}

async function cargarDashboard() {
  const fechaInp = document.getElementById('dashFecha');
  const fecha = fechaInp ? fechaInp.value : '';
  const subEl = document.getElementById('dashSubtitulo');
  if (subEl) subEl.textContent = '⏳ Cargando resumen del día...';
  try {
    const q = fecha ? `?fecha=${encodeURIComponent(fecha)}` : '';
    const data = await api('/dashboard/resumen' + q, { loadingText: 'Cargando Dashboard...' });
    if (fechaInp && !fechaInp.value && data.fecha) fechaInp.value = data.fecha;

    const r = data.resumen || {};
    if (subEl) {
      subEl.textContent = (r.totalFacturas || 0) === 0
        ? `ℹ️ No se encontraron ventas registradas para el ${data.fecha}.`
        : `Mostrando datos del ${data.fecha} (comparado vs ${data.fechaAyer})`;
    }
    document.getElementById('dashKpiVentas').textContent = fmtMoneda(r.totalVentas);
    const pct = Number(r.porcentajeAyer || 0);
    const signo = pct > 0 ? '▲ +' : (pct < 0 ? '▼ ' : '');
    document.getElementById('dashKpiComparativa').textContent = `${signo}${pct}% vs ayer (${fmtMoneda(r.diferenciaAyer)})`;
    document.getElementById('dashKpiFacturas').textContent = r.totalFacturas || 0;
    document.getElementById('dashKpiItems').textContent = `${fmtNum(r.totalItemsVendidos, 1)} unidades vendidas`;
    document.getElementById('dashKpiTicket').textContent = fmtMoneda(r.ticketPromedio);
    document.getElementById('dashKpiClientes').textContent = r.totalClientes || 0;
    document.getElementById('dashKpiAyer').textContent = `Ayer: ${fmtMoneda(r.totalVentasAyer)}`;

    // Medios de pago
    const mpDiv = document.getElementById('dashMediosPago');
    if (mpDiv) {
      const medios = data.mediosPago || [];
      if (medios.length === 0) {
        mpDiv.innerHTML = '<div style="color:#64748b;font-size:13px">Sin ventas registradas en esta fecha.</div>';
      } else {
        mpDiv.innerHTML = medios.map((m) => `
          <div>
            <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px">
              <strong>${escHtml(m.medio)} (${m.facturas})</strong>
              <span>${fmtMoneda(m.total)} (${m.porcentaje}%)</span>
            </div>
            <div style="background:#e2e8f0;height:8px;border-radius:999px;overflow:hidden">
              <div style="background:#0f62fe;height:100%;width:${Math.min(100, m.porcentaje)}%"></div>
            </div>
          </div>
        `).join('');
      }
    }

    // Ventas por hora
    const vhDiv = document.getElementById('dashVentasHora');
    if (vhDiv) {
      const horas = data.ventasPorHora || [];
      const maxH = Math.max(1, ...horas.map((h) => h.total));
      vhDiv.innerHTML = horas.map((h) => {
        const w = Math.round((h.total / maxH) * 100);
        return `
          <div style="display:grid;grid-template-columns:52px 1fr 110px;align-items:center;gap:8px;font-size:12px">
            <span style="color:#475569;font-weight:600">${escHtml(h.hora)}</span>
            <div style="background:#f1f5f9;height:12px;border-radius:4px;overflow:hidden">
              <div style="background:#10b981;height:100%;width:${w}%"></div>
            </div>
            <span style="text-align:right;font-weight:600">${fmtMoneda(h.total)}</span>
          </div>
        `;
      }).join('');
    }

    // Top 10 productos
    const tb = document.getElementById('dashTopProductosBody');
    if (tb) {
      const prods = data.topProductos || [];
      if (prods.length === 0) {
        tb.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:16px;color:#64748b">No hay productos vendidos en esta fecha.</td></tr>';
      } else {
        tb.innerHTML = prods.map((p) => `
          <tr style="border-bottom:1px solid #e2e8f0">
            <td style="padding:8px 10px;text-align:center;font-weight:700">${p.puesto}</td>
            <td style="padding:8px 10px">${escHtml(p.descripcion)}</td>
            <td style="padding:8px 10px;color:#64748b">${escHtml(p.ubicacion)}</td>
            <td style="padding:8px 10px;text-align:right">${fmtNum(p.cantidad)}</td>
            <td style="padding:8px 10px;text-align:right;font-weight:700">${fmtMoneda(p.totalVenta)}</td>
            <td style="padding:8px 10px;text-align:right">${p.porcentaje}%</td>
          </tr>
        `).join('');
      }
    }
  } catch (err) {
    showMsg('Error cargando Dashboard: ' + err.message);
  }
}

// ==========================================
// 3. REPORTE DE UTILIDADES Y RENTABILIDAD
// ==========================================
let utDataCache = null;
let utTabActual = 'top';

function mostrarUtilidades(addToHistory = true) {
  cambiarVista('utilidades', addToHistory);
  cargarUtilidades();
}

function setUtRango(tipo) {
  const desdeEl = document.getElementById('utDesde');
  const hastaEl = document.getElementById('utHasta');
  const hoy = new Date();
  const hasta = fmtFechaISO(hoy);
  let desde = hasta;
  if (tipo === 'semana') {
    const d = new Date(hoy);
    d.setDate(d.getDate() - 6);
    desde = fmtFechaISO(d);
  } else if (tipo === 'mes') {
    desde = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-01`;
  }
  if (desdeEl) desdeEl.value = desde;
  if (hastaEl) hastaEl.value = hasta;
  cargarUtilidades();
}

async function cargarUtilidades() {
  const desdeEl = document.getElementById('utDesde');
  const hastaEl = document.getElementById('utHasta');
  const body = document.getElementById('utTableBody');
  if (body) body.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:18px;color:#64748b">⏳ Calculando utilidades y rentabilidad...</td></tr>';
  const params = new URLSearchParams();
  if (desdeEl && desdeEl.value) params.set('desde', desdeEl.value);
  if (hastaEl && hastaEl.value) params.set('hasta', hastaEl.value);
  try {
    const data = await api('/utilidades/resumen?' + params.toString(), { loadingText: 'Calculando Utilidades...' });
    utDataCache = data;
    if (desdeEl && !desdeEl.value && data.desde) desdeEl.value = data.desde;
    if (hastaEl && !hastaEl.value && data.hasta) hastaEl.value = data.hasta;

    const k = data.kpis || {};
    document.getElementById('utKpiVentas').textContent = fmtMoneda(k.totalVentas);
    document.getElementById('utKpiCostos').textContent = fmtMoneda(k.totalCostos);
    document.getElementById('utKpiUtilidad').textContent = fmtMoneda(k.utilidadNeta);
    document.getElementById('utKpiMargen').textContent = `${k.margenGlobalPct || 0}% (ROI ${k.roiGlobalPct || 0}%)`;

    renderTablaUtilidades();
  } catch (err) {
    showMsg('Error cargando utilidades: ' + err.message);
  }
}

function cambiarTabUtilidades(tab) {
  utTabActual = tab;
  const map = { top: 'utTabBtnTop', bajo: 'utTabBtnBajo', diario: 'utTabBtnDiario' };
  Object.entries(map).forEach(([k, id]) => {
    const btn = document.getElementById(id);
    if (btn) btn.className = k === tab ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm';
  });
  renderTablaUtilidades();
}

function renderTablaUtilidades() {
  const head = document.getElementById('utTableHead');
  const body = document.getElementById('utTableBody');
  if (!head || !body || !utDataCache) return;

  if (utTabActual === 'diario') {
    head.innerHTML = `<tr>
      <th style="padding:8px 10px;text-align:left">Fecha</th>
      <th style="padding:8px 10px;text-align:right">Unidades</th>
      <th style="padding:8px 10px;text-align:right">Total Venta</th>
      <th style="padding:8px 10px;text-align:right">Total Costo</th>
      <th style="padding:8px 10px;text-align:right">Utilidad</th>
      <th style="padding:8px 10px;text-align:right">Margen %</th>
    </tr>`;
    const rows = utDataCache.resumenDiario || [];
    body.innerHTML = rows.length ? rows.map((d) => `
      <tr style="border-bottom:1px solid #e2e8f0">
        <td style="padding:8px 10px;font-weight:600">${escHtml(d.fecha)}</td>
        <td style="padding:8px 10px;text-align:right">${fmtNum(d.items)}</td>
        <td style="padding:8px 10px;text-align:right">${fmtMoneda(d.totalVenta)}</td>
        <td style="padding:8px 10px;text-align:right;color:#dc2626">${fmtMoneda(d.totalCosto)}</td>
        <td style="padding:8px 10px;text-align:right;font-weight:700;color:#059669">${fmtMoneda(d.utilidad)}</td>
        <td style="padding:8px 10px;text-align:right">${d.margenPct}%</td>
      </tr>
    `).join('') : '<tr><td colspan="6" style="text-align:center;padding:16px">Sin datos para el rango seleccionado.</td></tr>';
    return;
  }

  const list = utTabActual === 'bajo' ? (utDataCache.bajoMargen || []) : (utDataCache.topRentables || []);
  head.innerHTML = `<tr>
    <th style="padding:8px 10px;text-align:left">Producto</th>
    <th style="padding:8px 10px;text-align:left">Código</th>
    <th style="padding:8px 10px;text-align:right">Unid.</th>
    <th style="padding:8px 10px;text-align:right">Venta Total</th>
    <th style="padding:8px 10px;text-align:right">Costo Total</th>
    <th style="padding:8px 10px;text-align:right">Utilidad</th>
    <th style="padding:8px 10px;text-align:right">Margen %</th>
  </tr>`;
  body.innerHTML = list.length ? list.map((p) => {
    const colorMargen = p.margenPct < 10 ? '#dc2626' : '#059669';
    return `
      <tr style="border-bottom:1px solid #e2e8f0">
        <td style="padding:8px 10px;font-weight:600">${escHtml(p.descripcion)}</td>
        <td style="padding:8px 10px;color:#64748b">${escHtml(p.codigo)}</td>
        <td style="padding:8px 10px;text-align:right">${fmtNum(p.unidades)}</td>
        <td style="padding:8px 10px;text-align:right">${fmtMoneda(p.totalVenta)}</td>
        <td style="padding:8px 10px;text-align:right">${fmtMoneda(p.totalCosto)}</td>
        <td style="padding:8px 10px;text-align:right;font-weight:700;color:${p.utilidad < 0 ? '#dc2626' : '#059669'}">${fmtMoneda(p.utilidad)}</td>
        <td style="padding:8px 10px;text-align:right;font-weight:700;color:${colorMargen}">${p.margenPct}%</td>
      </tr>
    `;
  }).join('') : '<tr><td colspan="7" style="text-align:center;padding:16px">Sin productos en esta categoría.</td></tr>';
}

// ==========================================
// ARTÍCULOS Y ARCHIVO DE PRODUCTOS
// ==========================================
let articulosCache = [];
let articulosAuxCargados = false;
let guardandoArticulo = false;
let artEditandoId = null;

async function mostrarArticulos(addToHistory = true) {
  cambiarVista('articulos', addToHistory);
  if (!articulosAuxCargados) await cargarAuxiliaresArticulos();
  await cargarArticulos();
}

async function cargarAuxiliaresArticulos() {
  try {
    const res = await api('/articulos/aux');
    const modalProv = document.getElementById('artPROVEEDOR');
    refrescarCombosUbicacion(res.ubicaciones || []);
    if (modalProv) {
      const prevP = modalProv.value;
      modalProv.innerHTML = '<option value="">-- Seleccione --</option>' +
        (res.proveedores || []).map((p) => `<option value="${escHtml(p)}">${escHtml(p)}</option>`).join('');
      if (prevP) modalProv.value = prevP;
    }
    const cajaWrap = document.getElementById('artFiltroCajaWrap');
    const cajaSel = document.getElementById('artFiltroCaja');
    const cajas = res.cajas || [];
    if (cajaWrap && cajaSel) {
      if (cajas.length > 0) {
        const prevC = cajaSel.value;
        cajaSel.innerHTML = '<option value="">BD Principal</option>' +
          cajas.map((c) => `<option value="${escHtml(c)}">${escHtml(c)}</option>`).join('');
        if (prevC) cajaSel.value = prevC;
        cajaWrap.classList.remove('hidden');
      } else {
        cajaWrap.classList.add('hidden');
      }
    }
    articulosAuxCargados = true;
  } catch (err) {
    console.warn('Error cargando auxiliares artículos:', err.message);
  }
}

function refrescarCombosUbicacion(ubicaciones = []) {
  const filtroUb = document.getElementById('artFiltroUbica');
  const modalUb = document.getElementById('artUBICA');
  const niUb = document.getElementById('niArtUbicacion');
  const vuUb = document.getElementById('vuComboUbicacion');

  if (filtroUb) {
    const prev = filtroUb.value;
    filtroUb.innerHTML = '<option value="">Todas las ubicaciones</option>' +
      ubicaciones.map((u) => `<option value="${escHtml(u)}">${escHtml(u)}</option>`).join('');
    if (prev) filtroUb.value = prev;
  }
  if (modalUb) {
    const prev = modalUb.value;
    modalUb.innerHTML = '<option value="">-- Sin ubicación --</option>' +
      ubicaciones.map((u) => `<option value="${escHtml(u)}">${escHtml(u)}</option>`).join('');
    if (prev) modalUb.value = prev;
  }
  if (niUb) {
    const prev = niUb.value;
    niUb.innerHTML = '<option value="">-- Sin ubicación --</option>' +
      ubicaciones.map((u) => `<option value="${escHtml(u)}">${escHtml(u)}</option>`).join('');
    if (prev) niUb.value = prev;
  }
  if (vuUb) {
    const prev = vuUb.value;
    vuUb.innerHTML = '<option value="">-- Todas las Ubicaciones --</option>' +
      ubicaciones.map((u) => `<option value="${escHtml(u)}">${escHtml(u)}</option>`).join('');
    if (prev) vuUb.value = prev;
  }
}

async function cargarArticulos() {
  const q = (document.getElementById('artSearch')?.value || '').trim();
  const caja = (document.getElementById('artFiltroCaja')?.value || '').trim();
  try {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (caja) p.set('caja', caja);
    const qs = p.toString();
    const url = qs ? `/articulos?${qs}` : '/articulos';
    const res = await api(url);
    articulosCache = res.articulos || [];
    filtrarArticulosLocal();
  } catch (err) {
    showMsg('Error cargando artículos: ' + err.message);
  }
}

function filtrarArticulosLocal() {
  const term = (document.getElementById('artSearch')?.value || '').trim().toLowerCase();
  const ub = (document.getElementById('artFiltroUbica')?.value || '').trim().toUpperCase();
  const tipo = (document.getElementById('artFiltroTipo')?.value || '').trim();

  const filtrados = articulosCache.filter((a) => {
    if (term) {
      const hit = [a.NOMBRE, a.CODIGOA, a.BARRAS, a.CODDIBAL].some((v) => String(v || '').toLowerCase().includes(term));
      if (!hit) return false;
    }
    if (ub && String(a.UBICA || '').trim().toUpperCase() !== ub) return false;
    if (tipo === 'promo' && !Number(a.PROMOCION)) return false;
    if (tipo === 'pesado' && !Number(a.PESADO)) return false;
    if (tipo === 'bajo' && Number(a.EXISTENCIA || 0) > 5) return false;
    return true;
  });

  const badge = document.getElementById('artTotalBadge');
  if (badge) badge.textContent = `${filtrados.length} artículos`;

  const tbody = document.getElementById('articulosTableBody');
  if (!tbody) return;
  const mostrar = filtrados.slice(0, 300);
  tbody.innerHTML = mostrar.length ? mostrar.map((a) => `
    <tr>
      <td>${escHtml(a.CODIGOA)}</td>
      <td>${escHtml(a.BARRAS || '')}</td>
      <td><strong>${escHtml(a.NOMBRE)}</strong></td>
      <td>${escHtml(a.UBICA || '')}</td>
      <td style="text-align:right">${fmtMoneda(a.COMPRA)}</td>
      <td style="text-align:right;font-weight:700;color:#0f62fe">${fmtMoneda(a.VENTA1)}</td>
      <td style="text-align:right">${fmtNum(a.EXISTENCIA)}</td>
      <td style="text-align:center;white-space:nowrap">
        <button type="button" class="btn btn-secondary btn-sm" onclick='abrirModalCambioPrecioRapidoDirecto(${JSON.stringify(a)})' title="Cambio rápido de precio">💲</button>
        <button type="button" class="btn btn-primary btn-sm" onclick='abrirModalEditarArticulo(${JSON.stringify(a)})' title="Editar">✏️</button>
        <button type="button" class="btn btn-danger btn-sm" onclick="eliminarArticulo('${escHtml(a.ACODIGO || a.CODIGOA)}','${escHtml(a.NOMBRE)}')" title="Eliminar">🗑️</button>
      </td>
    </tr>
  `).join('') : '<tr><td colspan="8" style="text-align:center;padding:16px">No se encontraron artículos.</td></tr>';
}

async function abrirModalNuevoArticulo() {
  if (!articulosAuxCargados) await cargarAuxiliaresArticulos();
  artEditandoId = null;
  document.getElementById('modalArticuloTitulo').textContent = 'Nuevo Artículo';
  document.getElementById('formArticulo').reset();
  document.getElementById('artACODIGO').value = '';
  togglePromocionCampos();
  document.getElementById('modalArticulo').classList.remove('hidden');
  await generarSiguienteCodigo();
  // Poner "null" visible en el campo BARRAS por defecto
  document.getElementById('artBARRAS').value = 'null';
}

async function abrirModalEditarArticulo(a) {
  if (!articulosAuxCargados) await cargarAuxiliaresArticulos();
  artEditandoId = a.ACODIGO || a.CODIGOA;
  document.getElementById('modalArticuloTitulo').textContent = 'Editar Artículo';
  document.getElementById('artACODIGO').value = a.ACODIGO || '';
  document.getElementById('artCODIGOA').value = (a.CODIGOA || '').trim();
  document.getElementById('artCODDIBAL').value = (a.CODDIBAL || '').trim();
  document.getElementById('artBARRAS').value = (a.BARRAS || '').trim();
  document.getElementById('artNOMBRE').value = (a.NOMBRE || '').trim();
  document.getElementById('artPROMOCION').checked = !!Number(a.PROMOCION);
  document.getElementById('artCAJAPOR').value = a.CAJAPOR || 1;
  document.getElementById('artDESCRIPCION').value = (a.descripcion || '').trim();
  document.getElementById('artREFERENCIA').value = a.REFERENCIA || 0;
  document.getElementById('artPROVEEDOR').value = (a.proveedor || '').trim();
  document.getElementById('artUBICA').value = (a.UBICA || '').trim();
  document.getElementById('artCOMPRA').value = a.COMPRA || 0;
  document.getElementById('artVENTA1').value = a.VENTA1 || 0;
  document.getElementById('artP_VENTA').value = a.p_venta || 0;
  document.getElementById('artP_COSTO').value = a.p_costo || 0;
  document.getElementById('artIMPTO').value = a.IMPTO || 0;
  document.getElementById('artEXISTENCIA').value = a.EXISTENCIA || 0;
  document.getElementById('artDTO').value = a.DTO || 0;
  document.getElementById('artUTILIDAD').value = a.UTILIDAD || 0;
  document.getElementById('artTOTAL').value = a.TOTAL || 0;
  document.getElementById('artUNIDAD').checked = !!Number(a.UNIDAD);
  document.getElementById('artPESADO').checked = !!Number(a.PESADO);
  document.getElementById('artDIBAL').checked = !!Number(a.DIBAL);
  togglePromocionCampos();
  calcularUtilidad();
  document.getElementById('modalArticulo').classList.remove('hidden');
}

function cerrarModalArticulo() {
  document.getElementById('modalArticulo').classList.add('hidden');
}

function cerrarModalYMenuPrincipal() {
  cerrarModalArticulo();
  mostrarInicio();
}

async function generarSiguienteCodigo() {
  try {
    const res = await api('/articulos/siguiente-codigo');
    if (res.siguiente) {
      document.getElementById('artCODIGOA').value = res.siguiente;
      if (!document.getElementById('artCODDIBAL').value) {
        document.getElementById('artCODDIBAL').value = res.siguiente;
      }
    }
  } catch (err) {
    showMsg('Error generando código: ' + err.message);
  }
}

function togglePromocionCampos() {
  const checked = document.getElementById('artPROMOCION')?.checked;
  const box = document.getElementById('promoBox');
  if (box) box.style.display = checked ? 'grid' : 'none';
}

function onProveedorChange() {}

async function agregarNuevoProveedor() {
  const nombre = prompt('Nombre del nuevo proveedor:');
  if (!nombre || !nombre.trim()) return;
  const nit = prompt('NIT o Cédula (opcional):') || '';
  try {
    await api('/articulos/proveedor', {
      method: 'POST',
      body: JSON.stringify({ nombre: nombre.trim(), nit: nit.trim() })
    });
    await cargarAuxiliaresArticulos();
    document.getElementById('artPROVEEDOR').value = nombre.trim();
    showMsg('Proveedor registrado', 'ok');
  } catch (err) {
    showMsg('Error creando proveedor: ' + err.message);
  }
}

function calcularUtilidad() {
  const compra = Number(document.getElementById('artCOMPRA')?.value || 0);
  const venta = Number(document.getElementById('artVENTA1')?.value || 0);
  const total = venta - compra;
  const pct = compra > 0 ? ((total / compra) * 100) : (venta > 0 ? 100 : 0);
  const utEl = document.getElementById('artUTILIDAD');
  const totEl = document.getElementById('artTOTAL');
  if (utEl) utEl.value = pct.toFixed(2);
  if (totEl) totEl.value = total.toFixed(2);
}

async function guardarArticulo() {
  const btn = document.getElementById('btnGuardarArticulo');
  if (guardandoArticulo) return;
  guardandoArticulo = true;
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Guardando...';
  }
  const body = {
    ACODIGO: document.getElementById('artACODIGO').value || undefined,
    CODIGOA: document.getElementById('artCODIGOA').value.trim(),
    CODDIBAL: document.getElementById('artCODDIBAL').value.trim(),
    BARRAS: document.getElementById('artBARRAS').value.trim(),
    NOMBRE: document.getElementById('artNOMBRE').value.trim(),
    PROMOCION: document.getElementById('artPROMOCION').checked ? 1 : 0,
    CAJAPOR: Number(document.getElementById('artCAJAPOR').value || 1),
    descripcion: document.getElementById('artDESCRIPCION').value.trim(),
    REFERENCIA: Number(document.getElementById('artREFERENCIA').value || 0),
    proveedor: document.getElementById('artPROVEEDOR').value.trim(),
    UBICA: document.getElementById('artUBICA').value.trim(),
    COMPRA: Number(document.getElementById('artCOMPRA').value || 0),
    VENTA1: Number(document.getElementById('artVENTA1').value || 0),
    p_venta: Number(document.getElementById('artP_VENTA').value || 0),
    p_costo: Number(document.getElementById('artP_COSTO').value || 0),
    IMPTO: Number(document.getElementById('artIMPTO').value || 0),
    EXISTENCIA: Number(document.getElementById('artEXISTENCIA').value || 0),
    DTO: Number(document.getElementById('artDTO').value || 0),
    UTILIDAD: Number(document.getElementById('artUTILIDAD').value || 0),
    TOTAL: Number(document.getElementById('artTOTAL').value || 0),
    UNIDAD: document.getElementById('artUNIDAD').checked ? 1 : 0,
    PESADO: document.getElementById('artPESADO').checked ? 1 : 0,
    DIBAL: document.getElementById('artDIBAL').checked ? 1 : 0
  };
  try {
    if (artEditandoId) {
      await api('/articulos', { method: 'PUT', body: JSON.stringify(body) });
      showMsg('Artículo actualizado', 'ok');
    } else {
      await api('/articulos', { method: 'POST', body: JSON.stringify(body) });
      showMsg('Artículo creado', 'ok');
    }
    cerrarModalArticulo();
    await cargarArticulos();
  } catch (err) {
    showMsg('Error guardando artículo: ' + err.message);
  } finally {
    guardandoArticulo = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = '✔ Guardar';
    }
  }
}

async function eliminarArticulo(id, nombre) {
  if (!confirm(`¿Seguro que desea eliminar el artículo "${nombre}"?`)) return;
  try {
    await api('/articulos/' + encodeURIComponent(id), { method: 'DELETE' });
    showMsg('Artículo eliminado', 'ok');
    await cargarArticulos();
  } catch (err) {
    showMsg('Error eliminando artículo: ' + err.message);
  }
}

// ==========================================
// CAMBIO RÁPIDO DE PRECIO
// ==========================================
let qpDebounce = null;
let qpArticuloActual = null;

function mostrarCambioPrecio(addToHistory = true) {
  cambiarVista('cambioPrecio', addToHistory);
  const inp = document.getElementById('qpSearchInput');
  if (inp) {
    inp.focus();
    buscarQpArticulos(inp.value.trim());
  }
}

function handleQpSearchKeydown(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    buscarQpArticulos(document.getElementById('qpSearchInput').value.trim());
  }
}

function handleQpSearchInput() {
  clearTimeout(qpDebounce);
  const q = (document.getElementById('qpSearchInput')?.value || '').trim();
  const clearBtn = document.getElementById('qpClearBtn');
  if (clearBtn) clearBtn.style.display = q ? 'inline-block' : 'none';
  qpDebounce = setTimeout(() => buscarQpArticulos(q), 250);
}

function limpiarQpBusqueda() {
  const inp = document.getElementById('qpSearchInput');
  if (inp) inp.value = '';
  const clearBtn = document.getElementById('qpClearBtn');
  if (clearBtn) clearBtn.style.display = 'none';
  buscarQpArticulos('');
}

let _qpLastList = [];

async function buscarQpArticulos(q) {
  try {
    const url = q ? `/articulos?q=${encodeURIComponent(q)}` : '/articulos';
    const res = await api(url);
    const list = (res.articulos || []).slice(0, 100);
    _qpLastList = list;
    const countEl = document.getElementById('qpResultCount');
    if (countEl) countEl.textContent = `${list.length} resultados`;

    const tb = document.getElementById('qpTableBody');
    if (tb) {
      tb.innerHTML = list.length ? list.map((a, idx) => {
        const compra = Number(a.COMPRA || 0);
        const venta = Number(a.VENTA1 || 0);
        const utilPct = compra > 0 ? (((venta - compra) / compra) * 100).toFixed(1) : '—';
        return `
        <tr>
          <td>${escHtml(a.CODIGOA)}</td>
          <td><strong>${escHtml(a.NOMBRE)}</strong></td>
          <td style="text-align:right">${fmtMoneda(a.COMPRA)}</td>
          <td style="text-align:right;font-weight:700;color:#0f62fe">${fmtMoneda(a.VENTA1)}</td>
          <td style="text-align:center">${utilPct === '—' ? '—' : utilPct + '%'}</td>
          <td style="text-align:center">
            <button type="button" class="btn btn-primary btn-sm" onclick="abrirModalCambioPrecioRapidoDirecto(_qpLastList[${idx}])">💲 Cambiar</button>
          </td>
        </tr>`;
      }).join('') : '<tr><td colspan="6" style="text-align:center;padding:16px">No hay coincidencias.</td></tr>';
    }

    const cards = document.getElementById('qpCardsList');
    if (cards) {
      cards.innerHTML = list.length ? list.map((a, idx) => `
        <div class="qp-art-card" onclick="abrirModalCambioPrecioRapidoDirecto(_qpLastList[${idx}])">
          <div class="qp-art-card-icon">$</div>
          <div class="qp-art-card-info">
            <p class="qp-art-card-name" style="white-space:normal;word-break:break-word">${escHtml(a.NOMBRE)}</p>
            <div class="qp-art-card-meta">
              <span>Cód: ${escHtml(a.CODIGOA)}</span>
              <span>Stock: ${fmtNum(a.EXISTENCIA)}</span>
            </div>
          </div>
          <div class="qp-art-card-price">
            <div>${fmtMoneda(a.VENTA1)}</div>
            <div class="qp-art-card-price-sub">Costo ${fmtMoneda(a.COMPRA)}</div>
          </div>
        </div>
      `).join('') : '<div style="text-align:center;padding:24px;color:#64748b">No hay coincidencias.</div>';
    }
  } catch (err) {
    showMsg('Error buscando artículos: ' + err.message);
  }
}

function abrirModalCambioPrecioRapidoDirecto(a) {
  qpArticuloActual = a;
  document.getElementById('qpArtId').value = a.ACODIGO || a.ID || a.CODIGOA || '';
  document.getElementById('qpArtCompra').value = Number(a.COMPRA || 0);
  document.getElementById('qpArtPrecioAnterior').value = Number(a.VENTA1 || 0);
  document.getElementById('qpArtNombre').textContent = (a.NOMBRE || '').trim();
  document.getElementById('qpArtCodigo').textContent = (a.CODIGOA || '').trim();
  document.getElementById('qpArtBarras').textContent = (a.BARRAS || 'N/A').trim();
  document.getElementById('qpArtStock').textContent = fmtNum(a.EXISTENCIA);
  document.getElementById('qpArtCompraLabel').textContent = fmtMoneda(a.COMPRA);
  document.getElementById('qpArtPrecioActualLabel').textContent = fmtMoneda(a.VENTA1);
  const nuevoInp = document.getElementById('qpNuevoPrecio');
  nuevoInp.value = Number(a.VENTA1 || 0);
  calcularQpUtilidad();
  document.getElementById('modalCambioPrecioRapido').classList.remove('hidden');
  setTimeout(() => { nuevoInp.focus(); nuevoInp.select(); }, 50);
}

function cerrarModalCambioPrecio() {
  document.getElementById('modalCambioPrecioRapido').classList.add('hidden');
}

function calcularQpUtilidad() {
  const compra = Number(document.getElementById('qpArtCompra').value || 0);
  const anterior = Number(document.getElementById('qpArtPrecioAnterior').value || 0);
  const nuevo = Number(document.getElementById('qpNuevoPrecio').value || 0);
  const diff = nuevo - anterior;
  const varPct = anterior > 0 ? ((diff / anterior) * 100).toFixed(1) : '0.0';
  document.getElementById('qpVariacionLabel').textContent = `${diff >= 0 ? '+' : ''}${fmtMoneda(diff)} (${varPct}%)`;
  const ut = nuevo - compra;
  const utPct = compra > 0 ? ((ut / compra) * 100).toFixed(1) : '100.0';
  document.getElementById('qpUtilidadLabel').textContent = `${fmtMoneda(ut)} (${utPct}%)`;
  const alerta = document.getElementById('qpAlertaCosto');
  if (alerta) alerta.style.display = (nuevo > 0 && nuevo < compra) ? 'block' : 'none';
}

async function guardarCambioPrecioRapido() {
  const nuevo = Number(document.getElementById('qpNuevoPrecio').value || 0);
  if (nuevo <= 0) {
    showMsg('El precio debe ser mayor a 0');
    return;
  }
  try {
    const res = await api('/articulos/precio-rapido', {
      method: 'PUT',
      body: JSON.stringify({
        id: document.getElementById('qpArtId').value,
        acodigo: qpArticuloActual?.ACODIGO,
        codigoa: qpArticuloActual?.CODIGOA,
        venta: nuevo
      })
    });
    showMsg(res.message || 'Precio actualizado', 'ok');
    cerrarModalCambioPrecio();
    if (vistaActual === 'cambioPrecio') {
      buscarQpArticulos((document.getElementById('qpSearchInput')?.value || '').trim());
    } else if (vistaActual === 'articulos') {
      cargarArticulos();
    }
  } catch (err) {
    showMsg('Error actualizando precio: ' + err.message);
  }
}

// ==========================================
// CAMBIAR FORMA DE PAGO
// ==========================================
let fpMediosCache = [];

async function mostrarFormaPago(addToHistory = true) {
  cambiarVista('formaPago', addToHistory);
  if (fpMediosCache.length === 0) await cargarMediosPago();
  const inp = document.getElementById('fpSearchInput');
  if (inp) inp.focus();
}

async function cargarMediosPago() {
  try {
    const res = await api('/forma-pago/medios');
    fpMediosCache = res.medios || [];
    const opts = '<option value="">-- Seleccione --</option>' +
      fpMediosCache.map((m) => `<option value="${escHtml(m.NOMBRE)}">${escHtml(m.NOMBRE)}</option>`).join('');
    const c1 = document.getElementById('fpDirectComboMedios');
    const c2 = document.getElementById('mfpComboMedios');
    if (c1) c1.innerHTML = opts;
    if (c2) c2.innerHTML = opts;
  } catch (err) {
    console.warn('Error cargando medios de pago:', err.message);
  }
}

function limpiarFpBusqueda() {
  const inp = document.getElementById('fpSearchInput');
  if (inp) inp.value = '';
  document.getElementById('fpEstadoInicial')?.classList.remove('hidden');
  document.getElementById('fpResultadoPanel')?.classList.add('hidden');
  document.getElementById('fpSuccessAlert')?.classList.add('hidden');
}

async function buscarFacturaPorNumero() {
  const num = (document.getElementById('fpSearchInput')?.value || '').trim();
  if (!num) {
    showMsg('Ingrese un número de factura');
    return;
  }
  document.getElementById('fpEstadoInicial')?.classList.add('hidden');
  document.getElementById('fpResultadoPanel')?.classList.add('hidden');
  document.getElementById('fpEstadoCargando')?.classList.remove('hidden');
  document.getElementById('fpSuccessAlert')?.classList.add('hidden');
  try {
    if (fpMediosCache.length === 0) await cargarMediosPago();
    const res = await api('/forma-pago/factura/' + encodeURIComponent(num));
    const list = res.facturas || [];
    document.getElementById('fpEstadoCargando')?.classList.add('hidden');
    document.getElementById('fpResultadoPanel')?.classList.remove('hidden');

    if (list.length === 0) {
      document.getElementById('fpCoincidenciasMultiples')?.classList.add('hidden');
      document.getElementById('fpDetalleFacturaCard')?.classList.add('hidden');
      showMsg('No se encontró ninguna factura con ese número');
      return;
    }

    if (list.length === 1) {
      document.getElementById('fpCoincidenciasMultiples')?.classList.add('hidden');
      mostrarDetalleFacturaFp(list[0]);
    } else {
      const mult = document.getElementById('fpCoincidenciasMultiples');
      const listaEl = document.getElementById('fpListaCoincidencias');
      document.getElementById('fpDetalleFacturaCard')?.classList.add('hidden');
      if (mult) mult.classList.remove('hidden');
      if (listaEl) {
        listaEl.innerHTML = list.map((f) => `
          <button type="button" class="btn btn-secondary btn-sm" style="margin:4px" onclick='mostrarDetalleFacturaFp(${JSON.stringify(f)})'>
            #${escHtml(f.NUMERO)} - ${fmtMoneda(f.VALORVENTA)} (${escHtml(f.FPAGOEFECTIVO)})
          </button>
        `).join('');
      }
    }
  } catch (err) {
    document.getElementById('fpEstadoCargando')?.classList.add('hidden');
    showMsg('Error buscando factura: ' + err.message);
  }
}

function mostrarDetalleFacturaFp(f) {
  document.getElementById('fpDetalleFacturaCard')?.classList.remove('hidden');
  document.getElementById('fpCardNumero').textContent = f.NUMERO || '';
  document.getElementById('fpCardTotal').textContent = fmtMoneda(f.VALORVENTA);
  document.getElementById('fpCardCliente').textContent = f.VCLIENTE || 'CONSUMIDOR FINAL';
  document.getElementById('fpCardFecha').textContent = f.FECHA_T ? String(f.FECHA_T).substring(0, 10) : '';
  document.getElementById('fpCardCaja').textContent = f.CAJA || '';
  document.getElementById('fpCardPagoActual').textContent = f.FPAGOEFECTIVO || 'EFECTIVO';
  document.getElementById('fpDirectIdCompro').value = f.ID_COMPRO || '';
  document.getElementById('fpDirectNumero').value = f.NUMERO || '';
  document.getElementById('fpDirectComboMedios').value = (f.FPAGOEFECTIVO || '').trim();
}

async function guardarCambioFormaPagoDirecto() {
  const id_compro = document.getElementById('fpDirectIdCompro').value;
  const numero = document.getElementById('fpDirectNumero').value;
  const nuevaFormaPago = document.getElementById('fpDirectComboMedios').value;
  if (!nuevaFormaPago) {
    showMsg('Seleccione la nueva forma de pago');
    return;
  }
  try {
    const res = await api('/forma-pago/cambiar', {
      method: 'PUT',
      body: JSON.stringify({ id_compro, numero, nuevaFormaPago })
    });
    document.getElementById('fpCardPagoActual').textContent = nuevaFormaPago;
    const alertBox = document.getElementById('fpSuccessAlert');
    const alertTxt = document.getElementById('fpSuccessAlertText');
    if (alertBox && alertTxt) {
      alertTxt.textContent = res.message || 'Forma de pago actualizada';
      alertBox.classList.remove('hidden');
    }
    showMsg(res.message || 'Forma de pago actualizada', 'ok');
  } catch (err) {
    showMsg('Error cambiando forma de pago: ' + err.message);
  }
}

function cerrarModalFormaPago() {
  document.getElementById('modalCambiarFormaPago')?.classList.add('hidden');
}

async function guardarCambioFormaPago() {
  const id_compro = document.getElementById('mfpIdCompro').value;
  const numero = document.getElementById('mfpNumeroHidden').value;
  const nuevaFormaPago = document.getElementById('mfpComboMedios').value;
  try {
    const res = await api('/forma-pago/cambiar', {
      method: 'PUT',
      body: JSON.stringify({ id_compro, numero, nuevaFormaPago })
    });
    showMsg(res.message || 'Forma de pago actualizada', 'ok');
    cerrarModalFormaPago();
  } catch (err) {
    showMsg('Error: ' + err.message);
  }
}

// ==========================================
// MÓDULO DE GESTIÓN DE UBICACIONES (ubica)
// ==========================================
let _ubicaItemsCache = [];
let _ubicaTargetSelectId = 'artUBICA';

function abrirModalNuevaUbicacion(targetSelectId = 'artUBICA') {
  _ubicaTargetSelectId = targetSelectId || 'artUBICA';
  const modal = document.getElementById('modalNuevaUbicacion');
  const inp = document.getElementById('nuevaUbicaNombreInput');
  const errEl = document.getElementById('nuevaUbicaError');
  if (!modal || !inp) return;
  inp.value = '';
  if (errEl) {
    errEl.textContent = '';
    errEl.classList.add('hidden');
  }
  modal.classList.remove('hidden');
  setTimeout(() => inp.focus(), 60);
}

function cerrarModalNuevaUbicacion() {
  document.getElementById('modalNuevaUbicacion')?.classList.add('hidden');
}

async function guardarNuevaUbicacionModal() {
  const inp = document.getElementById('nuevaUbicaNombreInput');
  const errEl = document.getElementById('nuevaUbicaError');
  const btn = document.getElementById('btnGuardarNuevaUbicaModal');
  const nombre = (inp ? inp.value : '').trim().toUpperCase();
  if (!nombre) {
    if (errEl) {
      errEl.textContent = 'Escribe el nombre de la ubicación.';
      errEl.classList.remove('hidden');
    }
    inp?.focus();
    return;
  }
  if (errEl) errEl.classList.add('hidden');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Guardando...';
  }
  try {
    const res = await api('/ubicaciones', {
      method: 'POST',
      body: JSON.stringify({ nombre })
    });
    const creadoNombre = (res.ubicacion && res.ubicacion.NOMBRE) || nombre;
    await cargarAuxiliaresArticulos();
    const sel = document.getElementById(_ubicaTargetSelectId);
    if (sel) sel.value = creadoNombre;
    cerrarModalNuevaUbicacion();
    showMsg(res.message || `Ubicación "${creadoNombre}" creada`, 'ok');
  } catch (err) {
    const msg = err.message || 'No se pudo crear la ubicación';
    if (errEl) {
      errEl.textContent = msg;
      errEl.classList.remove('hidden');
    }
    showMsg('Error creando ubicación: ' + msg);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '✓ Crear y Seleccionar';
    }
  }
}

async function mostrarUbicaciones(addToHistory = true) {
  cambiarVista('ubicaciones', addToHistory);
  await cargarModuloUbicaciones();
}

async function cargarModuloUbicaciones() {
  const tb = document.getElementById('ubicaTablaBody');
  const badge = document.getElementById('ubicaMulticajaBadge');
  if (tb) tb.innerHTML = '<tr><td colspan="3" style="text-align:center;padding:24px;color:#64748b">Cargando ubicaciones...</td></tr>';
  try {
    const res = await api('/ubicaciones');
    _ubicaItemsCache = res.items || [];
    const cajas = res.cajasConfiguradas || [];
    if (badge) {
      if (cajas.length > 0) {
        badge.style.display = 'inline-block';
        badge.textContent = `🔄 Multicaja activo (${cajas.length} cajas: ${cajas.join(', ')})`;
      } else {
        badge.style.display = 'none';
      }
    }
    refrescarCombosUbicacion(_ubicaItemsCache.map((u) => u.NOMBRE));
    filtrarTablaUbicaciones();
  } catch (err) {
    if (tb) tb.innerHTML = `<tr><td colspan="3" style="text-align:center;padding:24px;color:#dc2626">Error: ${escHtml(err.message)}</td></tr>`;
    showMsg('Error cargando ubicaciones: ' + err.message);
  }
}

function filtrarTablaUbicaciones() {
  const q = (document.getElementById('ubicaFiltroInput')?.value || '').trim().toUpperCase();
  const list = q
    ? _ubicaItemsCache.filter((u) => u.NOMBRE.toUpperCase().includes(q) || String(u.CODIGOU).includes(q))
    : _ubicaItemsCache;
  renderTablaUbicaciones(list);
}

function renderTablaUbicaciones(list) {
  const tb = document.getElementById('ubicaTablaBody');
  const totalBadge = document.getElementById('ubicaTotalBadge');
  if (totalBadge) totalBadge.textContent = `${list.length} ubicación${list.length === 1 ? '' : 'es'}`;
  if (!tb) return;
  if (!list.length) {
    tb.innerHTML = '<tr><td colspan="3" style="text-align:center;padding:24px;color:#64748b">No hay ubicaciones para mostrar.</td></tr>';
    return;
  }
  tb.innerHTML = list.map((u) => {
    const idSafe = escHtml(u.CODIGOU);
    const nomSafe = escHtml(u.NOMBRE);
    return `
      <tr id="ubica-row-${idSafe}">
        <td style="font-family:monospace; color:#64748b; font-size:12px">${idSafe}</td>
        <td class="ubica-nom-cell" style="font-weight:700; color:#0f172a">${nomSafe}</td>
        <td style="text-align:right; white-space:nowrap">
          <button type="button" class="btn btn-secondary btn-sm" onclick="activarEdicionUbicacion('${idSafe}')">✏️ Editar</button>
          <button type="button" class="btn btn-danger btn-sm" onclick="eliminarUbicacionModulo('${idSafe}')">🗑️</button>
        </td>
      </tr>
    `;
  }).join('');
}

function activarEdicionUbicacion(id) {
  const item = _ubicaItemsCache.find((u) => String(u.CODIGOU) === String(id));
  if (!item) return;
  const row = document.getElementById(`ubica-row-${id}`);
  if (!row) return;
  const cell = row.querySelector('.ubica-nom-cell');
  const actionsCell = row.lastElementChild;
  if (!cell || !actionsCell) return;
  cell.innerHTML = `<input type="text" id="ubica-edit-inp-${escHtml(id)}" maxlength="30" value="${escHtml(item.NOMBRE)}" style="text-transform:uppercase; font-weight:700; max-width:280px" onkeydown="if(event.key==='Enter'){ event.preventDefault(); guardarEdicionUbicacion('${escHtml(id)}'); } else if(event.key==='Escape'){ filtrarTablaUbicaciones(); }" />`;
  actionsCell.innerHTML = `
    <button type="button" class="btn btn-success btn-sm" onclick="guardarEdicionUbicacion('${escHtml(id)}')">✓ Guardar</button>
    <button type="button" class="btn btn-secondary btn-sm" onclick="filtrarTablaUbicaciones()">Cancelar</button>
  `;
  const inp = document.getElementById(`ubica-edit-inp-${id}`);
  if (inp) { inp.focus(); inp.select(); }
}

async function guardarEdicionUbicacion(id) {
  const inp = document.getElementById(`ubica-edit-inp-${id}`);
  const nombre = (inp ? inp.value : '').trim().toUpperCase();
  if (!nombre) {
    showMsg('El nombre de la ubicación no puede estar vacío');
    inp?.focus();
    return;
  }
  try {
    const res = await api(`/ubicaciones/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ nombre })
    });
    showMsg(res.message || 'Ubicación actualizada', 'ok');
    await cargarModuloUbicaciones();
  } catch (err) {
    showMsg('Error actualizando ubicación: ' + err.message);
  }
}

async function crearUbicacionDesdeModulo() {
  const inp = document.getElementById('ubicaNuevoNombre');
  const btn = document.getElementById('btnCrearUbicacionMod');
  const nombre = (inp ? inp.value : '').trim().toUpperCase();
  if (!nombre) {
    showMsg('Escribe el nombre de la nueva ubicación');
    inp?.focus();
    return;
  }
  if (btn) btn.disabled = true;
  try {
    const res = await api('/ubicaciones', {
      method: 'POST',
      body: JSON.stringify({ nombre })
    });
    if (inp) inp.value = '';
    showMsg(res.message || 'Ubicación creada', 'ok');
    await cargarModuloUbicaciones();
    inp?.focus();
  } catch (err) {
    showMsg('Error creando ubicación: ' + err.message);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function eliminarUbicacionModulo(id) {
  const item = _ubicaItemsCache.find((u) => String(u.CODIGOU) === String(id));
  const nombre = item ? item.NOMBRE : id;
  if (!confirm(`¿Eliminar la ubicación "${nombre}"?`)) return;
  try {
    const res = await api(`/ubicaciones/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
    showMsg(res.message || 'Ubicación eliminada', 'ok');
    await cargarModuloUbicaciones();
  } catch (err) {
    showMsg('Error eliminando ubicación: ' + err.message);
  }
}

// ==========================================
// VENTAS POR UBICACIÓN
// ==========================================
let vuAuxCargado = false;

async function mostrarVentasUbicacion(addToHistory = true) {
  cambiarVista('ventasUbicacion', addToHistory);
  if (!vuAuxCargado) {
    try {
      const res = await api('/ventas-ubicacion/ubicaciones');
      const sel = document.getElementById('vuComboUbicacion');
      if (sel) {
        sel.innerHTML = '<option value="">-- Todas las Ubicaciones --</option>' +
          (res.ubicaciones || []).map((u) => `<option value="${escHtml(u)}">${escHtml(u)}</option>`).join('');
      }
      vuAuxCargado = true;
    } catch (err) {
      showMsg('Error cargando ubicaciones: ' + err.message);
    }
  }
  const fi = document.getElementById('vuFechaInicio');
  const ff = document.getElementById('vuFechaFin');
  if (fi && !fi.value) fi.value = hoyISO();
  if (ff && !ff.value) ff.value = hoyISO();
}

function limpiarFiltrosUbicacion() {
  document.getElementById('vuComboUbicacion').value = '';
  document.getElementById('vuFechaInicio').value = hoyISO();
  document.getElementById('vuFechaFin').value = hoyISO();
  consultarVentasUbicacion();
}

async function consultarVentasUbicacion() {
  const ub = document.getElementById('vuComboUbicacion').value;
  const fi = document.getElementById('vuFechaInicio').value;
  const ff = document.getElementById('vuFechaFin').value;
  document.getElementById('vuLoading')?.classList.remove('hidden');
  document.getElementById('vuResultadosPanel')?.classList.add('hidden');
  try {
    const p = new URLSearchParams();
    if (ub) p.set('ubicacion', ub);
    if (fi) p.set('fechaInicio', fi);
    if (ff) p.set('fechaFin', ff);
    const res = await api('/ventas-ubicacion/consulta?' + p.toString());
    const r = res.resumen || {};
    document.getElementById('vuKpiTotalVentas').textContent = fmtMoneda(r.totalVentas);
    document.getElementById('vuKpiTotalCantidad').textContent = fmtNum(r.totalCantidad);
    document.getElementById('vuKpiTotalArticulos').textContent = (res.porArticulo || []).length;
    document.getElementById('vuKpiSubRegistros').textContent = `${r.totalRegistros || 0} registros`;
    document.getElementById('vuResultCount').textContent = `${(res.porArticulo || []).length} productos`;

    document.getElementById('vuTableProductosBody').innerHTML = (res.porArticulo || []).map((a) => `
      <tr>
        <td>${escHtml(a.DESCRIPCION)}</td>
        <td style="text-align:right">${fmtNum(a.CANTIDAD)}</td>
        <td style="text-align:right;font-weight:700">${fmtMoneda(a.TOTAL)}</td>
      </tr>
    `).join('') || '<tr><td colspan="3" style="text-align:center;padding:12px">Sin datos</td></tr>';

    document.getElementById('vuTableDetalleBody').innerHTML = (res.detalle || []).map((d) => `
      <tr>
        <td>${d.VFECHA ? String(d.VFECHA).substring(0, 10) : ''}</td>
        <td>${escHtml(d.V_N_FACTURA)}</td>
        <td>${escHtml(d.DESCRIPCION)}</td>
        <td style="text-align:right">${fmtNum(d.VCANTIDAD)}</td>
        <td style="text-align:right">${fmtMoneda(d.TOTAL)}</td>
        <td>${escHtml(d.UBICACION)}</td>
      </tr>
    `).join('') || '<tr><td colspan="6" style="text-align:center;padding:12px">Sin detalles</td></tr>';

    document.getElementById('vuResultadosPanel')?.classList.remove('hidden');
  } catch (err) {
    showMsg('Error consultando ventas por ubicación: ' + err.message);
  } finally {
    document.getElementById('vuLoading')?.classList.add('hidden');
  }
}

function cambiarVuTab(tab) {
  const esProd = tab === 'productos';
  document.getElementById('vuVistaProductos')?.classList.toggle('hidden', !esProd);
  document.getElementById('vuVistaDetalle')?.classList.toggle('hidden', esProd);
  document.getElementById('vuTabBtnProductos')?.classList.toggle('active', esProd);
  document.getElementById('vuTabBtnDetalle')?.classList.toggle('active', !esProd);
}

// ==========================================
// REPORTE DE IVA
// ==========================================
function mostrarReporteIva(addToHistory = true) {
  cambiarVista('reporteIva', addToHistory);
  const fi = document.getElementById('ivaFechaInicio');
  const ff = document.getElementById('ivaFechaFin');
  const hoy = new Date();
  if (fi && !fi.value) fi.value = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-01`;
  if (ff && !ff.value) ff.value = fmtFechaISO(hoy);
}

function alCambiarTipoOperacionIva() {
  generarReporteIva();
}

async function generarReporteIva() {
  const tipo = document.getElementById('ivaTipoOperacion')?.value || 'ventas';
  const fi = document.getElementById('ivaFechaInicio')?.value || '';
  const ff = document.getElementById('ivaFechaFin')?.value || '';
  const agr = document.getElementById('ivaAgrupacion')?.value || 'mes';
  document.getElementById('ivaLoading')?.classList.remove('hidden');
  document.getElementById('ivaResultadosPanel')?.classList.add('hidden');
  try {
    const p = new URLSearchParams({ fechaInicio: fi, fechaFin: ff, agrupacion: agr });
    const endpoint = tipo === 'devoluciones' ? '/reporte-iva/devoluciones' : '/reporte-iva/ventas';
    const data = await api(endpoint + '?' + p.toString());

    document.getElementById('ivaEmpresaNombre').textContent = data.empresa || '';
    document.getElementById('ivaEmpresaNit').textContent = 'NIT: ' + (data.nit || '');
    document.getElementById('ivaTituloRango').textContent = `${fi || 'Inicio'} al ${ff || 'Hoy'}`;
    document.getElementById('ivaCantidadFacturas').textContent = `${data.totalItems || 0} registros`;

    const t = data.totales || {};
    document.getElementById('ivaKpiTotalVenta').textContent = fmtMoneda(t.totalVenta);
    document.getElementById('ivaKpiTotalIva').textContent = fmtMoneda((t.iva5 || 0) + (t.iva19 || 0));
    document.getElementById('ivaKpiTotalBases').textContent = fmtMoneda((t.base5 || 0) + (t.base19 || 0));
    document.getElementById('ivaKpiTotalExento').textContent = fmtMoneda(t.exento);

    document.getElementById('ivaTableResumenBody').innerHTML = (data.filas || []).map((f) => `
      <tr>
        <td><strong>${escHtml(f.periodo)}</strong></td>
        <td style="text-align:right">${fmtMoneda(f.base5)}</td>
        <td style="text-align:right">${fmtMoneda(f.iva5)}</td>
        <td style="text-align:right">${fmtMoneda(f.base19)}</td>
        <td style="text-align:right">${fmtMoneda(f.iva19)}</td>
        <td style="text-align:right">${fmtMoneda(f.exento)}</td>
        <td style="text-align:right;font-weight:700">${fmtMoneda(f.totalVenta)}</td>
      </tr>
    `).join('');

    document.getElementById('ivaTableResumenFoot').innerHTML = `
      <tr style="font-weight:800;background:#f1f5f9">
        <td>TOTALES</td>
        <td style="text-align:right">${fmtMoneda(t.base5)}</td>
        <td style="text-align:right">${fmtMoneda(t.iva5)}</td>
        <td style="text-align:right">${fmtMoneda(t.base19)}</td>
        <td style="text-align:right">${fmtMoneda(t.iva19)}</td>
        <td style="text-align:right">${fmtMoneda(t.exento)}</td>
        <td style="text-align:right">${fmtMoneda(t.totalVenta)}</td>
      </tr>
    `;

    // Cargar detalle de facturas
    const facRes = await api((tipo === 'devoluciones' ? '/reporte-iva/devoluciones-detalle?' : '/reporte-iva/facturas?') + p.toString());
    const facs = facRes.facturas || facRes.items || [];
    document.getElementById('ivaTableFacturasBody').innerHTML = facs.slice(0, 200).map((f) => `
      <tr>
        <td>${escHtml(f.numero || f.V_N_FACTURA)}</td>
        <td>${escHtml(f.fecha || (f.VFECHA ? String(f.VFECHA).substring(0, 10) : ''))}</td>
        <td>${escHtml(f.cliente || f.V_CLIENTE || '')}</td>
        <td style="text-align:right">${fmtMoneda(f.base5 || 0)}</td>
        <td style="text-align:right">${fmtMoneda(f.iva5 || 0)}</td>
        <td style="text-align:right">${fmtMoneda(f.base19 || 0)}</td>
        <td style="text-align:right">${fmtMoneda(f.iva19 || f.TOTALIVA || 0)}</td>
        <td style="text-align:right">${fmtMoneda(f.exento || 0)}</td>
        <td style="text-align:right;font-weight:700">${fmtMoneda(f.totalVenta || f.TOTAL || 0)}</td>
      </tr>
    `).join('');

    document.getElementById('ivaResultadosPanel')?.classList.remove('hidden');
  } catch (err) {
    showMsg('Error generando reporte IVA: ' + err.message);
  } finally {
    document.getElementById('ivaLoading')?.classList.add('hidden');
  }
}

function cambiarIvaTab(tab) {
  const esRes = tab === 'resumen';
  document.getElementById('ivaVistaResumen')?.classList.toggle('hidden', !esRes);
  document.getElementById('ivaVistaFacturas')?.classList.toggle('hidden', esRes);
}

function exportarReporteIvaExcel(formato) {
  const tipo = document.getElementById('ivaTipoOperacion')?.value || 'ventas';
  const fi = document.getElementById('ivaFechaInicio')?.value || '';
  const ff = document.getElementById('ivaFechaFin')?.value || '';
  const agr = document.getElementById('ivaAgrupacion')?.value || 'mes';
  const token = localStorage.getItem('token') || '';
  const url = `${API_BASE}/reporte-iva/exportar-excel?tipo=${encodeURIComponent(tipo)}&fechaInicio=${encodeURIComponent(fi)}&fechaFin=${encodeURIComponent(ff)}&agrupacion=${encodeURIComponent(agr)}&formato=${encodeURIComponent(formato)}&token=${encodeURIComponent(token)}`;
  descargarConAuth(url, `reporte_iva.${formato}`);
}

async function descargarConAuth(url, filename) {
  try {
    const token = localStorage.getItem('token') || '';
    const res = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
    if (!res.ok) throw new Error('Error exportando archivo');
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch (err) {
    showMsg(err.message);
  }
}

function imprimirReporteIva() {
  window.print();
}

// ==========================================
// GASTOS
// ==========================================
let gastosOffset = 0;
const gastosLimit = 50;
let gastosAuxCargados = false;
let gastosAuxData = { cajas: [], tiposGasto: [], usuarios: [], siguienteNumero: 'GA-1' };

async function mostrarGastos(addToHistory = true) {
  cambiarVista('gastos', addToHistory);
  if (!gastosAuxCargados) await cargarAuxiliaresGastos();
  await consultarGastos(0);
}

async function cargarAuxiliaresGastos() {
  try {
    const res = await api('/gastos/auxiliares');
    gastosAuxData = res;
    const fc = document.getElementById('gastoFiltroCaja');
    const ft = document.getElementById('gastoFiltroTipo');
    const mc = document.getElementById('modalGastoCaja');
    const mu = document.getElementById('modalGastoUsuario');
    const mt = document.getElementById('modalGastoTipo');

    if (fc) fc.innerHTML = '<option value="">Todas las cajas</option>' + (res.cajas || []).map((c) => `<option value="${escHtml(c)}">${escHtml(c)}</option>`).join('');
    if (ft) ft.innerHTML = '<option value="">Todos los tipos</option>' + (res.tiposGasto || []).map((t) => `<option value="${escHtml(t)}">${escHtml(t)}</option>`).join('');
    if (mc) mc.innerHTML = (res.cajas || []).map((c) => `<option value="${escHtml(c)}">${escHtml(c)}</option>`).join('');
    if (mu) mu.innerHTML = (res.usuarios || []).map((u) => `<option value="${escHtml(u)}">${escHtml(u)}</option>`).join('');
    if (mt) mt.innerHTML = (res.tiposGasto || []).map((t) => `<option value="${escHtml(t)}">${escHtml(t)}</option>`).join('');
    gastosAuxCargados = true;
  } catch (err) {
    console.warn('Error auxiliares gastos:', err.message);
  }
}

async function consultarGastos(offset = 0) {
  gastosOffset = Math.max(0, offset);
  const p = new URLSearchParams({ limit: gastosLimit, offset: gastosOffset });
  const s = document.getElementById('gastoFiltroSearch')?.value.trim();
  const fi = document.getElementById('gastoFiltroFechaIni')?.value;
  const ff = document.getElementById('gastoFiltroFechaFin')?.value;
  const c = document.getElementById('gastoFiltroCaja')?.value;
  const t = document.getElementById('gastoFiltroTipo')?.value;
  if (s) p.set('search', s);
  if (fi) p.set('fechaInicio', fi);
  if (ff) p.set('fechaFin', ff);
  if (c) p.set('caja', c);
  if (t) p.set('tipoGasto', t);

  try {
    const res = await api('/gastos?' + p.toString());
    document.getElementById('gastoKpiTotal').textContent = fmtMoneda(res.totalValor);
    document.getElementById('gastoKpiCantidad').textContent = res.totalRegistros || 0;
    document.getElementById('gastoKpiPromedio').textContent = fmtMoneda(res.promedio);
    document.getElementById('gastosPaginacionInfo').textContent = `Mostrando ${res.items.length} de ${res.totalRegistros}`;

    const tb = document.getElementById('gastosTableBody');
    if (tb) {
      tb.innerHTML = (res.items || []).map((g) => `
        <tr>
          <td>${escHtml(g.NUMEROGASTO)}</td>
          <td>${escHtml(g.FECHA_STR)}</td>
          <td>${escHtml(g.DESCRIPCIONSALIDA)}</td>
          <td>${escHtml(g.TIPODEGASTO)}</td>
          <td>${escHtml(g.CAJA)}</td>
          <td>${escHtml(g.USUARIO)}</td>
          <td style="text-align:right;font-weight:700">${fmtMoneda(g.VALORSALIDA)}</td>
          <td style="text-align:center">
            <button type="button" class="btn btn-primary btn-sm" onclick='abrirModalEditarGasto(${JSON.stringify(g)})'>✏️</button>
            <button type="button" class="btn btn-danger btn-sm" onclick="eliminarGasto('${g.IDgastos}')">🗑️</button>
          </td>
        </tr>
      `).join('') || '<tr><td colspan="8" style="text-align:center;padding:14px">Sin gastos registrados.</td></tr>';
    }
    document.getElementById('gastosResultadosPanel')?.classList.remove('hidden');
  } catch (err) {
    showMsg('Error consultando gastos: ' + err.message);
  }
}

function limpiarFiltrosGastos() {
  document.getElementById('gastoFiltroSearch').value = '';
  document.getElementById('gastoFiltroFechaIni').value = '';
  document.getElementById('gastoFiltroFechaFin').value = '';
  document.getElementById('gastoFiltroCaja').value = '';
  document.getElementById('gastoFiltroTipo').value = '';
  consultarGastos(0);
}

function gastosPaginaAnterior() {
  if (gastosOffset >= gastosLimit) consultarGastos(gastosOffset - gastosLimit);
}

function gastosPaginaSiguiente() {
  consultarGastos(gastosOffset + gastosLimit);
}

async function abrirModalCrearGasto() {
  if (!gastosAuxCargados) await cargarAuxiliaresGastos();
  document.getElementById('modalGastoTitulo').textContent = 'Nuevo Gasto';
  document.getElementById('modalGastoId').value = '';
  document.getElementById('modalGastoNumero').value = gastosAuxData.siguienteNumero || '';
  document.getElementById('modalGastoFecha').value = hoyISO();
  document.getElementById('modalGastoValor').value = '';
  document.getElementById('modalGastoDescripcion').value = '';
  document.getElementById('modalGasto').classList.remove('hidden');
}

async function abrirModalEditarGasto(g) {
  if (!gastosAuxCargados) await cargarAuxiliaresGastos();
  document.getElementById('modalGastoTitulo').textContent = 'Editar Gasto';
  document.getElementById('modalGastoId').value = g.IDgastos || '';
  document.getElementById('modalGastoNumero').value = g.NUMEROGASTO || '';
  document.getElementById('modalGastoFecha').value = g.FECHA_STR || hoyISO();
  document.getElementById('modalGastoValor').value = g.VALORSALIDA || 0;
  document.getElementById('modalGastoDescripcion').value = g.DESCRIPCIONSALIDA || '';
  document.getElementById('modalGastoCaja').value = g.CAJA || '';
  document.getElementById('modalGastoUsuario').value = g.USUARIO || '';
  document.getElementById('modalGastoTipo').value = g.TIPODEGASTO || '';
  document.getElementById('modalGasto').classList.remove('hidden');
}

function cerrarModalGasto() {
  document.getElementById('modalGasto')?.classList.add('hidden');
}

async function guardarGasto() {
  const id = document.getElementById('modalGastoId').value;
  const body = {
    numeroGasto: document.getElementById('modalGastoNumero').value.trim(),
    fecha: document.getElementById('modalGastoFecha').value,
    valor: Number(document.getElementById('modalGastoValor').value || 0),
    descripcion: document.getElementById('modalGastoDescripcion').value.trim(),
    caja: document.getElementById('modalGastoCaja').value,
    usuario: document.getElementById('modalGastoUsuario').value,
    tipoGasto: document.getElementById('modalGastoTipo').value
  };
  try {
    if (id) {
      await api('/gastos/' + encodeURIComponent(id), { method: 'PUT', body: JSON.stringify(body) });
      showMsg('Gasto actualizado', 'ok');
    } else {
      await api('/gastos', { method: 'POST', body: JSON.stringify(body) });
      showMsg('Gasto registrado', 'ok');
    }
    cerrarModalGasto();
    await consultarGastos(gastosOffset);
  } catch (err) {
    showMsg('Error guardando gasto: ' + err.message);
  }
}

async function eliminarGasto(id) {
  if (!confirm('¿Eliminar este gasto?')) return;
  try {
    await api('/gastos/' + encodeURIComponent(id), { method: 'DELETE' });
    showMsg('Gasto eliminado', 'ok');
    await consultarGastos(gastosOffset);
  } catch (err) {
    showMsg('Error eliminando gasto: ' + err.message);
  }
}

function exportarGastosExcel() {
  const p = new URLSearchParams();
  const s = document.getElementById('gastoFiltroSearch')?.value.trim();
  const fi = document.getElementById('gastoFiltroFechaIni')?.value;
  const ff = document.getElementById('gastoFiltroFechaFin')?.value;
  if (s) p.set('search', s);
  if (fi) p.set('fechaInicio', fi);
  if (ff) p.set('fechaFin', ff);
  descargarConAuth(`${API_BASE}/gastos/exportar-excel?${p.toString()}`, 'gastos.xls');
}

// ==========================================
// NOTAS DE INVENTARIO
// ==========================================
let niFilas = [];
let niArtSeleccionado = null;
let niAuxCargado = false;
let niDebounce = null;

async function mostrarNotasInventario(addToHistory = true) {
  cambiarVista('notasInventario', addToHistory);
  if (!niAuxCargado) {
    try {
      const res = await api('/notas-inventario/auxiliares');
      const provSel = document.getElementById('niProveedorCombo');
      if (provSel) {
        provSel.innerHTML = (res.proveedores || []).map((p) => `<option value="${escHtml(p)}">${escHtml(p)}</option>`).join('');
      }
      const ubSel = document.getElementById('niArtUbicacion');
      if (ubSel) {
        ubSel.innerHTML = '<option value="">-- Sin ubicación --</option>' +
          (res.ubicaciones || []).map((u) => `<option value="${escHtml(u)}">${escHtml(u)}</option>`).join('');
      }
      niAuxCargado = true;
    } catch (err) {
      showMsg('Error cargando auxiliares: ' + err.message);
    }
  }
  await niNuevaNota();
}

function salirNotasInventario() {
  mostrarInicio();
}

async function niNuevaNota() {
  niFilas = [];
  niArtSeleccionado = null;
  document.getElementById('niFecha').value = hoyISO();
  document.getElementById('niUsuario').value = localStorage.getItem('usuario') || 'ADMINISTRADOR';
  document.getElementById('niProveedorTxt').value = 'PROVEEDORES VARIOS';
  await niCambiarModo();
  niRenderTabla();
}

async function niCambiarModo() {
  const modo = document.getElementById('niModo')?.value || 'INGRESO';
  try {
    const res = await api(`/notas-inventario/siguiente-numero?modo=${encodeURIComponent(modo)}`);
    document.getElementById('niNumero').value = res.numero || '';
  } catch (err) {
    console.warn('Error siguiente número nota:', err.message);
  }
}

function niOnInputCombo(val) {
  clearTimeout(niDebounce);
  const box = document.getElementById('niComboSugerencias');
  if (!val || val.trim().length < 2) {
    if (box) box.classList.add('hidden');
    return;
  }
  niDebounce = setTimeout(async () => {
    try {
      const res = await api('/notas-inventario/buscar-articulo?q=' + encodeURIComponent(val.trim()));
      const items = res.items || [];
      if (!box) return;
      if (items.length === 0) {
        box.classList.add('hidden');
        return;
      }
      box.innerHTML = items.slice(0, 15).map((it) => `
        <div class="ni-sug-item" style="padding:8px 10px;cursor:pointer;border-bottom:1px solid #e2e8f0" onclick='niSeleccionarArticulo(${JSON.stringify(it)})'>
          <strong>${escHtml(it.NOMBRE)}</strong> <small style="color:#64748b">(${escHtml(it.CODIGOA)} | Stock: ${it.EXISTENCIA})</small>
        </div>
      `).join('');
      box.classList.remove('hidden');
    } catch (_) {}
  }, 200);
}

function niOnKeyDownCombo(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    niBuscarArticulo();
  }
}

async function niBuscarArticulo() {
  const q = (document.getElementById('niComboArticulos')?.value || '').trim();
  if (!q) return;
  try {
    const res = await api('/notas-inventario/buscar-articulo?q=' + encodeURIComponent(q));
    const items = res.items || [];
    if (items.length === 1) {
      niSeleccionarArticulo(items[0]);
    } else if (items.length > 1) {
      const body = document.getElementById('niModalArtBody');
      if (body) {
        body.innerHTML = items.map((it) => `
          <div style="padding:8px;border-bottom:1px solid #e2e8f0;cursor:pointer;display:flex;justify-content:space-between" onclick='niSeleccionarArticulo(${JSON.stringify(it)});cerrarModalBuscarArtNi();'>
            <span><strong>${escHtml(it.NOMBRE)}</strong> (${escHtml(it.CODIGOA)})</span>
            <span>Costo: ${fmtMoneda(it.COMPRA)} | Stock: ${it.EXISTENCIA}</span>
          </div>
        `).join('');
      }
      document.getElementById('modalBuscarArtNotasInv')?.classList.remove('hidden');
    } else {
      showMsg('Artículo no encontrado');
    }
  } catch (err) {
    showMsg('Error buscando artículo: ' + err.message);
  }
}

function cerrarModalBuscarArtNi() {
  document.getElementById('modalBuscarArtNotasInv')?.classList.add('hidden');
}

function niSeleccionarArticulo(it) {
  niArtSeleccionado = it;
  document.getElementById('niComboSugerencias')?.classList.add('hidden');
  document.getElementById('niComboArticulos').value = it.NOMBRE;
  document.getElementById('niStcProducto').textContent = it.NOMBRE;
  document.getElementById('niArtBarras').value = it.BARRAS || it.CODIGOA;
  document.getElementById('niArtExistencia').value = it.EXISTENCIA || 0;
  document.getElementById('niArtImpto').value = it.IMPTO || 0;
  document.getElementById('niArtCostoSinIva').value = it.COMPRA || 0;
  document.getElementById('niArtPVenta').value = it.VENTA1 || 0;
  document.getElementById('niArtUbicacion').value = it.UBICA || '';
  document.getElementById('niArtCantidad').value = 1;
  niCalcularValoresArticulo();
  niNextFocus('niArtCantidad');
}

function niNextFocus(id) {
  const el = document.getElementById(id);
  if (el) { el.focus(); if (el.select) el.select(); }
}

function niCalcularValoresArticulo() {
  const impto = Number(document.getElementById('niArtImpto')?.value || 0);
  const costoSin = Number(document.getElementById('niArtCostoSinIva')?.value || 0);
  const dctoP = Number(document.getElementById('niArtDctoPorc')?.value || 0);
  const icuiP = Number(document.getElementById('niArtIcuiPorc')?.value || 0);
  const descVal = costoSin * (dctoP / 100);
  const neto = costoSin - descVal;
  const icuiVal = neto * (icuiP / 100);
  const imptoVal = neto * (impto / 100);
  const costoCon = neto + imptoVal + icuiVal;
  document.getElementById('niArtDescVal').value = descVal.toFixed(2);
  document.getElementById('niArtIcuiVal').value = icuiVal.toFixed(2);
  document.getElementById('niArtImptoUnit').value = imptoVal.toFixed(2);
  document.getElementById('niArtCostoConIva').value = costoCon.toFixed(2);
}

function niAgregarFilaDesdeInputs() {
  if (!niArtSeleccionado) {
    showMsg('Seleccione primero un artículo');
    return;
  }
  const cant = Number(document.getElementById('niArtCantidad')?.value || 0);
  if (cant <= 0) {
    showMsg('La cantidad debe ser mayor a 0');
    return;
  }
  const costoSin = Number(document.getElementById('niArtCostoSinIva')?.value || 0);
  const costoCon = Number(document.getElementById('niArtCostoConIva')?.value || 0);
  const impto = Number(document.getElementById('niArtImpto')?.value || 0);
  const icui = Number(document.getElementById('niArtIcuiVal')?.value || 0);
  const porIcui = Number(document.getElementById('niArtIcuiPorc')?.value || 0);
  const pVenta = Number(document.getElementById('niArtPVenta')?.value || 0);

  niFilas.push({
    CODIGOA: niArtSeleccionado.CODIGOA,
    DESCRIPCION: niArtSeleccionado.NOMBRE,
    CANTIDAD: cant,
    COSTOSIVA: costoSin,
    VALOR: costoCon,
    TOTAL: cant * costoCon,
    IVA: impto,
    ICUI: icui,
    PORICUI: porIcui,
    VALORVENTA: pVenta,
    UBICA: document.getElementById('niArtUbicacion')?.value || ''
  });
  niRenderTabla();
  document.getElementById('niComboArticulos').value = '';
  niNextFocus('niComboArticulos');
}

function niEliminarFila(idx) {
  niFilas.splice(idx, 1);
  niRenderTabla();
}

function niRenderTabla() {
  const tb = document.getElementById('niTableBody');
  let baseEx = 0, base5 = 0, base19 = 0, iva5 = 0, iva19 = 0, totIcui = 0, totGen = 0;
  if (tb) {
    tb.innerHTML = niFilas.map((f, i) => {
      const subSin = f.CANTIDAD * f.COSTOSIVA;
      if (f.IVA === 5) { base5 += subSin; iva5 += subSin * 0.05; }
      else if (f.IVA === 19) { base19 += subSin; iva19 += subSin * 0.19; }
      else { baseEx += subSin; }
      totIcui += f.CANTIDAD * f.ICUI;
      totGen += f.TOTAL;
      return `
        <tr>
          <td>${escHtml(f.CODIGOA)}</td>
          <td>${escHtml(f.DESCRIPCION)}</td>
          <td style="text-align:right">${fmtNum(f.CANTIDAD)}</td>
          <td style="text-align:right">${fmtMoneda(f.VALOR)}</td>
          <td style="text-align:right">${f.IVA}%</td>
          <td style="text-align:right;font-weight:700">${fmtMoneda(f.TOTAL)}</td>
          <td style="text-align:center"><button type="button" class="btn btn-danger btn-sm" onclick="niEliminarFila(${i})">✕</button></td>
        </tr>
      `;
    }).join('');
  }
  document.getElementById('niItemsCount').textContent = `${niFilas.length} ítems`;
  document.getElementById('niTotBaseExenta').textContent = fmtMoneda(baseEx);
  document.getElementById('niTotBase5').textContent = fmtMoneda(base5);
  document.getElementById('niTotBase19').textContent = fmtMoneda(base19);
  document.getElementById('niTotIva5').textContent = fmtMoneda(iva5);
  document.getElementById('niTotIva19').textContent = fmtMoneda(iva19);
  document.getElementById('niTotIcui').textContent = fmtMoneda(totIcui);
  document.getElementById('niTotGeneral').textContent = fmtMoneda(totGen);
  return { baseEx, base5, base19, iva5, iva19, totGen };
}

async function niGuardar() {
  if (niFilas.length === 0) {
    showMsg('Agregue al menos un artículo a la nota');
    return;
  }
  const tots = niRenderTabla();
  const body = {
    NUMERO: document.getElementById('niNumero').value.trim(),
    MODO: document.getElementById('niModo').value,
    FECHA: document.getElementById('niFecha').value,
    CAJA: document.getElementById('niCajaLabel')?.textContent || 'SERVIDOR',
    PROVEEDOR: document.getElementById('niProveedorTxt').value.trim(),
    USUARIO: document.getElementById('niUsuario').value.trim(),
    TOTAL: tots.totGen,
    BASEEXCLU: tots.baseEx,
    BASE_5: tots.base5,
    BASE_19: tots.base19,
    IVA_5: tots.iva5,
    IVA_19: tots.iva19,
    TABLA_NOTADEINVENTARIO: niFilas
  };
  try {
    await api('/notas-inventario', { method: 'POST', body: JSON.stringify(body) });
    showMsg('Nota de inventario guardada con éxito', 'ok');
    await niNuevaNota();
  } catch (err) {
    showMsg('Error guardando nota: ' + err.message);
  }
}

function niImprimir() { window.print(); }
function niEliminar() { niNuevaNota(); }

function abrirConsultaNotasInv() {
  document.getElementById('modalConsultaNotasInv')?.classList.remove('hidden');
  cargarConsultaNotasInv();
}

function cerrarModalConsultaNi() {
  document.getElementById('modalConsultaNotasInv')?.classList.add('hidden');
}

async function cargarConsultaNotasInv() {
  const p = new URLSearchParams();
  const s = document.getElementById('niConsultaSearch')?.value.trim();
  const fi = document.getElementById('niConsultaFechaIni')?.value;
  const ff = document.getElementById('niConsultaFechaFin')?.value;
  if (s) p.set('search', s);
  if (fi) p.set('fechaInicio', fi);
  if (ff) p.set('fechaFin', ff);
  try {
    const res = await api('/notas-inventario?' + p.toString());
    const body = document.getElementById('niModalConsultaBody');
    if (body) {
      body.innerHTML = (res.items || []).map((n) => `
        <tr style="border-bottom:1px solid #e2e8f0">
          <td style="padding:6px">${escHtml(n.NUMERO)}</td>
          <td style="padding:6px">${escHtml(n.FECHA_STR)}</td>
          <td style="padding:6px">${escHtml(n.MODO)}</td>
          <td style="padding:6px">${escHtml(n.PROVEEDOR)}</td>
          <td style="padding:6px;text-align:right">${fmtMoneda(n.TOTAL)}</td>
        </tr>
      `).join('');
    }
  } catch (err) {
    showMsg('Error consultando notas: ' + err.message);
  }
}

// ==========================================
// CIERRE DE CAJA
// ==========================================
let cierreAuxCargado = false;

let _cierreData = {}; // cache datos cierre actual

async function mostrarCierre(addToHistory = true) {
  cambiarVista('cierre', addToHistory);
  const fi = document.getElementById('cierreFechaInicial');
  const ff = document.getElementById('cierreFechaFinal');
  if (fi && !fi.value) fi.value = hoyISO();
  if (ff && !ff.value) ff.value = hoyISO();
  if (!cierreAuxCargado) {
    try {
      const [cajasRes, usrRes] = await Promise.all([
        api('/cierre/cajas').catch(() => []),
        api('/cierre/usuarios').catch(() => [])
      ]);
      const cajas = (Array.isArray(cajasRes) ? cajasRes : []).map((c) => String(c || '').trim()).filter(Boolean);
      const usuarios = (Array.isArray(usrRes) ? usrRes : []).map((u) => String(u || '').trim()).filter(Boolean);
      const cSel = document.getElementById('cierreCaja');
      const uSel = document.getElementById('cierreUsuario');
      if (cSel) cSel.innerHTML = '<option value="">Todas</option>' + cajas.map((c) => `<option value="${escHtml(c)}">${escHtml(c)}</option>`).join('');
      if (uSel) uSel.innerHTML = '<option value="">Todos</option>' + usuarios.map((u) => `<option value="${escHtml(u)}">${escHtml(u)}</option>`).join('');
      cierreAuxCargado = true;
    } catch (_) {}
  }
}

function cerrarDetallecierre() {
  document.getElementById('cierreDetallePanel').style.display = 'none';
}

function _cierreVerDetalle(tipo) {
  const panel = document.getElementById('cierreDetallePanel');
  const titulo = document.getElementById('cierreDetalleTitulo');
  const contenido = document.getElementById('cierreDetalleContenido');
  if (!panel || !contenido) return;

  const d = _cierreData;
  let label = '';
  let html = '';

  const fmtFechaCorta = (v) => escHtml(String(v ?? '').split(' ')[0].split('T')[0]);

  const mkTbl = (cols, rows, empty = 'Sin registros para este período') => {
    if (!rows || rows.length === 0) return `<p style="color:#64748b;text-align:center;padding:20px">${empty}</p>`;
    const totalCol = cols.find(c => c.isTotal) || cols[cols.length - 1];
    const total = rows.reduce((s, r) => s + (parseFloat(r[totalCol.key]) || 0), 0);
    return `<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:12px">
      <thead style="background:#1e293b;color:#fff"><tr>${cols.map(c => `<th style="padding:7px 10px;text-align:${c.r ? 'right' : 'left'}">${c.label}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r, i) => `<tr style="background:${i % 2 === 0 ? '#f8fafc' : '#fff'}">
        ${cols.map(c => `<td style="padding:5px 10px;border-bottom:1px solid #e2e8f0${c.r ? ';text-align:right;font-weight:600;white-space:nowrap' : ''}${c.red ? ';color:#dc2626' : ''}${c.green ? ';color:#059669' : ''}">${c.fmt ? c.fmt(r[c.key]) : escHtml(String(r[c.key] ?? ''))}</td>`).join('')}
      </tr>`).join('')}</tbody>
      <tfoot><tr style="background:#0f172a;color:#fff">
        <td colspan="${cols.length - 1}" style="padding:7px 10px;text-align:right;font-weight:700">TOTAL</td>
        <td style="padding:7px 10px;text-align:right;font-weight:800;white-space:nowrap">${fmtMoneda(total)}</td>
      </tr></tfoot>
    </table></div>`;
  };

  if (tipo === 'efectivo') {
    label = 'VENTA DE CONTADO — Detalle';
    html = mkTbl(
      [{label:'Factura',key:'NUMERO'},{label:'Fecha',key:'FECHA_T'},{label:'Cliente',key:'VCLIENTE'},{label:'Caja',key:'CAJA'},{label:'Usuario',key:'USUARIO'},{label:'Valor',key:'VALORVENTA',r:true,green:true,fmt:fmtMoneda}],
      d.ventas_efectivo
    );
  } else if (tipo === 'credito') {
    label = 'VENTA CRÉDITO — Detalle';
    html = mkTbl(
      [{label:'Factura',key:'NUMERO'},{label:'Fecha',key:'FECHA_T'},{label:'Cliente',key:'VCLIENTE'},{label:'Caja',key:'CAJA'},{label:'Valor',key:'VALORVENTA',r:true,fmt:fmtMoneda}],
      d.credito
    );
  } else if (tipo === 'devoluciones') {
    label = 'DEVOLUCIONES — Detalle';
    html = `<p style="color:#64748b;padding:20px;text-align:center">Consultar tabla DEVOLUCION directamente en Tablas BD.</p>`;
  } else if (tipo === 'abonos') {
    label = 'PAGO CRÉDITO EFECTIVO (ABONOS) — Detalle';
    html = mkTbl(
      [{label:'Recibo',key:'NUMERO'},{label:'Cliente',key:'CLIENTE'},{label:'Usuario',key:'USUARIO'},{label:'Fecha',key:'FECHA'},{label:'F.Pago',key:'FDEPAGO'},{label:'Valor',key:'VALOR',r:true,green:true,fmt:fmtMoneda}],
      d.abonos
    );
  } else if (tipo === 'otrasformas') {
    label = 'OTRAS FORMAS DE PAGO — Detalle por forma';
    html = mkTbl(
      [{label:'Forma de Pago',key:'FORMA_PAGO'},{label:'Total',key:'TOTAL',r:true,fmt:fmtMoneda}],
      d.otras_formas_detalle
    );
  } else if (tipo === 'gastos') {
    label = 'GASTOS — Detalle';
    html = mkTbl(
      [
        {label:'Descripción',key:'DESCRIPCIONSALIDA'},
        {label:'Valor',key:'VALORSALIDA',r:true,red:true,isTotal:true,fmt:fmtMoneda},
        {label:'Tipo',key:'TIPODEGASTO'},
        {label:'Fecha',key:'FECHA',fmt:fmtFechaCorta},
        {label:'Caja',key:'CAJA'},
        {label:'Usuario',key:'USUARIO'}
      ],
      d.gastos
    );
  } else if (tipo === 'ubicaciones') {
    label = 'VENTA POR UBICACIÓN — Detalle';
    html = mkTbl(
      [{label:'Ubicación',key:'UBICACION'},{label:'Total',key:'col',r:true,green:true,fmt:fmtMoneda}],
      d.ubicaciones
    );
  }

  titulo.textContent = label;
  contenido.innerHTML = html;
  panel.style.display = 'block';
  panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function consultarCierre() {
  const fi = document.getElementById('cierreFechaInicial')?.value || hoyISO();
  const ff = document.getElementById('cierreFechaFinal')?.value || hoyISO();
  const caja = document.getElementById('cierreCaja')?.value || '';
  const usuario = document.getElementById('cierreUsuario')?.value || '';
  const p = new URLSearchParams({ fecha_inicio: fi, fecha_fin: ff });
  if (caja) p.set('caja', caja);
  if (usuario) p.set('usuario', usuario);
  const pBase = new URLSearchParams({ fecha_inicio: fi, fecha_fin: ff });

  cerrarDetallecierre();

  try {
    const [res, efecD, credH, gastosH, otrasD, abonosH, ubicH] = await Promise.all([
      api('/cierre/resumen?' + p.toString()),
      api('/cierre/ventas_efectivo?' + p.toString() + '&detalle=1').catch(() => ({ rows: [] })),
      api('/cierre/credito_historial?' + p.toString()).catch(() => ({ historial: [] })),
      api('/cierre/gastos_historial?' + p.toString()).catch(() => ({ historial: [] })),
      api('/cierre/otras_formas_detalle?' + p.toString()).catch(() => ({ detalle: [] })),
      api('/cierre/abonos_historial?' + p.toString()).catch(() => ({ historial: [] })),
      api('/cierre/ubicaciones?' + p.toString()).catch(() => ({ ubicaciones: [] })),
    ]);

    _cierreData = {
      resumen: res,
      filtros: { fi, ff, caja: caja || 'Todas', usuario: usuario || 'Todos' },
      ventas_efectivo: efecD.rows || [],
      credito: credH.historial || [],
      otras_formas_detalle: otrasD.detalle || [],
      abonos: abonosH.historial || [],
      gastos: gastosH.historial || [],
      ubicaciones: ubicH.ubicaciones || [],
    };
    const btnPdf = document.getElementById('btnImprimirCierrePdf');
    if (btnPdf) btnPdf.disabled = false;

    // Renderizar tabla de filas estilo original
    const tbody = document.getElementById('cierreFilas');
    if (tbody) {
      const filas = [
        { label: 'VENTA DE CONTADO',                    val: res.venta_contado,  tipo: 'efectivo',    bold: false, red: false, verBtn: true  },
        { label: 'VENTA CREDITO',                       val: res.venta_credito,  tipo: 'credito',     bold: false, red: false, verBtn: true  },
        { label: 'DEVOLUCIONES',                        val: res.devoluciones,   tipo: 'devoluciones',bold: false, red: false, verBtn: true  },
        { label: 'PAGO CREDITO EFECTIVO (ABONOS)',      val: res.abonos,         tipo: 'abonos',      bold: false, red: false, verBtn: true  },
        { label: 'OTRAS FORMAS DE PAGO',                val: res.otras_formas,   tipo: 'otrasformas', bold: false, red: false, verBtn: true  },
        { label: 'GASTOS',                              val: res.gastos,         tipo: 'gastos',      bold: false, red: true,  verBtn: true  },
        { label: 'TOTAL VENTA',                         val: res.total_venta,    tipo: null,          bold: true,  red: false, verBtn: false },
        { label: 'DESCUENTO',                           val: res.descuento || 0, tipo: null,          bold: false, red: false, verBtn: false },
        { label: 'TOTAL EFECTIVO',                      val: res.total_efectivo, tipo: null,          bold: true,  red: false, verBtn: false },
        { label: 'VENTA POR UBICACIÓN',                 val: null,               tipo: 'ubicaciones', bold: false, red: false, verBtn: true  },
      ];

      tbody.innerHTML = filas.map((f, i) => `
        <tr style="border-bottom:1px solid #e2e8f0${f.bold ? ';background:#f8fafc' : ''}">
          <td style="padding:12px 16px;font-size:13px;font-weight:${f.bold ? '700' : '500'};color:${f.red ? '#dc2626' : f.bold ? '#0f172a' : '#374151'}">${f.label}</td>
          <td style="padding:12px 16px;text-align:right;font-size:${f.bold ? '15' : '14'}px;font-weight:${f.bold ? '800' : '600'};color:${f.red ? '#dc2626' : f.bold ? '#0f172a' : '#1e293b'}">
            ${f.val !== null ? fmtMoneda(f.val) : '&mdash;'}
          </td>
          <td style="padding:12px 16px;text-align:center;width:70px">
            ${f.verBtn ? `<button class="btn btn-secondary btn-sm" onclick="_cierreVerDetalle('${f.tipo}')" style="padding:4px 10px;font-size:12px">Ver</button>` : ''}
          </td>
        </tr>`).join('');
    }

    document.getElementById('cierreResumenTabla').style.display = 'block';

  } catch (err) {
    showMsg('Error consultando cierre: ' + err.message);
  }
}

function imprimirResumenCierrePdf() {
  if (!_cierreData || !_cierreData.resumen) {
    showMsg('Primero consulta el Cierre Diario para generar el PDF');
    return;
  }

  const r = _cierreData.resumen || {};
  const f = _cierreData.filtros || {};
  const empresa = localStorage.getItem('empresaNombre') || 'ConectorWeb';
  const gastos = _cierreData.gastos || [];
  const otras = _cierreData.otras_formas_detalle || [];
  const ubicas = _cierreData.ubicaciones || [];

  const resumenRows = [
    ['VENTA DE CONTADO', fmtMoneda(r.venta_contado), false, false],
    ['VENTA CREDITO', fmtMoneda(r.venta_credito), false, false],
    ['DEVOLUCIONES', fmtMoneda(r.devoluciones), false, false],
    ['PAGO CREDITO EFECTIVO (ABONOS)', fmtMoneda(r.abonos), false, false],
    ['OTRAS FORMAS DE PAGO', fmtMoneda(r.otras_formas), false, false],
    ['GASTOS', fmtMoneda(r.gastos), false, true],
    ['TOTAL VENTA', fmtMoneda(r.total_venta), true, false],
    ['DESCUENTO', fmtMoneda(r.descuento || 0), false, false],
    ['TOTAL EFECTIVO', fmtMoneda(r.total_efectivo), true, false],
  ];

  const resumenHtml = resumenRows.map(([lbl, val, bold, red]) => `
    <tr class="${bold ? 'row-bold' : ''}">
      <td>${escHtml(lbl)}</td>
      <td class="num ${red ? 'txt-red' : ''}">${escHtml(val)}</td>
    </tr>
  `).join('');

  const gastosTotal = gastos.reduce((s, g) => s + (Number(g.VALORSALIDA) || 0), 0);
  const gastosHtml = gastos.length
    ? gastos.map((g) => `
        <tr>
          <td>${escHtml((g.DESCRIPCIONSALIDA || g.NUMEROGASTO || 'Gasto').toString().trim())}</td>
          <td>${escHtml((g.CAJA || '').toString().trim())}</td>
          <td>${escHtml((g.USUARIO || '').toString().trim())}</td>
          <td class="num txt-red">${fmtMoneda(g.VALORSALIDA || 0)}</td>
        </tr>
      `).join('') + `<tr class="row-bold"><td colspan="3">TOTAL GASTOS</td><td class="num txt-red">${fmtMoneda(gastosTotal)}</td></tr>`
    : '<tr><td colspan="4" class="empty">Sin gastos registrados en el periodo.</td></tr>';

  const otrasTotal = otras.reduce((s, o) => s + (Number(o.TOTAL) || 0), 0);
  const otrasHtml = otras.length
    ? otras.map((o) => `
        <tr>
          <td>${escHtml((o.FORMA_PAGO || 'OTRA').toString().trim())}</td>
          <td class="num">${fmtMoneda(o.TOTAL || 0)}</td>
        </tr>
      `).join('') + `<tr class="row-bold"><td>TOTAL OTRAS FORMAS DE PAGO</td><td class="num">${fmtMoneda(otrasTotal)}</td></tr>`
    : '<tr><td colspan="2" class="empty">Sin otras formas de pago registradas.</td></tr>';

  const ubicaTotal = ubicas.reduce((s, u) => s + (Number(u.col ?? u.TOTAL) || 0), 0);
  const ubicaHtml = ubicas.length
    ? ubicas.map((u) => `
        <tr>
          <td>${escHtml((u.UBICACION || 'SIN UBICACIÓN').toString().trim())}</td>
          <td class="num">${fmtMoneda(u.col ?? u.TOTAL ?? 0)}</td>
        </tr>
      `).join('') + `<tr class="row-bold"><td>TOTAL VENTAS POR UBICACIÓN</td><td class="num">${fmtMoneda(ubicaTotal)}</td></tr>`
    : '<tr><td colspan="2" class="empty">Sin ventas por ubicación registradas.</td></tr>';

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Resumen Cierre Diario - ${escHtml(empresa)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 20px; font-size: 12px; }
    .hdr { border-bottom: 2px solid #0f62fe; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; }
    .hdr h1 { margin: 0 0 4px 0; font-size: 18px; color: #0f62fe; }
    .meta { font-size: 11px; color: #475569; line-height: 1.45; }
    h2 { font-size: 13px; margin: 16px 0 6px 0; color: #1e293b; text-transform: uppercase; letter-spacing: 0.4px; border-left: 4px solid #0f62fe; padding-left: 8px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; }
    th { background: #f1f5f9; font-size: 11px; color: #334155; text-transform: uppercase; }
    .num { text-align: right; white-space: nowrap; }
    .row-bold td { font-weight: 700; background: #f8fafc; border-top: 1.5px solid #cbd5e1; font-size: 12.5px; }
    .txt-red { color: #dc2626; }
    .empty { text-align: center; color: #64748b; padding: 10px; font-style: italic; }
    @media print {
      body { margin: 10mm; }
      @page { size: letter portrait; margin: 10mm; }
    }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <h1>Resumen de Cierre Diario</h1>
      <div class="meta"><strong>${escHtml(empresa)}</strong></div>
    </div>
    <div class="meta" style="text-align:right">
      <div><strong>Periodo:</strong> ${escHtml(f.fi || '')} al ${escHtml(f.ff || '')}</div>
      <div><strong>Caja:</strong> ${escHtml(f.caja || 'Todas')} &nbsp;|&nbsp; <strong>Usuario:</strong> ${escHtml(f.usuario || 'Todos')}</div>
      <div><strong>Generado:</strong> ${escHtml(new Date().toLocaleString('es-CO'))}</div>
    </div>
  </div>

  <h2>Resumen General</h2>
  <table>
    <tbody>${resumenHtml}</tbody>
  </table>

  <h2>Detalle de Gastos</h2>
  <table>
    <thead>
      <tr><th>Concepto / Comprobante</th><th>Caja</th><th>Usuario</th><th class="num">Valor</th></tr>
    </thead>
    <tbody>${gastosHtml}</tbody>
  </table>

  <h2>Otras Formas de Pago</h2>
  <table>
    <thead>
      <tr><th>Forma de Pago</th><th class="num">Total</th></tr>
    </thead>
    <tbody>${otrasHtml}</tbody>
  </table>

  <h2>Ventas por Ubicación</h2>
  <table>
    <thead>
      <tr><th>Ubicación</th><th class="num">Total</th></tr>
    </thead>
    <tbody>${ubicaHtml}</tbody>
  </table>

  <script>
    window.onload = function () { setTimeout(function () { window.print(); }, 250); };
  <\/script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) {
    showMsg('El navegador bloqueó la ventana de impresión. Permite las ventanas emergentes para generar el PDF.');
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}

// ==========================================
// TABLAS HFSQL
// ==========================================
let tablaCols = [];
let tablaEditId = null;

function mostrarTablas(addToHistory = true) {
  cambiarVista('tablas', addToHistory);
}

async function cargarTabla() {
  const nombre = document.getElementById('tablaSelect')?.value || 'ARTICULOS';
  const limit = document.getElementById('limitInput')?.value || 50;
  const offset = document.getElementById('offsetInput')?.value || 0;
  try {
    const res = await api(`/tabla?nombre=${encodeURIComponent(nombre)}&limit=${limit}&offset=${offset}`);
    const rows = res.rows || [];
    const area = document.getElementById('tablaArea');
    if (!area) return;
    if (rows.length === 0) {
      area.innerHTML = '<p style="color:#64748b">Sin registros.</p>';
      return;
    }
    tablaCols = Object.keys(rows[0]);
    area.innerHTML = `
      <div style="overflow-x:auto">
        <table style="width:100%;border-collapse:collapse;font-size:12px">
          <thead style="background:#1e293b;color:#fff">
            <tr>${tablaCols.slice(0, 10).map((c) => `<th style="padding:6px 8px;text-align:left">${escHtml(c)}</th>`).join('')}</tr>
          </thead>
          <tbody>
            ${rows.map((r) => `<tr>${tablaCols.slice(0, 10).map((c) => `<td style="padding:6px 8px;border-bottom:1px solid #e2e8f0">${escHtml(r[c])}</td>`).join('')}</tr>`).join('')}
          </tbody>
        </table>
      </div>
    `;
  } catch (err) {
    showMsg('Error cargando tabla: ' + err.message);
  }
}

function nuevoRegistro() {
  tablaEditId = null;
  document.getElementById('editCard')?.classList.remove('hidden');
}

function cerrarEdicion() {
  document.getElementById('editCard')?.classList.add('hidden');
}

function guardarEdicion() {
  cerrarEdicion();
}

async function mostrarColaPendientes(addToHistory = true) {
  cambiarVista('colaPendientes', addToHistory);
  await cargarColaPendientes();
}

async function cargarColaPendientes() {
  try {
    const res = await api('/config/cola-pendientes');
    const container = document.getElementById('colaPendientesContainer');
    const vacia = document.getElementById('colaPendientesVacia');
    const lista = document.getElementById('colaPendientesLista');

    if (res.total === 0) {
      vacia.classList.remove('hidden');
      lista.classList.add('hidden');
    } else {
      vacia.classList.add('hidden');
      lista.classList.remove('hidden');

      // Intentar obtener el detalle completo si el API lo permite,
      // si solo tenemos resumen, mostramos lo que haya
      if (res.porCaja) {
        container.innerHTML = Object.entries(res.porCaja).map(([caja, count]) => `
          <div style="background:#fff;padding:16px;border-radius:10px;border:1px solid #e2e8f0;box-shadow:0 1px 3px rgba(0,0,0,0.05)">
            <div style="font-size:16px;font-weight:700;color:#0f172a;margin-bottom:8px">Caja: ${escHtml(caja)}</div>
            <div style="font-size:24px;font-weight:800;color:#dc2626">${count}</div>
            <div style="font-size:13px;color:#64748b">operaciones pendientes</div>
          </div>
        `).join('');
      }
    }
  } catch (err) {
    showMsg('Error cargando cola: ' + err.message);
  }
}

async function forzarProcesarCola() {
  try {
    const res = await api('/config/procesar-cola', { method: 'POST' });
    showMsg('Cola procesada: ' + res.message);
    await cargarColaPendientes();
  } catch (err) {
    showMsg('Error procesando cola: ' + err.message);
  }
}
let carteraModo = 'clientes';
let carteraCliTabActual = 'facturas';
let carteraCliCache = null;

function mostrarCartera(addToHistory = true) {
  cambiarVista('cartera', addToHistory);
  carteraTab('clientes');
}

function carteraTab(tab) {
  carteraModo = tab;
  document.getElementById('carteraListaPrincipalView')?.classList.remove('hidden');
  document.getElementById('carteraDetalleClienteView')?.classList.add('hidden');
  document.getElementById('carteraFiltroEstadoBox')?.classList.toggle('hidden', tab !== 'creditos');
  document.getElementById('carteraFiltroFechasBox')?.classList.toggle('hidden', tab === 'clientes');
  consultarCartera();
}

function carteraLimpiarFiltros() {
  document.getElementById('carteraSearch').value = '';
  document.getElementById('carteraFechaIni').value = '';
  document.getElementById('carteraFechaFin').value = '';
  consultarCartera();
}

async function consultarCartera() {
  const p = new URLSearchParams();
  const s = document.getElementById('carteraSearch')?.value.trim();
  const fi = document.getElementById('carteraFechaIni')?.value;
  const ff = document.getElementById('carteraFechaFin')?.value;
  const solo = document.getElementById('carteraSoloSaldo')?.checked;
  const est = document.getElementById('carteraEstado')?.value;
  if (s) p.set('search', s);
  if (fi) p.set('fechaInicio', fi);
  if (ff) p.set('fechaFin', ff);
  if (solo) p.set('soloSaldo', '1');
  if (est && est !== 'todos') p.set('estado', est);

  try {
    const res = await api(`/cartera/${carteraModo}?${p.toString()}`);
    const items = res.items || [];
    const cardsBox = document.getElementById('carteraClientesCardsContainer');
    const tblBox = document.getElementById('carteraTablaContainer');
    document.getElementById('carteraResumen').textContent = `${items.length} registros encontrados`;

    if (carteraModo === 'clientes') {
      cardsBox?.classList.remove('hidden');
      tblBox?.classList.add('hidden');
      if (cardsBox) {
        cardsBox.innerHTML = items.map((c) => `
          <div style="border:1px solid #e2e8f0;border-radius:10px;padding:12px;background:#fff;cursor:pointer" onclick="verEstadoCuentaCliente('${escHtml(c.NOMBRE)}','${escHtml(c.NIT_CEDULA)}')">
            <div style="font-weight:700;color:#0f172a">${escHtml(c.NOMBRE)}</div>
            <div style="font-size:12px;color:#64748b">NIT: ${escHtml(c.NIT_CEDULA)} | Tel: ${escHtml(c.TELEFONO)}</div>
            <div style="font-size:16px;font-weight:800;color:#dc2626;margin-top:6px">Saldo: ${fmtMoneda(c.SALDO)}</div>
          </div>
        `).join('') || '<div style="color:#64748b">Sin clientes con saldo.</div>';
      }
    } else if (carteraModo === 'creditos') {
      cardsBox?.classList.add('hidden');
      tblBox?.classList.remove('hidden');
      document.getElementById('carteraTableHead').innerHTML = '<tr><th>Factura</th><th>Fecha</th><th>Cliente</th><th style="text-align:right">Valor</th><th style="text-align:right">Abono</th><th style="text-align:right">Saldo</th></tr>';
      document.getElementById('carteraTableBody').innerHTML = items.map((r) => `
        <tr>
          <td>${escHtml(r.NUMERO)}</td>
          <td>${escHtml(r.FECHA_STR)}</td>
          <td>${escHtml(r.VCLIENTE)}</td>
          <td style="text-align:right">${fmtMoneda(r.VALORVENTA)}</td>
          <td style="text-align:right">${fmtMoneda(r.ABONO)}</td>
          <td style="text-align:right;font-weight:700;color:#dc2626">${fmtMoneda(r.SALDO)}</td>
        </tr>
      `).join('');
    } else {
      cardsBox?.classList.add('hidden');
      tblBox?.classList.remove('hidden');
      document.getElementById('carteraTableHead').innerHTML = '<tr><th>Recibo</th><th>Factura</th><th>Fecha</th><th>Cliente</th><th style="text-align:right">Valor Abono</th><th>Caja</th></tr>';
      document.getElementById('carteraTableBody').innerHTML = items.map((r) => `
        <tr>
          <td>${escHtml(r.NUMERO_ABONO)}</td>
          <td>${escHtml(r.NUMERO)}</td>
          <td>${escHtml(r.FECHA_STR)}</td>
          <td>${escHtml(r.CLIENTE)}</td>
          <td style="text-align:right;font-weight:700;color:#059669">${fmtMoneda(r.VALOR)}</td>
          <td>${escHtml(r.CAJA)}</td>
        </tr>
      `).join('');
    }
  } catch (err) {
    showMsg('Error consultando cartera: ' + err.message);
  }
}

async function verEstadoCuentaCliente(nombre, nit) {
  try {
    const res = await api(`/cartera/estado-cuenta?cliente=${encodeURIComponent(nombre)}&nit=${encodeURIComponent(nit)}`);
    carteraCliCache = res;
    document.getElementById('carteraListaPrincipalView')?.classList.add('hidden');
    document.getElementById('carteraDetalleClienteView')?.classList.remove('hidden');
    const c = res.cliente || {};
    document.getElementById('carteraClienteInfoCard').innerHTML = `
      <h3 style="margin:0">${escHtml(c.NOMBRE)}</h3>
      <div>NIT: ${escHtml(c.NIT_CEDULA)} | Tel: ${escHtml(c.TELEFONO)} | Saldo Actual: <strong style="color:#dc2626">${fmtMoneda(c.SALDO)}</strong></div>
    `;
    carteraCliTab('facturas');
  } catch (err) {
    showMsg('Error cargando estado de cuenta: ' + err.message);
  }
}

function carteraVolverAListaClientes() {
  document.getElementById('carteraDetalleClienteView')?.classList.add('hidden');
  document.getElementById('carteraListaPrincipalView')?.classList.remove('hidden');
}

function carteraCliTab(tab) {
  carteraCliTabActual = tab;
  if (!carteraCliCache) return;
  const fBox = document.getElementById('carteraCliFacturasContainer');
  const aBox = document.getElementById('carteraCliAbonosContainer');
  fBox?.classList.toggle('hidden', tab !== 'facturas');
  aBox?.classList.toggle('hidden', tab !== 'abonos');
  if (tab === 'facturas' && fBox) {
    fBox.innerHTML = `<table style="width:100%;border-collapse:collapse;font-size:13px">
      <thead><tr><th>Factura</th><th>Fecha</th><th style="text-align:right">Total</th><th style="text-align:right">Saldo</th></tr></thead>
      <tbody>${(carteraCliCache.facturas || []).map((f) => `<tr><td>${escHtml(f.NUMERO)}</td><td>${escHtml(f.FECHA_STR)}</td><td style="text-align:right">${fmtMoneda(f.VALORVENTA)}</td><td style="text-align:right">${fmtMoneda(f.SALDO)}</td></tr>`).join('')}</tbody>
    </table>`;
  } else if (tab === 'abonos' && aBox) {
    aBox.innerHTML = `<table style="width:100%;border-collapse:collapse;font-size:13px">
      <thead><tr><th>Recibo</th><th>Factura</th><th>Fecha</th><th style="text-align:right">Valor</th></tr></thead>
      <tbody>${(carteraCliCache.abonos || []).map((a) => `<tr><td>${escHtml(a.NUMERO_ABONO)}</td><td>${escHtml(a.NUMERO)}</td><td>${escHtml(a.FECHA_STR)}</td><td style="text-align:right">${fmtMoneda(a.VALOR)}</td></tr>`).join('')}</tbody>
    </table>`;
  }
}

// ==========================================
// FACTURAS Y VENTAS
// ==========================================
let facModo = 'facturas';
let facAuxCargado = false;

async function mostrarFacturas(addToHistory = true) {
  cambiarVista('facturas', addToHistory);
  if (!facAuxCargado) {
    try {
      const res = await api('/facturas/auxiliares');
      document.getElementById('facCaja').innerHTML = '<option value="">-- Todas --</option>' + (res.cajas || []).map((c) => `<option value="${escHtml(c)}">${escHtml(c)}</option>`).join('');
      document.getElementById('facUsuario').innerHTML = '<option value="">-- Todos --</option>' + (res.usuarios || []).map((u) => `<option value="${escHtml(u)}">${escHtml(u)}</option>`).join('');
      facAuxCargado = true;
    } catch (_) {}
  }
  consultarFacturas();
}

function facTab(tab) {
  facModo = tab;
  consultarFacturas();
}

function facLimpiarFiltros() {
  document.getElementById('facSearch').value = '';
  document.getElementById('facFechaIni').value = '';
  document.getElementById('facFechaFin').value = '';
  document.getElementById('facCaja').value = '';
  document.getElementById('facUsuario').value = '';
  consultarFacturas();
}

async function consultarFacturas() {
  const p = new URLSearchParams();
  const s = document.getElementById('facSearch')?.value.trim();
  const fi = document.getElementById('facFechaIni')?.value;
  const ff = document.getElementById('facFechaFin')?.value;
  const c = document.getElementById('facCaja')?.value;
  const u = document.getElementById('facUsuario')?.value;
  if (s) p.set('search', s);
  if (fi) p.set('fechaInicio', fi);
  if (ff) p.set('fechaFin', ff);
  if (c) p.set('caja', c);
  if (u) p.set('usuario', u);

  try {
    const endpoint = facModo === 'por-usuario' ? '/facturas/por-usuario' : '/facturas';
    const res = await api(endpoint + '?' + p.toString());
    const items = res.items || [];
    document.getElementById('facResumen').textContent = `${items.length} registros`;
    const head = document.getElementById('facTableHead');
    const body = document.getElementById('facTableBody');

    if (facModo === 'por-usuario') {
      head.innerHTML = '<tr><th>Usuario</th><th>Caja</th><th style="text-align:right">Facturas</th><th style="text-align:right">Total Venta</th><th style="text-align:right">Promedio</th></tr>';
      body.innerHTML = items.map((r) => `
        <tr>
          <td>${escHtml(r.USUARIO)}</td>
          <td>${escHtml(r.CAJA)}</td>
          <td style="text-align:right">${r.CANT_FACTURAS}</td>
          <td style="text-align:right;font-weight:700">${fmtMoneda(r.TOTAL_VENTA)}</td>
          <td style="text-align:right">${fmtMoneda(r.PROMEDIO)}</td>
        </tr>
      `).join('');
    } else {
      head.innerHTML = '<tr><th>Número</th><th>Fecha</th><th>Cliente</th><th>Pago</th><th>Caja</th><th style="text-align:right">Total</th><th style="text-align:center">Ver</th></tr>';
      body.innerHTML = items.map((r) => `
        <tr>
          <td><strong>${escHtml(r.NUMERO)}</strong></td>
          <td>${escHtml(r.FECHA_STR)} ${escHtml(r.HORA_STR)}</td>
          <td>${escHtml(r.VCLIENTE)}</td>
          <td>${escHtml(r.FPAGOEFECTIVO)}</td>
          <td>${escHtml(r.CAJA)}</td>
          <td style="text-align:right;font-weight:700">${fmtMoneda(r.VALORVENTA)}</td>
          <td style="text-align:center"><button type="button" class="btn btn-primary btn-sm" onclick="verDetalleFactura('${escHtml(r.NUMERO)}')">👁️</button></td>
        </tr>
      `).join('');
    }
  } catch (err) {
    showMsg('Error consultando facturas: ' + err.message);
  }
}

async function verDetalleFactura(numero) {
  try {
    const res = await api('/facturas/' + encodeURIComponent(numero));
    const cab = res.cabecera || {};
    document.getElementById('facDetalleTitle').textContent = `Factura ${numero}`;
    document.getElementById('facDetalleCabecera').innerHTML = `
      <strong>Cliente:</strong> ${escHtml(cab.VCLIENTE)} | <strong>Fecha:</strong> ${cab.FECHA_T ? String(cab.FECHA_T).substring(0, 10) : ''} | <strong>Total:</strong> ${fmtMoneda(cab.VALORVENTA)}
    `;
    document.getElementById('facDetalleBody').innerHTML = (res.detalle || []).map((d) => `
      <tr>
        <td>${escHtml(d.DESCRIPCION)}</td>
        <td style="text-align:right">${fmtNum(d.VCANTIDAD)}</td>
        <td style="text-align:right">${fmtMoneda(d.VVALOR)}</td>
        <td style="text-align:right;font-weight:700">${fmtMoneda(d.TOTAL)}</td>
        <td style="text-align:center">${d.TIPOIVA || 0}%</td>
        <td>${escHtml(d.UBICACION)}</td>
      </tr>
    `).join('');
    document.getElementById('modalDetalleFactura')?.classList.remove('hidden');
  } catch (err) {
    showMsg('Error cargando detalle factura: ' + err.message);
  }
}

function cerrarDetalleFactura() {
  document.getElementById('modalDetalleFactura')?.classList.add('hidden');
}

function cerrarDetalle() {
  document.getElementById('detalleModal')?.classList.add('hidden');
}

// ==========================================
// COMPRAS POR PROVEEDOR
// ==========================================
let cpCache = { resumen: [], notas: [] };
let cpModoTab = 'resumen';

function mostrarComprasProveedor(addToHistory = true) {
  cambiarVista('comprasProveedor', addToHistory);
  consultarComprasProveedor();
}

function cpLimpiarFiltros() {
  document.getElementById('cpProveedor').value = '';
  document.getElementById('cpFechaIni').value = '';
  document.getElementById('cpFechaFin').value = '';
  consultarComprasProveedor();
}

async function consultarComprasProveedor() {
  const p = new URLSearchParams();
  const prov = document.getElementById('cpProveedor')?.value.trim();
  const modo = document.getElementById('cpModo')?.value;
  const fi = document.getElementById('cpFechaIni')?.value;
  const ff = document.getElementById('cpFechaFin')?.value;
  if (prov) p.set('proveedor', prov);
  if (modo) p.set('modo', modo);
  if (fi) p.set('fechaInicio', fi);
  if (ff) p.set('fechaFin', ff);

  try {
    const res = await api('/compras-proveedor?' + p.toString());
    cpCache = res;
    cpTab(cpModoTab);
  } catch (err) {
    showMsg('Error consultando compras por proveedor: ' + err.message);
  }
}

function cpTab(tab) {
  cpModoTab = tab;
  const head = document.getElementById('cpTableHead');
  const body = document.getElementById('cpTableBody');
  if (!head || !body) return;

  if (tab === 'resumen') {
    const list = cpCache.resumen || [];
    document.getElementById('cpResumen').textContent = `${list.length} proveedores`;
    head.innerHTML = '<tr><th>Proveedor</th><th style="text-align:right">Notas</th><th style="text-align:right">Base Exenta</th><th style="text-align:right">IVA</th><th style="text-align:right">Total Compras</th></tr>';
    body.innerHTML = list.map((r) => `
      <tr>
        <td><strong>${escHtml(r.PROVEEDOR)}</strong></td>
        <td style="text-align:right">${r.CANT_NOTAS}</td>
        <td style="text-align:right">${fmtMoneda(r.BASE_EXENTA)}</td>
        <td style="text-align:right">${fmtMoneda(r.IVA_5 + r.IVA_19)}</td>
        <td style="text-align:right;font-weight:700">${fmtMoneda(r.TOTAL_COMPRAS)}</td>
      </tr>
    `).join('');
  } else {
    const list = cpCache.notas || [];
    document.getElementById('cpResumen').textContent = `${list.length} notas`;
    head.innerHTML = '<tr><th>Número</th><th>Fecha</th><th>Modo</th><th>Proveedor</th><th style="text-align:right">Total</th></tr>';
    body.innerHTML = list.map((n) => `
      <tr>
        <td>${escHtml(n.NUMERO)}</td>
        <td>${escHtml(n.FECHA_STR)}</td>
        <td>${escHtml(n.MODO)}</td>
        <td>${escHtml(n.PROVEEDOR)}</td>
        <td style="text-align:right;font-weight:700">${fmtMoneda(n.TOTAL)}</td>
      </tr>
    `).join('');
  }
}

// ==========================================
// AUDITORÍA / ELIMINADOS
// ==========================================
let audAuxCargado = false;

async function mostrarAuditoria(addToHistory = true) {
  cambiarVista('auditoria', addToHistory);
  if (!audAuxCargado) {
    try {
      const res = await api('/auditoria/auxiliares');
      document.getElementById('audUsuario').innerHTML = '<option value="">-- Todos --</option>' + (res.usuarios || []).map((u) => `<option value="${escHtml(u)}">${escHtml(u)}</option>`).join('');
      document.getElementById('audCaja').innerHTML = '<option value="">-- Todas --</option>' + (res.cajas || []).map((c) => `<option value="${escHtml(c)}">${escHtml(c)}</option>`).join('');
      audAuxCargado = true;
    } catch (_) {}
  }
  consultarAuditoria();
}

function audLimpiarFiltros() {
  document.getElementById('audSearch').value = '';
  document.getElementById('audFechaIni').value = '';
  document.getElementById('audFechaFin').value = '';
  document.getElementById('audUsuario').value = '';
  document.getElementById('audCaja').value = '';
  consultarAuditoria();
}

async function consultarAuditoria() {
  const p = new URLSearchParams();
  const s = document.getElementById('audSearch')?.value.trim();
  const fi = document.getElementById('audFechaIni')?.value;
  const ff = document.getElementById('audFechaFin')?.value;
  const u = document.getElementById('audUsuario')?.value;
  const c = document.getElementById('audCaja')?.value;
  if (s) p.set('search', s);
  if (fi) p.set('fechaInicio', fi);
  if (ff) p.set('fechaFin', ff);
  if (u) p.set('usuario', u);
  if (c) p.set('caja', c);

  try {
    const res = await api('/auditoria/eliminados?' + p.toString());
    const items = res.items || [];
    document.getElementById('audResumen').textContent = `${items.length} ítems eliminados`;
    document.getElementById('audTableBody').innerHTML = items.map((r) => `
      <tr>
        <td>${escHtml(r.FECHA_STR)}</td>
        <td>${escHtml(r.HORA_STR)}</td>
        <td>${escHtml(r.V_N_FACTURA)}</td>
        <td>${escHtml(r.DESCRIPCION)}</td>
        <td style="text-align:right">${fmtNum(r.VCANTIDAD)}</td>
        <td style="text-align:right">${fmtMoneda(r.VVALOR)}</td>
        <td style="text-align:right;font-weight:700">${fmtMoneda(r.TOTAL)}</td>
        <td>${escHtml(r.V_CLIENTE)}</td>
        <td>${escHtml(r.V_USUARIO)}</td>
        <td>${escHtml(r.V_CAJA)}</td>
      </tr>
    `).join('') || '<tr><td colspan="10" style="text-align:center;padding:14px">Sin registros de auditoría.</td></tr>';
  } catch (err) {
    showMsg('Error consultando auditoría: ' + err.message);
  }
}

// ==========================================
// PWA: SERVICE WORKER E INSTALACIÓN
// ==========================================
let _deferredInstallPrompt = null;

function _actualizarBotonesPwa(visible) {
  ['btnInstalarPwaTopbar', 'btnInstalarPwaLogin'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('hidden', !visible);
  });
}

async function instalarPwa() {
  if (!_deferredInstallPrompt) return;
  _deferredInstallPrompt.prompt();
  try {
    const choice = await _deferredInstallPrompt.userChoice;
    if (choice && choice.outcome === 'accepted') {
      _actualizarBotonesPwa(false);
    }
  } catch (_) {}
  _deferredInstallPrompt = null;
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  _deferredInstallPrompt = e;
  _actualizarBotonesPwa(true);
});

window.addEventListener('appinstalled', () => {
  _deferredInstallPrompt = null;
  _actualizarBotonesPwa(false);
  showMsg('ConectorWeb instalado correctamente en el dispositivo', 'ok');
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('Error registrando Service Worker:', err.message);
    });
  });
}

// ==========================================
// MODO OSCURO Y ESCÁNER DE CÓDIGO DE BARRAS
// ==========================================
function aplicarDarkMode(activo) {
  document.body.classList.toggle('dark-mode', activo);
  const icon = document.getElementById('darkModeIcon');
  if (icon) icon.textContent = activo ? '☀️' : '🌙';
}

function toggleDarkMode() {
  const nuevo = !document.body.classList.contains('dark-mode');
  localStorage.setItem('temaOscuro', nuevo ? '1' : '0');
  aplicarDarkMode(nuevo);
}

let _scanStream = null;
let _scanTimer = null;
let _html5Qr = null;
let _scanTargetId = null;
let _scanOnDetected = null;

function _onCodigoEscaneado(codigo) {
  const clean = String(codigo || '').trim();
  if (!clean) return;
  const inp = _scanTargetId ? document.getElementById(_scanTargetId) : null;
  if (inp) {
    inp.value = clean;
    inp.focus();
  }
  const cb = _scanOnDetected;
  cerrarEscanerCamara();
  if (typeof cb === 'function') cb(clean);
}

async function abrirEscanerCamara(targetInputId, onDetected) {
  _scanTargetId = targetInputId;
  _scanOnDetected = onDetected || null;
  const modal = document.getElementById('modalEscanerCamara');
  const statusEl = document.getElementById('escanerStatus');
  const videoEl = document.getElementById('escanerVideo');
  const html5Box = document.getElementById('escanerHtml5Box');
  if (!modal) return;
  modal.classList.remove('hidden');
  if (statusEl) statusEl.textContent = 'Iniciando cámara...';
  if (html5Box) html5Box.innerHTML = '';

  // Camino 1: BarcodeDetector nativo (Chrome Android / Edge)
  if ('BarcodeDetector' in window && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    try {
      videoEl.style.display = 'block';
      _scanStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
      videoEl.srcObject = _scanStream;
      await videoEl.play();
      if (statusEl) statusEl.textContent = 'Apunta la cámara al código de barras...';
      const detector = new window.BarcodeDetector({
        formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code']
      });
      _scanTimer = setInterval(async () => {
        if (!videoEl || videoEl.readyState < 2) return;
        try {
          const codes = await detector.detect(videoEl);
          if (codes && codes.length > 0 && codes[0].rawValue) {
            _onCodigoEscaneado(codes[0].rawValue);
          }
        } catch (_) {}
      }, 220);
      return;
    } catch (err) {
      // Si falla BarcodeDetector o permisos, intentar fallback o mostrar error
      cerrarEscanerCamara(true);
    }
  }

  // Camino 2: Fallback con html5-qrcode
  try {
    videoEl.style.display = 'none';
    if (!window.Html5Qrcode) {
      if (statusEl) statusEl.textContent = 'Cargando lector...';
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js';
        s.onload = resolve;
        s.onerror = reject;
        document.head.appendChild(s);
      });
    }
    _html5Qr = new window.Html5Qrcode('escanerHtml5Box');
    if (statusEl) statusEl.textContent = 'Apunta la cámara al código de barras...';
    await _html5Qr.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 250, height: 140 } },
      (decodedText) => _onCodigoEscaneado(decodedText),
      () => {}
    );
  } catch (err) {
    if (statusEl) statusEl.textContent = 'No se pudo abrir la cámara. Verifica permisos o usa HTTPS.';
  }
}

function cerrarEscanerCamara(keepModalOpen = false) {
  if (_scanTimer) {
    clearInterval(_scanTimer);
    _scanTimer = null;
  }
  if (_scanStream) {
    _scanStream.getTracks().forEach((t) => t.stop());
    _scanStream = null;
  }
  const videoEl = document.getElementById('escanerVideo');
  if (videoEl) videoEl.srcObject = null;
  if (_html5Qr) {
    try { _html5Qr.stop().then(() => _html5Qr.clear()).catch(() => {}); } catch (_) {}
    _html5Qr = null;
  }
  if (!keepModalOpen) {
    document.getElementById('modalEscanerCamara')?.classList.add('hidden');
  }
}

// ==========================================
// ASISTENTE CHAT DEL SISTEMA
// ==========================================
function toggleChatModal(forceState) {
  const drawer = document.getElementById('chatDrawer');
  if (!drawer) return;
  const shouldOpen = forceState !== undefined ? forceState : drawer.classList.contains('hidden');
  drawer.classList.toggle('hidden', !shouldOpen);
  if (shouldOpen) {
    setTimeout(() => document.getElementById('chatInput')?.focus(), 80);
  }
}

function renderMensajeChat(texto, tipo = 'bot') {
  const box = document.getElementById('chatMessages');
  if (!box) return null;
  const div = document.createElement('div');
  div.className = `chat-msg ${tipo === 'user' ? 'user' : 'bot'}`;
  const safeHtml = escHtml(texto)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br>');
  div.innerHTML = safeHtml;
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
  return div;
}

function preguntarChip(texto) {
  const input = document.getElementById('chatInput');
  if (input) input.value = texto;
  enviarMensajeChat();
}

async function enviarMensajeChat() {
  const input = document.getElementById('chatInput');
  const sendBtn = document.getElementById('chatSendBtn');
  if (!input) return;
  const pregunta = input.value.trim();
  if (!pregunta) return;

  input.value = '';
  renderMensajeChat(pregunta, 'user');

  const typingEl = renderMensajeChat('Consultando...', 'bot');
  if (sendBtn) sendBtn.disabled = true;

  try {
    const res = await api('/chat', {
      method: 'POST',
      body: JSON.stringify({ pregunta }),
      silent: true
    });
    if (typingEl) typingEl.remove();
    renderMensajeChat(res.respuesta || 'Sin respuesta.', 'bot');
  } catch (err) {
    if (typingEl) typingEl.remove();
    renderMensajeChat('⚠️ ' + (err.message || 'No se pudo consultar el asistente.'), 'bot');
  } finally {
    if (sendBtn) sendBtn.disabled = false;
    input.focus();
  }
}

// ==========================================
// ASISTENTE DE VOZ
// ==========================================
let _voiceRecognition = null;
let _voiceListening = false;
let _voiceCommandId = null;

function hablar(texto) {
  if (!('speechSynthesis' in window)) return;
  const utterance = new SpeechSynthesisUtterance(texto);
  utterance.lang = document.getElementById('voiceLang')?.value || 'es-CO';
  utterance.rate = 1.0;
  utterance.pitch = 1.0;
  window.speechSynthesis.speak(utterance);
}

function actualizarEstadoVoz(estado) {
  const dot = document.getElementById('voiceStatusDot');
  const text = document.getElementById('voiceStatusText');
  const btnStart = document.getElementById('btnVoiceStart');
  const btnStop = document.getElementById('btnVoiceStop');
  const icon = document.getElementById('voiceBtnIcon');
  const btnText = document.getElementById('voiceBtnText');

  switch (estado) {
    case 'listening':
      if (dot) { dot.style.background = '#059669'; dot.style.boxShadow = '0 0 8px #059669'; }
      if (text) { text.textContent = 'Escuchando...'; text.style.color = '#059669'; }
      if (btnStart) btnStart.classList.add('hidden');
      if (btnStop) btnStop.classList.remove('hidden');
      break;
    case 'processing':
      if (dot) { dot.style.background = '#f59e0b'; dot.style.boxShadow = '0 0 8px #f59e0b'; }
      if (text) { text.textContent = 'Procesando...'; text.style.color = '#f59e0b'; }
      break;
    case 'error':
      if (dot) { dot.style.background = '#dc2626'; dot.style.boxShadow = 'none'; }
      if (text) { text.textContent = 'Error'; text.style.color = '#dc2626'; }
      if (btnStart) btnStart.classList.remove('hidden');
      if (btnStop) btnStop.classList.add('hidden');
      if (icon) icon.textContent = '🎤';
      if (btnText) btnText.textContent = 'Iniciar';
      break;
    default: // 'idle' or 'disconnected'
      if (dot) { dot.style.background = '#94a3b8'; dot.style.boxShadow = 'none'; }
      if (text) { text.textContent = 'Desconectado'; text.style.color = '#64748b'; }
      if (btnStart) btnStart.classList.remove('hidden');
      if (btnStop) btnStop.classList.add('hidden');
      if (icon) icon.textContent = '🎤';
      if (btnText) btnText.textContent = 'Iniciar';
  }
}

function agregarHistorialVoz(texto, tipo, respuesta = '') {
  const historyEl = document.getElementById('voiceHistory');
  if (!historyEl) return;

  const item = document.createElement('div');
  item.style.cssText = 'padding:10px 12px; border-bottom:1px solid #f1f5f9; display:flex; flex-direction:column; gap:4px';

  const badgeClass = tipo === 'read' ? 'background:#dbeafe;color:#1e40af' :
                     tipo === 'write' ? 'background:#fef3c7;color:#92400e' :
                     'background:#fecaca;color:#991b1b';

  item.innerHTML = `
    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap">
      <span style="font-size:11px; font-weight:700; padding:2px 8px; border-radius:999px; ${badgeClass}">
        ${tipo === 'read' ? '🔵 CONSULTA' : tipo === 'write' ? '🔴 COMANDO' : '⚠️ ERROR'}
      </span>
      <span style="font-size:12px; color:#64748b">${new Date().toLocaleTimeString()}</span>
    </div>
    <div style="font-size:13px; color:#0f172a; font-family:monospace; white-space:pre-wrap">${escHtml(texto)}</div>
    ${respuesta ? `<div style="font-size:12px; color:#059669; margin-top:2px">${escHtml(respuesta)}</div>` : ''}
  `;

  if (historyEl.firstChild && historyEl.firstChild.textContent.includes('Sin comandos')) {
    historyEl.innerHTML = '';
  }
  historyEl.insertBefore(item, historyEl.firstChild);

  // Limitar a 50 items
  while (historyEl.children.length > 50) historyEl.removeChild(historyEl.lastChild);
}

function limpiarHistorialVoz() {
  const historyEl = document.getElementById('voiceHistory');
  if (historyEl) {
    historyEl.innerHTML = '<div style="padding:20px; text-align:center; color:#94a3b8; font-size:13px">Sin comandos aún. Presiona "Iniciar" y habla.</div>';
  }
}

function mostrarConfirmacionVoz(data) {
  const panel = document.getElementById('voiceConfirmPanel');
  const dangerBadge = document.getElementById('voiceConfirmDanger');
  const preview = document.getElementById('voiceConfirmPreview');
  const cajasCount = document.getElementById('voiceConfirmCajasCount');
  const cajasList = document.getElementById('voiceConfirmCajasList');
  const btnExecute = document.getElementById('btnVoiceConfirmExecute');
  const btnText = document.getElementById('voiceConfirmExecuteText');

  if (!panel) return;

  _voiceCommandId = data.commandId;

  // Mostrar/ocultar badge de alto riesgo
  if (dangerBadge) {
    dangerBadge.classList.toggle('hidden', data.dangerLevel !== 'HIGH');
  }

  // Preview
  if (preview) preview.textContent = data.preview;

  // Cajas afectadas
  const cajas = data.affectedCajas || [];
  if (cajasCount) cajasCount.textContent = cajas.length;
  if (cajasList) {
    cajasList.innerHTML = cajas.map(c => `<li>${escHtml(c)}</li>`).join('');
  }

  // Texto del botón según riesgo
  if (btnText) {
    btnText.textContent = data.dangerLevel === 'HIGH'
      ? '⚠️ SÍ, ANULAR EN TODAS LAS CAJAS'
      : 'Sí, Ejecutar en Todas las Cajas';
  }
  if (btnExecute) {
    btnExecute.className = 'btn ' + (data.dangerLevel === 'HIGH' ? 'btn-danger' : 'btn-primary');
  }

  panel.classList.remove('hidden');
  panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function cerrarConfirmacionVoz() {
  const panel = document.getElementById('voiceConfirmPanel');
  if (panel) panel.classList.add('hidden');
  _voiceCommandId = null;
}

async function ejecutarComandoVozConfirmado() {
  if (!_voiceCommandId) return;

  const panel = document.getElementById('voiceConfirmPanel');
  const btnExecute = document.getElementById('btnVoiceConfirmExecute');

  if (btnExecute) {
    btnExecute.disabled = true;
    btnExecute.textContent = 'Ejecutando...';
  }

  try {
    const res = await api('/voice/confirm', {
      method: 'POST',
      body: JSON.stringify({ commandId: _voiceCommandId, confirmed: true })
    });

    if (res.success) {
      agregarHistorialVoz(
        `EJECUTADO: ${res.spoken || 'Operación completada'}`,
        'write',
        `✅ ${res.synced?.length || 0 + 1} cajas sincronizadas${res.pending?.length ? `, ${res.pending.length} pendientes` : ''}`
      );
      hablar(res.spoken || 'Operación completada exitosamente');
    } else {
      agregarHistorialVoz(`ERROR: ${res.error || 'Error desconocido'}`, 'error');
      hablar('Hubo un error al ejecutar el comando');
    }
  } catch (err) {
    agregarHistorialVoz(`ERROR: ${err.message}`, 'error');
    hablar('Error de conexión al ejecutar');
  } finally {
    cerrarConfirmacionVoz();
    if (btnExecute) {
      btnExecute.disabled = false;
      btnExecute.textContent = 'Sí, Ejecutar en Todas las Cajas';
    }
    actualizarEstadoVoz('idle');
  }
}

async function procesarComandoVoz(texto) {
  if (!texto || !texto.trim()) return;

  const textoLimpio = texto.trim();
  agregarHistorialVoz(textoLimpio, 'read', '⏳ Procesando...');

  actualizarEstadoVoz('processing');

  try {
    // Primero intentar como READ (query)
    const resQuery = await api('/voice/query', {
      method: 'POST',
      body: JSON.stringify({ text: textoLimpio }),
      silent: true
    });

    if (resQuery.type === 'query' && resQuery.data) {
      // Es una consulta de lectura
      agregarHistorialVoz(textoLimpio, 'read', resQuery.spoken || 'Consulta completada');
      if (resQuery.spoken) hablar(resQuery.spoken);
      actualizarEstadoVoz('idle');
      return;
    }

    if (resQuery.type === 'unknown') {
      // No se entendió, intentar como comando WRITE
      const resCmd = await api('/voice/command', {
        method: 'POST',
        body: JSON.stringify({ text: textoLimpio }),
        silent: true
      });

      if (resCmd.type === 'command') {
        // Es un comando de escritura - mostrar confirmación
        agregarHistorialVoz(textoLimpio, 'write', `⏳ Esperando confirmación... ${resCmd.spoken || ''}`);
        if (resCmd.spoken) hablar(resCmd.spoken);
        mostrarConfirmacionVoz(resCmd);
        actualizarEstadoVoz('idle');
        return;
      }

      if (resCmd.type === 'validation_error') {
        agregarHistorialVoz(textoLimpio, 'error', `❌ ${resCmd.error}`);
        if (resCmd.spoken) hablar(resCmd.spoken);
        actualizarEstadoVoz('idle');
        return;
      }

      if (resCmd.type === 'unknown') {
        agregarHistorialVoz(textoLimpio, 'error', '❓ No entendí el comando. Intenta otra forma.');
        hablar('No entendí el comando. Intenta otra forma.');
        actualizarEstadoVoz('idle');
        return;
      }
    }

    // Error o tipo inesperado
    agregarHistorialVoz(textoLimpio, 'error', `❌ ${resQuery.error || 'Error inesperado'}`);
    actualizarEstadoVoz('idle');

  } catch (err) {
    console.error('[Voice] Error:', err);
    agregarHistorialVoz(textoLimpio, 'error', `❌ ${err.message}`);
    hablar('Error de conexión con el servidor');
    actualizarEstadoVoz('error');
  }
}

function iniciarVoz() {
  if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
    showMsg('Tu navegador no soporta reconocimiento de voz. Usa Chrome o Edge.', 'error');
    return;
  }

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  _voiceRecognition = new SpeechRecognition();

  const lang = document.getElementById('voiceLang')?.value || 'es-CO';
  _voiceRecognition.lang = lang;
  _voiceRecognition.continuous = false;
  _voiceRecognition.interimResults = true;
  _voiceRecognition.maxAlternatives = 1;

  _voiceRecognition.onstart = () => {
    _voiceListening = true;
    actualizarEstadoVoz('listening');
  };

  _voiceRecognition.onresult = (event) => {
    const last = event.results.length - 1;
    const transcript = event.results[last][0].transcript;

    if (event.results[last].isFinal) {
      _voiceRecognition.stop();
      procesarComandoVoz(transcript);
    }
  };

  _voiceRecognition.onerror = (event) => {
    console.error('[Voice] Recognition error:', event.error);
    _voiceListening = false;
    if (event.error === 'no-speech') {
      actualizarEstadoVoz('idle');
      hablar('No se detectó voz. Intenta de nuevo.');
    } else if (event.error === 'not-allowed') {
      actualizarEstadoVoz('error');
      showMsg('Permiso de micrófono denegado. Actívalo en la configuración del navegador.', 'error');
    } else {
      actualizarEstadoVoz('error');
    }
  };

  _voiceRecognition.onend = () => {
    if (_voiceListening) {
      // Si terminó sin resultado final, volver a idle
      _voiceListening = false;
      actualizarEstadoVoz('idle');
    }
  };

  try {
    _voiceRecognition.start();
  } catch (err) {
    console.error('[Voice] Start error:', err);
    actualizarEstadoVoz('error');
  }
}

function detenerVoz() {
  if (_voiceRecognition) {
    _voiceRecognition.stop();
    _voiceListening = false;
  }
  actualizarEstadoVoz('idle');
}

function mostrarVoice(addToHistory = true) {
  cambiarVista('voice', addToHistory);

  // Verificar soporte de SpeechRecognition
  const hasSupport = 'webkitSpeechRecognition' in window || 'SpeechRecognition' in window;
  const statusText = document.getElementById('voiceStatusText');
  const statusDot = document.getElementById('voiceStatusDot');
  const btnStart = document.getElementById('btnVoiceStart');

  if (!hasSupport) {
    if (statusText) { statusText.textContent = 'No soportado'; statusText.style.color = '#dc2626'; }
    if (statusDot) { statusDot.style.background = '#dc2626'; }
    if (btnStart) { btnStart.disabled = true; btnStart.title = 'Tu navegador no soporta SpeechRecognition'; }
    showMsg('Tu navegador no soporta reconocimiento de voz. Usa Chrome, Edge o Safari.', 'error');
  } else {
    actualizarEstadoVoz('idle');
  }
}

// ==========================================
// INICIALIZACIÓN
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  // Capturar credenciales si viene redirigido desde el portal central
  const urlParams = new URLSearchParams(window.location.search);
  const qToken = urlParams.get('auth_token');
  if (qToken) {
    localStorage.setItem('token', qToken);
    localStorage.setItem('usuario', urlParams.get('usr') || 'Usuario');
    localStorage.setItem('empresaId', urlParams.get('emp') || 'default');
    localStorage.setItem('empresaNombre', urlParams.get('emp_nom') || 'Empresa');
    // Limpiar la URL del navegador sin recargar
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  aplicarDarkMode(localStorage.getItem('temaOscuro') === '1');
  setAuthUI();
  const loginForm = document.getElementById('loginForm');
  if (loginForm) {
    loginForm.addEventListener('submit', (e) => {
      e.preventDefault();
      login();
    });
  }
  verificarEstadoDbLogin();
  cargarListaEmpresasLogin();
  if (localStorage.getItem('token')) {
    mostrarInicio(false);
  }
});
