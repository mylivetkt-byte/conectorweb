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
  // 1. Login fresco
  const login = await api('/api/login', '', 'POST', JSON.stringify({ usuario: 'ADMINISTRADOR', password: '369700' }));
  const token = JSON.parse(login.body).token;
  console.log('Token obtenido:', token.substring(0, 20) + '...');
  
  // 2. Probar articulos sin token (debería dar token requerido)
  const noToken = await api('/api/articulos', '', 'GET');
  console.log('Sin token:', noToken.body.substring(0, 50));
  
  // 3. Probar articulos con token
  const withToken = await api('/api/articulos', token, 'GET');
  console.log('Con token:', withToken.body.substring(0, 100));
}

main().catch(console.error);