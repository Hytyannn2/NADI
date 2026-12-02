/**
 * NADI survey builder (v2). Rebuilds the NADI Google Form from UKM_VALIDATION_FORM.md.
 *
 * How to run:
 *   1. Open the form editor → ⋮ (top right) → Apps Script.
 *   2. Delete the sample code, paste this whole file, Save.
 *   3. Select `buildSurvey` → Run → allow the permission prompt (your own Google account).
 *
 * It REPLACES every question in the form but keeps the same link (forms.gle/cTojZwdBqJ13WQD47).
 * It refuses to run if the form already has responses, so no answers are lost.
 */
const FORM_ID = '1SEGrqk7AjnB42P5cxXRmA3dEm8xLRSQIvYvRW7crUt0';
const LINK = 'https://forms.gle/cTojZwdBqJ13WQD47';

function buildSurvey() {
  const form = FormApp.getActiveForm() || FormApp.openById(FORM_ID);

  if (form.getResponses().length > 0) {
    throw new Error('Form already has responses. Delete test responses first (Responses → ⋮ → Delete all responses), or run this on a copy.');
  }
  form.getItems().forEach(item => form.deleteItem(item));

  // ---------- helpers ----------
  const mc = (title, choices, { req = true, other = false, help } = {}) => {
    const it = form.addMultipleChoiceItem().setTitle(title).setChoiceValues(choices).setRequired(req);
    if (other) it.showOtherOption(true);
    if (help) it.setHelpText(help);
    return it;
  };
  const cb = (title, choices, { req = true, other = false, help, atMost, exactly } = {}) => {
    const it = form.addCheckboxItem().setTitle(title).setChoiceValues(choices).setRequired(req);
    if (other) it.showOtherOption(true);
    if (help) it.setHelpText(help);
    if (atMost) it.setValidation(FormApp.createCheckboxValidation().requireSelectAtMost(atMost).build());
    if (exactly) it.setValidation(FormApp.createCheckboxValidation().requireSelectExactly(exactly).build());
    return it;
  };
  const text = (title, { req = false, help } = {}) => {
    const it = form.addTextItem().setTitle(title).setRequired(req);
    if (help) it.setHelpText(help);
    return it;
  };
  const section = (title, help = '') => form.addPageBreakItem().setTitle(title).setHelpText(help);

  // ---------- settings ----------
  form
    .setTitle('NADI — Kajian Pengalaman & Keperluan Banjir | Flood Experience & Needs Survey (5 minit)')
    .setDescription([
      'Kami pelajar Universiti Kebangsaan Malaysia (UKM) yang sedang membina NADI, sistem amaran banjir komuniti. Kajian ini untuk memahami bagaimana masyarakat mendapat maklumat dan bantuan sebelum, semasa dan selepas banjir. Tiada jawapan betul atau salah.',
      'We are UKM students building NADI, a community flood warning system. This survey helps us understand how people get flood information and help. There are no right or wrong answers.',
      '⏱ 5 minit / minutes · 🔒 Tanpa nama / Anonymous · 🔞 18 tahun ke atas / 18+ only · 🎁 Cabutan bertuah / Lucky draw',
      '⚠️ Penafian / Disclaimer: NADI dalam kajian ini ialah projek pelajar UKM dan TIADA kaitan dengan Pusat NADI di bawah MCMC. / NADI in this survey is a UKM student project and is NOT affiliated with MCMC\'s NADI centres.',
      'Privasi / Privacy (PDPA): Jawapan anda digunakan untuk kajian NADI (UKM) sahaja dan tidak dikongsi dengan pihak ketiga. Nombor telefon (jika diberi) hanya untuk temu bual / cabutan bertuah dan dipadam selepas kajian tamat. / Your answers are used only for the NADI (UKM) study and are not shared with third parties. Phone numbers (if given) are used only for interviews or the lucky draw and deleted after the study.',
    ].join('\n\n'))
    .setProgressBar(true)
    .setCollectEmail(false)
    .setLimitOneResponsePerUser(false)
    .setShowLinkToRespondAgain(false)
    .setConfirmationMessage(
      'Terima kasih! 🙏 Satu lagi bantuan: hantar borang ini kepada SEORANG ahli keluarga atau kawan yang pernah alami banjir: ' + LINK +
      '\n\nThank you! 🙏 One more favour: send this form to ONE family member or friend who has experienced a flood: ' + LINK
    );

  // ---------- S1: About you ----------
  form.addSectionHeaderItem().setTitle('Bahagian 1: Maklumat Responden / About You');
  mc('Umur / Age', ['18-25', '26-35', '36-45', '46-55', '56 ke atas / 56+']);
  mc('Jantina / Gender', ['Lelaki / Male', 'Perempuan / Female']);
  mc('Pekerjaan / Occupation', [
    'Pelajar / Student',
    'Sektor awam / Public sector',
    'Sektor swasta / Private sector',
    'Bekerja sendiri / Peniaga / Self-employed / Business owner',
    'Petani / Nelayan / Penternak / Farmer / Fisher',
    'Suri rumah / Homemaker',
    'Pesara / Retiree',
  ], { other: true });

  const STATES = ['Johor', 'Kedah', 'Kelantan', 'Melaka', 'Negeri Sembilan', 'Pahang', 'Perak', 'Perlis',
    'Pulau Pinang', 'Sabah', 'Sarawak', 'Selangor', 'Terengganu', 'Wilayah Persekutuan (KL / Putrajaya / Labuan)'];
  const EAST = ['Terengganu', 'Pahang', 'Johor']; // go to generic pilot section; Kelantan gets its own first
  const q4 = mc('Negeri tempat tinggal (keluarga) / State where you (or your family) live', STATES);

  // ---------- S2K: Kelantan special ----------
  const s2k = section('Khas Ore Kelate 🌾 / Kelantan Special',
    'Demo ore Kelate? Kawe pun ore Kelate jugok 😄 NADI ni mulo dari Kelate. Jawapan demo tolong kawe pilih kat mano nok pasang sensor sungai pertamo.\n\n' +
    'Anda orang Kelantan? Kami pun! NADI bermula di Kelantan, dan jawapan anda membantu kami memilih lokasi sensor sungai pertama.');
  mc('Daerah tempat tinggal / District', ['Kota Bharu', 'Pasir Mas', 'Tumpat', 'Bachok', 'Pasir Puteh',
    'Tanah Merah', 'Machang', 'Kuala Krai', 'Gua Musang', 'Jeli']);
  mc('Adakah demo atau keluarga terjejas Bah Kuning (Disember 2014)? / Were you or your family affected by the 2014 "Bah Kuning" flood?', [
    'Ya, teruk (rumah / harta rosak) / Yes, badly',
    'Ya, sedikit / Yes, slightly',
    'Tidak / No',
    'Tidak ingat / belum lahir / Don\'t remember or too young',
  ]);
  mc('Pada pendapat demo, adakah Kelantan lebih bersedia menghadapi banjir sekarang berbanding 2014? / Is Kelantan better prepared for floods now than in 2014?', [
    'Jauh lebih bersedia / Much better',
    'Sedikit lebih bersedia / Slightly better',
    'Sama sahaja / The same',
    'Kurang bersedia / Worse',
    'Tidak pasti / Not sure',
  ]);
  mc('Kalau NADI buat pilot di kampung demo, demo sudi jadi "Duta NADI" (bantu pasang sensor & sebarkan kepada orang kampung)? / If NADI ran a pilot in your village, would you be a "NADI Ambassador"?', [
    'Ya, sudi / Yes', 'Mungkin / Maybe', 'Tidak / No',
  ]);

  // ---------- S2: Pilot location (Kelantan after S2K, Terengganu, Pahang, Johor) ----------
  const s2 = section('Lokasi Pilot NADI / NADI Pilot Location',
    'NADI bermula di Pantai Timur dan negeri yang kerap banjir. Jawapan anda membantu kami memilih di mana sensor sungai pertama akan dipasang.\n\n' +
    'NADI starts in the East Coast and frequently flooded states. Your answers help us choose where the first river sensors go.');
  text('Daerah tempat tinggal (Terengganu / Pahang / Johor sahaja — orang Kelantan langkau) / District (Terengganu / Pahang / Johor only — Kelantan, skip)',
    { help: 'cth / e.g. Kemaman, Temerloh, Segamat' });
  text('Nama kampung / taman / mukim / Village, housing area or mukim');
  mc('Berapa jauh rumah anda dari sungai, anak sungai atau longkang besar yang terdekat? / How far is your home from the nearest river, stream or large drain?', [
    'Kurang 500 m / Under 500 m', '500 m - 1 km', '1-5 km', 'Lebih 5 km / Over 5 km', 'Tidak pasti / Not sure',
  ]);
  mc('Banjir di kawasan anda biasanya disebabkan oleh… / Floods in your area are usually caused by…', [
    'Sungai besar melimpah (cth Sungai Kelantan, Sungai Pahang, Sungai Kemaman, Sungai Muar) / A major river overflowing',
    'Anak sungai / longkang melimpah selepas hujan lebat (banjir kilat) / A stream or drain overflowing after heavy rain (flash flood)',
    'Kedua-duanya / Both',
    'Tidak pernah banjir / Never floods',
    'Tidak pasti / Not sure',
  ]);
  text('Nama sungai / anak sungai / longkang yang selalu naik dekat rumah anda / Name of the river, stream or drain that usually rises near your home');
  mc('Adakah kampung / taman anda ada kumpulan WhatsApp atau JKKK yang aktif berkongsi amaran banjir? / Does your village or area have an active WhatsApp group or village committee that shares flood warnings?', [
    'Ya, aktif / Yes, active', 'Ada, tetapi jarang aktif / Exists but rarely active', 'Tiada / None', 'Tidak pasti / Not sure',
  ]);
  mc('Jika perlu melapor kecemasan dengan suara, bahasa apa paling selesa? / If you had to report an emergency by voice, which language is most comfortable?', [
    'Loghat Kelantan (Kecek Kelate)', 'Loghat Terengganu (Cakak Ganu)', 'Loghat Pahang',
    'Bahasa Melayu standard / Standard Malay', 'English', 'Lebih suka tulis / taip / Prefer typing',
  ]);

  // ---------- S3: Flood screening ----------
  const s3 = section('Bahagian 2: Pengalaman Banjir / Flood Experience');
  const q6 = mc('Adakah anda pernah terjejas secara langsung akibat banjir? Pilih yang PALING tepat. / Have you ever been directly affected by a flood? Choose the MOST accurate.', ['x']);

  // ---------- S4: Experience & challenges (affected only) ----------
  const s4 = section('Pengalaman & Cabaran Banjir / Flood Experience & Challenges');
  mc('Bila kali terakhir anda terjejas? / When were you last affected?', [
    'Dalam 12 bulan lepas / Within the last 12 months', '1-3 tahun lepas / 1-3 years ago', 'Lebih 3 tahun lepas / More than 3 years ago',
  ]);
  mc('Berapa awal anda menerima amaran sebelum air mula naik di kawasan anda? / How early did you get a warning before water started rising in your area?', [
    'Tiada amaran langsung / No warning at all', 'Kurang 1 jam / Under 1 hour', '1-6 jam / hours',
    '6-24 jam / hours', 'Lebih 24 jam / More than 24 hours', 'Tidak pasti / Not sure',
  ]);
  cb('Dari mana anda biasanya mendapat maklumat banjir? / Where do you usually get flood information?', [
    'WhatsApp / Telegram', 'Facebook / TikTok', 'Radio / TV',
    'Portal / aplikasi rasmi (Public InfoBanjir, MyJPS) / Official portal or app',
    'Ketua kampung / penghulu / JKKK / Village head',
    'Jiran / keluarga / rakan / Neighbours, family, friends',
    'APM / Bomba / Polis / Civil defence, fire, police',
    'Melihat sendiri paras air / I check the water level myself',
  ], { other: true });
  mc('Apakah tindakan PERTAMA anda apabila tahu kawasan anda berisiko banjir? / What is the FIRST thing you do when you know your area may flood?', [
    'Semak cuaca & paras sungai / Check weather and river level',
    'Cari maklumat pihak berkuasa / Look for official info',
    'Hubungi keluarga / jiran / Contact family or neighbours',
    'Sedia barang keperluan & dokumen / Pack essentials and documents',
    'Alih kenderaan / barang / Move vehicles or belongings',
    'Tunggu arahan pihak berkuasa / Wait for official instructions',
    'Tiada tindakan / Do nothing',
  ], { other: true });
  mc('Pernahkah anda tidak pasti apa yang perlu dilakukan ketika risiko banjir? / Have you ever been unsure what to do when facing a flood risk?', [
    'Ya, selalu / Yes, often', 'Ya, beberapa kali / Yes, a few times', 'Pernah sekali / Once', 'Tidak pernah / Never',
  ]);
  cb('Apakah cabaran yang pernah anda hadapi? (pilih semua yang berkaitan; jika "Tiada masalah", pilih itu sahaja) / What challenges have you faced? (select all; if "No problems", select only that)', [
    'Tiada amaran awal / No early warning',
    'Maklumat lambat / tidak terkini / Information was late or outdated',
    'Maklumat tidak tepat untuk kawasan saya / Not accurate for my area',
    'Tidak pasti maklumat sahih / Unsure if information was genuine',
    'Maklumat bercanggah / terlalu banyak sumber / Conflicting info or too many sources',
    'Tidak tahu laluan selamat / jalan ditutup / Didn\'t know safe routes or closed roads',
    'Tidak tahu lokasi PPS / Didn\'t know where the relief centre was',
    'Talian internet / telefon terputus / Internet or phone signal lost',
    'Tiada masalah / No problems',
  ], { other: true });
  mc('Anggaran kerugian (rumah, kenderaan, barang, pendapatan) pada banjir terakhir / Estimated loss in your last flood (home, vehicle, belongings, income)', [
    'Tiada / None', 'Bawah RM1,000', 'RM1,000-5,000', 'RM5,000-20,000', 'Lebih RM20,000', 'Tidak pasti / Not sure',
  ], { req: false });

  // ---------- S5: Needs (everyone) ----------
  const s5 = section('Bahagian 3: Keperluan / Needs');
  cb('Pilih MAKSIMUM 3 maklumat yang paling anda perlukan sebelum atau semasa banjir / Choose UP TO 3 pieces of information you need most before or during a flood', [
    'Paras air sungai berhampiran rumah saya / River level near my home',
    'Ramalan hujan & cuaca / Rain and weather forecast',
    'Kawasan yang akan dinaiki air / Areas about to flood',
    'Jalan ditutup / laluan selamat / Closed roads, safe routes',
    'Lokasi PPS terdekat & kapasiti / Nearest relief centre and space',
    'Arahan pemindahan / Evacuation orders',
    'Bantuan kecemasan & nombor hubungan / Emergency help and contacts',
    'Status keluarga / jiran / Status of family and neighbours',
  ], { atMost: 3 });
  mc('Adakah anda tahu lokasi PPS terdekat dengan rumah anda sekarang? / Do you know where your nearest relief centre (PPS) is right now?', [
    'Ya, pasti / Yes, for sure', 'Rasanya tahu / I think so', 'Tidak tahu / No',
  ]);

  // ---------- S6: About NADI ----------
  section('Bahagian 4: Tentang NADI / About NADI',
    'NADI ialah aplikasi web percuma yang:\n' +
    '1. Memberi amaran paras sungai KAWASAN ANDA melalui sensor solar murah (~RM120) yang dipasang di sungai & longkang kampung.\n' +
    '2. Menunjukkan PPS TERDEKAT dan arah ke sana (Waze / Google Maps), boleh digunakan walaupun internet lemah.\n' +
    '3. Membolehkan anda MELAPOR masalah (longkang tersumbat, jalan rosak) dengan gambar, suara (termasuk loghat) dan lokasi.\n\n' +
    'NADI is a free web app that (1) warns you about river levels in YOUR AREA using low-cost solar sensors (~RM120) on village rivers and drains, ' +
    '(2) shows the NEAREST relief centre with directions, even on weak internet, and (3) lets you REPORT problems (blocked drains, damaged roads) with photos, voice (including dialect) and location.\n\n' +
    '(Projek pelajar UKM, tiada kaitan dengan Pusat NADI MCMC / UKM student project, not affiliated with MCMC\'s NADI centres.)');
  form.addScaleItem()
    .setTitle('Seberapa berguna NADI untuk anda atau keluarga anda? / How useful would NADI be for you or your family?')
    .setBounds(1, 5).setLabels('Tidak berguna / Not useful', 'Sangat berguna / Very useful').setRequired(true);
  mc('Jika NADI tersedia hari ini, adakah anda akan menggunakannya? / If NADI were available today, would you use it?', [
    'Ya, pasti / Definitely', 'Mungkin / Maybe', 'Mungkin tidak / Probably not', 'Tidak / No',
  ]);
  cb('Pilih 2 ciri yang PALING penting untuk anda / Choose the 2 MOST important features for you', [
    'Amaran paras sungai kawasan saya / River level alerts for my area',
    'Amaran terus ke WhatsApp / Telegram (tanpa pasang app) / Alerts straight to WhatsApp or Telegram (no app install)',
    'PPS terdekat + navigasi / Nearest relief centre + directions',
    'Berfungsi tanpa internet / Works offline',
    'Lapor masalah dengan suara / loghat / Report by voice or dialect',
    'Lapor longkang / jalan rosak / Report blocked drains or damaged roads',
    'Cari kerja / jual-beli hasil tempatan / Local jobs and local produce marketplace',
  ], { exactly: 2 });
  cb('Apa yang mungkin membuatkan anda TIDAK menggunakan NADI? / What might stop you from using NADI?', [
    'Tidak percaya ketepatan amaran / Don\'t trust the accuracy',
    'Tidak mahu pasang satu lagi aplikasi / Don\'t want another app',
    'Guna banyak data internet / Uses too much data',
    'Risau privasi lokasi / Location privacy concerns',
    'Susah digunakan / Hard to use',
    'Sudah cukup dengan WhatsApp / kumpulan kampung / WhatsApp or village groups are enough',
    'Tiada / Nothing',
  ], { req: false, other: true });
  mc('Jika sensor sungai (~RM120) boleh dipasang di kawasan anda, adakah komuniti setempat (JKKK, surau, persatuan penduduk) mungkin sanggup berkongsi kos? / If a river sensor (~RM120) could be installed in your area, might your local community share the cost?', [
    'Ya / Yes', 'Mungkin / Maybe', 'Tidak / No', 'Tidak pasti / Not sure',
  ]);
  form.addParagraphTextItem().setTitle('Pengalaman atau cadangan lain? / Any other experience or suggestions?').setRequired(false);

  // ---------- S7: Contact & finish ----------
  section('Bahagian 5: Hubungi & Penutup / Contact & Finish');
  cb('Adakah anda atau keluarga terdekat… (pilih semua yang berkaitan) / Are you or your close family… (select all that apply)', [
    'Petani / nelayan / penternak / Farmer, fisher or livestock keeper',
    'Peniaga kecil / Small business owner',
    'Tinggal kurang 1 km dari sungai / Living within 1 km of a river',
    'Ketua kampung / ahli JKKK / Village head or committee member',
    'Sukarelawan / NGO / Volunteer or NGO member',
    'Kakitangan PBT / JPS / JKR / APM / NADMA / Council or agency staff',
    'Tiada / None',
  ], { req: false });
  mc('Sudi ditemu bual selama 15 minit (telefon / WhatsApp call)? / Willing to do a 15-minute interview (phone or WhatsApp call)?', ['Ya / Yes', 'Tidak / No']);
  mc('Mahu sertai cabutan bertuah? / Join the lucky draw?', ['Ya / Yes', 'Tidak / No']);
  text('Nama & nombor WhatsApp (hanya jika jawab Ya untuk temu bual atau cabutan bertuah) / Name & WhatsApp number (only if Yes to the interview or lucky draw)');
  mc('Dari mana anda dapat borang ini? / Where did you find this form?', [
    'Kumpulan WhatsApp kelas / fakulti / Class or faculty WhatsApp group',
    'Kumpulan kolej kediaman / Residential college group',
    'Kumpulan keluarga / kampung / Family or village group',
    'Pensyarah / di dalam kelas (QR) / Lecturer or in-class QR',
    'Poster (QR)',
    'Instagram / TikTok',
    'Facebook',
    'Kawan hantar terus / A friend sent it to me',
  ], { other: true });

  // ---------- branching (set after all sections exist) ----------
  // Q4: Kelantan → S2K (then S2), Terengganu/Pahang/Johor → S2, everyone else → S3.
  q4.setChoices(STATES.map(s => q4.createChoice(s, s === 'Kelantan' ? s2k : EAST.includes(s) ? s2 : s3)));
  // Q6: any "Yes" → S4, "Never" → S5.
  q6.setChoices([
    'Ya, saya pernah dipindahkan ke PPS / Yes, I was evacuated to a relief centre',
    'Ya, rumah saya dinaiki air / Yes, my house was flooded',
    'Ya, kawasan tempat tinggal saya dinaiki air / Yes, my neighbourhood was flooded',
    'Ya, tetapi hanya perjalanan / aktiviti harian terjejas / Yes, but only travel or daily activities',
  ].map(v => q6.createChoice(v, s4)).concat(q6.createChoice('Tidak pernah / Never', s5)));

  Logger.log('Done: %s items. Open %s and test the 3 paths.', form.getItems().length, LINK);
}
