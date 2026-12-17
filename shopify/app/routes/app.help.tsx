import { SUPPORT_EMAIL } from '../components/support'

export default function Help() {
  return (
    <s-page heading='Help' inlineSize='small'>
      <s-link slot='breadcrumb-actions' href='/app'>
        Blotout
      </s-link>
      <s-section heading='Set up in four steps'>
        <s-ordered-list>
          <s-list-item>Connect your Qinto account. You approve it on Qinto, in a new tab.</s-list-item>
          <s-list-item>Choose a Qinto site, or create one for your domain and add its DNS records.</s-list-item>
          <s-list-item>Deploy the site in Qinto. The app picks it up when you come back.</s-list-item>
          <s-list-item>Turn on the app embed in your theme, then save the theme.</s-list-item>
        </s-ordered-list>
      </s-section>
      <s-section heading='Where events go'>
        <s-paragraph>
          Your domain keeps visitors recognized across visits. The Qinto test address works without DNS, but returning visitors look new, so
          use it only for testing.
        </s-paragraph>
      </s-section>
      <s-section heading='Contact us'>
        <s-paragraph>
          Email{' '}
          <s-link href={`mailto:${SUPPORT_EMAIL}`} target='_blank'>
            {SUPPORT_EMAIL}
          </s-link>
          . We reply within one business day.
        </s-paragraph>
      </s-section>
    </s-page>
  )
}
