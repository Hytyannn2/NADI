/**
 * Multi-Language Localization Context
 * 
 * Provides translation lookup (t) and language switching across Malay, English, Chinese, Tamil, and Arabic.
 */
'use client';

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';

export type LangCode = 'ms' | 'en' | 'zh' | 'ta' | 'ar';

export const LANGUAGES: { code: LangCode; label: string; flag: string }[] = [
  { code: 'ms', label: 'Bahasa Melayu', flag: '🇲🇾' },
  { code: 'en', label: 'English', flag: '🇬🇧' },
  { code: 'zh', label: '中文', flag: '🇨🇳' },
  { code: 'ta', label: 'தமிழ்', flag: '🇮🇳' },
  { code: 'ar', label: 'العربية', flag: '🇸🇦' },
];

const translations: Record<LangCode, Record<string, string>> = {
  ms: {
    // Settings
    'settings.title': 'Tetapan & Aksesibiliti',
    'settings.subtitle': 'Ubah suai pengalaman NADI anda',
    'settings.theme': 'Mod Tema',
    'settings.scale': 'Skala Antara Muka',
    'settings.scale_s': 'Standard',
    'settings.scale_m': 'Besar',
    'settings.scale_l': 'Terbesar',
    'settings.dyslexia': 'Fon Disleksia',
    'settings.dyslexia_desc': 'Meningkatkan kebolehbacaan dan jarak teks',
    'settings.contrast': 'Kontras Tinggi',
    'settings.contrast_desc': 'Memaksimumkan kontras visual elemen',
    'settings.motion': 'Kurangkan Pergerakan',
    'settings.motion_desc': 'Membatalkan animasi dan transisi UI',
    'settings.colorblind': 'Penapis Buta Warna',
    'settings.colorblind_desc': 'Ubah warna UI untuk masalah penglihatan warna',
    'settings.cb_none': 'Warna Asal',
    // Sivik
    // Bantuan
    'bantuan.title': 'Bantuan',
    'bantuan.header_title': 'Bantuan & Sukarelawan',
    'bantuan.header_subtitle': 'Cari program bantuan kewangan dan peluang sukarelawan di Kelantan.',
    'bantuan.active_aid': 'Bantuan Aktif',
    'bantuan.volunteer': 'Sukarelawan',
    'bantuan.open_spots': 'Kekosongan',
    'bantuan.tab_aid': 'Program Bantuan',
    'bantuan.tab_vol': 'Sukarelawan',
    'bantuan.search_aid': 'Cari program bantuan...',
    'bantuan.no_aid': 'Tiada program bantuan dijumpai untuk kawasan anda',
    'bantuan.ai_title': 'Semak Kelayakan AI',
    'bantuan.ai_desc': 'Biar NADI AI semak program mana yang anda layak mohon.',
    'bantuan.ai_btn': 'Semak Sekarang',
    'bantuan.eligible_only': 'Layak Sahaja',
    'filter.all': 'Semua',
    'filter.government': 'Kerajaan',
    'filter.ngo': 'NGO',
    'filter.zakat': 'Zakat',
    'filter.community': 'Komuniti',
    'sort.default': 'Default',
    'sort.name_asc': 'Nama (A - Z)',
    'sort.name_desc': 'Nama (Z - A)',
    'sort.provider_asc': 'Agensi (A - Z)',
    'sort.provider_desc': 'Agensi (Z - A)',
    'sort.match_desc': 'Skor Kelayakan (Tertinggi)',
    'sort.match_asc': 'Skor Kelayakan (Terendah)',
    'bantuan.age': 'Umur',
    'bantuan.status': 'Status',
    'bantuan.dependents': 'Tanggungan',
    'bantuan.status_work': 'Bekerja',
    'bantuan.status_nowork': 'Tidak Bekerja',
    'bantuan.status_student': 'Pelajar',
    'bantuan.status_retiree': 'Pesara',
    'bantuan.provider': 'Penyedia:',
    'vol.no_sos': 'Tiada permintaan SOS tempatan',
    'vol.search': 'Cari mengikut organisasi, lokasi, atau peranan...',
    'vol.cat_all': 'Semua',
    'vol.cat_disaster': ' Bencana',
    'vol.cat_edu': ' Pendidikan',
    'vol.cat_env': ' Alam Sekitar',
    'vol.cat_health': ' Kesihatan',
    'vol.cat_comm': ' Komuniti',
    'vol.cat_elderly': ' Warga Emas',
    'vol.cat_youth': ' Belia',
    'vol.no_match': 'Tiada peluang yang sepadan',
    'vol.try_diff': 'Cuba carian atau kategori lain',
    'vol.signup': 'Daftar →',
    'vol.spots': 'tempat',
    'vol.browse': ' Layari Terus',
    'vol.visit_portals': 'Lawati portal sukarelawan rasmi ini untuk mencari dan mendaftar aktiviti spesifik:',
    // Tour
    // Header
    'greeting.morning': 'Selamat Pagi ',
    'greeting.noon': 'Selamat Tengah Hari ',
    'greeting.evening': 'Selamat Petang ',
    'greeting.night': 'Selamat Malam ',
    'greeting.latenight': 'Selamat Malam ',
    'header.notifications': 'Notifikasi',
    'menu.language': 'Bahasa',
    'menu.signout': 'Log Keluar',
    'loading': 'Memuatkan...',
    'levelup': 'NAIK TAHAP! ',
    // Nav
    'nav.utama': 'Utama',
    'nav.aduan': 'Aduan',
    'nav.komuniti': 'Komuniti',
    'nav.bencana': 'Bencana',
    'nav.bantuan': 'Bantuan',
    // Aduan
    'aduan.badge': 'Sistem Sivik & Aduan Warga',
    'aduan.title': 'Aduan Sivik',
    'aduan.subtitle': 'NADI mendengar. Lapor apa sahaja — jalan rosak, longkang tersumbat, lampu terpadam, pokok tumbang, atau sampah.',
    // Komuniti
    'komuniti.header_title': 'Papan Komuniti',
    'komuniti.header_subtitle': 'Cari peluang kerja dan sokong perniagaan tempatan di kawasan anda.',
    'komuniti.tab_jobs': 'Kerja Kosong',
    'komuniti.tab_vendors': 'Peniaga Tempatan',
    'komuniti.add_job': 'Iklan Kerja',
    'komuniti.add_vendor': 'Daftar Perniagaan',
    // Niaga
    'niaga.title': 'Nadi-Niaga',
    'niaga.subtitle': 'Rantaian Bekalan B2B Tempatan',
    'niaga.active_listings': 'Senarai Aktif',
    'niaga.listings': 'senarai',
    'niaga.connects': 'NADI menghubungkan pengeluar tempatan terus kepada peruncit. Yuran padanan B2B 2%.',
    'niaga.search': 'Cari bekalan tempatan (cth. \'Siakap\', \'Beras\')...',
    'niaga.live_log': 'Log Bekalan Langsung',
    'niaga.new': 'BAHARU ↑',
    'niaga.no_match': 'Tiada bekalan sepadan.',
    'niaga.no_listings': 'Belum ada senarai. Jadilah yang pertama!',
    'niaga.acquire': 'Dapatkan',
    'niaga.post': 'Hantar',
    'niaga.post_supply': 'Hantar Bekalan',
    'niaga.seller': 'Penjual',
    'niaga.item': 'Barangan',
    'niaga.price': 'Harga',
    'niaga.location': 'Lokasi',
    'niaga.category': 'Kategori',
    'niaga.post_listing': 'Hantar Senarai',
    'niaga.ai_verifying': 'AI Mengesahkan...',
    // Bencana
    'bencana.title': 'NADI Bencana',
    'bencana.cancel_confirm': 'Pasti mahu batalkan permintaan ini?',
    'bencana.request_volunteers': 'Minta Sukarelawan',
    'bencana.household': 'Isi Rumah / Organisasi',
    'bencana.help_needed': 'Bantuan Diperlukan',
    'bencana.distance': 'Jarak (anggaran)',
    'bencana.area': 'Kawasan / Lokasi',
  },
  en: {
    'settings.title': 'Settings & Accessibility',
    'settings.subtitle': 'Customize your NADI experience',
    'settings.theme': 'Theme Mode',
    'settings.scale': 'Interface Scale',
    'settings.scale_s': 'Standard',
    'settings.scale_m': 'Large',
    'settings.scale_l': 'Largest',
    'settings.dyslexia': 'Dyslexia Font',
    'settings.dyslexia_desc': 'Enhances text legibility and spacing',
    'settings.contrast': 'High Contrast',
    'settings.contrast_desc': 'Maximizes visual contrast of elements',
    'settings.motion': 'Reduce Motion',
    'settings.motion_desc': 'Disables UI animations and transitions',
    'settings.colorblind': 'Colorblind Filter',
    'settings.colorblind_desc': 'Adjust UI colors for color vision deficiencies',
    'settings.cb_none': 'Default Colors',
    // Bantuan
    'bantuan.title': 'Aid',
    'bantuan.header_title': 'Aid & Volunteers',
    'bantuan.header_subtitle': 'Find financial aid programs and volunteer opportunities in Kelantan.',
    'bantuan.active_aid': 'Active Aid',
    'bantuan.volunteer': 'Volunteer',
    'bantuan.open_spots': 'Open Spots',
    'bantuan.tab_aid': 'Aid Programs',
    'bantuan.tab_vol': 'Volunteer',
    'bantuan.search_aid': 'Search aid programs...',
    'bantuan.no_aid': 'No aid programs found for your area',
    'bantuan.ai_title': 'AI Eligibility Check',
    'bantuan.ai_desc': 'Let NADI AI check which programs you are eligible for.',
    'bantuan.ai_btn': 'Check Now',
    'bantuan.eligible_only': 'Eligible Only',
    'filter.all': 'All',
    'filter.government': 'Government',
    'filter.ngo': 'NGO',
    'filter.zakat': 'Zakat',
    'filter.community': 'Community',
    'sort.default': 'Default',
    'sort.name_asc': 'Name (A - Z)',
    'sort.name_desc': 'Name (Z - A)',
    'sort.provider_asc': 'Agency (A - Z)',
    'sort.provider_desc': 'Agency (Z - A)',
    'sort.match_desc': 'Eligibility Score (Highest)',
    'sort.match_asc': 'Eligibility Score (Lowest)',
    'bantuan.age': 'Age',
    'bantuan.status': 'Status',
    'bantuan.dependents': 'Dependents',
    'bantuan.status_work': 'Employed',
    'bantuan.status_nowork': 'Unemployed',
    'bantuan.status_student': 'Student',
    'bantuan.status_retiree': 'Retiree',
    'bantuan.provider': 'Provider:',
    'vol.no_sos': 'No local SOS requests',
    'vol.search': 'Search by org, location, or role...',
    'vol.cat_all': 'All',
    'vol.cat_disaster': ' Disaster',
    'vol.cat_edu': ' Education',
    'vol.cat_env': ' Environment',
    'vol.cat_health': ' Health',
    'vol.cat_comm': ' Community',
    'vol.cat_elderly': ' Elderly',
    'vol.cat_youth': ' Youth',
    'vol.no_match': 'No matching opportunities',
    'vol.try_diff': 'Try a different search or category',
    'vol.signup': 'Sign Up →',
    'vol.spots': 'spots',
    'vol.browse': ' Browse Directly',
    'vol.visit_portals': 'Visit these official volunteer portals to find and sign up for specific activities:',
    // Tour
    'greeting.morning': 'Good Morning! ',
    'greeting.noon': 'Good Afternoon ',
    'greeting.evening': 'Good Evening ',
    'greeting.night': 'Good Night ',
    'greeting.latenight': 'Night owl? ',
    'header.notifications': 'Notifications',
    'menu.language': 'Language',
    'menu.signout': 'Sign Out',
    'loading': 'Loading NADI...',
    'levelup': 'LEVEL UP! ',
    // Nav
    'nav.utama': 'Home',
    'nav.aduan': 'Reports',
    'nav.komuniti': 'Community',
    'nav.bencana': 'Disaster',
    'nav.bantuan': 'Aid',
    // Aduan
    'aduan.badge': 'Civic System & Citizen Reports',
    'aduan.title': 'Civic Reports',
    'aduan.subtitle': 'NADI is listening. Report anything — potholes, clogged drains, broken lights, fallen trees, or trash.',
    // Komuniti
    'komuniti.header_title': 'Community Board',
    'komuniti.header_subtitle': 'Find local jobs and support neighborhood merchants.',
    'komuniti.tab_jobs': 'Job Openings',
    'komuniti.tab_vendors': 'Local Merchants',
    'komuniti.add_job': 'Post Job',
    'komuniti.add_vendor': 'Register Business',
    'niaga.title': 'Nadi-Niaga',
    'niaga.subtitle': 'Hyper-Local B2B Supply Chain',
    'niaga.active_listings': 'Active Listings',
    'niaga.listings': 'listings',
    'niaga.connects': 'NADI connects local producers directly to retailers. 2% verified B2B matching fee.',
    'niaga.search': "Search local supply (e.g., 'Siakap', 'Beras')...",
    'niaga.live_log': 'Live Supply Log',
    'niaga.new': 'NEW ↑',
    'niaga.no_match': 'No matching supply found.',
    'niaga.no_listings': 'No listings yet. Be the first to post!',
    'niaga.acquire': 'Acquire',
    'niaga.post': 'Post',
    'niaga.post_supply': 'Post Supply',
    'niaga.seller': 'Seller',
    'niaga.item': 'Item',
    'niaga.price': 'Price',
    'niaga.location': 'Location',
    'niaga.category': 'Category',
    'niaga.post_listing': 'Post Listing',
    'niaga.ai_verifying': 'AI Verifying...',
    'bencana.title': 'NADI Bencana',
    'bencana.cancel_confirm': 'Are you sure you want to cancel this request?',
    'bencana.request_volunteers': 'Request Volunteers',
    'bencana.household': 'Household / Organization',
    'bencana.help_needed': 'Help Needed',
    'bencana.distance': 'Distance (approx)',
    'bencana.area': 'Area / Location',
  },
  zh: {
    'settings.title': '设置与无障碍',
    'settings.subtitle': '自定义您的 NADI 体验',
    'settings.theme': '主题模式',
    'settings.scale': '界面缩放',
    'settings.scale_s': '标准',
    'settings.scale_m': '大',
    'settings.scale_l': '最大',
    'settings.dyslexia': '阅读障碍字体',
    'settings.dyslexia_desc': '增强文本可读性和间距',
    'settings.contrast': '高对比度',
    'settings.contrast_desc': '最大化元素的视觉对比度',
    'settings.motion': '减少动态效果',
    'settings.motion_desc': '禁用UI动画和过渡',
    'settings.colorblind': '色盲滤镜',
    'settings.colorblind_desc': '为色觉缺陷调整UI颜色',
    'settings.cb_none': '默认颜色',
    // Bantuan
    'bantuan.title': '援助',
    'bantuan.header_title': '援助与志愿服务',
    'bantuan.header_subtitle': '查找吉兰丹的经济援助计划和志愿服务机会。',
    'bantuan.active_aid': '活跃援助',
    'bantuan.volunteer': '志愿者',
    'bantuan.open_spots': '开放名额',
    'bantuan.tab_aid': '援助计划',
    'bantuan.tab_vol': '志愿服务',
    'bantuan.search_aid': '搜索援助计划...',
    'bantuan.no_aid': '未找到适合您所在地区的援助计划',
    'bantuan.ai_title': 'AI 资格检查',
    'bantuan.ai_desc': '让 NADI AI 立即检查您符合申请条件的计划。',
    'bantuan.ai_btn': '立即检查',
    'bantuan.eligible_only': '仅限符合资格',
    'filter.all': '全部',
    'filter.government': '政府',
    'filter.ngo': '非政府组织',
    'filter.zakat': '天课/救济金',
    'filter.community': '社区',
    'sort.default': '默认',
    'sort.name_asc': '名称 (A - Z)',
    'sort.name_desc': '名称 (Z - A)',
    'sort.provider_asc': '机构 (A - Z)',
    'sort.provider_desc': '机构 (Z - A)',
    'sort.match_desc': '资格评分 (最高)',
    'sort.match_asc': '资格评分 (最低)',
    'bantuan.age': '年龄',
    'bantuan.status': '状况',
    'bantuan.dependents': '受抚养人',
    'bantuan.status_work': '在职',
    'bantuan.status_nowork': '失业',
    'bantuan.status_student': '学生',
    'bantuan.status_retiree': '退休人员',
    'bantuan.provider': '提供者：',
    'vol.no_sos': '没有本地求救请求',
    'vol.search': '按组织、地点或角色搜索...',
    'vol.cat_all': '全部',
    'vol.cat_disaster': ' 灾害',
    'vol.cat_edu': ' 教育',
    'vol.cat_env': ' 环境',
    'vol.cat_health': ' 健康',
    'vol.cat_comm': ' 社区',
    'vol.cat_elderly': ' 老年人',
    'vol.cat_youth': ' 青年',
    'vol.no_match': '没有匹配的机会',
    'vol.try_diff': '尝试不同的搜索或分类',
    'vol.signup': '报名 →',
    'vol.spots': '名额',
    'vol.browse': ' 直接浏览',
    'vol.visit_portals': '访问这些官方志愿者门户网站以查找并报名参加具体活动：',
    // Tour
    'greeting.morning': '早上好！',
    'greeting.noon': '午安 ',
    'greeting.evening': '傍晚好 ',
    'greeting.night': '晚安 ',
    'greeting.latenight': '夜猫子？',
    'header.notifications': '通知',
    'menu.language': '语言',
    'menu.signout': '退出登录',
    'loading': '加载NADI中...',
    'levelup': '升级！',
    // Nav
    'nav.utama': '主页',
    'nav.aduan': '公民投诉',
    'nav.komuniti': '社区',
    'nav.bencana': '灾害',
    'nav.bantuan': '援助',
    // Aduan
    'aduan.badge': '公民系统与诉求',
    'aduan.title': '公民投诉',
    'aduan.subtitle': 'NADI 倾听您的声音。报告任何问题 — 道路破损、排水沟堵塞、路灯故障、树木倒塌或垃圾堆积。',
    // Komuniti
    'komuniti.header_title': '社区与机会',
    'komuniti.header_subtitle': '查找吉兰丹周边的空缺职位和本地商家。',
    'komuniti.tab_jobs': '职位空缺',
    'komuniti.tab_vendors': '本地商家',
    'komuniti.add_job': '发布职位',
    'komuniti.add_vendor': '添加商家',
    'niaga.title': 'Nadi-贸易',
    'niaga.subtitle': '超本地B2B供应链',
    'niaga.active_listings': '活跃列表',
    'niaga.listings': '个列表',
    'niaga.connects': 'NADI将本地生产者直接连接到零售商。2%认证B2B匹配费。',
    'niaga.search': '搜索本地供应（如"石甲鱼"、"大米"）...',
    'niaga.live_log': '实时供应日志',
    'niaga.new': '新 ↑',
    'niaga.no_match': '未找到匹配的供应。',
    'niaga.no_listings': '暂无列表。成为第一个发布者！',
    'niaga.acquire': '获取',
    'niaga.post': '发布',
    'niaga.post_supply': '发布供应',
    'niaga.seller': '卖家',
    'niaga.item': '商品',
    'niaga.price': '价格',
    'niaga.location': '地点',
    'niaga.category': '类别',
    'niaga.post_listing': '发布列表',
    'niaga.ai_verifying': 'AI验证中...',
    'bencana.title': 'NADI 灾害',
    'bencana.cancel_confirm': '确定要取消此请求吗？',
    'bencana.request_volunteers': '请求志愿者',
    'bencana.household': '家庭/组织',
    'bencana.help_needed': '需要的帮助',
    'bencana.distance': '距离（大约）',
    'bencana.area': '区域/地点',
  },
  ta: {
    'settings.title': 'அமைப்புகள் & அணுகல்',
    'settings.subtitle': 'உங்கள் NADI அனுபவத்தைத் தனிப்பயனாக்குங்கள்',
    'settings.theme': 'தீம் முறை',
    'settings.scale': 'இடைமுக அளவு',
    'settings.scale_s': 'நிலையானது',
    'settings.scale_m': 'பெரியது',
    'settings.scale_l': 'மிகப் பெரியது',
    'settings.dyslexia': 'டிஸ்லெக்ஸியா எழுத்துரு',
    'settings.dyslexia_desc': 'உரை வாசிப்புத்திறன் மற்றும் இடைவெளியை மேம்படுத்துகிறது',
    'settings.contrast': 'அதிக வேறுபாடு',
    'settings.contrast_desc': 'கூறுகளின் காட்சி வேறுபாட்டை அதிகப்படுத்துகிறது',
    'settings.motion': 'இயக்கத்தைக் குறை',
    'settings.motion_desc': 'UI அனிமேஷன்கள் மற்றும் மாற்றங்களை முடக்குகிறது',
    'settings.colorblind': 'வண்ணக்குருடு வடிப்பான்',
    'settings.colorblind_desc': 'வண்ணப் பார்வை குறைபாடுகளுக்கு UI வண்ணங்களைச் சரிசெய்யவும்',
    'settings.cb_none': 'இயல்புநிலை வண்ணங்கள்',
    // Bantuan
    'bantuan.title': 'உதவி',
    'bantuan.header_title': 'உதவி & தன்னார்வ சேவை',
    'bantuan.header_subtitle': 'கிளந்தானில் நிதி உதவி திட்டங்கள் மற்றும் தன்னார்வ வாய்ப்புகளைக் கண்டறியவும்.',
    'bantuan.active_aid': 'சுறுசுறுப்பான உதவி',
    'bantuan.volunteer': 'தன்னார்வலர்',
    'bantuan.open_spots': 'திறந்த இடங்கள்',
    'bantuan.tab_aid': 'உதவி திட்டங்கள்',
    'bantuan.tab_vol': 'தன்னார்வலர்',
    'bantuan.search_aid': 'உதவி திட்டங்களைத் தேடுங்கள்...',
    'bantuan.no_aid': 'உங்கள் பகுதியில் எந்த உதவித் திட்டங்களும் கிடைக்கவில்லை',
    'bantuan.ai_title': 'AI தகுதி சரிபார்ப்பு',
    'bantuan.ai_desc': 'நீங்கள் எந்த திட்டங்களுக்கு தகுதியானவர் என்பதை NADI AI சரிபார்க்கட்டும்.',
    'bantuan.ai_btn': 'இப்போது சரிபார்க்கவும்',
    'bantuan.eligible_only': 'தகுதியானவை மட்டும்',
    'filter.all': 'அனைத்தும்',
    'filter.government': 'அரசாங்கம்',
    'filter.ngo': 'என்ஜிஓ',
    'filter.zakat': 'ஜகாத்',
    'filter.community': 'சமூகம்',
    'sort.default': 'இயல்புநிலை',
    'sort.name_asc': 'பெயர் (A - Z)',
    'sort.name_desc': 'பெயர் (Z - A)',
    'sort.provider_asc': 'முகமை (A - Z)',
    'sort.provider_desc': 'முகமை (Z - A)',
    'sort.match_desc': 'தகுதி மதிப்பெண் (அதிகபட்சம்)',
    'sort.match_asc': 'தகுதி மதிப்பெண் (குறைந்தபட்சம்)',
    'bantuan.provider': 'வழங்குநர்:',
    'vol.no_sos': 'உள்ளூர் SOS கோரிக்கைகள் இல்லை',
    'vol.search': 'நிறுவனம், இடம் அல்லது பங்கு மூலம் தேடவும்...',
    'vol.cat_all': 'அனைத்தும்',
    'vol.cat_disaster': ' பேரிடர்',
    'vol.cat_edu': ' கல்வி',
    'vol.cat_env': ' சுற்றுச்சூழல்',
    'vol.cat_health': ' ஆரோக்கியம்',
    'vol.cat_comm': ' சமூகம்',
    'vol.cat_elderly': ' முதியோர்',
    'vol.cat_youth': ' இளைஞர்கள்',
    'vol.no_match': 'பொருத்தமான வாய்ப்புகள் இல்லை',
    'vol.try_diff': 'வேறு தேடல் அல்லது வகையை முயற்சிக்கவும்',
    'vol.signup': 'பதிவு செய் →',
    'vol.spots': 'இடங்கள்',
    'vol.browse': ' நேரடியாக உலாவுக',
    'vol.visit_portals': 'குறிப்பிட்ட செயல்பாடுகளைக் கண்டறிந்து பதிவுசெய்ய இந்த அதிகாரப்பூர்வ தன்னார்வ தளங்களைப் பார்வையிடவும்:',
    // Tour
    'greeting.morning': 'காலை வணக்கம்! ',
    'greeting.noon': 'மதிய வணக்கம் ',
    'greeting.evening': 'மாலை வணக்கம் ',
    'greeting.night': 'இரவு வணக்கம் ',
    'greeting.latenight': 'இரவு ஆந்தையா? ',
    'header.notifications': 'அறிவிப்புகள்',
    'menu.language': 'மொழி',
    'menu.signout': 'வெளியேறு',
    'loading': 'NADI ஏற்றுகிறது...',
    'levelup': 'நிலை உயர்வு! ',
    // Nav
    'nav.utama': 'முகப்பு',
    'nav.aduan': 'புகார்கள்',
    'nav.komuniti': 'சமூகம்',
    'nav.bencana': 'பேரிடர்',
    'nav.bantuan': 'உதவி',
    // Aduan
    'aduan.badge': 'குடிமக்கள் அமைப்பு & புகார்கள்',
    'aduan.title': 'சிவில் புகார்கள்',
    'aduan.subtitle': 'NADI கேட்கிறது. எதையும் புகாரளிக்கவும் — குழிகள், அடைபட்ட வடிகால்கள், உடைந்த விளக்குகள், விழுந்த மரங்கள் அல்லது குப்பைகள்.',
    // Komuniti
    'komuniti.header_title': 'சமூகம் & வாய்ப்புகள்',
    'komuniti.header_subtitle': 'கிளந்தானைச் சுற்றியுள்ள வேலை வாய்ப்புகள் மற்றும் உள்ளூர் வணிகர்களைக் கண்டறியவும்.',
    'komuniti.tab_jobs': 'வேலை வாய்ப்புகள்',
    'komuniti.tab_vendors': 'உள்ளூர் வணிகர்கள்',
    'komuniti.add_job': 'வேலை சேர்',
    'komuniti.add_vendor': 'வணிகரைச் சேர்',
    'niaga.title': 'Nadi-வணிகம்',
    'niaga.subtitle': 'உள்ளூர் B2B விநியோகச் சங்கிலி',
    'niaga.active_listings': 'செயலில் உள்ள பட்டியல்கள்',
    'niaga.listings': 'பட்டியல்கள்',
    'niaga.connects': 'NADI உள்ளூர் உற்பத்தியாளர்களை நேரடியாக சில்லறை விற்பனையாளர்களுடன் இணைக்கிறது.',
    'niaga.search': 'உள்ளூர் வழங்கலைத் தேடுங்கள்...',
    'niaga.live_log': 'நேரடி வழங்கல் பதிவு',
    'niaga.new': 'புதியது ↑',
    'niaga.no_match': 'பொருத்தமான வழங்கல் இல்லை.',
    'niaga.no_listings': 'இன்னும் பட்டியல்கள் இல்லை. முதலில் பதிவிடுங்கள்!',
    'niaga.acquire': 'பெறுக',
    'niaga.post': 'பதிவிடு',
    'niaga.post_supply': 'வழங்கலைப் பதிவிடு',
    'niaga.seller': 'விற்பனையாளர்',
    'niaga.item': 'பொருள்',
    'niaga.price': 'விலை',
    'niaga.location': 'இடம்',
    'niaga.category': 'வகை',
    'niaga.post_listing': 'பட்டியலைப் பதிவிடு',
    'niaga.ai_verifying': 'AI சரிபார்க்கிறது...',
    'bencana.title': 'NADI பேரிடர்',
    'bencana.cancel_confirm': 'இந்தக் கோரிக்கையை ரத்து செய்ய விரும்புகிறீர்களா?',
    'bencana.request_volunteers': 'தன்னார்வலர்களைக் கோரு',
    'bencana.household': 'குடும்பம் / அமைப்பு',
    'bencana.help_needed': 'தேவையான உதவி',
    'bencana.distance': 'தூரம் (தோராயம்)',
    'bencana.area': 'பகுதி / இடம்',
  },
  ar: {
    'settings.title': 'الإعدادات وإمكانية الوصول',
    'settings.subtitle': 'تخصيص تجربة NADI الخاصة بك',
    'settings.theme': 'وضع المظهر',
    'settings.scale': 'حجم الواجهة',
    'settings.scale_s': 'قياسي',
    'settings.scale_m': 'كبير',
    'settings.scale_l': 'الأكبر',
    'settings.dyslexia': 'خط عسر القراءة',
    'settings.dyslexia_desc': 'يعزز وضوح النص وتباعده',
    'settings.contrast': 'تباين عالي',
    'settings.contrast_desc': 'يزيد من التباين البصري للعناصر',
    'settings.motion': 'تقليل الحركة',
    'settings.motion_desc': 'يعطل الرسوم المتحركة والانتقالات في واجهة المستخدم',
    'settings.colorblind': 'فلتر عمى الألوان',
    'settings.colorblind_desc': 'ضبط ألوان واجهة المستخدم لنقص رؤية الألوان',
    'settings.cb_none': 'الألوان الافتراضية',
    // Bantuan
    'bantuan.title': 'المساعدة',
    'bantuan.header_title': 'المساعدة والمتطوعون',
    'bantuan.header_subtitle': 'ابحث عن برامج المساعدات المالية وفرص التطوع في كلنتن.',
    'bantuan.active_aid': 'المساعدات النشطة',
    'bantuan.volunteer': 'المتطوعون',
    'bantuan.open_spots': 'الأماكن المفتوحة',
    'bantuan.tab_aid': 'برامج المساعدة',
    'bantuan.tab_vol': 'العمل التطوعي',
    'bantuan.search_aid': 'البحث في برامج المساعدة...',
    'bantuan.no_aid': 'لم يتم العثور على برامج مساعدة في منطقتك',
    'bantuan.ai_title': 'التحقق من الأهلية بالذكاء الاصطناعي',
    'bantuan.ai_desc': 'دع الذكاء الاصطناعي يتحقق من البرامج التي تؤهلك على الفور.',
    'bantuan.ai_btn': 'تحقق الآن',
    'bantuan.eligible_only': 'المؤهلون فقط',
    'filter.all': 'الكل',
    'filter.government': 'الحكومة',
    'filter.ngo': 'منظمات غير حكومية',
    'filter.zakat': 'الزكاة',
    'filter.community': 'المجتمع',
    'sort.default': 'افتراضي',
    'sort.name_asc': 'الاسم (A - Z)',
    'sort.name_desc': 'الاسم (Z - A)',
    'sort.provider_asc': 'الوكالة (A - Z)',
    'sort.provider_desc': 'الوكالة (Z - A)',
    'sort.match_desc': 'درجة الأهلية (الأعلى)',
    'sort.match_asc': 'درجة الأهلية (الأدنى)',
    'bantuan.provider': 'مزود:',
    'vol.no_sos': 'لا توجد طلبات استغاثة محلية',
    'vol.search': 'البحث حسب المنظمة، الموقع، أو الدور...',
    'vol.cat_all': 'الكل',
    'vol.cat_disaster': ' كوارث',
    'vol.cat_edu': ' تعليم',
    'vol.cat_env': ' بيئة',
    'vol.cat_health': ' صحة',
    'vol.cat_comm': ' مجتمع',
    'vol.cat_elderly': ' كبار السن',
    'vol.cat_youth': ' شباب',
    'vol.no_match': 'لا توجد فرص مطابقة',
    'vol.try_diff': 'جرب بحثًا أو فئة مختلفة',
    'vol.signup': 'التسجيل ←',
    'vol.spots': 'أماكن',
    'vol.browse': ' تصفح مباشرة',
    'vol.visit_portals': 'قم بزيارة بوابات التطوع الرسمية هذه للعثور على الأنشطة المحددة والتسجيل فيها:',
    // Tour
    'greeting.morning': 'صباح الخير! ',
    'greeting.noon': 'مساء الخير ',
    'greeting.evening': 'مساء الخير ',
    'greeting.night': 'مساء الخير ',
    'greeting.latenight': 'بومة ليلية؟ ',
    'header.notifications': 'الإشعارات',
    'menu.language': 'اللغة',
    'menu.signout': 'تسجيل الخروج',
    'loading': 'جاري تحميل NADI...',
    'levelup': 'ترقية! ',
    // Nav
    'nav.utama': 'الرئيسية',
    'nav.aduan': 'الشكاوى',
    'nav.komuniti': 'المجتمع',
    'nav.bencana': 'الكوارث',
    'nav.bantuan': 'المساعدة',
    // Aduan
    'aduan.badge': 'النظام المدني وبلاغات المواطنين',
    'aduan.title': 'الشكاوى المدنية',
    'aduan.subtitle': 'NADI يستمع إليك. أبلغ عن أي مشكلة — الحفر، المصارف المسدودة، أعمدة الإنارة المكسورة، الأشجار الساقطة، أو النفايات.',
    // Komuniti
    'komuniti.header_title': 'المجتمع والفرص',
    'komuniti.header_subtitle': 'ابحث عن الوظائف الشاغرة والتجار المحليين في جميع أنحاء كلنتن.',
    'komuniti.tab_jobs': 'الوظائف الشاغرة',
    'komuniti.tab_vendors': 'التجار المحليون',
    'komuniti.add_job': 'إضافة وظيفة',
    'komuniti.add_vendor': 'إضافة تاجر',
    'niaga.title': 'نادي-التجارة',
    'niaga.subtitle': 'سلسلة التوريد المحلية B2B',
    'niaga.active_listings': 'القوائم النشطة',
    'niaga.listings': 'قائمة',
    'niaga.connects': 'NADI يربط المنتجين المحليين مباشرة بالتجار. رسوم مطابقة B2B 2%.',
    'niaga.search': 'ابحث في الإمدادات المحلية...',
    'niaga.live_log': 'سجل الإمداد المباشر',
    'niaga.new': 'جديد ↑',
    'niaga.no_match': 'لم يتم العثور على إمداد مطابق.',
    'niaga.no_listings': 'لا توجد قوائم بعد. كن أول من ينشر!',
    'niaga.acquire': 'احصل',
    'niaga.post': 'نشر',
    'niaga.post_supply': 'نشر الإمداد',
    'niaga.seller': 'البائع',
    'niaga.item': 'المنتج',
    'niaga.price': 'السعر',
    'niaga.location': 'الموقع',
    'niaga.category': 'الفئة',
    'niaga.post_listing': 'نشر القائمة',
    'niaga.ai_verifying': 'AI يتحقق...',
    'bencana.title': 'NADI الكوارث',
    'bencana.cancel_confirm': 'هل أنت متأكد أنك تريد إلغاء هذا الطلب؟',
    'bencana.request_volunteers': 'طلب متطوعين',
    'bencana.household': 'الأسرة / المنظمة',
    'bencana.help_needed': 'المساعدة المطلوبة',
    'bencana.distance': 'المسافة (تقريبًا)',
    'bencana.area': 'المنطقة / الموقع',
  },
};

interface LanguageContextType {
  lang: LangCode;
  setLang: (lang: LangCode) => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextType>({
  lang: 'ms',
  setLang: () => { },
  t: (key: string) => key,
});

const GOOGLE_LANG_MAP: Record<LangCode, string> = {
  ms: 'ms',
  en: 'en',
  zh: 'zh-CN',
  ta: 'ta',
  ar: 'ar',
};

function applyGoogleTranslateCookie(code: LangCode) {
  if (typeof window === 'undefined') return;
  const target = GOOGLE_LANG_MAP[code] || 'ms';
  const val = code === 'ms' ? '' : `/ms/${target}`;

  const hostname = window.location.hostname;
  document.cookie = `googtrans=${val}; path=/; domain=${hostname}`;
  document.cookie = `googtrans=${val}; path=/;`;

  // Set HTML dir attribute for RTL support (Arabic)
  document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
  document.documentElement.lang = code;

  // Trigger Google Translate select element if loaded
  const combo = document.querySelector('.goog-te-combo') as HTMLSelectElement | null;
  if (combo) {
    combo.value = target;
    combo.dispatchEvent(new Event('change'));
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<LangCode>('ms');

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Inject hidden container for Google Translate
    if (!document.getElementById('google_translate_element')) {
      const div = document.createElement('div');
      div.id = 'google_translate_element';
      div.style.display = 'none';
      document.body.appendChild(div);
    }

    // Define global init callback
    (window as any).googleTranslateElementInit = () => {
      try {
        new (window as any).google.translate.TranslateElement(
          {
            pageLanguage: 'ms',
            includedLanguages: 'ms,en,zh-CN,ta,ar',
            autoDisplay: false,
          },
          'google_translate_element'
        );
        document.body.style.top = '0px';
      } catch {}
    };

    // Prevent Google Translate from adding inline top: 40px to body
    const observer = new MutationObserver(() => {
      if (document.body.style.top && document.body.style.top !== '0px') {
        document.body.style.top = '0px';
      }
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ['style'] });

    // Inject Google Translate script if not already present
    if (!document.getElementById('google-translate-script')) {
      const script = document.createElement('script');
      script.id = 'google-translate-script';
      script.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
      script.async = true;
      document.head.appendChild(script);
    }

    // Restores previously saved language from localStorage
    try {
      const saved = localStorage.getItem('nadi_lang') as LangCode | null;
      if (saved && LANGUAGES.some((l) => l.code === saved)) {
        setLangState(saved);
        applyGoogleTranslateCookie(saved);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const setLang = (code: LangCode) => {
    setLangState(code);
    try {
      localStorage.setItem('nadi_lang', code);
    } catch {
      /* ignore */
    }
    applyGoogleTranslateCookie(code);
  };

  const t = (key: string): string => {
    return translations[lang]?.[key] || translations['en']?.[key] || key;
  };

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
