import { requireThat } from './ledger.js'
import { randomBytes } from 'node:crypto'
const identity = /^[a-zA-Z][a-zA-Z0-9_.-]{2,39}$/
export function credentials(b, actor) {
  const login = typeof b.login === 'string' ? b.login.toLowerCase().trim() : ''
  requireThat(identity.test(login), 'Use a 3–40 character username beginning with a letter.')
  requireThat(
    typeof b.password === 'string' && b.password.length >= 12 && b.password.length <= 128,
    'Use a password of 12–128 characters.',
  )
  const salt = randomBytes(16).toString('hex')
  if (!actor && b.mode === 'login') return { login, salt }
  if (actor)
    requireThat(
      !actor.demo && actor.role === 'owner' && ['supervisor', 'reviewer', 'viewer'].includes(b.role),
      'Owner access required.',
      403,
    )
  else
    requireThat(
      b.mode === 'register' &&
        typeof b.name === 'string' &&
        /^[\p{L}\d][\p{L}\d .&_-]{1,47}$/u.test(b.name),
      'Enter a workspace name of 2–48 characters.',
    )
  return { login, salt }
}
