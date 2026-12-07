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
function columnName(index) {
  let title = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    title = String.fromCharCode(65 + (n - 1) % 26) + title;
  }
  return title;
}
const excelStyles = namespace => `<styleSheet xmlns="${namespace}">
  <numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>
  <fonts count="2">
    <font><sz val="11"/><color rgb="FF241D32"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF4B267B"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF3EDF9"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="5">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="164" fontId="0" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFill="1"/>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
  <dxfs count="1"><dxf><font><b/><color rgb="FF166534"/></font><fill><patternFill patternType="solid"><fgColor rgb="FFDCFCE7"/><bgColor rgb="FFDCFCE7"/></patternFill></fill></dxf></dxfs>
</styleSheet>`;

function excel(rows, trackCalls) {
  if (rows.length) {
    const [headings,...data] = rows;
    const headers = trackCalls ? ['Já liguei?',...headings] : headings;
    rows = [
      [...headers,'Observações da ligação','Ligar novamente em'],
      ...data.map(row => [...(trackCalls ? ['Não'] : []),...row,'',null])
    ];
  }
  const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const packageNs = 'http://schemas.openxmlformats.org/package/2006/';
  const headings = rows[0] || [];
  const widths = headings.map(title => Math.max(9, String(title).length + 5));
  for (const row of rows.slice(1)) {
    row.forEach((value,col) => {
      const needed = Math.min(48,String(value ?? '').length + 3);
      widths[col] = Math.max(widths[col] ?? 9,needed);
    });
  }
  if (widths.length) widths[widths.length-2] = 42;
  const cols = widths.map((width,i) => `<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"/>`).join('');
  const range = widths.length && rows.length ? 'A1:'+columnName(widths.length-1)+rows.length : '';
  const sheet = rows.map((row,index) => {
    const n = index + 1;
    const style = index === 0 ? 1 : index % 2 === 0 ? 2 : 0;
    const cells = row.map((value,col) => {
      const ref = columnName(col)+n;
      if (index > 0 && col === headings.length-1) {
        return `<c r="${ref}" s="${style === 2 ? 4 : 3}"/>`;
      }
      const prefix = `<c r="${ref}" s="${style}"`;
      return typeof value === 'number' ? prefix+`><v>${value}</v></c>` :
        prefix+` t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
    }).join('');
    return `<row r="${n}"${index === 0 ? ' ht="26" customHeight="1"' : ''}>${cells}</row>`;
  }).join('');
  const view = '<sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>';
  const callRange = trackCalls && rows.length > 1 ? 'A2:A'+rows.length : '';
  const callRules = callRange ? `<conditionalFormatting sqref="${callRange}"><cfRule type="cellIs" operator="equal" dxfId="0" priority="1"><formula>"Sim"</formula></cfRule></conditionalFormatting><dataValidations count="1"><dataValidation type="list" allowBlank="0" showErrorMessage="1" errorStyle="stop" errorTitle="Opção inválida" error="Escolha Sim ou Não." sqref="${callRange}"><formula1>"Não,Sim"</formula1></dataValidation></dataValidations>` : '';
  return zip({
    '[Content_Types].xml':'<Types xmlns="'+packageNs+'content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    '_rels/.rels':'<Relationships xmlns="'+packageNs+'relationships"><Relationship Id="rId1" Type="'+office+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml':'<workbook xmlns="'+spreadsheet+'" xmlns:r="'+office+'"><bookViews><workbookView/></bookViews><sheets><sheet name="Leads" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':'<Relationships xmlns="'+packageNs+'relationships"><Relationship Id="rId1" Type="'+office+'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+office+'/styles" Target="styles.xml"/></Relationships>',
    'xl/styles.xml':excelStyles(spreadsheet),
    'xl/worksheets/sheet1.xml':`<worksheet xmlns="${spreadsheet}">${range ? '<dimension ref="'+range+'"/>' : ''}${view}<sheetFormatPr defaultRowHeight="19"/>${cols ? '<cols>'+cols+'</cols>' : ''}<sheetData>${sheet}</sheetData>${range ? '<autoFilter ref="'+range+'"/>' : ''}${callRules}</worksheet>`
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
export function tableFile(rows,format,{trackCalls = false} = {}) {
  return format === 'xlsx' ? excel(rows,trackCalls) : csv(rows);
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