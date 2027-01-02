import assert from 'node:assert/strict'
import {globSync, readFileSync, statSync} from 'node:fs'
import {dirname, join, relative, resolve} from 'node:path'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))

// Keep local handbook links and legacy anchors working when pages are shortened or translated.
test('Repository guides link to existing files and sections', () => {
  const files = globSync(['*.md', '.github/*.md', 'docs/*.md', 'design/*.md', 'preview/*.md', 'apps/*/*.md'], {cwd: root})
  const guides = new Map(files.map(file => {
    const path = resolve(root, file)
    return [path, readFileSync(path, 'utf8').replace(/^```[^]*?^```/gm, '')]
  }))
  const broken = []
  for (const [file, text] of guides) {
    for (const [, href] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^(?:https?:|mailto:|\/)/i.test(href)) continue
      const [path, anchor] = decodeURIComponent(href).split('#')
      let target = path ? resolve(dirname(file), path) : file
      const stat = statSync(target, {throwIfNoEntry: false})
      if (stat?.isDirectory()) target = join(target, 'README.md')
      const content = guides.get(target)
      if (stat && (!anchor || !target.endsWith('.md') || content?.includes('id="' + anchor + '"'))) continue
      if (content && [...content.matchAll(/^#+ (.+)$/gm)].some(([, title]) =>
        title.toLowerCase().replace(/[^\p{L}\d _-]/gu, '').replaceAll(' ', '-') === anchor)) continue
      broken.push(relative(root, file) + ' → ' + href)
    }
  }
  assert.deepEqual(broken, [])
})
