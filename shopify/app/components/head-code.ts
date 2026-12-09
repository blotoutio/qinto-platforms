export const HEAD_CODE_MAX = 20_000

const MARKUP = /<\/?script|<!--/i

/** The embed prints the code inside its own `<script>`, which these would end early or confuse. */
export const headCodeError = (code: string): string | null => {
  if (code.length > HEAD_CODE_MAX) {
    return 'head_code_too_long'
  }

  return MARKUP.test(code) ? 'head_code_markup' : null
}
