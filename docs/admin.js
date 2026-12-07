import {$, api, element, selectOptions, statuses, origins, leadFields, leadData, submitLead, pending, registerPwa} from './core.js';
import {exportLeads} from './export.js?v=12';
import qrcode from './vendor/qrcode.js';

registerPwa();
const sessionKey = 'fitleadz-admin:' + location.pathname;
let session = JSON.parse(sessionStorage.getItem(sessionKey) || 'null');
let refresh;
const saveSession = data => {
  session = data ? {...data, expires_at: Math.floor(Date.now()/1000) + data.expires_in} : null;
  if (session) sessionStorage.setItem(sessionKey,JSON.stringify(session));
  else sessionStorage.removeItem(sessionKey);
};
async function adminApi(path, options = {}) {
  if (!session) throw new Error('Entre no painel para continuar.');
  if (session.expires_at < Date.now()/1000 + 30) {
    if (!refresh) refresh = api('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:session.refresh_token}})
      .then(saveSession).finally(() => {refresh = null;});
    await refresh;
  }
  return api(path,{...options,token:session.access_token});
}

const filters = {};
for (const [key,label,values] of [
  ['buscar','Buscar'],['porte','Porte',['Pequeno','Médio','Grande']],
  ['temperatura','Temperatura',['Quente','Morno','Frio']],['status','Status',statuses],
  ['cidade','Cidade'],['origem','Origem',origins],
  ['ordem','Ordenar',['Mais recentes','Mais antigos','Academia A–Z','Próximo contato']]
]) {
  const field = element('label',label);
  const input = element(values ? 'select' : 'input');
  if (values) selectOptions(input,values,key === 'ordem' ? null : 'Todos');
  else {
    input.type = 'search';
    input.placeholder = key === 'buscar' ? 'Nome, academia, e-mail ou telefone' : 'Digite a cidade';
  }
  filters[key] = input;
  field.append(input);
  $('filters').append(field);
  input.addEventListener(values ? 'change' : 'input',() => { page = 0; render(); });
}
const normalize = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
let records = [];
let filtered = [];
let page = 0;
const pageSize = 20;
const compare = (a,b) => a.localeCompare(b,'pt-BR',{sensitivity:'base'});
function dateTime(value) { return new Date(value).toLocaleString('pt-BR'); }
function dateOnly(value) { return value ? value.split('-').reverse().join('/') : '—'; }

function render() {
  const keyword = normalize(filters.buscar.value);
  const city = normalize(filters.cidade.value);
  const phoneQuery = /^[+\d().\s-]+$/.test(keyword) ? keyword.replace(/\D/g,'') : '';
  filtered = records.filter(row => {
    if (keyword && ![row.academia,row.nome,row.email,row.whatsapp].some(value => normalize(value).includes(keyword)) &&
        !(phoneQuery && ('55'+row.whatsapp).includes(phoneQuery))) return false;
    if (city && !normalize(row.cidade + ' ' + row.uf).includes(city)) return false;
    return ['porte','temperatura','status','origem'].every(key => !filters[key].value || row[key] === filters[key].value);
  });
  switch (filters.ordem.value) {
    case 'Mais antigos': filtered.sort((a,b) => a.criado_em.localeCompare(b.criado_em)); break;
    case 'Academia A–Z': filtered.sort((a,b) => compare(a.academia,b.academia)); break;
    case 'Próximo contato': filtered.sort((a,b) => (a.proximo_contato || '9999').localeCompare(b.proximo_contato || '9999')); break;
  }
  const pages = Math.max(1,Math.ceil(filtered.length/pageSize));
  page = Math.min(page,pages-1);
  $('count').textContent = filtered.length + (filtered.length === 1 ? ' lead' : ' leads');
  $('page').textContent = `Página ${page+1} de ${pages}`;
  $('previous').disabled = page === 0;
  $('next').disabled = page + 1 === pages;
  $('csv').disabled = $('excel').disabled = !filtered.length;
  const rows = filtered.slice(page*pageSize,(page+1)*pageSize).map(record => {
    const row = element('tr');
    const contact = element('td');
    contact.append(element('strong',record.academia),element('br'),document.createTextNode(record.nome));
    row.append(contact,element('td',record.cidade+' / '+record.uf),element('td',record.porte));
    const temp = element('td');
    const tag = element('span',record.temperatura);
    tag.className = 'tag';
    tag.dataset.level = record.temperatura;
    temp.append(tag);
    row.append(temp,element('td',record.status),element('td',record.origem),element('td',dateOnly(record.proximo_contato)));
    const action = element('td');
    const edit = element('button','Abrir');
    edit.className = 'secondary';
    edit.setAttribute('aria-label','Abrir lead de '+record.academia);
    edit.onclick = () => editLead(record);
    action.append(edit);
    row.append(action);
    return row;
  });
  if (!rows.length) {
    const row = element('tr');
    const cell = element('td','Nenhum lead encontrado.');
    cell.colSpan = 8;
    row.append(cell);
    rows.push(row);
  }
  $('rows').replaceChildren(...rows);
}

async function loadLeads() {
  const result = [];
  const batch = 200;
  for (let offset = 0;; offset += batch) {
    const rows = await adminApi('/rest/v1/leads?select=*&order=criado_em.desc,id.asc&limit='+batch+'&offset='+offset);
    result.push(...rows);
    if (rows.length < batch) break;
  }
  records = result;
  render();
}
function signedOut() {
  saveSession(null);
  records = [];
  filtered = [];
  $('rows').replaceChildren();
  $('dashboard').hidden = $('logout').hidden = true;
  $('login').hidden = false;
  document.body.classList.add('sign-in');
  $('editor').close();
}
async function enter() {
  const admins = await adminApi('/rest/v1/admins?select=user_id&limit=1');
  if (!admins.length) {
    const members = await adminApi('/rest/v1/prospect_members?select=user_id&limit=1');
    if (!members.length) throw new Error('Esta conta ainda não tem acesso ao FitLeadz.');
    location.replace('./prospeccao-nacional.html');
    return;
  }
  await loadLeads();
  $('dashboard').hidden = $('logout').hidden = false;
  $('login').hidden = true;
  document.body.classList.remove('sign-in');
}

$('login-form').onsubmit = event => {
  event.preventDefault();
  const form = event.currentTarget;
  pending(form,$('admin-message'),async () => {
    try {
      const email = form.elements.email.value.trim();
      const password = form.elements.password.value;
      saveSession(await api('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}}));
      await enter();
    } catch (error) {
      signedOut();
      if (error.status === 400) throw new Error('Confira seu e-mail e sua senha.');
      throw error;
    } finally { form.elements.password.value = ''; }
  });
};
$('logout').onclick = async () => {
  const token = session?.access_token;
  signedOut();
  $('admin-message').textContent = '';
  if (token) await api('/auth/v1/logout?scope=local',{method:'POST',token}).catch(() => {});
};
$('reload').onclick = () => pending($('dashboard'),$('admin-message'),loadLeads);
$('previous').onclick = () => { page--; render(); };
$('next').onclick = () => { page++; render(); };
$('csv').onclick = () => exportLeads(filtered,'csv');
$('excel').onclick = () => exportLeads(filtered,'xlsx');

function openDialog(title,...nodes) {
  $('dialog-title').textContent = title;
  $('dialog-message').textContent = '';
  $('dialog-body').replaceChildren(...nodes);
  $('editor').showModal();
}
$('close').onclick = () => $('editor').close();

function editLead(record) {
  const details = element('dl');
  for (const [label,value] of [
    ['Contato',record.nome+' · '+record.cargo],['WhatsApp',record.whatsapp],['E-mail',record.email],
    ['Local',record.cidade+' / '+record.uf],['Alunos e unidades',record.alunos+' / '+record.unidades],
    ['Qualificação',record.porte+' · '+record.temperatura],['Controle atual',record.controle],
    ['Maior dificuldade',record.dor],['Prazo',record.prazo],['Origem',record.origem],
    ['Consentimento',dateTime(record.consentido_em)],['Cadastrado em',dateTime(record.criado_em)]
  ]) details.append(element('dt',label),element('dd',value));
  const form = element('form');
  form.innerHTML = '<label>Status<select name="status" required></select></label><label>Próximo contato<input type="date" name="proximo_contato"></label><label>Observações<textarea name="observacoes" maxlength="5000" rows="4"></textarea></label><div class="actions"><button type="submit">Salvar</button><button type="button" class="secondary danger">Excluir dados</button></div>';
  selectOptions(form.elements.status,statuses);
  form.elements.status.value = record.status;
  form.elements.proximo_contato.value = record.proximo_contato || '';
  form.elements.observacoes.value = record.observacoes;
  const path = '/rest/v1/leads?id=eq.'+encodeURIComponent(record.id);
  form.onsubmit = event => {
    event.preventDefault();
    pending(form,$('dialog-message'),async () => {
      const body = Object.fromEntries(new FormData(form));
      body.proximo_contato ||= null;
      const rows = await adminApi(path,{method:'PATCH',body,headers:{Prefer:'return=representation'}});
      if (rows.length !== 1) throw new Error('O lead não está mais disponível.');
      records = records.map(row => row.id === record.id ? rows[0] : row);
      render();
      $('editor').close();
      $('admin-message').textContent = 'Lead atualizado.';
    });
  };
  const remove = form.querySelector('.danger');
  remove.onclick = () => {
    if (!confirm('Excluir permanentemente os dados deste lead?')) return;
    remove.disabled = true;
    pending(form,$('dialog-message'),async () => {
      await adminApi(path,{method:'DELETE',headers:{Prefer:'return=minimal'}});
      records = records.filter(row => row.id !== record.id);
      render();
      $('editor').close();
      $('admin-message').textContent = 'Lead excluído.';
    }).finally(() => {remove.disabled = false;});
  };
  openDialog(record.academia,details,form);
}

$('manual').onclick = () => {
  const form = element('form');
  const fields = element('div');
  leadFields(fields);
  const metadata = element('div');
  metadata.innerHTML = '<label>Data e hora do consentimento<input type="datetime-local" name="consentido_em" required></label><label class="check"><input type="checkbox" name="consentimento" required> Confirmo que a pessoa autorizou o contato e que tenho registro dessa autorização.</label><button type="submit">Cadastrar</button>';
  form.append(fields,metadata);
  form.onsubmit = event => {
    event.preventDefault();
    pending(form,$('dialog-message'),async () => {
      const body = leadData(form,'Prospecção manual');
      const date = new Date(form.elements.consentido_em.value);
      if (date > new Date()) throw new Error('A data do consentimento deve ser anterior ou igual a agora.');
      body.consentido_em = date.toISOString();
      await adminApi('/rest/v1/leads',{method:'POST',body,headers:{Prefer:'return=minimal'}});
      $('editor').close();
      $('admin-message').textContent = 'Lead cadastrado.';
      await pending($('dashboard'),$('admin-message'),loadLeads);
    });
  };
  openDialog('Cadastrar lead manualmente',form);
};

$('qr').onclick = () => {
  const url = new URL('./captacao.html?origem=qr',location.href).href;
  const code = qrcode(0,'M');
  code.addData(url);
  code.make();
  const canvas = element('canvas');
  const cells = code.getModuleCount();
  const scale = 10;
  const margin = 4;
  canvas.width = canvas.height = (cells + margin*2)*scale;
  canvas.style.maxWidth = '100%';
  canvas.style.height = 'auto';
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'white';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle = 'black';
  for (let row=0; row<cells; row++) {
    for (let col=0; col<cells; col++) {
      if (code.isDark(row,col)) ctx.fillRect((col+margin)*scale,(row+margin)*scale,scale,scale);
    }
  }
  const target = element('p',url);
  target.style.overflowWrap = 'anywhere';
  const download = element('a','Baixar QR code em PNG');
  download.href = canvas.toDataURL('image/png');
  download.download = 'fitleadz-qr.png';
  openDialog('QR code de captação',target,canvas,element('br'),download);
};
const teamForm = $('team-form');
async function loadMembers() {
  const rows = await adminApi('/rest/v1/prospect_members?select=email&order=email.asc');
  $('team-members').replaceChildren(...rows.map(row => element('li',row.email)));
}
teamForm.closest('details').addEventListener('toggle', () => {
  if (teamForm.closest('details').open) loadMembers().catch(error => {
    $('team-feedback').textContent = error.message;
  });
});
teamForm.onsubmit = event => {
  event.preventDefault();
  pending(teamForm,$('team-feedback'),async () => {
    const email = teamForm.elements.email.value.trim();
    const password = teamForm.elements.password.value;
    let response;
    try {
      response = await adminApi('/functions/v1/adicionar-usuario',{method:'POST',body:{email,password}});
    } finally {
      teamForm.elements.password.value = '';
    }
    const errors = {
      invalid_email:'Informe um e-mail válido.',
      needs_password:'Para cadastrar uma conta nova, use uma senha forte de 12 a 72 caracteres.',
      existing_unconfirmed:'Este e-mail já tem uma conta pendente. Confirme a conta existente no Supabase.',
      admin:'Esta conta já tem acesso administrativo.',
      created_pending:'A conta foi criada. Clique em Adicionar usuário novamente para liberar o acesso.',
      grant_failed:'Não foi possível liberar o acesso. Tente novamente.',
      create_failed:'Não foi possível criar a conta. Confira o e-mail e a senha.',
    };
    const outcome = response.outcome;
    if (!['granted','created'].includes(outcome)) throw new Error(errors[outcome] || 'Não foi possível adicionar o usuário.');
    teamForm.reset();
    $('team-feedback').textContent = outcome === 'created'
      ? 'Usuário criado com acesso à prospecção. Informe os dados de acesso à pessoa por um canal seguro.'
      : 'Acesso à prospecção liberado.';
    await loadMembers().catch(() => {});
  });
};

if (session) enter().catch(error => {signedOut(); $('admin-message').textContent = error.message;});

