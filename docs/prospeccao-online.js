import {$, api, element} from './core.js';
import {tableFile,downloadFile} from './export.js?v=11';
import {regioes,pilotFilters} from './piloto-cnpj.js';
import {municipios} from './municipios-br.js';

const form=$('search');
const fields=form.elements;
const storageKey='fitleadz-admin:'+new URL('./admin.html',location.href).pathname;
const columns=[
  ['nome','Empresa'],['registro','CNPJ'],['regiao','UF'],['cidade','Cidade'],
  ['telefone','Telefone'],['email','E-mail'],['porte','Porte'],['abertura','Abertura'],['razao','Razão social'],
  ['endereco','Endereço'],['codigo','CNAE']
];
let records=[];
let exporting=false;
let pendingBatchId;
let lastBatch;
const selected=new Set(columns.slice(0,8).map(([key])=>key));
const activeColumns=()=>columns.filter(([key])=>selected.has(key));

const cityKey=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/\s+/g,' ');
const allUfs=Object.keys(municipios);
const ufsForRegion=()=>regioes[fields.macroregiao.value] || allUfs;
const selectedUfs=()=>fields.uf.value?[fields.uf.value]:ufsForRegion();
function cityMatches(term, exact){
  const key=cityKey(term);
  if(!key) return [];
  return selectedUfs().flatMap(uf=>(municipios[uf] || [])
    .filter(city=>exact?cityKey(city)===key:cityKey(city).startsWith(key))
    .map(city=>({uf,city})));
}
function suggestCities(){
  const input=fields.cidade.value;
  const suggestions=input.trim().length<2?[]:cityMatches(input,false).slice(0,30);
  $('municipios-sugeridos').replaceChildren(...suggestions.map(({city,uf})=>new Option(uf,city)));
}
function regions(){
  fields.uf.replaceChildren(new Option('Todos os estados',''),...ufsForRegion().map(uf=>new Option(uf,uf)));
  suggestCities();
}
fields.cidade.oninput=suggestCities;
fields.uf.onchange=suggestCities;
$('sign-out').onclick=async event=>{
  event.currentTarget.disabled=true;
  try{
    if(sessionStorage.getItem(storageKey)) {
      await api('/auth/v1/logout?scope=local',{method:'POST',token:await token()});
    }
  } catch {} finally {
    sessionStorage.removeItem(storageKey);
    location.replace('./admin.html');
  }
};
function availableSizes(){
  const fitness=fields.categoria.value==='9313100';
  for(const option of fields.porte.options){
    option.disabled=!fitness && !['','Pequena'].includes(option.value);
    option.hidden=option.disabled;
  }
  if(fields.porte.selectedOptions[0]?.disabled) fields.porte.value='';
  fields.porte.options[0].textContent=fitness?'Todos os portes':'Todos os portes disponíveis';
}
fields.categoria.onchange=availableSizes;
availableSizes();
fields.macroregiao.onchange=regions;
regions();

for(const [key,title] of columns){
  const label=element('label');
  label.className='check';
  const box=element('input');
  box.type='checkbox';
  box.checked=selected.has(key);
  box.onchange=()=>{
    if (!box.checked && selected.size===1){ box.checked=true; return; }
    if(box.checked) selected.add(key); else selected.delete(key);
    render();
  };
  label.append(box,document.createTextNode(title));
  $('columns').append(label);
}

function render(){
  const active=activeColumns();
  const heading=element('tr');
  heading.append(...active.map(([,title])=>element('th',title)));
  $('head').replaceChildren(heading);
  $('body').replaceChildren(...records.map(row=>{
    const tr=element('tr');
    tr.append(...active.map(([field])=>element('td',row[field] || '—')));
    return tr;
  }));
  $('csv').disabled=$('excel').disabled=exporting||!records.length;
  $('last-export').hidden=!lastBatch;
}

async function token(){
  let session;
  try {session=JSON.parse(sessionStorage.getItem(storageKey)||'null');} catch {}
  if(!session?.access_token) throw new Error('Entre no painel do FitLeadz nesta mesma aba.');
  if(session.expires_at < Date.now()/1000+30){
    try{
      session=await api('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:session.refresh_token}});
      session.expires_at=Math.floor(Date.now()/1000)+session.expires_in;
      sessionStorage.setItem(storageKey,JSON.stringify(session));
    } catch(error){
      if(error.status===400||error.status===401) throw new Error('Sua sessão expirou. Entre novamente no painel.');
      throw error;
    }
  }
  return session.access_token;
}

form.onsubmit=async event=>{
  event.preventDefault();
  if($('submit').disabled) return;
  records=[];
  pendingBatchId=undefined;
  $('export-feedback').textContent='';
  render();
  $('submit').disabled=true;
  $('summary').textContent='Buscando empresas…';
  $('count').textContent='';
  try{
    const params=new URLSearchParams(new FormData(form));
    const city=params.get('cidade')||'';
    const matchesInCatalog=cityMatches(city,true);
    if(matchesInCatalog.length>1){
      throw new Error('Há mais de um município com esse nome. Selecione o estado: '+matchesInCatalog.map(match=>match.uf).join(', ')+'.');
    }
    params.set('cidade',matchesInCatalog[0]?.city || cityKey(city));
    params.set('regiao',params.get('uf')||matchesInCatalog[0]?.uf||'');
    const {filters,limit}=pilotFilters(params,5000);
    filters.set('codigo','eq.'+params.get('categoria'));
    filters.set('select',filters.get('select')+',codigo,porte,abertura');
    if (params.get('porte')) filters.set('porte','eq.'+params.get('porte'));
    if (params.get('interior') === 'sim') filters.set('eh_capital','eq.false');
    const from = params.get('abertura_de');
    const to = params.get('abertura_ate');
    if (from && to && from > to) throw new Error('A data inicial deve vir antes da data final.');
    if (from) filters.append('abertura','gte.'+from);
    if (to) filters.append('abertura','lte.'+to);
    const accessToken=await token();
    const matches=[];
    while(matches.length<=limit){
      const size=Math.min(500,limit+1-matches.length);
      filters.set('limit',size);
      if(matches.length) filters.set('registro','gt.'+matches.at(-1).registro);
      const page=await api('/rest/v1/prospeccao_nao_exportados?'+filters,{token:accessToken});
      matches.push(...page);
      if(page.length<size) break;
    }
    records=matches.slice(0,limit);
    $('count').textContent=records.length ? records.length+' resultado(s)'+(matches.length>limit?' · limite atingido':'') : (city?'Nenhuma empresa encontrada em '+city.trim()+' com esses filtros.':'Nenhuma empresa encontrada com esses filtros.');
    $('summary').textContent='';
  } catch(error){
    $('summary').textContent=[401,403].includes(error.status)?'Entre novamente no painel com sua conta de administrador.':error.message;
  } finally {
    $('submit').disabled=false;
    render();
  }
};
function downloadBatch(data,format){
  downloadFile(tableFile(data,format,{trackCalls:true}),'fitleadz-prospeccao.'+format);
}

async function exportNew(format){
  if(exporting||!records.length) return;
  exporting=true;
  $('submit').disabled=true;
  $('export-feedback').textContent='Registrando a exportação…';
  render();
  const active=activeColumns();
  pendingBatchId ||= crypto.randomUUID();
  try {
    const {registros}=await api('/rest/v1/rpc/registrar_exportacao',{
      method:'POST',token:await token(),
      body:{p_registros:records.map(row=>row.registro),p_lote:pendingBatchId}
    });
    const ids=new Set(registros);
    const batch=records.filter(row=>ids.has(row.registro));
    records=[];
    pendingBatchId=undefined;
    $('count').textContent='Faça outra busca para ver novos resultados.';
    if(!batch.length){
      $('export-feedback').textContent='Esses CNPJs já foram exportados nesta conta.';
      return;
    }
    lastBatch=[active.map(([,title])=>title),...batch.map(row=>active.map(([key])=>row[key]))];
    $('export-feedback').textContent=batch.length+' CNPJ(s) exportado(s) e ocultado(s).';
    downloadBatch(lastBatch,format);
  } catch {
    $('export-feedback').textContent=records.length
      ? 'Não foi possível confirmar a exportação. Tente novamente.'
      : 'O lote foi registrado. Use os botões do último lote para baixar.';
  } finally {
    exporting=false;
    $('submit').disabled=false;
    render();
  }
}
for(const [id,format] of [['csv','csv'],['excel','xlsx']]){
  $(id).onclick=()=>exportNew(format);
  $('last-'+id).onclick=()=>downloadBatch(lastBatch,format);
}
$('submit').disabled=false;
render();
