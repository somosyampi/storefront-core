import { MODEL_VERSION, type Model } from './model.ts'

// Quem confere isto é o `npm run typecheck`: sem o `as const`, a versão de um modelo montado sem anotação vira `number` e
// não cabe no `Model`.
const base = () => ({ version: MODEL_VERSION })
const built: Pick<Model, 'version'> = base()
