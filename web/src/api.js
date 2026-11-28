export async function request(path, { method = 'GET', body, headers = {}, signal } = {}) {
  let response
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: 'include',
      signal,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error('The server is not reachable. Check that it is running.')
  }

  let data = {}
  try {
    data = await response.json()
  } catch {
    // Empty response is fine for some endpoints.
  }

  if (!response.ok) {
    const error = new Error(data.error || 'Request failed.')
    error.status = response.status
    error.code = data.code || null
    throw error
  }
  return data
}
