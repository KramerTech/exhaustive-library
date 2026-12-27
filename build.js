// node build.js → index.html (plain concatenation, nothing minified)
const fs = require('fs'), r = f => fs.readFileSync(__dirname + '/src/' + f, 'utf8');
fs.writeFileSync(__dirname + '/index.html', r('page.html').replace('/*SOURCES*/', () => ['engine.js', 'big.js', 'world.js', 'tour.js', 'grid.js', 'touch.js', 'app.js'].map(r).join('\n')));
