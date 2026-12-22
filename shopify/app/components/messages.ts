import { HEAD_CODE_MAX } from './head-code'
import { SUPPORT_EMAIL } from './support'

const MESSAGES: Record<string, string> = {
  not_connected: 'Connect your Qinto account first.',
  reconnect: 'Your Qinto connection stopped working. Connect again.',
  invalid_request: 'That action did not go through. Reload the page and try again.',
  invalid_domain: 'Enter just the domain, for example acme.com.',
  invalid_host: `Qinto returned an address we can't use for this site. Email ${SUPPORT_EMAIL}.`,
  not_deployed: "This site isn't deployed yet. Deploy it in Qinto, then check again.",
  no_site: 'Choose a site first.',
  dns_not_verified: "Qinto hasn't verified your domain's DNS records yet. Add them, then try again.",
  dns_state_unknown: "Qinto couldn't check your domain's DNS right now. Try again in a minute.",
  qinto_unavailable: "Qinto isn't responding right now. Try again in a minute.",
  already_exists: 'A site for this domain already exists in Qinto. Pick it from the list.',
  unauthenticated: 'Your Qinto connection stopped working. Connect again.',
  forbidden: "Your Qinto account can't do that for this team. Ask a team admin in Qinto.",
  not_found: "Qinto couldn't find that site. Reload the page and pick it again.",
  host_not_ready: "Qinto is still setting up this site's address. Try again in a few minutes.",
  shopify_rejected: "Shopify didn't accept the change. Try again.",
  shopify_unavailable: "Shopify couldn't be reached. Try again.",
  settings_unavailable: 'Blotout site settings could not be updated. Try again.',
  head_code_too_long: `Custom code can be up to ${HEAD_CODE_MAX.toLocaleString('en-US')} characters.`,
  head_code_markup: 'Enter just the JavaScript, without <script> tags or <!-- comments.'
}

export const errorMessage = (code: string): string => MESSAGES[code] ?? 'Something went wrong. Try again.'

export const DOMAIN_SWITCHING = 'Qinto is moving your site to your domain. Events keep going to the Qinto test address until it is done.'

export const SITE_CREATED = 'Site created. Add the DNS records, then deploy it in Qinto.'
