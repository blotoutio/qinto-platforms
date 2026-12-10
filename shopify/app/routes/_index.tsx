import type { LoaderFunctionArgs } from 'react-router'
import { redirect } from 'react-router'

export const loader = ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url)
  if (url.searchParams.get('shop')) {
    throw redirect(`/app?${url.searchParams.toString()}`)
  }

  throw redirect('https://www.blotout.io')
}
