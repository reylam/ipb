# NALARIS Workspace Rules

## Larangan UI / Copywriting (Wajib Dipatuhi)
- **DILARANG** menampilkan banner, badge, atau label status internal fallback/engine di antarmuka pengguna, termasuk frasa seperti *"Mode Aman Deterministik aktif"*, *"Mode R&D Deterministik"*, *"Fallback aktif"*, atau *"seluruh angka tetap dihitung valid oleh engine backend"*. Mekanisme fallback hanya berjalan diam-diam di backend/log/field API, tidak pernah diekspos sebagai peringatan di UI.
- **DILARANG** memasang label/tombol bertuliskan *"Demo"*, *"Mode Demo"*, atau *"Try the demo"* di antarmuka web (CTA landing memakai *"Start free"*).
- **DILARANG** memakai *AI slop* (ikon sparkle berlebihan, kartu filler generik, atau teks robotik panjang), jaga tampilan bersih mengikuti `Nalaris.fig` (Page 1) dan `docs/design-system.md`.
- **DILARANG SELAMANYA** memakai karakter em-dash (` - ` / `&mdash;`) di mana pun (di UI web, copywriting, kode teks, maupun jawaban ke pengguna). Gunakan koma, titik, tanda kurung, atau titik tengah (`·`) sebagai gantinya.
- **WAJIB KONSISTEN WARNA (palet Nalaris.fig)**: pakai token Tailwind `n-*`, jangan hex lepas.
  - Satu keluarga font untuk semua halaman: **Inter** (Semi Bold dominan untuk judul dan tombol), tanpa font serif.
  - Portal pemilik + landing: kanvas `#F5F8FD` (`bg-n-cream`), kartu putih radius 22 border `#DFE7F1` (`border-n-line`), teks navy `#102653`, teks sekunder `#526684`, tombol primer / tab aktif biru royal `#144DB6` (hover `#0F3E99`), latar lembut `#E7F0FF` (`bg-n-soft`), aksen mint `#D9F1FF` (`n-mint`) untuk chip aktif di atas biru.
  - Gradasi: `bg-n-sidebar` (sidebar portal), `bg-n-hero` (navbar landing, footer, kartu hero), `bg-n-dark` (kartu gelap), `bg-n-banner` (banner toko pembeli). CTA di atas latar biru/gradasi berupa tombol putih teks royal.
  - Auth (masuk/daftar) + halaman toko pembeli: font Inter, kanvas `#F5F8FD` / putih, tombol primer `p-btn-primary` (`n-brand` `#144DB6`), tombol sekunder `p-btn-soft` (`#E7F0FF`). Foto menu dari `menuPhoto()` bila nama cocok, selain itu inisial.
  - Token lama (`n-lime`, `font-serif`, `font-jakarta`) sudah dipetakan ke palet Page 1 (lime = putih). Jangan memakai `n-btn-lime` di atas kartu putih.
  - **Skala bentuk tunggal**: `rounded-card` (22px) untuk semua permukaan utama (kartu, hero, panel, banner, modal), `rounded-tile` (16px) untuk elemen di dalam kartu, `rounded-field` (12px) untuk input, thumbnail, dan alert, `rounded-section` (32px) hanya untuk blok besar landing. Jangan memakai radius angka lepas (`rounded-[25px]` dan sejenisnya). Kartu putih di atas kanvas selalu memakai border `border-n-line` (atau kelas `n-card`). Jarak antar kartu `gap-5` / `space-y-5`.
  - Tinggi tombol: standar `h-11` (kelas `n-btn-*`), besar `h-12` teks 15px untuk submit utama atau tombol selebar kartu.
  - Navbar landing: di posisi teratas berupa bar persegi panjang selebar layar, saat digulir menyusut menjadi pill mengambang (gradasi `bg-n-hero`).
  - Semua tombol berbentuk pill (`rounded-full`). Jangan memakai hitam murni (`#000` / `#041319`) sebagai tombol primer.
