import { MODEL_VERSION, type LandingPage, type Model } from './model.ts'

// Só o typecheck confere: sem o `as const`, a versão de um modelo montado sem anotação vira `number` e não cabe no `Model`.
const base = () => ({ version: MODEL_VERSION })
const built: Pick<Model, 'version'> = base()

const landing: LandingPage = { id: '5f0c9e7a-3b1d-4c8e-9a2f-6d4b1e0c7a35', slug: 'oferta' }
