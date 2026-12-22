import { SUPPORT_EMAIL } from './support'

export function HelpCard() {
  return (
    <s-section heading='Need a hand?'>
      <s-paragraph>
        Email{' '}
        <s-link href={`mailto:${SUPPORT_EMAIL}`} target='_blank'>
          {SUPPORT_EMAIL}
        </s-link>
        .
      </s-paragraph>
    </s-section>
  )
}
