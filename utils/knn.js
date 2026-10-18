/**
 * Modul Klasifikasi K-Nearest Neighbors (KNN)
 * Untuk Mendeteksi "Tingkat Kerawanan Siswa" (Fitur Guru BK)
 * SMKN Pringsurat
 *
 * Fitur yang digunakan:
 * 1. Poin Pelanggaran (points)
 * 2. Total Alpa / Tidak Masuk Tanpa Keterangan (alpa)
 * 3. Total Keterlambatan (late)
 */

// 1. DATASET LATIH ACUAN (GROUND TRUTH) - 20 Sampel
// Format: { points, alpa, late, label }
const TRAINING_DATA = [
  // --- KELAS AMAN (Tertib & Disiplin) ---
  { points: 0, alpa: 0, late: 0, label: 'Aman' },
  { points: 5, alpa: 0, late: 1, label: 'Aman' },
  { points: 5, alpa: 1, late: 0, label: 'Aman' },
  { points: 10, alpa: 0, late: 1, label: 'Aman' },
  { points: 10, alpa: 1, late: 0, label: 'Aman' },
  { points: 15, alpa: 0, late: 2, label: 'Aman' },
  { points: 15, alpa: 1, late: 1, label: 'Aman' },

  // --- KELAS WASPADA (Mulai Bermasalah / Butuh Pemantauan) ---
  { points: 20, alpa: 2, late: 2, label: 'Waspada' },
  { points: 25, alpa: 1, late: 3, label: 'Waspada' },
  { points: 30, alpa: 3, late: 1, label: 'Waspada' },
  { points: 35, alpa: 2, late: 3, label: 'Waspada' },
  { points: 40, alpa: 3, late: 2, label: 'Waspada' },
  { points: 45, alpa: 2, late: 4, label: 'Waspada' },
  { points: 20, alpa: 4, late: 2, label: 'Waspada' },

  // --- KELAS RAWAN (Tindakan Pelanggaran/Alpa Berat / Butuh Intervensi BK Segera) ---
  { points: 50, alpa: 4, late: 4, label: 'Rawan' },
  { points: 60, alpa: 5, late: 3, label: 'Rawan' },
  { points: 70, alpa: 6, late: 5, label: 'Rawan' },
  { points: 75, alpa: 5, late: 6, label: 'Rawan' },
  { points: 85, alpa: 7, late: 5, label: 'Rawan' },
  { points: 100, alpa: 8, late: 7, label: 'Rawan' }
];

// Batas minimum & maksimum untuk Min-Max Normalization (berdasarkan observasi dataset latih & batas sekolah)
const FEATURE_BOUNDS = {
  points: { min: 0, max: 100 },
  alpa: { min: 0, max: 10 },
  late: { min: 0, max: 10 }
};

/**
 * Normalisasi nilai menggunakan Min-Max Normalization [0, 1]
 * Nilai di-clamp antara 0 dan 1 agar skala semua fitur setara.
 */
function minMaxNormalize(value, min, max) {
  if (max <= min) return 0;
  const normalized = (value - min) / (max - min);
  return Math.max(0, Math.min(1, normalized));
}

/**
 * Normalisasi satu set fitur { points, alpa, late }
 */
function normalizeFeatures({ points, alpa, late }) {
  return [
    minMaxNormalize(points || 0, FEATURE_BOUNDS.points.min, FEATURE_BOUNDS.points.max),
    minMaxNormalize(alpa || 0, FEATURE_BOUNDS.alpa.min, FEATURE_BOUNDS.alpa.max),
    minMaxNormalize(late || 0, FEATURE_BOUNDS.late.min, FEATURE_BOUNDS.late.max)
  ];
}

/**
 * Menghitung Euclidean Distance antara dua vektor fitur 3-dimensi
 */
function calculateEuclideanDistance(vectorA, vectorB) {
  const sumSquaredDiff = vectorA.reduce((sum, val, idx) => {
    return sum + Math.pow(val - vectorB[idx], 2);
  }, 0);
  return Math.sqrt(sumSquaredDiff);
}

/**
 * Rekomendasi tindakan tindak lanjut Guru BK berdasarkan status
 */
function getRecommendation(status) {
  switch (status) {
    case 'Aman':
      return 'Kedisiplinan siswa terpantau baik. Pertahankan dan lakukan monitoring berkala.';
    case 'Waspada':
      return 'Perlu perhatian dan pembinaan preventif oleh Guru BK / Wali Kelas agar pelanggaran dan absensi tidak meningkat.';
    case 'Rawan':
      return 'Siswa masuk kategori berisiko tinggi. Diperlukan konseling individual segera dan pemanggilan orang tua/wali murid.';
    default:
      return 'Lakukan observasi perkembangan perilaku siswa.';
  }
}

/**
 * Mengklasifikasikan satu siswa menggunakan algoritma KNN
 *
 * @param {Object} studentFeatures - { points: Number, alpa: Number, late: Number }
 * @param {Number} k - Jumlah tetangga terdekat (default: 5, disarankan angka ganjil 3 atau 5)
 * @returns {Object} Hasil klasifikasi lengkap
 */
function classifyStudent(studentFeatures, k = 5) {
  // 1. Normalisasi data siswa target
  const normalizedTarget = normalizeFeatures(studentFeatures);

  // 2. Hitung jarak Euclidean ke seluruh sampel dataset latih
  const neighbors = TRAINING_DATA.map((sample) => {
    const normalizedSample = normalizeFeatures(sample);
    const distance = calculateEuclideanDistance(normalizedTarget, normalizedSample);
    return {
      sample,
      distance,
      label: sample.label
    };
  });

  // 3. Urutkan tetangga berdasarkan jarak terkecil (terdekat)
  neighbors.sort((a, b) => a.distance - b.distance);

  // 4. Ambil K tetangga terdekat
  const kNearest = neighbors.slice(0, k);

  // 5. Voting mayoritas
  const votes = { Aman: 0, Waspada: 0, Rawan: 0 };
  const distanceSum = { Aman: 0, Waspada: 0, Rawan: 0 };

  kNearest.forEach((item) => {
    votes[item.label] = (votes[item.label] || 0) + 1;
    distanceSum[item.label] = (distanceSum[item.label] || 0) + item.distance;
  });

  // Cari label dengan suara terbanyak
  let predictedLabel = 'Aman';
  let maxVotes = -1;
  let minAvgDist = Infinity;

  for (const [label, count] of Object.entries(votes)) {
    const avgDist = count > 0 ? distanceSum[label] / count : Infinity;
    if (count > maxVotes || (count === maxVotes && avgDist < minAvgDist)) {
      maxVotes = count;
      predictedLabel = label;
      minAvgDist = avgDist;
    }
  }

  const confidenceScore = Math.round((maxVotes / k) * 100);

  return {
    label: predictedLabel,
    confidence: `${confidenceScore}%`,
    k_used: k,
    votes,
    recommendation: getRecommendation(predictedLabel),
    features: {
      points: studentFeatures.points || 0,
      alpa: studentFeatures.alpa || 0,
      late: studentFeatures.late || 0
    },
    normalized_features: {
      points: Number(normalizedTarget[0].toFixed(3)),
      alpa: Number(normalizedTarget[1].toFixed(3)),
      late: Number(normalizedTarget[2].toFixed(3))
    },
    nearest_neighbors: kNearest.map((n) => ({
      label: n.label,
      distance: Number(n.distance.toFixed(4)),
      sample: n.sample
    }))
  };
}

module.exports = {
  TRAINING_DATA,
  FEATURE_BOUNDS,
  normalizeFeatures,
  calculateEuclideanDistance,
  classifyStudent,
  getRecommendation
};
