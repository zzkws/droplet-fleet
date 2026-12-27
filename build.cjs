const fs = require('fs'),
  path = require('path')
const src = fs
  .readFileSync('src/main.js', 'utf8')
  .replace('/*SHIPYARD*/', () => fs.readFileSync('src/yard.txt', 'utf8'))
const code = require('esbuild').buildSync({
  stdin: { contents: src, resolveDir: path.resolve('src') },
  loader: { '.jpg': 'dataurl', '.png': 'dataurl', '.mp3': 'binary', '.wdr': 'binary' },
  bundle: true,
  minify: true,
  write: false,
  nodePaths: [process.env.NODE_PATH || 'node_modules', path.resolve('node_modules')],
}).outputFiles[0].text
fs.writeFileSync(
  '开始游戏.html',
  fs
    .readFileSync('src/index.html', 'utf8')
    .replace(
      '<title>',
      () => '<!--\n' + fs.readFileSync('THREE-LICENSE.txt', 'utf8') + '\n-->\n<title>',
    )
    .replace('<script src="game.js"></script>', () => '<script>' + code + '</script>'),
)
// 可选的单文件托管入口。插入启动参数后仍然可以脱离工程目录离线运行。
if (process.argv.includes('--pilot')) {
  const html = fs.readFileSync('开始游戏.html', 'utf8')
  fs.writeFileSync('一键托管水滴.html', html
    .replace('<html lang="zh">', '<html lang="zh" data-autopilot="7">')
    .replace('<title>水滴 · 五国舰阵</title>', '<title>一键托管水滴 · 五国舰阵</title>'))
}
