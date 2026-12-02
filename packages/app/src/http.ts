// Calling the server's routes: each answers with JSON, or with `{ error }` and a status
// that says it failed.

/** The JSON a route answered with, or throws with the reason it gave. */
export async function json<T>(response: Response): Promise<T> {
  const body = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(body.error ?? response.statusText);
  return body;
}

/** Sends JSON to a route and returns its answer, or throws with the reason it gave. */
export async function post<T>(url: string, body: unknown, method = 'POST'): Promise<T> {
  return json<T>(
    await fetch(url, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}
