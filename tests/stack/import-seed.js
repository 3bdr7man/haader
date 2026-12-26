// بيانات وملفات مصطنعة لاختبارات الاستيراد. تحتاج xlsx في NODE_PATH.
const S = require('./terms-seed'), { sql } = require('./lib'), X = require('xlsx'), JSZip = require('../../docs/vendor/jszip-3.10.1.min.js');
const { id } = S, j = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb";
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'];

function seed() {
  S.seed(); sql('truncate import_file');
  // ثلاثة أسابيع: 23-8-2026 يوافق 10-3-1448
  const rows = []; for (let w = 0; w < 3; w++) for (let d = 0; d < 5; d++) rows.push([46257 + w * 7 + d, `${String(10 + w * 7 + d).padStart(2, '0')}/03/1448`.replace(/^(3[1-9])/, '30'), DAYS[d], 'الأسبوع ' + ['الأول', 'الثاني', 'الثالث'][w], w === 1 && d === 0 ? 'مناسبة قائمة' : '', 'نعم']);
  sql(`select set_config('haader.sys', '1', false); update doc set data = ${j({ rows })} where col = 'meta' and id = 'calendar';
    insert into doc_term (term, col, id, data, updated_at) values ('1448-2', 'meta', 'calendar', ${j({ rows: [[46404, '08/08/1448', 'الأحد', 'الأسبوع الأول', '', 'نعم'], [46405, '09/08/1448', 'الاثنين', 'الأسبوع الأول', '', 'نعم']] })}, now())`);
  const T = {}; for (let k = 0; k < 10; k++) T['t' + k] = { rows: {} };
  const tr = (n, adv) => { T['t' + id(n).slice(-1)].rows[id(n)] = { n: S.N[n - 1], sp: 'شبكات', tt: '', lv: '', sc: '', adv, sem: '', ad: '', st: '', nt: '', up: '2026-09-01', src: 'بذرة' }; }; tr(1, '0001111'); tr(2, '0001111'); tr(9, '0002222');
  const B = Object.assign({ adv: { rows: { '0001111': { n: 'مرشد تجريبي أول', t: 'مدرب', sp: '', dp: '', srcN: '', pg: '', acct: 'utrain00000000001' }, '0002222': { n: 'مرشد تجريبي ثان', t: 'مدرب', sp: '', dp: '', srcN: '', pg: '', acct: '' } } },
    cfg: { settings: { year: '1448', semester: 'الفصل التدريبي الأول', referral: 'الأقسام العملية' }, types: [], actions: [], statuses: [], tasks: [], rules: [], local: [], formL: {}, imported: '2026-09-01' } }, T);
  Object.entries(B).forEach(([k, d]) => sql(`insert into doc (col, id, data) values ('bosla', '${k}', ${j(d)}) on conflict (col, id) do update set data = excluded.data`));
}
const xlsx = (aoa, type) => { const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(aoa), 'ورقة'); return X.write(wb, { type: 'buffer', bookType: type || 'xlsx' }); };
const docx = async (rows, head) => { const z = new JSZip(), c = (t) => `<w:tc><w:p><w:r><w:t>${t}</w:t></w:r></w:p></w:tc>`;
  z.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>');
  z.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${(head || []).map((t) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`).join('')}<w:tbl>${rows.map((r) => `<w:tr>${r.map(c).join('')}</w:tr>`).join('')}</w:tbl></w:body></w:document>`);
  return z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }); };
const doc = () => Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(600), Buffer.from('WordDocument', 'utf16le'), Buffer.alloc(600)]);
module.exports = Object.assign({}, S, { seed, xlsx, docx, doc, j });
