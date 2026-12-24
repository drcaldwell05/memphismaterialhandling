import assert from 'node:assert/strict';
import { access, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import test, { before } from 'node:test';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';
import { PUBLIC_PAGES, renderSite } from '../build/render-site.mjs';

// The harness emulates only static assets; it never calls private RPC or mail.
register('./cloudflare-loader.mjs', import.meta.url);
const root=fileURLToPath(new URL('../',import.meta.url));
const publicRoot=path.join(root,'public');
const ORIGIN='https://www.memphismaterialhandling.com';
let modulePromise;
before(async()=>{await renderSite(root);});
const workerModule=()=>modulePromise??=import(new URL('../dist/server/index.js',import.meta.url).href);
async function assetFetch(request){
  const filename=path.join(publicRoot,decodeURIComponent(new URL(request.url).pathname));
  if(!filename.startsWith(publicRoot+path.sep))return new Response('Not found',{status:404});
  try{
    if(!(await stat(filename)).isFile())return new Response('Not found',{status:404});
    const type=filename.endsWith('.html')?'text/html; charset=utf-8':filename.endsWith('.xml')?'application/xml':filename.endsWith('.txt')?'text/plain':'application/octet-stream';
    return new Response(request.method==='HEAD'?null:await readFile(filename),{headers:{'Content-Type':type}});
  }catch{return new Response('Not found',{status:404});}
}
async function render(pathname,options={}){
  const {default:worker}=await workerModule();
  return worker.fetch(new Request(ORIGIN+pathname,{headers:{accept:'text/html'},...options}),{ASSETS:{fetch:assetFetch}},{waitUntil(){},passThroughOnException(){}});
}
async function getHtml(pathname){const response=await render(pathname);assert.equal(response.status,200,pathname+' should render');assert.match(response.headers.get('content-type')||'',/^text\/html\b/i);return response.text();}
function structure(html,pathname){
  for(const tag of ['header','main','h1','footer'])assert.equal((html.match(new RegExp('<'+tag+'\\b','g'))||[]).length,1,pathname+' one '+tag);
  assert.match(html,/<main\b[^>]*id="main-content"/);
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length,pathname+' unique ids');
  for(const [,value] of html.matchAll(/\baria-(?:labelledby|controls)="([^"]+)"/g))for(const id of value.split(/\s+/))assert.ok(ids.includes(id),pathname+' aria reference '+id);
  assert.doesNotMatch(html,/<div data-site-(?:header|footer)>/,'Header and footer must exist before JavaScript');
}

test('serves all six approved public pages with a complete shell and searchable metadata',async()=>{
  for(const page of PUBLIC_PAGES){
    const html=await getHtml(page.route);structure(html,page.route);
    assert.ok(html.includes(`<link rel="canonical" href="${ORIGIN+page.route}">`));
    assert.ok(html.includes(`<meta property="og:url" content="${ORIGIN+page.route}">`));
    assert.match(html,/<meta property="og:title" content="[^"]+">/);
    assert.match(html,/<meta name="twitter:card" content="summary_large_image">/);
    assert.match(html,/<meta name="description" content="[^"]+">/);
    assert.match(html,/<meta name="robots" content="index,follow">/);
    assert.doesNotMatch(html,/noindex|nofollow/);
    assert.match(html,/href="\/plan-project"/);
    assert.match(html,/href="tel:9019477225"/);
    assert.match(html,/3832 Watman Ave\./);
    assert.match(html,/Monday–Friday/);
    assert.equal((html.match(/src="\/app\.js"/g)||[]).length,1);
    assert.doesNotMatch(html,/project-inbox\.html|signin-with-chatgpt|canViewInbox/);
  }
});

test('preserves the custom home story and verified business content',async()=>{
  const home=await getHtml('/');assert.match(home,/Room for/);assert.match(home,/what’s next\./);assert.match(home,/id="journey"/);assert.match(home,/id="next-chapter"/);assert.match(home,/class="journey-model"/);assert.match(home,/class="horizon-project-link" href="\/plan-project"/);assert.match(home,/application\/ld\+json/);assert.match(home,/"foundingDate":"1986"/);
  const about=await getHtml('/about');assert.match(about.replace(/<[^>]*>/g,' '),/Russell R\.\s+Caldwell/);assert.match(about,/>President</);assert.match(about,/1986/);assert.match(about,/Engineering &amp; permitting/);assert.match(about,/Turnkey installation/);assert.match(about,/liquidation/i);
  const contact=await getHtml('/contact');assert.match(contact,/901-947-7225/);assert.match(contact,/Memphis, TN 38118/);assert.match(contact,/8:00 am–5:00 pm/);assert.match(contact,/Get directions/);assert.doesNotMatch(contact,/<form\b/);
});

test('keeps services, equipment deep links and native disclosures complete',async()=>{
  const html=await getHtml('/services');
  assert.match(html,/<h1[^>]*>Pallet rack installation<br><span>in Memphis\.<\/span><\/h1>/);
  assert.match(html,/<a[^>]*href="\/plan-project#project-questionnaire"[^>]*>Request an installation quote<\/a>/);
  assert.match(await getHtml('/plan-project'), /id="project-questionnaire"/);
  assert.match(html,/src="\/assets\/warehouse\.webp"/);
  for(const id of ['plan','equip','install','equipment','storage','movement','dock','protection'])assert.ok(html.includes(`id="${id}"`));
  for(const item of ['CAD warehouse layout','seismic design','Permitting coordination','New or used','Power conveyor','Gravity conveyor','Safety netting','liquidation services'])assert.ok(html.includes(item),item);
  assert.equal((html.match(/<details\b/g)||[]).length,4);assert.equal((html.match(/<summary\b/g)||[]).length,4);
});

test('shows all 11 project organizations and six suppliers with the approved relationship distinction',async()=>{
  const html=await getHtml('/partners');
  for(const name of ['EVERSANA','The Hershey Company','Kellogg’s','Fred’s, Inc.','TJ Maxx','Costco Wholesale','Helen of Troy','Hydro Flask','Nike','Shelby County Sheriff’s Office','Memphis Police Department'])assert.ok(html.includes(name),name);
  for(const name of ['Interlake Mecalux','Mallard Manufacturing','Bluff Manufacturing','Borroughs Corporation','World Wide Material Handling','InCord'])assert.ok(html.includes(name),name);
  assert.equal((html.match(/data-project-index=/g)||[]).length,11);
  assert.equal((html.match(/class="source-row"/g)||[]).length,6);
  assert.match(html,/not paid partnerships, sponsorships, or endorsements/);assert.match(html,/does not imply an ongoing business relationship/);assert.match(html,/purchase equipment and products from/);
  assert.match(html,/id="project-experience"/);assert.match(html,/id="equipment-network"/);assert.doesNotMatch(html,/medline|warehouserack|Ridg-U-Rak|Cameron Pleasant/i);
  const motion=await readFile(path.join(publicRoot,'partners-motion.js'),'utf8');assert.match(motion,/--logo-gray/);assert.match(motion,/getBoundingClientRect/);
});

test('serves a native, accessible project questionnaire with a review and safe no-JavaScript fallback',async()=>{
  const html=await getHtml('/plan-project');
  assert.match(html,/<form\b[^>]*method="post"[^>]*action="\/api\/project-requests"/);
  for(const name of ['needs','description','location','timing','name','company','email','phone','website'])assert.ok(html.includes(`name="${name}"`));
  for(const id of ['your-project','project-basics','your-details'])assert.ok(html.includes(`id="${id}"`));
  assert.match(html,/<dialog\b[^>]*id="project-review"/);assert.match(html,/Review your project/);assert.match(html,/Send project request/);
  assert.match(html,/<form\b[^>]*\bhidden\b[^>]*\binert\b/);
  assert.match(html,/<p\b[^>]*data-pp-form-fallback[^>]*>[^<]*<a href="tel:9019477225">/);
  assert.match(html,/<button\b[^>]*class="pp-review-button"[^>]*disabled/);
  assert.match(html,/type="email"/);assert.match(html,/type="tel"/);assert.match(html,/autocomplete="name"/);
  assert.doesNotMatch(html,/project-inbox|private draft|Email alerts aren’t enabled|Your email was sent/i);
});

test('redirects legacy .html and trailing-slash page aliases to clean URLs without loops',async()=>{
  for(const page of PUBLIC_PAGES){
    const aliases=page.route==='/'?['/index.html']:[page.route+'.html',page.route+'/'];
    for(const alias of aliases){const response=await render(alias+'?source=test');assert.equal(response.status,301);assert.equal(response.headers.get('location'),page.route+'?source=test');}
    const head=await render(page.route,{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');
    const post=await render(page.route,{method:'POST'});assert.equal(post.status,405);assert.equal(post.headers.get('allow'),'GET, HEAD');
  }
  assert.equal((await render('/_site-pages/index.html')).status,404);
});

test('keeps mail API routing and private Worker classes intact',async()=>{
  const config=await render('/api/project-requests/config');assert.equal(config.status,200);assert.deepEqual(await config.json(),{enabled:false});assert.equal(config.headers.get('cache-control'),'no-store');
  const post=await render('/api/project-requests',{method:'POST'});assert.equal(post.status,503);assert.match((await post.json()).error,/temporarily unavailable/);
  const builtWorker=await workerModule();assert.ok(builtWorker.ProjectSubmission);assert.ok(builtWorker.MailBridgeAlerts);
  const source=await readFile(path.join(root,'worker/index.ts'),'utf8');assert.ok(source.indexOf('handleProjectRequest(request, env)')<source.indexOf('const canonical = aliases'));
});

test('uses explicit asset handling and preserves existing protected delivery bindings',async()=>{
  const config=JSON.parse(await readFile(path.join(root,'dist/server/wrangler.json'),'utf8'));
  assert.equal(config.name,'memphismaterialhandling');assert.equal(config.assets.binding,'ASSETS');assert.equal(config.assets.html_handling,'none');
  for(const page of PUBLIC_PAGES){assert.ok(config.assets.run_worker_first.includes(page.route));assert.ok(config.assets.run_worker_first.includes(page.route==='/'?'/index.html':page.route+'.html'));}
  assert.ok(config.assets.run_worker_first.includes('/_site-pages/*'));assert.ok(config.assets.run_worker_first.includes('/api/*'));
  assert.equal(config.vars.PROJECT_REQUESTS_ENABLED,'true');assert.equal(config.vars.AOL_COPY_ALERTS_ENABLED,'true');assert.equal(config.durable_objects.bindings[0].class_name,'ProjectSubmission');assert.equal(config.migrations[0].tag,'project-submission-v1');assert.equal(config.ratelimits[0].name,'PROJECT_RATE_LIMITER');
  assert.equal(config.d1_databases.find(binding=>binding.binding==='PROJECT_REQUESTS_DB')?.database_name,'mmh-project-requests');
  assert.ok(!('MS_GRAPH_CLIENT_SECRET' in config.vars));assert.ok(!('TURNSTILE_SECRET_KEY' in config.vars));
});

test('Dashboard follows Company and leads to Microsoft sign-in through Access',async()=>{
  const html=await getHtml('/sign-in');
  assert.match(html,/<meta name="robots" content="noindex,nofollow">/);
  assert.ok(html.includes('id="signin" href="/dashboard" aria-describedby="disclosure"'));
  assert.match(html,/Sign in with Microsoft/);
  assert.match(html,/id="disclosure">Access is limited to authorized MMH staff\./);
  assert.doesNotMatch(html,/<(?:input|form|dialog)\b|dashboard\.html|sample dashboard|preview|googletagmanager/i);
  assert.equal((html.match(/href="\/sign-in" aria-current="page"/g)||[]).length,2);
  assert.equal((await render('/sign-in',{method:'POST'})).status,405);
  assert.equal((await render('/_site-pages/sign-in.html')).status,404);
  for(const alias of ['/sign-in/','/sign-in.html']){
    const response=await render(alias);assert.equal(response.status,301);assert.equal(response.headers.get('location'),'/sign-in');
  }
  for(const {route} of [...PUBLIC_PAGES,{route:'/sign-in'}]){
    const page=await getHtml(route);
    for(const nav of ['desktop-nav','mobile-nav']){
      const menu=page.split('<nav class="'+nav+'"')[1].split('</nav>')[0];
      assert.match(menu,/<a href="\/about"[^>]*>Company(?:<span[^>]*>↗<\/span>)?<\/a><a href="\/sign-in"[^>]*>Dashboard/);
    }
    assert.equal((page.match(/href="\/sign-in"/g)||[]).length,2);
  }
});

test('full signatures show the two-line office address once below the company and condensed replies omit it',async()=>{
  const {runInNewContext}=await import('node:vm');
  const source=await readFile(path.join(root,'worker/signatures/signature.js'),'utf8');
  const artwork={'assets/mark.png':'data:image/png;base64,AA==','assets/riverfront.png':'data:image/png;base64,AQ=='};
  const signature=runInNewContext(source+'\nsignature',{artwork});
  const profile={name:'Editor',title:'Test',company:'Memphis Material Handling',direct:'(901) 555-0100',
    office:'',email:'editor@example.test',web:'https://example.test/'};
  for(const design of ['river','classic','letter','short']){
    const reply=design==='short';
    const {html,plain}=signature(profile,design,reply);
    const visible=html.replace(/<!--[\s\S]*?-->/g,'').replace(/\s+/g,' ').replace(/<br\b[^>]*>|<\/tr>/gi,'\n')
      .replace(/<[^>]+>/g,'').replace(/&nbsp;|&#160;/gi,' ');
    for(const output of [visible,plain]){
      const text=output.split('\n').map(line=>line.trim()).filter(Boolean).join('\n');
      for(const line of ['3832 Watman Ave.','Memphis, TN 38118'])assert.equal(text.split(line).length-1,reply?0:1,design+' '+line);
      if(!reply)assert.match(text,/Memphis\s+Material Handling\n3832 Watman Ave\.\nMemphis, TN 38118/i,design);
    }
  }
});

test('the portal validates app sessions on the server, fails closed and has no static copy',async t=>{
  const {generateKeyPair,exportJWK,SignJWT}=await import('jose');
  const {createHash}=await import('node:crypto');
  const {default:worker}=await workerModule();
  const issuer='https://test-only.cloudflareaccess.com';
  const audience='a'.repeat(64);
  const address='owner@example.test';
  const settings=JSON.stringify({issuer,audience,owner:address});
  const clientRoot=path.join(root,'dist/client');
  const config=JSON.parse(await readFile(path.join(root,'dist/server/wrangler.json'),'utf8'));
  assert.ok(!('MMH_DASHBOARD_ACCESS' in config.vars));
  for(const route of ['/dashboard','/dashboard/*'])assert.ok(config.assets.run_worker_first.includes(route));
  for(const file of ['dashboard','dashboard.html','_site-pages/dashboard.html','portal-ui.css']){
    await assert.rejects(access(path.join(clientRoot,file)));
  }

  // All assertions and keys are ephemeral test fixtures. Never contact Cloudflare.
  const {publicKey,privateKey}=await generateKeyPair('RS256');
  const key={...await exportJWK(publicKey),alg:'RS256',kid:'test',use:'sig'};
  let keysAvailable=false;
  const endpoints=[];
  t.mock.method(globalThis,'fetch',async url=>{
    endpoints.push(String(url));
    return keysAvailable ? Response.json({keys:[key]}) : new Response(null,{status:503});
  });
  const now=Math.floor(Date.now()/1000);
  const sign=claims=>new SignJWT({email:address,type:'app',sub:'test-user',aud:[audience],
    iss:issuer,iat:now,exp:now+600,...claims}).setProtectedHeader({alg:'RS256',kid:'test'}).sign(privateKey);
  const run=(assertion,route='/dashboard',method='GET',origin=ORIGIN,access=settings)=>{
    const headers={'Cf-Access-Authenticated-User-Email':address};
    if(assertion)headers['Cf-Access-Jwt-Assertion']=assertion;
    return worker.fetch(new Request(origin+route,{method,headers}),{MMH_DASHBOARD_ACCESS:access,ASSETS:{fetch:assetFetch}},{});
  };
  const valid=await sign({});
  const denied=async(promise,status=403)=>{
    const r=await promise;
    assert.equal(r.status,status);assert.equal(await r.text(),'');
    assert.match(r.headers.get('cache-control'),/no-store/);
  };
  await denied(run(null));
  await denied(run('invalid'));
  await denied(run(valid,'/dashboard','POST'),405);
  await denied(run(valid,'/dashboard','GET','https://alternate.example.test'),404);
  await denied(run(valid,'/dashboard','GET',ORIGIN,''));
  await denied(run(valid,'/dashboard','GET',ORIGIN,'{}'));
  await denied(run(valid,'/dashboard/unconfigured'),404);
  await denied(run(valid));
  keysAvailable=true;
  for(const changes of [{email:'other@example.test'},{email:null},{type:'org'},{sub:''},{exp:now-60},
                          {aud:['other']},{iss:'https://other.example.test'},{iat:now-4000}]){
    await denied(run(await sign(changes)));
  }
  const response=await run(valid);
  assert.equal(response.status,200);
  assert.ok(endpoints.length>=2 && endpoints.every(url=>url===issuer+'/cdn-cgi/access/certs'));
  assert.match(response.headers.get('cache-control'),/private, no-store/);
  assert.equal(response.headers.get('x-frame-options'),'DENY');
  const page=await response.text();
  assert.ok(page.includes(address) && page.includes('href="/cdn-cgi/access/logout"'));
  const styleHash=createHash('sha256').update(page.match(/<style>([\s\S]+?)<\/style>/)[1]).digest('base64');
  assert.ok(response.headers.get('content-security-policy').includes("style-src 'sha256-"+styleHash+"'"));
  assert.doesNotMatch(page,/<(?:script|form|input)\b|Sample data|demo account/i);
  for(const section of ['inquiries','team','brand','settings']){
    const html=await (await run(valid,'/dashboard?section='+section)).text();
    assert.ok(html.includes('class="empty"') && html.includes('section='+section+'" aria-current="page"'));
  }

  await t.test('the signature editor is private and only loads its own authenticated drafts',async()=>{
    const route='/dashboard?section=signatures';
    await denied(run(null,route));
    const page=await run(valid,route);
    const html=await page.text();
    const nonce=html.match(/<script nonce="([a-f0-9]+)">/)?.[1];
    const csp=page.headers.get('content-security-policy');
    assert.equal(page.status,200);
    assert.match(page.headers.get('cache-control'),/private, no-store/);
    assert.ok(nonce && csp.includes("script-src 'nonce-"+nonce+"'") && csp.includes("connect-src 'self'"));
    assert.ok(html.includes('<style nonce="'+nonce+'">') && html.includes(address));
    assert.ok(!((await run(valid,route)).headers.get('content-security-policy').includes(nonce)));
    assert.ok(html.includes('href="/cdn-cgi/access/logout"'));
    const markup=html.split('<script nonce=')[0];
    const mast=markup.match(/<div class="mast">([\s\S]*?)<div class="workspace"/)?.[1];
    assert.ok(!html.includes('id="switcher"') && !html.includes('employeeTabs('));
    assert.ok(markup.includes('id="employee" aria-controls="people"') && markup.includes('id="people"'));
    const actions=mast?.match(/<div class="actions">([\s\S]*)<\/div>\s*<\/div>\s*$/)?.[1];
    assert.ok(actions,'Editor actions must be grouped at the top of the workspace');
    for(const id of ['copy','export','save','testOutlook','publish']){
      assert.equal(markup.split(' id="'+id+'"').length-1,1,'One #'+id+' action');
      assert.match(actions,new RegExp('<button\\b[^>]*\\sid="'+id+'"'));
    }
    assert.match(actions,/<button\b(?=[^>]*\sid="publish")[^>]*\sdata-i="Lock"/);
    assert.match(markup,/<input\b[^>]*\sname="email"/);
    assert.match(markup,/<input\b[^>]*\sname="title"/);
    assert.doesNotMatch(markup,/<textarea\b[^>]*\sname="email"/);
    assert.ok(html.includes('section=signatures" aria-current="page"') && html.includes('/dashboard/api/signatures'));
    assert.ok(!/localStorage|sessionStorage|initialProfile|<script[^>]+src=|analytics\.js/i.test(html));
    const {Script}=await import('node:vm');
    new Script(html.match(/<script nonce="[^"]+">([\s\S]+?)<\/script>/)[1]);
    for(const file of ['signatures/index.html','dashboard/api/signatures','signatures/editor.js']){
      await assert.rejects(access(path.join(clientRoot,file)));
    }
  });

  await t.test('only the owner can load or change saved signatures, with cross-session conflict checks',async t=>{
    const route='/dashboard/api/signatures';
    await denied(run(null,route));
    await denied(run(null,route,'PUT'));
    const other=await sign({email:'other@example.test'});
    for(const method of ['GET','PUT','DELETE'])await denied(run(other,route,method));
    for(const [suffix,method] of [['/history?id=primary','GET'],['/prepare','POST'],['/preview?id=primary&version=1','GET']]){
      await denied(run(null,route+suffix,method));
      await denied(run(other,route+suffix,method));
    }
    for(const method of ['GET','POST'])assert.equal((await run(valid,route+'/publish',method)).status,404);
    assert.equal((await run(valid,route)).status,503);
    const {DatabaseSync}=await import('node:sqlite');
    const db=new DatabaseSync(':memory:');
    t.after(()=>db.close());
    db.exec(await readFile(path.join(root,'migrations/0002_signature_drafts.sql'),'utf8'));
    const profile={name:'Editor',title:'Test',company:'Example',email:address,direct:'(901) 555-0100',
      office:'',web:'https://example.test/',design:'river',reply:'short'};
    // A pre-migration draft only has its current saved snapshot.
    const existing='p-'+crypto.randomUUID(), stamp=new Date().toISOString();
    db.prepare('INSERT INTO mmh_signature_drafts (id,email,profile,original,version,updated_at) VALUES (?,?,?,?,?,?)')
      .run(existing,address,JSON.stringify(profile),JSON.stringify(profile),3,stamp);
    db.exec(await readFile(path.join(root,'migrations/0003_signature_versions.sql'),'utf8'));
    const binding={prepare(sql){
      const statement=db.prepare(sql);
      const bind=(...values)=>({
        first:async()=>statement.get(...values)??null,
        all:async()=>({results:statement.all(...values)}),
      });
      return {bind,...bind()};
    }};
    const api=async(method='GET',data,override={},status=200,suffix='')=>{
      const headers={'Cf-Access-Jwt-Assertion':valid,Origin:ORIGIN,'Sec-Fetch-Site':'same-origin',
        'X-MMH-Action':'signatures','Content-Type':'application/json',...override};
      const response=await worker.fetch(new Request(ORIGIN+route+suffix,{method,headers,body:JSON.stringify(data)}),
        {MMH_DASHBOARD_ACCESS:settings,PROJECT_REQUESTS_DB:binding,ASSETS:{fetch:assetFetch}},{});
      assert.match(response.headers.get('cache-control'),/private, no-store/);
      assert.equal(response.status,status,method+' '+route+suffix);
      return response.json();
    };
    const query=(suffix,status)=>api('GET',undefined,{},status,suffix);
    const prepare=(data,status,headers)=>api('POST',data,headers,status,'/prepare');
    assert.deepEqual(await query('/history?id='+existing),{
      versions:[{version:3,profile,updatedAt:stamp,preparedAt:null,publishedAt:null}],
    });
    await api('DELETE',{id:existing,version:3});
    const entry={id:'p-'+crypto.randomUUID(),version:0,profile};
    const ref={id:entry.id,version:1};
    const history='/history?id='+entry.id, preview='/preview?id='+entry.id+'&version=';
    for(const headers of [{Origin:'https://other.example.test'},{'Sec-Fetch-Site':'cross-site'},{'X-MMH-Action':''}]){
      await api('PUT',entry,headers,403);
      await prepare(ref,403,headers);
    }
    await api('PUT',entry,{'Content-Type':'text/plain'},415);
    await prepare(ref,415,{'Content-Type':'text/plain'});
    for(const invalid of ['/history','/history?id=invalid',preview+'0',preview+'1.5'])await query(invalid,400);
    for(const invalid of [{...ref,version:0},{...ref,version:'1'},{...ref,profile}])await prepare(invalid,400);
    await api('PUT',{...entry,profile:{...profile,name:'<b>Title</b>'}},{},400);
    await api('PUT',{...entry,profile:{...profile,web:'javascript:invalid'}},{},400);
    await api('PUT',{...entry,original:profile},{},400);
    await api('PUT','a'.repeat(8192),{},413);
    await api('PUT',{...entry,id:'primary'},{},400);
    await api('DELETE',{id:'primary',version:1},{},403);
    assert.deepEqual((await api()).drafts,[]);
    const first=(await api('PUT',entry)).draft;
    assert.equal(first.version,1);
    assert.deepEqual(first.original,profile);
    assert.deepEqual((await api()).drafts,[first]);
    assert.deepEqual([first.preparedVersion,first.preparedAt,first.publishedAt],[null,null,null]);
    await query(preview+'1',404);
    const prepared=await prepare(ref);
    assert.ok(Number.isFinite(Date.parse(prepared.preparedAt)));
    assert.deepEqual(prepared,{preparedVersion:1,preparedAt:prepared.preparedAt,publishedAt:null});
    assert.deepEqual(await prepare(ref),prepared);
    assert.deepEqual((await api()).drafts,[{...first,...prepared}]);
    const snapshot={...ref,profile,preparedAt:prepared.preparedAt};
    assert.deepEqual(await query(preview+'1'),snapshot);
    await query('/preview?id='+existing+'&version=1',404);
    const duplicate={...entry,id:'p-'+crypto.randomUUID(),profile:{...profile,email:address.toUpperCase()}};
    assert.equal((await api('PUT',duplicate,{},409)).code,'duplicate');
    const edit={...entry,version:1,profile:{...profile,title:'Updated',reply:'full',design:'letter'}};
    const latest=(await api('PUT',edit)).draft;
    assert.equal(latest.version,2);
    assert.deepEqual(latest.profile,edit.profile);
    assert.deepEqual(latest.original,profile);
    assert.equal(latest.preparedVersion,1);
    assert.equal(latest.preparedAt,prepared.preparedAt);
    assert.equal(latest.publishedAt,null);
    assert.equal((await prepare(ref,409)).code,'conflict');
    assert.deepEqual(await query(preview+'1'),snapshot);
    await query(preview+'2',404);
    assert.deepEqual(await query(history),{versions:[
      {version:2,profile:edit.profile,updatedAt:latest.updatedAt,preparedAt:null,publishedAt:null},
      {version:1,profile,updatedAt:first.updatedAt,preparedAt:prepared.preparedAt,publishedAt:null},
    ]});
    assert.equal((await api('PUT',{...entry,version:1},{},409)).code,'conflict');
    await api('DELETE',{id:entry.id,version:1},{},409);
    assert.deepEqual((await api()).drafts,[latest]);
    const second=await prepare({id:entry.id,version:2});
    assert.equal(second.preparedVersion,2);
    assert.deepEqual((await api()).drafts,[{...latest,...second,publishedAt:null}]);
    assert.deepEqual(await query(preview+'2'),{id:entry.id,version:2,profile:edit.profile,preparedAt:second.preparedAt});
    assert.deepEqual(await query(preview+'1'),snapshot);
    assert.equal((await api('DELETE',{id:entry.id,version:2})).deleted,true);
    assert.deepEqual((await api()).drafts,[]);
    await query(history,404);
    await query(preview+'1',404);
    assert.ok(endpoints.every(url=>url===issuer+'/cdn-cgi/access/certs'));
  });

  const head=await run(valid,'/dashboard','HEAD');
  assert.equal(head.status,200);assert.equal(await head.text(),'');
});

test('keeps local navigation/assets connected and publishes only public URLs in robots/sitemap',async()=>{
  const pages=new Map(await Promise.all(PUBLIC_PAGES.map(async page=>[page.route,await getHtml(page.route)])));
  pages.set('/sign-in',await getHtml('/sign-in'));
  for(const [pathname,html] of pages){
    for(const [,target] of html.matchAll(/\b(?:href|src)="([^"]+)"/g)){
      if(!target.startsWith('/')&&!target.startsWith('#'))continue;
      const url=new URL(target.replaceAll('&amp;','&'),ORIGIN+pathname);
      if(url.pathname==='/dashboard'){
        assert.equal(pathname,'/sign-in');
        assert.equal((await render('/dashboard')).status,403);
        continue;
      }
      if(pages.has(url.pathname)){if(url.hash)assert.ok(pages.get(url.pathname).includes(`id="${decodeURIComponent(url.hash.slice(1))}"`),pathname+' '+target);}
      else await access(path.join(publicRoot,url.pathname));
    }
  }
  const robots=await readFile(path.join(publicRoot,'robots.txt'),'utf8');assert.match(robots,/Allow: \//);assert.match(robots,/Disallow: \/api\//);assert.match(robots,/Disallow: \/sign-in/);assert.match(robots,/Sitemap: https:\/\/www\.memphismaterialhandling\.com\/sitemap\.xml/);
  const sitemap=await readFile(path.join(publicRoot,'sitemap.xml'),'utf8');for(const page of PUBLIC_PAGES)assert.ok(sitemap.includes(`<loc>${ORIGIN+page.route}</loc>`));assert.doesNotMatch(sitemap,/dashboard|sign-in|project-inbox|_site-pages|\.html/);
  for(const file of ['project-inbox.html','project-inbox.js','project-inbox.css'])await assert.rejects(access(path.join(publicRoot,file)));
});

test('keeps the approved once-per-session opening and motion fallbacks available',async()=>{
  const start=await readFile(path.join(publicRoot,'mmh-opening-start.js'),'utf8');assert.match(start,/navigation\.type !== "navigate"/);assert.match(start,/document\.referrer/);
  const app=await readFile(path.join(publicRoot,'app.js'),'utf8');assert.equal((app.match(/import\('\.\/mmh-opening-start\.js'\)/g)||[]).length,1);
  for(const file of ['assets/three.module.js','assets/THREE-LICENSE.txt','assets/manrope.woff2','assets/logo.png','assets/warehouse.webp','assets/memphis.jpg'])await access(path.join(publicRoot,file));
  const styles=await readFile(path.join(publicRoot,'page-motion.css'),'utf8');assert.match(styles,/prefers-reduced-motion/);
});
