/** Remove DSH web token query values from anything written to the shell log. */
export function redactToken(value) {
  return String(value).replace(/([?&]token=)[^&\s]*/g, '$1<redacted>')
}
