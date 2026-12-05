// Small local HTTP adapter for the Express APIs used by this app.
// It keeps the project runnable when external npm packages are unavailable.
var http = require('http');
var fs = require('fs');
var path = require('path');

function compile(routePath) {
  var keys = [];
  var escaped = routePath.split('/').map(function (part) {
    if (part.charAt(0) === ':') { keys.push(part.slice(1)); return '([^/]+)'; }
    return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }).join('/');
  return { regex: new RegExp('^' + escaped + '/?$'), keys: keys };
}

function Router() {
  var router = Object.create(Router.prototype);
  router._miniRouter = true;
  router.routes = [];
  return router;
}
['get', 'post'].forEach(function (method) {
  Router.prototype[method] = function (routePath, handler) {
    this.routes.push({ method: method.toUpperCase(), path: routePath, handler: handler });
    return this;
  };
});

function jsonBody() { return function (req, res, next) { next(); }; }
function staticFiles(root) { return { _miniStatic: path.resolve(root) }; }
function mimeType(file) {
  var ext = path.extname(file).toLowerCase();
  return ({ '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8' })[ext] || 'application/octet-stream';
}

function application() {
  var layers = [];
  var app = {
    use: function (prefix, layer) {
      if (typeof prefix !== 'string') { layer = prefix; prefix = '/'; }
      layers.push({ prefix: prefix, layer: layer }); return app;
    },
    get: function (routePath, handler) {
      layers.push({ prefix: '/', route: { method: 'GET', path: routePath, handler: handler } }); return app;
    },
    listen: function (port, callback) {
      var server = http.createServer(function (req, res) {
        var parsed = new URL(req.url, 'http://localhost');
        req.path = decodeURIComponent(parsed.pathname); req.query = {};
        parsed.searchParams.forEach(function (value, key) { req.query[key] = value; });
        req.params = {};
        var chunks = [];
        req.on('data', function (chunk) { chunks.push(chunk); });
        req.on('end', function () {
          var raw = Buffer.concat(chunks).toString('utf8'); req.body = {};
          if (raw) { try { req.body = JSON.parse(raw); } catch (e) { res.statusCode = 400; return res.end('Invalid JSON'); } }
          res.status = function (code) { res.statusCode = code; return res; };
          res.json = function (value) { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(value)); };
          res.send = function (value) {
            if (typeof value === 'object' && value !== null) return res.json(value);
            if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end(String(value));
          };
          res.sendStatus = function (code) { res.statusCode = code; res.end(http.STATUS_CODES[code] || ''); };
          var idx = 0;
          function next() {
            if (res.writableEnded) return;
            if (idx >= layers.length) { res.statusCode = 404; return res.end('Not Found'); }
            var entry = layers[idx++];
            if (req.path.indexOf(entry.prefix) !== 0) return next();
            if (entry.layer && entry.layer._miniStatic) {
              var base = entry.layer._miniStatic;
              var relative = req.path.slice(entry.prefix === '/' ? 1 : entry.prefix.length).replace(/^[/\\]+/, '');
              var target = path.resolve(base, relative || 'index.html');
              if (target.indexOf(base + path.sep) !== 0 && target !== base) return next();
              return fs.stat(target, function (err, stat) {
                if (err || !stat.isFile()) return next();
                res.setHeader('Content-Type', mimeType(target)); fs.createReadStream(target).pipe(res);
              });
            }
            if (entry.layer && entry.layer._miniRouter) {
              for (var ri = 0; ri < entry.layer.routes.length; ri++) {
                var rr = entry.layer.routes[ri];
                var fullPath = (entry.prefix === '/' ? '' : entry.prefix.replace(/\/$/, '')) + rr.path;
                var compiled = compile(fullPath); var match = compiled.regex.exec(req.path);
                if (req.method !== rr.method || !match) continue;
                req.params = {};
                for (var ki = 0; ki < compiled.keys.length; ki++) req.params[compiled.keys[ki]] = decodeURIComponent(match[ki + 1]);
                return rr.handler(req, res);
              }
              return next();
            }
            if (entry.route) {
              var compiledRoute = compile(entry.route.path); var routeMatch = compiledRoute.regex.exec(req.path);
              if (req.method !== entry.route.method || !routeMatch) return next();
              req.params = {};
              for (var pi = 0; pi < compiledRoute.keys.length; pi++) req.params[compiledRoute.keys[pi]] = decodeURIComponent(routeMatch[pi + 1]);
              return entry.route.handler(req, res);
            }
            if (typeof entry.layer === 'function') return entry.layer(req, res, next);
            return next();
          }
          next();
        });
      });
      return server.listen(port, callback);
    }
  };
  return app;
}
application.Router = Router; application.static = staticFiles; application.json = jsonBody;
module.exports = application;
