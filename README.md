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

- **Live Server VS Code:** Klik kanan `index.html` → pilih *Open with Live Server*.
- **Python HTTP Server:** Buka terminal di folder proyek ini lalu jalankan:
  ```bash
  python -m http.server 8000
  ```
  Kemudian buka browser ke `http://localhost:8000`.

Saat halaman terbuka, aplikasi otomatis memuat `dataset.csv` dan langsung menjalankan pengujian bawaan sehingga tabel dan grafik langsung tampil. (Jangan membuka `index.html` langsung dengan `file://` karena browser memblokir `fetch()` ke file lokal.)

