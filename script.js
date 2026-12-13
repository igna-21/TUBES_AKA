"use strict";


// Nama file dataset CSV bawaan di folder yang sama dengan index.html
const NAMA_FILE_DATASET = "dataset.csv";

// Batas atas global untuk ukuran input (n) agar browser tetap responsif
const MAKS_UKURAN_INPUT = 20000;

// Batas ukuran input untuk algoritma rekursif pada skenario kasus terburuk
// (terurut, hampir terurut, terbalik) guna mencegah stack overflow di JS
const BATAS_REKURSI_KASUS_TERBURUK = 5000;

// Jumlah pengulangan pengukuran waktu per ukuran (nilai yang dilaporkan = median)
const REPETISI = 7;

// Persentase elemen yang ditukar posisinya secara acak pada skenario "Hampir terurut"
const PERSEN_ACAK_HAMPIR_TERURUT = 5;

// Nilai benih (seed) tetap untuk generator acak mulberry32 agar hasil dapat direproduksi
const SEED_ACAK = 2026;

// Pilihan ukuran maksimum dan kelipatan pengali deret yang tersedia
const PILIHAN_UKURAN_MAKS = [10, 100, 1000, 3000];
const PILIHAN_KELIPATAN = [2, 5, 10];

// Ukuran maksimum dan kelipatan bawaan saat halaman pertama kali dibuka
const UKURAN_MAKS_DEFAULT = 1000;
const KELIPATAN_DEFAULT = 2;

// Durasi minimum target (ms) untuk pengukuran batch pada ukuran kecil
const TARGET_WAKTU_BATCH_MS = 1;

// Batas maksimum pengulangan batch dalam satu pengukuran
const MAKS_BATCH = 1000;

// Jumlah nilai panjang paling sering muncul untuk skenario "Banyak nilai kembar"
const JUMLAH_PANJANG_KEMBAR = 20;

// Alamat CDN Chart.js (versi dipin) sebagai cadangan jika chart.umd.min.js lokal tidak ada
const URL_CDN_CHART_JS = "https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js";

const DAFTAR_SKENARIO = [
  { id: "acak", nama: "Acak (Kasus Rata-rata)", berisikoOverflow: false },
  { id: "terurut", nama: "Sudah Terurut Naik (Kasus Terburuk)", berisikoOverflow: true },
  { id: "hampir_terurut", nama: "Hampir Terurut (~5% Acak)", berisikoOverflow: true },
  { id: "terbalik", nama: "Terurut Terbalik (Kasus Terburuk)", berisikoOverflow: true },
  { id: "banyak_kembar", nama: "Banyak Nilai Kembar (20 Panjang Terpopuler)", berisikoOverflow: false }
];

const statusAplikasi = {
  dataset: [],
  namaFile: "-",
  ukuranMaksAktif: UKURAN_MAKS_DEFAULT,
  kelipatanAktif: KELIPATAN_DEFAULT,
  sedangBerjalan: false,
  dibatalkan: false,
  antreanPengujian: false,
  tema: "gelap",
  tampilkanKurvaAcuan: true,
  daftarGrafik: [],
  hasilTerakhir: []
};


/**
 * Membuat fungsi generator bilangan acak semu deterministik [0, 1).
 * @param {number} benih - Nilai awal generator acak.
 * @returns {function(): number}
 */
function buatGeneratorAcak(benih) {
  let keadaan = benih >>> 0;
  return function acakBerikutnya() {
    keadaan = (keadaan + 0x6d2b79f5) | 0;
    let nilai = Math.imul(keadaan ^ (keadaan >>> 15), 1 | keadaan);
    nilai = (nilai + Math.imul(nilai ^ (nilai >>> 7), 61 | nilai)) ^ nilai;
    return ((nilai ^ (nilai >>> 14)) >>> 0) / 4294967296;
  };
}


/**
 * Mendeteksi karakter pemisah kolom CSV secara otomatis (koma, tab, atau titik koma).
 * @param {string} teksCsv
 * @returns {string}
 */
function deteksiPemisahCsv(teksCsv) {
  const kandidat = [",", "\t", ";"];
  const barisSampel = [];
  let barisSaatIni = "";
  let dalamKutip = false;

  for (let i = 0; i < teksCsv.length && barisSampel.length < 15; i++) {
    const karakter = teksCsv[i];
    if (karakter === '"') {
      dalamKutip = !dalamKutip;
      barisSaatIni += karakter;
    } else if ((karakter === "\n" || karakter === "\r") && !dalamKutip) {
      if (barisSaatIni.trim().length > 0) {
        barisSampel.push(barisSaatIni);
      }
      barisSaatIni = "";
    } else {
      barisSaatIni += karakter;
    }
  }
  if (barisSaatIni.trim().length > 0 && barisSampel.length < 15) {
    barisSampel.push(barisSaatIni);
  }

  let pemisahTerbaik = ",";
  let skorTerbaik = 0;

  for (const pemisah of kandidat) {
    const jumlahKolomPerBaris = [];
    for (const baris of barisSampel) {
      let jumlahPemisah = 0;
      let kutipAktif = false;
      for (let i = 0; i < baris.length; i++) {
        const huruf = baris[i];
        if (huruf === '"') {
          kutipAktif = !kutipAktif;
        } else if (huruf === pemisah && !kutipAktif) {
          jumlahPemisah++;
        }
      }
      jumlahKolomPerBaris.push(jumlahPemisah + 1);
    }

    const kolomPertama = jumlahKolomPerBaris[0] || 1;
    if (kolomPertama <= 1) continue;

    // Hitung seberapa konsisten jumlah kolomnya antar baris sampel
    let jumlahKonsisten = 0;
    for (const jml of jumlahKolomPerBaris) {
      if (jml === kolomPertama) jumlahKonsisten++;
    }
    const skor = jumlahKonsisten * 100 + kolomPertama;
    if (skor > skorTerbaik) {
      skorTerbaik = skor;
      pemisahTerbaik = pemisah;
    }
  }

  return pemisahTerbaik;
}

/**
 * Memecah teks CSV menjadi matriks baris dan kolom dengan menangani kutip ganda dan baris kosong.
 * @param {string} teksCsv
 * @param {string} pemisah
 * @returns {string[][]}
 */
function uraiBarisCsv(teksCsv, pemisah) {
  const hasilBaris = [];
  let barisAktif = [];
  let kolomAktif = "";
  let dalamKutip = false;

  // Hilangkan BOM UTF-8 bila ada
  const teksBersih = teksCsv.charCodeAt(0) === 0xfeff ? teksCsv.slice(1) : teksCsv;

  for (let i = 0; i < teksBersih.length; i++) {
    const karakter = teksBersih[i];

    if (dalamKutip) {
      if (karakter === '"') {
        if (i + 1 < teksBersih.length && teksBersih[i + 1] === '"') {
          kolomAktif += '"';
          i++;
        } else {
          dalamKutip = false;
        }
      } else {
        kolomAktif += karakter;
      }
    } else {
      if (karakter === '"') {
        dalamKutip = true;
      } else if (karakter === pemisah) {
        barisAktif.push(kolomAktif);
        kolomAktif = "";
      } else if (karakter === "\r" || karakter === "\n") {
        if (karakter === "\r" && i + 1 < teksBersih.length && teksBersih[i + 1] === "\n") {
          i++;
        }
        barisAktif.push(kolomAktif);
        kolomAktif = "";
        const barisKosong = barisAktif.every((isi) => isi.trim() === "");
        if (!barisKosong) {
          hasilBaris.push(barisAktif);
        }
        barisAktif = [];
      } else {
        kolomAktif += karakter;
      }
    }
  }

  if (kolomAktif.length > 0 || barisAktif.length > 0) {
    barisAktif.push(kolomAktif);
    const barisKosong = barisAktif.every((isi) => isi.trim() === "");
    if (!barisKosong) {
      hasilBaris.push(barisAktif);
    }
  }

  return hasilBaris;
}

/**
 * Memeriksa apakah string merupakan sekuens DNA valid setelah spasi dihapus.
 * @param {string} nilai
 * @returns {boolean}
 */
function apakahSekuensDnaValid(nilai) {
  const bersih = nilai.replace(/\s+/g, "");
  return bersih.length > 0 && /^[ACGTNacgtn]+$/.test(bersih);
}

/**
 * Mengurai teks CSV menjadi daftar objek ringan { id, panjang, seq } dan statistiknya.
 * @param {string} teksCsv
 * @returns {{ data: Array<{id: number, panjang: number, seq: string}>, statistik: object }}
 */
function parseDatasetCsv(teksCsv) {
  const pemisah = deteksiPemisahCsv(teksCsv);
  const semuaBaris = uraiBarisCsv(teksCsv, pemisah);

  if (semuaBaris.length === 0) {
    throw new Error("File CSV kosong atau tidak memiliki baris data yang dapat dibaca.");
  }

  const barisPertama = semuaBaris[0];
  let adaHeader = false;
  let indeksKolomSekuens = -1;


  for (let col = 0; col < barisPertama.length; col++) {
    const namaKolom = barisPertama[col].trim().toLowerCase();
    if (namaKolom === "sequence" || namaKolom === "seq" || namaKolom === "dna") {
      adaHeader = true;
      indeksKolomSekuens = col;
      break;
    }
  }
  if (indeksKolomSekuens === -1) {
    for (let col = 0; col < barisPertama.length; col++) {
      const namaKolom = barisPertama[col].trim().toLowerCase();
      if (namaKolom.includes("sequence") || namaKolom.includes("seq") || namaKolom.includes("dna")) {
        adaHeader = true;
        indeksKolomSekuens = col;
        break;
      }
    }
  }


  if (indeksKolomSekuens === -1) {
    const jumlahKolomMaks = semuaBaris.reduce((maks, baris) => Math.max(maks, baris.length), 0);
    const batasSampel = Math.min(semuaBaris.length, 200);
    let kecocokanTerbaik = 0;

    for (let col = 0; col < jumlahKolomMaks; col++) {
      let cocokDariBarisSatu = 0;
      for (let r = 1; r < batasSampel; r++) {
        const nilai = (semuaBaris[r][col] || "").trim();
        if (apakahSekuensDnaValid(nilai)) {
          cocokDariBarisSatu++;
        }
      }
      const barisNolValid = apakahSekuensDnaValid((barisPertama[col] || "").trim());
      const totalCocok = cocokDariBarisSatu + (barisNolValid ? 1 : 0);

      if (totalCocok > kecocokanTerbaik) {
        kecocokanTerbaik = totalCocok;
        indeksKolomSekuens = col;
      }
    }

    if (indeksKolomSekuens !== -1) {
      // Baris pertama dianggap header jika nilainya bukan sekuens DNA valid sementara baris setelahnya valid
      const nilaiBarisNol = (barisPertama[indeksKolomSekuens] || "").trim();
      adaHeader = !apakahSekuensDnaValid(nilaiBarisNol) && semuaBaris.length > 1;
    }
  }

  if (indeksKolomSekuens === -1) {
    throw new Error("Tidak ditemukan kolom yang berisi sekuens DNA valid (karakter A, C, G, T, N).");
  }

  const indeksMulai = adaHeader ? 1 : 0;
  const daftarData = [];
  let panjangMin = Infinity;
  let panjangMaks = 0;
  let totalPanjang = 0;

  for (let r = indeksMulai; r < semuaBaris.length; r++) {
    const nilaiMentah = semuaBaris[r][indeksKolomSekuens];
    if (typeof nilaiMentah !== "string") continue;

    // Bersihkan spasi dan ubah menjadi huruf kapital
    const sekuensBersih = nilaiMentah.replace(/\s+/g, "").toUpperCase();
    if (sekuensBersih.length === 0 || !/^[ACGTN]+$/.test(sekuensBersih)) {
      continue;
    }

    const panjang = sekuensBersih.length;
    daftarData.push({
      id: daftarData.length + 1,
      panjang: panjang,
      seq: sekuensBersih
    });

    if (panjang < panjangMin) panjangMin = panjang;
    if (panjang > panjangMaks) panjangMaks = panjang;
    totalPanjang += panjang;
  }

  if (daftarData.length === 0) {
    throw new Error("Tidak ada baris dengan sekuens DNA valid yang berhasil dibaca.");
  }

  return {
    data: daftarData,
    statistik: {
      jumlah: daftarData.length,
      min: panjangMin,
      maks: panjangMaks,
      rataRata: totalPanjang / daftarData.length
    }
  };
}

/* ============================================================================
   ALGORITMA QUICK SORT (INTI PENILAIAN: PARTISI LOMUTO IDENTIK)
   ============================================================================ */

/**
 * Fungsi partisi skema Lomuto dengan pivot = elemen TERAKHIR pada rentang [rendah, tinggi].
 * Digunakan bersama oleh versi rekursif dan iteratif agar satu-satunya perbedaan
 * hanyalah mekanisme kontrol alur (call stack vs stack eksplisit).
 *
 * @param {Array<{id: number, panjang: number, seq: string}>} daftar - Array objek sekuens DNA.
 * @param {number} rendah - Indeks batas kiri rentang yang dipartisi.
 * @param {number} tinggi - Indeks batas kanan rentang (sekaligus posisi pivot).
 * @returns {number} Indeks posisi akhir pivot setelah partisi.
 */
function partisi(daftar, rendah, tinggi) {
  // Pemilihan pivot: ambil panjang elemen paling kanan (indeks tinggi)
  const panjangPivot = daftar[tinggi].panjang;

  // Inisialisasi penunjuk batas elemen yang lebih kecil atau sama dengan pivot
  let batasKecil = rendah - 1;

  // Partisi: pindahkan semua elemen dengan panjang <= panjangPivot ke sisi kiri
  for (let jelajah = rendah; jelajah < tinggi; jelajah++) {
    if (daftar[jelajah].panjang <= panjangPivot) {
      batasKecil++;
      const sementara = daftar[batasKecil];
      daftar[batasKecil] = daftar[jelajah];
      daftar[jelajah] = sementara;
    }
  }

  // Tempatkan pivot tepat setelah elemen terakhir yang lebih kecil atau sama dengan pivot
  const indeksPivot = batasKecil + 1;
  const sementaraPivot = daftar[indeksPivot];
  daftar[indeksPivot] = daftar[tinggi];
  daftar[tinggi] = sementaraPivot;

  return indeksPivot;
}

/**
 * Quick Sort versi REKURSIF murni untuk mengurutkan objek sekuens DNA ascending berdasarkan `panjang`.
 *
 * Kompleksitas Waktu:
 * - Kasus terbaik  : O(n log n) — pivot selalu membagi rentang secara seimbang.
 * - Kasus rata-rata: O(n log n) — pembagian rentang relatif seimbang secara ekspektasi.
 * - Kasus terburuk : O(n^2)     — terjadi saat data terurut/terbalik karena pivot elemen terakhir
 *                                 selalu menghasilkan sub-rentang (n - 1) dan 0 elemen.
 *
 * Kompleksitas Ruang:
 * - Kedalaman call stack: O(log n) pada kasus rata-rata/terbaik, O(n) pada kasus terburuk.
 *
 * @param {Array<{id: number, panjang: number, seq: string}>} daftar
 * @param {number} rendah
 * @param {number} tinggi
 */
function urutkanRekursif(daftar, rendah, tinggi) {
  // Kondisi berhenti: jika rentang memiliki 0 atau 1 elemen (rendah >= tinggi), hentikan rekursi
  if (rendah < tinggi) {
    // Partisi rentang dan dapatkan posisi akhir pivot
    const indeksPivot = partisi(daftar, rendah, tinggi);

    // Pembagian rentang: urutkan sub-rentang kiri lalu sub-rentang kanan secara rekursif murni
    urutkanRekursif(daftar, rendah, indeksPivot - 1);
    urutkanRekursif(daftar, indeksPivot + 1, tinggi);
  }
}

/**
 * Quick Sort versi ITERATIF dengan stack eksplisit untuk mengurutkan objek sekuens DNA ascending berdasarkan `panjang`.
 *
 * Kompleksitas Waktu:
 * - Kasus terbaik  : O(n log n) — partisi membagi rentang menjadi dua bagian seimbang.
 * - Kasus rata-rata: O(n log n) — ukuran rata-rata sub-rentang menyusut logaritmik.
 * - Kasus terburuk : O(n^2)     — pada data terurut/terbalik, pivot elemen terakhir selalu menyisakan
 *                                 sub-rentang berukuran (n - 1).
 *
 * Kompleksitas Ruang:
 * - Ukuran stack eksplisit: O(log n) pada kasus rata-rata, dan dapat tumbuh hingga O(n) pada kasus terburuk.
 *
 * @param {Array<{id: number, panjang: number, seq: string}>} daftar
 * @param {number} rendah
 * @param {number} tinggi
 */
function urutkanIteratif(daftar, rendah, tinggi) {
  // Kasus tepi: array kosong, 1 elemen, atau rentang tidak valid langsung selesai
  if (!daftar || daftar.length <= 1 || rendah >= tinggi) {
    return;
  }

  // Inisialisasi stack eksplisit berisi pasangan rentang [batasRendah, batasTinggi]
  const tumpukan = [];
  tumpukan.push([rendah, tinggi]);

  // Kondisi berhenti: ulangi selama stack eksplisit masih memiliki rentang untuk diproses
  while (tumpukan.length > 0) {
    // Ambil rentang teratas dari stack
    const rentang = tumpukan.pop();
    const batasRendah = rentang[0];
    const batasTinggi = rentang[1];

    // Partisi rentang menggunakan fungsi partisi Lomuto yang sama
    const indeksPivot = partisi(daftar, batasRendah, batasTinggi);

    // Pembagian rentang: dorong sub-rentang KANAN terlebih dahulu jika berukuran > 1 elemen
    if (indeksPivot + 1 < batasTinggi) {
      tumpukan.push([indeksPivot + 1, batasTinggi]);
    }

    // Dorong sub-rentang KIRI setelah kanan agar diproses lebih dulu (LIFO, identik dengan rekursif)
    if (batasRendah < indeksPivot - 1) {
      tumpukan.push([batasRendah, indeksPivot - 1]);
    }
  }
}


/**
 * Menguji kebenaran kedua algoritma pada berbagai kasus tepi dan array acak kecil,
 * lalu mencetak hasilnya ke console tanpa tampil di antarmuka.
 */
function ujiMandiri() {
  const buatDataUji = (daftarPanjang) =>
    daftarPanjang.map((p, idx) => ({ id: idx + 1, panjang: p, seq: "A" }));

  const kasusUji = [
    [],
    [42],
    [1, 2, 3, 4, 5, 6, 7],
    [9, 8, 7, 6, 5, 4, 3, 2, 1],
    [5, 5, 5, 5, 5, 5],
    [12, 3, 7, 3, 19, 1, 12, 8, 5, 2],
    [100, 10, 50, 10, 20, 90, 30, 30, 80, 40, 70, 60]
  ];

  let semuaLulus = true;

  for (const kasus of kasusUji) {
    const acuan = buatDataUji(kasus).sort((a, b) => a.panjang - b.panjang);
    const salinanIteratif = buatDataUji(kasus);
    const salinanRekursif = buatDataUji(kasus);

    urutkanIteratif(salinanIteratif, 0, salinanIteratif.length - 1);
    urutkanRekursif(salinanRekursif, 0, salinanRekursif.length - 1);

    for (let i = 0; i < acuan.length; i++) {
      if (
        salinanIteratif[i].panjang !== acuan[i].panjang ||
        salinanRekursif[i].panjang !== acuan[i].panjang
      ) {
        semuaLulus = false;
        break;
      }
    }
    if (!semuaLulus) break;
  }

  console.log(`Uji mandiri: ${semuaLulus ? "LULUS" : "GAGAL"}`);
}


/**
 * Mengambil sampel sebanyak `ukuran` elemen dari sumber data menggunakan PRNG ber-seed.
 * Jika ukuran > sumberData.length, lakukan sampling dengan pengembalian (bootstrap).
 * Hanya menyalin referensi objek tanpa menyalin string sekuens.
 *
 * @param {Array<object>} sumberData
 * @param {number} ukuran
 * @param {function(): number} acak
 * @returns {{ sampel: Array<object>, memakaiSamplingUlang: boolean }}
 */
function ambilSampelDataset(sumberData, ukuran, acak) {
  const hasil = new Array(ukuran);

  if (ukuran > sumberData.length) {
    // Sampling dengan pengembalian (bootstrap) agar hasil reproducible
    for (let i = 0; i < ukuran; i++) {
      const indeks = Math.floor(acak() * sumberData.length);
      hasil[i] = sumberData[indeks];
    }
    return { sampel: hasil, memakaiSamplingUlang: true };
  }

  // Sampling tanpa pengembalian menggunakan pengacakan parsial Fisher-Yates
  const salinanIndeks = sumberData.slice();
  for (let i = 0; i < ukuran; i++) {
    const indeksAcak = i + Math.floor(acak() * (salinanIndeks.length - i));
    const sementara = salinanIndeks[i];
    salinanIndeks[i] = salinanIndeks[indeksAcak];
    salinanIndeks[indeksAcak] = sementara;
    hasil[i] = salinanIndeks[i];
  }

  return { sampel: hasil, memakaiSamplingUlang: false };
}

/**
 * Menyaring dataset sehingga hanya menyisakan rekaman dengan 20 panjang paling sering muncul.
 * @param {Array<object>} dataset
 * @returns {Array<object>}
 */
function ambilSubkumpulanBanyakKembar(dataset) {
  const frekuensi = new Map();
  for (let i = 0; i < dataset.length; i++) {
    const p = dataset[i].panjang;
    frekuensi.set(p, (frekuensi.get(p) || 0) + 1);
  }

  const daftarPanjangTerurut = Array.from(frekuensi.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, JUMLAH_PANJANG_KEMBAR)
    .map((entri) => entri[0]);

  const himpunanPopuler = new Set(daftarPanjangTerurut);
  return dataset.filter((item) => himpunanPopuler.has(item.panjang));
}

/**
 * Menghasilkan array data skenario SEKALI per (skenario, ukuran) agar identik
 * untuk pengujian iteratif maupun rekursif.
 *
 * @param {string} idSkenario
 * @param {number} ukuran
 * @param {Array<object>} dataset
 * @param {Array<object>} kumpulanKembar
 * @returns {{ data: Array<object>, memakaiSamplingUlang: boolean }}
 */
function buatDataSkenario(idSkenario, ukuran, dataset, kumpulanKembar) {
  const indeksSkenario = DAFTAR_SKENARIO.findIndex((s) => s.id === idSkenario);
  const acak = buatGeneratorAcak(SEED_ACAK + (indeksSkenario + 1) * 1009 + ukuran);

  if (idSkenario === "banyak_kembar") {
    const sumber = kumpulanKembar.length > 0 ? kumpulanKembar : dataset;
    const { sampel, memakaiSamplingUlang } = ambilSampelDataset(sumber, ukuran, acak);
    return { data: sampel, memakaiSamplingUlang: memakaiSamplingUlang || ukuran > dataset.length };
  }

  const { sampel, memakaiSamplingUlang } = ambilSampelDataset(dataset, ukuran, acak);

  if (idSkenario === "acak") {
    return { data: sampel, memakaiSamplingUlang };
  }

  if (idSkenario === "terurut") {
    // Array.prototype.sort hanya dipakai saat persiapan skenario (di luar timer)
    sampel.sort((a, b) => a.panjang - b.panjang);
    return { data: sampel, memakaiSamplingUlang };
  }

  if (idSkenario === "hampir_terurut") {
    sampel.sort((a, b) => a.panjang - b.panjang);
    if (ukuran >= 2) {
      // Tukar sekitar PERSEN_ACAK_HAMPIR_TERURUT% elemen secara acak
      const jumlahTukar = Math.max(1, Math.round((ukuran * PERSEN_ACAK_HAMPIR_TERURUT) / 100 / 2));
      for (let t = 0; t < jumlahTukar; t++) {
        const indeksA = Math.floor(acak() * ukuran);
        const indeksB = Math.floor(acak() * ukuran);
        if (indeksA !== indeksB) {
          const sementara = sampel[indeksA];
          sampel[indeksA] = sampel[indeksB];
          sampel[indeksB] = sementara;
        }
      }
    }
    return { data: sampel, memakaiSamplingUlang };
  }

  if (idSkenario === "terbalik") {
    sampel.sort((a, b) => b.panjang - a.panjang);
    return { data: sampel, memakaiSamplingUlang };
  }

  return { data: sampel, memakaiSamplingUlang };
}


/**
 * Mengukur waktu eksekusi suatu fungsi Quick Sort pada data tertentu.
 * Melakukan 1 warm-up, kalibrasi batch jika durasi < ~1 ms, dan mengambil median dari REPETISI kali.
 * Penyalinan array dilakukan sebelum timer dimulai.
 *
 * @param {Function} fungsiUrut
 * @param {Array<object>} dataDasar
 * @returns {{ status: "sukses" | "overflow", waktuMs: number | null }}
 */
function ukurWaktu(fungsiUrut, dataDasar) {
  const panjang = dataDasar.length;

  // 1. Pemanasan (warm-up) 1 kali, tidak dihitung dalam hasil
  let durasiPemanasan = 0;
  try {
    const salinanPemanasan = dataDasar.slice();
    const mulaiPemanasan = performance.now();
    fungsiUrut(salinanPemanasan, 0, panjang - 1);
    durasiPemanasan = performance.now() - mulaiPemanasan;
  } catch (galat) {
    if (galat instanceof RangeError) {
      return { status: "overflow", waktuMs: null };
    }
    throw galat;
  }

  // 2. Tentukan jumlah batch agar total waktu per pengukuran >= TARGET_WAKTU_BATCH_MS
  let jumlahBatch = 1;
  if (durasiPemanasan < TARGET_WAKTU_BATCH_MS) {
    const batasAmanMemori = Math.max(1, Math.min(MAKS_BATCH, Math.floor(2000000 / Math.max(1, panjang))));
    let kandidat = Math.min(8, batasAmanMemori);

    while (kandidat <= batasAmanMemori) {
      const daftarSalinanUji = new Array(kandidat);
      for (let b = 0; b < kandidat; b++) {
        daftarSalinanUji[b] = dataDasar.slice();
      }
      const mulaiUji = performance.now();
      for (let b = 0; b < kandidat; b++) {
        fungsiUrut(daftarSalinanUji[b], 0, panjang - 1);
      }
      const durasiUji = performance.now() - mulaiUji;
      jumlahBatch = kandidat;

      if (durasiUji >= TARGET_WAKTU_BATCH_MS || kandidat >= batasAmanMemori) {
        break;
      }
      kandidat = Math.min(batasAmanMemori, kandidat * 4);
    }
  }

  // 3. Pengukuran sebanyak REPETISI kali dan ambil MEDIAN
  const daftarPengukuran = new Array(REPETISI);
  for (let rep = 0; rep < REPETISI; rep++) {
    // Siapkan seluruh salinan array sebelum timer dijalankan
    const daftarSalinan = new Array(jumlahBatch);
    for (let b = 0; b < jumlahBatch; b++) {
      daftarSalinan[b] = dataDasar.slice();
    }

    const mulai = performance.now();
    try {
      for (let b = 0; b < jumlahBatch; b++) {
        fungsiUrut(daftarSalinan[b], 0, panjang - 1);
      }
    } catch (galat) {
      if (galat instanceof RangeError) {
        return { status: "overflow", waktuMs: null };
      }
      throw galat;
    }
    const selesai = performance.now();

    daftarPengukuran[rep] = (selesai - mulai) / jumlahBatch;
  }

  daftarPengukuran.sort((a, b) => a - b);
  const median = daftarPengukuran[Math.floor(REPETISI / 2)];
  return { status: "sukses", waktuMs: median };
}

/**
 * Menyerahkan kendali ke event loop agar UI tidak membeku dan tombol Batalkan responsif.
 * @returns {Promise<void>}
 */
function jedaEventLoop() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}


/**
 * Menghitung deret ukuran input hingga `ukuranMaksAktif` berdasarkan pengali `kelipatanAktif`.
 * Contoh: ukuranMaks = 1000, kelipatan = 2 -> [2, 4, 8, 16, 32, 64, 128, 256, 512, 1000].
 * @returns {number[]}
 */
function ambilDaftarUkuranPreset() {
  const maks = Math.min(MAKS_UKURAN_INPUT, Math.max(1, statusAplikasi.ukuranMaksAktif));
  const kelipatan = statusAplikasi.kelipatanAktif;
  const himpunan = new Set();

  let nilai = kelipatan;
  while (nilai < maks) {
    himpunan.add(nilai);
    nilai *= kelipatan;
  }
  himpunan.add(maks);

  // Pastikan minimal terdapat 2 titik uji (mis. maks = 10, kelipatan = 10 -> [1, 10])
  if (himpunan.size === 1 && maks > 1) {
    himpunan.add(1);
  }

  return Array.from(himpunan).sort((a, b) => a - b);
}


/**
 * Memastikan library Chart.js tersedia (memakai file lokal jika termuat, jika tidak muat dari CDN).
 * @returns {Promise<boolean>}
 */
function pastikanChartJsTersedia() {
  if (typeof window.Chart !== "undefined") {
    return Promise.resolve(true);
  }

  return new Promise((resolve) => {
    const skripCdn = document.createElement("script");
    skripCdn.src = URL_CDN_CHART_JS;
    skripCdn.onload = () => resolve(typeof window.Chart !== "undefined");
    skripCdn.onerror = () => resolve(false);
    document.head.appendChild(skripCdn);
  });
}

/**
 * Mengambil palet warna grafik berdasarkan tema aktif (gelap atau terang).
 */
function ambilPaletGrafik() {
  const gelap = statusAplikasi.tema === "gelap";
  return {
    teks: gelap ? "#f1f5f9" : "#0f172a",
    teksSekunder: gelap ? "#94a3b8" : "#475569",
    garisKisi: gelap ? "rgba(148, 163, 184, 0.18)" : "rgba(71, 85, 105, 0.16)",
    latarPng: gelap ? "#0b1220" : "#f8fafc",
    warnaIteratif: gelap ? "#38bdf8" : "#0284c7",
    warnaRekursif: gelap ? "#fb923c" : "#ea580c",
    warnaAcuanNLogN: gelap ? "#4ade80" : "#16a34a",
    warnaAcuanNKuadrat: gelap ? "#f472b6" : "#db2777"
  };
}

/**
 * Menghitung kurva acuan O(n log n) dan O(n^2) yang diskalakan agar berimpit
 * dengan titik data terbesar milik algoritma iteratif (atau rekursif jika hanya rekursif dipilih).
 */
function buatDataKurvaAcuan(barisHasil) {
  let titikJangkar = null;

  // Prioritaskan titik terbesar algoritma iteratif
  for (let i = barisHasil.length - 1; i >= 0; i--) {
    const baris = barisHasil[i];
    if (baris.waktuIteratif !== null && baris.waktuIteratif > 0 && baris.ukuran > 1) {
      titikJangkar = { n: baris.ukuran, waktu: baris.waktuIteratif };
      break;
    }
  }

  // Cadangan apabila pengguna hanya menjalankan algoritma rekursif
  if (!titikJangkar) {
    for (let i = barisHasil.length - 1; i >= 0; i--) {
      const baris = barisHasil[i];
      if (baris.waktuRekursif !== null && baris.waktuRekursif > 0 && baris.ukuran > 1) {
        titikJangkar = { n: baris.ukuran, waktu: baris.waktuRekursif };
        break;
      }
    }
  }

  if (!titikJangkar) {
    return { acuanNLogN: [], acuanNKuadrat: [] };
  }

  const faktorNLogN = titikJangkar.waktu / (titikJangkar.n * Math.log2(titikJangkar.n));
  const faktorNKuadrat = titikJangkar.waktu / (titikJangkar.n * titikJangkar.n);

  const acuanNLogN = barisHasil.map((baris) => ({
    x: baris.ukuran,
    y: baris.ukuran > 1 ? faktorNLogN * baris.ukuran * Math.log2(baris.ukuran) : null
  }));

  const acuanNKuadrat = barisHasil.map((baris) => ({
    x: baris.ukuran,
    y: faktorNKuadrat * baris.ukuran * baris.ukuran
  }));

  return { acuanNLogN, acuanNKuadrat };
}

/**
 * Membangun dataset Chart.js untuk satu hasil skenario (skala linear).
 */
function susunDatasetGrafik(hasilSkenario) {
  const palet = ambilPaletGrafik();
  const kumpulanDataset = [];

  if (hasilSkenario.modeAlgoritma === "iteratif" || hasilSkenario.modeAlgoritma === "keduanya") {
    kumpulanDataset.push({
      label: "Iteratif (Stack Eksplisit)",
      data: hasilSkenario.baris.map((b) => ({ x: b.ukuran, y: b.waktuIteratif })),
      borderColor: palet.warnaIteratif,
      backgroundColor: palet.warnaIteratif,
      borderWidth: 2.5,
      pointRadius: 4,
      pointHoverRadius: 6,
      tension: 0.15,
      spanGaps: false,
      order: 1
    });
  }

  if (hasilSkenario.modeAlgoritma === "rekursif" || hasilSkenario.modeAlgoritma === "keduanya") {
    kumpulanDataset.push({
      label: "Rekursif",
      data: hasilSkenario.baris.map((b) => ({ x: b.ukuran, y: b.waktuRekursif })),
      borderColor: palet.warnaRekursif,
      backgroundColor: palet.warnaRekursif,
      borderWidth: 2.5,
      pointRadius: 4,
      pointHoverRadius: 6,
      tension: 0.15,
      spanGaps: false,
      order: 1
    });
  }

  if (statusAplikasi.tampilkanKurvaAcuan) {
    const { acuanNLogN, acuanNKuadrat } = buatDataKurvaAcuan(hasilSkenario.baris);
    if (acuanNLogN.length > 0) {
      kumpulanDataset.push({
        label: "Acuan O(n log n)",
        data: acuanNLogN.map((titik) => ({ x: titik.x, y: titik.y })),
        borderColor: palet.warnaAcuanNLogN,
        backgroundColor: palet.warnaAcuanNLogN,
        borderWidth: 1.8,
        borderDash: [6, 5],
        pointRadius: 0,
        pointHoverRadius: 4,
        tension: 0.15,
        spanGaps: true,
        order: 0
      });
      kumpulanDataset.push({
        label: "Acuan O(n²)",
        data: acuanNKuadrat.map((titik) => ({ x: titik.x, y: titik.y })),
        borderColor: palet.warnaAcuanNKuadrat,
        backgroundColor: palet.warnaAcuanNKuadrat,
        borderWidth: 2,
        borderDash: [4, 4],
        pointRadius: 0,
        pointHoverRadius: 4,
        tension: 0.15,
        spanGaps: true,
        order: 0
      });
    }
  }

  return kumpulanDataset;
}

/**
 * Menggambar atau memperbarui objek Chart.js pada kanvas tertentu.
 */
function buatGrafikSkenario(kanvas, hasilSkenario) {
  if (typeof window.Chart === "undefined") {
    return null;
  }

  const palet = ambilPaletGrafik();

  const grafik = new window.Chart(kanvas.getContext("2d"), {
    type: "line",
    data: {
      datasets: susunDatasetGrafik(hasilSkenario)
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: {
        mode: "nearest",
        axis: "x",
        intersect: false
      },
      plugins: {
        title: {
          display: true,
          text: `Running Time Quick Sort — Skenario: ${hasilSkenario.namaSkenario}`,
          color: palet.teks,
          font: { size: 14, weight: "600" },
          padding: { bottom: 12 }
        },
        legend: {
          labels: {
            color: palet.teks,
            usePointStyle: true,
            padding: 16
          }
        },
        tooltip: {
          callbacks: {
            title(itemTooltip) {
              if (!itemTooltip.length) return "";
              return `Ukuran input n = ${itemTooltip[0].parsed.x.toLocaleString("id-ID")}`;
            },
            label(konteks) {
              const nilai = konteks.parsed.y;
              if (nilai === null || typeof nilai === "undefined") {
                return `${konteks.dataset.label}: -`;
              }
              return `${konteks.dataset.label}: ${nilai.toFixed(4)} ms`;
            }
          }
        }
      },
      scales: {
        x: {
          type: "linear",
          title: {
            display: true,
            text: "Ukuran Input n",
            color: palet.teks
          },
          ticks: {
            color: palet.teksSekunder,
            callback(nilai) {
              return Number(nilai).toLocaleString("id-ID");
            }
          },
          grid: {
            color: palet.garisKisi
          }
        },
        y: {
          type: "linear",
          beginAtZero: true,
          title: {
            display: true,
            text: "Waktu Eksekusi (ms)",
            color: palet.teks
          },
          ticks: {
            color: palet.teksSekunder,
            callback(nilai) {
              const angka = Number(nilai);
              if (angka >= 1) return angka.toFixed(2);
              return angka.toFixed(4);
            }
          },
          grid: {
            color: palet.garisKisi
          }
        }
      }
    }
  });

  return grafik;
}

/**
 * Memperbarui semua grafik aktif saat tema atau kurva acuan berubah.
 */
function perbaruiSemuaGrafik() {
  const palet = ambilPaletGrafik();

  for (const entri of statusAplikasi.daftarGrafik) {
    const { grafik, hasilSkenario } = entri;
    if (!grafik) continue;

    grafik.data.datasets = susunDatasetGrafik(hasilSkenario);
    grafik.options.plugins.title.color = palet.teks;
    grafik.options.plugins.legend.labels.color = palet.teks;

    grafik.options.scales.x.title.color = palet.teks;
    grafik.options.scales.x.ticks.color = palet.teksSekunder;
    grafik.options.scales.x.grid.color = palet.garisKisi;

    grafik.options.scales.y.title.color = palet.teks;
    grafik.options.scales.y.ticks.color = palet.teksSekunder;
    grafik.options.scales.y.grid.color = palet.garisKisi;

    grafik.update();
  }

  document.querySelectorAll("[data-centang-acuan]").forEach((kotak) => {
    kotak.checked = statusAplikasi.tampilkanKurvaAcuan;
  });
}

/**
 * Mengunduh grafik tertentu sebagai file PNG dengan latar belakang sesuai tema aktif.
 */
function unduhGrafikPng(kanvas, idSkenario) {
  const palet = ambilPaletGrafik();
  const kanvasEkspor = document.createElement("canvas");
  kanvasEkspor.width = kanvas.width;
  kanvasEkspor.height = kanvas.height;

  const konteks = kanvasEkspor.getContext("2d");
  konteks.fillStyle = palet.latarPng;
  konteks.fillRect(0, 0, kanvasEkspor.width, kanvasEkspor.height);
  konteks.drawImage(kanvas, 0, 0);

  const tautan = document.createElement("a");
  tautan.download = `grafik-quicksort-${idSkenario}.png`;
  tautan.href = kanvasEkspor.toDataURL("image/png");
  tautan.click();
}


/**
 * Menghapus grafik lama dan merender ulang kartu hasil skenario di area hasil.
 */
async function tampilkanSemuaHasil(daftarHasil) {
  for (const entri of statusAplikasi.daftarGrafik) {
    if (entri.grafik) entri.grafik.destroy();
  }
  statusAplikasi.daftarGrafik = [];
  statusAplikasi.hasilTerakhir = daftarHasil;

  const areaHasil = document.getElementById("areaHasil");
  areaHasil.innerHTML = "";

  if (!daftarHasil.length) {
    areaHasil.innerHTML = `
      <section class="kartu keadaan-kosong">
        <p>Belum ada hasil yang ditampilkan.</p>
      </section>
    `;
    return;
  }

  const chartTersedia = await pastikanChartJsTersedia();

  for (const hasilSkenario of daftarHasil) {
    const kartu = document.createElement("section");
    kartu.className = "kartu kartu-skenario";

    const infoSampling = hasilSkenario.adaSamplingUlang
      ? " | Catatan: sebagian ukuran melebihi jumlah dataset asli sehingga data diperbanyak dengan sampling ulang"
      : "";

    const kepala = document.createElement("div");
    kepala.className = "kepala-skenario";
    kepala.innerHTML = `
      <h3>Skenario: ${hasilSkenario.namaSkenario}</h3>
      <div class="catatan-pengukuran">
        Ringkasan pengukuran: ${REPETISI} repetisi per ukuran (nilai median, 1 kali pemanasan, satuan milidetik)${infoSampling}.
      </div>
    `;
    kartu.appendChild(kepala);

    // Wadah tabel hasil
    const wadahTabel = document.createElement("div");
    wadahTabel.className = "wadah-tabel";

    const tabel = document.createElement("table");
    tabel.className = "tabel-hasil";
    tabel.innerHTML = `
      <thead>
        <tr>
          <th>No</th>
          <th>Ukuran input (n)</th>
          <th>Waktu Iteratif (ms)</th>
          <th>Waktu Rekursif (ms)</th>
          <th>Selisih (ms)</th>
          <th>Rasio Rekursif/Iteratif</th>
          <th>Pemenang</th>
        </tr>
      </thead>
      <tbody></tbody>
    `;

    const badanTabel = tabel.querySelector("tbody");
    let adaDilewatiRekursi = false;
    let adaStackOverflow = false;

    hasilSkenario.baris.forEach((baris, idx) => {
      const tr = document.createElement("tr");

      // Format kolom Waktu Iteratif
      let teksIteratif = "-";
      if (baris.statusIteratif === "sukses") {
        teksIteratif = baris.waktuIteratif.toFixed(4);
      }

      // Format kolom Waktu Rekursif
      let teksRekursif = "-";
      let kelasRekursif = "sel-angka";
      if (baris.statusRekursif === "sukses") {
        teksRekursif = baris.waktuRekursif.toFixed(4);
      } else if (baris.statusRekursif === "dilewati") {
        teksRekursif = "Dilewati (batas rekursi)";
        kelasRekursif = "sel-dilewati";
        adaDilewatiRekursi = true;
      } else if (baris.statusRekursif === "overflow") {
        teksRekursif = "Stack overflow";
        kelasRekursif = "sel-overflow";
        adaStackOverflow = true;
      }

      // Selisih (Rekursif - Iteratif), rasio, dan pemenang
      let teksSelisih = "-";
      let teksRasio = "-";
      let htmlPemenang = "-";

      if (baris.statusIteratif === "sukses" && baris.statusRekursif === "sukses") {
        const selisih = baris.waktuRekursif - baris.waktuIteratif;
        const tanda = selisih > 0 ? "+" : "";
        teksSelisih = `${tanda}${selisih.toFixed(4)}`;

        if (baris.waktuIteratif > 0) {
          teksRasio = `${(baris.waktuRekursif / baris.waktuIteratif).toFixed(2)}x`;
        }

        if (Math.abs(selisih) < 0.0001) {
          htmlPemenang = '<span class="lencana-pemenang pemenang-seri">Seimbang</span>';
        } else if (baris.waktuIteratif < baris.waktuRekursif) {
          htmlPemenang = '<span class="lencana-pemenang pemenang-iteratif">Iteratif</span>';
        } else {
          htmlPemenang = '<span class="lencana-pemenang pemenang-rekursif">Rekursif</span>';
        }
      }

      tr.innerHTML = `
        <td>${idx + 1}</td>
        <td class="sel-angka">${baris.ukuran.toLocaleString("id-ID")}</td>
        <td class="sel-angka">${teksIteratif}</td>
        <td class="${kelasRekursif}">${teksRekursif}</td>
        <td class="sel-angka">${teksSelisih}</td>
        <td class="sel-angka">${teksRasio}</td>
        <td>${htmlPemenang}</td>
      `;
      badanTabel.appendChild(tr);
    });

    wadahTabel.appendChild(tabel);
    kartu.appendChild(wadahTabel);

    // Catatan singkat di bawah tabel jika ada ukuran rekursif yang dilewati atau overflow
    if (adaDilewatiRekursi || adaStackOverflow) {
      const catatanBawah = document.createElement("div");
      catatanBawah.className = "catatan-bawah-tabel";
      const bagian = [];
      if (adaDilewatiRekursi) {
        bagian.push(
          `Catatan: Pada skenario ini, eksekusi Rekursif untuk n > ${BATAS_REKURSI_KASUS_TERBURUK.toLocaleString("id-ID")} dilewati guna mencegah batas maksimum kedalaman call stack JavaScript pada kasus terburuk (bukan kesalahan algoritma).`
        );
      }
      if (adaStackOverflow) {
        bagian.push("Sebagian eksekusi Rekursif terhenti karena Stack overflow pada mesin JavaScript.");
      }
      catatanBawah.textContent = bagian.join(" ");
      kartu.appendChild(catatanBawah);
    }

    // Bagian grafik dan kontrol di atas grafik
    const bagianGrafik = document.createElement("div");
    bagianGrafik.className = "bagian-grafik";

    const bilahKontrol = document.createElement("div");
    bilahKontrol.className = "bilah-kontrol-grafik";
    bilahKontrol.innerHTML = `
      <div class="grup-opsi-grafik">
        <label class="label-centang">
          <input type="checkbox" data-centang-acuan ${statusAplikasi.tampilkanKurvaAcuan ? "checked" : ""} />
          <span>Tampilkan kurva acuan</span>
        </label>
      </div>
      <button type="button" class="tombol tombol-sekunder tombol-kecil" data-unduh-png>
        Unduh grafik (PNG)
      </button>
    `;

    const wadahKanvas = document.createElement("div");
    wadahKanvas.className = "wadah-kanvas";
    const kotakKanvas = document.createElement("div");
    kotakKanvas.className = "kotak-kanvas";
    const kanvas = document.createElement("canvas");
    kotakKanvas.appendChild(kanvas);
    wadahKanvas.appendChild(kotakKanvas);

    bagianGrafik.appendChild(bilahKontrol);
    bagianGrafik.appendChild(wadahKanvas);
    kartu.appendChild(bagianGrafik);
    areaHasil.appendChild(kartu);

    const kotakCentang = bilahKontrol.querySelector("[data-centang-acuan]");
    kotakCentang.addEventListener("change", () => {
      statusAplikasi.tampilkanKurvaAcuan = kotakCentang.checked;
      perbaruiSemuaGrafik();
    });

    const tombolUnduh = bilahKontrol.querySelector("[data-unduh-png]");
    tombolUnduh.addEventListener("click", () => {
      unduhGrafikPng(kanvas, hasilSkenario.idSkenario);
    });

    if (chartTersedia) {
      const grafik = buatGrafikSkenario(kanvas, hasilSkenario);
      statusAplikasi.daftarGrafik.push({ grafik, hasilSkenario });
    } else {
      kotakKanvas.innerHTML = `
        <div class="kotak-pesan pesan-gagal">
          Chart.js gagal dimuat. Pastikan koneksi internet aktif untuk CDN atau letakkan file <code>chart.umd.min.js</code> di folder aplikasi.
        </div>
      `;
      tombolUnduh.disabled = true;
    }
  }
}


/**
 * Memproses isi teks CSV yang berhasil dibaca dari dataset.csv.
 */
function terapkanTeksDataset(teksCsv, namaSumber) {
  const hasil = parseDatasetCsv(teksCsv);
  statusAplikasi.dataset = hasil.data;
  statusAplikasi.namaFile = namaSumber;
  perbaruiInfoSamplingUlang();
}

/**
 * Mencoba memuat dataset.csv secara otomatis saat halaman dibuka dengan fetch(),
 * lalu langsung menjalankan pengujian awal agar tabel dan grafik langsung tampil.
 */
async function muatDatasetOtomatis() {
  try {
    const respons = await fetch(NAMA_FILE_DATASET, { cache: "no-store" });
    if (!respons.ok) {
      throw new Error(`HTTP ${respons.status}`);
    }
    const teks = await respons.text();
    terapkanTeksDataset(teks, NAMA_FILE_DATASET);

    if (statusAplikasi.dataset.length > 0) {
      await memicuPengujianOtomatis();
    }
  } catch (galat) {
    statusAplikasi.dataset = [];
    statusAplikasi.namaFile = NAMA_FILE_DATASET;
    perbaruiProgres(0, `Pengujian belum berjalan karena ${NAMA_FILE_DATASET} gagal dimuat.`);
    document.getElementById("areaHasil").innerHTML = `
      <section class="kartu">
        <div class="kotak-pesan pesan-gagal" style="margin-bottom: 0;">
          <strong>Tidak dapat memuat <code>${NAMA_FILE_DATASET}</code> secara otomatis (${galat.message}).</strong>
          Pastikan file <code>${NAMA_FILE_DATASET}</code> berada di folder yang sama dengan <code>index.html</code> dan halaman dibuka melalui server lokal (bukan langsung lewat <code>file://</code>).
          <ul>
            <li><strong>Live Server (VS Code / Antigravity):</strong> Klik kanan <code>index.html</code> lalu pilih <em>Open with Live Server</em>.</li>
            <li><strong>Python HTTP Server:</strong> Jalankan perintah <code>python -m http.server 8000</code> di folder ini lalu buka <code>http://localhost:8000</code>.</li>
          </ul>
        </div>
      </section>
    `;
  }
}


/**
 * Menampilkan daftar ukuran aktif dan keterangan sampling ulang bila ukuran > jumlah data asli.
 */
function perbaruiInfoSamplingUlang() {
  const infoEl = document.getElementById("infoSamplingUlang");
  const ukuranAktifEl = document.getElementById("teksUkuranAktif");
  const daftarUkuran = ambilDaftarUkuranPreset();

  if (ukuranAktifEl) {
    const labelMaks = statusAplikasi.ukuranMaksAktif.toLocaleString("id-ID");
    const daftarTeks = daftarUkuran.map((n) => n.toLocaleString("id-ID")).join(", ");
    ukuranAktifEl.textContent = `Ukuran aktif (×${statusAplikasi.kelipatanAktif} hingga ${labelMaks}): ${daftarTeks}`;
  }

  if (statusAplikasi.dataset.length === 0 || daftarUkuran.length === 0) {
    infoEl.classList.add("tersembunyi");
    infoEl.textContent = "";
    return;
  }

  const ukuranMaks = daftarUkuran[daftarUkuran.length - 1];
  if (ukuranMaks > statusAplikasi.dataset.length) {
    infoEl.textContent = `Catatan: Ukuran input > ${statusAplikasi.dataset.length.toLocaleString("id-ID")} (jumlah data asli) — data diperbanyak dengan sampling ulang (bootstrap ber-seed).`;
    infoEl.classList.remove("tersembunyi");
  } else {
    infoEl.classList.add("tersembunyi");
    infoEl.textContent = "";
  }
}

/**
 * Memperbarui bilah progres dan pesan status eksekusi.
 */
function perbaruiProgres(persen, teks) {
  document.getElementById("isiProgres").style.width = `${Math.max(0, Math.min(100, persen))}%`;
  document.getElementById("teksProgres").textContent = teks;
}

/**
 * Menjalankan pengujian otomatis; jika pengujian sebelumnya masih berjalan,
 * batalkan dengan rapi dan langsung lanjutkan dengan pengaturan terbaru.
 */
async function memicuPengujianOtomatis() {
  if (statusAplikasi.dataset.length === 0) return;

  if (statusAplikasi.sedangBerjalan) {
    statusAplikasi.dibatalkan = true;
    statusAplikasi.antreanPengujian = true;
    return;
  }

  do {
    statusAplikasi.antreanPengujian = false;
    await jalankanPengujian();
  } while (statusAplikasi.antreanPengujian && statusAplikasi.dataset.length > 0);
}

/**
 * Menjalankan pengujian benchmark secara asinkron agar antarmuka tetap responsif.
 */
async function jalankanPengujian() {
  if (statusAplikasi.sedangBerjalan || statusAplikasi.dataset.length === 0) return;

  const daftarUkuran = ambilDaftarUkuranPreset();
  if (daftarUkuran.length === 0) return;

  const modeAlgoritma = document.querySelector('input[name="algoritma"]:checked').value;
  const pilihanSkenario = document.getElementById("pilihSkenario").value;
  const daftarSkenarioAktif =
    pilihanSkenario === "semua"
      ? DAFTAR_SKENARIO
      : DAFTAR_SKENARIO.filter((s) => s.id === pilihanSkenario);

  statusAplikasi.sedangBerjalan = true;
  statusAplikasi.dibatalkan = false;

  const kumpulanKembar = daftarSkenarioAktif.some((s) => s.id === "banyak_kembar")
    ? ambilSubkumpulanBanyakKembar(statusAplikasi.dataset)
    : [];

  const totalLangkah = daftarSkenarioAktif.length * daftarUkuran.length;
  let langkahSelesai = 0;
  const semuaHasil = [];

  try {
    for (const skenario of daftarSkenarioAktif) {
      if (statusAplikasi.dibatalkan) break;

      const barisHasil = [];
      let adaSamplingUlang = false;

      for (const ukuran of daftarUkuran) {
        if (statusAplikasi.dibatalkan) break;

        perbaruiProgres(
          (langkahSelesai / totalLangkah) * 100,
          `Memproses ukuran n = ${ukuran.toLocaleString("id-ID")}, skenario ${skenario.nama}...`
        );
        await jedaEventLoop();
        if (statusAplikasi.dibatalkan) break;

        // Buat data skenario SEKALI dan pakai identik untuk iteratif serta rekursif
        const { data: dataSkenario, memakaiSamplingUlang } = buatDataSkenario(
          skenario.id,
          ukuran,
          statusAplikasi.dataset,
          kumpulanKembar
        );
        if (memakaiSamplingUlang) adaSamplingUlang = true;

        let statusIteratif = "tidak_dipilih";
        let waktuIteratif = null;
        if (modeAlgoritma === "iteratif" || modeAlgoritma === "keduanya") {
          const hasilIter = ukurWaktu(urutkanIteratif, dataSkenario);
          statusIteratif = hasilIter.status;
          waktuIteratif = hasilIter.waktuMs;
        }

        let statusRekursif = "tidak_dipilih";
        let waktuRekursif = null;
        if (modeAlgoritma === "rekursif" || modeAlgoritma === "keduanya") {
          if (skenario.berisikoOverflow && ukuran > BATAS_REKURSI_KASUS_TERBURUK) {
            statusRekursif = "dilewati";
            waktuRekursif = null;
          } else {
            await jedaEventLoop();
            if (statusAplikasi.dibatalkan) break;
            const hasilRek = ukurWaktu(urutkanRekursif, dataSkenario);
            statusRekursif = hasilRek.status;
            waktuRekursif = hasilRek.waktuMs;
          }
        }

        barisHasil.push({
          ukuran,
          statusIteratif,
          waktuIteratif,
          statusRekursif,
          waktuRekursif
        });

        langkahSelesai++;
        perbaruiProgres(
          (langkahSelesai / totalLangkah) * 100,
          `Selesai ukuran n = ${ukuran.toLocaleString("id-ID")}, skenario ${skenario.nama}.`
        );
      }

      if (barisHasil.length > 0) {
        semuaHasil.push({
          idSkenario: skenario.id,
          namaSkenario: skenario.nama,
          modeAlgoritma,
          adaSamplingUlang,
          baris: barisHasil
        });
      }
    }

    if (!statusAplikasi.dibatalkan && semuaHasil.length > 0) {
      await tampilkanSemuaHasil(semuaHasil);
      perbaruiProgres(100, "Pengujian selesai untuk seluruh ukuran dan skenario.");
    }
  } finally {
    statusAplikasi.sedangBerjalan = false;
  }
}


/**
 * Mengganti tema gelap/terang dan memperbarui warna grafik yang sedang tampil.
 */
function alihkanTema() {
  statusAplikasi.tema = statusAplikasi.tema === "gelap" ? "terang" : "gelap";
  document.body.setAttribute("data-tema", statusAplikasi.tema);
  document.getElementById("tombolTema").textContent =
    statusAplikasi.tema === "gelap" ? "Mode Terang" : "Mode Gelap";
  perbaruiSemuaGrafik();
}

/**
 * Menghubungkan seluruh event antarmuka saat DOM siap.
 */
function inisialisasiAplikasi() {
  // Uji mandiri kebenaran algoritma secara diam-diam di console
  ujiMandiri();

  // Tombol ganti tema gelap/terang
  document.getElementById("tombolTema").addEventListener("click", alihkanTema);

  // Pilihan ukuran input maksimum (10, 100, 1000, 3000)
  document.querySelectorAll(".tombol-ukuran").forEach((tombol) => {
    tombol.addEventListener("click", () => {
      const ukuranBaru = parseInt(tombol.getAttribute("data-ukuran"), 10);
      if (!PILIHAN_UKURAN_MAKS.includes(ukuranBaru)) return;

      statusAplikasi.ukuranMaksAktif = ukuranBaru;
      document.querySelectorAll(".tombol-ukuran").forEach((btn) => {
        btn.classList.toggle("tombol-aktif", btn === tombol);
      });
      perbaruiInfoSamplingUlang();
      memicuPengujianOtomatis();
    });
  });

  // Pilihan kelipatan deret (x2, x5, x10)
  document.querySelectorAll(".tombol-kelipatan").forEach((tombol) => {
    tombol.addEventListener("click", () => {
      const kelipatanBaru = parseInt(tombol.getAttribute("data-kelipatan"), 10);
      if (!PILIHAN_KELIPATAN.includes(kelipatanBaru)) return;

      statusAplikasi.kelipatanAktif = kelipatanBaru;
      document.querySelectorAll(".tombol-kelipatan").forEach((btn) => {
        btn.classList.toggle("tombol-aktif", btn === tombol);
      });
      perbaruiInfoSamplingUlang();
      memicuPengujianOtomatis();
    });
  });

  // Perubahan pilihan algoritma langsung menjalankan ulang pengujian
  document.querySelectorAll('input[name="algoritma"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      memicuPengujianOtomatis();
    });
  });

  // Muat dataset.csv otomatis lalu jalankan pengujian
  muatDatasetOtomatis();
}

document.addEventListener("DOMContentLoaded", inisialisasiAplikasi);
