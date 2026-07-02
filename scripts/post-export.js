const fs = require('fs')
const path = require('path')

const OUT_DIR = path.resolve(process.cwd(), 'out')

function walk(dir, callback) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walk(fullPath, callback)
    } else {
      callback(fullPath)
    }
  }
}

function getRelativePrefix(fromDir) {
  const relative = path.relative(OUT_DIR, fromDir)
  const depth = relative.split(path.sep).filter(Boolean).length
  return depth === 0 ? './' : Array(depth).fill('..').join('/') + '/'
}

let copied = 0

walk(OUT_DIR, (filePath) => {
  if (!filePath.endsWith('.html')) return
  const baseName = path.basename(filePath, '.html')
  if (baseName === 'index' || baseName === '404') return

  const dirPath = path.join(path.dirname(filePath), baseName)
  if (fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory()) {
    const indexPath = path.join(dirPath, 'index.html')
    if (!fs.existsSync(indexPath)) {
      let html = fs.readFileSync(filePath, 'utf8')

      // The copied file lives inside a subfolder (e.g. out/login/index.html),
      // so relative asset paths must point back to out/_next/.
      const prefix = getRelativePrefix(dirPath)
      html = html.replace(/\.\/_next\//g, `${prefix}_next/`)
      html = html.replace(/\.\/manifest\.json/g, `${prefix}manifest.json`)

      fs.writeFileSync(indexPath, html)
      copied++
    }
  }
})

if (copied > 0) {
  console.log(`[post-export] Copied ${copied} HTML file(s) into matching folders for Tauri compatibility.`)
}
