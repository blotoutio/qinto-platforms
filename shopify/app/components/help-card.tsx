import { SUPPORT_EMAIL } from './support'

export function HelpCard() {
  return (
    <s-section heading='Need a hand?'>
      <s-paragraph>
        Read the <s-link href='/app/help'>setup guide</s-link>, or email{' '}
        <s-link href={`mailto:${SUPPORT_EMAIL}`} target='_blank'>
          {SUPPORT_EMAIL}
        </s-link>
        . We reply within one business day.
      </s-paragraph>
    </s-section>
  )
}
