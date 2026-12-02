const http = require('http');

const token = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIiwidXN1YXJpbyI6IkFETUlOSVNUUkFET1IiLCJyb2wiOiJ1c2VyIiwiaWF0IjoxNzk1NDg5NDkyLCJleHAiOjE3OTU1NzU4OTJ9.hOCH_gXAisYwAAB97EdHASmwlam2ooVzFyc7Hq11ZF0';

const options = {
  hostname: 'localhost',
  port: 3000,
  path: '/api/cierre/resumen?fecha_inicio=2025-10-10&fecha_fin=2025-10-10',
  method: 'GET',
  headers: { 'Authorization': 'Bearer ' + token }
};

const req = http.request(options, res => {
  let d = '';
  res.on('data', c => d += c);
  res.on('end', () => {
    console.log('status:', res.statusCode);
    console.log('body:', d.substring(0, 200));
  });
});

req.end();