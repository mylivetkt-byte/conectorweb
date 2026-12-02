const http = require('http');

function request(opciones, body) {
  return new Promise((resolve, reject) => {
    const req = http.request(opciones, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

;(async () => {
  // 1. Login
  const loginBody = JSON.stringify({ usuario: 'ADMINISTRADOR', password: '1234' });
  const login = await request({
    hostname: 'localhost', port: 3000, path: '/api/login', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(loginBody) }
  }, loginBody);
  console.log('LOGIN status:', login.status);
  const loginData = JSON.parse(login.body);
  if (!loginData.token) { console.log('No token:', login.body); process.exit(1); }
  const token = loginData.token;
  console.log('Token OK\n');

  // 2. Resumen con token
  const paths = [
    '/api/cierre/resumen?fecha_inicio=2025-08-01&fecha_fin=2025-08-07',
    '/api/cierre/resumen?fecha_inicio=2024-01-01&fecha_fin=2025-12-31',
  ];
  for (const p of paths) {
    const r = await request({
      hostname: 'localhost', port: 3000, path: p, method: 'GET',
      headers: { 'Authorization': 'Bearer ' + token }
    });
    console.log('---', p);
    console.log(r.status, r.body);
  }

  // 3. Ubicaciones
  const ub = await request({
    hostname: 'localhost', port: 3000, path: '/api/cierre/ubicaciones?fecha_inicio=2025-08-01&fecha_fin=2025-08-07', method: 'GET',
    headers: { 'Authorization': 'Bearer ' + token }
  });
  console.log('\n--- UBICACIONES');
  console.log(ub.status, ub.body);
})();