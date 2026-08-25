const http = require('http');
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, 'renderer');
const mimeTypes = {'.html':'text/html','.css':'text/css','.js':'application/javascript','.json':'application/json','.png':'image/png'};
http.createServer((req, res) => {
  let filePath = path.join(dir, req.url === '/' ? 'index.html' : req.url);
  let ext = path.extname(filePath);
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, {'Content-Type': mimeTypes[ext] || 'text/plain'});
    res.end(data);
  });
}).listen(1420, () => console.log('Frontend server on http://localhost:1420'));

