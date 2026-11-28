export class AppError extends Error {
  constructor(message, status = 400, code = null) {
    super(message)
    this.name = 'AppError'
    this.status = status
    this.code = code
  }
}

export function toErrorResponse(error, res) {
  const malformedBody = error?.type === 'entity.parse.failed'
  const status = malformedBody ? 400 : error instanceof AppError ? error.status : 500
  let message = 'Something went wrong on the server. Check the terminal for details.'
  let code = null

  if (malformedBody) message = 'The request body is not valid JSON.'
  else if (error instanceof AppError) {
    message = error.message
    code = error.code
  }

  if (status === 500) console.error(error)
  return res.status(status).json({ error: message, ...(code ? { code } : {}) })
}
