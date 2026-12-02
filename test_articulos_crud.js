const http = require('http');

function api(path, token, method = 'GET', body = null) {
  return new Promise((resolve, reject) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const data = body ? JSON.stringify(body) : null;
    if (data) headers['Content-Length'] = Buffer.byteLength(data);

    const req = http.request({
      hostname: 'localhost',
      port: 3000,
      path: path,
      method: method,
      headers: headers
    }, res => {
      let chunks = '';
      res.on('data', c => chunks += c);
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(chunks); } catch (e) { json = chunks; }
        resolve({ status: res.statusCode, body: json });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function main() {
  console.log('--- TEST COMPLETO CRUD ARTÍCULOS ---');

  // 1. Iniciar Sesión
  console.log('1. Autenticando con usuario ADMINISTRADOR...');
  const loginRes = await api('/api/login', null, 'POST', { usuario: 'ADMINISTRADOR', password: '369700' });
  console.log('Respuesta Login HTTP:', loginRes.status, loginRes.body.ok ? 'OK' : 'FAIL');
  const token = loginRes.body.token;
  if (!token) throw new Error('No se obtuvo token de sesión');

  // 2. Auxiliares (Ubicaciones y Proveedores)
  console.log('\n2. Consultando auxiliares /api/articulos/aux...');
  const auxRes = await api('/api/articulos/aux', token);
  console.log('Auxiliares HTTP:', auxRes.status, 'Ubicaciones:', auxRes.body.ubicaciones ? auxRes.body.ubicaciones.length : 0);

  // 3. Siguiente Código
  console.log('\n3. Consultando siguiente código correlativo...');
  const sigRes = await api('/api/articulos/siguiente-codigo', token);
  console.log('Siguiente Código HTTP:', sigRes.status, 'Siguiente:', sigRes.body.siguiente);
  const nextCode = sigRes.body.siguiente || '9999';

  // 4. Crear Artículo (POST)
  console.log(`\n4. Creando artículo de prueba con código ${nextCode}...`);
  const postData = {
    CODIGOA: nextCode,
    CODDIBAL: nextCode,
    BARRAS: '7701234567890',
    NOMBRE: 'ARTICULO TEST WINDEV CRUD',
    proveedor: 'PROVEEDOR GENERAL',
    COMPRA: 5000,
    VENTA1: 8500,
    EXISTENCIA: 25,
    IMPTO: 19,
    DTO: 5,
    UTILIDAD: 70,
    TOTAL: 3500,
    UBICA: 'ASEO',
    descripcion: 'CAJA X 12 UNID',
    REFERENCIA: 101,
    PROMOCION: 1,
    p_costo: 3,
    p_venta: 7500,
    UNIDAD: 1,
    PESADO: 0,
    DIBAL: 0
  };
  const createRes = await api('/api/articulos', token, 'POST', postData);
  console.log('Crear Artículo HTTP:', createRes.status, createRes.body.message);

  // 5. Listar y verificar creación
  console.log('\n5. Listando artículos para verificar que se guardó...');
  const listRes = await api('/api/articulos?q=' + encodeURIComponent('ARTICULO TEST WINDEV'), token);
  const items = listRes.body.articulos || [];
  console.log('Artículos encontrados con búsqueda:', items.length);
  const creado = items.find(a => a.CODIGOA === nextCode);
  if (!creado) {
    throw new Error('El artículo recién creado no fue encontrado en la búsqueda');
  }
  console.log('Artículo verificado:', {
    ACODIGO: creado.ACODIGO,
    CODIGOA: creado.CODIGOA,
    NOMBRE: creado.NOMBRE,
    VENTA1: creado.VENTA1,
    PROMOCION: creado.PROMOCION
  });

  const acodigo = creado.ACODIGO || creado.ID;

  // 6. Modificar Artículo (PUT)
  console.log(`\n6. Modificando artículo (ACODIGO: ${acodigo})...`);
  const putData = {
    ACODIGO: acodigo,
    NOMBRE: 'ARTICULO TEST WINDEV MODIFICADO',
    VENTA1: 9900,
    COMPRA: 5500,
    EXISTENCIA: 30,
    PROMOCION: 0,
    p_costo: 0,
    p_venta: 0
  };
  const updateRes = await api('/api/articulos', token, 'PUT', putData);
  console.log('Modificar Artículo HTTP:', updateRes.status, updateRes.body.message);

  // 7. Verificar modificación
  console.log('\n7. Verificando datos modificados...');
  const verifyRes = await api('/api/articulos?q=' + encodeURIComponent(nextCode), token);
  const modificado = (verifyRes.body.articulos || []).find(a => a.CODIGOA === nextCode);
  console.log('Resultado modificado:', {
    NOMBRE: modificado.NOMBRE,
    VENTA1: modificado.VENTA1,
    EXISTENCIA: modificado.EXISTENCIA,
    PROMOCION: modificado.PROMOCION
  });

  // 8. Eliminar Artículo (DELETE)
  console.log(`\n8. Eliminando artículo de prueba (ACODIGO: ${acodigo})...`);
  const deleteRes = await api('/api/articulos/' + acodigo, token, 'DELETE');
  console.log('Eliminar Artículo HTTP:', deleteRes.status, deleteRes.body.message);

  // 9. Verificar eliminación
  console.log('\n9. Verificando que ya no exista...');
  const finalListRes = await api('/api/articulos?q=' + encodeURIComponent(nextCode), token);
  const finalItems = finalListRes.body.articulos || [];
  console.log('Elementos restantes con código de prueba:', finalItems.length);
  if (finalItems.length === 0) {
    console.log('\n>>> ¡TODAS LAS PRUEBAS DEL CRUD PASARON CON ÉXITO! <<<');
  } else {
    console.warn('Advertencia: El artículo aún aparece en la lista.');
  }
}

main().catch(err => {
  console.error('\nERROR EN PRUEBAS:', err);
  process.exit(1);
});
