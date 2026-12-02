const odbc = require('odbc');
const connectionString = 'DRIVER={HFSQL};Server Name=127.0.0.1;Server Port=4900;Database=SUPER OLIMPICO;UID=admin;PWD=1234; IntegrityCheck=1';

odbc.connect(connectionString, (err, connection) => {
  if (err) { console.log('ERROR:', err.message); process.exit(1); }
  const queries = [
    ['MEDIOPAGO2 estructura', `SELECT * FROM MEDIOPAGO2`],
    ['transaccion FPAGOEFECTIVO distintos', `SELECT DISTINCT FPAGOEFECTIVO FROM transaccion`],
    ['transaccion otros FPAGO en rango', `SELECT FPAGOEFECTIVO, SUM(VALORVENTA) AS col FROM transaccion WHERE FECHA_T >= '2025-10-10' AND FECHA_T < '2025-10-11' AND FPAGOEFECTIVO <> 'EFECTIVO' AND FPAGOEFECTIVO <> 'CREDITO' GROUP BY FPAGOEFECTIVO`],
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