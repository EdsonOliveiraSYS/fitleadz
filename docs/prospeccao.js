import {$, api, element, selectOptions} from './core.js';
import {tableFile, downloadFile} from './export.js?v=12';
import {cloudProspectingUrl} from './cloud-config.js';
import {regioes, searchPilot} from './piloto-cnpj.js';

const countries = {'AR':'Argentina','BO':'Bolívia','BR':'Brasil','CL':'Chile','CO':'Colômbia','EC':'Equador','GF':'Guiana Francesa','GY':'Guiana','PY':'Paraguai','PE':'Peru','SR':'Suriname','UY':'Uruguai','VE':'Venezuela'};
const columns = [
  ['nome','Nome'],['razao','Razão social'],['registro','CNPJ / RUT'],['pais','País'],['regiao','Região'],['cidade','Cidade'],
  ['atividade','Atividade'],['setor','Setor'],['codigo','Código de atividade'],['porte','Porte'],['funcionarios','Funcionários'],
  ['vendas','Código da faixa de vendas'],['ano','Ano de referência'],['situacao','Situação na fonte'],['telefone','Telefone'],
  ['email','E-mail'],['site','Site'],['redes','Redes sociais'],['endereco','Endereço'],['fonte','Fonte'],['id','ID na fonte']
];
const fieldsBySource = {
  ov:['nome','pais','regiao','cidade','atividade','setor','situacao','telefone','email','site','redes','endereco','fonte','id'],
  br:['nome','razao','registro','pais','regiao','cidade','atividade','codigo','porte','situacao','telefone','email','endereco','fonte','id'],
  cl:['nome','razao','registro','pais','regiao','cidade','atividade','setor','porte','funcionarios','vendas','ano','situacao','fonte','id']
};
const defaults = new Set(['nome','pais','regiao','cidade','atividade','porte','telefone','email','fonte']);
const preferences = {};
const form = $('search');
const parts = form.elements;
let rows = [];
let result = false;
let truncated = false;
let loading = false;
let controller;
const local = ['127.0.0.1','localhost'].includes(location.hostname) && location.port === '8766';
const cloud = /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(cloudProspectingUrl) ? cloudProspectingUrl : '';
const pilot = !local && !cloud;
const sessionKey = 'fitleadz-admin:' + new URL('./admin.html',location.href).pathname;
$('setup').hidden = true;
$('pilot-note').hidden = !pilot;
$('cloud-login').hidden = local;

async function cloudHeaders() {
  let session;
  try { session = JSON.parse(sessionStorage.getItem(sessionKey) || 'null'); } catch {}
  if (!session?.access_token) throw new Error('Entre no painel do FitLeadz para buscar empresas.');
  if (session.expires_at < Date.now()/1000 + 30) {
    session = await api('/auth/v1/token?grant_type=refresh_token',{
      method:'POST',body:{refresh_token:session.refresh_token}
    });
    session.expires_at = Math.floor(Date.now()/1000) + session.expires_in;
    sessionStorage.setItem(sessionKey,JSON.stringify(session));
  }
  return {Authorization:'Bearer '+session.access_token};
}

function filterOptions(select,options) {
  select.replaceChildren(new Option('Todos',''));
  for (const [value,label] of options) select.add(new Option(label,value));
}
function settings() {
  if (controller) controller.abort();
  rows = [];
  result = false;
  truncated = false;
  loading = false;
  $('summary').textContent = '';
  $('submit').disabled = false;
  const source = parts.origem.value;
  filterOptions(parts.pais,Object.entries(countries).filter(([country]) => source === 'ov' || country.toLowerCase() === source));
  parts.pais.disabled = source !== 'ov';
  if (source !== 'ov') parts.pais.value = source.toUpperCase();
  $('taxonomy').hidden = source !== 'ov';
  filterOptions(parts.situacao, ({
    ov:[['open','Em operação'],['temporarily_closed','Fechada temporariamente'],['permanently_closed','Fechada definitivamente']],
    br:['Ativa','Nula','Suspensa','Inapta','Baixada'].map(s=>[s,s]),
    cl:['Encerrada no ano-base','Sem encerramento no ano-base'].map(s=>[s,s])
  })[source]);
  filterOptions(parts.porte,(source === 'br' ? ['Micro','Pequena','Demais'] : ['Micro','Pequena','Média','Grande']).map(p=>[p,p]));
  for (const label of form.querySelectorAll('[data-source]')) {
    label.hidden = !label.dataset.source.split(' ').includes(source);
    label.querySelector('input,select').disabled = label.hidden;
  }
  const picked = preferences[source] ||= new Set(fieldsBySource[source].filter(key => defaults.has(key)));
  $('columns').replaceChildren(...columns.filter(([key])=>fieldsBySource[source].includes(key)).map(([key,label]) => {
    const wrapper = element('label');
    wrapper.className = 'check';
    const box = element('input');
    box.type='checkbox';
    box.checked=picked.has(key);
    box.onchange=() => {
      if (!box.checked && picked.size === 1) { box.checked = true; return; }
      if (box.checked) picked.add(key); else picked.delete(key);
      render();
    };
    wrapper.append(box,document.createTextNode(label));
    return wrapper;
  }));
  render();
}
function selection() { return columns.filter(([key]) => preferences[parts.origem.value].has(key)); }
function display(row,key) { return key === 'pais' ? (countries[row[key]] ?? row[key]) : row[key]; }
function render() {
  const active = selection();
  const headings = element('tr');
  headings.append(...active.map(([,label]) => element('th',label)));
  $('head').replaceChildren(headings);
  $('body').replaceChildren(...rows.map(row => {
    const tr = element('tr');
    tr.append(...active.map(([key]) => element('td',display(row,key) ?? '—')));
    return tr;
  }));
  $('count').textContent = result ? rows.length + ' resultado(s)' + (truncated ? ' · limite atingido' : '') : 'Faça uma busca para ver os resultados.';
  $('csv').disabled = $('excel').disabled = !rows.length || loading;
}
parts.origem.onchange = settings;
if (pilot) {
  parts.origem.value = 'br';
  parts.origem.disabled = true;
  filterOptions(parts.macroregiao,Object.keys(regioes).map(region=>[region,region]));
  const allUfs = Object.values(regioes).flat().sort();
  const regionChanged = () => {
    const ufs = regioes[parts.macroregiao.value] || allUfs;
    filterOptions(parts.uf,ufs.map(uf=>[uf,uf]));
  };
  parts.macroregiao.onchange = regionChanged;
  regionChanged();
  for (const [id,control] of [['macro-field',parts.macroregiao],['uf-field',parts.uf]]) {
    $(id).hidden = false;
    control.disabled = false;
  }
}
settings();
if (pilot) {
  for (const key of ['origem','pais','regiao','atividade','codigo','registro','porte','situacao']) {
    parts[key].closest('label').hidden = true;
    parts[key].disabled = true;
  }
  parts.cidade.placeholder = 'Ex. São Paulo';
}
form.onsubmit = async e => {
  e.preventDefault();
  if (loading) return;

  rows = [];
  result = false;
  loading = true;
  render();
  $('submit').disabled = true;
  $('summary').textContent = 'Consultando a fonte…';
  const request = new AbortController();
  controller = request;
  const params = new URLSearchParams(new FormData(form));
  try {
    const headers = local ? {} : await cloudHeaders();
    let data;
    if (pilot) {
      params.set('regiao',params.get('uf') || '');
      data = await searchPilot(params,headers.Authorization.slice(7),request.signal);
    } else {
      const response = await fetch((local ? '' : cloud) + '/api/prospeccao?' + params,{headers,signal:request.signal,cache:'no-store',redirect:'error'});
      if (!local && !response.headers.get('content-type')?.includes('application/json')) throw new Error('O servidor de busca está iniciando. Tente novamente em instantes.');
      data = await response.json();
      if (!response.ok) throw new Error(data.error);
    }
    if (controller !== request) return;
    rows = data.rows;
    truncated = data.truncated;
    result = true;
    $('summary').textContent = '';
  } catch (error) {
    if (controller === request && error.name !== 'AbortError') $('summary').textContent = error.message;
  } finally {
    if (controller === request) {
      loading = false;
      $('submit').disabled = false;
      render();
    }
  }
};
for (const [id,format] of [['csv','csv'],['excel','xlsx']]) {
  $(id).onclick = () => {
    const active = selection();
    const data = [active.map(([,label]) => label), ...rows.map(row => active.map(([key]) => display(row,key)))];
    downloadFile(tableFile(data,format),'fitleadz-prospeccao.'+format);
  };
}