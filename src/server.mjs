import { generateBrief, generateDraft, model } from './brief.mjs';
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { actors, ApiError, makeProcurement, openDatabase } from './procurement.mjs';

const digest = value => createHash('sha256').update(value).digest();
const contentTypes = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };

async function jsonBody(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new ApiError(415, 'Send an application/json request.');
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 12288) {
      req.resume();
      throw new ApiError(413, 'Request body is too large.');
    }
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new ApiError(400, 'Enter valid JSON.'); }
}

export function createHandler({ db, environment, staticDir = 'dist', log = console.log, send = fetch }) {
  const passwords = actors.map(actor => environment[actor.env]);
  if (passwords.some(password => !password || password.length < 12) ||
      new Set(passwords).size !== actors.length) {
    throw new Error('Set a different password of at least 12 characters for each role account.');
  }
  const tokens = passwords.map(password => digest(encodeURIComponent(password)));
  const procurement = makeProcurement(db);
  const root = resolve(staticDir);

  return async (req, res) => {
    const started = Date.now();
    const path = (req.url ?? '/').split('?')[0];
    const action = path.match(/^\/api\/rfqs\/([1-9]\d{0,14})\/(publish|close|award|quote|brief|draft-email|history)$/);
    const route = action ? '/api/rfqs/:id/' + action[2] :
      ['/', '/health', '/api/workspace', '/api/rfqs'].includes(path) ? path : 'other';
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    res.on('finish', () => log(JSON.stringify({ event: 'request', method: req.method, route,
      status: res.statusCode, duration_ms: Date.now() - started })));
    const json = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    };

    try {
      if (path === '/health' && req.method === 'GET') {
        db.prepare('SELECT id FROM rfqs LIMIT 1').get();
        return json(200, { status: 'ok' });
      }
      if (path.startsWith('/api/')) {
        const auth = req.headers.authorization ?? '';
        const token = auth.startsWith('Bearer ') ? digest(auth.slice(7)) : null;
        const actor = token ? actors[tokens.map(expected => timingSafeEqual(token, expected)).indexOf(true)] : undefined;
        if (!actor) return json(401, { error: 'Enter a valid workspace password.' });
        if (path === '/api/workspace' && req.method === 'GET') return json(200, procurement.workspace(actor));
        if (path === '/api/rfqs' && req.method === 'POST') {
          const created = procurement.create(actor, await jsonBody(req));
          return json(201, { ...procurement.workspace(actor), ...created });
        }
        if (action?.[2] === 'history') {
          if (req.method === 'GET') return json(200, procurement.history(actor, Number(action[1])));
          res.setHeader('Allow', 'GET');
          return json(405, { error: 'Method not allowed.' });
        }
        if (action && req.method === 'POST') {
          const [, id, operation] = action;
          const payload = await jsonBody(req);
          if (operation === 'brief' || operation === 'draft-email') {
            if (actor.role !== 'buyer') throw new ApiError(403, 'Buyer access required.');
            const request = procurement.workspace(actor).rfqs.find(item => item.id === Number(id));
            if (!request) throw new ApiError(404, 'Request not found.');
            async function audited(label, details, generate) {
              const context = { model, ...details };
              let result;
              try { result = await generate(); }
              catch (error) {
                if (error.status === 502 || error.status === 503)
                  procurement.recordAI(actor, request.id, label + ' unavailable', { ...context, status: error.status });
                throw error;
              }
              procurement.recordAI(actor, request.id, label + ' generated', { ...context, brief: result.brief });
              return json(200, result);
            }
            if (operation === 'draft-email') {
              if (request.status !== 'closed') throw new ApiError(409, 'Draft emails after closing quotes and before awarding.');
              const quote = request.quotes.find(item => item.supplier_id === payload?.supplier_id);
              if (!quote) throw new ApiError(400, 'Select a supplier with a quote on this request.');
              return await audited('AI email draft', { quote, goal: payload.goal },
                () => generateDraft(quote, payload.goal, environment.OPENAI_API_KEY, send));
            }
            if (request.status !== 'closed' || request.quotes.length < 2)
              throw new ApiError(409, 'Close quoting with at least two quotes first.');
            return await audited('AI brief', { quotes: request.quotes },
              () => generateBrief(request.quotes, environment.OPENAI_API_KEY, send));
          }
          if (operation === 'quote') procurement.quote(actor, Number(id), payload);
          else procurement.transition(actor, Number(id), operation, payload);
          return json(200, procurement.workspace(actor));
        }
        if (action || path === '/api/rfqs' || path === '/api/workspace') {
          res.setHeader('Allow', path === '/api/workspace' ? 'GET' : 'POST');
          return json(405, { error: 'Method not allowed.' });
        }
      }
      if (req.method === 'GET' && (path === '/' || path.startsWith('/assets/'))) {
        const file = resolve(root, path === '/' ? 'index.html' : '.' + path);
        const type = contentTypes[extname(file)];
        if (file.startsWith(root + sep) && type) {
          const data = await readFile(file);
          res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
          return res.end(data);
        }
      }
      return json(404, { error: 'Page not found.' });
    } catch (error) {
      if (error instanceof ApiError) return json(error.status, { error: error.message });
      if (error.code === 'ENOENT') return json(404, { error: 'Page not found.' });
      log(JSON.stringify({ event: 'request_error', code: error.code ?? 'UNEXPECTED' }));
      return json(500, { error: 'The request could not be completed.' });
    }
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = openDatabase(process.env.DATABASE_PATH ?? 'data/procurement.sqlite');
  const server = createServer(createHandler({ db, environment: process.env }));
  const host = process.env.HOST ?? '127.0.0.1';
  const port = Number(process.env.PORT ?? 8082);
  server.listen(port, host, () => console.log(JSON.stringify({ event: 'listening', host, port })));
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.on(signal, () => server.close(() => db.close()));
  }
}
