import {api} from './core.js';

export const regioes = {
  'Norte':['AC','AP','AM','PA','RO','RR','TO'],
  'Nordeste':['AL','BA','CE','MA','PB','PE','PI','RN','SE'],
  'Centro-Oeste':['DF','GO','MT','MS'],
  'Sudeste':['ES','MG','RJ','SP'],
  'Sul':['PR','RS','SC']
};

export function pilotFilters(params, maxLimit = 1000) {
  const limit = Math.min(maxLimit, Math.max(1, Math.floor(Number(params.get('limite'))) || 100));
  const filters = new URLSearchParams({
    select:'registro,nome,razao,regiao,cidade,telefone,email,endereco',
    order:'registro.asc'
  });
  const ufs = regioes[params.get('macroregiao')] || [];
  const uf = params.get('regiao')?.trim();
  if (uf) filters.set('regiao','eq.'+uf);
  else if (ufs.length) filters.set('regiao','in.('+ufs.join(',')+')');
  const city = params.get('cidade')?.trim().normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  if (city) filters.set('cidade_busca','eq.'+city);
  const name = params.get('nome')?.trim().replace(/[%"*,()\\]/g,'');
  if (name) filters.set('or','(nome.ilike.*'+name+'*,razao.ilike.*'+name+'*)');
  for (const field of ['telefone','email']) {
    if (params.get(field) === 'sim') filters.set(field,'not.is.null');
  }
  return {filters,limit};
}

export async function searchPilot(params, token, signal) {
  const {filters,limit} = pilotFilters(params);
  const found = [];
  for (let offset = 0; offset <= limit;) {
    const pageSize = Math.min(200,limit+1-offset);
    filters.set('limit',pageSize);
    filters.set('offset',offset);
    const page = await api('/rest/v1/prospeccao_piloto_cnpj?'+filters,{token,signal});
    found.push(...page);
    if (page.length < pageSize) break;
    offset += page.length;
  }
  return {rows:found.slice(0,limit).map(row=>({
    ...row,id:row.registro,pais:'BR',atividade:'Atividades de condicionamento físico',codigo:'9313100',
    porte:'Pequena',situacao:'Ativa',fonte:'Receita Federal · CNPJ 2026-11 · espelho CNPJ Aberto'
  })),truncated:found.length>limit};
}