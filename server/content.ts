// Sitenin bütün metni burada. Buradaki her iddia gerçek bir projenin kodunda karşılığı olan bir
// uygulamadır; müşteri ve iş ortağı adları bilinçli olarak yazılmaz.

export type Item = { title: string; text: string }
export type System = Item & { stack: string[] }
export type Domain = { id: string; nav: string; title: string; lead: string; /** Sahne içinde ilerledikçe okunan duraklar */ tour?: Item[]; practices: Item[]; systems: System[]; standards: string[] }

export const site = {
  name: 'gokayeren.com',
  person: 'Gökay Eren',
  email: 'me@gokayeren.com',
  title: '3D graphics engine, AI, automation and server systems',
  description: 'Real-time 3D graphics, AI, API automation, Linux server management and secure systems.',
}

export const hero = {
  title: 'Real-time 3D, AI and automation.',
  lead: 'I build game worlds, smart tools and the servers they run on.',
}

export const domains: Domain[] = [
  {
    id: 'engine', nav: '3D engine', title: '3D graphics engine',
    lead: 'This is CPIG, a game world I am building. Scroll to walk the promenade.',
    tour: [
      { title: 'A real place', text: 'The seafront of Fethiye, Turkey. Streets, 640 buildings and the hills come from map and elevation data, one metre to one metre.' },
      { title: 'A living street', text: 'People stroll, sit and cycle. Cats, gulls and boats have their own routines.' },
      { title: 'A real sun', text: 'The sun follows its true path for the date and place. Time passes as you walk.' },
    ],
    practices: [
      { title: 'Light and atmosphere', text: 'True sun position, soft shadows, haze and clouds that catch the light.' },
      { title: 'High speed', text: 'Only what the camera can see is drawn, so detail goes where you look.' },
      { title: 'Real-world data', text: 'Places are rebuilt to scale from maps, terrain and satellite images.' },
      { title: 'Live content', text: 'Screens inside the world play live streams. Characters react to sound.' },
    ],
    systems: [
      { title: 'CPIG', text: 'The seaside game world above, in development. It has seasons, weather, a full day and night, and screens that play live streams.', stack: ['Three.js', 'TypeScript', 'OpenStreetMap'] },
      { title: 'Live stage character', text: 'A 3D character that listens to music and moves to the beat. Outputs up to 4K.', stack: ['WebGL', 'Web Audio', 'OBS'] },
    ],
    standards: ['WebGPU', 'WebGL 2', 'PBR'],
  },
  {
    id: 'ai', nav: 'AI', title: 'AI systems',
    lead: 'AI that does the work, knows its limits and can run on your own server.',
    practices: [
      { title: 'Controlled access', text: 'AI suggests. A person approves the important steps.' },
      { title: 'Private data', text: 'Personal details are masked before they reach the model.' },
      { title: 'Local models', text: 'A 30-billion-parameter model runs on its own server.' },
      { title: 'Measured quality', text: 'Every model takes the same 32-task test.' },
    ],
    systems: [
      { title: 'Agent studio', text: 'Agents that read code, plan and propose changes. Interrupted work picks up where it stopped.', stack: ['Ollama', 'Next.js', 'PostgreSQL'] },
      { title: 'Operations assistant', text: 'Answers questions about business data in plain language. Read-only by default.', stack: ['Claude', 'Python', 'FastAPI'] },
      { title: 'Video studio', text: 'Brings different AI video models into one editing screen.', stack: ['FFmpeg', 'BullMQ', 'S3'] },
    ],
    standards: ['OWASP LLM Top 10', 'NIST AI RMF'],
  },
  {
    id: 'automation', nav: 'Automation', title: 'API and workflow automation',
    lead: 'Every job is picked up, checked and passed on. None is lost, none runs twice.',
    practices: [
      { title: 'Real-time data', text: 'Changes appear on screen the moment they happen.' },
      { title: 'Reliable delivery', text: 'Retries after errors and never does the same job twice.' },
      { title: 'High capacity', text: 'Work is spread across workers. Add more when you need them.' },
      { title: 'Solid APIs', text: 'Versioned, rate limited and logged.' },
    ],
    systems: [
      { title: 'Request routing network', text: 'Spreads incoming work across 14 automation workers. Updates roll out without downtime.', stack: ['Python', 'Redis', 'Docker'] },
      { title: 'Messaging platform', text: 'Runs many phone lines from one screen, on web, Windows, macOS and Linux.', stack: ['Socket.IO', 'Electron', 'Flask'] },
      { title: 'Broadcast control', text: 'Streams live to screens in different places and controls them all together.', stack: ['FFmpeg', 'WebSocket', 'ARM64'] },
    ],
    standards: ['OpenAPI', 'OAuth 2.0', 'HMAC'],
  },
  {
    id: 'servers', nav: 'Servers', title: 'Linux and server management',
    lead: 'Servers with backups, live monitoring and updates nobody notices.',
    practices: [
      { title: 'Zero-downtime updates', text: 'A new version goes live only when it is healthy. If not, the old one stays.' },
      { title: 'Standby server', text: 'A copy of the main server waits, ready to take over.' },
      { title: 'Automatic care', text: 'Updates and cleanup run on their own.' },
      { title: 'Capacity tuning', text: 'nginx, PostgreSQL and Redis are tuned to the real load.' },
    ],
    systems: [
      { title: 'Zero-downtime delivery', text: 'Two copies update in turn, so users never see the switch.', stack: ['Docker', 'nginx', 'PostgreSQL'] },
      { title: 'Central server care', text: 'Status, updates and cleanup for every server on one screen.', stack: ['Ubuntu', 'systemd', 'Ansible'] },
    ],
    standards: ['CIS Benchmarks', 'OCI'],
  },
  {
    id: 'security', nav: 'Security', title: 'Secure systems',
    lead: 'Security is designed in from day one.',
    practices: [
      { title: 'Identity and access', text: 'Two-step sign-in and role-based access.' },
      { title: 'Encrypted secrets', text: 'Service passwords and keys are stored with AES-256.' },
      { title: 'Separated data', text: 'Each organization sees only its own data.' },
      { title: 'Closed doors', text: 'Databases stay off the internet. Services run with minimal rights.' },
    ],
    systems: [
      { title: 'Live support platform', text: 'Serves many organizations from one system. AI answers first and hands over to a person when needed.', stack: ['TypeScript', 'PostgreSQL', 'WebSocket'] },
      { title: 'Link management', text: 'Changes where shared links lead, safely and instantly.', stack: ['Express', 'Redis', 'CI/CD'] },
    ],
    standards: ['OWASP ASVS', 'NIST SSDF', 'TLS 1.3'],
  },
]

export const facts = [
  { value: '14', label: 'automation workers in one network' },
  { value: '640+', label: 'automated tests' },
  { value: '30B', label: 'parameters in the local model' },
  { value: '4K', label: 'live 3D output' },
]

export const method: Item[] = [
  { title: 'Understand', text: 'Measure the need and the load.' },
  { title: 'Design', text: 'Plan the data flow and security.' },
  { title: 'Build', text: 'Small steps, tested along the way.' },
  { title: 'Run', text: 'Monitor, back up and update.' },
]
