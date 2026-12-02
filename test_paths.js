const http = require('http');
const token = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIiwidXN1YXJpbyI6IkFETUlOSVNUUkFET1IiLCJyb2wiOiJ1c2VyIiwiaWF0IjoxNzk1NDg5NDkyLCJleHAiOjE3OTU1NzU4OTJ9.hOCH_gXAisYwAAB97EdHASmwlam2ooVzFyc7Hq11ZF0';

const paths = ['/api/articulos', '/api/', '/api/tablas', '/api/cierre/resumen'];
for (const p of paths) {
  const opts = { hostname: 'localhost', port: 3000, path: p, method: 'GET', headers: { 'Authorization': 'Bearer ' + token } };
  const req = http.request(opts, res => {
    let d = '';
    res.on('data', c => d += c);
    res.on('end', () => console.log(p + ': status=' + res.statusCode + ' body=' + d.substring(0, 50)));
  });
  req.end();
}