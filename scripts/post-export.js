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

let copied = 0

walk(OUT_DIR, (filePath) => {
  if (!filePath.endsWith('.html')) return
  const baseName = path.basename(filePath, '.html')
  if (baseName === 'index' || baseName === '404') return

  const dirPath = path.join(path.dirname(filePath), baseName)
  if (fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory()) {
    const indexPath = path.join(dirPath, 'index.html')
    if (!fs.existsSync(indexPath)) {
      fs.copyFileSync(filePath, indexPath)
      copied++
    }
  }
})

if (copied > 0) {
  console.log(`[post-export] Copied ${copied} HTML file(s) into matching folders for Tauri compatibility.`)
}
