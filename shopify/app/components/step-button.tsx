import type { StepAction } from './setup-steps'
import { useIntent } from './use-intent'

type Props = { action: StepAction; variant?: 'primary' | 'secondary' }

export function StepButton({ action, variant = 'secondary' }: Props) {
  const { run, pending } = useIntent()

  if ('href' in action) {
    return (
      <s-button variant={variant} href={action.href} target={action.target}>
        {action.label}
      </s-button>
    )
  }

  return (
    <s-button variant={variant} loading={pending !== null} onClick={() => run(action.intent)}>
      {action.label}
    </s-button>
  )
}
