const http = require('http');
http.get('http://localhost:3000/api/cierre/resumen?fecha_inicio=2024-01-01&fecha_fin=2025-12-31', (res) => {
  let data = '';
  res.on('data', c => data += c);
  res.on('end', () => {
    try {
      const d = JSON.parse(data);
      console.log('venta_contado:', d.venta_contado);
      console.log('venta_credito:', d.venta_credito);
      console.log('abonos:', d.abonos);
      console.log('gastos:', d.gastos);
      console.log('devoluciones:', d.devoluciones);
      console.log('otras_formas:', d.otras_formas);
      console.log('descuento:', d.descuento);
      console.log('---');
      console.log('total_venta:', d.total_venta);
      console.log('total_efectivo:', d.total_efectivo);
    } catch (e) {
      console.log('RAW:', data);
    }
  });
}).on('error', e => console.log('ERR:', e.message));
