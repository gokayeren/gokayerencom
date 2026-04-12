import styles from './page.module.css'

const services = [
  {
    color: 'Purple',
    iconStroke: '#818cf8',
    title: 'Web Geliştirme',
    desc: 'React ve Next.js ile modern, hızlı ve ölçeklenebilir frontend\'ler. Node.js, Python ve PostgreSQL ile sağlam backend altyapıları. API tasarımından deployment\'a tam süreç yönetimi.',
    tags: ['Next.js', 'React', 'TypeScript', 'PostgreSQL', 'REST API'],
    icon: (
      <svg width="22" height="22" fill="none" stroke="#818cf8" strokeWidth="1.8" viewBox="0 0 24 24">
        <rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 21V9"/>
      </svg>
    ),
  },
  {
    color: 'Amber',
    iconStroke: '#fbbf24',
    title: 'Linux & DevOps',
    desc: 'Ubuntu ve Debian sunucu yönetimi, Docker container orkestrasyonu, Nginx yapılandırması ve SSL yönetimi. CI/CD pipeline kurulumu ve sistem güvenliği optimizasyonu.',
    tags: ['Ubuntu', 'Docker', 'Nginx', 'CI/CD', 'SSH'],
    icon: (
      <svg width="22" height="22" fill="none" stroke="#fbbf24" strokeWidth="1.8" viewBox="0 0 24 24">
        <rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>
      </svg>
    ),
  },
  {
    color: 'Teal',
    iconStroke: '#2dd4bf',
    title: 'Yapay Zeka Entegrasyonu',
    desc: 'LLM tabanlı uygulama geliştirme, RAG sistemleri kurulumu ve agent mimarileri. OpenAI, Anthropic ve açık kaynak modellerin üretim ortamlarına entegrasyonu.',
    tags: ['LLM', 'RAG', 'Agents', 'OpenAI', 'Python'],
    icon: (
      <svg width="22" height="22" fill="none" stroke="#2dd4bf" strokeWidth="1.8" viewBox="0 0 24 24">
        <path d="M12 2a7 7 0 0 1 7 7c0 4-3 6-3 9H8c0-3-3-5-3-9a7 7 0 0 1 7-7z"/><path d="M9 21h6M10 17h4"/>
      </svg>
    ),
  },
  {
    color: 'Green',
    iconStroke: '#4ade80',
    title: 'Otomasyon Sistemleri',
    desc: 'Tekrarlayan iş akışlarını otomatize eden webhook ve API tabanlı pipeline sistemleri. Web scraping, veri işleme ve zamanlanmış görev yönetimi ile iş süreçlerini hızlandırma.',
    tags: ['Webhooks', 'Scraping', 'Pipelines', 'Cron', 'n8n'],
    icon: (
      <svg width="22" height="22" fill="none" stroke="#4ade80" strokeWidth="1.8" viewBox="0 0 24 24">
        <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
      </svg>
    ),
  },
]

const stack = [
  { icon: '⚡', name: 'Next.js' },
  { icon: '🔷', name: 'TypeScript' },
  { icon: '🐍', name: 'Python' },
  { icon: '🐘', name: 'PostgreSQL' },
  { icon: '🐳', name: 'Docker' },
  { icon: '🐧', name: 'Linux' },
  { icon: '🤖', name: 'OpenAI' },
  { icon: '🔗', name: 'REST API' },
  { icon: '📦', name: 'Redis' },
  { icon: '🌐', name: 'Nginx' },
]

const steps = [
  { num: '01 / keşif', title: 'İhtiyaç Analizi', desc: 'Projenin kapsamını, teknik gereksinimlerini ve hedeflerini netleştiririz.' },
  { num: '02 / plan', title: 'Mimari Tasarım', desc: 'Ölçeklenebilir, sürdürülebilir bir teknik altyapı planlanır.' },
  { num: '03 / geliştirme', title: 'Hızlı İterasyon', desc: 'Düzenli güncellemeler ve şeffaf iletişimle proje hayata geçirilir.' },
  { num: '04 / teslim', title: 'Deploy & Destek', desc: 'Production ortamına alınır, dokümantasyon ve destek sağlanır.' },
]

const tagClass: Record<string, string> = {
  Purple: styles.tagPurple,
  Amber: styles.tagAmber,
  Teal: styles.tagTeal,
  Green: styles.tagGreen,
}

const iconClass: Record<string, string> = {
  Purple: styles.iconPurple,
  Amber: styles.iconAmber,
  Teal: styles.iconTeal,
  Green: styles.iconGreen,
}

export default function Home() {
  return (
    <main>
      <div className={styles.gridBg} aria-hidden />
      <div className={`${styles.orb} ${styles.orb1}`} aria-hidden />
      <div className={`${styles.orb} ${styles.orb2}`} aria-hidden />

      <div className={styles.wrap}>
        {/* Nav */}
        <nav className={styles.nav}>
          <span className={styles.navLogo}>GE</span>
          <div className={styles.navLinks}>
            <a href="#hizmetler" className={styles.navLink}>hizmetler</a>
            <a href="#stack" className={styles.navLink}>stack</a>
            <a href="mailto:me@gokayeren.com" className={styles.navCta}>iletişim →</a>
          </div>
        </nav>

        {/* Hero */}
        <section className={styles.hero}>
          <div className={styles.heroBadge}>
            <span className={styles.badgeDot} />
            <span>müsait · projelere açığım</span>
          </div>
          <h1 className={styles.heroTitle}>
            <span className={styles.heroLine1}>Gökay Eren</span>
            <span className={styles.heroLine2}>Full-Stack &amp; AI<span className={styles.cursor}>|</span></span>
          </h1>
          <p className={styles.heroDesc}>
            Web uygulamaları geliştiriyor, otomasyon sistemleri kuruyor, yapay zeka çözümleri üretiyor ve Linux altyapılarını yönetiyorum. Karmaşık problemleri çalışan yazılıma dönüştürüyorum.
          </p>
          <div className={styles.heroActions}>
            <a href="mailto:me@gokayeren.com" className={styles.btnPrimary}>
              Birlikte çalışalım
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path d="M7 17L17 7M17 7H7M17 7v10"/>
              </svg>
            </a>
            <a href="mailto:me@gokayeren.com" className={styles.btnSecondary}>me@gokayeren.com</a>
          </div>
        </section>

        {/* Services */}
        <section className={styles.services} id="hizmetler">
          <div className={styles.sectionHead}>
            <div className={styles.sectionTag}>hizmetler</div>
            <h2 className={styles.sectionTitle}>Ne yapabilirim?</h2>
          </div>
          <div className={styles.servicesGrid}>
            {services.map((s) => (
              <div key={s.title} className={styles.scard}>
                <div className={`${styles.scardIcon} ${iconClass[s.color]}`}>{s.icon}</div>
                <div className={styles.scardTitle}>{s.title}</div>
                <div className={styles.scardDesc}>{s.desc}</div>
                <div className={styles.scardTags}>
                  {s.tags.map((t) => (
                    <span key={t} className={`${styles.tag} ${tagClass[s.color]}`}>{t}</span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Stack */}
        <section className={styles.stack} id="stack">
          <div className={styles.sectionHead}>
            <div className={styles.sectionTag}>teknolojiler</div>
            <h2 className={styles.sectionTitle}>Tech Stack</h2>
          </div>
          <div className={styles.stackGrid}>
            {stack.map((s) => (
              <div key={s.name} className={styles.stackItem}>
                <span className={styles.stackIcon}>{s.icon}</span>
                <span className={styles.stackName}>{s.name}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Process */}
        <section className={styles.process}>
          <div className={styles.sectionHead}>
            <div className={styles.sectionTag}>süreç</div>
            <h2 className={styles.sectionTitle}>Nasıl çalışırım?</h2>
          </div>
          <div className={styles.processWrap}>
            <div className={styles.processSteps}>
              {steps.map((s) => (
                <div key={s.num} className={styles.step}>
                  <div className={styles.stepNum}>{s.num}</div>
                  <div className={styles.stepTitle}>{s.title}</div>
                  <div className={styles.stepDesc}>{s.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className={styles.ctaSection}>
          <div className={styles.ctaBox}>
            <div>
              <div className={styles.ctaLabel}>// iletişim</div>
              <div className={styles.ctaTitle}>Bir projen mi var?</div>
              <div className={styles.ctaSub}>Fikir aşamasından production'a, her adımda yanında olabilirim.</div>
            </div>
            <div className={styles.ctaAction}>
              <a href="mailto:me@gokayeren.com" className={styles.btnPrimary} style={{ fontSize: 14 }}>
                Hemen yaz
                <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path d="M7 17L17 7M17 7H7M17 7v10"/>
                </svg>
              </a>
              <span className={styles.ctaEmail}>me@gokayeren.com</span>
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer className={styles.footer}>
          <span>© 2025 Gökay Eren</span>
          <div className={styles.footerRight}>
            <a href="mailto:me@gokayeren.com" className={styles.footerLink}>e-posta</a>
            <a href="https://github.com/gokayeren" className={styles.footerLink}>github</a>
          </div>
        </footer>
      </div>
    </main>
  )
}