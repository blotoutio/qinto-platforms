import { useIntent } from './use-intent'

export function UnavailableScreen() {
  const { run, pending } = useIntent()

  return (
    <s-banner tone='critical' heading="Qinto isn't responding right now">
      <s-paragraph>Try again in a minute.</s-paragraph>
      <s-button slot='secondary-actions' loading={pending === 'refresh'} onClick={() => run({ intent: 'refresh' })}>
        Try again
      </s-button>
    </s-banner>
  )
}
