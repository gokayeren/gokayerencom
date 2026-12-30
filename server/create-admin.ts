// Panel hesabı yalnızca sunucunun terminalinden açılır: npm run admin -- username
import { createInterface } from 'node:readline'
import { hashPassword } from './auth.ts'
import { audit, run } from './db.ts'

const username = process.argv[2]
if (!username) { console.error('Usage: npm run admin -- <username>'); process.exit(1) }
const ask = (q: string) => new Promise<string>((done) => {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY })
  process.stdout.write(q)
  ;(rl as any)._writeToOutput = () => {}
  rl.once('line', (line) => { rl.close(); process.stdout.write('\n'); done(line) })
})
const password = await ask('Password (at least 12 characters): ')
if (password.length < 12) { console.error('The password must be at least 12 characters.'); process.exit(1) }
run(`INSERT INTO admin(username, password) VALUES(?, ?)
  ON CONFLICT(username) DO UPDATE SET password = excluded.password`, username, await hashPassword(password))
run('DELETE FROM session')
audit('account', `${username} saved`)
console.log(`${username} is ready. Sign in at /admin`)
