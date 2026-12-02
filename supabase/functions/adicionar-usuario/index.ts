const site = 'https://edsonoliveirasys.github.io';
const root = Deno.env.get('SUPABASE_URL')!;
const publicKey = Deno.env.get('SUPABASE_ANON_KEY')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

Deno.serve(async (request) => {
  const origin = request.headers.get('origin');
  const headers = {
    'Content-Type':'application/json',
    'Cache-Control':'no-store',
    'Vary':'Origin',
    ...(origin === site ? {'Access-Control-Allow-Origin':site} : {}),
    'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods':'POST, OPTIONS',
  };
  const respond = (status:number,outcome:string) => new Response(JSON.stringify({outcome}),{status,headers});
  if (origin && origin !== site) return respond(403,'forbidden');
  if (request.method === 'OPTIONS') return new Response(null,{status:204,headers});
  if (request.method !== 'POST') return respond(405,'method');
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return respond(401,'unauthenticated');
  const actor = {apikey:publicKey,Authorization:authorization,'Content-Type':'application/json'};
  try {
    const admin = await fetch(root+'/rest/v1/admins?select=user_id&limit=1',{headers:actor});
    if (!admin.ok) return respond(admin.status===401?401:503,'verify_failed');
    if (!(await admin.json()).length) return respond(403,'forbidden');
    if (Number(request.headers.get('content-length')) > 2048) return respond(413,'payload');
    const data = await request.json().catch(()=>null);
    const email = typeof data?.email === 'string' ? data.email.trim().toLowerCase() : '';
    const password = typeof data?.password === 'string' ? data.password : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254) return respond(200,'invalid_email');
    const grant = async () => {
      const result = await fetch(root+'/rest/v1/rpc/grant_prospect_member',{
        method:'POST',headers:actor,body:JSON.stringify({p_email:email}),
      });
      return result.ok ? await result.json() : 'grant_failed';
    };
    const previous = await grant();
    if (previous !== 'not_found') return respond(200,previous);
    if (password.length < 12 || password.length > 72 || new TextEncoder().encode(password).length > 72) {
      return respond(200,'needs_password');
    }
    const created = await fetch(root+'/auth/v1/admin/users',{
      method:'POST',headers:{apikey:serviceKey,Authorization:'Bearer '+serviceKey,'Content-Type':'application/json'},
      body:JSON.stringify({email,password,email_confirm:true}),
    });
    if (!created.ok) {
      const diagnostic = await created.json().catch(()=>null);
      if (['email_exists','user_already_exists'].includes(diagnostic?.error_code ?? diagnostic?.code)) {
        const retry = await grant();
        return respond(200,retry==='not_found'?'existing_unconfirmed':retry);
      }
      return respond(200,diagnostic?.error_code==='weak_password'?'needs_password':'create_failed');
    }
    const granted = await grant();
    return respond(200,granted==='granted'?'created':'created_pending');
  } catch {
    return respond(503,'unavailable');
  }
});