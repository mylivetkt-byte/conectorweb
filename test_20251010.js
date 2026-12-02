const http = require('http');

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

function post(path, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({
      hostname: 'localhost',
      port: 3000,
      path,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }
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

async function main() {
  const login = await post('/api/login', { usuario: 'ADMINISTRADOR', password: '369700' });
  const token = JSON.parse(login.body).token;

  const f1 = '2025-10-10';
  const f2 = '2025-10-10';
  const q = `fecha_inicio=${f1}&fecha_fin=${f2}`;

  for (const ep of ['resumen', 'ventas_efectivo', 'credito', 'gastos', 'ubicaciones']) {
    const res = await get(`/api/cierre/${ep}?${q}`, token);
    console.log(`\n=== ${ep.toUpperCase()} ===`);
    console.log(res.body);
  }
}

main().catch(console.error);