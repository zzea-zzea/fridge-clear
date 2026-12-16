import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { validDate, sanitize, parseInput, providerRequest } from '../api/analyze.mjs';

const text = async (p) => readFile(new URL('../' + p, import.meta.url), 'utf8');
const fixture = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS1sAAAAASUVORK5CYII=';

test('physical date and price evidence required; date conflict clears expiry', () => {
  assert.equal(validDate('2028-02-29'), true);
  assert.equal(validDate('2027-02-29'), false);
  const {products} = sanitize({products:[
    {name:'두부',expires:'2027-01-02',expiry_evidence:'소비기한 2027.01.02',price:2000,price_evidence:'실결제 2,000원'},
    {expires:'2027-01-01',expiry_evidence:'소비기한 01.01',price:3000,price_evidence:'영수증 5,000원'},
    {expires:'2026-12-20',expiry_evidence:'소비기한 2026년 12월 20일',purchased:'2026-12-21',purchase_evidence:'구매일 2026-12-21'}
  ]});
  assert.equal(products[0].expires,'2027-01-02');
  assert.equal(products[0].price,2000);
  assert.equal(products[1].expires,null);
  assert.equal(products[1].price,null);
  assert.equal(products[2].expires,null);
  assert.ok(products[2].review.length);
});

test('both provider adapters receive multiple images', () => {
  const imgs = parseInput({images:[fixture,fixture]});
  assert.equal(imgs.length,2);
  assert.throws(() => parseInput({images:['data:image/png;base64,QUJD']}));
  for(const provider of ['gemini','openai']) {
    const r = providerRequest(imgs,provider,'model-id','not-a-secret');
    assert.ok(r.url.startsWith('https://'));
    const payload = JSON.stringify(r.body);
    assert.equal(payload.split(imgs[0].base64).length,3);
    assert.ok(!payload.includes('not-a-secret'));
  }
});

test('existing app exposes four tabs, editable batch, inventory actions; unknown dates persist as empty', async () => {
  const html = await text('index.html'), raw = await text('app.js');
  assert.equal([...html.matchAll(/class="tab(?: on)?"[^>]*data-tab=/g)].length,4);
  const nav = html.split('<nav class="tabbar"')[1].split('</nav>')[0];
  assert.equal([...nav.matchAll(/data-tab="(fridge|rec|shop|settings)"|id="(addBtn)"/g)].map(m=>m[1]||m[2]).join(','),'fridge,rec,addBtn,shop,settings');
  assert.equal([...html.matchAll(/id="addBtn"/g)].length,1);
  assert.ok(nav.includes('aria-haspopup="dialog"'));
  assert.equal([...nav.matchAll(/class="tab-pill"/g)].length,1);
  assert.match(nav,/data-current="fridge"/);
  assert.doesNotMatch(html, /class="page-head"/);
  assert.match(html,/id="refreshRec"/);
  assert.match(html,/id="addCartBtn"/);
  assert.match(html,/id="placeTabs"/);
  assert.ok(!html.includes('photoAutoLink') && html.includes('photoCamera') && html.includes('photoExtra'));
  const ls = new Map();
  const canvas = { window:{}, document:{readyState:'loading',addEventListener(){}}, location:{protocol:'http:',hostname:'localhost'},
    navigator:{}, localStorage:{getItem:k=>ls.get(k) ?? null,setItem:(k,v)=>ls.set(k,v),removeItem:k=>ls.delete(k)},
    console, Intl, Date };
  vm.createContext(canvas);
  vm.runInContext(await text('data.js'),canvas);
  vm.runInContext(raw.replace("  if (document.readyState === 'loading')","  window.testFunctions={photoItem,settingsDetail,cardHTML,recordStock,expiryState,applyPrefs,swiperDecision,nudgeQuantity};\n  if (document.readyState === 'loading')"),canvas);
  const x = canvas.window.testFunctions;
  const item = x.photoItem({name:'두부',quantity:'0.5',unit:'모',suggested_place:'냉장'});
  assert.equal(item.qty,0.5);
  assert.equal(item.boughtAt,'');
  assert.equal(item.expiresAt,'');
  assert.equal(item.estimatedExpiresAt,'');
  assert.equal(item.isFood,null);
  assert.equal(x.expiryState(item).status,'none');
  assert.throws(() => x.photoItem({name:'두부',quantity:'2',unit:'모',suggested_place:'냉장',purchased:'2027-01-10',expires:'2027-01-01'}));
  const card = x.cardHTML(item);
  assert.doesNotMatch(card,/row-partial|row-waste|row-used|row-place|일부 사용/);
  assert.match(card,/사용 기록 →/);
  assert.match(html,/data-act="menu-used">사용 기록/);
  assert.match(html,/id="useAll"[^>]*>전량 선택/);
  assert.match(html,/id="menuPlaces"/);
  assert.equal(x.swiperDecision(145,10,390),'used');
  assert.equal(x.swiperDecision(-145,10,390),'discarded');
  assert.equal(x.swiperDecision(70,80,390),'');
  assert.equal(x.swiperDecision(35,0,390),'');
  assert.equal(x.nudgeQuantity('1.25',1,0.01,10,1),2.25);
  assert.equal(x.nudgeQuantity('0.2',-1,0.01,10,1),0.01);
  assert.equal(x.nudgeQuantity('10',1,0.01,10,1),10);
  assert.match(x.settingsDetail('외부 서비스 연동'),/연동 미지원/);
  x.recordStock(item,'discarded',0.2,0.3);
  assert.equal(JSON.parse(ls.get('naengteol_item:' + item.id)).qty,0.3);
  x.recordStock(item,'used',0.1,0.2);
  const partial = JSON.parse(ls.get('naengteol_item:' + item.id));
  assert.equal(partial.qty,0.2);
  assert.equal(partial.status,'active');
  x.recordStock(item,'used',0.2,0);
  const done = JSON.parse(ls.get('naengteol_item:' + item.id));
  assert.equal(done.qty,0);
  assert.equal(done.status,'used');
});

test('server serves real app, refuses unknown origins and missing key, allows authenticated CORS handshake', async () => {
  const net = createServer().listen(0,'127.0.0.1'); await once(net,'listening'); const {port} = net.address(); await new Promise(r => net.close(r));
  const token='test-not-a-real-access-token', origin='https://zzea-zzea.github.io';
  const server=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port),VISION_PROVIDER:'gemini',GEMINI_API_KEY:'',VISION_PUBLIC_ORIGIN:origin,VISION_ACCESS_TOKEN:token}});
  const base='http://127.0.0.1:' + port;
  try {
    await Promise.race([once(server.stdout,'data'),once(server,'exit').then(() => {throw Error('Server exited');})]);
    assert.match(await (await fetch(base)).text(),/view-settings/);
    assert.equal((await fetch(base+'/app.js')).status,200);
    assert.equal((await fetch(base+'/.env.example')).status,404);
    const pre=await fetch(base+'/api/analyze',{method:'OPTIONS',headers:{Origin:origin}});
    assert.equal(pre.status,204);
    assert.equal(pre.headers.get('access-control-allow-origin'),origin);
    const request=(auth, origin = 'https://zzea-zzea.github.io') => fetch(base+'/api/analyze',{method:'POST',headers:{'Content-Type':'application/json','Origin':origin,...(auth ? {Authorization:'Bearer ' + token} : {})},body:JSON.stringify({images:[fixture]})});
    assert.equal((await request(true,'https://example.com')).status,403);
    assert.equal((await request(false)).status,401);
    assert.equal((await request(true)).status,503);
  } finally { server.kill(); }
});
