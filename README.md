# Perbandingan Quick Sort Iteratif vs Rekursif pada Pengurutan Sekuens DNA

Aplikasi web statis (HTML, CSS, dan JavaScript murni) untuk membandingkan waktu eksekusi algoritma **Quick Sort Iteratif** (stack eksplisit) dan **Quick Sort Rekursif** dalam mengurutkan data sekuens DNA secara *ascending* berdasarkan panjang sekuens.

## Struktur File

- `index.html` — Struktur halaman antarmuka pengguna.
- `style.css` — Pengaturan tampilan responsif dengan tema gelap (bawaan) dan terang.
- `script.js` — Parser CSV, generator skenario, implementasi Quick Sort, pengukuran waktu, tabel, dan grafik.
- `dataset.csv` — File dataset DNA Anda (letakkan di folder yang sama dengan `index.html`).
- `dataset_contoh.csv` — **Hanya contoh sintetis** (~500 baris); dapat disalin/diubah namanya menjadi `dataset.csv` bila ingin mencoba tanpa dataset asli.

## Cara Menjalankan

Letakkan file dataset Anda dengan nama `dataset.csv` di folder ini, lalu jalankan salah satu server lokal berikut:

- **Live Server (VS Code / Antigravity):** Klik kanan `index.html` → pilih *Open with Live Server*.
- **Python HTTP Server:** Buka terminal di folder proyek ini lalu jalankan:
  ```bash
  python -m http.server 8000
  ```
  Kemudian buka browser ke `http://localhost:8000`.

Saat halaman terbuka, aplikasi otomatis memuat `dataset.csv` dan langsung menjalankan pengujian bawaan sehingga tabel dan grafik langsung tampil. (Jangan membuka `index.html` langsung dengan `file://` karena browser memblokir `fetch()` ke file lokal.)

## Menggunakan Chart.js Secara Offline

Secara bawaan aplikasi mencoba memuat `chart.umd.min.js` dari folder lokal terlebih dahulu, dan bila tidak ditemukan akan otomatis memuat `chart.js@4.4.7` dari CDN jsDelivr. Agar aplikasi dapat berjalan sepenuhnya *offline*:

1. Unduh file `https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js`.
2. Simpan di folder yang sama dengan `index.html` dengan nama persis `chart.umd.min.js`.

## Catatan Keputusan Desain

- Seluruh konstanta yang dapat diubah (`NAMA_FILE_DATASET`, `MAKS_UKURAN_INPUT`, `BATAS_REKURSI_KASUS_TERBURUK`, `REPETISI`, `PERSEN_ACAK_HAMPIR_TERURUT`, dan lainnya) ditempatkan di bagian paling atas `script.js`.
- Untuk ukuran kecil yang durasinya di bawah ~1 ms, pengukuran dijalankan dalam batch (maksimal 1000 batch) dengan salinan array disiapkan sebelum timer dimulai agar tidak tertutup resolusi timer browser.
- Pengambilan sampel acak dan bootstrap (ketika ukuran input melebihi jumlah baris dataset) memakai PRNG `mulberry32` dengan seed tetap (`2026`) sehingga data antar algoritma identik dan dapat direproduksi.
- Jika pengguna hanya memilih algoritma Rekursif dan tetap mencentang *Tampilkan kurva acuan*, kurva acuan diselaraskan ke titik valid terbesar milik Rekursif.
