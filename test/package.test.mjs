import assert from 'node:assert/strict'
import { access, readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

const root = new URL('../', import.meta.url)
const read = path => readFile(new URL(path, root), 'utf8')
const exists = path => access(new URL(path, root))

test('package metadata declares a DSH web bundle', async () => {
  const pkg = JSON.parse(await read('package.json'))
  assert.equal(pkg.name, '@zhming0/dsh-mobile')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.equal(pkg.engines.dsh, '>=0.4.0-rc.1 <0.5.0')
  for (const path of [
    'cordis.patch.yml',
    'client.js',
    'index.js',
    'locale/en.json',
    'locale/zh.json',
  ]) {
    await exists(path)
  }
})

test('bundle patch activates the mobile row', async () => {
  const patch = await read('cordis.patch.yml')
  assert.match(patch, /^\s*-\s+insert:\s*$/m)
  assert.match(patch, /id:\s*mobile-gestures\b/)
  assert.match(patch, /name:\s*['"]@zhming0\/dsh-mobile['"]/)
})

test('locale metadata has titles and descriptions', async () => {
  for (const locale of ['en', 'zh']) {
    const data = JSON.parse(await read(`locale/${locale}.json`))
    assert.ok(data.meta.title)
    assert.ok(data.meta.description)
  }
})

test('host half exports an inert plugin', async () => {
  const mod = await import('../index.js')
  assert.equal(mod.name, 'dsh-mobile')
  assert.equal(typeof mod.apply, 'function')
})

test('browser bundle registers the mobile module', async () => {
  let definition
  const context = {
    window: {
      __ModuleLoader__: {
        load(value) {
          definition = value
        },
      },
    },
  }
  vm.runInNewContext(await read('client.js'), context, { filename: 'client.js' })
  assert.equal(definition.id, '@zhming0/dsh-mobile')
  const client = definition.factory()
  assert.equal(client.name, '@zhming0/dsh-mobile')
  assert.equal(client.inject.length, 1)
  assert.equal(client.inject[0], 'layout')
  assert.equal(typeof client.apply, 'function')
})
