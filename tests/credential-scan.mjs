import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'

// Values are compared in memory only. Failure output must never contain them.
const secretNames = ['GEMINI_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'XAI_API_KEY',
  'MISTRAL_API_KEY', 'GROQ_API_KEY', 'SERPAPI_API_KEY', 'SUPABASE_SERVICE_ROLE_KEY',
  'ATREUS_OPENAI_COMPATIBLE_API_KEY']
const environment = { ...process.env }
const processValues = secretNames.map((name) => environment[name]).filter(Boolean)
const localEnv = await readFile('.env', 'utf8').catch(() => '')
for (const line of localEnv.split(/\r?\n/)) {
  const match = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line)
  if (match && secretNames.includes(match[1])) environment[match[1]] = match[2].replace(/^['"]|['"]$/g, '')
}
const values = [...new Set([...processValues, ...secretNames.map((name) => environment[name]).filter(Boolean)])]
const patterns = /AIza[\w-]{30,}|xai-[\w-]{30,}|gsk_[\w-]{30,}|sk-(?:proj-)?[\w-]{30,}/
let count = 0
async function scan(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) { await scan(path); continue }
    assert.ok(!entry.name.startsWith('.env') && !entry.name.endsWith('.map'), 'Environment file or source map shipped')
    const text = await readFile(path, 'utf8')
    assert.ok(!values.some((value) => text.includes(value)), 'Configured credential present in generated output')
    assert.ok(!patterns.test(text), 'Credential pattern present in generated output')
    if (entry.name.endsWith('.html'))
      assert.ok(!/<script\b[^>]*src\s*=\s*['"](?:https?:)?\/\//i.test(text), 'Remote executable script shipped')
    count++
  }
}
const extensionDir = process.argv[2] ?? 'dist'
assert.ok(['dist', 'dist-production'].includes(extensionDir), 'Unexpected extension output directory')
await scan(extensionDir)
await scan('server-dist')
const manifest = JSON.parse(await readFile(`${extensionDir}/manifest.json`, 'utf8'))
assert.ok(!manifest.externally_connectable, 'Unexpected external messaging exposure')
assert.equal(manifest.web_accessible_resources?.length, 1, 'Unexpected resource exposure group')
const exposed = manifest.web_accessible_resources[0]
assert.deepEqual(exposed.matches, ['http://*/*', 'https://*/*'])
assert.ok(exposed.resources.includes('floating.html'), 'Missing authorized floating entry')
for (const resource of exposed.resources) {
  assert.ok(resource === 'floating.html' || /^assets\/[\w.-]+\.(?:js|css)$/.test(resource), 'Privileged or wildcard resource exposed')
  await readFile(join(extensionDir, resource))
}
assert.ok(!manifest.action.default_popup, 'A popup must not compete with the side panel')
assert.ok(!(await readdir(extensionDir)).includes('popup.html'), 'Competing popup shipped')
await readFile(join(extensionDir, 'floating.html'))
assert.equal(manifest.content_security_policy.extension_pages, "script-src 'self'; object-src 'self'")
const assets = [manifest.side_panel.default_path, manifest.background.service_worker,
  ...manifest.content_scripts.flatMap((script) => script.js), ...Object.values(manifest.icons)]
for (const asset of assets) {
  const path = resolve(extensionDir, asset)
  assert.ok(path.startsWith(`${resolve(extensionDir)}\\`) || path.startsWith(`${resolve(extensionDir)}/`), 'Manifest asset escapes dist')
  await readFile(path)
}
const ignore = await readFile('.gitignore', 'utf8')
assert.ok(/^\.env$/m.test(ignore), 'Missing .env ignore rule')
console.log(`Credential/build scan passed: ${count} files; no configured secrets, key patterns, .env, source maps, or remote HTML scripts; manifest assets present.`)
