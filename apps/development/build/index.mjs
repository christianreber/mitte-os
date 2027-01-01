import { execFile } from 'node:child_process'
import { lstat, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'

const execute = promisify(execFile)
const root = resolve(import.meta.dirname, '../../..')
const helper = 'apps/expo/src/domain/development-commit.ts'
const media = ['media/favicon.png', 'media/geist.woff2', 'icons/hugeicons.svg']
const sources = [
  'apps/expo/app.config.js', 'apps/expo/app.json', 'apps/expo/assets', 'apps/expo/package.json',
  'apps/expo/public', 'apps/expo/src', 'apps/expo/tsconfig.json', 'apps/web/release-notes.js',
  ...media.map(file => 'apps/web/' + file)
]
const original = 'export function commitLabel(commit: string): string {\n  return commit.slice(0, 7)\n}\n'
const revision = /^[0-9a-f]{40}$/
const clean = { PATH: process.env.PATH, LANG: 'C.UTF-8' }
let active = false

function check(condition) {
  if (!condition) throw new Error('Unapproved preview candidate')
}

async function git(signal, args, input) {
  const operation = execute('git', ['--no-replace-objects', ...args], {
    cwd: root, env: clean, signal, encoding: input ? 'buffer' : 'utf8', maxBuffer: 8 * 1024 * 1024
  })
  operation.child.stdin.on('error', () => {})
  operation.child.stdin.end(input)
  try {
    return (await operation).stdout
  } catch {
    signal.throwIfAborted()
    throw new Error('Unapproved preview candidate')
  }
}

// The manager selects the trusted base. Never build an arbitrary detached
// tree, merge, mode change or a patch that also edits build configuration.
async function validate(base, candidate, signal) {
  check(typeof base === 'string' && revision.test(base) && typeof candidate === 'string' && revision.test(candidate))
  await git(signal, ['merge-base', '--is-ancestor', base, 'HEAD'])
  await git(signal, ['diff', '--quiet', '--no-ext-diff', base, 'HEAD', '--', 'apps/expo/package-lock.json'])
  check((await git(signal, ['rev-list', '--parents', '-1', candidate])).trim() === candidate + ' ' + base)
  const raw = await git(signal, ['diff-tree', '--no-commit-id', '--no-renames', '--no-abbrev', '-r', '-z', base, candidate])
  const [change, path, tail, extra] = raw.split('\0')
  check(/^:100644 100644 [a-f0-9]{40} [a-f0-9]{40} M$/.test(change) && path === helper && tail === '' && extra === undefined)
  check(await git(signal, ['cat-file', 'blob', base + ':' + helper]) === original)
  const edited = await git(signal, ['cat-file', 'blob', candidate + ':' + helper])
  const variants = new Map([
    ['`Ausgangscommit ${commit.slice(0, 7)}`', 'Ausgangscommit ' + base.slice(0, 7)],
    ['`Basis ${commit.slice(0, 10)}`', 'Basis ' + base.slice(0, 10)]
  ])
  const label = [...variants].find(([line]) => original.replace('commit.slice(0, 7)', line) === edited)?.[1]
  check(label)
  const patch = await git(signal, ['diff', '--no-ext-diff', '--no-textconv', '--no-color', base, candidate])
  return { baseCommit: base, candidateCommit: candidate, label, patch }
}

async function exportSources(folder, candidate, signal) {
  const tree = await git(signal, ['ls-tree', '-r', '-z', candidate, '--', ...sources])
  const files = tree.split('\0').filter(Boolean).map(entry => {
    const match = /^100644 blob ([0-9a-f]{40})\t([^\t\r\n]+)$/.exec(entry)
    check(match)
    const [, hash, path] = match
    check(path.split('/').every(part => part && !part.startsWith('.')))
    check(sources.some(name => name === path || path.startsWith(name + '/')))
    return { hash, path }
  })
  check(files.length > 0 && files.length < 1000)
  // Read Git objects directly to avoid checkout filters, symlinks, .env files
  // or uncommitted changes from another session.
  const data = await git(signal, ['cat-file', '--batch'], files.map(f => f.hash + '\n').join(''))
  let cursor = 0
  for (const { path, hash } of files) {
    signal.throwIfAborted()
    const header = data.indexOf(10, cursor)
    const [id, type, size] = data.toString('ascii', cursor, header).split(' ')
    const end = header + 1 + Number(size)
    check(id === hash && type === 'blob' && data[end] === 10)
    const target = join(folder, path)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, data.subarray(header + 1, end), { flag: 'wx' })
    cursor = end + 1
  }
  check(cursor === data.length)
}

async function sandbox(directory, args, signal, input) {
  const run = execute('bwrap', [
    '--unshare-all', '--die-with-parent', '--new-session', '--clearenv',
    '--ro-bind', '/usr/bin', '/usr/bin', '--symlink', '/usr/bin', '/bin',
    '--ro-bind', '/usr/lib', '/usr/lib', '--ro-bind', '/lib', '/lib', '--ro-bind', '/lib64', '/lib64',
    '--ro-bind', '/usr/share', '/usr/share', '--ro-bind', '/etc/fonts', '/etc/fonts',
    '--ro-bind', process.execPath, '/runtime/node', '--ro-bind', join(directory, 'passwd'), '/etc/passwd',
    '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp',
    '--setenv', 'PATH', '/runtime:/usr/bin', '--setenv', 'HOME', '/tmp',
    '--setenv', 'LANG', 'C.UTF-8', '--setenv', 'CI', '1',
    ...args
  ], { env: clean, cwd: directory, signal, killSignal: 'SIGKILL', maxBuffer: 2 * 1024 * 1024 })
  run.child.stdin.on('error', () => {})
  run.child.stdin.end(input)
  try {
    return (await run).stdout
  } catch {
    signal.throwIfAborted()
    // Never propagate captured tool output or local paths to the manager.
    throw new Error(input ? 'Preview verification failed' : 'Expo export failed')
  }
}

export async function buildPreview({ baseCommit, candidateCommit, signal }) {
  signal = AbortSignal.any([signal, AbortSignal.timeout(240000)])
  signal.throwIfAborted()
  if (active) throw new Error('Preview build already running')
  active = true
  let folder
  try {
    const input = await validate(baseCommit, candidateCommit, signal)
    const expo = join(root, 'apps/expo/node_modules')
    const playwright = join(root, 'node_modules/playwright-core')
    const capture = join(import.meta.dirname, 'capture.mjs')
    for (const mount of [expo, playwright, capture]) check(await realpath(mount) === mount)
    folder = await mkdtemp(join(await realpath(tmpdir()), 'mitte-preview-'))
    const source = join(folder, 'source')
    const output = join(folder, 'output')
    await mkdir(output)
    await writeFile(join(folder, 'passwd'), 'preview:x:' + process.getuid() + ':' + process.getgid() + ':Preview:/tmp:/bin/sh\n')
    await exportSources(source, candidateCommit, signal)
    await mkdir(join(source, 'apps/expo/.expo'))
    await mkdir(join(source, 'apps/expo/node_modules'))
    await sandbox(folder, [
      '--ro-bind', source, '/source',
      '--ro-bind', expo, '/source/apps/expo/node_modules',
      '--tmpfs', '/source/apps/expo/.expo', '--bind', output, '/output',
      '--setenv', 'EXPO_OFFLINE', '1', '--setenv', 'EXPO_NO_TELEMETRY', '1',
      '--chdir', '/source/apps/expo', 'node', 'node_modules/expo/bin/cli',
      'export', '--platform', 'web', '--max-workers', '2', '--output-dir', '/output/dist'
    ], signal)
    // Never let a symlink from the writable output select a host bind mount.
    const dist = join(output, 'dist')
    check((await lstat(dist)).isDirectory() && await realpath(dist) === dist)
    const result = await sandbox(folder, [
      '--ro-bind', dist, '/output',
      ...media.flatMap(file => ['--ro-bind', join(source, 'apps/web', file), '/static/' + file]),
      '--ro-bind', playwright, '/tools/node_modules/playwright-core',
      '--ro-bind', capture, '/tools/capture.mjs',
      '--chdir', '/tools', 'node', 'capture.mjs'
    ], signal, JSON.stringify(input))
    signal.throwIfAborted()
    return JSON.parse(result)
  } finally {
    try {
      if (folder) await rm(folder, { recursive: true, force: true, maxRetries: 3 })
    } finally {
      active = false
    }
  }
}
