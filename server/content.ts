// Sitenin bütün metni burada. Buradaki her iddia gerçek bir projenin kodunda karşılığı olan bir
// uygulamadır; müşteri ve iş ortağı adları bilinçli olarak yazılmaz.

export type Fact = { value: string; label: string }
export type Practice = { title: string; text: string }
export type System = {
  title: string
  kind: string
  problem: string
  build: string
  result: string
  stack: string[]
  shots?: { src: string; alt: string; w: number; h: number }[]
}
export type Domain = {
  id: string
  nav: string
  title: string
  lead: string
  practices: Practice[]
  systems: System[]
  standards: string[]
}

export const site = {
  name: 'gokayeren.com',
  person: 'Gökay Eren',
  email: 'me@gokayeren.com',
  github: 'https://github.com/gokayeren',
  title: '3D grafik motoru, yapay zekâ, otomasyon ve güvenli sunucu sistemleri',
  description:
    'Gerçek zamanlı 3D grafik, yapay zekâ ajanları, API otomasyonu, Linux sunucu yönetimi ve sistem güvenliği. Tasarımdan canlı işletmeye kadar tek elden kurulan sistemler.',
}

export const hero = {
  title: 'Gerçek zamanlı 3D, yapay zekâ ve kendi kendine işleyen sistemler.',
  lead: '3D motordan yapay zekâya, API otomasyonundan sunucuya. Arkadaki dünya bir video değil; şu anda ekran kartında hesaplanıyor.',
}

export const domains: Domain[] = [
  {
    id: 'motor',
    nav: '3D motor',
    title: '3D grafik motoru',
    lead: 'Oyun, dijital ikiz ve canlı sahne için tarayıcıda çalışan gerçek zamanlı grafik. Işık, atmosfer, su, kalabalık ve parçacık aynı kare bütçesini paylaşır.',
    practices: [
      { title: 'Işık ve atmosfer', text: 'Tarih ve konuma göre güneş, gölge haritaları, ortam gölgelemesi, sis ve bulut katmanı.' },
      { title: 'Kare bütçesi', text: 'Örneklenmiş çizim, ayrıntı seviyeleri ve kameranın hiç görmediği üçgenleri açılışta silen görünürlük zarfı.' },
      { title: 'Gerçek veriden dünya', text: 'OpenStreetMap ve arazi yüksekliği verisinden metre ölçeğinde sahne üreten veri hattı.' },
      { title: 'Canlı girdiler', text: 'Sahnedeki ekranlarda HLS yayını, ses analiziyle hareket, OSC ve Art-Net ile sahne ekipmanı.' },
    ],
    systems: [
      {
        title: 'CPIG: Cross Platform Intelligent Game',
        kind: 'Geliştirilmekte olan oyun dünyası',
        problem: 'Gerçek bir sahil şeridini, oyun olarak gezilebilecek ayrıntıda ve yalnızca tarayıcıyla çalıştırmak.',
        build: 'Fethiye kordonu gerçek ölçüleriyle kuruldu: arazi, yansımalı deniz, bitki örtüsü, tekneler ve iskeletli, prosedürel insanlar. Günün saati, mevsim ve hava canlı değişir.',
        result: 'Sahnedeki 7 ekran yüzünün her biri ayrı bir canlı yayın oynatabilir; bağlantı koparsa kendi içeriğine döner.',
        stack: ['Three.js', 'GLSL', 'TypeScript', 'OpenStreetMap', 'HLS'],
      },
      {
        title: 'Sese tepki veren sahne karakteri',
        kind: 'Canlı performans görseli',
        problem: 'Elektronik müzik sahnesinde, müzikle birlikte hareket eden ve kesilmeden çalışan bir 3D karakter.',
        build: 'Ses frekanslarına ayrılır, vuruş ve tempo bulunur; bas, orta ve tiz bedenin farklı bölgelerini sürer.',
        result: '4K çıkışa kadar şeffaf yayın kaynağı; kontrol paneli ve sahne ışığı bağlantısıyla.',
        stack: ['WebGL', 'Web Audio', 'OSC', 'Art-Net', 'OBS'],
      },
    ],
    standards: ['WebGPU', 'WebGL 2', 'PBR', 'HLS'],
  },
  {
    id: 'yapay-zeka',
    nav: 'Yapay zekâ',
    title: 'Yapay zekâ sistemleri',
    lead: 'Sohbet kutusundan fazlası: araç kullanan, yetkisi sınırlı, sonucu ölçülen ve gerektiğinde tamamen kendi sunucusunda çalışan ajanlar.',
    practices: [
      { title: 'Yetkisi kodda sınırlı ajan', text: 'Kurallar yalnızca istemde yazmaz, araç katmanında zorlanır. Varsayılan salt okunurdur; işlem insan onayı ister.' },
      { title: 'Kişisel veri modele gitmez', text: 'Ad, telefon, belge ve banka bilgisi maskelenir; kişiler takma kimlikle işlenir.' },
      { title: 'Yerel model işletimi', text: '30 milyar parametreli açık model, GPU ile ya da yalnızca işlemciyle kendi sunucusunda çalışır.' },
      { title: 'Ölçülen kalite', text: '32 görevlik sabit değerlendirme kümesi, model değişince sonucun iyileşip iyileşmediğini gösterir.' },
    ],
    systems: [
      {
        title: 'Yerel model ve ajan stüdyosu',
        kind: 'Yapay zekâ platformu',
        problem: 'Kod ve kurum bilgisi dışarı çıkmadan çalışan, uzun görevleri yarıda bırakmayan ajanlar.',
        build: 'Model yönetimi, bilgi kaynakları ve kalıcı görev kuyruğu tek panelde. Ajan depo okur, plan çıkarır, değişiklik önerir; taslak PR ancak yönetici onayıyla açılır.',
        result: 'Kesilen görev kaldığı adımdan sürer. Arayüz yenileme döngüsü yerine olay akışıyla güncellenir.',
        stack: ['Ollama', 'Next.js', 'PostgreSQL', 'SSE', 'NVIDIA'],
      },
      {
        title: 'Kurallı operasyon asistanı',
        kind: 'Salt okunur yapay zekâ servisi',
        problem: 'Yönetim panelindeki veriyi doğal dille sorgulamak, ama modele işlem yapma yetkisi vermemek.',
        build: 'Claude, ChatGPT veya Gemini aynı araç katmanına bağlanır. Sırlar şifreli kasada durur ve yalnızca bellekte açılır; her tur denetim kaydına geçer.',
        result: 'Hassas işlem iki farklı kişinin onayına bağlanabilir; genel salt okunur anahtar hepsinin üstündedir.',
        stack: ['Python', 'FastAPI', 'Claude', 'AES-256-GCM'],
      },
      {
        title: 'Yapay zekâ video stüdyosu',
        kind: 'Üretim hattı',
        problem: 'Farklı üreticilerin video modellerini tek bir kurgu akışında buluşturmak.',
        build: 'Sağlayıcı uyarlayıcıları, kendini toparlayan iş kuyruğu, zaman çizelgeli kurgu ve sunucuda FFmpeg çıktısı.',
        result: 'Takılan üretim işini sistem bulur ve kuyruğu yeniden düzenler.',
        stack: ['BullMQ', 'Fastify', 'FFmpeg', 'S3', 'Stripe'],
      },
    ],
    standards: ['OWASP LLM Top 10', 'NIST AI RMF'],
  },
  {
    id: 'otomasyon',
    nav: 'Otomasyon',
    title: 'API ve süreç otomasyonu',
    lead: 'Binlerce küçük işi kuyruğa alan, doğru işçiye dağıtan, hata olduğunda ne yapacağını bilen ve her adımı canlı gösteren sistemler.',
    practices: [
      { title: 'Olay tabanlı veri', text: 'Sayfa sürekli sormaz; değişiklik olduğunda WebSocket veya SSE ile anında gelir.' },
      { title: 'Güvenilir teslimat', text: 'İmzalı webhook, yeniden deneme, tekilleştirme ve iki yönlü eşitlemede çakışma kuralı.' },
      { title: 'Yatay işçi havuzu', text: 'Yönlendirici işi uygun işçiye verir. Güncellemede her işçi elindeki işi bitirip sırayla yenilenir.' },
      { title: 'API sözleşmesi', text: 'Sürümlü REST, kapsamı dar anahtarlar, hız sınırı, sağlık uçları ve denetim kaydı.' },
    ],
    systems: [
      {
        title: 'Talep yönlendirme ağı',
        kind: 'İş dağıtım platformu',
        problem: 'Birçok kaynaktan gelen talebi doğru kurala göre ayırmak ve elle dokunmadan sonuçlandırmak.',
        build: '2 yönlendirici ve 14 otomasyon işçisi. Talep, işçi ve kanal durumları panele olay olarak akar.',
        result: 'İşçiler hizmet durmadan tek tek güncellenir; biri doğrulanamazsa yayılım kendiliğinden durur.',
        stack: ['Python', 'FastAPI', 'Playwright', 'Redis', 'Docker'],
      },
      {
        title: 'Çok oturumlu mesajlaşma platformu',
        kind: 'Operasyon merkezi ve masaüstü uygulaması',
        problem: 'Çok sayıda hattın konuşmasını tek ekrandan, kaybolmadan ve doğru kişiye atayarak yönetmek.',
        build: 'Panel, birden çok sunucudaki oturum servislerine bağlanır. Aynı altyapı Windows, macOS ve Linux uygulaması olarak da paketlenir.',
        result: 'Sohbet, atama ve okundu bilgisi iki ayrı sistem arasında çift yönlü eşitlenir.',
        stack: ['Flask', 'Socket.IO', 'Electron', 'SQLite', 'Ansible'],
      },
      {
        title: 'Canlı ekran ve yayın kontrolü',
        kind: 'Gerçek zamanlı medya',
        problem: 'Farklı mekânlardaki ekranlara kesintisiz yayın vermek ve hepsini tek yerden yönetmek.',
        build: 'RTSP, SRT, RTMP ve HTTP kaynakları FFmpeg ile HLS yayına çevrilir. Segmentler diske değil belleğe yazılır.',
        result: 'Sunucu yayını, ARM64 saha cihazı ve OBS aynı kontrol modelini kullanır.',
        stack: ['Node.js', 'FFmpeg', 'WebSocket', 'ARM64', 'Caddy'],
      },
    ],
    standards: ['OpenAPI', 'HMAC webhook', 'OAuth 2.0', 'RFC 9457'],
  },
  {
    id: 'sunucu',
    nav: 'Sunucu',
    title: 'Linux ve sunucu yönetimi',
    lead: 'Sunucu yalnızca kurulmaz, işletilir. Güncelleme kullanıcıya hissettirilmez, yedek açılabildiği görülmeden yedek sayılmaz.',
    practices: [
      { title: 'Kesintisiz yayın', text: 'Yeni sürüm eskisinin yanında açılır, sağlık kontrolünü geçince trafik ona döner. Geçemezse eski sürüm yayında kalır.' },
      { title: 'Ana ve yedek sunucu', text: 'Yedek; kodu, veritabanını ve ayarları çeker. Nöbet görevi iki sunucunun aynı anda aktif kalmasını önler.' },
      { title: 'Panelden bakım', text: 'Paket güncelleme, temizlik ve yeniden başlatma. Sunucu kapanmadan önce işçiler elindeki işi bitirir.' },
      { title: 'Kapasite ayarı', text: 'nginx, PostgreSQL ve Redis yükün gerçek darboğazına göre ayarlanır; günlük ve disk büyümesi sınırlıdır.' },
    ],
    systems: [
      {
        title: 'Mavi ve yeşil dağıtım hattı',
        kind: 'Yayın altyapısı',
        problem: 'Açık bağlantıları koparmadan günde birkaç kez güncelleme yayınlamak.',
        build: 'İki uygulama kopyası ve önlerinde sabit bir geçit. Veritabanı değişikliği eski sürümle de uyumlu olacak biçimde iki adıma bölünür.',
        result: 'Eski kopya son isteği de tamamlayıp kapanır. Aynı anda ikinci dağıtım başlayamaz.',
        stack: ['Docker', 'nginx', 'PostgreSQL', 'Bash', 'systemd'],
      },
      {
        title: 'Merkezi sunucu bakımı',
        kind: 'Filo yönetimi',
        problem: 'Birden çok sunucuyu tek tek bağlanmadan güncel ve temiz tutmak.',
        build: 'Tek bakım betiği her sunucuda aynı çalışır. Panel yalnızca sabit listedeki işleri isteyebilir; komut gönderemez.',
        result: 'Disk, bekleyen güncelleme ve servis durumu tek ekranda; haftalık bakım kendiliğinden çalışır.',
        stack: ['Ubuntu', 'SSH', 'systemd', 'Tailscale', 'Ansible'],
      },
    ],
    standards: ['CIS Benchmarks', 'OCI', 'Twelve-Factor', 'SLO'],
  },
  {
    id: 'guvenlik',
    nav: 'Güvenlik',
    title: 'Güvenli sistemler',
    lead: 'Güvenlik sonradan eklenen bir katman değil, varsayılan davranıştır: yetki dar, sır şifreli, her önemli işlem kayıtlı.',
    practices: [
      { title: 'Kimlik ve yetki', text: 'Rol tabanlı erişim, iki adımlı doğrulama, iptal edilebilir oturum ve deneme sınırı.' },
      { title: 'Sır yönetimi', text: 'AES-256-GCM kasa, paroladan scrypt ile türetilen anahtar. Sırlar depoya, günlüğe ve komut satırına yazılmaz.' },
      { title: 'Kiracı ayrımı', text: 'Her sorgu kuruluş kimliğiyle süzülür. Başkasının kaydı yasak değil, yok görünür.' },
      { title: 'Dar saldırı yüzeyi', text: 'Yetkisiz kullanıcıyla çalışan konteyner, dışarı kapalı veritabanı, güvenlik duvarı ve özel ağ.' },
    ],
    systems: [
      {
        title: 'Çok kiracılı destek platformu',
        kind: 'Yapay zekâ destekli SaaS',
        problem: 'Birçok kuruluşun canlı desteğini aynı sistemde, verilerini kesin biçimde ayırarak çalıştırmak.',
        build: 'Platform, iş ortağı, kuruluş ve üye olarak dört yetki seviyesi. Webhook ve üye kimliği HMAC ile imzalanır, entegrasyon anahtarları şifreli saklanır.',
        result: 'Yapay zekâ yanıtlayamadığında konuşmayı özetiyle insana aktarır.',
        stack: ['TypeScript', 'PostgreSQL', 'WebSocket', 'HMAC'],
      },
      {
        title: 'Yönetilen bağlantı ve yönlendirme servisi',
        kind: 'Ekip altyapısı',
        problem: 'Dağıtılmış bağlantıların hedefini güvenle ve anında değiştirebilmek.',
        build: 'Gizli panel girişi, iş ortağı yetkileri ve zorunlu yedekle başlayan güncelleme. Her gönderimde sıfırdan veritabanı kurulumu denenir.',
        result: 'Sağlık ucu veritabanı veya önbellek hazır değilse trafiği kabul etmez.',
        stack: ['Express', 'PostgreSQL', 'Redis', 'GitHub Actions'],
      },
    ],
    standards: ['OWASP ASVS', 'OWASP API Top 10', 'NIST SSDF', 'TLS 1.3'],
  },
]

export const facts: Fact[] = [
  { value: '14', label: 'tek ağda çalışan otomasyon işçisi' },
  { value: '640+', label: 'projelerdeki otomatik test' },
  { value: '30B', label: 'kendi sunucusunda çalışan model' },
  { value: '4K', label: 'gerçek zamanlı sahne çıkışı' },
]

export const method = [
  { title: 'Ölç', text: 'Mevcut sistem, yük ve risk okunur. Kapasite hedefi sayıyla yazılır.' },
  { title: 'Tasarla', text: 'Veri akışı, yetki sınırı ve arıza senaryosu koddan önce belirlenir.' },
  { title: 'Kur', text: 'Küçük sürümler, otomatik test ve geri alınabilir dağıtım.' },
  { title: 'İşlet', text: 'İzleme, yedek, güncelleme ve kapasite takibi canlıda sürer.' },
]
