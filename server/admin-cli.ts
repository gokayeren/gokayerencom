// Panel hesabı yalnızca sunucunun terminalinden açılır: npm run admin -- kullanici
import { createInterface } from 'node:readline'
import { hashPassword } from './auth.ts'
import { audit, run } from './db.ts'

const username = process.argv[2]
if (!username) { console.error('Kullanım: npm run admin -- <kullanıcı adı>'); process.exit(1) }
const ask = (q: string) => new Promise<string>((done) => {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY })
  process.stdout.write(q)
  ;(rl as any)._writeToOutput = () => {}
  rl.once('line', (line) => { rl.close(); process.stdout.write('\n'); done(line) })
})
const password = await ask('Parola (en az 12 karakter): ')
if (password.length < 12) { console.error('Parola en az 12 karakter olmalı.'); process.exit(1) }
run(`INSERT INTO admin(username, password) VALUES(?, ?)
  ON CONFLICT(username) DO UPDATE SET password = excluded.password`, username, await hashPassword(password))
run('DELETE FROM session')
audit('hesap', `${username} kaydedildi`)
console.log(`${username} hazır. Panel: /panel`)
