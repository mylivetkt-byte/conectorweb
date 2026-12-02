const odbc = require('odbc');
const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO;UID=admin;PWD=1234; IntegrityCheck=1';

odbc.connect(connectionString, (err, connection) => {
  if (err) { console.log('ERROR:', err.message); process.exit(1); }
  
  const queries = [
    'SELECT * FROM NOTADEINVENTARIO LIMIT 1',
    'SELECT * FROM INVENTARIO LIMIT 1',
    'SELECT * FROM ARTICULOS LIMIT 1',
    'SELECT * FROM TABLA_NOTADEINVENTARIO LIMIT 1'
  ];
  
  let i = 0;
  function next() {
    if (i >= queries.length) { connection.close(); return; }
    connection.query(queries[i], (e, r) => {
      const rows = Array.isArray(r) ? r : (r && r.rows) || [];
      const safe = rows.map(x => { const o = {}; for (const k of Object.keys(x)) o[k] = typeof x[k] === 'bigint' ? x[k].toString() : x[k]; return o; });
      console.log('\n=== Tabla', queries[i], '===', JSON.stringify(safe));
      i++;
      next();
    });
  }
  next();
});