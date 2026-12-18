import { build, context } from 'esbuild'
import { cpSync, readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
const watch = process.argv.includes('--watch')
const options = {
  entryPoints: ['src/main.jsx'],
  bundle: true,
  minify: true,
  loader: { '.woff2': 'file', '.woff': 'file' },
  external: ['/farm.png'],
  outfile: 'dist/app.js',
}
if (process.argv.includes('--check')) {
  mkdirSync('.build-tools', { recursive: true })
  await build({
    entryPoints: ['server/render-check.jsx'],
    bundle: true,
    packages: 'external',
    platform: 'node',
    format: 'cjs',
    outfile: '.build-tools/render.cjs',
  })
  await import('./.build-tools/render.cjs')
} else {
  cpSync('public', 'dist', { recursive: true })
  writeFileSync(
    'dist/index.html',
    readFileSync('index.html', 'utf8')
      .replace('/src/main.jsx', '/app.js')
      .replace('</head>', '<link rel="stylesheet" href="/app.css"></head>'),
  )
  if (watch) {
    const ctx = await context(options)
    await ctx.rebuild()
    await ctx.watch()
    await import('./server/index.js')
  } else {
    const client = await build({ ...options, metafile: true })
    const api = await build({
      entryPoints: ['server/index.js'],
      bundle: true,
      minify: true,
      metafile: true,
      platform: 'node',
      target: 'node22',
      format: 'cjs',
      outfile: 'release/CropLedger.cjs',
    })
    const packages = new Set(
      [...Object.keys(client.metafile.inputs), ...Object.keys(api.metafile.inputs)]
        .map((name) => name.match(/^.*node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0])
        .filter(Boolean),
    )
    const notices = []
    for (const pkg of packages) {
      const file = readdirSync(pkg).find((f) => /^licen[cs]e(?:\.|$)/i.test(f))
      if (file) notices.push(pkg + '\n' + readFileSync(pkg + '/' + file, 'utf8'))
    }
    writeFileSync('release/THIRD_PARTY_NOTICES.txt', notices.join('\n\n'))
    cpSync('dist', 'release/dist', { recursive: true })
    cpSync('README.md', 'release/README.md')
    cpSync('Start CropLedger.cmd', 'release/Start CropLedger.cmd')
  }
}
