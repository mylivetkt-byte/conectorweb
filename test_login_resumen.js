const http = require('http');

function post(path, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({
      hostname: 'localhost',
      port: 3000,
      path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data)
      }
    }, res => {
      let chunks = '';
      res.on('data', c => chunks += c);
      res.on('end', () => resolve({ status: res.statusCode, body: chunks }));
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

function get(path, token) {
  return new Promise((resolve, reject) => {
    const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
    const req = http.request({
      hostname: 'localhost',
      port: 3000,
      path,
      method: 'GET',
      headers
    }, res => {
      let chunks = '';
      res.on('data', c => chunks += c);
      res.on('end', () => resolve({ status: res.statusCode, body: chunks }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function main() {
  // 1. Login
  const login = await post('/api/login', { usuario: 'ADMINISTRADOR', password: '369700' });
  console.log('LOGIN:', login.status, login.body);
  let token = null;
  if (login.status === 200) {
    const j = JSON.parse(login.body);
    token = j.token;
    console.log('TOKEN OK');
  }

  // 2. Resumen con rango que tiene datos (2025-08-05 a 2025-08-07)
  if (token) {
    const res = await get('/api/cierre/resumen?fecha_inicio=2025-08-05&fecha_fin=2025-08-07', token);
    console.log('\nRESUMEN:', res.status, res.body);
  }

  // 3. Ventas efectivo
  if (token) {
    const res = await get('/api/cierre/ventas_efectivo?fecha_inicio=2025-08-05&fecha_fin=2025-08-07', token);
    console.log('\nVENTAS EFECTIVO:', res.status, res.body);
  }

  // 4. Credito
  if (token) {
    const res = await get('/api/cierre/credito?fecha_inicio=2025-08-05&fecha_fin=2025-08-07', token);
    console.log('\nCREDITO:', res.status, res.body);
  }

  // 5. Gastos
  if (token) {
    const res = await get('/api/cierre/gastos?fecha_inicio=2025-08-05&fecha_fin=2025-08-07', token);
    console.log('\nGASTOS:', res.status, res.body);
  }

  // 6. Ubicaciones
  if (token) {
    const res = await get('/api/cierre/ubicaciones?fecha_inicio=2025-08-05&fecha_fin=2025-08-07', token);
    console.log('\nUBICACIONES:', res.status, res.body);
  }
}

main().catch(console.error);