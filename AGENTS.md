# NALARIS Workspace Rules

## Larangan UI / Copywriting (Wajib Dipatuhi)
- **DILARANG** menampilkan banner, badge, atau label status internal fallback/engine di antarmuka pengguna, termasuk frasa seperti *"Mode Aman Deterministik aktif"*, *"Mode R&D Deterministik"*, *"Fallback aktif"*, atau *"seluruh angka tetap dihitung valid oleh engine backend"*. Mekanisme fallback hanya berjalan diam-diam di backend/log/field API, tidak pernah diekspos sebagai peringatan di UI.
- **DILARANG** memasang label/tombol bertuliskan *"Demo"* atau *"Mode Demo"* di antarmuka web.
- **DILARANG** memakai *AI slop* (ikon sparkle berlebihan, kartu filler generik, atau teks robotik panjang), jaga tampilan bersih bergaya PATRA (`#043FA5`, `#F4F7FC`).
- **DILARANG SELAMANYA** memakai karakter em-dash (` - ` / `&mdash;`) di mana pun (di UI web, copywriting, kode teks, maupun jawaban ke pengguna). Gunakan koma, titik, tanda kurung, atau titik tengah (`·`) sebagai gantinya.
- **WAJIB KONSISTEN WARNA**: Seluruh tombol primer, tab aktif, dan aksen utama memakai warna brand biru royal `#043FA5` (hover `#033285`) di atas kanvas terang `#F4F7FC` / `#F8FAFC` dan kartu putih `#FFFFFF`. Jangan mencampur tombol primer hitam (`#041319` / `#000`) dengan aksen biru.
