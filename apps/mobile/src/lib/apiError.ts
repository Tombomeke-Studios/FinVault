// What to tell the customer when a request fails (#145). Before this, many
// screens ignored a non-OK response, so a button simply did nothing.

interface ErrorResponse { status: number; json(): Promise<any> }

/** The server's own explanation (`error`, else `message`), or `fallback`. Never a stack or HTML. */
export async function errorText(res: ErrorResponse, fallback: string): Promise<string> {
  if (res.status >= 500) return fallback;
  try {
    const body = await res.json();
    const text = typeof body?.error === 'string' ? body.error : typeof body?.message === 'string' ? body.message : '';
    return text.trim() && text.length <= 200 ? text.trim() : fallback;
  } catch {
    return fallback;
  }
}
