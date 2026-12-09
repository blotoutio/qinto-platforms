import type { DashboardState, Intent } from '../services/types'

export type ReadyState = Extract<DashboardState, { step: 'ready' }>

export type StepAction = { label: string } & ({ intent: Intent } | { href: string; target: '_top' | '_blank' })

export type SetupItem = { title: string; details: string; done: boolean; action?: StepAction }

export type NextStep = {
  heading: string
  body: string
  tone: 'success' | 'warning' | 'critical'
  action?: StepAction
}

export type Field = (key: string) => string | null
