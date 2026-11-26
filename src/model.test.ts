import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MODEL_VERSION, type Model } from './model.ts'

test('a versão continua literal num modelo montado sem anotação', () => {
  const base = () => ({ version: MODEL_VERSION })
  const model: Pick<Model, 'version'> = base()
  assert.equal(model.version, 2)
})
