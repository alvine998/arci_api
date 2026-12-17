// Keep existing choice values stable so saved responses and older clients still work.
function choice(prompt, ...choices) {
  return {
    type: 'choice',
    prompt,
    options: choices.map(([value]) => value),
    optionLabels: choices.map(([, label]) => label),
  };
}

export const seedSurveys = [
  {
    id: 'coffee-ritual',
    title: 'Kebiasaan minum kopi',
    description:
      'Ceritakan kebiasaan minum kopi Anda, dari cangkir pertama hingga pesanan favorit di kedai kopi.',
    category: 'Food & Drink',
    publisher: 'Riset Arci',
    points: 120,
    questions: [
      choice(
        'Seberapa sering Anda minum kopi?',
        ['Every day', 'Setiap hari'],
        ['A few times a week', 'Beberapa kali seminggu'],
        ['Occasionally', 'Sesekali'],
        ['Never', 'Tidak pernah'],
      ),
      choice(
        'Di mana Anda biasanya mendapatkan kopi?',
        ['At home', 'Di rumah'],
        ['At a café', 'Di kedai kopi'],
        ['At work', 'Di tempat kerja'],
        ['I don’t drink coffee', 'Saya tidak minum kopi'],
      ),
      choice(
        'Apa yang Anda cari saat memilih kedai kopi?',
        ['Great coffee', 'Kopi yang enak'],
        ['Good prices', 'Harga terjangkau'],
        ['A place to work', 'Tempat untuk bekerja'],
        ['A place to meet friends', 'Tempat untuk bertemu teman'],
      ),
      {
        prompt:
          'Apa yang bisa membuat rutinitas minum kopi Anda lebih menyenangkan?',
        type: 'text',
        options: [],
      },
    ],
    fields: [],
    active: true,
    createdAt: '2025-01-04T00:00:00.000Z',
  },
  {
    id: 'scroll',
    title: 'Kebiasaan menggunakan ponsel',
    description:
      'Bantu kami memahami cara orang menggunakan ponsel dan membangun rutinitas digital yang sehat.',
    category: 'Technology',
    publisher: 'Riset Arci',
    points: 180,
    questions: [
      choice(
        'Berapa lama Anda menggunakan ponsel setiap hari?',
        ['Under 1 hour', 'Kurang dari 1 jam'],
        ['1–3 hours', '1–3 jam'],
        ['3–5 hours', '3–5 jam'],
        ['More than 5 hours', 'Lebih dari 5 jam'],
      ),
      choice(
        'Untuk apa Anda paling sering menggunakan ponsel?',
        ['Messaging', 'Berkirim pesan'],
        ['Entertainment', 'Hiburan'],
        ['Work or study', 'Bekerja atau belajar'],
        ['Reading or browsing', 'Membaca atau menjelajahi internet'],
      ),
      choice(
        'Apakah Anda membatasi waktu penggunaan ponsel?',
        ['Yes', 'Ya'],
        ['Sometimes', 'Kadang-kadang'],
        ['No', 'Tidak'],
      ),
      {
        prompt:
          'Kebiasaan apa yang paling ingin Anda ubah dalam penggunaan ponsel?',
        type: 'text',
        options: [],
      },
      {
        prompt:
          'Fitur apa yang dapat membantu Anda menggunakan ponsel dengan lebih bijak?',
        type: 'text',
        options: [],
      },
    ],
    fields: [],
    active: true,
    createdAt: '2025-01-03T00:00:00.000Z',
  },
  {
    id: 'weekend',
    title: 'Akhir pekan ideal Anda',
    description:
      'Jajak pendapat singkat tentang cara Anda menikmati waktu luang.',
    category: 'Lifestyle',
    publisher: 'Riset Arci',
    points: 60,
    questions: [
      choice(
        'Seperti apa akhir pekan ideal Anda?',
        ['Time outdoors', 'Beraktivitas di luar ruangan'],
        ['A quiet day at home', 'Bersantai di rumah'],
        ['Seeing friends or family', 'Bertemu teman atau keluarga'],
        ['Exploring somewhere new', 'Menjelajahi tempat baru'],
      ),
    ],
    fields: [],
    active: true,
    createdAt: '2025-01-02T00:00:00.000Z',
  },
  {
    id: 'shop-local',
    title: 'Apa alasan Anda berbelanja di toko lokal?',
    description:
      'Bagikan pertimbangan utama Anda saat memilih tempat belanja di sekitar rumah.',
    category: 'Shopping',
    publisher: 'Riset Arci',
    points: 150,
    questions: [
      choice(
        'Seberapa sering Anda berbelanja di toko lokal?',
        ['Weekly', 'Setiap minggu'],
        ['Monthly', 'Setiap bulan'],
        ['Occasionally', 'Sesekali'],
        ['Rarely', 'Jarang'],
      ),
      choice(
        'Apa yang paling penting saat Anda berbelanja di toko lokal?',
        ['Price', 'Harga'],
        ['Product quality', 'Kualitas produk'],
        ['Convenience', 'Kemudahan berbelanja'],
        ['Supporting the community', 'Mendukung warga setempat'],
      ),
      {
        prompt:
          'Apa yang bisa membantu Anda menemukan lebih banyak toko lokal?',
        type: 'text',
        options: [],
      },
    ],
    fields: ['city'],
    active: true,
    createdAt: '2025-01-01T00:00:00.000Z',
  },
];
