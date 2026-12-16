import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { parseInput, analyze, providers } from './api/analyze.mjs';

const provider = process.env.VISION_PROVIDER || 'gemini', cfg = providers[provider];
if (!cfg) throw Error('VISION_PROVIDER must be gemini or openai');
const key = process.env[cfg.key], model = process.env.VISION_MODEL || cfg.model;
const port = Number(process.env.PORT || 8787), cap = 14 * 1024 * 1024;
const quota = Number(process.env.VISION_REQUEST_LIMIT || 12);
if (!Number.isInteger(quota) || quota < 1) throw Error('VISION_REQUEST_LIMIT must be a positive integer');
const publicOrigin = process.env.VISION_PUBLIC_ORIGIN || '';
const access = process.env.VISION_ACCESS_TOKEN || '';
if (publicOrigin && (!publicOrigin.startsWith('https://') || new URL(publicOrigin).origin !== publicOrigin || access.length < 24)) {
  throw Error('Cross-origin access requires an exact HTTPS origin and a token of at least 24 characters');
}
let used = 0, inflight = 0, quotaDay = new Date().toISOString().slice(0,10);
function authorized(req) {
  if (!access) return true;
  const value = Buffer.from(req.headers.authorization || '');
  const expected = Buffer.from('Bearer ' + access);
  return value.length === expected.length && timingSafeEqual(value, expected);
}
function json(response, status, data) {
  response.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  response.end(JSON.stringify(data));
}
const staticTypes = { '/':'text/html; charset=utf-8','/index.html':'text/html; charset=utf-8','/app.js':'text/javascript; charset=utf-8','/data.js':'text/javascript; charset=utf-8',
  '/style.css':'text/css; charset=utf-8','/v2.css':'text/css; charset=utf-8','/manifest.webmanifest':'application/manifest+json','/sw.js':'text/javascript; charset=utf-8','/images/app-icon.svg':'image/svg+xml','/images/ingredient-placeholder.svg':'image/svg+xml' };
const server = createServer(async (req,response) => {
  let path;
  try { path = new URL(req.url,'http://local.invalid').pathname; } catch { return json(response,400,{error:'잘못된 주소예요.'}); }
  if (path !== '/api/analyze') {
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(response,405,{error:'지원하지 않는 요청이에요.'});
    const type = Object.hasOwn(staticTypes,path) ? staticTypes[path] : /^\/images\/[a-z][a-z0-9-]*\.jpg$/.test(path) ? 'image/jpeg' : '';
    if (!type) return json(response,404,{error:'찾을 수 없어요.'});
    try {
      const content = await readFile(new URL('.' + (path === '/' ? '/index.html' : path), import.meta.url));
      response.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
      response.end(req.method === 'HEAD' ? undefined : content);
    } catch { json(response,404,{error:'찾을 수 없어요.'}); }
    return;
  }
  const origin = req.headers.origin;
  const cors = Boolean(publicOrigin && origin === publicOrigin);
  if (origin && !cors && origin !== 'http://localhost:' + port && origin !== 'http://127.0.0.1:' + port) return json(response,403,{error:'이 사이트에서는 분석할 수 없어요.'});
  if (req.headers['sec-fetch-site'] === 'cross-site' && !cors) return json(response,403,{error:'이 사이트에서는 분석할 수 없어요.'});
  if (cors) {
    response.setHeader('Access-Control-Allow-Origin', publicOrigin);
    response.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
    response.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');
    response.setHeader('Vary','Origin');
  }
  if (req.method === 'OPTIONS' && cors) { response.writeHead(204,{'Cache-Control':'no-store'}); return response.end(); }
  if (req.method === 'GET') return json(response,200,{configured:Boolean(key),requiresToken:Boolean(access),authorized:authorized(req)});
  if (req.method !== 'POST') return json(response,405,{error:'지원하지 않는 요청이에요.'});
  if (!authorized(req)) return json(response,401,{error:'분석 서버 접근 토큰을 확인해 주세요.'});
  if (!key) return json(response,503,{error:'사진 분석 서버에 모델 키가 설정되지 않았어요.'});
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return json(response,415,{error:'요청 형식을 확인해 주세요.'});
  if (Number(req.headers['content-length'] || 0) > cap) return json(response,413,{error:'전체 사진 용량을 줄여 주세요.'});
  const day = new Date().toISOString().slice(0,10);
  if (day !== quotaDay) { used = 0; quotaDay = day; }
  if (used >= quota || inflight >= 2) return json(response,429,{error:'분석 한도에 도달했거나 분석 중이에요.'});
  inflight++;
  try {
    let size = 0; const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > cap) { json(response,413,{error:'전체 사진 용량을 줄여 주세요.'}); return; }
      chunks.push(chunk);
    }
    let images;
    try { images = parseInput(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
    catch (e) { return json(response,400,{error:e instanceof SyntaxError ? '요청을 읽을 수 없어요.' : e.message}); }
    used++;
    try { json(response,200,await analyze(images,{provider,model,key})); }
    catch { json(response,502,{error:'AI 분석에 실패했어요. 서버 모델이나 연결을 확인해 주세요.'}); }
  } catch { if (!response.headersSent && !response.destroyed) json(response,400,{error:'요청을 받지 못했어요.'}); }
  finally { inflight--; }
});
server.requestTimeout = 15000;
server.listen(port,'127.0.0.1',() => console.log('http://127.0.0.1:' + port + '/ · 사진 분석 ' + (key ? '활성' : '비활성')));
