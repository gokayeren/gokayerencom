// Tek admin hesabı yalnızca sunucunun terminalinden açılır: npm run admin -- username
// Yeniden çalıştırmak parolayı, gizli bağlantıyı ve iki adımlı girişi sıfırlar; bütün oturumlar kapanır.
import { createInterface } from 'node:readline'
import { hashPassword, newDoor } from './auth.ts'
import { config } from './config.ts'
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
if ((await ask('Password again: ')) !== password) { console.error('The passwords do not match. Nothing was changed.'); process.exit(1) }
const hash = await hashPassword(password)
run('DELETE FROM admin')
run('INSERT INTO admin(username, password) VALUES(?, ?)', username, hash)
audit('account', `${username} saved`)
console.log(`\n${username} is ready. Open this private link once in each browser you use, and share it with nobody:\n\n  ${config.siteUrl}/admin/open/${newDoor()}\n\nAfter signing in, scan the code with your authenticator app.`)
