const odbc = require('odbc');
const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO;UID=admin;PWD=1234; IntegrityCheck=1';

odbc.connect(connectionString, (err, connection) => {
  if (err) { console.log('ERROR:', err.message); process.exit(1); }
  const queries = [
    ['gastos FECHA', `SELECT FECHA FROM gastos`],
    ['ABO_CLI FECHA', `SELECT FECHA FROM ABO_CLI`],
    ['MEDIOPAGO2 FECHA', `SELECT FECHA FROM MEDIOPAGO2`],
    ['DEVOLUCION FECHA_T', `SELECT FECHA_T FROM DEVOLUCION`],
    ['CREDITO FECHA_T', `SELECT FECHA_T FROM CREDITO`],
  ];
  let i = 0;
  function next() {
    if (i >= queries.length) { connection.close(); return; }
    const [label, sql] = queries[i++];
    connection.query(sql, (e, r) => {
      const rows = Array.isArray(r) ? r : (r && r.rows) || [];
      const safe = rows.map(x => { const o = {}; for (const k of Object.keys(x)) o[k] = typeof x[k] === 'bigint' ? x[k].toString() : x[k]; return o; });
      console.log(`\n=== ${label} ===`, JSON.stringify(safe));
      next();
    });
  }
  next();
});