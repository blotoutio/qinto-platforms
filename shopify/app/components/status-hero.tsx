import type { ReadyState } from './setup-steps'
import { nextStep, setupItems } from './setup-steps'
import { StepButton } from './step-button'

type Props = { state: ReadyState; embedOn: boolean }

export function StatusHero({ state, embedOn }: Props) {
  const step = nextStep(state, embedOn)
  const items = setupItems(state, embedOn)
  const done = items.filter((item) => item.done).length

  return (
    <s-section accessibilityLabel='Status'>
      <s-grid gridTemplateColumns='auto 1fr' gap='base' alignItems='center'>
        <s-box inlineSize='64px' blockSize='64px'>
          <s-image src='/status-art.svg' alt='' aspectRatio='1/1' />
        </s-box>
        <s-stack gap='small'>
          <s-stack direction='inline' gap='small' alignItems='center'>
            <s-heading>{step.heading}</s-heading>
            <s-badge tone={step.tone}>{`${done}/${items.length} done`}</s-badge>
          </s-stack>
          <s-paragraph>{step.body}</s-paragraph>
          {step.action ? (
            <s-stack direction='inline'>
              <StepButton action={step.action} variant='primary' />
            </s-stack>
          ) : null}
        </s-stack>
      </s-grid>
    </s-section>
  )
}
