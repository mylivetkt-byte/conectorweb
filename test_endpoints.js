const http = require('http');

function api(path, token, method, body) {
  return new Promise((resolve, reject) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const req = http.request({
      hostname: 'localhost',
      port: 3000,
      path: path,
      method: method,
      headers: headers
    }, res => {
      let chunks = '';
      res.on('data', c => chunks += c);
      res.on('end', () => resolve({ status: res.statusCode, body: chunks }));
    });
    req.on('error', reject);
    if (method === 'POST') {
      req.write(body);
    }
    req.end();
  });
}

async function main() {
  const token = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIiwidXN1YXJpbyI6IkFETUlOSVNUUkFET1IiLCJyb2wiOiJ1c2VyIiwiaWF0IjoxNzk1NDg5NDkyLCJleHAiOjE3OTU1NzU4OTJ9.hOCH_gXAisYwAAB97EdHASmwlam2ooVzFyc7Hq11ZF0';
  
  // Probar diferentes endpoints
  const endpoints = [
    '/api/articulos',
    '/api/articulos/',
    '/api/salud',
    '/api/db-status'
  ];
  
  for (const ep of endpoints) {
    const r = await api(ep, token, 'GET');
    console.log(`/${ep}: status=${r.status} body=${r.body.substring(0, 80)}`);
  }
}

main().catch(console.error);