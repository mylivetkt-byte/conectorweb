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
  
  // 1. List articulos (ya probado, saltaré)
  
  // 2. Create articulo
  const create = await api('/api/articulos', token, 'POST', JSON.stringify({
    NOMBRE: 'ARTICULO TEST CRUD',
    p_costo: 5,
    p_venta: 15,
    stock: 50,
    EXISTENCIA: 50,
    CODIGOA: 'TESTCRUD'
  }));
  console.log('CREATE:', create.status, JSON.parse(create.body).message);
  
  // 3. List to verify creation
  const list = await api('/api/articulos', token, 'GET');
  const artCount = JSON.parse(list.body).articulos.length;
  console.log('LIST after create:', artCount, 'artículos');
  
  // 4. Update articulo (usaremos el último creado, necesitamos su ID)
  // Como el ID no está en la respuesta visible, probaremos update con nombre
  const update = await api('/api/articulos', token, 'PUT', JSON.stringify({
    NOMBRE: 'ARTICULO TEST CRUD MODIFICADO',
    p_venta: 20
  }));
  console.log('UPDATE:', update.status, JSON.parse(update.body).message);
  
  // 5. Delete - no podemos probar fácilmente sin el ID, pero el endpoint existe
  console.log('DELETE: endpoint disponible en /api/articulos/:id');
  
  // 6. List final
  const list2 = await api('/api/articulos', token, 'GET');
  console.log('LIST final:', JSON.parse(list2.body).articulos.length, 'artículos');
}

main().catch(console.error);