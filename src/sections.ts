import type { Model, Store } from './model.ts'
import type { Values } from './theme.ts'

export type SectionProps<Settings = Values> = { id: string; settings: Settings; store: Store; model: Model; preview: boolean }
export type SectionComponent = (props: SectionProps<any>) => any

export const sections: Readonly<Record<string, SectionComponent>> = {}
