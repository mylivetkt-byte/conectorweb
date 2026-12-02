const http = require('http');

function hacerRequest(urlPath) {
  return new Promise((resolve, reject) => {
    const opciones = {
      hostname: 'localhost',
      port: 3000,
      path: urlPath,
      method: 'GET'
    };
    const req = http.request(opciones, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(data));
    });
    req.on('error', reject);
    req.end();
  });
}

;(async () => {
  try {
    const d1 = await hacerRequest('/api/cierre/resumen?fecha_inicio=2025-08-01&fecha_fin=2025-08-07');
    console.log('Rango 2025-08-01 a 2025-08-07:');
    console.log(d1);
    const d2 = await hacerRequest('/api/cierre/resumen?fecha_inicio=2024-01-01&fecha_fin=2025-12-31');
    console.log('Rango 2024-01-01 a 2025-12-31:');
    console.log(d2);
  } catch(e) {
    console.log('Error:', e.message);
  }
})();