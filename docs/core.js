import {config} from './config.js';

export const $ = id => document.getElementById(id);
export const statuses = ['Novo','Contatado','Demonstração agendada','Em negociação','Fechado','Descartado'];
export const origins = ['Landing page','QR code','Prospecção manual'];
const fields = [
  ['nome','Seu nome','text',120,'name'], ['academia','Nome da academia','text',150,'organization'],
  ['whatsapp','WhatsApp com DDD','tel',25,'tel'], ['email','E-mail','email',254,'email'],
  ['cidade','Cidade','text',100,'address-level2'], ['uf','Estado','AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ')],
  ['cargo','Seu cargo',['Dono','Sócio','Gerente']], ['alunos','Alunos ativos','number',10000000],
  ['unidades','Unidades','number',100000], ['controle','Como controla alunos e mensalidades?',['Planilha','Caderno','Outro sistema','Nada']],
  ['dor','Maior dificuldade',['Inadimplência','Check-in','Fichas de treino','Relatórios','Outra']],
  ['prazo','Quando quer implantar ou trocar?',['Até 30 dias','31 a 90 dias','Só pesquisando']]
];

export function element(tag, text) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  return node;
}

export function selectOptions(select, choices, placeholder) {
  if (placeholder) select.add(new Option(placeholder, ''));
  for (const option of choices) select.add(new Option(option, option));
}

export function leadFields(container) {
  container.classList.add('field-grid');
  for (const [name,title,type,max,autocomplete] of fields) {
    const label = element('label',title);
    const input = element(Array.isArray(type) ? 'select' : 'input');
    input.name = name;
    input.required = true;
    if (Array.isArray(type)) {
      selectOptions(input,type,'Selecione');
    } else {
      input.type = type;
      if (autocomplete) input.autocomplete = autocomplete;
      if (type === 'number') {
        input.min = name === 'unidades' ? 1 : 0;
        input.max = max;
        if (name === 'unidades') input.value = 1;
      } else {
        input.maxLength = max;
        if (type === 'text') input.minLength = 2;
      }
    }
    if (name === 'whatsapp') {
      input.placeholder = '(11) 99999-9999';
      input.addEventListener('input', () => input.setCustomValidity(''));
    }
    label.append(input);
    container.append(label);
  }
}

export function normalizePhone(raw) {
  let digits = raw.replace(/\D/g,'');
  if (digits.length === 12 || digits.length === 13) digits = digits.replace(/^55/,'');
  return /^[1-9][1-9](9\d{8}|[2-5]\d{7})$/.test(digits) ? digits : '';
}

export function leadData(form, origem) {
  const data = {};
  for (const [name,,type] of fields) {
    const input = form.elements.namedItem(name);
    data[name] = type === 'number' ? input.valueAsNumber : input.value.trim();
  }
  data.whatsapp = normalizePhone(data.whatsapp);
  if (!data.whatsapp) {
    const input = form.elements.whatsapp;
    input.setCustomValidity('Informe um telefone brasileiro com DDD.');
    input.reportValidity();
    throw new Error('Confira o número do WhatsApp.');
  }
  data.email = data.email.toLowerCase();
  return {...data, origem, consentimento: form.elements.consentimento.checked};
}

export const configured = () => Boolean(config.supabaseUrl && config.publishableKey);

export async function api(path, {method = 'GET', body, token, signal, headers = {}} = {}) {
  if (!configured()) throw new Error('O Supabase ainda precisa ser configurado.');
  const response = await fetch(config.supabaseUrl.replace(/\/$/,'') + path, {
    method, signal, cache:'no-store',
    headers: {apikey:config.publishableKey, ...(token ? {Authorization:'Bearer '+token} : {}), ...(body ? {'Content-Type':'application/json'} : {}), ...headers},
    body: body ? JSON.stringify(body) : undefined
  });
  if (!response.ok) {
    const error = new Error('A operação falhou. Confira os dados e tente novamente.');
    error.status = response.status;
    throw error;
  }
  const payload = await response.text();
  return payload ? JSON.parse(payload) : null;
}

export async function submitLead(data,token) {
  return api('/rest/v1/leads',{method:'POST',body:data,token,headers:{Prefer:'return=minimal'}});
}

export function registerPwa() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.warn);
}

export async function pending(form,message,action) {
  const button = form.querySelector('button[type="submit"], button:not([type])');
  if (button) button.disabled = true;
  message.textContent = '';
  try { await action(); } catch (error) {
    message.textContent = error.message === 'Failed to fetch' ? 'Sem conexão com o servidor. Tente novamente.' : error.message;
  } finally { if (button) button.disabled = false; }
}

