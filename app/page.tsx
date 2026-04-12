import styles from './page.module.css'

const works = [
  {
    tag: 'otomasyon',
    title: 'İş Akışı Otomasyonu',
    desc: 'Tekrar eden görevleri ortadan kaldıran, API entegrasyonları ve tetikleyici tabanlı pipeline\'lar ile uçtan uca otomasyon sistemleri.',
  },
  {
    tag: 'yapay zeka',
    title: 'AI Entegrasyonları',
    desc: 'LLM tabanlı ürünler, RAG sistemleri, agent mimarileri ve özelleştirilmiş model entegrasyonları ile akıllı uygulama altyapıları.',
  },
  {
    tag: 'web geliştirme',
    title: 'Full-Stack Uygulamalar',
    desc: 'React, Next.js, Python ve modern bulut altyapılarıyla ölçeklenebilir, production-ready web uygulamaları ve API\'lar.',
  },
]

export default function Home() {
  return (
    <main className={styles.main}>
      {/* Grain overlay */}
      <div className={styles.grain} aria-hidden />

      {/* Nav */}
      <nav className={styles.nav}>
        <span className={styles.navLogo}>ge/</span>
        <a href="mailto:me@gokayeren.com" className={styles.navCta}>
          iletişim <span className={styles.arrow}>↗</span>
        </a>
      </nav>

      {/* Hero */}
      <section className={styles.hero}>
        <div className={styles.heroEyebrow}>
          <span className={styles.dot} />
          <span>mevcut · çalışmaya hazır</span>
        </div>

        <h1 className={styles.heroTitle}>
          <span className={styles.heroLine1}>Gökay</span>
          <span className={styles.heroLine2}>Eren<span className={styles.cursor}>_</span></span>
        </h1>

        <p className={styles.heroBio}>
          Otomasyon sistemleri, yapay zeka entegrasyonları<br />
          ve full-stack web uygulamaları geliştiriyorum.
        </p>

        <a href="mailto:me@gokayeren.com" className={styles.heroButton}>
          <span>me@gokayeren.com</span>
          <span className={styles.arrow}>→</span>
        </a>
      </section>

      {/* Divider */}
      <div className={styles.divider}>
        <span className={styles.dividerLabel}>// çalışma alanları</span>
        <div className={styles.dividerLine} />
      </div>

      {/* Works */}
      <section className={styles.works}>
        {works.map((w, i) => (
          <article key={i} className={styles.workCard}>
            <div className={styles.workMeta}>
              <span className={styles.workIndex}>0{i + 1}</span>
              <span className={styles.workTag}>{w.tag}</span>
            </div>
            <h2 className={styles.workTitle}>{w.title}</h2>
            <p className={styles.workDesc}>{w.desc}</p>
          </article>
        ))}
      </section>

      {/* CTA */}
      <section className={styles.cta}>
        <div className={styles.ctaInner}>
          <p className={styles.ctaLabel}>// bir projen mi var?</p>
          <h3 className={styles.ctaTitle}>Konuşalım.</h3>
          <a href="mailto:me@gokayeren.com" className={styles.ctaLink}>
            me@gokayeren.com <span className={styles.arrow}>↗</span>
          </a>
        </div>
      </section>

      {/* Footer */}
      <footer className={styles.footer}>
        <span className={styles.footerLeft}>© 2025 Gökay Eren</span>
        <span className={styles.footerRight}>gokayeren.com</span>
      </footer>
    </main>
  )
}