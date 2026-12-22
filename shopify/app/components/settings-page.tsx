import { useState } from 'react'
import { useFetcher } from 'react-router'

import type { IntentResult } from '../services/types'
import { ErrorBanner } from './error-banner'
import { HEAD_CODE_MAX, headCodeError } from './head-code'
import { errorMessage } from './messages'
import { useResultToast } from './use-result-toast'

type Props = { headCode: string }

export function SettingsPage({ headCode }: Props) {
  const fetcher = useFetcher<IntentResult>()
  const [code, setCode] = useState(headCode)
  const invalid = headCodeError(code.trim())
  useResultToast(fetcher.data)

  return (
    <s-page heading='Settings' inlineSize='small'>
      <s-link slot='breadcrumb-actions' href='/app'>
        Blotout
      </s-link>
      <s-section heading='Custom head code'>
        <s-stack gap='base'>
          <ErrorBanner error={fetcher.data?.ok === false ? fetcher.data : null} />
          <s-paragraph>
            JavaScript that runs in the head of every storefront page, except checkout. It runs only while tracking is on and the app embed
            is turned on in your theme.
          </s-paragraph>
          <s-text-area
            label='JavaScript'
            rows={10}
            maxLength={HEAD_CODE_MAX}
            value={code}
            error={invalid ? errorMessage(invalid) : ''}
            onInput={(event) => setCode(event.currentTarget.value)}
          />
          <s-button
            variant='primary'
            disabled={invalid !== null}
            loading={fetcher.state !== 'idle'}
            onClick={() => fetcher.submit({ headCode: code }, { method: 'post' })}
          >
            Save
          </s-button>
        </s-stack>
      </s-section>
    </s-page>
  )
}
