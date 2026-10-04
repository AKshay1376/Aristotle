import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile, unlink } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const css = await readFile('src/workspace/tokens.css', 'utf8') + await readFile('src/styles.css', 'utf8')
const rule = selector => css.slice(css.indexOf(selector + ' {')).split('}')[0]
const token = name => {
  const value = new RegExp(`${name}:\\s*([^;]+);`).exec(css)?.[1]
  assert.ok(value, `Missing token ${name}`); return value
}
const rgb = value => value.startsWith('#') ? value.slice(1).match(/../g).map(v => parseInt(v, 16)) : value.match(/[\d.]+/g).map(Number)
const luminance = values => values.map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
const contrast = (a, b) => { const values = [luminance(a), luminance(b)].sort((a,b)=>b-a); return (values[0]+0.05)/(values[1]+0.05) }
const over = (color, base) => color.slice(0, 3).map((v,i)=>v*(color[3] ?? 1)+base[i]*(1-(color[3] ?? 1)))

test('material tokens and three border/depth levels are centralized, with restrained glass values', () => {
  for (const name of ['--at-bg','--at-surface','--at-surface-raised','--at-border','--at-border-interactive',
    '--at-border-focus','--glass-bg','--glass-bg-strong','--glass-bg-subtle','--glass-fallback',
    '--glass-border','--glass-highlight','--glass-blur','--glass-blur-soft','--glass-saturation',
    '--shadow-floating','--shadow-menu','--shadow-card','--accent-soft','--accent-hover','--accent-glow']) token(name)
  assert.equal(token('--glass-blur'), '22px'); assert.equal(token('--glass-saturation'), '125%')
  assert.equal(token('--at-radius-shell'), '20px')
})

test('reading content stays opaque; full viewport and nested controls are never blurred', () => {
  for (const selector of ['.card-surface','.chat-answer','.knowledge-map-root','.knowledge-visual-block','.infographic-block']) {
    assert.match(rule(selector), /background: var\(--at-surface\)/, selector)
    assert.doesNotMatch(rule(selector), /backdrop-filter/, selector)
  }
  assert.doesNotMatch(rule('.app-shell'), /backdrop-filter:/)
  assert.doesNotMatch(rule('.glass-soft'), /backdrop-filter/)
  const blurRules = [...css.matchAll(/([^{}]+)\{[^{}]*backdrop-filter:\s*blur\(/g)].map(m=>m[1].trim())
  assert.deepEqual(blurRules, ['.glass-strong', '.composer-shell'])
  assert.match(rule('.panel-content'), /background: var\(--at-bg\)/)
})

test('opaque fallback, reduced transparency, forced colors and reduced motion keep the UI usable', () => {
  assert.match(rule('.glass-strong'), /background: var\(--glass-fallback\)/)
  assert.match(css, /@supports \(\(backdrop-filter:/)
  assert.match(css, /prefers-reduced-transparency: reduce/)
  assert.match(css, /backdrop-filter: none/)
  assert.match(css, /forced-colors: active/)
  assert.match(css, /prefers-reduced-motion: reduce/)
  assert.doesNotMatch(css, /transition:[^;]*(?:\ball\b|backdrop-filter)|@keyframes|transform:\s*scale/)
})

test('body and secondary text pass 4.5:1 on content, fallback and bounded glass surfaces', () => {
  const base = rgb(token('--at-bg')), surface = rgb(token('--at-surface'))
  const backgrounds = [base, surface, rgb(token('--at-surface-raised')), rgb(token('--glass-fallback')),
    over(rgb(token('--glass-bg-subtle')), surface), over(rgb(token('--glass-bg-hover')), surface),
    over(rgb(token('--glass-bg-strong')), [255,255,255]), over(rgb(token('--glass-bg')), [255,255,255])]
  for (const name of ['--at-text','--at-muted','--at-muted-subtle']) {
    for (const bg of backgrounds) assert.ok(contrast(rgb(token(name)), bg) >= 4.5, `${name} must retain text contrast`)
  }
  assert.ok(contrast(rgb(token('--at-border-focus')), surface) >= 3)
  assert.ok(contrast(rgb(token('--accent-ink')), rgb(token('--at-accent'))) >= 4.5)
})

test('responsive boundaries, focus and scrollbars are scoped to extension UI', () => {
  assert.match(css, /html, body, #root \{ min-width: 0/)
  assert.match(css, /@media \(max-width: 320px\)/)
  assert.match(rule('.composer-shell:focus-within'), /outline: 2px solid var\(--at-border-focus\)/)
  assert.match(rule('.composer-shell textarea:focus-visible'), /outline: none/)
  assert.match(rule('.project-picker:focus-within'), /outline: 2px solid var\(--at-border-focus\)/)
  assert.match(rule('.material-reflection::before'), /pointer-events: none/)
  assert.match(css, /\.app-shell ::-webkit-scrollbar/)
  assert.doesNotMatch(css, /(?:^|\n)\s*::-webkit-scrollbar/)
  assert.doesNotMatch(rule('.model-picker'), /min-width:\s*\d+px/)
})

const output = new URL('./.glass-ui-bundle.mjs', import.meta.url)
await build({ stdin: { sourcefile: 'glass-ui-entry.tsx', resolveDir: process.cwd(), contents: `
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Header from './src/components/Header'
import Composer from './src/components/Composer'
import ProjectContextBar from './src/components/ProjectContextBar'
import ApplyProjectChooser from './src/components/ApplyProjectChooser'
import InsightCard from './src/components/InsightCard'
import Chat from './src/components/Chat'
import { ActiveProjectContext } from './src/projects/ActiveProjectContext'
export const renderHeader = () => renderToStaticMarkup(React.createElement(Header))
export const renderComposer = value => renderToStaticMarkup(React.createElement(Composer, {value,onChange(){},onSend(){},inputRef:{current:null}}))
export const renderProject = project => renderToStaticMarkup(React.createElement(ActiveProjectContext.Provider,
 {value:{project,projectId:project?.id,select(){},linkedInsightCount:2,memoryAvailability:'ready'}},
 React.createElement(ProjectContextBar,{projects:project?[project]:[],useContext:false,onContext(){},onVisualize(){},onChooseApply(){},busy:false})))
export const renderChooser = () => renderToStaticMarkup(React.createElement(ApplyProjectChooser,{projects:[],onSelect(){},onNew(){},onCancel(){}}))
export const renderInsight = () => renderToStaticMarkup(React.createElement(InsightCard,{heading:'A grounded insight',body:'Readable text',timestamp:7,onSeek(){}}))
export const renderChat = () => renderToStaticMarkup(React.createElement(Chat,{messages:[{id:'answer',role:'assistant',content:'A readable answer.'}],status:'idle'}))
` }, bundle: true, outfile: fileURLToPath(output), format: 'esm', platform: 'node',
  define: { 'import.meta.env': JSON.stringify({ VITE_ATREUS_ENVIRONMENT: 'development' }) },
  external: ['react','react-dom/server'] })
let api
try { api = await import(output.href) } finally { await unlink(output).catch(()=>{}) }

test('existing header, model trigger, chooser and composer use semantic material classes and accessible controls', () => {
  assert.match(api.renderHeader(), /panel-header material-reflection/)
  assert.match(api.renderHeader(), /aria-label="Aristotle settings"/)
  assert.match(api.renderHeader(), /glass-soft/)
  assert.match(api.renderChooser(), /glass-strong material-reflection/)
  const empty = api.renderComposer(''), filled = api.renderComposer('Question')
  assert.match(filled, /composer-shell material-reflection/)
  assert.match(filled, /<label[^>]*for="chat-input"/)
  assert.match(filled, /aria-label="Send message"/)
  assert.match(empty, /disabled=""/); assert.doesNotMatch(filled, /disabled=""/)
})

test('Project pill shows active/quiet indicators without replacing native selection or context actions', () => {
  const active = api.renderProject({id:'p1',name:'Amari Chocolatier'}), empty = api.renderProject()
  assert.match(active, /project-picker glass-soft[^>]*data-active="true"/)
  assert.match(empty, /data-active="false"/); assert.match(empty, /No Project/)
  assert.match(active, /<select id="active-project"/)
  assert.match(active, /Use Project Context/); assert.match(active, /Visualize for Project/)
  assert.match(active, /project-indicator[^>]*aria-hidden="true"/)
})

test('insight references stay buttons and assistant answers stay solid content', () => {
  const insight = api.renderInsight(), answer = api.renderChat()
  assert.match(insight, /<button[^>]*aria-label="Seek video to 0:07"[^>]*class="reference-pill/)
  assert.match(insight, /Readable text/)
  assert.match(answer, /chat-answer/); assert.doesNotMatch(answer, /glass-strong|glass-soft/)
  assert.match(answer, /A readable answer/)
})
