import type { ReactNode } from 'react'

// app-bridge-types only augments the global JSX namespace, which React 19 no longer reads.
declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      's-app-nav': { children?: ReactNode }
    }
  }
}
