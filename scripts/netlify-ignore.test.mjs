// @vitest-environment node
// T-0042, T-0043 (D-0045): runs scripts/netlify-ignore.mjs in throwaway git repositories, the
// way Netlify runs it, and checks its exit code (0 skips the build, 1 builds).
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { isDocsOnlyChange, isDocsOnlyPath } from './netlify-ignore.mjs'

const script = resolve(dirname(fileURLToPath(import.meta.url)), 'netlify-ignore.mjs')
const root = mkdtempSync(join(tmpdir(), 'netlify-ignore-'))
let count = 0

// Each case makes its own repositories and runs git several times: slow on Windows.
vi.setConfig({ testTimeout: 60_000 })

afterAll(() => rmSync(root, { recursive: true, force: true }))

function git(cwd, ...args) {
  return execFileSync(
    'git',
    ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args],
    { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  ).trim()
}

function write(cwd, path, text = `${path} ${++count}\n`) {
  mkdirSync(dirname(join(cwd, path)), { recursive: true })
  writeFileSync(join(cwd, path), text)
}

function commit(cwd, paths, message = 'change') {
  for (const path of paths) write(cwd, path)
  git(cwd, 'add', '-A')
  git(cwd, 'commit', '--quiet', '-m', message)
  return git(cwd, 'rev-parse', 'HEAD')
}

/** A repository with a `main` commit, `origin/main` pointing at it, and a branch `pr`. */
function repo() {
  const cwd = join(root, `r${++count}`)
  mkdirSync(cwd)
  git(cwd, 'init', '--quiet', '-b', 'main')
  const main = commit(cwd, ['src/main.ts', 'docs/tasks/T-0001.md', 'docs/a.md', 'README.md', 'LICENSE'], 'main')
  git(cwd, 'update-ref', 'refs/remotes/origin/main', main)
  git(cwd, 'checkout', '--quiet', '-b', 'pr')
  return { cwd, main }
}

function run(cwd, env) {
  const clean = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !['CONTEXT', 'COMMIT_REF', 'CACHED_COMMIT_REF'].includes(key)),
  )
  for (const [key, value] of Object.entries(env)) if (value !== undefined) clean[key] = value
  const result = spawnSync(process.execPath, [script], { cwd, env: clean, encoding: 'utf8' })
  return { exit: result.status, log: result.stdout }
}

function preview(paths) {
  const { cwd } = repo()
  const head = commit(cwd, paths)
  return run(cwd, { CONTEXT: 'deploy-preview', COMMIT_REF: head, CACHED_COMMIT_REF: head })
}

describe('the docs-only path rule', () => {
  it('accepts docs/ and root Markdown only', () => {
    expect(isDocsOnlyPath('docs/tasks/T-0042.md')).toBe(true)
    expect(isDocsOnlyPath('docs/img/x.png')).toBe(true)
    expect(isDocsOnlyPath('README.md')).toBe(true)
    expect(isDocsOnlyPath('src/notes.md')).toBe(false)
    expect(isDocsOnlyPath('docsx/a.md')).toBe(false)
    expect(isDocsOnlyPath('LICENSE')).toBe(false)
    expect(isDocsOnlyChange([])).toBe(false)
  })
})

describe('netlify-ignore, deploy preview (D-0045: every preview skips)', () => {
  const D0045 = /netlify-ignore: skip \(D-0045[^)]*\)/

  function expectSkip(result) {
    expect(result.exit, result.log).toBe(0)
    expect(result.log).toMatch(D0045)
    expect(result.log).toMatch(/CONTEXT=deploy-preview/)
  }

  it('skips when only docs/ changed since main', () => {
    expectSkip(preview(['docs/tasks/T-0002.md', 'docs/decisions/D-0001.md']))
  })

  it('skips when src/ changed', () => {
    expectSkip(preview(['src/x.ts']))
  })

  it('skips when docs/ and src/ both changed', () => {
    expectSkip(preview(['docs/b.md', 'src/x.ts']))
  })

  for (const path of ['netlify.toml', 'scripts/netlify-ignore.mjs', 'package.json', 'pnpm-lock.yaml']) {
    it(`skips when ${path} changed`, () => {
      expectSkip(preview([path]))
    })
  }

  it('skips on an empty range', () => {
    const { cwd, main } = repo()
    expectSkip(run(cwd, { CONTEXT: 'deploy-preview', COMMIT_REF: main, CACHED_COMMIT_REF: main }))
  })

  it('skips when COMMIT_REF is unset', () => {
    const { cwd, main } = repo()
    commit(cwd, ['src/x.ts'])
    const result = run(cwd, { CONTEXT: 'deploy-preview', CACHED_COMMIT_REF: main })
    expectSkip(result)
    expect(result.log).toMatch(/COMMIT_REF=\(unset\)/)
  })

  it('skips in a directory that is not a git repository', () => {
    const cwd = join(root, `plain${++count}`)
    mkdirSync(cwd)
    const sha = '0123456789abcdef0123456789abcdef01234567'
    expectSkip(run(cwd, { CONTEXT: 'deploy-preview', COMMIT_REF: sha, CACHED_COMMIT_REF: sha }))
  })

  it('skips before any git command: git is not on PATH', () => {
    const { cwd } = repo()
    const head = commit(cwd, ['src/x.ts'])
    expectSkip(run(cwd, { CONTEXT: 'deploy-preview', COMMIT_REF: head, PATH: '', Path: '' }))
  })
})

describe('netlify-ignore, production', () => {
  function production(paths) {
    const { cwd, main } = repo()
    git(cwd, 'checkout', '--quiet', 'main')
    const head = commit(cwd, paths)
    return { cwd, main, head }
  }

  it('skips a docs-only commit after the cached one', () => {
    const { cwd, main, head } = production(['docs/tasks/T-0002.md'])
    const result = run(cwd, { CONTEXT: 'production', COMMIT_REF: head, CACHED_COMMIT_REF: main })
    expect(result.exit, result.log).toBe(0)
  })

  it('builds a code commit after the cached one', () => {
    const { cwd, main, head } = production(['src/x.ts'])
    expect(run(cwd, { CONTEXT: 'production', COMMIT_REF: head, CACHED_COMMIT_REF: main }).exit).toBe(1)
  })

  for (const [name, cached] of [
    ['equal to COMMIT_REF', 'head'],
    ['unset', undefined],
    ['an unknown sha', '0123456789abcdef0123456789abcdef01234567'],
  ]) {
    it(`builds when CACHED_COMMIT_REF is ${name}`, () => {
      const { cwd, head } = production(['docs/b.md'])
      const result = run(cwd, {
        CONTEXT: 'production',
        COMMIT_REF: head,
        CACHED_COMMIT_REF: cached === 'head' ? head : cached,
      })
      expect(result.exit, result.log).toBe(1)
    })
  }

  it('builds when CACHED_COMMIT_REF is not an ancestor of COMMIT_REF', () => {
    const { cwd, head } = production(['docs/b.md'])
    git(cwd, 'checkout', '--quiet', 'pr')
    const other = commit(cwd, ['docs/c.md'])
    const result = run(cwd, { CONTEXT: 'production', COMMIT_REF: head, CACHED_COMMIT_REF: other })
    expect(result.exit, result.log).toBe(1)
  })

  it('skips when only root Markdown and docs files changed', () => {
    const { cwd, main, head } = production(['README.md', 'AGENTS.md', 'CLAUDE.md', 'docs/lessons.md', 'docs/deploy/netlify.md'])
    const result = run(cwd, { CONTEXT: 'production', COMMIT_REF: head, CACHED_COMMIT_REF: main })
    expect(result.exit, result.log).toBe(0)
    expect(result.log).toMatch(/skip \(docs-only change\)/)
  })

  for (const path of [
    'deploy/nas/README.md',
    '.claude/agents/x.md',
    'src/notes.md',
    'public/x.md',
    'e2e/x.md',
    'backend/x.md',
    'netlify.toml',
    'scripts/netlify-ignore.mjs',
    'vite.config.ts',
    'package.json',
    'pnpm-lock.yaml',
    'LICENSE',
  ]) {
    it(`builds when ${path} changed`, () => {
      const { cwd, main, head } = production([path])
      const result = run(cwd, { CONTEXT: 'production', COMMIT_REF: head, CACHED_COMMIT_REF: main })
      expect(result.exit, result.log).toBe(1)
      expect(result.log).toMatch(/build \(a changed path is not docs-only\)/)
    })
  }

  it('builds when a docs file changed and a src/ file was deleted', () => {
    const { cwd, main } = repo()
    git(cwd, 'checkout', '--quiet', 'main')
    unlinkSync(join(cwd, 'src/main.ts'))
    const head = commit(cwd, ['docs/b.md'], 'docs and delete')
    const result = run(cwd, { CONTEXT: 'production', COMMIT_REF: head, CACHED_COMMIT_REF: main })
    expect(result.exit, result.log).toBe(1)
    expect(result.log).toContain('src/main.ts')
  })

  it('builds on a rename from src/ into docs/', () => {
    const { cwd, main } = repo()
    git(cwd, 'checkout', '--quiet', 'main')
    git(cwd, 'mv', 'src/main.ts', 'docs/main.ts')
    git(cwd, 'commit', '--quiet', '-m', 'rename')
    const head = git(cwd, 'rev-parse', 'HEAD')
    const result = run(cwd, { CONTEXT: 'production', COMMIT_REF: head, CACHED_COMMIT_REF: main })
    expect(result.exit, result.log).toBe(1)
    expect(result.log).toContain('src/main.ts')
  })
})

describe('netlify-ignore, other contexts', () => {
  for (const context of ['branch-deploy', undefined]) {
    it(`builds a docs-only change when CONTEXT is ${context ?? 'unset'}`, () => {
      const { cwd, main } = repo()
      const head = commit(cwd, ['docs/b.md'])
      expect(run(cwd, { CONTEXT: context, COMMIT_REF: head, CACHED_COMMIT_REF: main }).exit).toBe(1)
    })
  }

  it('builds a docs-only change when CONTEXT is Deploy-Preview (wrong case)', () => {
    const { cwd, main } = repo()
    const head = commit(cwd, ['docs/b.md'])
    const result = run(cwd, { CONTEXT: 'Deploy-Preview', COMMIT_REF: head, CACHED_COMMIT_REF: main })
    expect(result.exit, result.log).toBe(1)
    expect(result.log).toMatch(/build \(context Deploy-Preview always builds\)/)
  })

  for (const context of ['production', 'branch-deploy']) {
    it(`builds when COMMIT_REF is unset (${context})`, () => {
      const { cwd, main } = repo()
      commit(cwd, ['docs/b.md'])
      const result = run(cwd, { CONTEXT: context, CACHED_COMMIT_REF: main })
      expect(result.exit, result.log).toBe(1)
      expect(result.log).toMatch(/build \(COMMIT_REF is unset\)/)
    })
  }
})
