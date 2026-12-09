import type { ReadyState } from './setup-steps'
import { setupItems } from './setup-steps'
import { StepButton } from './step-button'

type Props = { state: ReadyState; embedOn: boolean }

export function SetupChecklist({ state, embedOn }: Props) {
  return (
    <s-section heading='Setup'>
      <s-stack gap='base'>
        {setupItems(state, embedOn).map((item) => (
          <s-grid key={item.title} gridTemplateColumns='auto 1fr auto' gap='base' alignItems='center'>
            <s-icon type={item.done ? 'check-circle-filled' : 'circle-dashed'} tone={item.done ? 'success' : 'neutral'} />
            <s-stack gap='small-500'>
              <s-text type='strong'>{item.title}</s-text>
              <s-text color='subdued'>{item.details}</s-text>
            </s-stack>
            {!item.done && item.action ? <StepButton action={item.action} /> : null}
          </s-grid>
        ))}
      </s-stack>
    </s-section>
  )
}
