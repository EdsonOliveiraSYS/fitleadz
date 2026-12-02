const columns = [
  ['Nome','nome'],['WhatsApp','whatsapp'],['E-mail','email'],['Academia','academia'],
  ['Cidade','cidade'],['UF','uf'],['Cargo','cargo'],['Alunos ativos','alunos'],['Unidades','unidades'],
  ['Controle atual','controle'],['Maior dificuldade','dor'],['Prazo','prazo'],['Porte','porte'],
  ['Temperatura','temperatura'],['Origem','origem'],['Status','status'],['Observações','observacoes'],
  ['Próximo contato','proximo_contato'],['Consentimento','consentimento'],
  ['Data do consentimento','consentido_em'],['Cadastro','criado_em']
];

const bytes = new TextEncoder();
const xml = value => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'')
  .replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
function zip(files) {
  const chunks = [];
  const central = [];
  let offset = 0;
  let directoryLength = 0;
  function header(length, fields) {
    const data = new Uint8Array(length);
    const view = new DataView(data.buffer);
    for (const [at,value,size] of fields) {
      if (size === 4) view.setUint32(at,value,true);
      else view.setUint16(at,value,true);
    }
    return data;
  }
  for (const [path,content] of Object.entries(files)) {
    const name = bytes.encode(path);
    const data = bytes.encode(content);
    let checksum = 0xffffffff;
    for (const byte of data) {
      checksum ^= byte;
      for (let bit = 0; bit < 8; bit++) checksum = (checksum >>> 1) ^ ((checksum & 1) ? 0xedb88320 : 0);
    }
    checksum = (checksum ^ 0xffffffff) >>> 0;
    chunks.push(header(30,[[0,0x04034b50,4],[4,20],[12,33],[14,checksum,4],[18,data.length,4],[22,data.length,4],[26,name.length]]),name,data);
    central.push(header(46,[[0,0x02014b50,4],[4,20],[6,20],[14,33],[16,checksum,4],[20,data.length,4],[24,data.length,4],[28,name.length],[42,offset,4]]),name);
    offset += 30+name.length+data.length;
    directoryLength += 46+name.length;
  }
  const count = central.length/2;
  const end = header(22,[[0,0x06054b50,4],[8,count],[10,count],[12,directoryLength,4],[16,offset,4]]);
  return new Blob([...chunks,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
function excel(rows) {
  const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const packageNs = 'http://schemas.openxmlformats.org/package/2006/';
  const sheet = rows.map((row,index) => '<row r="'+(index+1)+'">' + row.map((value,col) => {
    const ref = String.fromCharCode(65+col)+(index+1);
    return typeof value === 'number' ? '<c r="'+ref+'"><v>'+value+'</v></c>' :
      '<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+xml(value)+'</t></is></c>';
  }).join('')+'</row>').join('');
  return zip({
    '[Content_Types].xml':'<Types xmlns="'+packageNs+'content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels':'<Relationships xmlns="'+packageNs+'relationships"><Relationship Id="rId1" Type="'+office+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml':'<workbook xmlns="'+spreadsheet+'" xmlns:r="'+office+'"><sheets><sheet name="Leads" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':'<Relationships xmlns="'+packageNs+'relationships"><Relationship Id="rId1" Type="'+office+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml':'<worksheet xmlns="'+spreadsheet+'"><sheetData>'+sheet+'</sheetData></worksheet>'
  });
}
function csv(rows) {
  const cell = value => {
    let text = String(value ?? '');
    if (/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text)) text = "'"+text;
    return '"'+text.replaceAll('"','""')+'"';
  };
  return new Blob(['\ufeff',rows.map(row=>row.map(cell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'});
}
export function exportFile(leads,format) {
  const rows = [columns.map(([label])=>label),...leads.map(record => columns.map(([,key]) => key === 'consentimento' ? (record[key] ? 'Sim' : 'Não') : record[key]))];
  return tableFile(rows,format);
}
export function tableFile(rows,format) {
  return format === 'xlsx' ? excel(rows) : csv(rows);
}
export function exportLeads(leads,format) {
  downloadFile(exportFile(leads,format),'fitleadz-leads.'+format);
}
export function downloadFile(file,name) {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}